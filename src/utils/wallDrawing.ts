import {
  ArchitecturalWall,
  ArchitecturalWallKind,
  BuildingFootprint,
  FloorRoom,
  Point,
} from '../types/network';
import { getRoomLocalBoundaryVertices } from './roomBoundary';

function getRoomWorldBoundaryVertices(room: FloorRoom): Point[] {
  return getRoomLocalBoundaryVertices(room).map((p) => ({
    x: room.x + p.x,
    y: room.y + p.y,
  }));
}

export interface WallKindSpec {
  kind: ArchitecturalWallKind;
  labelAr: string;
  shortLabelAr: string;
  defaultThicknessCm: number;
  stroke2d: string;
  strokeWidth2d: number;
  selectedStroke2d: string;
  fill25dSunlit: string;
  fill25dShaded: string;
  capFill25d: string;
  opacity25d: number;
}

export const WALL_KIND_SPECS: Record<ArchitecturalWallKind, WallKindSpec> = {
  solid: {
    kind: 'solid',
    labelAr: 'جدار بلوك / خرساني',
    shortLabelAr: 'خرساني',
    defaultThicknessCm: 15,
    stroke2d: '#0f172a',
    strokeWidth2d: 5.5,
    selectedStroke2d: '#0284c7',
    fill25dSunlit: '#f1ede4',
    fill25dShaded: '#ddd5c7',
    capFill25d: '#cbd5e1',
    opacity25d: 0.96,
  },
  partition: {
    kind: 'partition',
    labelAr: 'قاطع تقسيم غرف / جبس',
    shortLabelAr: 'قاطع غرف',
    defaultThicknessCm: 10,
    stroke2d: '#334155',
    strokeWidth2d: 4,
    selectedStroke2d: '#0284c7',
    fill25dSunlit: '#f8fafc',
    fill25dShaded: '#e2e8f0',
    capFill25d: '#94a3b8',
    opacity25d: 0.94,
  },
  glass: {
    kind: 'glass',
    labelAr: 'جدار / قاطع زجاجي',
    shortLabelAr: 'زجاجي',
    defaultThicknessCm: 8,
    stroke2d: '#0284c7',
    strokeWidth2d: 3.6,
    selectedStroke2d: '#0369a1',
    fill25dSunlit: '#bae6fd',
    fill25dShaded: '#7dd3fc',
    capFill25d: '#38bdf8',
    opacity25d: 0.52,
  },
};

export function resolveWallKindSpec(wall?: Pick<ArchitecturalWall, 'wallKind'> | null): WallKindSpec {
  return WALL_KIND_SPECS[wall?.wallKind ?? 'solid'] ?? WALL_KIND_SPECS.solid;
}

export type WallSnapKind =
  | 'corner'
  | 'wall_endpoint'
  | 'edge'
  | 'ortho_edge'
  | 'ortho'
  | 'grid'
  | 'free';

export interface WallSnapResult {
  point: Point;
  snapKind: WallSnapKind;
  snapLabelAr: string;
  targetRoomId?: string;
  isCorridorTarget?: boolean;
  axisAligned?: 'horizontal' | 'vertical' | null;
}

interface SegmentCandidate {
  a: Point;
  b: Point;
  roomId?: string;
  isCorridor?: boolean;
  labelAr: string;
}

