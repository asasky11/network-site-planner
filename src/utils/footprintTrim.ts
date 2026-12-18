import type { BuildingFootprint, FloorRoom, Point, SiteFloorPlan } from '../types/network';
import { resolveRoomExtensionWingId, resolveSymbolExtensionWingId } from './buildingExtensions';

const GRID_SCALE = 20; // 0.05 px snapping grid for airtight topology chaining
const COORD_EPS = 1e-4;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function snapHalfPx(n: number): number {
  return Math.round(n * 2) / 2;
}

function quantKey(p: Point): string {
  return `${Math.round(p.x * GRID_SCALE)},${Math.round(p.y * GRID_SCALE)}`;
}

/**
 * Signed polygon area in screen coordinates (+X right, +Y down).
 * Positive => clockwise (solid outer contour); Negative => counter-clockwise (interior hole).
 */
export function computeSignedPolygonArea(poly: readonly Point[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function ensureClockwisePolygon(poly: readonly Point[]): Point[] {
  const copy = poly.map((p) => ({ x: round2(p.x), y: round2(p.y) }));
  if (copy.length < 3) return copy;
  return computeSignedPolygonArea(copy) < 0 ? copy.reverse() : copy;
}

export function isPointStrictlyInPolygon(x: number, y: number, poly: readonly Point[]): boolean {
  if (poly.length < 3) return false;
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

function isPointInAnyPolygon(
  x: number,
  y: number,
  polys: ReadonlyArray<{ pts: Point[]; minX: number; minY: number; maxX: number; maxY: number }>
): boolean {
  for (const p of polys) {
    if (x < p.minX - 0.01 || x > p.maxX + 0.01 || y < p.minY - 0.01 || y > p.maxY + 0.01) {
      continue;
    }
    if (isPointStrictlyInPolygon(x, y, p.pts)) return true;
  }
  return false;
}

function projectParamOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number | null {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return null;
  const t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t <= 1e-5 || t >= 1 - 1e-5) return null;
  const projX = ax + dx * t;
  const projY = ay + dy * t;
  if (Math.hypot(px - projX, py - projY) <= 0.25) {
    return t;
  }
  return null;
}

function segmentIntersectionParamOnFirst(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number | null {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t > 1e-5 && t < 1 - 1e-5 && u >= -1e-4 && u <= 1 + 1e-4) {
    return t;
  }
  return null;
}

function simplifyClosedPolygon(raw: readonly Point[]): Point[] {
  // 1. Remove consecutive duplicate points
  const dedup: Point[] = [];
  for (const p of raw) {
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.35) {
      dedup.push({ x: round2(p.x), y: round2(p.y) });
    }
  }
  if (dedup.length >= 2) {
    const first = dedup[0];
    const last = dedup[dedup.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.35) {
      dedup.pop();
    }
  }
  if (dedup.length < 3) return dedup;

  // 2. Iteratively remove collinear intermediate vertices
  let pts = dedup;
  let changed = true;
  while (changed && pts.length >= 3) {
    changed = false;
    const next: Point[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i += 1) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const nxt = pts[(i + 1) % n];
      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const v2x = nxt.x - curr.x;
      const v2y = nxt.y - curr.y;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 < 0.35 || l2 < 0.35) {
        changed = true;
        continue;
      }
      const cross = Math.abs(v1x * v2y - v1y * v2x) / (l1 * l2);
      const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (cross < 0.008 && dot > 0.99) {
        changed = true;
        continue;
      }
      next.push(curr);
    }
    pts = next;
  }
  return pts;
}

export interface PlanarPolygonUnionResult {
  outerPolygons: Point[][];
  holes: Point[][];
}

/**
 * Computes the exact 2D planar union boundary of an arbitrary set of simple polygons
 * (rectangles, angled/chamfered polygons, L/U/T/O shapes, rotated OBBs, disconnected wings).
 * Returns clockwise outer boundary polygons and counter-clockwise interior empty hole polygons.
 */
