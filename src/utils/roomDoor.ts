import {
  BuildingSymbol,
  FloorRoom,
  Point,
  RoomDoorHinge,
  RoomDoorOpening,
  RoomDoorSide,
  RoomDoorSwing,
} from '../types/network';

export const DEFAULT_SINGLE_DOOR_WIDTH_M = 0.9;
export const DEFAULT_DOUBLE_DOOR_WIDTH_M = 1.5;
export const MIN_DOOR_WIDTH_M = 0.6;
export const MAX_DOOR_WIDTH_M = 2.6;
const CORNER_CLEARANCE_PX = 10;

export type RoomDoorPlacementPreference = 'auto' | RoomDoorSide | 'none';

export const ROOM_DOOR_SIDE_OPTIONS: ReadonlyArray<{
  side: RoomDoorSide;
  labelAr: string;
  arrow: string;
}> = [
  { side: 'top', labelAr: 'أعلى', arrow: '↑' },
  { side: 'bottom', labelAr: 'أسفل', arrow: '↓' },
  { side: 'right', labelAr: 'يمين', arrow: '→' },
  { side: 'left', labelAr: 'يسار', arrow: '←' },
];

export interface NormalizedRoomDoor {
  id: string;
  side: RoomDoorSide;
  edgeIndex?: number;
  offsetRatio: number;
  widthMeters: number;
  swing: RoomDoorSwing;
  hinge: RoomDoorHinge;
  kind: 'single' | 'double';
  label?: string;
  connectedRoomId?: string;
}

let doorSeq = 0;
export function createRoomDoorId(): string {
  doorSeq += 1;
  return `rdoor-${Date.now().toString(36)}-${doorSeq.toString(36)}`;
}

export function createDefaultRoomDoor(
  side: RoomDoorSide = 'bottom',
  offsetRatio = 0.5,
  kind: 'single' | 'double' = 'single',
  extra?: Pick<RoomDoorOpening, 'id' | 'label' | 'connectedRoomId' | 'swing' | 'hinge'>
): RoomDoorOpening {
  return {
    id: extra?.id ?? createRoomDoorId(),
    side,
    offsetRatio: Math.max(0.05, Math.min(0.95, Math.round(offsetRatio * 100) / 100)),
    widthMeters: kind === 'double' ? DEFAULT_DOUBLE_DOOR_WIDTH_M : DEFAULT_SINGLE_DOOR_WIDTH_M,
    swing: extra?.swing ?? 'inward',
    hinge: extra?.hinge ?? 'start',
    kind,
    ...(extra?.label ? { label: extra.label } : {}),
    ...(extra?.connectedRoomId ? { connectedRoomId: extra.connectedRoomId } : {}),
  };
}

export function normalizeRoomDoor(
  door: RoomDoorOpening,
  fallbackIndex = 0
): NormalizedRoomDoor {
  const kind: 'single' | 'double' = door.kind === 'double' ? 'double' : 'single';
  const defaultWidth = kind === 'double' ? DEFAULT_DOUBLE_DOOR_WIDTH_M : DEFAULT_SINGLE_DOOR_WIDTH_M;
  const widthMeters = Math.max(
    MIN_DOOR_WIDTH_M,
    Math.min(
      MAX_DOOR_WIDTH_M,
      Number.isFinite(door.widthMeters) ? Number(door.widthMeters) : defaultWidth
    )
  );
  const side: RoomDoorSide =
    door.side === 'top' || door.side === 'bottom' || door.side === 'left' || door.side === 'right'
      ? door.side
      : 'bottom';
  const swing: RoomDoorSwing = door.swing === 'outward' ? 'outward' : 'inward';
  const hinge: RoomDoorHinge = door.hinge === 'end' ? 'end' : 'start';
  const offsetRatio = Number.isFinite(door.offsetRatio)
    ? Math.max(0.05, Math.min(0.95, door.offsetRatio))
    : 0.5;
  return {
    id: door.id?.trim() || `door-${fallbackIndex + 1}`,
    side,
    ...(Number.isInteger(door.edgeIndex) && (door.edgeIndex as number) >= 0
      ? { edgeIndex: door.edgeIndex as number }
      : {}),
    offsetRatio: Math.round(offsetRatio * 1000) / 1000,
    widthMeters: Math.round(widthMeters * 100) / 100,
    swing,
    hinge,
    kind,
    ...(door.label?.trim() ? { label: door.label.trim() } : {}),
    ...(door.connectedRoomId ? { connectedRoomId: door.connectedRoomId } : {}),
  };
}