function projectPointToSegment(pt: Point, a: Point, b: Point): { point: Point; dist: number; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return { point: { x: a.x, y: a.y }, dist: Math.hypot(pt.x - a.x, pt.y - a.y), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  const px = a.x + dx * t;
  const py = a.y + dy * t;
  return {
    point: { x: px, y: py },
    dist: Math.hypot(pt.x - px, pt.y - py),
    t,
  };
}

function collectArchitectureSnapTargets(params: {
  rooms: readonly FloorRoom[];
  walls: readonly ArchitecturalWall[];
  buildingFootprint?: BuildingFootprint | null;
  excludeWallId?: string;
}): {
  corners: Array<{ pt: Point; roomId?: string; isCorridor?: boolean; labelAr: string }>;
  wallEndpoints: Array<{ pt: Point; labelAr: string }>;
  segments: SegmentCandidate[];
} {
  const corners: Array<{ pt: Point; roomId?: string; isCorridor?: boolean; labelAr: string }> = [];
  const wallEndpoints: Array<{ pt: Point; labelAr: string }> = [];
  const segments: SegmentCandidate[] = [];

  for (const room of params.rooms) {
    const isCorridor = room.zoneKind === 'corridor';
    const verts = getRoomWorldBoundaryVertices(room);
    const kindWord = isCorridor ? 'الممر' : 'الغرفة';
    for (let i = 0; i < verts.length; i += 1) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      corners.push({
        pt: a,
        roomId: room.id,
        isCorridor,
        labelAr: `زاوية ${kindWord}`,
      });
      segments.push({
        a,
        b,
        roomId: room.id,
        isCorridor,
        labelAr: isCorridor ? 'حافة الممر' : 'جدار الغرفة',
      });
    }
  }

  for (const w of params.walls) {
    if (params.excludeWallId && w.id === params.excludeWallId) continue;
    const p1 = { x: w.x1, y: w.y1 };
    const p2 = { x: w.x2, y: w.y2 };
    wallEndpoints.push({ pt: p1, labelAr: 'طرف جدار' });
    wallEndpoints.push({ pt: p2, labelAr: 'طرف جدار' });
    segments.push({ a: p1, b: p2, labelAr: 'جدار قائم' });
  }

  const fp = params.buildingFootprint;
  if (fp) {
    const fpVerts: Point[] =
      fp.outlinePoints && fp.outlinePoints.length >= 3
        ? fp.outlinePoints.map((p) => ({ x: fp.x + p.x, y: fp.y + p.y }))
        : [
            { x: fp.x, y: fp.y },
            { x: fp.x + fp.width, y: fp.y },
            { x: fp.x + fp.width, y: fp.y + fp.height },
            { x: fp.x, y: fp.y + fp.height },
          ];
    for (let i = 0; i < fpVerts.length; i += 1) {
      const a = fpVerts[i];
      const b = fpVerts[(i + 1) % fpVerts.length];
      corners.push({ pt: a, labelAr: 'زاوية المبنى' });
      segments.push({ a, b, labelAr: 'حد المبنى' });
    }
  }

  return { corners, wallEndpoints, segments };
}

/**
 * Intersects a horizontal (y = fixedY) or vertical (x = fixedX) ortho line with a segment [a, b].
 * Returns the intersection point if it lies on the segment (inclusive).
 */
function intersectOrthoLineWithSegment(
  axis: 'horizontal' | 'vertical',
  fixedCoord: number,
  a: Point,
  b: Point
): Point | null {
  if (axis === 'horizontal') {
    const minY = Math.min(a.y, b.y) - 0.5;
    const maxY = Math.max(a.y, b.y) + 0.5;
    if (fixedCoord < minY || fixedCoord > maxY) return null;
    const dy = b.y - a.y;
    if (Math.abs(dy) < 1e-4) return null; // parallel horizontal edge
    const t = (fixedCoord - a.y) / dy;
    if (t < -0.001 || t > 1.001) return null;
    return { x: a.x + (b.x - a.x) * t, y: fixedCoord };
  }
  const minX = Math.min(a.x, b.x) - 0.5;
  const maxX = Math.max(a.x, b.x) + 0.5;
  if (fixedCoord < minX || fixedCoord > maxX) return null;
  const dx = b.x - a.x;
  if (Math.abs(dx) < 1e-4) return null; // parallel vertical edge
  const t = (fixedCoord - a.x) / dx;
  if (t < -0.001 || t > 1.001) return null;
  return { x: fixedCoord, y: a.y + (b.y - a.y) * t };
}

/**
 * Magnetically snaps a wall endpoint to room/corridor corners, corridor ends, room perimeter edges,
 * existing wall endpoints, and horizontal/vertical orthogonal axes — ensuring zero gaps or overhangs
 * when building walls in corridors, closing corridor ends, or dividing rooms.
 */
