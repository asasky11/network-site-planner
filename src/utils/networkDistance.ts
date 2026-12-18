import {
  DiscoveredNetworkDevice,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  calculateCableMetrics,
  DEFAULT_FLOOR_HEIGHT_METERS,
  getCableFullPoints,
  resolveCableAnchor,
} from './geometry';
import { roundDecimal } from './numberFormat';
import { findContainingRoomId } from './roomLayout';

export interface DeviceLocationDistance {
  buildingId: string | null;
  subFacilityName: string | null;
  floorName: string | null;
  roomName: string | null;
  deskName: string | null;
  locationNote: string | null;
  isMapped: boolean;
  directMeters: number | null;
  cableMeters: number | null;
  floorDelta: number;
  distanceSource: 'cable' | 'floorplan' | 'crossFloor' | 'unmapped';
  coreLabel: string | null;
}

export function computeDeviceLocationAndDistance(
  dev: DiscoveredNetworkDevice,
  sites: SiteFloorPlan[],
  subFacilities: SubFacility[]
): DeviceLocationDistance {
  const normMac = (dev.macAddress || '').trim().toLowerCase();
  const locationNote = (dev.assignedLocation || '').trim() || null;

  let targetFloor = dev.assignedFloorId
    ? sites.find((s) => s.id === dev.assignedFloorId)
    : undefined;
  let matchedEl = dev.matchedElementId
    ? targetFloor?.elements.find((e) => e.id === dev.matchedElementId)
    : undefined;

  if (!matchedEl) {
    for (const site of sites) {
      const hit = site.elements.find(
        (e) =>
          (dev.matchedElementId && e.id === dev.matchedElementId) ||
          (normMac &&
            normMac !== 'local' &&
            e.serialOrMac &&
            e.serialOrMac.trim().toLowerCase() === normMac) ||
          (dev.ipAddress && e.serialOrMac?.trim() === dev.ipAddress)
      );
      if (hit) {
        matchedEl = hit;
        targetFloor = site;
        break;
      }
    }
  }

  const explicitBuilding = dev.assignedBuildingId
    ? subFacilities.find((sf) => sf.id === dev.assignedBuildingId)
    : undefined;

  if (
    !targetFloor &&
    !matchedEl &&
    !dev.assignedRoomId &&
    !dev.assignedDeskId &&
    !explicitBuilding &&
    !locationNote
  ) {
    return {
      buildingId: null,
      subFacilityName: null,
      floorName: null,
      roomName: null,
      deskName: null,
      locationNote: null,
      isMapped: false,
      directMeters: null,
      cableMeters: null,
      floorDelta: 0,
      distanceSource: 'unmapped',
      coreLabel: null,
    };
  }

  const floor =
    targetFloor ??
    (explicitBuilding
      ? sites.find((s) => s.subFacilityId === explicitBuilding.id)
      : undefined) ??
    (dev.assignedRoomId || dev.assignedDeskId ? sites[0] : undefined);

  if (!floor) {
    return {
      buildingId: explicitBuilding?.id ?? null,
      subFacilityName: explicitBuilding?.name ?? null,
      floorName: null,
      roomName: null,
      deskName: null,
      locationNote,
      isMapped: Boolean(explicitBuilding || locationNote),
      directMeters: null,
      cableMeters: null,
      floorDelta: 0,
      distanceSource: 'unmapped',
      coreLabel: null,
    };
  }

  const subFacility =
    explicitBuilding ?? subFacilities.find((sf) => sf.id === floor.subFacilityId);
  const desk = dev.assignedDeskId
    ? (floor.desks ?? []).find((d) => d.id === dev.assignedDeskId)
    : undefined;
  let room = dev.assignedRoomId
    ? floor.rooms.find((r) => r.id === dev.assignedRoomId)
    : desk?.roomId
    ? floor.rooms.find((r) => r.id === desk.roomId)
    : undefined;
  if (!room && matchedEl) {
    const rid = findContainingRoomId(matchedEl.x, matchedEl.y, floor.rooms);
    if (rid) room = floor.rooms.find((r) => r.id === rid);
  }

  const devPoint = matchedEl
    ? { x: matchedEl.x, y: matchedEl.y }
    : desk
    ? { x: desk.x + desk.width / 2, y: desk.y + desk.height / 2 }
    : room
    ? { x: room.x + room.width / 2, y: room.y + room.height / 2 }
    : null;

  // Locate main network core (Rack / Core Switch / Gateway element)
  const siblingFloors = sites.filter((s) => s.subFacilityId === floor.subFacilityId);
  const candidateFloors = siblingFloors.length > 0 ? siblingFloors : sites;

  let coreFloor: SiteFloorPlan | undefined;
  let coreEl =
    floor.elements.find((e) => e.type === 'rack') ??
    floor.elements.find((e) => e.type === 'switch');

  if (coreEl) {
    coreFloor = floor;
  } else {
    for (const sf of candidateFloors) {
      const hit =
        sf.elements.find((e) => e.type === 'rack') ??
        sf.elements.find((e) => e.type === 'switch');
      if (hit) {
        coreFloor = sf;
        coreEl = hit;
        break;
      }
    }
  }

  // Cable distance if matchedEl has a drawn cable on the floor (including cross-floor riser links)
  let cableMeters: number | null = null;
  if (matchedEl) {
    const linkedCable = floor.cables.find(
      (c) => c.targetElementId === matchedEl!.id || c.sourceSwitchId === matchedEl!.id
    );
    if (linkedCable) {
      const anchor = resolveCableAnchor(linkedCable, floor.elements, floor, sites);
      const pts = getCableFullPoints(linkedCable, floor.elements, floor, sites);
      if (pts.length >= 2) {
        cableMeters = roundDecimal(
          calculateCableMetrics(
            pts,
            floor.pixelsPerMeter,
            undefined,
            linkedCable.cableType,
            anchor?.verticalMeters ?? 0
          ).totalMeters,
          1
        );
      }
    }
  }

  let directMeters: number | null = null;
  let floorDelta = 0;
  let distanceSource: DeviceLocationDistance['distanceSource'] = 'unmapped';

  if (devPoint && coreEl && coreFloor) {
    floorDelta = Math.abs((floor.floorNumber ?? 1) - (coreFloor.floorNumber ?? 1));
    const horizontalPx = Math.hypot(devPoint.x - coreEl.x, devPoint.y - coreEl.y);
    const horizontalM = horizontalPx / (floor.pixelsPerMeter || 25);
    const verticalM = floorDelta * DEFAULT_FLOOR_HEIGHT_METERS;
    directMeters = roundDecimal(horizontalM + verticalM, 1);
    distanceSource =
      cableMeters !== null ? 'cable' : floorDelta > 0 ? 'crossFloor' : 'floorplan';
  }

  return {
    buildingId: subFacility?.id ?? floor.subFacilityId ?? null,
    subFacilityName: subFacility?.name ?? null,
    floorName: targetFloor || matchedEl || room || desk ? floor.name : null,
    roomName: room?.name ?? null,
    deskName: desk?.name ?? null,
    locationNote,
    isMapped: Boolean(
      matchedEl ||
        desk ||
        room ||
        targetFloor ||
        explicitBuilding ||
        locationNote
    ),
    directMeters,
    cableMeters,
    floorDelta,
    distanceSource,
    coreLabel: coreEl ? `${coreEl.name}${coreFloor ? ` (${coreFloor.name})` : ''}` : null,
  };
}