/**
 * Returns ALL integrated door openings on a room (supporting both legacy single `room.door`
 * and multi-door `room.doors` arrays seamlessly).
 */
export function getRoomDoors(
  room: Pick<FloorRoom, 'door' | 'doors'>
): NormalizedRoomDoor[] {
  if (Array.isArray(room.doors)) {
    return room.doors.map((d, idx) => normalizeRoomDoor(d, idx));
  }
  if (room.door) {
    return [normalizeRoomDoor(room.door, 0)];
  }
  return [];
}

/**
 * Builds a consistent `FloorRoom` update patch keeping `doors` and legacy `door` synchronized.
 */
export function buildRoomDoorsUpdate(
  nextDoors: readonly RoomDoorOpening[]
): Pick<FloorRoom, 'door' | 'doors'> {
  const normalized = nextDoors.map((d, idx) => normalizeRoomDoor(d, idx));
  return {
    doors: normalized,
    door: normalized[0] ?? null,
  };
}

export interface RoomDoorArcSpec {
  /** Center of swing arc (hinge point) in room-local coordinates */
  cx: number;
  cy: number;
  radius: number;
  /** Start angle in degrees (standard canvas: 0° = +X, 90° = +Y) */
  startAngleDeg: number;
  /** Always positive 90° clockwise sweep for Konva Arc / Canvas arc */
  sweepAngleDeg: number;
  /** Leaf open-position line from hinge to tip */
  leafStart: Point;
  leafEnd: Point;
}

export interface RoomDoorGeometry {
  door: NormalizedRoomDoor;
  /** Wall opening endpoints in room-local coordinates (0..width, 0..height) */
  openingStart: Point;
  openingEnd: Point;
  /** Center of opening in room-local coordinates */
  center: Point;
  /** Opening width in canvas pixels (clamped to fit cleanly inside wall corners) */
  widthPx: number;
  /** Effective wall length in pixels */
  wallLengthPx: number;
  /** Effective clamped normalized ratio (0..1) along wall */
  effectiveOffsetRatio: number;
  /** Distance from start of wall (left for top/bottom, top for left/right) to opening start in meters */
  distanceFromStartMeters: number;
  /** Jamb tick lines at openingStart and openingEnd */
  jambStart: [Point, Point];
  jambEnd: [Point, Point];
  /** One arc for single door, two symmetric arcs for double door */
  arcs: RoomDoorArcSpec[];
  /** Unit normal pointing inward into the room */
  inwardNormal: Point;
}

function buildQuarterArc(
  hinge: Point,
  closedDir: Point,
  openDir: Point,
  radius: number
): RoomDoorArcSpec {
  const closedAngle = ((Math.atan2(closedDir.y, closedDir.x) * 180) / Math.PI + 360) % 360;
  const openAngle = ((Math.atan2(openDir.y, openDir.x) * 180) / Math.PI + 360) % 360;
  // Choose clockwise 90° start angle between closedAngle and openAngle
  const cwDiff = (openAngle - closedAngle + 360) % 360;
  const startAngleDeg = cwDiff <= 180 ? closedAngle : openAngle;
  return {
    cx: hinge.x,
    cy: hinge.y,
    radius,
    startAngleDeg,
    sweepAngleDeg: 90,
    leafStart: { x: hinge.x, y: hinge.y },
    leafEnd: {
      x: hinge.x + openDir.x * radius,
      y: hinge.y + openDir.y * radius,
    },
  };
}

/**
 * Computes exact 2D architectural geometry for a single specific `RoomDoorOpening`
 * on a room of `(width, height)` (and optional `outlinePoints` polygon) in room-local coordinates.
 */
