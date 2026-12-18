import { getCableTypeSpec } from '../data/fiberCatalog';
import {
  CableType,
  FloorRoom,
  NetworkElement,
  Point,
  RoomDoorSide,
  SiteFloorPlan,
} from '../types/network';
import { computeRoomDoorsGeometry } from './roomDoor';
import { findContainingRoomId } from './roomLayout';

export interface RoomWallOutletPlacement {
  x: number;
  y: number;
  wallSide: RoomDoorSide;
  /** Orientation facing into the room */
  rotationDeg: number;
}

interface WallSegment {
  side: RoomDoorSide;
  start: number;
  end: number;
  length: number;
  toPoint: (pos: number) => Point;
  rotationDeg: number;
}

/**
 * Distributes `pointsCount` wall network outlets (Wall Back-Box + Faceplate) evenly along
 * the interior perimeter walls of a room while strictly avoiding ALL room door openings!
 */
export function computeRoomWallOutletPositions(
  room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'door' | 'doors'>,
  pointsCount: number,
  pixelsPerMeter = 25
): RoomWallOutletPlacement[] {
  const safeCount = Math.max(0, Math.min(32, Math.round(pointsCount || 0)));
  if (safeCount === 0) return [];

  const inset = Math.min(16, Math.max(8, Math.min(room.width, room.height) * 0.12));
  const cornerMargin = Math.min(22, Math.max(12, Math.min(room.width, room.height) * 0.16));
  const doorGeoms = computeRoomDoorsGeometry(room, pixelsPerMeter);
  const doorClearancePad = 14;

  const rangesForSide = (side: RoomDoorSide): Array<[number, number]> => {
    const raw = doorGeoms
      .filter((dg) => dg.door.side === side)
      .map((dg): [number, number] =>
        side === 'top' || side === 'bottom'
          ? [dg.openingStart.x - doorClearancePad, dg.openingEnd.x + doorClearancePad]
          : [dg.openingStart.y - doorClearancePad, dg.openingEnd.y + doorClearancePad]
      )
      .sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [];
    for (const rng of raw) {
      const prev = merged[merged.length - 1];
      if (prev && rng[0] <= prev[1] + 2) {
        prev[1] = Math.max(prev[1], rng[1]);
      } else {
        merged.push([rng[0], rng[1]]);
      }
    }
    return merged;
  };

  const rawWalls: Array<{
    side: RoomDoorSide;
    wallLen: number;
    toPoint: (pos: number) => Point;
    rotationDeg: number;
    doorRanges: Array<[number, number]>;
  }> = [
    {
      side: 'top',
      wallLen: room.width,
      toPoint: (pos) => ({ x: Math.round(room.x + pos), y: Math.round(room.y + inset) }),
      rotationDeg: 0,
      doorRanges: rangesForSide('top'),
    },
    {
      side: 'right',
      wallLen: room.height,
      toPoint: (pos) => ({ x: Math.round(room.x + room.width - inset), y: Math.round(room.y + pos) }),
      rotationDeg: 90,
      doorRanges: rangesForSide('right'),
    },
    {
      side: 'bottom',
      wallLen: room.width,
      toPoint: (pos) => ({ x: Math.round(room.x + pos), y: Math.round(room.y + room.height - inset) }),
      rotationDeg: 180,
      doorRanges: rangesForSide('bottom'),
    },
    {
      side: 'left',
      wallLen: room.height,
      toPoint: (pos) => ({ x: Math.round(room.x + inset), y: Math.round(room.y + pos) }),
      rotationDeg: 270,
      doorRanges: rangesForSide('left'),
    },
  ];

  const segments: WallSegment[] = [];
  for (const w of rawWalls) {
    const minP = Math.min(w.wallLen / 2, cornerMargin);
    const maxP = Math.max(w.wallLen / 2, w.wallLen - cornerMargin);
    if (maxP - minP < 12) continue;

    if (w.doorRanges.length === 0) {
      segments.push({
        side: w.side,
        start: minP,
        end: maxP,
        length: maxP - minP,
        toPoint: w.toPoint,
        rotationDeg: w.rotationDeg,
      });
    } else {
      let cursorP = minP;
      for (const [d0, d1] of w.doorRanges) {
        const segEnd = Math.min(maxP, d0);
        if (segEnd - cursorP >= 22) {
          segments.push({
            side: w.side,
            start: cursorP,
            end: segEnd,
            length: segEnd - cursorP,
            toPoint: w.toPoint,
            rotationDeg: w.rotationDeg,
          });
        }
        cursorP = Math.max(cursorP, d1);
      }
      if (maxP - cursorP >= 22) {
        segments.push({
          side: w.side,
          start: cursorP,
          end: maxP,
          length: maxP - cursorP,
          toPoint: w.toPoint,
          rotationDeg: w.rotationDeg,
        });
      }
    }
  }

  // Fallback if room is tiny
  if (segments.length === 0) {
    const cx = Math.round(room.x + room.width / 2);
    const cy = Math.round(room.y + room.height / 2);
    return Array.from({ length: safeCount }, (_, i) => ({
      x: cx + (i % 3) * 14 - 14,
      y: cy + Math.floor(i / 3) * 14,
      wallSide: 'top' as RoomDoorSide,
      rotationDeg: 0,
    }));
  }

  // Prefer walls without doors first, then longest unobstructed segments
  const sortedSegs = [...segments].sort((a, b) => b.length - a.length);
  const totalLen = sortedSegs.reduce((acc, s) => acc + s.length, 0);

  // Allocate points across segments proportionally to length
  const counts = sortedSegs.map((s) => Math.floor((s.length / totalLen) * safeCount));
  let assigned = counts.reduce((a, b) => a + b, 0);
  let cursor = 0;
  while (assigned < safeCount) {
    counts[cursor % counts.length] += 1;
    assigned += 1;
    cursor += 1;
  }

  const placements: RoomWallOutletPlacement[] = [];
  sortedSegs.forEach((seg, segIdx) => {
    const k = counts[segIdx];
    if (k <= 0) return;
    for (let i = 0; i < k; i += 1) {
      const ratio = (i + 1) / (k + 1);
      const pos = seg.start + ratio * seg.length;
      const pt = seg.toPoint(pos);
      placements.push({
        x: pt.x,
        y: pt.y,
        wallSide: seg.side,
        rotationDeg: seg.rotationDeg,
      });
    }
  });

  return placements;
}