export function snapWallPointToArchitecture(
  rawPt: Point,
  params: {
    rooms: readonly FloorRoom[];
    walls: readonly ArchitecturalWall[];
    buildingFootprint?: BuildingFootprint | null;
    startPoint?: Point | null;
    orthoSnap?: boolean;
    archSnap?: boolean;
    shiftLock?: boolean;
    gridSize?: number | null;
    excludeWallId?: string;
    cornerTolerancePx?: number;
    edgeTolerancePx?: number;
  }
): WallSnapResult {
  const archSnap = params.archSnap !== false;
  const orthoSnap = params.orthoSnap !== false;
  const cornerTol = params.cornerTolerancePx ?? 14;
  const edgeTol = params.edgeTolerancePx ?? 12;

  const targets = archSnap
    ? collectArchitectureSnapTargets({
        rooms: params.rooms,
        walls: params.walls,
        buildingFootprint: params.buildingFootprint,
        excludeWallId: params.excludeWallId,
      })
    : { corners: [], wallEndpoints: [], segments: [] };

  const start = params.startPoint ?? null;

  // Step 1: Check orthogonal / Shift angle constraint when drawing from a startPoint
  let workingPt: Point = { x: rawPt.x, y: rawPt.y };
  let axisAligned: 'horizontal' | 'vertical' | null = null;

  if (start) {
    const dx = rawPt.x - start.x;
    const dy = rawPt.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len >= 4) {
      if (params.shiftLock) {
        // Strict 45-degree increments (0°, 45°, 90°, ...)
        const angle = Math.atan2(dy, dx);
        const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        workingPt = {
          x: start.x + Math.cos(snappedAngle) * len,
          y: start.y + Math.sin(snappedAngle) * len,
        };
        if (Math.abs(Math.sin(snappedAngle)) < 1e-3) axisAligned = 'horizontal';
        else if (Math.abs(Math.cos(snappedAngle)) < 1e-3) axisAligned = 'vertical';
      } else if (orthoSnap) {
        const angleDeg = (Math.abs(Math.atan2(dy, dx)) * 180) / Math.PI;
        const nearHoriz = angleDeg <= 8 || angleDeg >= 172;
        const nearVert = Math.abs(angleDeg - 90) <= 8;
        if (nearHoriz) {
          workingPt = { x: rawPt.x, y: start.y };
          axisAligned = 'horizontal';
        } else if (nearVert) {
          workingPt = { x: start.x, y: rawPt.y };
          axisAligned = 'vertical';
        }
      }
    }
  }

  // Step 2: If axis-aligned from startPoint AND archSnap is ON, try snapping flush to a corner or perpendicular edge
  // along that exact horizontal/vertical line first (so a room-divider or corridor end-wall lands 100% flush!)
  if (archSnap && start && axisAligned) {
    // 2a. Check exact corner aligned with the ortho line
    let bestAlignedCorner: { pt: Point; dist: number; roomId?: string; isCorridor?: boolean; labelAr: string } | null = null;
    for (const c of targets.corners) {
      const perpErr = axisAligned === 'horizontal' ? Math.abs(c.pt.y - start.y) : Math.abs(c.pt.x - start.x);
      const alongErr = axisAligned === 'horizontal' ? Math.abs(c.pt.x - workingPt.x) : Math.abs(c.pt.y - workingPt.y);
      if (perpErr <= 2 && alongErr <= cornerTol) {
        if (!bestAlignedCorner || alongErr < bestAlignedCorner.dist) {
          bestAlignedCorner = { ...c, dist: alongErr };
        }
      }
    }
    if (bestAlignedCorner) {
      return {
        point: { x: Math.round(bestAlignedCorner.pt.x * 10) / 10, y: Math.round(bestAlignedCorner.pt.y * 10) / 10 },
        snapKind: 'corner',
        snapLabelAr: `${bestAlignedCorner.labelAr} (${axisAligned === 'horizontal' ? 'أفقي' : 'عمودي'})`,
        targetRoomId: bestAlignedCorner.roomId,
        isCorridorTarget: bestAlignedCorner.isCorridor,
        axisAligned,
      };
    }

    // 2b. Intersect ortho ray with any room wall, corridor edge, or existing wall within edgeTol
    const fixedCoord = axisAligned === 'horizontal' ? start.y : start.x;
    let bestOrthoHit: { pt: Point; dist: number; seg: SegmentCandidate } | null = null;
    for (const seg of targets.segments) {
      const hit = intersectOrthoLineWithSegment(axisAligned, fixedCoord, seg.a, seg.b);
      if (!hit) continue;
      const distToCursor = Math.hypot(hit.x - workingPt.x, hit.y - workingPt.y);
      const distFromStart = Math.hypot(hit.x - start.x, hit.y - start.y);
      if (distFromStart < 4) continue;
      if (distToCursor <= edgeTol + 2) {
        if (!bestOrthoHit || distToCursor < bestOrthoHit.dist) {
          bestOrthoHit = { pt: hit, dist: distToCursor, seg };
        }
      }
    }
    if (bestOrthoHit) {
      return {
        point: { x: Math.round(bestOrthoHit.pt.x * 10) / 10, y: Math.round(bestOrthoHit.pt.y * 10) / 10 },
        snapKind: 'ortho_edge',
        snapLabelAr: `${bestOrthoHit.seg.labelAr} (${axisAligned === 'horizontal' ? 'أفقي' : 'عمودي'})`,
        targetRoomId: bestOrthoHit.seg.roomId,
        isCorridorTarget: bestOrthoHit.seg.isCorridor,
        axisAligned,
      };
    }
  }

  // Step 3: General magnetic snapping to corners, existing wall endpoints, and edges
  if (archSnap) {
    let bestCorner: { pt: Point; dist: number; roomId?: string; isCorridor?: boolean; labelAr: string } | null = null;
    for (const c of targets.corners) {
      const d = Math.hypot(c.pt.x - rawPt.x, c.pt.y - rawPt.y);
      if (d <= cornerTol && (!bestCorner || d < bestCorner.dist)) {
        bestCorner = { ...c, dist: d };
      }
    }
    if (bestCorner) {
      return {
        point: { x: Math.round(bestCorner.pt.x * 10) / 10, y: Math.round(bestCorner.pt.y * 10) / 10 },
        snapKind: 'corner',
        snapLabelAr: bestCorner.labelAr,
        targetRoomId: bestCorner.roomId,
        isCorridorTarget: bestCorner.isCorridor,
        axisAligned: start
          ? Math.abs(bestCorner.pt.y - start.y) < 1
            ? 'horizontal'
            : Math.abs(bestCorner.pt.x - start.x) < 1
            ? 'vertical'
            : null
          : null,
      };
    }

    let bestWallEnd: { pt: Point; dist: number; labelAr: string } | null = null;
    for (const we of targets.wallEndpoints) {
      const d = Math.hypot(we.pt.x - rawPt.x, we.pt.y - rawPt.y);
      if (d <= cornerTol && (!bestWallEnd || d < bestWallEnd.dist)) {
        bestWallEnd = { ...we, dist: d };
      }
    }
    if (bestWallEnd) {
      return {
        point: { x: Math.round(bestWallEnd.pt.x * 10) / 10, y: Math.round(bestWallEnd.pt.y * 10) / 10 },
        snapKind: 'wall_endpoint',
        snapLabelAr: bestWallEnd.labelAr,
        axisAligned: start
          ? Math.abs(bestWallEnd.pt.y - start.y) < 1
            ? 'horizontal'
            : Math.abs(bestWallEnd.pt.x - start.x) < 1
            ? 'vertical'
            : null
          : null,
      };
    }

    if (!axisAligned) {
      let bestEdge: { pt: Point; dist: number; seg: SegmentCandidate } | null = null;
      for (const seg of targets.segments) {
        const proj = projectPointToSegment(rawPt, seg.a, seg.b);
        if (proj.dist <= edgeTol && (!bestEdge || proj.dist < bestEdge.dist)) {
          bestEdge = { pt: proj.point, dist: proj.dist, seg };
        }
      }
      if (bestEdge) {
        return {
          point: { x: Math.round(bestEdge.pt.x * 10) / 10, y: Math.round(bestEdge.pt.y * 10) / 10 },
          snapKind: 'edge',
          snapLabelAr: bestEdge.seg.labelAr,
          targetRoomId: bestEdge.seg.roomId,
          isCorridorTarget: bestEdge.seg.isCorridor,
          axisAligned: null,
        };
      }
    }
  }

  // Step 4: Return ortho-aligned point if active (with optional grid snapping along the free axis)
  if (axisAligned) {
    const grid = params.gridSize && params.gridSize > 0 ? params.gridSize : null;
    const finalPt: Point =
      axisAligned === 'horizontal'
        ? { x: grid ? Math.round(workingPt.x / grid) * grid : Math.round(workingPt.x), y: workingPt.y }
        : { x: workingPt.x, y: grid ? Math.round(workingPt.y / grid) * grid : Math.round(workingPt.y) };
    return {
      point: finalPt,
      snapKind: 'ortho',
      snapLabelAr: axisAligned === 'horizontal' ? 'مستقيم أفقي' : 'مستقيم عمودي',
      axisAligned,
    };
  }

  // Step 5: Grid fallback or free point
  if (params.gridSize && params.gridSize > 0) {
    const g = params.gridSize;
    return {
      point: { x: Math.round(workingPt.x / g) * g, y: Math.round(workingPt.y / g) * g },
      snapKind: 'grid',
      snapLabelAr: 'الشبكة',
      axisAligned: null,
    };
  }

  return {
    point: { x: Math.round(workingPt.x), y: Math.round(workingPt.y) },
    snapKind: 'free',
    snapLabelAr: '',
    axisAligned: null,
  };
}