export function computeSingleRoomDoorGeometry(
  roomSize: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints' | 'openWallEdges'>,
  rawDoor: RoomDoorOpening,
  pixelsPerMeter: number,
  doorIndex = 0
): RoomDoorGeometry {
  const door = normalizeRoomDoor(rawDoor, doorIndex);
  const ppm = Math.max(5, pixelsPerMeter || 25);

  const isHorizontalWall = door.side === 'top' || door.side === 'bottom';
  let wallLengthPx = Math.max(16, isHorizontalWall ? roomSize.width : roomSize.height);
  let maxDoorPx = Math.max(14, wallLengthPx - CORNER_CLEARANCE_PX * 2);
  const desiredPx = Math.max(16, door.widthMeters * ppm);
  let widthPx = Math.min(desiredPx, maxDoorPx);

  let minCenter = Math.min(wallLengthPx / 2, CORNER_CLEARANCE_PX + widthPx / 2);
  let maxCenter = Math.max(wallLengthPx / 2, wallLengthPx - CORNER_CLEARANCE_PX - widthPx / 2);
  let centerPos = Math.max(minCenter, Math.min(maxCenter, door.offsetRatio * wallLengthPx));
  let startPos = centerPos - widthPx / 2;
  let endPos = centerPos + widthPx / 2;
  let effectiveOffsetRatio = wallLengthPx > 0 ? centerPos / wallLengthPx : 0.5;
  let distanceFromStartMeters = Math.max(0, Math.round((startPos / ppm) * 100) / 100);

  let openingStart: Point;
  let openingEnd: Point;
  let center: Point;
  let tangent: Point; // unit vector from start -> end
  let inwardNormal: Point;

  if (door.side === 'top') {
    openingStart = { x: startPos, y: 0 };
    openingEnd = { x: endPos, y: 0 };
    center = { x: centerPos, y: 0 };
    tangent = { x: 1, y: 0 };
    inwardNormal = { x: 0, y: 1 };
  } else if (door.side === 'bottom') {
    openingStart = { x: startPos, y: roomSize.height };
    openingEnd = { x: endPos, y: roomSize.height };
    center = { x: centerPos, y: roomSize.height };
    tangent = { x: 1, y: 0 };
    inwardNormal = { x: 0, y: -1 };
  } else if (door.side === 'left') {
    openingStart = { x: 0, y: startPos };
    openingEnd = { x: 0, y: endPos };
    center = { x: 0, y: centerPos };
    tangent = { x: 0, y: 1 };
    inwardNormal = { x: 1, y: 0 };
  } else {
    openingStart = { x: roomSize.width, y: startPos };
    openingEnd = { x: roomSize.width, y: endPos };
    center = { x: roomSize.width, y: centerPos };
    tangent = { x: 0, y: 1 };
    inwardNormal = { x: -1, y: 0 };
  }

  // If the room has an edited polygon boundary (angled facade / recessed cutout / custom vertices),
  // snap the door strictly onto its pinned polygon edge (if set) or the closest solid boundary edge
  // so it aligns flush with angled walls and never floats on the old rectangle!
  if (roomSize.outlinePoints && roomSize.outlinePoints.length >= 3) {
    const poly = roomSize.outlinePoints;
    const openEdgeSet = new Set(roomSize.openWallEdges ?? []);
    const cx = poly.reduce((acc, p) => acc + p.x, 0) / poly.length;
    const cy = poly.reduce((acc, p) => acc + p.y, 0) / poly.length;
    let bestEdge: { a: Point; b: Point; dist: number; projT: number; len: number; explicit?: boolean } | null = null;

    if (
      door.edgeIndex != null &&
      door.edgeIndex >= 0 &&
      door.edgeIndex < poly.length &&
      !openEdgeSet.has(door.edgeIndex)
    ) {
      const a = poly[door.edgeIndex];
      const b = poly[(door.edgeIndex + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len >= 10) {
        bestEdge = { a, b, dist: 0, projT: door.offsetRatio, len, explicit: true };
      }
    }

    if (!bestEdge) {
      for (let i = 0; i < poly.length; i += 1) {
        if (openEdgeSet.has(i)) continue;
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 100) continue;
        const len = Math.sqrt(lenSq);
        const t = Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.y - a.y) * dy) / lenSq));
        const px = a.x + dx * t;
        const py = a.y + dy * t;
        const dist = Math.hypot(center.x - px, center.y - py);
        if (!bestEdge || dist < bestEdge.dist - 0.5) {
          bestEdge = { a, b, dist, projT: t, len };
        }
      }
    }

    if (bestEdge) {
      const { a, b, len } = bestEdge;
      let segA = a;
      let segB = b;
      let segT = bestEdge.projT;
      // Preserve canonical left-to-right or top-to-bottom orientation when auto-projecting from cardinal side
      if (!bestEdge.explicit && (isHorizontalWall ? segB.x < segA.x : segB.y < segA.y)) {
        segA = b;
        segB = a;
        segT = 1 - segT;
      }
      wallLengthPx = Math.max(16, len);
      maxDoorPx = Math.max(12, wallLengthPx - Math.min(CORNER_CLEARANCE_PX * 2, wallLengthPx * 0.25));
      widthPx = Math.min(desiredPx, maxDoorPx);
      const clear = Math.min(CORNER_CLEARANCE_PX, Math.max(2, (wallLengthPx - widthPx) / 2));
      minCenter = Math.min(wallLengthPx / 2, clear + widthPx / 2);
      maxCenter = Math.max(wallLengthPx / 2, wallLengthPx - clear - widthPx / 2);
      centerPos = Math.max(minCenter, Math.min(maxCenter, segT * wallLengthPx));
      startPos = centerPos - widthPx / 2;
      endPos = centerPos + widthPx / 2;
      effectiveOffsetRatio = wallLengthPx > 0 ? centerPos / wallLengthPx : 0.5;
      distanceFromStartMeters = Math.max(0, Math.round((startPos / ppm) * 100) / 100);

      const ux = (segB.x - segA.x) / len;
      const uy = (segB.y - segA.y) / len;
      tangent = { x: ux, y: uy };
      openingStart = { x: segA.x + ux * startPos, y: segA.y + uy * startPos };
      openingEnd = { x: segA.x + ux * endPos, y: segA.y + uy * endPos };
      center = { x: segA.x + ux * centerPos, y: segA.y + uy * centerPos };

      // Exact ray-casting inward normal check (handles both convex chamfers AND concave notches!)
      let nx = -uy;
      let ny = ux;
      const probeDist = Math.min(2, Math.max(0.5, len * 0.1));
      const pointInLocalPoly = (px: number, py: number): boolean => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
          const xi = poly[i].x;
          const yi = poly[i].y;
          const xj = poly[j].x;
          const yj = poly[j].y;
          const hit = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
          if (hit) inside = !inside;
        }
        return inside;
      };
      const plusIn = pointInLocalPoly(center.x + nx * probeDist, center.y + ny * probeDist);
      const minusIn = pointInLocalPoly(center.x - nx * probeDist, center.y - ny * probeDist);
      if (plusIn !== minusIn) {
        if (minusIn) {
          nx = -nx;
          ny = -ny;
        }
      } else if (nx * (cx - center.x) + ny * (cy - center.y) < 0) {
        nx = -nx;
        ny = -ny;
      }
      inwardNormal = { x: nx, y: ny };
    }
  }

  const swingSign = door.swing === 'outward' ? -1 : 1;
  const openDir: Point = {
    x: inwardNormal.x * swingSign,
    y: inwardNormal.y * swingSign,
  };

  const jambHalf = 4.5;
  const jambStart: [Point, Point] = [
    {
      x: openingStart.x - inwardNormal.x * jambHalf,
      y: openingStart.y - inwardNormal.y * jambHalf,
    },
    {
      x: openingStart.x + inwardNormal.x * jambHalf,
      y: openingStart.y + inwardNormal.y * jambHalf,
    },
  ];
  const jambEnd: [Point, Point] = [
    {
      x: openingEnd.x - inwardNormal.x * jambHalf,
      y: openingEnd.y - inwardNormal.y * jambHalf,
    },
    {
      x: openingEnd.x + inwardNormal.x * jambHalf,
      y: openingEnd.y + inwardNormal.y * jambHalf,
    },
  ];

  const arcs: RoomDoorArcSpec[] = [];
  if (door.kind === 'double') {
    const leafRadius = widthPx / 2;
    arcs.push(
      buildQuarterArc(openingStart, tangent, openDir, leafRadius),
      buildQuarterArc(openingEnd, { x: -tangent.x, y: -tangent.y }, openDir, leafRadius)
    );
  } else if (door.hinge === 'start') {
    arcs.push(buildQuarterArc(openingStart, tangent, openDir, widthPx));
  } else {
    arcs.push(buildQuarterArc(openingEnd, { x: -tangent.x, y: -tangent.y }, openDir, widthPx));
  }

  return {
    door,
    openingStart,
    openingEnd,
    center,
    widthPx,
    wallLengthPx,
    effectiveOffsetRatio,
    distanceFromStartMeters,
    jambStart,
    jambEnd,
    arcs,
    inwardNormal,
  };
}

