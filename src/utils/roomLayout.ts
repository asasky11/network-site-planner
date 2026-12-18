import {
  BuildingAngledFacadeConfig,
  BuildingFootprint,
  BuildingOpenSpaceConfig,
  BuildingSymbol,
  BuildingSymbolType,
  EmployeeDesk,
  FloorRoom,
  OpenSpaceKind,
  Point,
  RoomMergeMode,
  RoomZoneKind,
  SiteFloorPlan,
} from '../types/network';
import {
  buildAngledFacadeOutlinePoints,
  clipRectToConvexPolygon,
  getFootprintWorldPolygon,
  insetConvexPolygon,
  isPolygonConvex,
  normalizeAngledFacadeConfig,
} from './angledFacade';
import {
  normalizeOpenSpaceConfig,
  resolveSiteOpenSpaceGeometry,
} from './sitePlotSpace';
import {
  resolveRoomExtensionWingId,
  resolveSymbolExtensionWingId,
} from './buildingExtensions';

export const DEFAULT_DESK_WIDTH = 44;
export const DEFAULT_DESK_HEIGHT = 24;

export interface AutoFloorLayoutResult {
  rooms: FloorRoom[];
  desks: EmployeeDesk[];
  footprint: BuildingFootprint;
}

export interface RoomZoneSpec {
  kind: RoomZoneKind;
  labelAr: string;
  defaultTitle: string;
  fillRgba: string;
  solidFill: string;
  strokeColor: string;
  badgeBg: string;
  badgeText: string;
}

export const ROOM_ZONE_SPECS: Record<RoomZoneKind, RoomZoneSpec> = {
  room: {
    kind: 'room',
    labelAr: 'غرفة / مكتب',
    defaultTitle: 'غرفة مدمجة',
    fillRgba: 'rgba(241, 245, 249, 0.72)',
    solidFill: '#f1f5f9',
    strokeColor: '#000000',
    badgeBg: '#f1f5f9',
    badgeText: '#0f172a',
  },
  space: {
    kind: 'space',
    labelAr: 'مساحة مفتوحة',
    defaultTitle: 'مساحة مفتوحة',
    fillRgba: 'rgba(224, 242, 254, 0.65)',
    solidFill: '#e0f2fe',
    strokeColor: '#0369a1',
    badgeBg: '#e0f2fe',
    badgeText: '#075985',
  },
  corridor: {
    kind: 'corridor',
    labelAr: 'ممر / موزع',
    defaultTitle: 'ممر حركة',
    fillRgba: 'rgba(241, 245, 249, 0.72)',
    solidFill: '#f1f5f9',
    strokeColor: '#94a3b8',
    badgeBg: '#e2e8f0',
    badgeText: '#334155',
  },
  entrance: {
    kind: 'entrance',
    labelAr: 'مدخل رئيسي / استقبال',
    defaultTitle: 'مدخل واستقبال',
    fillRgba: 'rgba(209, 250, 229, 0.65)',
    solidFill: '#d1fae5',
    strokeColor: '#047857',
    badgeBg: '#d1fae5',
    badgeText: '#065f46',
  },
  lobby: {
    kind: 'lobby',
    labelAr: 'بهو / صالة رئيسية',
    defaultTitle: 'بهو رئيسي',
    fillRgba: 'rgba(237, 233, 254, 0.65)',
    solidFill: '#ede9fe',
    strokeColor: '#5b21b6',
    badgeBg: '#ede9fe',
    badgeText: '#4c1d95',
  },
  restroom: {
    kind: 'restroom',
    labelAr: 'دورة مياه / حمام',
    defaultTitle: 'دورة مياه',
    fillRgba: 'rgba(236, 254, 255, 0.85)',
    solidFill: '#ecfeff',
    strokeColor: '#000000',
    badgeBg: '#cffafe',
    badgeText: '#155e75',
  },
};

export const ROOM_ZONE_LIST: readonly RoomZoneSpec[] = [
  ROOM_ZONE_SPECS.room,
  ROOM_ZONE_SPECS.restroom,
  ROOM_ZONE_SPECS.space,
  ROOM_ZONE_SPECS.corridor,
  ROOM_ZONE_SPECS.entrance,
  ROOM_ZONE_SPECS.lobby,
];

export function getRoomZoneSpec(kind?: RoomZoneKind | string | null): RoomZoneSpec {
  if (kind && kind in ROOM_ZONE_SPECS) {
    return ROOM_ZONE_SPECS[kind as RoomZoneKind];
  }
  return ROOM_ZONE_SPECS.room;
}

/**
 * Returns floor-space vertices of a FloorRoom (either its merged outline polygon or 4 rectangle corners).
 */
export function getRoomFloorPolygon(room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>): Point[] {
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return room.outlinePoints.map((p) => ({ x: room.x + p.x, y: room.y + p.y }));
  }
  return [
    { x: room.x, y: room.y },
    { x: room.x + room.width, y: room.y },
    { x: room.x + room.width, y: room.y + room.height },
    { x: room.x, y: room.y + room.height },
  ];
}

export function isPointInPolygon(x: number, y: number, poly: readonly Point[]): boolean {
  if (poly.length < 3) return false;
  // Boundary hit check for axis-aligned orthogonal segments
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[j];
    const b = poly[i];
    const onSeg =
      x >= Math.min(a.x, b.x) - 0.01 &&
      x <= Math.max(a.x, b.x) + 0.01 &&
      y >= Math.min(a.y, b.y) - 0.01 &&
      y <= Math.max(a.y, b.y) + 0.01 &&
      Math.abs((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) <=
        0.01 * (Math.hypot(b.x - a.x, b.y - a.y) + 1);
    if (onSeg) return true;
  }

  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInRoom(
  x: number,
  y: number,
  room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>
): boolean {
  if (x < room.x - 0.01 || x > room.x + room.width + 0.01) return false;
  if (y < room.y - 0.01 || y > room.y + room.height + 0.01) return false;
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return isPointInPolygon(x, y, getRoomFloorPolygon(room));
  }
  return true;
}

function isBroadCirculationZone(room: Pick<FloorRoom, 'zoneKind'>): boolean {
  return (
    room.zoneKind === 'corridor' ||
    room.zoneKind === 'space' ||
    room.zoneKind === 'lobby'
  );
}

function getRoomApproxAreaPx2(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints'>
): number {
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return computePolygonAreaPx2(room.outlinePoints);
  }
  return Math.max(1, room.width * room.height);
}

function compareSameLevelRoomSpecificity(
  a: { r: FloorRoom; index: number },
  b: { r: FloorRoom; index: number }
): number {
  // Prefer concrete rooms over broad corridors/open spaces when sharing a wall or overlapping
  const broadDiff = Number(isBroadCirculationZone(a.r)) - Number(isBroadCirculationZone(b.r));
  if (broadDiff !== 0) return broadDiff;
  // Prefer the smaller, more specific inner room over a giant outer container zone
  const areaDiff = getRoomApproxAreaPx2(a.r) - getRoomApproxAreaPx2(b.r);
  if (Math.abs(areaDiff) > 1) return areaDiff;
  return a.index - b.index;
}

export function findContainingRoomId(
  x: number,
  y: number,
  rooms: readonly FloorRoom[],
  margin: number = 0
): string | undefined {
  if (rooms.length === 0) return undefined;
  // Prefer concrete rooms over broad corridors/open spaces when overlapping or sharing a wall,
  // while preserving frontmost visual z-order (topmost room in `rooms` first, matching reorderRoom).
  const ranked = rooms
    .map((r, index) => ({ r, index, broad: isBroadCirculationZone(r) }))
    .sort((a, b) => {
      if (a.broad !== b.broad) return Number(a.broad) - Number(b.broad);
      return b.index - a.index;
    });

  for (const { r } of ranked) {
    if (isPointInRoom(x, y, r)) {
      return r.id;
    }
  }
  if (margin > 0) {
    for (const { r } of ranked) {
      if (isPointInRoomWithMargin(x, y, r, margin)) {
        return r.id;
      }
    }
  }
  return undefined;
}