/**
 * Computes a clean orthogonal wall-hugging conduit/cabling route (`waypoints`)
 * from `sourcePt` (switch/rack) into a room's interior wall outlet, entering cleanly
 * near the room boundary/doorway and hugging the wall perimeter to avoid crossing open room space.
 */
export function computeRoomOutletConduitPath(
  sourcePt: Point,
  outlet: RoomWallOutletPlacement,
  room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'door'>,
  staggerIdx = 0
): Point[] {
  const insideRoom =
    sourcePt.x >= room.x &&
    sourcePt.x <= room.x + room.width &&
    sourcePt.y >= room.y &&
    sourcePt.y <= room.y + room.height;

  const stagger = (staggerIdx % 4) * 4;

  if (insideRoom) {
    if (Math.abs(sourcePt.x - outlet.x) <= 6 || Math.abs(sourcePt.y - outlet.y) <= 6) {
      return [];
    }
    return outlet.wallSide === 'top' || outlet.wallSide === 'bottom'
      ? [{ x: outlet.x, y: Math.round(sourcePt.y) }]
      : [{ x: Math.round(sourcePt.x), y: outlet.y }];
  }

  // Entry conduit point on the room's exterior edge closest to the source switch
  const entryX = Math.max(room.x + 10, Math.min(room.x + room.width - 10, sourcePt.x));
  const entryY = Math.max(room.y + 10, Math.min(room.y + room.height - 10, sourcePt.y));
  const corridorPt: Point = { x: Math.round(entryX), y: Math.round(entryY) };

  // Route cleanly: source -> orthogonal trunk -> room entry -> wall-hugging corner -> outlet
  const pts: Point[] = [];
  const trunkPt: Point =
    Math.abs(sourcePt.x - entryX) > Math.abs(sourcePt.y - entryY)
      ? { x: Math.round(entryX), y: Math.round(sourcePt.y + stagger) }
      : { x: Math.round(sourcePt.x + stagger), y: Math.round(entryY) };

  if (Math.hypot(trunkPt.x - sourcePt.x, trunkPt.y - sourcePt.y) > 8) {
    pts.push(trunkPt);
  }
  if (Math.hypot(corridorPt.x - trunkPt.x, corridorPt.y - trunkPt.y) > 8) {
    pts.push(corridorPt);
  }

  // Hug the room's wall toward the outlet
  const wallCorner: Point =
    outlet.wallSide === 'top' || outlet.wallSide === 'bottom'
      ? { x: corridorPt.x, y: outlet.y }
      : { x: outlet.x, y: corridorPt.y };

  if (
    Math.hypot(wallCorner.x - corridorPt.x, wallCorner.y - corridorPt.y) > 6 &&
    Math.hypot(wallCorner.x - outlet.x, wallCorner.y - outlet.y) > 6
  ) {
    pts.push(wallCorner);
  }

  return pts;
}