export function computePlanarPolygonsUnion(
  rawPolygons: ReadonlyArray<readonly Point[]>
): PlanarPolygonUnionResult {
  const polys = rawPolygons
    .map((p) =>
      ensureClockwisePolygon(
        simplifyClosedPolygon(p.map((pt) => ({ x: snapHalfPx(pt.x), y: snapHalfPx(pt.y) })))
      )
    )
    .filter((p) => p.length >= 3 && Math.abs(computeSignedPolygonArea(p)) >= 4)
    .map((pts) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of pts) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      return { pts, minX, minY, maxX, maxY };
    });

  if (polys.length === 0) {
    return { outerPolygons: [], holes: [] };
  }
  if (polys.length === 1) {
    return { outerPolygons: [polys[0].pts], holes: [] };
  }

  interface DirectedEdge {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    polyIdx: number;
  }

  const allEdges: DirectedEdge[] = [];
  polys.forEach((poly, polyIdx) => {
    const n = poly.pts.length;
    for (let i = 0; i < n; i += 1) {
      const a = poly.pts[i];
      const b = poly.pts[(i + 1) % n];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.25) continue;
      allEdges.push({
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        minX: Math.min(a.x, b.x),
        minY: Math.min(a.y, b.y),
        maxX: Math.max(a.x, b.x),
        maxY: Math.max(a.y, b.y),
        polyIdx,
      });
    }
  });

  // 1. Split every edge against every potentially intersecting edge from other polygons
  interface BoundarySeg {
    a: Point;
    b: Point;
    startKey: string;
    endKey: string;
    used: boolean;
  }

  const keptSegs: BoundarySeg[] = [];
  const seenDirectedSegKeys = new Set<string>();

  for (let i = 0; i < allEdges.length; i += 1) {
    const e1 = allEdges[i];
    const params: number[] = [0, 1];

    for (let j = 0; j < allEdges.length; j += 1) {
      if (i === j) continue;
      const e2 = allEdges[j];
      if (e1.polyIdx === e2.polyIdx) continue;
      // Fast AABB reject
      if (
        e1.maxX + 0.5 < e2.minX ||
        e2.maxX + 0.5 < e1.minX ||
        e1.maxY + 0.5 < e2.minY ||
        e2.maxY + 0.5 < e1.minY
      ) {
        continue;
      }

      const tCross = segmentIntersectionParamOnFirst(
        e1.ax,
        e1.ay,
        e1.bx,
        e1.by,
        e2.ax,
        e2.ay,
        e2.bx,
        e2.by
      );
      if (tCross !== null) params.push(tCross);

      const tA = projectParamOnSegment(e2.ax, e2.ay, e1.ax, e1.ay, e1.bx, e1.by);
      if (tA !== null) params.push(tA);
      const tB = projectParamOnSegment(e2.bx, e2.by, e1.ax, e1.ay, e1.bx, e1.by);
      if (tB !== null) params.push(tB);
    }

    params.sort((u, v) => u - v);
    const uniqueT: number[] = [params[0]];
    for (let k = 1; k < params.length; k += 1) {
      if (params[k] - uniqueT[uniqueT.length - 1] > COORD_EPS) {
        uniqueT.push(params[k]);
      }
    }

    const dx = e1.bx - e1.ax;
    const dy = e1.by - e1.ay;
    for (let k = 0; k < uniqueT.length - 1; k += 1) {
      const t0 = uniqueT[k];
      const t1 = uniqueT[k + 1];
      const a: Point = { x: round2(e1.ax + dx * t0), y: round2(e1.ay + dy * t0) };
      const b: Point = { x: round2(e1.ax + dx * t1), y: round2(e1.ay + dy * t1) };
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen < 0.25) continue;

      const startKey = quantKey(a);
      const endKey = quantKey(b);
      if (startKey === endKey) continue;

      // Exact two-sided normal classification:
      // Clockwise edge (a -> b) has solid interior on right side: inwardNormal = (-sdy/L, +sdx/L)
      // delta = 0.08 is strictly smaller than the 0.5px input grid so nearby parallel edges never cross probes!
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const nx = -(b.y - a.y) / segLen;
      const ny = (b.x - a.x) / segLen;
      const delta = Math.min(0.08, segLen * 0.15);

      const inInside = isPointInAnyPolygon(mx + nx * delta, my + ny * delta, polys);
      const outInside = isPointInAnyPolygon(mx - nx * delta, my - ny * delta, polys);
      if (!inInside || outInside) continue;

      const segKey = `${startKey}->${endKey}`;
      if (seenDirectedSegKeys.has(segKey)) continue;
      seenDirectedSegKeys.add(segKey);

      keptSegs.push({ a, b, startKey, endKey, used: false });
    }
  }

  if (keptSegs.length === 0) {
    return { outerPolygons: [], holes: [] };
  }

  // 2. Index outgoing segments by start vertex key
  const outgoing = new Map<string, BoundarySeg[]>();
  for (const seg of keptSegs) {
    const list = outgoing.get(seg.startKey);
    if (list) list.push(seg);
    else outgoing.set(seg.startKey, [seg]);
  }

  // 3. Chain directed segments into non-crossing closed loops
  const outerPolygons: Point[][] = [];
  const holes: Point[][] = [];

  for (const startSeg of keptSegs) {
    if (startSeg.used) continue;

    const loop: Point[] = [];
    let curr: BoundarySeg | null = startSeg;
    const maxSteps = keptSegs.length + 4;
    let steps = 0;

    while (curr && steps < maxSteps) {
      curr.used = true;
      loop.push(curr.a);
      steps += 1;

      if (curr.endKey === startSeg.startKey) {
        break;
      }

      const candidates: BoundarySeg[] = (outgoing.get(curr.endKey) ?? []).filter((s) => !s.used);
      if (candidates.length === 0) {
        curr = null;
        break;
      }
      if (candidates.length === 1) {
        curr = candidates[0];
      } else {
        // Pinch vertex: pick smallest positive CCW angle from back-vector (keeps solid interior tight on right)
        const backAngle = Math.atan2(curr.a.y - curr.b.y, curr.a.x - curr.b.x);
        let bestCand = candidates[0];
        let bestSweep = Infinity;
        for (const cand of candidates) {
          const outAngle = Math.atan2(cand.b.y - cand.a.y, cand.b.x - cand.a.x);
          let sweep = backAngle - outAngle;
          while (sweep <= 1e-6) sweep += Math.PI * 2;
          while (sweep > Math.PI * 2 + 1e-6) sweep -= Math.PI * 2;
          if (sweep < bestSweep) {
            bestSweep = sweep;
            bestCand = cand;
          }
        }
        curr = bestCand;
      }
    }

    if (curr && curr.endKey === startSeg.startKey && loop.length >= 3) {
      const simplified = simplifyClosedPolygon(loop);
      if (simplified.length >= 3) {
        const signedArea = computeSignedPolygonArea(simplified);
        if (signedArea >= 4) {
          outerPolygons.push(simplified);
        } else if (signedArea <= -4) {
          holes.push(simplified);
        }
      }
    }
  }

  outerPolygons.sort((a, b) => computeSignedPolygonArea(b) - computeSignedPolygonArea(a));
  holes.sort((a, b) => Math.abs(computeSignedPolygonArea(b)) - Math.abs(computeSignedPolygonArea(a)));

  return { outerPolygons, holes };
}