function getRotatedSymbolAABB(sym: Pick<BuildingSymbol, 'x' | 'y' | 'width' | 'height' | 'rotationDeg'>): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
} {
  const hw = Math.max(4, sym.width || 24) / 2;
  const hh = Math.max(4, sym.height || 24) / 2;
  const rad = ((sym.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const halfW = hw * cos + hh * sin;
  const halfH = hw * sin + hh * cos;
  return {
    minX: sym.x - halfW,
    minY: sym.y - halfH,
    maxX: sym.x + halfW,
    maxY: sym.y + halfH,
    area: Math.max(1, halfW * 2 * halfH * 2),
  };
}

function computeRectOverlapArea(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  r: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height'>
): number {
  const ox = Math.max(0, Math.min(a.maxX, r.x + r.width) - Math.max(a.minX, r.x));
  const oy = Math.max(0, Math.min(a.maxY, r.y + r.height) - Math.max(a.minY, r.y));
  return ox * oy;
}

function distancePointToRoomPerimeterPx(
  x: number,
  y: number,
  room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>
): number {
  const poly = getRoomFloorPolygon(room);
  let best = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = pointToSegmentDistPx(x, y, a.x, a.y, b.x, b.y);
    if (d < best) best = d;
  }
  return best;
}

function isWallOpeningSymbolType(symbolType: BuildingSymbolType): boolean {
  return (
    symbolType === 'door_single' ||
    symbolType === 'door_double' ||
    symbolType === 'window'
  );
}

/**
 * Resolves the owning room for a building accessory (`BuildingSymbol`) using:
 * 1) Center containment / wall margin (preferring specific rooms over corridors/spaces),
 * 2) Wall-opening perimeter proximity (doors & windows mounted flush along a room wall),
 * 3) Bounding-box overlap (>= 40% of accessory body inside the room) for large/corner accessories.
 */
export function findBuildingSymbolOwnerRoomId(
  sym: Pick<BuildingSymbol, 'x' | 'y' | 'width' | 'height' | 'rotationDeg' | 'symbolType'>,
  rooms: readonly FloorRoom[],
  options?: { preferLowestLevel?: boolean; allowedLevel?: number }
): string | undefined {
  if (rooms.length === 0) return undefined;
  const preferLowestLevel = Boolean(options?.preferLowestLevel);
  const candidates = rooms
    .map((r, index) => ({ r, index, level: getRoomElevationLevel(r) }))
    .filter((entry) =>
      options?.allowedLevel === undefined ? true : entry.level === options.allowedLevel
    )
    .sort((a, b) => {
      if (a.level !== b.level) {
        return preferLowestLevel ? a.level - b.level : b.level - a.level;
      }
      return compareSameLevelRoomSpecificity(a, b);
    });

  if (candidates.length === 0) return undefined;

  // 1. Strict center containment
  for (const { r } of candidates) {
    if (isPointInRoom(sym.x, sym.y, r)) return r.id;
  }

  // 2. Wall margin around room border (18px for standard symbols, up to 26px for wider doors/windows)
  const isWallOpening = isWallOpeningSymbolType(sym.symbolType);
  const centerMargin = isWallOpening
    ? Math.max(18, Math.min(28, Math.max(sym.width || 24, sym.height || 24) * 0.45))
    : 18;
  for (const { r } of candidates) {
    if (isPointInRoomWithMargin(sym.x, sym.y, r, centerMargin)) return r.id;
  }

  // 3. Bounding-box overlap for accessories placed flush against a corner/wall inside the room
  const aabb = getRotatedSymbolAABB(sym);
  const minOverlapRatio = isWallOpening ? 0.22 : 0.4;
  let bestOverlapRoomId: string | undefined;
  let bestOverlapRatio = 0;
  let bestOverlapEntry: { r: FloorRoom; index: number; level: number } | null = null;

  for (const entry of candidates) {
    const overlapArea = computeRectOverlapArea(aabb, entry.r);
    if (overlapArea <= 0) continue;
    // For polygon rooms, also ensure at least one sample corner/edge midpoint falls inside the polygon
    if (entry.r.outlinePoints && entry.r.outlinePoints.length >= 3) {
      const cx = (Math.max(aabb.minX, entry.r.x) + Math.min(aabb.maxX, entry.r.x + entry.r.width)) / 2;
      const cy = (Math.max(aabb.minY, entry.r.y) + Math.min(aabb.maxY, entry.r.y + entry.r.height)) / 2;
      if (!isPointInRoomWithMargin(cx, cy, entry.r, 6)) continue;
    }
    const ratio = overlapArea / aabb.area;
    if (ratio < minOverlapRatio) continue;
    if (
      !bestOverlapEntry ||
      ratio > bestOverlapRatio + 0.05 ||
      (Math.abs(ratio - bestOverlapRatio) <= 0.05 &&
        compareSameLevelRoomSpecificity(entry, bestOverlapEntry) < 0)
    ) {
      bestOverlapRatio = ratio;
      bestOverlapRoomId = entry.r.id;
      bestOverlapEntry = entry;
    }
  }

  if (bestOverlapRoomId) return bestOverlapRoomId;

  // 4. For wall-mounted doors/windows only, check closest perimeter wall within half symbol thickness + 8px
  if (isWallOpening) {
    const wallReach = Math.max(20, Math.min(30, Math.min(sym.width || 24, sym.height || 24) * 0.55 + 6));
    let bestWallDist = Infinity;
    let bestWallRoomId: string | undefined;
    for (const { r } of candidates) {
      const dist = distancePointToRoomPerimeterPx(sym.x, sym.y, r);
      if (dist <= wallReach && dist < bestWallDist) {
        bestWallDist = dist;
        bestWallRoomId = r.id;
      }
    }
    if (bestWallRoomId) return bestWallRoomId;
  }

  return undefined;
}

export function computePolygonAreaPx2(poly: readonly Point[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    sum += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return Math.abs(sum) / 2;
}

export function getRoomAreaSqMeters(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints'>,
  pixelsPerMeter: number
): number {
  const ppm = Math.max(1, pixelsPerMeter || 25);
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return computePolygonAreaPx2(room.outlinePoints) / (ppm * ppm);
  }
  return (room.width / ppm) * (room.height / ppm);
}

/**
 * Returns true if a building accessory symbol occupies real floor area on the building slab
 * (e.g., staircases, stairwells, elevators, columns, risers, restrooms, HVAC, panels).
 * Wall-mounted openings (doors & windows) sit along walls and do not deduct floor slab area.
 */
export function isAreaConsumingBuildingSymbolType(symbolType: BuildingSymbolType): boolean {
  return symbolType !== 'door_single' && symbolType !== 'door_double' && symbolType !== 'window';
}

/**
 * Computes the real floor area (m²) occupied by a building accessory piece (e.g., staircase, elevator, column).
 * Wall openings (doors/windows) return 0 m².
 */
export function getBuildingSymbolAreaSqMeters(
  sym: Pick<BuildingSymbol, 'symbolType' | 'width' | 'height'>,
  pixelsPerMeter: number
): number {
  if (!isAreaConsumingBuildingSymbolType(sym.symbolType)) {
    return 0;
  }
  const ppm = Math.max(1, pixelsPerMeter || 25);
  return Math.max(0, (sym.width / ppm) * (sym.height / ppm));
}

export function getFootprintAreaSqMeters(
  fp:
    | Pick<BuildingFootprint, 'width' | 'height' | 'outlinePoints' | 'outlinePolygons' | 'outlineHoles'>
    | null
    | undefined,
  pixelsPerMeter: number
): number {
  if (!fp) return 0;
  const ppm = Math.max(1, pixelsPerMeter || 25);
  const ppm2 = ppm * ppm;
  let outerPx2 = 0;
  if (fp.outlinePolygons && fp.outlinePolygons.length > 0) {
    for (const poly of fp.outlinePolygons) {
      if (poly.length >= 3) outerPx2 += computePolygonAreaPx2(poly);
    }
  } else if (fp.outlinePoints && fp.outlinePoints.length >= 3) {
    outerPx2 = computePolygonAreaPx2(fp.outlinePoints);
  } else {
    outerPx2 = Math.max(0, fp.width * fp.height);
  }
  let holePx2 = 0;
  if (fp.outlineHoles && fp.outlineHoles.length > 0) {
    for (const hole of fp.outlineHoles) {
      if (hole.length >= 3) holePx2 += computePolygonAreaPx2(hole);
    }
  }
  return Math.max(0, (outerPx2 - holePx2) / ppm2);
}

export interface FloorAreaSummary {
  footprintAreaM2: number;
  roomsAreaM2: number;
  roomsCount: number;
  accessoriesAreaM2: number;
  accessoriesCount: number;
  totalUsedAreaM2: number;
  remainingFootprintAreaM2: number;
  overFootprintAreaM2: number;
  utilizationPercent: number;
  /** Number of attached single-story extension / annex wings on this floor (الأجزاء المستحدثة) */
  extensionsCount: number;
  /** Total footprint area in m² of all attached single-story extension wings (مساحة الأجزاء المستحدثة) */
  extensionsAreaM2: number;
  /** Rooms & corridors built inside extension wings (excluded from main building overflow!) */
  extensionRoomsCount: number;
  extensionRoomsAreaM2: number;
  extensionAccessoriesAreaM2: number;
  extensionUsedAreaM2: number;
  extensionRemainingAreaM2: number;
  /** Combined built-up area = main building footprint + attached extension wings */
  combinedBuiltAreaM2: number;
  /** Outdoor open space / parking lot area in m² (مساحة الفضاء ومواقف السيارات) */
  openSpaceAreaM2: number;
  /** Combined total site/land plot area = building footprint + outdoor open space */
  totalPlotAreaM2: number;
  /** Building footprint percentage of total plot area (نسبة البناء %) */
  buildingCoveragePercent: number;
  /** Outdoor open space percentage of total plot area (نسبة الفضاء %) */
  openSpacePercent: number;
  /** Calculated or configured parking bay capacity */
  parkingSpotsCount: number;
  hasOpenSpace: boolean;
  openSpaceKind: OpenSpaceKind | null;
}

/**
 * Authoritative floor area accounting: sums both Rooms/Corridors AND floor-area-consuming
 * Building Accessories (staircases, stairwells, elevators, columns, risers, restrooms, MEP units)
 * as pieces deducted from the MAIN building footprint slab area, while separately accounting for:
 * - Attached Single-Story Extension / Annex Wings (`buildingExtensions` — الأجزاء المستحدثة المرتبطة بالمبنى)
 * - Outdoor open space / parking lot (`openSpace` — مساحة الفضاء ومواقف السيارات).
 */
export function computeFloorAreaSummary(
  site: Pick<
    SiteFloorPlan,
    'buildingFootprint' | 'buildingExtensions' | 'rooms' | 'buildingSymbols' | 'pixelsPerMeter'
  >
): FloorAreaSummary {
  const ppm = Math.max(1, site.pixelsPerMeter || 25);
  const ppm2 = ppm * ppm;
  const footprintAreaM2 = getFootprintAreaSqMeters(site.buildingFootprint, ppm);
  const openSpaceGeom = resolveSiteOpenSpaceGeometry(site.buildingFootprint, ppm);
  const extensions = site.buildingExtensions ?? [];

  let extensionsAreaM2 = 0;
  for (const ext of extensions) {
    extensionsAreaM2 += Math.max(0, (ext.width * ext.height) / ppm2);
  }

  let roomsAreaM2 = 0;
  let roomsCount = 0;
  let extensionRoomsAreaM2 = 0;
  let extensionRoomsCount = 0;
  for (const r of site.rooms ?? []) {
    const rArea = getRoomAreaSqMeters(r, ppm);
    const extId =
      extensions.length > 0
        ? resolveRoomExtensionWingId(r, extensions, site.buildingFootprint)
        : null;
    if (extId) {
      extensionRoomsAreaM2 += rArea;
      extensionRoomsCount += 1;
    } else {
      roomsAreaM2 += rArea;
      roomsCount += 1;
    }
  }

  let accessoriesAreaM2 = 0;
  let accessoriesCount = 0;
  let extensionAccessoriesAreaM2 = 0;
  for (const sym of site.buildingSymbols ?? []) {
    const symArea = getBuildingSymbolAreaSqMeters(sym, ppm);
    if (symArea <= 0) continue;
    const extId =
      extensions.length > 0
        ? resolveSymbolExtensionWingId(sym, extensions, site.buildingFootprint, site.rooms)
        : null;
    if (extId) {
      extensionAccessoriesAreaM2 += symArea;
    } else {
      accessoriesAreaM2 += symArea;
      accessoriesCount += 1;
    }
  }

  const totalUsedAreaM2 = roomsAreaM2 + accessoriesAreaM2;
  const remainingFootprintAreaM2 =
    footprintAreaM2 > 0 ? Math.max(0, footprintAreaM2 - totalUsedAreaM2) : 0;
  const overFootprintAreaM2 =
    footprintAreaM2 > 0 ? Math.max(0, totalUsedAreaM2 - footprintAreaM2) : 0;
  const utilizationPercent =
    footprintAreaM2 > 0 ? Math.round((totalUsedAreaM2 / footprintAreaM2) * 100) : 0;

  const extensionUsedAreaM2 = extensionRoomsAreaM2 + extensionAccessoriesAreaM2;
  const extensionRemainingAreaM2 =
    extensionsAreaM2 > 0 ? Math.max(0, extensionsAreaM2 - extensionUsedAreaM2) : 0;
  const combinedBuiltAreaM2 = footprintAreaM2 + extensionsAreaM2;

  const openSpaceAreaM2 = openSpaceGeom?.openSpaceAreaM2 ?? 0;
  const totalPlotAreaM2 = openSpaceGeom
    ? Math.max(openSpaceGeom.totalPlotAreaM2, combinedBuiltAreaM2)
    : combinedBuiltAreaM2;
  const buildingCoveragePercent = openSpaceGeom
    ? openSpaceGeom.buildingCoveragePercent
    : combinedBuiltAreaM2 > 0
    ? 100
    : 0;
  const openSpacePercent = openSpaceGeom ? openSpaceGeom.openSpacePercent : 0;
  const parkingSpotsCount = openSpaceGeom?.parkingSpotsCount ?? 0;

  return {
    footprintAreaM2,
    roomsAreaM2,
    roomsCount,
    accessoriesAreaM2,
    accessoriesCount,
    totalUsedAreaM2,
    remainingFootprintAreaM2,
    overFootprintAreaM2,
    utilizationPercent,
    extensionsCount: extensions.length,
    extensionsAreaM2,
    extensionRoomsCount,
    extensionRoomsAreaM2,
    extensionAccessoriesAreaM2,
    extensionUsedAreaM2,
    extensionRemainingAreaM2,
    combinedBuiltAreaM2,
    openSpaceAreaM2,
    totalPlotAreaM2,
    buildingCoveragePercent,
    openSpacePercent,
    parkingSpotsCount,
    hasOpenSpace: Boolean(openSpaceGeom),
    openSpaceKind: openSpaceGeom?.config.kind ?? null,
  };
}

export function scaleRoomOutlinePoints(
  outlinePoints: readonly Point[] | undefined,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number
): Point[] | undefined {
  if (!outlinePoints || outlinePoints.length < 3) return undefined;
  const sx = fromWidth > 0 ? toWidth / fromWidth : 1;
  const sy = fromHeight > 0 ? toHeight / fromHeight : 1;
  return outlinePoints.map((p) => ({
    x: Math.round(p.x * sx * 100) / 100,
    y: Math.round(p.y * sy * 100) / 100,
  }));
}

export function areRoomsTouchingOrOverlapping(
  a: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height'>,
  b: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height'>,
  tolerancePx = 28
): boolean {
  const overlapX =
    a.x <= b.x + b.width + tolerancePx && b.x <= a.x + a.width + tolerancePx;
  const overlapY =
    a.y <= b.y + b.height + tolerancePx && b.y <= a.y + a.height + tolerancePx;
  return overlapX && overlapY;
}

function simplifyClosedPolygon(points: readonly Point[]): Point[] {
  if (points.length < 3) return [...points];
  const deduped: Point[] = [];
  for (const p of points) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.abs(prev.x - p.x) > 0.01 || Math.abs(prev.y - p.y) > 0.01) {
      deduped.push(p);
    }
  }
  if (
    deduped.length > 1 &&
    Math.abs(deduped[0].x - deduped[deduped.length - 1].x) <= 0.01 &&
    Math.abs(deduped[0].y - deduped[deduped.length - 1].y) <= 0.01
  ) {
    deduped.pop();
  }
  const clean: Point[] = [];
  const n = deduped.length;
  for (let i = 0; i < n; i += 1) {
    const prev = deduped[(i - 1 + n) % n];
    const curr = deduped[i];
    const next = deduped[(i + 1) % n];
    const cross = (curr.x - prev.x) * (next.y - curr.y) - (curr.y - prev.y) * (next.x - curr.x);
    if (Math.abs(cross) > 0.01) {
      clean.push(curr);
    }
  }
  return clean;
}

