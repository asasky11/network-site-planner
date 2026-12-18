import {
  CableLink,
  FloorRoom,
  NetworkElement,
  Point,
  SiteFloorPlan,
} from '../types/network';
import { formatJackLabel, pickNextCableColor, polylineLengthPx } from './geometry';

export interface SpatialSearchBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Checks whether point `(x, y)` lies clear of every obstacle within `minDistance`
 * and avoids colliding with any room's top header label strip.
 */
function isPointClearOfObstacles(
  x: number,
  y: number,
  obstacles: readonly Point[],
  minDistance: number,
  rooms: readonly FloorRoom[]
): boolean {
  for (const pt of obstacles) {
    if (Math.hypot(x - pt.x, y - pt.y) < minDistance) {
      return false;
    }
  }
  for (const room of rooms) {
    const inRoomX = x >= room.x + 8 && x <= room.x + room.width - 8;
    const inHeaderY = y >= room.y + 4 && y <= room.y + Math.min(48, room.height * 0.34);
    if (inRoomX && inHeaderY) {
      return false;
    }
  }
  return true;
}

/**
 * Finds the closest snap-aligned world coordinate near `(preferredX, preferredY)` that maintains
 * at least `minDistance` pixels from all existing elements/symbols so new points never stack.
 */
export function findNonOverlappingPointPosition(
  preferredX: number,
  preferredY: number,
  obstacles: readonly Point[],
  minDistance = 54,
  rooms: readonly FloorRoom[] = [],
  bounds: SpatialSearchBounds = { minX: 70, maxX: 1130, minY: 70, maxY: 690 }
): Point {
  const clampX = (v: number) => Math.max(bounds.minX, Math.min(bounds.maxX, Math.round(v / 10) * 10));
  const clampY = (v: number) => Math.max(bounds.minY, Math.min(bounds.maxY, Math.round(v / 10) * 10));

  const startX = clampX(preferredX);
  const startY = clampY(preferredY);

  if (isPointClearOfObstacles(startX, startY, obstacles, minDistance, rooms)) {
    return { x: startX, y: startY };
  }

  for (let ring = 1; ring <= 14; ring += 1) {
    const radius = ring * Math.max(24, Math.round(minDistance * 0.65));
    const steps = 8 + ring * 2;
    for (let s = 0; s < steps; s += 1) {
      const angle = (s * Math.PI * 2) / steps;
      const cx = clampX(startX + Math.cos(angle) * radius);
      const cy = clampY(startY + Math.sin(angle) * radius);
      if (isPointClearOfObstacles(cx, cy, obstacles, minDistance, rooms)) {
        return { x: cx, y: cy };
      }
    }
  }

  return { x: startX, y: startY };
}

/**
 * Generates clean orthogonal cable waypoints routed along separated parallel trunk lanes
 * so multiple cables running between a switch and rooms never stack over each other.
 */
export function buildSeparatedCableWaypoints(
  source: Point,
  target: Point,
  laneIndex: number,
  rooms: readonly FloorRoom[] = []
): Point[] {
  const laneStep = 16;
  const signedLane =
    laneIndex % 2 === 0 ? -(laneIndex / 2) * laneStep : ((laneIndex + 1) / 2) * laneStep;

  const dx = Math.abs(target.x - source.x);
  const dy = Math.abs(target.y - source.y);

  // If an explicit horizontal corridor exists, route cable trunk along the corridor spine;
  // otherwise pick a corridor band between room rows when available
  const explicitHorizCorridor = rooms.find(
    (r) => r.zoneKind === 'corridor' && r.width >= r.height
  );
  let trunkY = source.y + (target.y - source.y) * 0.5 + signedLane;
  if (explicitHorizCorridor && dx > 40) {
    const corrCenterY = explicitHorizCorridor.y + explicitHorizCorridor.height / 2;
    const clampedLane = Math.max(
      -explicitHorizCorridor.height / 2 + 10,
      Math.min(explicitHorizCorridor.height / 2 - 10, signedLane * 0.7)
    );
    trunkY = corrCenterY + clampedLane;
  } else if (rooms.length > 0 && dx > 40) {
    const sortedTops = [...rooms].map((r) => r.y + r.height).sort((a, b) => a - b);
    const midBoundary = sortedTops[Math.floor(sortedTops.length / 2)];
    if (
      Number.isFinite(midBoundary) &&
      midBoundary > Math.min(source.y, target.y) + 15 &&
      midBoundary < Math.max(source.y, target.y) - 15
    ) {
      trunkY = midBoundary + 12 + signedLane;
    }
  }

  if (dx < 30) {
    const bendX = source.x + (laneIndex === 0 ? 0 : signedLane);
    return bendX === source.x
      ? []
      : [
          { x: Math.round(bendX), y: Math.round(source.y + (target.y - source.y) * 0.25) },
          { x: Math.round(bendX), y: Math.round(source.y + (target.y - source.y) * 0.75) },
        ];
  }

  if (dy < 30) {
    const laneY = source.y + (laneIndex === 0 ? 28 : 28 + signedLane);
    return [
      { x: Math.round(source.x + signedLane * 0.4), y: Math.round(laneY) },
      { x: Math.round(target.x), y: Math.round(laneY) },
    ];
  }

  const exitX = Math.round(source.x + signedLane * 0.5);
  const cleanY = Math.round(trunkY);
  return [
    { x: exitX, y: cleanY },
    { x: Math.round(target.x), y: cleanY },
  ];
}