/**
 * Computes exact 2D architectural geometry for a room's primary integrated door opening
 * (preserved for full backward compatibility with single-door callers).
 */
export function computeRoomDoorGeometry(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints' | 'openWallEdges' | 'door' | 'doors'>,
  pixelsPerMeter: number
): RoomDoorGeometry | null {
  const doors = getRoomDoors(room);
  if (doors.length === 0) return null;
  return computeSingleRoomDoorGeometry(room, doors[0], pixelsPerMeter, 0);
}

/**
 * Computes exact 2D architectural geometry for ALL integrated door openings on a room
 * (primary exit, secondary exit, and any inter-room connecting doors).
 */
export function computeRoomDoorsGeometry(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints' | 'openWallEdges' | 'door' | 'doors'>,
  pixelsPerMeter: number
): RoomDoorGeometry[] {
  const doors = getRoomDoors(room);
  return doors.map((door, idx) => computeSingleRoomDoorGeometry(room, door, pixelsPerMeter, idx));
}

/**
 * Projects a pointer position (in room-local coordinates) onto the closest solid perimeter wall
 * (supporting both 4-wall rectangles and angled/custom polygon rooms), returning an updated
 * `RoomDoorOpening` with exact snapped `side`, `edgeIndex` (for polygons), and clamped `offsetRatio`.
 */