function isAxisAlignedRectangle(poly: readonly Point[], w: number, h: number): boolean {
  if (poly.length !== 4) return false;
  const xs = poly.map((p) => Math.round(p.x * 10) / 10);
  const ys = poly.map((p) => Math.round(p.y * 10) / 10);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return (
    Math.abs(minX) < 0.5 &&
    Math.abs(minY) < 0.5 &&
    Math.abs(maxX - w) < 0.5 &&
    Math.abs(maxY - h) < 0.5
  );
}

/**
 * Merges two or more FloorRooms (rectangles or previously merged polygons) into one unified space,
 * corridor, entrance, lobby, or larger room.
 * - `exact`: Computes the exact orthogonal outer perimeter union without internal dividing lines
 *   (falling back cleanly to enclosing rectangle if rooms have open space between them).
 * - `bounding`: Computes the tight enclosing rectangle spanning all selected boxes.
 */
export function mergeRoomsGeometry(
  roomsToMerge: readonly FloorRoom[],
  options: {
    mode?: RoomMergeMode;
    zoneKind?: RoomZoneKind;
    name?: string;
    id?: string;
  } = {}
): { room: FloorRoom; wasBridged: boolean } | null {
  if (roomsToMerge.length < 2) return null;

  const mode = options.mode ?? 'exact';
  const zoneKind: RoomZoneKind = options.zoneKind ?? 'space';
  const zoneSpec = getRoomZoneSpec(zoneKind);
  const trimmedName = options.name?.trim();
  const mergedName = trimmedName || zoneSpec.defaultTitle;

  const minX = Math.min(...roomsToMerge.map((r) => r.x));
  const minY = Math.min(...roomsToMerge.map((r) => r.y));
  const maxX = Math.max(...roomsToMerge.map((r) => r.x + r.width));
  const maxY = Math.max(...roomsToMerge.map((r) => r.y + r.height));
  const totalW = Math.max(10, Math.round((maxX - minX) * 100) / 100);
  const totalH = Math.max(10, Math.round((maxY - minY) * 100) / 100);

  if (mode === 'bounding') {
    return {
      wasBridged: true,
      room: {
        id: options.id ?? roomsToMerge[0].id,
        name: mergedName,
        x: minX,
        y: minY,
        width: totalW,
        height: totalH,
        zoneKind,
        labelStyle: { visible: true },
      },
    };
  }

  // Exact orthogonal 2D union over sorted grid coordinates
  const rawXs: number[] = [];
  const rawYs: number[] = [];
  for (const r of roomsToMerge) {
    for (const p of getRoomFloorPolygon(r)) {
      rawXs.push(p.x);
      rawYs.push(p.y);
    }
  }
  const sortUnique = (vals: number[]) => {
    const sorted = [...vals].sort((a, b) => a - b);
    const out: number[] = [];
    for (const v of sorted) {
      if (out.length === 0 || Math.abs(v - out[out.length - 1]) > 0.01) {
        out.push(v);
      }
    }
    return out;
  };
  const xs = sortUnique(rawXs);
  const ys = sortUnique(rawYs);

  if (xs.length < 2 || ys.length < 2) {
    return {
      wasBridged: false,
      room: {
        id: options.id ?? roomsToMerge[0].id,
        name: mergedName,
        x: minX,
        y: minY,
        width: totalW,
        height: totalH,
        zoneKind,
        labelStyle: { visible: true },
      },
    };
  }

  const cols = xs.length - 1;
  const rows = ys.length - 1;
  const filled: boolean[][] = Array.from({ length: cols }, () =>
    Array.from({ length: rows }, () => false)
  );
  const filledCells: Array<{ ci: number; ri: number; area: number; cx: number; cy: number }> = [];

  for (let ci = 0; ci < cols; ci += 1) {
    const mx = (xs[ci] + xs[ci + 1]) / 2;
    const cw = xs[ci + 1] - xs[ci];
    for (let ri = 0; ri < rows; ri += 1) {
      const my = (ys[ri] + ys[ri + 1]) / 2;
      const ch = ys[ri + 1] - ys[ri];
      if (roomsToMerge.some((r) => isPointInRoom(mx, my, r))) {
        filled[ci][ri] = true;
        filledCells.push({ ci, ri, area: cw * ch, cx: mx, cy: my });
      }
    }
  }

  // Verify single 4-connected region (so non-touching islands bridge cleanly into a continuous hall/corridor)
  let connected = filledCells.length > 0;
  if (filledCells.length > 0) {
    const visited = new Set<string>();
    const queue = [[filledCells[0].ci, filledCells[0].ri]];
    visited.add(`${filledCells[0].ci},${filledCells[0].ri}`);
    while (queue.length > 0) {
      const [c, r] = queue.shift()!;
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nc = c + dc;
        const nr = r + dr;
        const k = `${nc},${nr}`;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && filled[nc][nr] && !visited.has(k)) {
          visited.add(k);
          queue.push([nc, nr]);
        }
      }
    }
    connected = visited.size === filledCells.length;
  }

  if (!connected) {
    return {
      wasBridged: true,
      room: {
        id: options.id ?? roomsToMerge[0].id,
        name: mergedName,
        x: minX,
        y: minY,
        width: totalW,
        height: totalH,
        zoneKind,
        labelStyle: { visible: true },
      },
    };
  }

  // Extract directed CW boundary segments on the grid
  type GridEdge = { x1: number; y1: number; x2: number; y2: number };
  const edges: GridEdge[] = [];
  for (let ci = 0; ci < cols; ci += 1) {
    for (let ri = 0; ri < rows; ri += 1) {
      if (!filled[ci][ri]) continue;
      if (ri === 0 || !filled[ci][ri - 1]) {
        edges.push({ x1: xs[ci], y1: ys[ri], x2: xs[ci + 1], y2: ys[ri] });
      }
      if (ci === cols - 1 || !filled[ci + 1][ri]) {
        edges.push({ x1: xs[ci + 1], y1: ys[ri], x2: xs[ci + 1], y2: ys[ri + 1] });
      }
      if (ri === rows - 1 || !filled[ci][ri + 1]) {
        edges.push({ x1: xs[ci + 1], y1: ys[ri + 1], x2: xs[ci], y2: ys[ri + 1] });
      }
      if (ci === 0 || !filled[ci - 1][ri]) {
        edges.push({ x1: xs[ci], y1: ys[ri + 1], x2: xs[ci], y2: ys[ri] });
      }
    }
  }

  const keyPt = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  const outgoing = new Map<string, number[]>();
  edges.forEach((e, idx) => {
    const k = keyPt(e.x1, e.y1);
    const list = outgoing.get(k) ?? [];
    list.push(idx);
    outgoing.set(k, list);
  });

  const used = new Set<number>();
  const loops: Point[][] = [];

  for (let i = 0; i < edges.length; i += 1) {
    if (used.has(i)) continue;
    const poly: Point[] = [];
    let currIdx: number | undefined = i;
    while (currIdx !== undefined && !used.has(currIdx)) {
      used.add(currIdx);
      const e = edges[currIdx];
      poly.push({ x: e.x1 - minX, y: e.y1 - minY });
      const endKey = keyPt(e.x2, e.y2);
      const cands = (outgoing.get(endKey) ?? []).filter((idx) => !used.has(idx));
      if (cands.length === 0) break;
      if (cands.length === 1) {
        currIdx = cands[0];
      } else {
        // Rightmost turn preserves outer contour without self-crossing at kissing vertices
        const vx = e.x2 - e.x1;
        const vy = e.y2 - e.y1;
        let bestCand = cands[0];
        let bestTurn = -Infinity;
        for (const cand of cands) {
          const ne = edges[cand];
          const nx = ne.x2 - ne.x1;
          const ny = ne.y2 - ne.y1;
          const cross = vx * ny - vy * nx;
          if (cross > bestTurn) {
            bestTurn = cross;
            bestCand = cand;
          }
        }
        currIdx = bestCand;
      }
    }
    const simplified = simplifyClosedPolygon(poly);
    if (simplified.length >= 3) loops.push(simplified);
  }

  // Pick outer perimeter (largest area loop)
  loops.sort((a, b) => computePolygonAreaPx2(b) - computePolygonAreaPx2(a));
  const outer = loops[0];
  if (!outer) return null;

  const isPlainRect = isAxisAlignedRectangle(outer, totalW, totalH);
  // Place label at largest filled interior cell center if irregular polygon so label never lands in cut-out corner
  let labelStyle: FloorRoom['labelStyle'] = { visible: true };
  if (!isPlainRect && filledCells.length > 0) {
    const largest = [...filledCells].sort((a, b) => b.area - a.area)[0];
    const centerTestX = minX + totalW / 2;
    const centerTestY = minY + totalH / 2;
    const candidateRoom = { x: minX, y: minY, width: totalW, height: totalH, outlinePoints: outer };
    if (!isPointInRoom(centerTestX, centerTestY, candidateRoom)) {
      labelStyle = {
        visible: true,
        offsetX: Math.round(largest.cx - centerTestX),
        offsetY: Math.round(largest.cy - centerTestY),
      };
    }
  }

  return {
    wasBridged: false,
    room: {
      id: options.id ?? roomsToMerge[0].id,
      name: mergedName,
      x: minX,
      y: minY,
      width: totalW,
      height: totalH,
      zoneKind,
      ...(isPlainRect ? {} : { outlinePoints: outer }),
      labelStyle,
    },
  };
}