export type CorridorEndSide = 'top' | 'bottom' | 'left' | 'right';

/**
 * Computes an exact architectural wall segment closing one end or side of a corridor (or room).
 */
export function computeCorridorEndWallSegment(
  room: FloorRoom,
  side: CorridorEndSide
): { x1: number; y1: number; x2: number; y2: number } {
  const x0 = room.x;
  const y0 = room.y;
  const x1 = room.x + room.width;
  const y1 = room.y + room.height;
  if (side === 'top') return { x1: x0, y1: y0, x2: x1, y2: y0 };
  if (side === 'bottom') return { x1: x0, y1: y1, x2: x1, y2: y1 };
  if (side === 'left') return { x1: x0, y1: y0, x2: x0, y2: y1 };
  return { x1: x1, y1: y0, x2: x1, y2: y1 };
}

/**
 * Computes an exact room-dividing wall spanning across a room (supports both rectangular and polygon/angled rooms!).
 */
export function computeRoomDividerWallSegment(
  room: FloorRoom,
  axis: 'vertical' | 'horizontal',
  ratio = 0.5
): { x1: number; y1: number; x2: number; y2: number } {
  const clamped = Math.max(0.15, Math.min(0.85, ratio));
  const verts = getRoomWorldBoundaryVertices(room);

  if (axis === 'vertical') {
    const cutX = Math.round(room.x + room.width * clamped);
    const ys: number[] = [];
    for (let i = 0; i < verts.length; i += 1) {
      const hit = intersectOrthoLineWithSegment('vertical', cutX, verts[i], verts[(i + 1) % verts.length]);
      if (hit) ys.push(hit.y);
    }
    if (ys.length >= 2) {
      return {
        x1: cutX,
        y1: Math.round(Math.min(...ys) * 10) / 10,
        x2: cutX,
        y2: Math.round(Math.max(...ys) * 10) / 10,
      };
    }
    return { x1: cutX, y1: room.y, x2: cutX, y2: room.y + room.height };
  }

  const cutY = Math.round(room.y + room.height * clamped);
  const xs: number[] = [];
  for (let i = 0; i < verts.length; i += 1) {
    const hit = intersectOrthoLineWithSegment('horizontal', cutY, verts[i], verts[(i + 1) % verts.length]);
    if (hit) xs.push(hit.x);
  }
  if (xs.length >= 2) {
    return {
      x1: Math.round(Math.min(...xs) * 10) / 10,
      y1: cutY,
      x2: Math.round(Math.max(...xs) * 10) / 10,
      y2: cutY,
    };
  }
  return { x1: room.x, y1: cutY, x2: room.x + room.width, y2: cutY };
}