export interface WallJackPortUsage {
  capacity: number;
  used: number;
  available: number;
  connectedIds: string[];
}

export interface RoomWallJackCandidate {
  jack: NetworkElement;
  roomId: string;
  usage: WallJackPortUsage;
  hasFreePort: boolean;
  distancePx: number;
}

/**
 * Resolves the owning room ID for an element on a floor: prefers its explicit `roomId`
 * if that room still exists on the floor, otherwise checks spatial containment (12px wall tolerance).
 */
export function resolveElementRoomIdOnFloor(
  el: Pick<NetworkElement, 'x' | 'y' | 'roomId'>,
  site: Pick<SiteFloorPlan, 'rooms'>
): string | undefined {
  if (el.roomId && site.rooms.some((r) => r.id === el.roomId)) {
    return el.roomId;
  }
  return findContainingRoomId(el.x, el.y, site.rooms, 12);
}

/**
 * Calculates how many endpoint devices (computers / printers / etc.) are currently patched into
 * a given `wallJack` on `site` compared against its RJ45 port capacity (1 for single, 2 for dual).
 */
export function getWallJackPortUsage(
  jack: Pick<NetworkElement, 'id' | 'jackVariant'>,
  site: Pick<SiteFloorPlan, 'elements' | 'cables'>,
  excludeTargetId?: string
): WallJackPortUsage {
  const capacity = jack.jackVariant === 'dual' ? 2 : 1;
  const connected = new Set<string>();
  for (const c of site.cables) {
    if (c.sourceSwitchId === jack.id && c.targetElementId !== excludeTargetId) {
      connected.add(c.targetElementId);
    }
  }
  for (const el of site.elements) {
    if (el.id !== jack.id && el.id !== excludeTargetId && el.connectedSwitchId === jack.id) {
      connected.add(el.id);
    }
  }
  const connectedIds = Array.from(connected);
  const used = connectedIds.length;
  return {
    capacity,
    used,
    available: Math.max(0, capacity - used),
    connectedIds,
  };
}

/**
 * Finds all `wallJack` network points belonging to `roomId` on the given floor.
 */
export function findSameRoomWallJacks(
  roomId: string,
  site: Pick<SiteFloorPlan, 'rooms' | 'elements'>
): NetworkElement[] {
  if (!roomId) return [];
  return site.elements.filter(
    (el) => el.type === 'wallJack' && resolveElementRoomIdOnFloor(el, site) === roomId
  );
}

/**
 * Selects the best `wallJack` inside the same room as a newly added or moved computer/printer:
 * 1) Strictly limited to wall jacks in the same room (`roomId`).
 * 2) Prefers wall jacks with at least one free RJ45 port (`used < capacity`).
 * 3) Breaks ties by lowest port usage and then shortest Euclidean distance.
 */
export function findBestRoomWallJackForEndpoint(
  endpoint: { id?: string; x: number; y: number; roomId?: string },
  site: Pick<SiteFloorPlan, 'rooms' | 'elements' | 'cables'>
): RoomWallJackCandidate | null {
  const roomId = resolveElementRoomIdOnFloor(endpoint, site);
  if (!roomId) return null;

  const roomJacks = findSameRoomWallJacks(roomId, site);
  if (roomJacks.length === 0) return null;

  const candidates: RoomWallJackCandidate[] = roomJacks.map((jack) => {
    const usage = getWallJackPortUsage(jack, site, endpoint.id);
    return {
      jack,
      roomId,
      usage,
      hasFreePort: usage.available > 0,
      distancePx: Math.hypot(jack.x - endpoint.x, jack.y - endpoint.y),
    };
  });

  candidates.sort((a, b) => {
    if (a.hasFreePort !== b.hasFreePort) return a.hasFreePort ? -1 : 1;
    if (a.usage.used !== b.usage.used) return a.usage.used - b.usage.used;
    return a.distancePx - b.distancePx;
  });

  return candidates[0] ?? null;
}

/**
 * Determines the copper patch cord standard (`Cat6` / `Cat6A` / etc.) for connecting a computer
 * or printer to a wall jack, inheriting the jack's copper uplink standard when available.
 */
export function resolvePatchCableTypeForWallJack(
  jack: Pick<NetworkElement, 'id'>,
  site: Pick<SiteFloorPlan, 'cables'>,
  activeCableType: CableType = 'Cat6'
): CableType {
  const uplink = site.cables.find((c) => c.targetElementId === jack.id);
  if (uplink && !getCableTypeSpec(uplink.cableType).isFiber) {
    return uplink.cableType;
  }
  if (!getCableTypeSpec(activeCableType).isFiber) {
    return activeCableType;
  }
  return 'Cat6';
}