export const FLOORPLAN_SHEET_WIDTH = 1200;
export const FLOORPLAN_SHEET_HEIGHT = 760;
export const DEFAULT_CORRIDOR_THICKNESS = 80;
export const DEFAULT_CORRIDOR_LENGTH = 560;

/**
 * Computes optimal non-overlapping coordinates and dimensions for inserting a corridor (`zoneKind: 'corridor'`)
 * on the active building floor (horizontal or vertical), automatically aligning with existing rooms or centering on the sheet.
 */
export function computeNextCorridorPlacement(
  existingRooms: readonly FloorRoom[],
  orientation: 'horizontal' | 'vertical' = 'horizontal'
): Omit<FloorRoom, 'id'> {
  const existingCorridors = existingRooms.filter((r) => r.zoneKind === 'corridor');
  const nonCorridorRooms = existingRooms.filter((r) => r.zoneKind !== 'corridor');
  const nextIndex = existingCorridors.length + 1;
  const name =
    nextIndex === 1
      ? 'الممر الرئيسي'
      : `ممر حركة ${nextIndex}`;

  if (nonCorridorRooms.length === 0) {
    const stepShift = existingCorridors.length * 95;
    if (orientation === 'vertical') {
      const width = DEFAULT_CORRIDOR_THICKNESS;
      const height = 460;
      const baseX = Math.round((FLOORPLAN_SHEET_WIDTH - width) / 2 / 10) * 10;
      const x = Math.min(FLOORPLAN_SHEET_WIDTH - width - 40, baseX + stepShift);
      const y = Math.round((FLOORPLAN_SHEET_HEIGHT - height) / 2 / 10) * 10;
      return {
        name,
        x,
        y,
        width,
        height,
        zoneKind: 'corridor',
        labelStyle: { visible: true, orientation: 'vertical' },
      };
    }
    const width = DEFAULT_CORRIDOR_LENGTH;
    const height = DEFAULT_CORRIDOR_THICKNESS;
    const x = Math.round((FLOORPLAN_SHEET_WIDTH - width) / 2 / 10) * 10;
    const baseY = Math.round((FLOORPLAN_SHEET_HEIGHT - height) / 2 / 10) * 10;
    const y = Math.min(FLOORPLAN_SHEET_HEIGHT - height - 40, baseY + stepShift);
    return {
      name,
      x,
      y,
      width,
      height,
      zoneKind: 'corridor',
      labelStyle: { visible: true, orientation: 'horizontal' },
    };
  }

  const minX = Math.min(...nonCorridorRooms.map((r) => r.x));
  const maxX = Math.max(...nonCorridorRooms.map((r) => r.x + r.width));
  const minY = Math.min(...nonCorridorRooms.map((r) => r.y));
  const maxY = Math.max(...nonCorridorRooms.map((r) => r.y + r.height));
  const spanW = Math.max(240, maxX - minX);
  const spanH = Math.max(180, maxY - minY);

  if (orientation === 'vertical') {
    const width = DEFAULT_CORRIDOR_THICKNESS;
    const height = spanH;
    const sortedCols = [...new Set(nonCorridorRooms.map((r) => Math.round(r.x)))].sort((a, b) => a - b);
    let x = Math.round((minX + maxX - width) / 2 / 10) * 10;
    if (sortedCols.length >= 2 && existingCorridors.length === 0) {
      const midColIdx = Math.floor(sortedCols.length / 2) - 1;
      const leftRoom = nonCorridorRooms.find((r) => Math.round(r.x) === sortedCols[midColIdx]);
      if (leftRoom) {
        x = Math.round((leftRoom.x + leftRoom.width) / 10) * 10;
      }
    } else if (existingCorridors.length > 0) {
      x = Math.min(FLOORPLAN_SHEET_WIDTH - width - 30, maxX + 10 + (existingCorridors.length - 1) * (width + 10));
    }
    return {
      name,
      x,
      y: minY,
      width,
      height,
      zoneKind: 'corridor',
      labelStyle: { visible: true, orientation: 'vertical' },
    };
  }

  // Horizontal corridor: place between room rows if 2+ rows exist, or directly below/above rooms
  const width = spanW;
  const height = DEFAULT_CORRIDOR_THICKNESS;
  const sortedRows = [...new Set(nonCorridorRooms.map((r) => Math.round(r.y)))].sort((a, b) => a - b);
  let y = Math.min(FLOORPLAN_SHEET_HEIGHT - height - 30, maxY + 10);

  if (sortedRows.length >= 2 && existingCorridors.length === 0) {
    const firstRowRooms = nonCorridorRooms.filter((r) => Math.abs(r.y - sortedRows[0]) <= 15);
    const firstRowBottom = Math.max(...firstRowRooms.map((r) => r.y + r.height));
    const secondRowTop = sortedRows[1];
    if (secondRowTop - firstRowBottom >= height - 10) {
      y = Math.round((firstRowBottom + (secondRowTop - firstRowBottom - height) / 2) / 10) * 10;
    } else {
      y = Math.round(firstRowBottom / 10) * 10;
    }
  } else if (existingCorridors.length > 0) {
    const allMaxY = Math.max(...existingRooms.map((r) => r.y + r.height));
    y =
      allMaxY + height + 20 <= FLOORPLAN_SHEET_HEIGHT - 20
        ? Math.round((allMaxY + 10) / 10) * 10
        : Math.max(20, Math.round((minY - height - 10) / 10) * 10);
  }

  return {
    name,
    x: minX,
    y,
    width,
    height,
    zoneKind: 'corridor',
    labelStyle: { visible: true, orientation: 'horizontal' },
  };
}

/**
 * Creates a clean centered Building Footprint (مسطح البناء) slab in floorplan pixel coordinates,
 * supporting large real-world complexes (up to 300m × 300m) and optional outdoor open-space / parking config.
 */
export function createDefaultBuildingFootprint(
  widthMeters: number = 30,
  heightMeters: number = 18,
  pixelsPerMeter: number = 25,
  options?: {
    centerX?: number;
    centerY?: number;
    openSpace?: BuildingOpenSpaceConfig | null;
    angledFacade?: BuildingAngledFacadeConfig | null;
    name?: string;
  }
): BuildingFootprint {
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const minPx = Math.max(10, Math.round(ppm * 1));
  const safeWidthM = Math.max(1, Math.min(300, Number(widthMeters) || 30));
  const safeHeightM = Math.max(1, Math.min(300, Number(heightMeters) || 18));
  const wPx = Math.max(minPx, Math.round(safeWidthM * ppm));
  const hPx = Math.max(minPx, Math.round(safeHeightM * ppm));
  const cx = Number.isFinite(options?.centerX) ? Number(options?.centerX) : FLOORPLAN_SHEET_WIDTH / 2;
  const cy = Number.isFinite(options?.centerY) ? Number(options?.centerY) : FLOORPLAN_SHEET_HEIGHT / 2;
  const normalizedOpenSpace = normalizeOpenSpaceConfig(options?.openSpace);
  const normalizedAngled = normalizeAngledFacadeConfig(options?.angledFacade);
  const outlinePoints = normalizedAngled
    ? buildAngledFacadeOutlinePoints(wPx, hPx, ppm, normalizedAngled)
    : undefined;

  return {
    name: options?.name || (normalizedAngled ? 'مسطح بناء بواجهة مائلة' : 'مسطح البناء'),
    x: Math.round(cx - wPx / 2),
    y: Math.round(cy - hPx / 2),
    width: wPx,
    height: hPx,
    autoFitToBounds: false,
    ...(outlinePoints && outlinePoints.length >= 3 ? { outlinePoints } : {}),
    ...(normalizedAngled ? { angledFacade: normalizedAngled } : {}),
    ...(normalizedOpenSpace ? { openSpace: normalizedOpenSpace } : {}),
  };
}