export function projectPointerToRoomWallDoor(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints' | 'openWallEdges'>,
  localPt: Point,
  baseDoor: RoomDoorOpening,
  pixelsPerMeter: number
): RoomDoorOpening {
  const norm = normalizeRoomDoor(baseDoor);
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const desiredPx = Math.max(16, norm.widthMeters * ppm);

  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    const poly = room.outlinePoints;
    const openEdgeSet = new Set(room.openWallEdges ?? []);
    let bestPoly: { edgeIndex: number; dist: number; len: number; pos: number; mid: Point } | null = null;
    for (let i = 0; i < poly.length; i += 1) {
      if (openEdgeSet.has(i)) continue;
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 100) continue;
      const len = Math.sqrt(lenSq);
      const t = Math.max(0, Math.min(1, ((localPt.x - a.x) * dx + (localPt.y - a.y) * dy) / lenSq));
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const dist = Math.hypot(localPt.x - px, localPt.y - py);
      if (!bestPoly || dist < bestPoly.dist - 0.5) {
        bestPoly = { edgeIndex: i, dist, len, pos: t * len, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      }
    }
    if (bestPoly) {
      const wallLen = Math.max(16, bestPoly.len);
      const clear = Math.min(CORNER_CLEARANCE_PX, Math.max(2, (wallLen - Math.min(desiredPx, wallLen)) / 2));
      const effectiveW = Math.min(desiredPx, Math.max(12, wallLen - clear * 2));
      const minCenter = Math.min(wallLen / 2, clear + effectiveW / 2);
      const maxCenter = Math.max(wallLen / 2, wallLen - clear - effectiveW / 2);
      const snappedCenter = Math.max(minCenter, Math.min(maxCenter, bestPoly.pos));
      const ratio = Math.round((snappedCenter / wallLen) * 1000) / 1000;
      const sideDists: Array<{ side: RoomDoorSide; d: number }> = [
        { side: 'top', d: Math.abs(bestPoly.mid.y) },
        { side: 'bottom', d: Math.abs(bestPoly.mid.y - room.height) },
        { side: 'left', d: Math.abs(bestPoly.mid.x) },
        { side: 'right', d: Math.abs(bestPoly.mid.x - room.width) },
      ];
      sideDists.sort((u, v) => u.d - v.d);
      return {
        ...norm,
        side: sideDists[0].side,
        edgeIndex: bestPoly.edgeIndex,
        offsetRatio: Math.max(0.05, Math.min(0.95, ratio)),
      };
    }
  }

  const clampedX = Math.max(0, Math.min(room.width, localPt.x));
  const clampedY = Math.max(0, Math.min(room.height, localPt.y));

  const candidates: Array<{ side: RoomDoorSide; dist: number; wallLen: number; pos: number }> = [
    {
      side: 'top',
      dist: Math.hypot(localPt.x - clampedX, localPt.y - 0),
      wallLen: room.width,
      pos: clampedX,
    },
    {
      side: 'bottom',
      dist: Math.hypot(localPt.x - clampedX, localPt.y - room.height),
      wallLen: room.width,
      pos: clampedX,
    },
    {
      side: 'left',
      dist: Math.hypot(localPt.x - 0, localPt.y - clampedY),
      wallLen: room.height,
      pos: clampedY,
    },
    {
      side: 'right',
      dist: Math.hypot(localPt.x - room.width, localPt.y - clampedY),
      wallLen: room.height,
      pos: clampedY,
    },
  ];

  candidates.sort((a, b) => a.dist - b.dist);
  const best = candidates[0];
  const wallLen = Math.max(16, best.wallLen);
  const effectiveW = Math.min(desiredPx, Math.max(14, wallLen - CORNER_CLEARANCE_PX * 2));
  const minCenter = Math.min(wallLen / 2, CORNER_CLEARANCE_PX + effectiveW / 2);
  const maxCenter = Math.max(wallLen / 2, wallLen - CORNER_CLEARANCE_PX - effectiveW / 2);
  const snappedCenter = Math.max(minCenter, Math.min(maxCenter, best.pos));
  const ratio = Math.round((snappedCenter / wallLen) * 1000) / 1000;

  const { edgeIndex: _staleEdgeIdx, ...rectNorm } = norm;
  return {
    ...rectNorm,
    side: best.side,
    offsetRatio: Math.max(0.05, Math.min(0.95, ratio)),
  };
}