/**
 * Straightens a wall cleanly to horizontal or vertical around its midpoint (preserving exact length).
 */
export function straightenWallEndpoints(
  wall: Pick<ArchitecturalWall, 'x1' | 'y1' | 'x2' | 'y2'>,
  axis: 'auto' | 'horizontal' | 'vertical' = 'auto'
): { x1: number; y1: number; x2: number; y2: number } {
  const dx = wall.x2 - wall.x1;
  const dy = wall.y2 - wall.y1;
  const len = Math.max(10, Math.hypot(dx, dy));
  const mx = (wall.x1 + wall.x2) / 2;
  const my = (wall.y1 + wall.y2) / 2;
  const useHoriz = axis === 'horizontal' || (axis === 'auto' && Math.abs(dx) >= Math.abs(dy));
  if (useHoriz) {
    return {
      x1: Math.round((mx - len / 2) * 10) / 10,
      y1: Math.round(my * 10) / 10,
      x2: Math.round((mx + len / 2) * 10) / 10,
      y2: Math.round(my * 10) / 10,
    };
  }
  return {
    x1: Math.round(mx * 10) / 10,
    y1: Math.round((my - len / 2) * 10) / 10,
    x2: Math.round(mx * 10) / 10,
    y2: Math.round((my + len / 2) * 10) / 10,
  };
}