/**
 * Computes a clean Building Footprint (مسطح البناء) flush with the outer bounds of the given rooms.
 */
export function computeFootprintEnvelopeForRooms(
  rooms: readonly FloorRoom[],
  padding: number = 0
): BuildingFootprint {
  if (rooms.length === 0) {
    return createDefaultBuildingFootprint();
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rooms) {
    if (r.outlinePoints && r.outlinePoints.length >= 3) {
      for (const pt of r.outlinePoints) {
        minX = Math.min(minX, r.x + pt.x);
        minY = Math.min(minY, r.y + pt.y);
        maxX = Math.max(maxX, r.x + pt.x);
        maxY = Math.max(maxY, r.y + pt.y);
      }
    } else {
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
    }
  }
  if (padding === 0) {
    return {
      name: 'مسطح البناء',
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.max(40, Math.round(maxX - minX)),
      height: Math.max(40, Math.round(maxY - minY)),
      autoFitToBounds: true,
    };
  }
  return {
    name: 'مسطح البناء',
    x: Math.round((minX - padding) / 10) * 10,
    y: Math.round((minY - padding) / 10) * 10,
    width: Math.max(120, Math.round((maxX - minX + padding * 2) / 10) * 10),
    height: Math.max(100, Math.round((maxY - minY + padding * 2) / 10) * 10),
  };
}

export function buildAutoRoomLayout(
  roomsCount: number,
  desksCount: number,
  idFactory: (prefix: string) => string,
  options?: { includeCorridor?: boolean; footprint?: BuildingFootprint | null }
): AutoFloorLayoutResult {
  const safeRooms = Math.max(0, Math.min(30, Math.round(roomsCount)));
  const safeDesks = Math.max(0, Math.min(150, Math.round(desksCount)));
  const includeCorridor = Boolean(options?.includeCorridor);
  const existingFp = options?.footprint ?? null;

  const rooms: FloorRoom[] = [];
  const desks: EmployeeDesk[] = [];

  if (safeRooms === 0) {
    const fp = existingFp ?? createDefaultBuildingFootprint();
    if (includeCorridor) {
      rooms.push({
        id: idFactory('corridor'),
        name: 'الممر الرئيسي',
        x: fp.x + 16,
        y: Math.round((fp.y + (fp.height - DEFAULT_CORRIDOR_THICKNESS) / 2) / 10) * 10,
        width: Math.max(120, fp.width - 32),
        height: DEFAULT_CORRIDOR_THICKNESS,
        zoneKind: 'corridor',
        labelStyle: { visible: true, orientation: 'horizontal' },
      });
    }
    const cols = Math.max(1, Math.min(6, safeDesks));
    const rows = Math.max(1, Math.ceil(safeDesks / cols));
    const innerPad = 24;
    const availW = Math.max(140, fp.width - innerPad * 2);
    const availH = Math.max(100, fp.height - innerPad * 2);
    const stepX = cols > 1 ? Math.min(72, Math.floor((availW - DEFAULT_DESK_WIDTH) / (cols - 1))) : 0;
    const stepY = rows > 1 ? Math.min(56, Math.floor((availH - DEFAULT_DESK_HEIGHT) / (rows - 1))) : 0;
    const gridW = (cols - 1) * stepX + DEFAULT_DESK_WIDTH;
    const gridH = (rows - 1) * stepY + DEFAULT_DESK_HEIGHT;
    const startX = Math.round(fp.x + (fp.width - gridW) / 2);
    const startY = Math.round(fp.y + (fp.height - gridH) / 2);
    for (let d = 0; d < safeDesks; d += 1) {
      const col = d % cols;
      const row = Math.floor(d / cols);
      desks.push({
        id: idFactory('desk'),
        name: `مكتب ${d + 1}`,
        x: startX + col * stepX,
        y: startY + row * stepY,
        width: DEFAULT_DESK_WIDTH,
        height: DEFAULT_DESK_HEIGHT,
        rotationDeg: 0,
        requiredJacks: 2,
      });
    }
    return { rooms, desks, footprint: fp };
  }

  // Distribute employee desks inside the rooms (rooms house the desks)
  const desksPerRoomBase = Math.floor(safeDesks / safeRooms);
  const desksRemainder = safeDesks % safeRooms;

  const maxDesksInAnyRoom = desksPerRoomBase + (desksRemainder > 0 ? 1 : 0);
  const deskColsInsideRoom = maxDesksInAnyRoom <= 1 ? 1 : maxDesksInAnyRoom <= 4 ? 2 : 3;
  const maxDeskRowsInsideRoom = Math.max(1, Math.ceil(maxDesksInAnyRoom / deskColsInsideRoom));

  const gap = existingFp ? 12 : 20;
  const roomColumns =
    includeCorridor && safeRooms >= 2
      ? Math.max(1, Math.min(4, Math.ceil(safeRooms / 2)))
      : Math.max(1, Math.min(4, safeRooms));
  const roomRows = Math.max(1, Math.ceil(safeRooms / roomColumns));
  const corridorSplitRow = includeCorridor ? Math.max(1, Math.floor(roomRows / 2)) : -1;

  let roomW: number;
  let roomH: number;
  let corridorH: number;
  let totalGridW: number;
  let startX: number;
  let startY: number;

  if (existingFp) {
    // Fit rooms, central corridor, and desks strictly INSIDE the existing Building Footprint (مسطح البناء)
    const wallPad = 14;
    const innerW = Math.max(180, existingFp.width - wallPad * 2);
    const innerH = Math.max(140, existingFp.height - wallPad * 2);
    corridorH = includeCorridor ? Math.min(DEFAULT_CORRIDOR_THICKNESS, Math.max(46, Math.round(innerH * 0.2))) : 0;
    const corridorGapTotal = includeCorridor ? corridorH + gap : 0;
    roomW = Math.max(70, Math.floor((innerW - (roomColumns - 1) * gap) / roomColumns));
    roomH = Math.max(64, Math.floor((innerH - (roomRows - 1) * gap - corridorGapTotal) / roomRows));
    totalGridW = roomColumns * roomW + (roomColumns - 1) * gap;
    const totalGridH = roomRows * roomH + (roomRows - 1) * gap + corridorGapTotal;
    startX = Math.round(existingFp.x + (existingFp.width - totalGridW) / 2);
    startY = Math.round(existingFp.y + (existingFp.height - totalGridH) / 2);
  } else {
    roomW = safeDesks === 0 ? 225 : Math.max(200, deskColsInsideRoom * 68 + 44);
    roomH = safeDesks === 0 ? 180 : Math.max(175, maxDeskRowsInsideRoom * 58 + 68);
    corridorH = includeCorridor ? DEFAULT_CORRIDOR_THICKNESS : 0;
    totalGridW = roomColumns * roomW + (roomColumns - 1) * gap;
    const totalGridH =
      roomRows * roomH +
      (roomRows - 1) * gap +
      (includeCorridor ? corridorH + gap : 0);
    startX = Math.max(40, Math.round((FLOORPLAN_SHEET_WIDTH - totalGridW) / 2 / 10) * 10);
    startY = Math.max(40, Math.round((FLOORPLAN_SHEET_HEIGHT - totalGridH) / 2 / 10) * 10);
  }

  const fpWorldPoly =
    existingFp?.outlinePoints && existingFp.outlinePoints.length >= 3
      ? getFootprintWorldPolygon(existingFp)
      : null;
  const fpConvexInsetPoly =
    fpWorldPoly && isPolygonConvex(fpWorldPoly)
      ? insetConvexPolygon(fpWorldPoly, 10)
      : null;

  let globalDeskIndex = 1;

  for (let i = 0; i < safeRooms; i += 1) {
    const col = i % roomColumns;
    const row = Math.floor(i / roomColumns);
    const extraCorridorShift =
      includeCorridor && roomRows >= 2 && row >= corridorSplitRow ? corridorH + gap : 0;
    const rx = startX + col * (roomW + gap);
    const ry = startY + row * (roomH + gap) + extraCorridorShift;

    const roomId = idFactory('room');
    const rawRect = { x: rx, y: ry, width: roomW, height: roomH };
    let finalRoom: FloorRoom = {
      id: roomId,
      name: `غرفة ${i + 1}`,
      x: rx,
      y: ry,
      width: roomW,
      height: roomH,
    };

    if (fpConvexInsetPoly && fpConvexInsetPoly.length >= 3) {
      const corners = [
        { x: rx, y: ry },
        { x: rx + roomW, y: ry },
        { x: rx + roomW, y: ry + roomH },
        { x: rx, y: ry + roomH },
      ];
      const allInside = corners.every((c) => isPointInPolygon(c.x, c.y, fpConvexInsetPoly));
      if (!allInside) {
        const clipped = clipRectToConvexPolygon(rawRect, fpConvexInsetPoly);
        if (clipped.length >= 3 && computePolygonAreaPx2(clipped) >= 900) {
          const minCx = Math.min(...clipped.map((p) => p.x));
          const minCy = Math.min(...clipped.map((p) => p.y));
          const maxCx = Math.max(...clipped.map((p) => p.x));
          const maxCy = Math.max(...clipped.map((p) => p.y));
          const cw = Math.max(30, Math.round(maxCx - minCx));
          const ch = Math.max(30, Math.round(maxCy - minCy));
          const localClipped = clipped.map((p) => ({
            x: Math.round((p.x - minCx) * 10) / 10,
            y: Math.round((p.y - minCy) * 10) / 10,
          }));
          const isAxisRect =
            localClipped.length === 4 &&
            localClipped.every(
              (p) =>
                (Math.abs(p.x) < 1 || Math.abs(p.x - cw) < 1) &&
                (Math.abs(p.y) < 1 || Math.abs(p.y - ch) < 1)
            );
          finalRoom = {
            id: roomId,
            name: `غرفة ${i + 1}`,
            x: Math.round(minCx),
            y: Math.round(minCy),
            width: cw,
            height: ch,
            ...(isAxisRect ? {} : { outlinePoints: localClipped }),
          };
        }
      }
    }

    rooms.push(finalRoom);

    const desksForThisRoom = desksPerRoomBase + (i < desksRemainder ? 1 : 0);
    const cols = desksForThisRoom <= 1 ? 1 : desksForThisRoom <= 4 ? 2 : 3;
    const dRows = Math.max(1, Math.ceil(desksForThisRoom / cols));
    const roomWorldPoly = getRoomFloorPolygon(finalRoom);
    const roomCentroid = roomWorldPoly.reduce(
      (acc, p) => ({ x: acc.x + p.x / roomWorldPoly.length, y: acc.y + p.y / roomWorldPoly.length }),
      { x: 0, y: 0 }
    );

    for (let j = 0; j < desksForThisRoom; j += 1) {
      const dCol = j % cols;
      const dRow = Math.floor(j / cols);
      const padX = Math.min(18, Math.max(8, Math.floor(finalRoom.width * 0.1)));
      const padTop = Math.min(54, Math.max(30, Math.floor(finalRoom.height * 0.3)));
      const cellW = Math.max(24, (finalRoom.width - padX * 2) / cols);
      const cellH = Math.max(24, (finalRoom.height - padTop - 12) / dRows);
      let dx = finalRoom.x + padX + dCol * cellW + cellW / 2;
      let dy = finalRoom.y + padTop + dRow * cellH + Math.min(16, cellH / 2);

      if (finalRoom.outlinePoints && !isPointInRoom(dx, dy, finalRoom)) {
        // Pull desk smoothly toward room interior centroid so it stays strictly inside angled wall
        for (const t of [0.35, 0.6, 0.85, 1]) {
          const candX = dx + (roomCentroid.x - dx) * t;
          const candY = dy + (roomCentroid.y - dy) * t;
          if (isPointInRoom(candX, candY, finalRoom)) {
            dx = candX;
            dy = candY;
            break;
          }
        }
      }

      desks.push({
        id: idFactory('desk'),
        name: `مكتب ${globalDeskIndex}`,
        roomId,
        x: Math.round(dx),
        y: Math.round(dy),
        width: DEFAULT_DESK_WIDTH,
        height: DEFAULT_DESK_HEIGHT,
        rotationDeg: 0,
        requiredJacks: 2,
      });
      globalDeskIndex += 1;
    }
  }

  if (includeCorridor) {
    const corridorY =
      roomRows >= 2
        ? startY + corridorSplitRow * roomH + (corridorSplitRow - 1) * gap + gap
        : startY + roomH + gap;
    rooms.push({
      id: idFactory('corridor'),
      name: 'الممر الرئيسي',
      x: startX,
      y: corridorY,
      width: totalGridW,
      height: corridorH,
      zoneKind: 'corridor',
      labelStyle: { visible: true, orientation: 'horizontal' },
    });
  }

  const footprint = existingFp ?? computeFootprintEnvelopeForRooms(rooms, 18);
  return { rooms, desks, footprint };
}