export interface AutoDistributeNetworkResult {
  addedElements: NetworkElement[];
  addedCables: CableLink[];
}

/**
 * Distributes structured network points (Rack/Switch if missing, Wall Jacks per uncovered room,
 * and balanced Wi-Fi Access Points) with non-overlapping coordinates and separated parallel cables.
 */
export function computeNetworkDistributionPlan(
  site: SiteFloorPlan,
  siteCode: string,
  idFactory: (prefix: string) => string,
  defaultElScale = 0.3
): AutoDistributeNetworkResult {
  const existingElements = [...site.elements];
  const existingCables = [...site.cables];
  const obstacles: Point[] = existingElements.map((e) => ({ x: e.x, y: e.y }));

  const addedElements: NetworkElement[] = [];
  const addedCables: CableLink[] = [];

  let coreRack = existingElements.find((e) => e.type === 'rack');
  let coreSwitch = existingElements.find((e) => e.type === 'switch');

  const firstRoom = site.rooms[0];

  if (!coreRack) {
    const prefX = firstRoom ? firstRoom.x + firstRoom.width - 36 : 1040;
    const prefY = firstRoom ? firstRoom.y + firstRoom.height - 46 : 160;
    const pos = findNonOverlappingPointPosition(prefX, prefY, obstacles, 60, site.rooms);
    coreRack = {
      id: idFactory('el'),
      type: 'rack',
      name: `MDF-${siteCode || 'R1'}`,
      rackCode: 'R1',
      rackUnits: 42,
      scale: defaultElScale,
      x: pos.x,
      y: pos.y,
    };
    addedElements.push(coreRack);
    obstacles.push(pos);
  }

  if (!coreSwitch) {
    const prefX = coreRack.x - 70;
    const prefY = coreRack.y + 30;
    const pos = findNonOverlappingPointPosition(prefX, prefY, obstacles, 60, site.rooms);
    coreSwitch = {
      id: idFactory('el'),
      type: 'switch',
      name: 'SW-CORE-01',
      ports: 24,
      isPoe: true,
      poeBudgetWatts: 370,
      rackId: coreRack.id,
      rackPowerSource: 'rack_pdu',
      scale: defaultElScale,
      x: pos.x,
      y: pos.y,
    };
    addedElements.push(coreSwitch);
    obstacles.push(pos);
  }

  let jackSeq = existingElements.filter((e) => e.type === 'wallJack').length;
  let apSeq = existingElements.filter((e) => e.type === 'wifiAp').length;
  const rackCode = coreRack.rackCode || 'R1';
  const allCablesSoFar: CableLink[] = [...existingCables];

  // Candidate targets: rooms without wired jacks, or balanced floor grid zones if no rooms exist yet
  const targetZones: Array<{ x: number; y: number; needsJack: boolean; needsAp: boolean }> = [];

  if (site.rooms.length > 0) {
    const officeRooms = site.rooms.filter((r) => r.zoneKind !== 'corridor');
    const corridorRooms = site.rooms.filter((r) => r.zoneKind === 'corridor');

    officeRooms.forEach((room, rIdx) => {
      const hasJackInside = [...existingElements, ...addedElements].some(
        (el) =>
          el.type === 'wallJack' &&
          el.x >= room.x &&
          el.x <= room.x + room.width &&
          el.y >= room.y &&
          el.y <= room.y + room.height
      );
      const prefX = room.x + Math.round(room.width * 0.45);
      const prefY = room.y + Math.max(58, Math.round(room.height * 0.65));
      targetZones.push({
        x: prefX,
        y: prefY,
        needsJack: !hasJackInside,
        needsAp:
          corridorRooms.length === 0 &&
          rIdx % 2 === 1 &&
          existingElements.filter((e) => e.type === 'wifiAp').length + apSeq <
            Math.max(2, Math.ceil(officeRooms.length / 2)),
      });
    });

    // Place Wi-Fi coverage access points along building corridors when corridors are present
    corridorRooms.forEach((corr) => {
      const hasApInCorridor = [...existingElements, ...addedElements].some(
        (el) =>
          el.type === 'wifiAp' &&
          el.x >= corr.x &&
          el.x <= corr.x + corr.width &&
          el.y >= corr.y &&
          el.y <= corr.y + corr.height
      );
      if (!hasApInCorridor) {
        targetZones.push({
          x: Math.round(corr.x + corr.width * 0.5),
          y: Math.round(corr.y + corr.height * 0.5),
          needsJack: false,
          needsAp: true,
        });
      }
    });
  } else {
    const cols = 3;
    const rows = 2;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        targetZones.push({
          x: 200 + c * 320,
          y: 190 + r * 300,
          needsJack: true,
          needsAp: (r * cols + c) % 3 === 1,
        });
      }
    }
  }

  let laneIdx = existingCables.length;

  for (const zone of targetZones) {
    if (zone.needsJack) {
      const jackPos = findNonOverlappingPointPosition(zone.x, zone.y, obstacles, 58, site.rooms);
      jackSeq += 1;
      const jackEl: NetworkElement = {
        id: idFactory('el'),
        type: 'wallJack',
        name: formatJackLabel(siteCode, rackCode, jackSeq),
        jackVariant: 'dual',
        connectedSwitchId: coreSwitch.id,
        scale: defaultElScale,
        x: jackPos.x,
        y: jackPos.y,
      };
      addedElements.push(jackEl);
      obstacles.push(jackPos);

      const waypoints = buildSeparatedCableWaypoints(
        { x: coreSwitch.x, y: coreSwitch.y },
        jackPos,
        laneIdx,
        site.rooms
      );
      const nextColor = pickNextCableColor(allCablesSoFar);
      const cable: CableLink = {
        id: idFactory('cable'),
        sourceSwitchId: coreSwitch.id,
        targetElementId: jackEl.id,
        waypoints,
        cableType:
          polylineLengthPx([{ x: coreSwitch.x, y: coreSwitch.y }, ...waypoints, jackPos]) > 1800
            ? 'Cat6A'
            : 'Cat6',
        color: nextColor,
      };
      addedCables.push(cable);
      allCablesSoFar.push(cable);
      laneIdx += 1;
    }

    if (zone.needsAp) {
      const existingAps = [...existingElements, ...addedElements].filter((e) => e.type === 'wifiAp');
      const farEnoughFromOtherAps = existingAps.every(
        (ap) => Math.hypot(zone.x + 48 - ap.x, zone.y - 24 - ap.y) >= 165
      );
      if (farEnoughFromOtherAps) {
        const apPos = findNonOverlappingPointPosition(
          zone.x + 56,
          zone.y - 16,
          obstacles,
          64,
          site.rooms
        );
        apSeq += 1;
        const apEl: NetworkElement = {
          id: idFactory('el'),
          type: 'wifiAp',
          name: `AP-${String(apSeq).padStart(2, '0')}`,
          powerWatts: 15,
          coverageRadiusMeters: 12,
          connectedSwitchId: coreSwitch.id,
          scale: defaultElScale,
          x: apPos.x,
          y: apPos.y,
        };
        addedElements.push(apEl);
        obstacles.push(apPos);

        const waypoints = buildSeparatedCableWaypoints(
          { x: coreSwitch.x, y: coreSwitch.y },
          apPos,
          laneIdx,
          site.rooms
        );
        const nextColor = pickNextCableColor(allCablesSoFar);
        const cable: CableLink = {
          id: idFactory('cable'),
          sourceSwitchId: coreSwitch.id,
          targetElementId: apEl.id,
          waypoints,
          cableType: 'Cat6',
          color: nextColor,
        };
        addedCables.push(cable);
        allCablesSoFar.push(cable);
        laneIdx += 1;
      }
    }
  }

  return { addedElements, addedCables };
}