/**
 * Resizes a wall to an exact target length in meters while keeping its anchor point (x1, y1) and direction.
 */
export function resizeWallEndpointsToMeters(
  wall: Pick<ArchitecturalWall, 'x1' | 'y1' | 'x2' | 'y2'>,
  targetMeters: number,
  pixelsPerMeter: number
): { x1: number; y1: number; x2: number; y2: number } {
  const safeMeters = Math.max(0.3, Math.min(200, targetMeters));
  const targetPx = safeMeters * Math.max(1, pixelsPerMeter);
  const dx = wall.x2 - wall.x1;
  const dy = wall.y2 - wall.y1;
  const curLen = Math.hypot(dx, dy);
  const ux = curLen > 1e-4 ? dx / curLen : 1;
  const uy = curLen > 1e-4 ? dy / curLen : 0;
  return {
    x1: wall.x1,
    y1: wall.y1,
    x2: Math.round((wall.x1 + ux * targetPx) * 10) / 10,
    y2: Math.round((wall.y1 + uy * targetPx) * 10) / 10,
  };
}

/**
 * Extends a nearly-horizontal or nearly-vertical wall cleanly to sit 100% flush between the two
 * opposing walls of the room or corridor enclosing its midpoint!
 */
export function extendWallToEnclosingRoomBounds(
  wall: Pick<ArchitecturalWall, 'x1' | 'y1' | 'x2' | 'y2'>,
  rooms: readonly FloorRoom[]
): { x1: number; y1: number; x2: number; y2: number; roomId: string } | null {
  const mx = (wall.x1 + wall.x2) / 2;
  const my = (wall.y1 + wall.y2) / 2;
  const enclosing = rooms.find(
    (r) => mx >= r.x - 6 && mx <= r.x + r.width + 6 && my >= r.y - 6 && my <= r.y + r.height + 6
  );
  if (!enclosing) return null;

  const isHoriz = Math.abs(wall.x2 - wall.x1) >= Math.abs(wall.y2 - wall.y1);
  if (isHoriz) {
    const clampedY = Math.max(enclosing.y, Math.min(enclosing.y + enclosing.height, my));
    const ratio = enclosing.height > 0 ? (clampedY - enclosing.y) / enclosing.height : 0.5;
    if (ratio <= 0.04) {
      return { ...computeCorridorEndWallSegment(enclosing, 'top'), roomId: enclosing.id };
    }
    if (ratio >= 0.96) {
      return { ...computeCorridorEndWallSegment(enclosing, 'bottom'), roomId: enclosing.id };
    }
    const seg = computeRoomDividerWallSegment(enclosing, 'horizontal', ratio);
    return { ...seg, roomId: enclosing.id };
  }

  const clampedX = Math.max(enclosing.x, Math.min(enclosing.x + enclosing.width, mx));
  const ratio = enclosing.width > 0 ? (clampedX - enclosing.x) / enclosing.width : 0.5;
  if (ratio <= 0.04) {
    return { ...computeCorridorEndWallSegment(enclosing, 'left'), roomId: enclosing.id };
  }
  if (ratio >= 0.96) {
    return { ...computeCorridorEndWallSegment(enclosing, 'right'), roomId: enclosing.id };
  }
  const seg = computeRoomDividerWallSegment(enclosing, 'vertical', ratio);
  return { ...seg, roomId: enclosing.id };
}