function pointToSegmentDistPx(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Checks whether point `(x, y)` lies inside `room` or within `margin` px of its perimeter walls
 * (so wall-mounted RJ45 outlets, doors, and windows on a room's border move cleanly with the room).
 */
export function isPointInRoomWithMargin(
  x: number,
  y: number,
  room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>,
  margin = 8
): boolean {
  if (x < room.x - margin || x > room.x + room.width + margin) return false;
  if (y < room.y - margin || y > room.y + room.height + margin) return false;
  if (isPointInRoom(x, y, room)) return true;
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    const poly = getRoomFloorPolygon(room);
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (pointToSegmentDistPx(x, y, a.x, a.y, b.x, b.y) <= margin) {
        return true;
      }
    }
    return false;
  }
  return true;
}

export interface RoomMoveMembership {
  roomId: string;
  elementIds: string[];
  deskIds: string[];
  symbolIds: string[];
  annotationIds: string[];
  wallIds?: string[];
  cableWaypointIndices: Record<string, number[]>;
}

/**
 * Captures ALL points, devices, desks, building accessories (doors, windows, HVAC, columns, stairs),
 * interior partition walls, annotations, and cable waypoints belonging inside (or mounted on the
 * perimeter wall of) `roomId` right before a room drag begins, preventing accidental scooping of
 * neighboring rooms' items while dragging across them.
 */
export function collectRoomMoveMembership(
  site: SiteFloorPlan,
  roomId: string,
  margin = 12
): RoomMoveMembership {
  const room = site.rooms.find((r) => r.id === roomId);
  if (!room) {
    return {
      roomId,
      elementIds: [],
      deskIds: [],
      symbolIds: [],
      annotationIds: [],
      wallIds: [],
      cableWaypointIndices: {},
    };
  }

  const roomById = new Map(site.rooms.map((r) => [r.id, r]));

  // For unbound or orphaned items, deterministically pick ONE unique owner room:
  // 1) Lower/base elevation rooms first so an elevated room drawn on top never steals pre-existing ground items
  // 2) Within the same elevation level, prefer concrete rooms over broad corridors/open spaces, then smallest area
  const orderedBaseFirst = [...site.rooms]
    .map((r, index) => ({ r, index, level: getRoomElevationLevel(r) }))
    .sort((a, b) => a.level - b.level || compareSameLevelRoomSpecificity(a, b));

  const findUniqueUnboundOwner = (x: number, y: number, itemMargin: number): string | undefined => {
    for (const { r } of orderedBaseFirst) {
      if (isPointInRoom(x, y, r)) return r.id;
    }
    if (itemMargin > 0) {
      for (const { r } of orderedBaseFirst) {
        if (isPointInRoomWithMargin(x, y, r, itemMargin)) return r.id;
      }
    }
    return undefined;
  };

  const targetRoomLevel = getRoomElevationLevel(room);

  const hasOtherRoomAtElevationNear = (
    x: number,
    y: number,
    elev: number,
    itemMargin: number
  ): boolean =>
    site.rooms.some(
      (r) =>
        r.id !== roomId &&
        getRoomElevationLevel(r) === elev &&
        isPointInRoomWithMargin(x, y, r, itemMargin)
    );

  const isBlockedByOtherExplicitRoom = (
    x: number,
    y: number,
    explicitRoomId: string | undefined,
    itemMargin: number,
    altPoint?: Point
  ): boolean => {
    if (!explicitRoomId || explicitRoomId === roomId) return false;
    const boundOther = roomById.get(explicitRoomId);
    if (!boundOther) return false;
    const strictlyInTarget =
      isPointInRoom(x, y, room) || Boolean(altPoint && isPointInRoom(altPoint.x, altPoint.y, room));
    const strictlyInBoundOther =
      isPointInRoom(x, y, boundOther) ||
      Boolean(altPoint && isPointInRoom(altPoint.x, altPoint.y, boundOther));
    // If the item is physically strictly inside THIS room and strictly OUTSIDE the old bound room
    // (e.g., dragged across a shared wall between touching rooms without updating roomId),
    // do NOT let the old neighbor's outer margin block THIS room from moving it!
    if (strictlyInTarget && !strictlyInBoundOther) {
      return false;
    }
    const stillInBoundRoom =
      strictlyInBoundOther ||
      isPointInRoomWithMargin(x, y, boundOther, Math.max(itemMargin, 18)) ||
      Boolean(
        altPoint &&
          isPointInRoomWithMargin(altPoint.x, altPoint.y, boundOther, Math.max(itemMargin, 18))
      );
    return stillInBoundRoom;
  };

  const isBlockedByElevation = (
    x: number,
    y: number,
    explicitElevation: number | undefined,
    itemMargin: number
  ): boolean => {
    if (typeof explicitElevation !== 'number' || !Number.isFinite(explicitElevation)) {
      return false;
    }
    const itemElev = Math.max(0, Math.floor(explicitElevation));
    if (itemElev === targetRoomLevel) return false;
    // Strictly protect lower-level items (e.g. a ground-floor staircase at level 0)
    // from being stolen by an upper-level stacked room drawn above them!
    if (itemElev < targetRoomLevel) return true;
    // If itemElev > targetRoomLevel, block ONLY if there actually exists an upper-level room
    // at itemElev near this item (heal orphaned stale elevationLevel when no such upper room exists!).
    return hasOtherRoomAtElevationNear(x, y, itemElev, Math.max(itemMargin, 18));
  };

  const belongsItemToRoom = (
    x: number,
    y: number,
    explicitRoomId?: string,
    explicitElevation?: number,
    itemMargin: number = margin,
    altPoint?: Point
  ): boolean => {
    // 1. Strict ownership binding: if explicitly bound to THIS room, always move with it
    if (explicitRoomId === roomId) {
      return true;
    }
    // 2. Respect valid ownership by another existing room (unless stale/orphaned outside that room)
    if (isBlockedByOtherExplicitRoom(x, y, explicitRoomId, itemMargin, altPoint)) {
      return false;
    }
    // 3. Respect floor elevation stratum without getting stuck on orphaned stale elevation values
    if (isBlockedByElevation(x, y, explicitElevation, itemMargin)) {
      return false;
    }
    // 4. Geometric containment fallback for unbound or orphaned items on the same level
    const primaryOwner = findUniqueUnboundOwner(x, y, itemMargin);
    if (primaryOwner === roomId) return true;
    if (!primaryOwner && altPoint) {
      return findUniqueUnboundOwner(altPoint.x, altPoint.y, itemMargin) === roomId;
    }
    return false;
  };

  const elementMargin = Math.max(margin, 12);
  const elementIds = site.elements
    .filter(
      (el) =>
        !el.positionLocked &&
        belongsItemToRoom(el.x, el.y, el.roomId, el.elevationLevel, elementMargin)
    )
    .map((el) => el.id);
  const elementIdSet = new Set(elementIds);

  const deskIds = site.desks
    .filter(
      (d) =>
        !d.positionLocked &&
        belongsItemToRoom(
          d.x,
          d.y,
          d.roomId,
          undefined,
          elementMargin,
          d.width && d.height ? { x: d.x + d.width / 2, y: d.y + d.height / 2 } : undefined
        )
    )
    .map((d) => d.id);

  const symbolMargin = Math.max(margin, 18);
  const symbolIds = (site.buildingSymbols ?? [])
    .filter((sym) => {
      if (sym.positionLocked) return false;
      if (belongsItemToRoom(sym.x, sym.y, sym.roomId, sym.elevationLevel, symbolMargin)) {
        return true;
      }
      // Also check full bounding-box overlap & wall-opening proximity for large/wall-mounted accessories
      // (doors, windows, HVAC, restrooms, stairs, columns, electrical panels) added inside/on the room.
      if (isBlockedByOtherExplicitRoom(sym.x, sym.y, sym.roomId, symbolMargin)) {
        return false;
      }
      if (isBlockedByElevation(sym.x, sym.y, sym.elevationLevel, symbolMargin)) {
        return false;
      }
      return (
        findBuildingSymbolOwnerRoomId(sym, site.rooms, { preferLowestLevel: true }) === roomId
      );
    })
    .map((sym) => sym.id);

  const annotationIds = (site.annotations ?? [])
    .filter(
      (ann) =>
        !ann.positionLocked &&
        belongsItemToRoom(
          ann.x,
          ann.y,
          ann.roomId,
          ann.elevationLevel,
          elementMargin,
          ann.width && ann.height ? { x: ann.x + ann.width / 2, y: ann.y + ann.height / 2 } : undefined
        )
    )
    .map((ann) => ann.id);

  // Architectural interior partition walls fully enclosed within (or on the perimeter of) this room
  const wallMargin = Math.max(margin, 10);
  const wallIds = (site.walls ?? [])
    .filter((w) => {
      const mx = (w.x1 + w.x2) / 2;
      const my = (w.y1 + w.y2) / 2;
      return (
        isPointInRoomWithMargin(w.x1, w.y1, room, wallMargin) &&
        isPointInRoomWithMargin(w.x2, w.y2, room, wallMargin) &&
        findUniqueUnboundOwner(mx, my, wallMargin) === roomId
      );
    })
    .map((w) => w.id);

  const waypointMargin = Math.max(margin, 16);
  const cableWaypointIndices: Record<string, number[]> = {};
  for (const cab of site.cables) {
    if (!cab.waypoints || cab.waypoints.length === 0) continue;
    const srcMoved = elementIdSet.has(cab.sourceSwitchId);
    const dstMoved = elementIdSet.has(cab.targetElementId);
    const bothEndpointsMoved = srcMoved && dstMoved;
    // Never distort another room's internal cable waypoints if neither endpoint belongs to this room!
    if (!srcMoved && !dstMoved) continue;
    const idxs: number[] = [];
    cab.waypoints.forEach((wp, idx) => {
      if (bothEndpointsMoved || findUniqueUnboundOwner(wp.x, wp.y, waypointMargin) === roomId) {
        idxs.push(idx);
      }
    });
    if (idxs.length > 0) {
      cableWaypointIndices[cab.id] = idxs;
    }
  }

  return {
    roomId,
    elementIds,
    deskIds,
    symbolIds,
    annotationIds,
    wallIds,
    cableWaypointIndices,
  };
}