function roomToWorldPolygon(room: FloorRoom): Point[] {
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return ensureClockwisePolygon(room.outlinePoints.map((p) => ({ x: room.x + p.x, y: room.y + p.y })));
  }
  return [
    { x: room.x, y: room.y },
    { x: room.x + room.width, y: room.y },
    { x: room.x + room.width, y: room.y + room.height },
    { x: room.x, y: room.y + room.height },
  ];
}

function symbolToWorldPolygon(sym: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg?: number;
}): Point[] {
  const hw = Math.max(1, sym.width) / 2;
  const hh = Math.max(1, sym.height) / 2;
  const rad = ((sym.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rot = (lx: number, ly: number): Point => ({
    x: round2(sym.x + lx * cos - ly * sin),
    y: round2(sym.y + lx * sin + ly * cos),
  });
  return ensureClockwisePolygon([
    rot(-hw, -hh),
    rot(hw, -hh),
    rot(hw, hh),
    rot(-hw, hh),
  ]);
}

function wallToStripPolygon(w: { x1: number; y1: number; x2: number; y2: number }, halfThick = 4): Point[] | null {
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const len = Math.hypot(dx, dy);
  if (len < 4) return null;
  const nx = (-dy / len) * halfThick;
  const ny = (dx / len) * halfThick;
  return ensureClockwisePolygon([
    { x: w.x1 + nx, y: w.y1 + ny },
    { x: w.x2 + nx, y: w.y2 + ny },
    { x: w.x2 - nx, y: w.y2 - ny },
    { x: w.x1 - nx, y: w.y1 - ny },
  ]);
}

function isAxisAlignedBoundingRect(poly: readonly Point[], width: number, height: number): boolean {
  if (poly.length !== 4) return false;
  const tol = 1.2;
  const corners = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  return corners.every((c) =>
    poly.some((p) => Math.abs(p.x - c.x) <= tol && Math.abs(p.y - c.y) <= tol)
  );
}

/**
 * Computes the exact trimmed `BuildingFootprint` covering ONLY areas with actual built structure
 * (rooms, corridors, walls, and structural building accessories like stairs/elevators/restrooms) —
 * completely removing empty L/U/stepped corners, angled cutouts, empty courtyards, and empty gaps!
 */
export function computeBuiltOnlyFootprint(
  floor: SiteFloorPlan,
  options?: {
    includeSymbolsEvenWhenEmpty?: boolean;
    includeExtensionWings?: boolean;
  }
): BuildingFootprint | null {
  const includeSymbolsEvenWhenEmpty = options?.includeSymbolsEvenWhenEmpty ?? false;
  const includeExtensionWings = options?.includeExtensionWings ?? false;
  const extensions = floor.buildingExtensions ?? [];

  const worldPolys: Point[][] = [];

  // 1. Rooms & corridors belonging to main building
  for (const r of floor.rooms) {
    if (
      !includeExtensionWings &&
      extensions.length > 0 &&
      resolveRoomExtensionWingId(r, extensions, floor.buildingFootprint) !== null
    ) {
      continue;
    }
    worldPolys.push(roomToWorldPolygon(r));
  }

  // 2. Floor-area-consuming building accessories (stairs, stairwells, elevators, restrooms, columns, etc.)
  const shouldIncludeAccessories =
    includeSymbolsEvenWhenEmpty ||
    floor.rooms.length > 0 ||
    floor.walls.length > 0 ||
    Boolean(floor.buildingFootprint);
  if (shouldIncludeAccessories) {
    for (const sym of floor.buildingSymbols ?? []) {
      if (
        sym.symbolType === 'door_single' ||
        sym.symbolType === 'door_double' ||
        sym.symbolType === 'window'
      ) {
        continue;
      }
      if (
        !includeExtensionWings &&
        extensions.length > 0 &&
        resolveSymbolExtensionWingId(sym, extensions, floor.buildingFootprint, floor.rooms) !== null
      ) {
        continue;
      }
      worldPolys.push(symbolToWorldPolygon(sym));
    }
  }

  // 3. Standalone architectural walls:
  // - If floor has ONLY walls (no rooms/accessories), preserve full wall bounding envelope
  // - If floor has rooms/accessories, include any wall extending outside rooms as a clean structural strip
  if (worldPolys.length === 0 && floor.walls.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const w of floor.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxX = Math.max(maxX, w.x1, w.x2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
    if (!Number.isFinite(minX)) return null;
    return {
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.max(40, Math.round(maxX - minX)),
      height: Math.max(40, Math.round(maxY - minY)),
      name: floor.buildingFootprint?.name || 'مسطح البناء',
      ...(floor.buildingFootprint?.openSpace
        ? { openSpace: { ...floor.buildingFootprint.openSpace } }
        : {}),
    };
  }

  if (floor.walls.length > 0 && worldPolys.length > 0) {
    const roomChecks = worldPolys.map((pts) => ({
      pts,
      minX: Math.min(...pts.map((p) => p.x)),
      minY: Math.min(...pts.map((p) => p.y)),
      maxX: Math.max(...pts.map((p) => p.x)),
      maxY: Math.max(...pts.map((p) => p.y)),
    }));
    for (const w of floor.walls) {
      const midX = (w.x1 + w.x2) / 2;
      const midY = (w.y1 + w.y2) / 2;
      const aInside = isPointInAnyPolygon(w.x1, w.y1, roomChecks);
      const bInside = isPointInAnyPolygon(w.x2, w.y2, roomChecks);
      const mInside = isPointInAnyPolygon(midX, midY, roomChecks);
      if (aInside && bInside && mInside) continue;
      const strip = wallToStripPolygon(w, 4);
      if (strip) worldPolys.push(strip);
    }
  }

  if (worldPolys.length === 0) return null;

  const union = computePlanarPolygonsUnion(worldPolys);
  // If degenerate input ever fails union tracing, fall back directly to individual built polygons
  // rather than returning null (so ZERO empty bounding-rectangle slab ever appears outside rooms!)
  const resolvedOuters =
    union.outerPolygons.length > 0
      ? union.outerPolygons
      : worldPolys.map((p) => ensureClockwisePolygon(p)).filter((p) => p.length >= 3);
  if (resolvedOuters.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of resolvedOuters) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }

  const originX = Math.round(minX);
  const originY = Math.round(minY);
  const width = Math.max(40, Math.round(maxX - originX));
  const height = Math.max(40, Math.round(maxY - originY));

  const localOuters = resolvedOuters.map((poly) =>
    poly.map((p) => ({ x: round2(p.x - originX), y: round2(p.y - originY) }))
  );
  const localHoles = (union.outerPolygons.length > 0 ? union.holes : []).map((hole) =>
    hole.map((p) => ({ x: round2(p.x - originX), y: round2(p.y - originY) }))
  );

  const isPureRect =
    localOuters.length === 1 &&
    localHoles.length === 0 &&
    isAxisAlignedBoundingRect(localOuters[0], width, height);

  return {
    x: originX,
    y: originY,
    width,
    height,
    name: floor.buildingFootprint?.name || 'مسطح البناء',
    ...(!isPureRect ? { outlinePoints: localOuters[0] } : {}),
    ...(localOuters.length > 1 ? { outlinePolygons: localOuters } : {}),
    ...(localHoles.length > 0 ? { outlineHoles: localHoles } : {}),
    ...(floor.buildingFootprint?.openSpace
      ? { openSpace: { ...floor.buildingFootprint.openSpace } }
      : {}),
  };
}

/**
 * Returns ALL local outer polygons for a `BuildingFootprint` (single rectangle, single polygon,
 * or multiple disconnected built regions when empty space between wings was removed).
 */
export function getFootprintLocalOuterPolygons(
  fp: Pick<BuildingFootprint, 'width' | 'height' | 'outlinePoints' | 'outlinePolygons'>
): Point[][] {
  if (fp.outlinePolygons && fp.outlinePolygons.length > 0) {
    const valid = fp.outlinePolygons.filter((p) => p.length >= 3);
    if (valid.length > 0) return valid.map((poly) => poly.map((pt) => ({ ...pt })));
  }
  if (fp.outlinePoints && fp.outlinePoints.length >= 3) {
    return [fp.outlinePoints.map((pt) => ({ ...pt }))];
  }
  return [
    [
      { x: 0, y: 0 },
      { x: fp.width, y: 0 },
      { x: fp.width, y: fp.height },
      { x: 0, y: fp.height },
    ],
  ];
}

/**
 * Returns ALL world-space outer polygons for a `BuildingFootprint`.
 */
export function getFootprintWorldOuterPolygons(
  fp: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height' | 'outlinePoints' | 'outlinePolygons'>
): Point[][] {
  return getFootprintLocalOuterPolygons(fp).map((poly) =>
    poly.map((pt) => ({ x: fp.x + pt.x, y: fp.y + pt.y }))
  );
}

/**
 * Returns ALL local interior empty courtyard holes for a `BuildingFootprint`.
 */
export function getFootprintLocalHoles(
  fp: Pick<BuildingFootprint, 'outlineHoles'>
): Point[][] {
  if (!fp.outlineHoles || fp.outlineHoles.length === 0) return [];
  return fp.outlineHoles
    .filter((h) => h.length >= 3)
    .map((h) => h.map((pt) => ({ ...pt })));
}

/**
 * Returns ALL world-space interior empty courtyard holes for a `BuildingFootprint`.
 */
export function getFootprintWorldHoles(
  fp: Pick<BuildingFootprint, 'x' | 'y' | 'outlineHoles'>
): Point[][] {
  return getFootprintLocalHoles(fp).map((h) =>
    h.map((pt) => ({ x: fp.x + pt.x, y: fp.y + pt.y }))
  );
}