export interface AdjacentRoomSharedWall {
  neighborRoomId: string;
  neighborRoomName: string;
  neighborZoneKind?: FloorRoom['zoneKind'];
  side: RoomDoorSide;
  /** Centered normalized offsetRatio (0.05..0.95) along the shared wall overlap segment */
  offsetRatio: number;
  /** Length of the shared touching wall segment in pixels */
  overlapPx: number;
  /** True if `room` already has a door on this shared wall segment */
  alreadyConnected: boolean;
}

/**
 * Finds all adjacent rooms / corridors sharing a touching perimeter wall with `room`
 * so the user can add an inter-room connecting door in 1 click directly onto the exact shared wall!
 */
export function findAdjacentRoomSharedWalls(
  room: FloorRoom,
  allRooms: readonly FloorRoom[],
  wallTouchTolerancePx = 14,
  minOverlapPx = 22
): AdjacentRoomSharedWall[] {
  const existingDoors = getRoomDoors(room);
  const roomLevel = room.elevationLevel ?? 0;
  const rLeft = room.x;
  const rRight = room.x + room.width;
  const rTop = room.y;
  const rBottom = room.y + room.height;

  const results: AdjacentRoomSharedWall[] = [];

  for (const other of allRooms) {
    if (other.id === room.id) continue;
    if ((other.elevationLevel ?? 0) !== roomLevel) continue;

    const oLeft = other.x;
    const oRight = other.x + other.width;
    const oTop = other.y;
    const oBottom = other.y + other.height;

    const horizOverlapStart = Math.max(rLeft, oLeft);
    const horizOverlapEnd = Math.min(rRight, oRight);
    const horizOverlap = horizOverlapEnd - horizOverlapStart;

    const vertOverlapStart = Math.max(rTop, oTop);
    const vertOverlapEnd = Math.min(rBottom, oBottom);
    const vertOverlap = vertOverlapEnd - vertOverlapStart;

    const checkWall = (
      side: RoomDoorSide,
      gap: number,
      ovStart: number,
      ovEnd: number,
      wallStart: number,
      wallLen: number
    ) => {
      const ovLen = ovEnd - ovStart;
      if (gap > wallTouchTolerancePx || ovLen < minOverlapPx || wallLen < 16) return;
      const midWorld = (ovStart + ovEnd) / 2;
      const rawRatio = (midWorld - wallStart) / wallLen;
      const offsetRatio = Math.max(0.1, Math.min(0.9, Math.round(rawRatio * 1000) / 1000));
      const ovRatioStart = (ovStart - wallStart) / wallLen;
      const ovRatioEnd = (ovEnd - wallStart) / wallLen;

      // Also check if either `room` OR `other` already placed a connecting door across this exact shared wall
      const alreadyOnSelf = existingDoors.some(
        (d) =>
          d.side === side &&
          (d.connectedRoomId === other.id ||
            (d.offsetRatio >= ovRatioStart - 0.06 && d.offsetRatio <= ovRatioEnd + 0.06))
      );
      const oppositeSide: RoomDoorSide =
        side === 'top' ? 'bottom' : side === 'bottom' ? 'top' : side === 'left' ? 'right' : 'left';
      const otherDoors = getRoomDoors(other);
      const alreadyOnOther = otherDoors.some(
        (d) => d.side === oppositeSide && d.connectedRoomId === room.id
      );

      results.push({
        neighborRoomId: other.id,
        neighborRoomName: other.name,
        neighborZoneKind: other.zoneKind,
        side,
        offsetRatio,
        overlapPx: Math.round(ovLen),
        alreadyConnected: alreadyOnSelf || alreadyOnOther,
      });
    };

    if (horizOverlap >= minOverlapPx) {
      checkWall('top', Math.abs(rTop - oBottom), horizOverlapStart, horizOverlapEnd, rLeft, room.width);
      checkWall('bottom', Math.abs(rBottom - oTop), horizOverlapStart, horizOverlapEnd, rLeft, room.width);
    }
    if (vertOverlap >= minOverlapPx) {
      checkWall('left', Math.abs(rLeft - oRight), vertOverlapStart, vertOverlapEnd, rTop, room.height);
      checkWall('right', Math.abs(rRight - oLeft), vertOverlapStart, vertOverlapEnd, rTop, room.height);
    }
  }

  return results;
}