/**
 * Purely translates a room AND every item captured in `membership` by `(dx, dy)`.
 */
export function translateRoomWithMembership(
  site: SiteFloorPlan,
  membership: RoomMoveMembership,
  dx: number,
  dy: number
): SiteFloorPlan {
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return site;
  const elSet = new Set(membership.elementIds);
  const deskSet = new Set(membership.deskIds);
  const symSet = new Set(membership.symbolIds);
  const annSet = new Set(membership.annotationIds);
  const wallSet = new Set(membership.wallIds ?? []);
  const targetRoom = site.rooms.find((r) => r.id === membership.roomId);
  const targetRoomLevel = getRoomElevationLevel(targetRoom);

  return {
    ...site,
    rooms: site.rooms.map((r) =>
      r.id === membership.roomId ? { ...r, x: r.x + dx, y: r.y + dy } : r
    ),
    elements: site.elements.map((el) =>
      elSet.has(el.id) && !el.positionLocked
        ? { ...el, x: el.x + dx, y: el.y + dy, roomId: membership.roomId, elevationLevel: targetRoomLevel }
        : el
    ),
    desks: site.desks.map((d) =>
      deskSet.has(d.id) && !d.positionLocked
        ? { ...d, x: d.x + dx, y: d.y + dy, roomId: membership.roomId }
        : d
    ),
    buildingSymbols: (site.buildingSymbols ?? []).map((sym) =>
      symSet.has(sym.id) && !sym.positionLocked
        ? { ...sym, x: sym.x + dx, y: sym.y + dy, roomId: membership.roomId, elevationLevel: targetRoomLevel }
        : sym
    ),
    annotations: (site.annotations ?? []).map((ann) =>
      annSet.has(ann.id) && !ann.positionLocked
        ? { ...ann, x: ann.x + dx, y: ann.y + dy, roomId: membership.roomId, elevationLevel: targetRoomLevel }
        : ann
    ),
    walls: site.walls.map((w) =>
      wallSet.has(w.id)
        ? { ...w, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy }
        : w
    ),
    cables: site.cables.map((cab) => {
      const moveIdxs = membership.cableWaypointIndices[cab.id];
      if (!moveIdxs || moveIdxs.length === 0) return cab;
      const idxSet = new Set(moveIdxs);
      return {
        ...cab,
        waypoints: cab.waypoints.map((wp, idx) =>
          idxSet.has(idx) ? { x: wp.x + dx, y: wp.y + dy } : wp
        ),
      };
    }),
  };
}

export interface DepartmentColorPreset {
  id: string;
  labelAr: string;
  color: string;
  solidFill: string;
  fillRgba: string;
  strokeColor: string;
  badgeBg: string;
  badgeText: string;
}

export const DEPARTMENT_COLOR_PRESETS: readonly DepartmentColorPreset[] = [
  {
    id: 'sky',
    labelAr: 'أزرق سماوي',
    color: '#0284c7',
    solidFill: '#e0f2fe',
    fillRgba: 'rgba(14, 165, 233, 0.20)',
    strokeColor: '#0284c7',
    badgeBg: '#0284c7',
    badgeText: '#ffffff',
  },
  {
    id: 'emerald',
    labelAr: 'أخضر زمردي',
    color: '#059669',
    solidFill: '#d1fae5',
    fillRgba: 'rgba(16, 185, 129, 0.20)',
    strokeColor: '#059669',
    badgeBg: '#059669',
    badgeText: '#ffffff',
  },
  {
    id: 'violet',
    labelAr: 'بنفسجي',
    color: '#7c3aed',
    solidFill: '#ede9fe',
    fillRgba: 'rgba(139, 92, 246, 0.20)',
    strokeColor: '#7c3aed',
    badgeBg: '#7c3aed',
    badgeText: '#ffffff',
  },
  {
    id: 'amber',
    labelAr: 'كهرماني / ذهبي',
    color: '#d97706',
    solidFill: '#fef3c7',
    fillRgba: 'rgba(245, 158, 11, 0.22)',
    strokeColor: '#d97706',
    badgeBg: '#d97706',
    badgeText: '#ffffff',
  },
  {
    id: 'rose',
    labelAr: 'وردي / قرمزي',
    color: '#e11d48',
    solidFill: '#ffe4e6',
    fillRgba: 'rgba(244, 63, 94, 0.19)',
    strokeColor: '#e11d48',
    badgeBg: '#e11d48',
    badgeText: '#ffffff',
  },
  {
    id: 'teal',
    labelAr: 'فيروزي',
    color: '#0d9488',
    solidFill: '#ccfbf1',
    fillRgba: 'rgba(20, 184, 166, 0.20)',
    strokeColor: '#0d9488',
    badgeBg: '#0d9488',
    badgeText: '#ffffff',
  },
  {
    id: 'orange',
    labelAr: 'برتقالي',
    color: '#ea580c',
    solidFill: '#ffedd5',
    fillRgba: 'rgba(249, 115, 22, 0.20)',
    strokeColor: '#ea580c',
    badgeBg: '#ea580c',
    badgeText: '#ffffff',
  },
  {
    id: 'indigo',
    labelAr: 'نيلي',
    color: '#4f46e5',
    solidFill: '#e0e7ff',
    fillRgba: 'rgba(99, 102, 241, 0.20)',
    strokeColor: '#4f46e5',
    badgeBg: '#4f46e5',
    badgeText: '#ffffff',
  },
  {
    id: 'pink',
    labelAr: 'أرجواني',
    color: '#c026d3',
    solidFill: '#fae8ff',
    fillRgba: 'rgba(217, 70, 239, 0.19)',
    strokeColor: '#c026d3',
    badgeBg: '#c026d3',
    badgeText: '#ffffff',
  },
  {
    id: 'lime',
    labelAr: 'زيتوني',
    color: '#65a30d',
    solidFill: '#ecfccb',
    fillRgba: 'rgba(132, 204, 22, 0.22)',
    strokeColor: '#65a30d',
    badgeBg: '#65a30d',
    badgeText: '#ffffff',
  },
];

export interface ResolvedRoomDepartmentTheme {
  color: string;
  solidFill: string;
  fillRgba: string;
  strokeColor: string;
  badgeBg: string;
  badgeText: string;
  departmentName?: string;
}

