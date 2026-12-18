import {
  ArchitecturalWall,
  BuildingExtensionWing,
  BuildingSymbol,
  CableLink,
  CanvasAnnotation,
  EmployeeDesk,
  FloorRoom,
  NetworkElement,
  SiteFloorPlan,
} from '../types/network';
import {
  isPointInExtensionWing,
  isPointInsideMainFootprint,
  isSingleStoryExtension,
  resolveRoomExtensionWingId,
  resolveSymbolExtensionWingId,
} from './buildingExtensions';

let cloneIdSeq = 0;

function nextCloneUid(prefix: string): string {
  cloneIdSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${cloneIdSeq.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

/**
 * Checks whether a floor contains any drawn architectural rooms, devices, cables, walls,
 * annotations, building symbols, or attached blueprint image.
 */
export function hasFloorDrawnContent(site: SiteFloorPlan): boolean {
  return Boolean(
    site.floorplanUrl ||
      site.rooms.length > 0 ||
      site.desks.length > 0 ||
      site.elements.length > 0 ||
      site.cables.length > 0 ||
      site.walls.length > 0 ||
      (site.annotations?.length ?? 0) > 0 ||
      (site.buildingSymbols?.length ?? 0) > 0
  );
}

/**
 * Checks whether two floors belong to the same building (sub-facility).
 */
export function isSameBuildingFloor(
  a: Pick<SiteFloorPlan, 'subFacilityId'>,
  b: Pick<SiteFloorPlan, 'subFacilityId'>
): boolean {
  return (a.subFacilityId || '') === (b.subFacilityId || '');
}

/**
 * Returns all floors belonging to the same building as `floorId`, sorted by floorNumber.
 */
export function getSiblingFloorsSorted(
  floorId: string,
  sites: readonly SiteFloorPlan[]
): SiteFloorPlan[] {
  const source = sites.find((s) => s.id === floorId);
  if (!source) return [];

  const siblings = sites.filter((s) => isSameBuildingFloor(s, source));
  return [...siblings].sort((a, b) => (a.floorNumber ?? 0) - (b.floorNumber ?? 0));
}

/**
 * Returns the immediate next floor above `floorId` within the same building,
 * or `null` if the building has only one floor or `floorId` is already the top floor.
 */
export function getNextSiblingFloor(
  floorId: string,
  sites: readonly SiteFloorPlan[]
): SiteFloorPlan | null {
  const siblings = getSiblingFloorsSorted(floorId, sites);
  if (siblings.length <= 1) return null;
  const idx = siblings.findIndex((s) => s.id === floorId);
  if (idx < 0 || idx >= siblings.length - 1) return null;
  return siblings[idx + 1];
}

/**
 * Deep-clones the complete engineering plan (rooms, elements, remapped cable links, walls,
 * annotations, building symbols, scale & background) from `source` into `target`
 * while preserving `target`'s identity (`id`, `subFacilityId`, `floorNumber`, `siteCode`, `name`).
 */
export function cloneFloorPlanIntoTarget(
  source: SiteFloorPlan,
  target: SiteFloorPlan
): SiteFloorPlan {
  // Single-story attached extension wings (الأجزاء المستحدثة ذات الدور الواحد) NEVER propagate to upper floors!
  const sourceExtensions = source.buildingExtensions ?? [];
  const targetFloorNum = target.floorNumber ?? 2;
  const sourceFloorNum = source.floorNumber ?? 1;
  const isCloningUpward = targetFloorNum > sourceFloorNum;

  const excludedExtensions = sourceExtensions.filter((ext) =>
    isCloningUpward ? isSingleStoryExtension(ext) || targetFloorNum > (ext.storiesCount || 1) : false
  );
  const excludedExtIds = new Set(excludedExtensions.map((ext) => ext.id));

  const keptExtensionIdMap = new Map<string, string>();
  const clonedExtensions: BuildingExtensionWing[] = sourceExtensions
    .filter((ext) => !excludedExtIds.has(ext.id))
    .map((ext) => {
      const newExtId = nextCloneUid('ext');
      keptExtensionIdMap.set(ext.id, newExtId);
      return { ...ext, id: newExtId };
    });

  const isPointInExcludedExt = (x: number, y: number): boolean => {
    if (excludedExtensions.length === 0) return false;
    if (isPointInsideMainFootprint(x, y, source.buildingFootprint, 2)) return false;
    return excludedExtensions.some((ext) => isPointInExtensionWing(x, y, ext, 2));
  };

  const excludedRoomIds = new Set<string>();
  const roomIdMap = new Map<string, string>();
  const clonedRooms: FloorRoom[] = [];
  for (const room of source.rooms) {
    const ownerExtId =
      sourceExtensions.length > 0
        ? resolveRoomExtensionWingId(room, sourceExtensions, source.buildingFootprint)
        : null;
    if (ownerExtId && excludedExtIds.has(ownerExtId)) {
      excludedRoomIds.add(room.id);
      continue;
    }
    const newId = nextCloneUid('room');
    roomIdMap.set(room.id, newId);
    const remappedExtId =
      ownerExtId && keptExtensionIdMap.has(ownerExtId)
        ? keptExtensionIdMap.get(ownerExtId)
        : undefined;
    clonedRooms.push({
      ...room,
      id: newId,
      extensionWingId: remappedExtId,
      ...(room.outlinePoints
        ? { outlinePoints: room.outlinePoints.map((pt) => ({ x: pt.x, y: pt.y })) }
        : {}),
      ...(room.angledFacade ? { angledFacade: { ...room.angledFacade } } : {}),
      ...(room.openWallEdges && room.openWallEdges.length > 0
        ? { openWallEdges: [...room.openWallEdges] }
        : {}),
      ...(room.wallOpenings && room.wallOpenings.length > 0
        ? { wallOpenings: room.wallOpenings.map((op) => ({ ...op })) }
        : {}),
      ...(room.door ? { door: { ...room.door } } : {}),
      ...(room.doors ? { doors: room.doors.map((d) => ({ ...d })) } : {}),
      labelStyle: room.labelStyle ? { ...room.labelStyle } : undefined,
    });
  }
  // Remap inter-room connectedRoomId references cleanly inside cloned floor (drop links into excluded single-story rooms)
  clonedRooms.forEach((room) => {
    if (room.door?.connectedRoomId) {
      if (roomIdMap.has(room.door.connectedRoomId)) {
        room.door = { ...room.door, connectedRoomId: roomIdMap.get(room.door.connectedRoomId) };
      } else if (excludedRoomIds.has(room.door.connectedRoomId)) {
        room.door = { ...room.door, connectedRoomId: undefined };
      }
    }
    if (room.doors) {
      room.doors = room.doors.map((d) => {
        if (!d.connectedRoomId) return d;
        if (roomIdMap.has(d.connectedRoomId)) {
          return { ...d, connectedRoomId: roomIdMap.get(d.connectedRoomId) };
        }
        if (excludedRoomIds.has(d.connectedRoomId)) {
          return { ...d, connectedRoomId: undefined };
        }
        return d;
      });
    }
  });

  const clonedDesks: EmployeeDesk[] = source.desks
    .filter((desk) => {
      if (desk.roomId && excludedRoomIds.has(desk.roomId)) return false;
      if (isPointInExcludedExt(desk.x + desk.width / 2, desk.y + desk.height / 2)) return false;
      return true;
    })
    .map((desk) => ({
      ...desk,
      id: nextCloneUid('desk'),
      roomId: desk.roomId ? roomIdMap.get(desk.roomId) ?? desk.roomId : undefined,
      labelStyle: desk.labelStyle ? { ...desk.labelStyle } : undefined,
    }));

  // Two-pass element cloning preserves rackId and connectedSwitchId topology with fresh IDs
  const includedSourceElements = source.elements.filter((el) => {
    if (el.roomId && excludedRoomIds.has(el.roomId)) return false;
    if (isPointInExcludedExt(el.x, el.y)) return false;
    return true;
  });
  const excludedElementIds = new Set(
    source.elements
      .filter((el) => !includedSourceElements.includes(el))
      .map((el) => el.id)
  );
  const elIdMap = new Map<string, string>();
  includedSourceElements.forEach((el) => {
    elIdMap.set(el.id, nextCloneUid('el'));
  });

  const clonedElements: NetworkElement[] = includedSourceElements.map((el) => ({
    ...el,
    id: elIdMap.get(el.id)!,
    roomId: el.roomId ? roomIdMap.get(el.roomId) ?? undefined : undefined,
    serialOrMac: undefined,
    rackId: el.rackId && !excludedElementIds.has(el.rackId) ? elIdMap.get(el.rackId) ?? el.rackId : undefined,
    connectedSwitchId:
      el.connectedSwitchId && !excludedElementIds.has(el.connectedSwitchId)
        ? elIdMap.get(el.connectedSwitchId) ?? el.connectedSwitchId
        : undefined,
    connectedSwitchIds: el.connectedSwitchIds
      ? el.connectedSwitchIds
          .filter((id) => !excludedElementIds.has(id))
          .map((id) => elIdMap.get(id) ?? id)
      : undefined,
    labelStyle: el.labelStyle ? { ...el.labelStyle } : undefined,
    computerSpecs: el.computerSpecs ? { ...el.computerSpecs } : undefined,
    printerSpecs: el.printerSpecs ? { ...el.printerSpecs } : undefined,
  }));

  const clonedCables: CableLink[] = source.cables
    .filter(
      (cable) =>
        !excludedElementIds.has(cable.sourceSwitchId) &&
        !excludedElementIds.has(cable.targetElementId)
    )
    .map((cable) => ({
      ...cable,
      id: nextCloneUid('cable'),
      sourceSwitchId: elIdMap.get(cable.sourceSwitchId) ?? cable.sourceSwitchId,
      targetElementId: elIdMap.get(cable.targetElementId) ?? cable.targetElementId,
      waypoints: cable.waypoints.map((pt) => ({ x: pt.x, y: pt.y })),
      labelStyle: cable.labelStyle ? { ...cable.labelStyle } : undefined,
    }));

  const clonedWalls: ArchitecturalWall[] = source.walls
    .filter((wall) => !isPointInExcludedExt((wall.x1 + wall.x2) / 2, (wall.y1 + wall.y2) / 2))
    .map((wall) => ({
      ...wall,
      id: nextCloneUid('wall'),
      labelStyle: wall.labelStyle ? { ...wall.labelStyle } : undefined,
    }));

  const clonedAnnotations: CanvasAnnotation[] = (source.annotations ?? [])
    .filter((ann) => {
      if (ann.roomId && excludedRoomIds.has(ann.roomId)) return false;
      if (isPointInExcludedExt(ann.x, ann.y)) return false;
      return true;
    })
    .map((ann) => ({
      ...ann,
      id: nextCloneUid('ann'),
      roomId: ann.roomId ? roomIdMap.get(ann.roomId) ?? undefined : undefined,
    }));

  const clonedBuildingSymbols: BuildingSymbol[] = (source.buildingSymbols ?? [])
    .filter((sym) => {
      const symExtId =
        sourceExtensions.length > 0
          ? resolveSymbolExtensionWingId(sym, sourceExtensions, source.buildingFootprint, source.rooms)
          : null;
      return !(symExtId && excludedExtIds.has(symExtId));
    })
    .map((sym) => ({
      ...sym,
      id: nextCloneUid('bsym'),
      roomId: sym.roomId ? roomIdMap.get(sym.roomId) ?? undefined : undefined,
      labelStyle: sym.labelStyle ? { ...sym.labelStyle } : undefined,
    }));

  return {
    ...target,
    plannedRoomsCount: Math.max(target.plannedRoomsCount, clonedRooms.length),
    floorplanUrl: source.floorplanUrl,
    floorplanOpacity: source.floorplanOpacity,
    pixelsPerMeter: source.pixelsPerMeter,
    buildingFootprint: source.buildingFootprint
      ? {
          ...source.buildingFootprint,
          openSpace: null,
          outlinePoints: source.buildingFootprint.outlinePoints?.map((p) => ({ x: p.x, y: p.y })),
        }
      : null,
    ...(clonedExtensions.length > 0 ? { buildingExtensions: clonedExtensions } : { buildingExtensions: [] }),
    rooms: clonedRooms,
    desks: clonedDesks,
    elements: clonedElements,
    cables: clonedCables,
    walls: clonedWalls,
    annotations: clonedAnnotations,
    buildingSymbols: clonedBuildingSymbols,
  };
}