export interface RoomSplitByWallResult {
  targetRoom: FloorRoom;
  axis: 'vertical' | 'horizontal';
  cutCoord: number;
  halfA: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height'>;
  halfB: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height'>;
}

/**
 * Detects whether an ArchitecturalWall cleanly divides a rectangular room (non-polygon) into
 * two valid rooms (>= 1.0m each) along a vertical or horizontal cut.
 */
export function findSplittableRoomForWall(
  wall: Pick<ArchitecturalWall, 'x1' | 'y1' | 'x2' | 'y2'>,
  rooms: readonly FloorRoom[],
  pixelsPerMeter: number
): RoomSplitByWallResult | null {
  const dx = Math.abs(wall.x2 - wall.x1);
  const dy = Math.abs(wall.y2 - wall.y1);
  const isVertical = dx <= 8 && dy >= 16;
  const isHorizontal = dy <= 8 && dx >= 16;
  if (!isVertical && !isHorizontal) return null;

  const minRoomDimPx = Math.max(20, Math.round(Math.max(1, pixelsPerMeter) * 1.0));
  const mx = (wall.x1 + wall.x2) / 2;
  const my = (wall.y1 + wall.y2) / 2;

  for (const room of rooms) {
    if (room.outlinePoints && room.outlinePoints.length >= 3) continue;
    if (isVertical) {
      const cutX = Math.round(mx);
      const minY = Math.min(wall.y1, wall.y2);
      const maxY = Math.max(wall.y1, wall.y2);
      const leftW = cutX - room.x;
      const rightW = room.x + room.width - cutX;
      const coversHeight =
        minY <= room.y + room.height * 0.2 && maxY >= room.y + room.height * 0.8;
      if (leftW >= minRoomDimPx && rightW >= minRoomDimPx && coversHeight && my >= room.y && my <= room.y + room.height) {
        return {
          targetRoom: room,
          axis: 'vertical',
          cutCoord: cutX,
          halfA: { x: room.x, y: room.y, width: leftW, height: room.height },
          halfB: { x: cutX, y: room.y, width: rightW, height: room.height },
        };
      }
    } else if (isHorizontal) {
      const cutY = Math.round(my);
      const minX = Math.min(wall.x1, wall.x2);
      const maxX = Math.max(wall.x1, wall.x2);
      const topH = cutY - room.y;
      const bottomH = room.y + room.height - cutY;
      const coversWidth =
        minX <= room.x + room.width * 0.2 && maxX >= room.x + room.width * 0.8;
      if (topH >= minRoomDimPx && bottomH >= minRoomDimPx && coversWidth && mx >= room.x && mx <= room.x + room.width) {
        return {
          targetRoom: room,
          axis: 'horizontal',
          cutCoord: cutY,
          halfA: { x: room.x, y: room.y, width: room.width, height: topH },
          halfB: { x: room.x, y: cutY, width: room.width, height: bottomH },
        };
      }
    }
  }

  return null;
}