function hexToRgbTuple(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Resolves the 2D engineering floorplan color theme for a room assigned to a department/section.
 * Returns `null` when no department color is assigned so the room falls back to its standard zone theme.
 */
export function resolveRoomDepartmentTheme(
  room: Pick<FloorRoom, 'departmentColor' | 'departmentName'>
): ResolvedRoomDepartmentTheme | null {
  const rawColor = room.departmentColor?.trim();
  if (!rawColor) return null;
  const preset = DEPARTMENT_COLOR_PRESETS.find(
    (p) => p.color.toLowerCase() === rawColor.toLowerCase()
  );
  if (preset) {
    return {
      color: preset.color,
      solidFill: preset.solidFill,
      fillRgba: preset.fillRgba,
      strokeColor: preset.strokeColor,
      badgeBg: preset.badgeBg,
      badgeText: preset.badgeText,
      departmentName: room.departmentName?.trim() || undefined,
    };
  }
  const rgb = hexToRgbTuple(rawColor);
  const fillRgba = rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.20)` : 'rgba(14, 165, 233, 0.20)';
  const solidFill = rgb
    ? `rgb(${Math.round(rgb[0] * 0.16 + 255 * 0.84)}, ${Math.round(
        rgb[1] * 0.16 + 255 * 0.84
      )}, ${Math.round(rgb[2] * 0.16 + 255 * 0.84)})`
    : '#e0f2fe';
  return {
    color: rawColor,
    solidFill,
    fillRgba,
    strokeColor: rawColor,
    badgeBg: rawColor,
    badgeText: '#ffffff',
    departmentName: room.departmentName?.trim() || undefined,
  };
}

export interface FloorDepartmentLegendEntry {
  key: string;
  departmentName: string;
  departmentColor: string;
  roomsCount: number;
}

/**
 * Aggregates distinct color-coded departments on a 2D engineering floorplan for displaying a clean legend.
 */
export function extractFloorDepartmentsLegend(
  rooms: readonly FloorRoom[]
): FloorDepartmentLegendEntry[] {
  const map = new Map<string, FloorDepartmentLegendEntry>();
  for (const r of rooms) {
    const color = r.departmentColor?.trim();
    if (!color) continue;
    const preset = DEPARTMENT_COLOR_PRESETS.find(
      (p) => p.color.toLowerCase() === color.toLowerCase()
    );
    const label = r.departmentName?.trim() || (preset ? `قسم (${preset.labelAr})` : 'قسم مخصص');
    const key = `${label}::${color.toLowerCase()}`;
    const prev = map.get(key);
    if (prev) {
      prev.roomsCount += 1;
    } else {
      map.set(key, {
        key,
        departmentName: label,
        departmentColor: color,
        roomsCount: 1,
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Purely translates the ENTIRE building floor as one rigid unit:
 * building footprint slab + all rooms + all desks + all network elements + all cable waypoints +
 * all architectural walls + all building symbols + all annotations.
 */
export function translateEntireBuildingFloor(
  site: SiteFloorPlan,
  dx: number,
  dy: number
): SiteFloorPlan {
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return site;
  return {
    ...site,
    ...(site.buildingFootprint
      ? {
          buildingFootprint: {
            ...site.buildingFootprint,
            x: site.buildingFootprint.x + dx,
            y: site.buildingFootprint.y + dy,
          },
        }
      : {}),
    ...(site.buildingExtensions
      ? {
          buildingExtensions: site.buildingExtensions.map((ext) => ({
            ...ext,
            x: ext.x + dx,
            y: ext.y + dy,
          })),
        }
      : {}),
    rooms: site.rooms.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })),
    desks: site.desks.map((d) => ({ ...d, x: d.x + dx, y: d.y + dy })),
    elements: site.elements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy })),
    cables: site.cables.map((cab) => ({
      ...cab,
      waypoints: cab.waypoints.map((wp) => ({ x: wp.x + dx, y: wp.y + dy })),
    })),
    walls: site.walls.map((w) => ({
      ...w,
      x1: w.x1 + dx,
      y1: w.y1 + dy,
      x2: w.x2 + dx,
      y2: w.y2 + dy,
    })),
    buildingSymbols: (site.buildingSymbols ?? []).map((sym) => ({
      ...sym,
      x: sym.x + dx,
      y: sym.y + dy,
    })),
    annotations: (site.annotations ?? []).map((ann) => ({
      ...ann,
      x: ann.x + dx,
      y: ann.y + dy,
    })),
  };
}

/**
 * Normalized partial upper-floor / mezzanine elevation level for a room on a floorplan:
 * 0 = ground/base level of the current floorplan
 * 1 = built on top of a lower room (appears as partial 2nd floor)
 * 2+ = higher partial stacked levels
 */
export function getRoomElevationLevel(
  room?: Pick<FloorRoom, 'elevationLevel'> | null
): number {
  const raw = room?.elevationLevel;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(4, Math.floor(raw)));
}

/**
 * Human-readable Arabic badge/label for a room's elevation level.
 */
export function getRoomElevationLabelAr(
  level: number,
  baseFloorNumber: number = 1
): string {
  const lvl = Math.max(0, Math.floor(level));
  if (lvl === 0) return 'نفس الدور (الأرضي)';
  const effectiveFloor = Math.max(1, Math.floor(baseFloorNumber)) + lvl;
  if (effectiveFloor === 2) return 'الدور الثاني (+1)';
  if (effectiveFloor === 3) return 'الدور الثالث (+2)';
  return `الدور ${effectiveFloor} (+${lvl})`;
}

/**
 * Detects whether a newly drawn room overlaps an existing room on the same floorplan
 * and returns the next stacked elevation level (`maxOverlappingLevel + 1`) so a room
 * drawn over another room in part of the building automatically appears as a partial 2nd floor.
 */
export function detectStackedRoomElevationLevel(
  candidate: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'zoneKind'>,
  existingRooms: readonly FloorRoom[],
  minOverlapRatio: number = 0.25
): number {
  if (candidate.zoneKind === 'corridor') return 0;
  const cArea = Math.max(1, candidate.width * candidate.height);
  let maxOverlappedLevel = -1;

  for (const room of existingRooms) {
    if (room.zoneKind === 'corridor') continue;
    const ox = Math.max(
      0,
      Math.min(candidate.x + candidate.width, room.x + room.width) -
        Math.max(candidate.x, room.x)
    );
    const oy = Math.max(
      0,
      Math.min(candidate.y + candidate.height, room.y + room.height) -
        Math.max(candidate.y, room.y)
    );
    if (ox <= 0 || oy <= 0) continue;
    const overlapArea = ox * oy;
    const rArea = Math.max(1, room.width * room.height);
    const ratio = overlapArea / Math.min(cArea, rArea);
    if (ratio >= minOverlapRatio) {
      maxOverlappedLevel = Math.max(maxOverlappedLevel, getRoomElevationLevel(room));
    }
  }

  return maxOverlappedLevel >= 0 ? Math.min(4, maxOverlappedLevel + 1) : 0;
}

/**
 * Resolves the highest room elevation level containing a point `(x, y)` on a floorplan.
 * Used by 2.5D Isometric view when an element has no explicit `roomId`.
 */
export function resolvePointRoomElevationLevel(
  pt: Point,
  rooms: readonly FloorRoom[]
): number {
  let maxLevel = 0;
  for (const room of rooms) {
    const lvl = getRoomElevationLevel(room);
    if (lvl <= maxLevel) continue;
    if (isPointInRoom(pt.x, pt.y, room)) {
      maxLevel = lvl;
    }
  }
  return maxLevel;
}

/**
 * Resolves the elevation level for an element/symbol/annotation, strictly honoring its bound `roomId`
 * and explicit `elevationLevel` so items placed on the Ground Floor (like a staircase/الدرج) stay
 * strictly underneath any Upper-Floor room built above them later.
 */
export function resolveElementRoomElevationLevel(
  item: { x: number; y: number; roomId?: string; elevationLevel?: number },
  rooms: readonly FloorRoom[]
): number {
  if (item.roomId) {
    const boundRoom = rooms.find((r) => r.id === item.roomId);
    if (boundRoom) {
      return getRoomElevationLevel(boundRoom);
    }
  }
  if (typeof item.elevationLevel === 'number' && Number.isFinite(item.elevationLevel)) {
    return Math.max(0, Math.min(4, Math.floor(item.elevationLevel)));
  }
  return resolvePointRoomElevationLevel({ x: item.x, y: item.y }, rooms);
}

/**
 * Locks any currently unbound items (`roomId === undefined` or `elevationLevel === undefined`)
 * onto their current existing room OR onto `elevationLevel: 0` (Ground Floor) BEFORE a new
 * overlapping/stacked room is added on top of them.
 * This guarantees a Ground-Floor staircase (الدرج) placed outside any room stays on Ground Floor
 * underneath any Upper-Floor room drawn over it later!
 */
export function bindUnboundItemsToExistingRooms(site: SiteFloorPlan): SiteFloorPlan {
  const validIds = new Set(site.rooms.map((r) => r.id));
  const roomLevelById = new Map(site.rooms.map((r) => [r.id, getRoomElevationLevel(r)]));

  return {
    ...site,
    elements: site.elements.map((el) => {
      if (el.roomId && validIds.has(el.roomId)) {
        const lvl = roomLevelById.get(el.roomId) ?? 0;
        return el.elevationLevel === lvl ? el : { ...el, elevationLevel: lvl };
      }
      const ownerId = findContainingRoomId(el.x, el.y, site.rooms, 12);
      if (ownerId) {
        return { ...el, roomId: ownerId, elevationLevel: roomLevelById.get(ownerId) ?? 0 };
      }
      return el.elevationLevel !== undefined ? el : { ...el, elevationLevel: 0 };
    }),
    desks: site.desks.map((d) => {
      if (d.roomId && validIds.has(d.roomId)) return d;
      const ownerId = findContainingRoomId(d.x, d.y, site.rooms, 8);
      return ownerId ? { ...d, roomId: ownerId } : d;
    }),
    buildingSymbols: (site.buildingSymbols ?? []).map((sym) => {
      if (sym.roomId && validIds.has(sym.roomId)) {
        const lvl = roomLevelById.get(sym.roomId) ?? 0;
        return sym.elevationLevel === lvl ? sym : { ...sym, elevationLevel: lvl };
      }
      const ownerId = findBuildingSymbolOwnerRoomId(sym, site.rooms, { preferLowestLevel: true });
      if (ownerId) {
        return { ...sym, roomId: ownerId, elevationLevel: roomLevelById.get(ownerId) ?? 0 };
      }
      return sym.elevationLevel !== undefined ? sym : { ...sym, elevationLevel: 0 };
    }),
    annotations: (site.annotations ?? []).map((ann) => {
      if (ann.roomId && validIds.has(ann.roomId)) {
        const lvl = roomLevelById.get(ann.roomId) ?? 0;
        return ann.elevationLevel === lvl ? ann : { ...ann, elevationLevel: lvl };
      }
      const ownerId = findContainingRoomId(ann.x, ann.y, site.rooms, 8);
      if (ownerId) {
        return { ...ann, roomId: ownerId, elevationLevel: roomLevelById.get(ownerId) ?? 0 };
      }
      return ann.elevationLevel !== undefined ? ann : { ...ann, elevationLevel: 0 };
    }),
  };
}