const OPPOSITE_SIDE: Record<RoomDoorSide, RoomDoorSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/**
 * Picks the smartest non-overlapping wall side & offsetRatio for a newly added 2nd / 3rd / Nth door on a room:
 * 1. If the room has 0 doors, uses `resolveSmartRoomDoorSide` (facing corridor or 'bottom').
 * 2. If the room already has 1+ doors, prefers an unoccupied wall (starting with the wall opposite the primary door,
 *    or an adjacent room's shared wall), avoiding placing two doors on top of each other.
 * 3. If all 4 walls already have a door, staggers `offsetRatio` cleanly away from existing doors on the longest wall!
 */
export function pickNextSmartRoomDoor(
  room: FloorRoom,
  allRooms: readonly FloorRoom[]
): RoomDoorOpening {
  const existing = getRoomDoors(room);
  if (existing.length === 0) {
    const smartSide = resolveSmartRoomDoorSide(room, allRooms, 'auto') ?? 'bottom';
    return createDefaultRoomDoor(smartSide, 0.5, 'single', { label: 'باب رئيسي' });
  }

  const occupiedSides = new Set(existing.map((d) => d.side));
  // Prefer an unconnected adjacent room wall first if the room already has its primary exit
  const sharedWalls = findAdjacentRoomSharedWalls(room, allRooms);
  const openShared = sharedWalls.find((sw) => !sw.alreadyConnected && !occupiedSides.has(sw.side));
  if (openShared) {
    return createDefaultRoomDoor(openShared.side, openShared.offsetRatio, 'single', {
      label: `باب متصل (${openShared.neighborRoomName})`,
      connectedRoomId: openShared.neighborRoomId,
    });
  }

  // Next prefer opposite wall of primary door (classic dual-exit room), then remaining free walls
  const primaryOpposite = OPPOSITE_SIDE[existing[0].side];
  const candidateSides: RoomDoorSide[] = [
    primaryOpposite,
    'right',
    'left',
    'top',
    'bottom',
  ];
  for (const s of candidateSides) {
    if (!occupiedSides.has(s)) {
      return createDefaultRoomDoor(s, 0.5, 'single', {
        label: existing.length === 1 ? 'مخرج ثاني' : `باب ${existing.length + 1}`,
      });
    }
  }

  // All 4 walls already have a door: pick the longest wall and choose the farthest non-overlapping offsetRatio
  const preferredSide: RoomDoorSide = room.width >= room.height ? 'bottom' : 'right';
  const sameWallRatios = existing
    .filter((d) => d.side === preferredSide)
    .map((d) => d.offsetRatio);
  const probeRatios = [0.22, 0.78, 0.35, 0.65, 0.5];
  let bestRatio = 0.22;
  let bestMinDist = -1;
  for (const r of probeRatios) {
    const minDist =
      sameWallRatios.length === 0
        ? 1
        : Math.min(...sameWallRatios.map((er) => Math.abs(er - r)));
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestRatio = r;
    }
  }
  return createDefaultRoomDoor(preferredSide, bestRatio, 'single', {
    label: `باب ${existing.length + 1}`,
  });
}

/**
 * Picks the smartest wall side for a newly constructed room's door opening:
 * - If the user explicitly selected a wall side, uses it directly.
 * - If `'none'`, returns `null`.
 * - If `'auto'`, faces the nearest corridor / lobby / entrance if one exists on the floor,
 *   otherwise defaults to `'bottom'`.
 */
export function resolveSmartRoomDoorSide(
  newRoom: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height'>,
  existingRooms: readonly FloorRoom[],
  preference: RoomDoorPlacementPreference = 'auto'
): RoomDoorSide | null {
  if (preference === 'none') return null;
  if (
    preference === 'top' ||
    preference === 'bottom' ||
    preference === 'left' ||
    preference === 'right'
  ) {
    return preference;
  }

  const hallways = existingRooms.filter(
    (r) => r.zoneKind === 'corridor' || r.zoneKind === 'lobby' || r.zoneKind === 'entrance'
  );
  if (hallways.length === 0) return 'bottom';

  const rCx = newRoom.x + newRoom.width / 2;
  const rCy = newRoom.y + newRoom.height / 2;

  let nearest = hallways[0];
  let bestDist = Infinity;
  for (const h of hallways) {
    const hCx = h.x + h.width / 2;
    const hCy = h.y + h.height / 2;
    const d = Math.hypot(hCx - rCx, hCy - rCy);
    if (d < bestDist) {
      bestDist = d;
      nearest = h;
    }
  }

  // Pick the room wall closest to the nearest corridor/lobby
  const hCx = Math.max(nearest.x, Math.min(nearest.x + nearest.width, rCx));
  const hCy = Math.max(nearest.y, Math.min(nearest.y + nearest.height, rCy));
  const wallDists: Array<{ side: RoomDoorSide; dist: number }> = [
    { side: 'top', dist: Math.abs(newRoom.y - hCy) + Math.abs(rCx - hCx) * 0.25 },
    { side: 'bottom', dist: Math.abs(newRoom.y + newRoom.height - hCy) + Math.abs(rCx - hCx) * 0.25 },
    { side: 'left', dist: Math.abs(newRoom.x - hCx) + Math.abs(rCy - hCy) * 0.25 },
    { side: 'right', dist: Math.abs(newRoom.x + newRoom.width - hCx) + Math.abs(rCy - hCy) * 0.25 },
  ];
  wallDists.sort((a, b) => a.dist - b.dist);
  return wallDists[0].side;
}

/**
 * Converts ALL integrated door openings on a room into virtual `BuildingSymbol[]` in floor world
 * coordinates so 2.5D Isometric projection carves real pass-through openings and renders realistic
 * 3D hollow framed doors for EVERY exit and inter-room connecting door!
 */
export function buildVirtualRoomDoorSymbols(
  room: FloorRoom,
  pixelsPerMeter: number
): BuildingSymbol[] {
  const geoms = computeRoomDoorsGeometry(room, pixelsPerMeter);
  return geoms.map((geom, idx) => {
    // Exact universal rotation from actual door swing direction `openDir`:
    // In 2D & 2.5D symbol local coordinates, local -Y (door swing direction) maps to (+sin(r), -cos(r)),
    // so r = atan2(openDir.x, -openDir.y) aligns flush with ANY straight or angled wall (0°..360°)!
    const swingSign = geom.door.swing === 'outward' ? -1 : 1;
    const openDirX = geom.inwardNormal.x * swingSign;
    const openDirY = geom.inwardNormal.y * swingSign;
    const rawDeg = (Math.atan2(openDirX, -openDirY) * 180) / Math.PI;
    const rounded = Math.round(rawDeg * 10) / 10;
    const rotationDeg = ((rounded % 360) + 360) % 360;
    return {
      id: idx === 0 ? `room-door-${room.id}` : `room-door-${room.id}-${idx + 1}`,
      symbolType: geom.door.kind === 'double' ? 'door_double' : 'door_single',
      name: geom.door.label ? `${geom.door.label} — ${room.name}` : `باب ${room.name}`,
      x: room.x + geom.center.x,
      y: room.y + geom.center.y,
      roomId: room.id,
      ...(room.elevationLevel != null && room.elevationLevel > 0
        ? { elevationLevel: room.elevationLevel }
        : {}),
      width: Math.max(18, Math.round(geom.widthPx)),
      height: Math.max(16, Math.round(geom.widthPx * 0.65)),
      rotationDeg,
    };
  });
}

/**
 * Backward-compatible helper returning the primary virtual door symbol for a room (or null).
 */
export function buildVirtualRoomDoorSymbol(
  room: FloorRoom,
  pixelsPerMeter: number
): BuildingSymbol | null {
  return buildVirtualRoomDoorSymbols(room, pixelsPerMeter)[0] ?? null;
}
