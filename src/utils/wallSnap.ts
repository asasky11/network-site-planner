import {
  BuildingFootprint,
  BuildingSymbol,
  BuildingSymbolType,
  FloorRoom,
  Point,
  SiteFloorPlan,
} from '../types/network';
import {
  getFootprintWorldHoles,
  getFootprintWorldOuterPolygons,
  isPointStrictlyInPolygon,
} from './footprintTrim';
import { resolveFloorStructuralFootprint } from './geometry';
import { buildGypsumDividerGeometry, resolveGypsumConfig } from './gypsumPartition';

export function isWallMountedSymbolType(type: BuildingSymbolType): boolean {
  return type === 'door_single' || type === 'door_double' || type === 'window';
}

export function isWallAlignedAccessoryType(type: BuildingSymbolType): boolean {
  return (
    type === 'door_single' ||
    type === 'door_double' ||
    type === 'window' ||
    type === 'electrical_panel' ||
    type === 'fire_safety' ||
    type === 'grounding_point' ||
    type === 'gypsum_partition'
  );
}

interface WallSegmentCandidate {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Preferred symbol rotationDeg so local -Y swing/front points cleanly into the interior */
  rotationDeg: number;
  /** Unit normal pointing inward into the room/building */
  inwardNormal: Point;
  isDiagonal: boolean;
  roomId?: string;
  isBroadZone?: boolean;
  isBuildingPerimeter?: boolean;
}

export interface WallSnapResult {
  snapped: boolean;
  x: number;
  y: number;
  rotationDeg: number;
  distancePx: number;
  isDiagonal?: boolean;
  roomId?: string;
}

export function normalizeRotationDeg(deg: number): number {
  const rounded = Math.round(deg * 10) / 10;
  const norm = ((rounded % 360) + 360) % 360;
  return norm === 360 || Object.is(norm, -0) ? 0 : norm;
}

/**
 * Computes the exact `rotationDeg` (in Konva/Canvas screen coordinates where local `-Y`
 * is the door swing / accessory front face) for an edge `(a -> b)` of ANY simple polygon
 * (convex angled chamfer OR concave V-bay / L-shape / U-shape / recessed cutout).
 * Uses ray-casting interior probing so doors NEVER flip outward even on concave angles!
 */
export function computePolygonEdgeInwardRotationDeg(
  a: Point,
  b: Point,
  polygon: readonly Point[],
  invertForHole = false
): { rotationDeg: number; inwardNormal: Point } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) {
    return { rotationDeg: 0, inwardNormal: { x: 0, y: -1 } };
  }
  const baseAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const rad = (baseAngle * Math.PI) / 180;
  // In screen coords (+X right, +Y down), rotating local -Y=(0,-1) by theta gives (+sin(theta), -cos(theta))
  const n1x = Math.sin(rad);
  const n1y = -Math.cos(rad);
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;

  const probeDist = Math.min(2.0, Math.max(0.5, len * 0.1));
  const p1Inside = isPointStrictlyInPolygon(midX + n1x * probeDist, midY + n1y * probeDist, polygon);
  const p2Inside = isPointStrictlyInPolygon(midX - n1x * probeDist, midY - n1y * probeDist, polygon);

  let useBase: boolean;
  if (p1Inside !== p2Inside) {
    useBase = invertForHole ? p2Inside : p1Inside;
  } else {
    // Degenerate fallback: use centroid dot product
    const cx = polygon.reduce((acc, p) => acc + p.x, 0) / Math.max(1, polygon.length);
    const cy = polygon.reduce((acc, p) => acc + p.y, 0) / Math.max(1, polygon.length);
    const dotInward = n1x * (cx - midX) + n1y * (cy - midY);
    useBase = invertForHole ? dotInward < 0 : dotInward >= 0;
  }

  const finalDeg = normalizeRotationDeg(useBase ? baseAngle : baseAngle + 180);
  const inwardNormal = useBase ? { x: n1x, y: n1y } : { x: -n1x, y: -n1y };
  return { rotationDeg: finalDeg, inwardNormal };
}

function appendPolygonWallSegments(
  segments: WallSegmentCandidate[],
  pts: readonly Point[],
  meta: {
    roomId?: string;
    isBroadZone?: boolean;
    isBuildingPerimeter?: boolean;
    openEdgeSet?: ReadonlySet<number>;
    invertForHole?: boolean;
  }
): void {
  if (pts.length < 3) return;
  for (let i = 0; i < pts.length; i += 1) {
    if (meta.openEdgeSet?.has(i)) continue;
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 10) continue;
    const isDiagonal = Math.abs(dx) >= 1.5 && Math.abs(dy) >= 1.5;
    const { rotationDeg, inwardNormal } = computePolygonEdgeInwardRotationDeg(
      a,
      b,
      pts,
      Boolean(meta.invertForHole)
    );
    segments.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      rotationDeg,
      inwardNormal,
      isDiagonal,
      roomId: meta.roomId,
      isBroadZone: meta.isBroadZone,
      isBuildingPerimeter: meta.isBuildingPerimeter,
    });
  }
}

function collectFloorWallSegments(site: SiteFloorPlan): WallSegmentCandidate[] {
  const segments: WallSegmentCandidate[] = [];

  // 1. Room walls (4 perimeter edges or polygon outline edges, skipping removed openWallEdges)
  for (const room of site.rooms) {
    const isBroad =
      room.zoneKind === 'corridor' ||
      room.zoneKind === 'space' ||
      room.zoneKind === 'lobby';
    const openEdgeSet =
      room.openWallEdges && room.openWallEdges.length > 0 ? new Set(room.openWallEdges) : undefined;
    if (room.outlinePoints && room.outlinePoints.length >= 3) {
      const pts = room.outlinePoints.map((p) => ({ x: room.x + p.x, y: room.y + p.y }));
      appendPolygonWallSegments(segments, pts, {
        roomId: room.id,
        isBroadZone: isBroad,
        openEdgeSet,
      });
    } else {
      const x0 = room.x;
      const y0 = room.y;
      const x1 = room.x + room.width;
      const y1 = room.y + room.height;
      // Edge 0: Top wall -> swing downward (+Y into room) => 180°
      if (!openEdgeSet?.has(0)) {
        segments.push({
          x1: x0,
          y1: y0,
          x2: x1,
          y2: y0,
          rotationDeg: 180,
          inwardNormal: { x: 0, y: 1 },
          isDiagonal: false,
          roomId: room.id,
          isBroadZone: isBroad,
        });
      }
      // Edge 1: Right wall -> swing leftward (-X into room) => 270°
      if (!openEdgeSet?.has(1)) {
        segments.push({
          x1: x1,
          y1: y0,
          x2: x1,
          y2: y1,
          rotationDeg: 270,
          inwardNormal: { x: -1, y: 0 },
          isDiagonal: false,
          roomId: room.id,
          isBroadZone: isBroad,
        });
      }
      // Edge 2: Bottom wall -> swing upward (-Y into room) => 0°
      if (!openEdgeSet?.has(2)) {
        segments.push({
          x1: x0,
          y1: y1,
          x2: x1,
          y2: y1,
          rotationDeg: 0,
          inwardNormal: { x: 0, y: -1 },
          isDiagonal: false,
          roomId: room.id,
          isBroadZone: isBroad,
        });
      }
      // Edge 3: Left wall -> swing rightward (+X into room) => 90°
      if (!openEdgeSet?.has(3)) {
        segments.push({
          x1: x0,
          y1: y0,
          x2: x0,
          y2: y1,
          rotationDeg: 90,
          inwardNormal: { x: 1, y: 0 },
          isDiagonal: false,
          roomId: room.id,
          isBroadZone: isBroad,
        });
      }
    }
  }

  // 2. Standalone Architectural Walls (horizontal, vertical, or diagonal)
  for (const w of site.walls) {
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const len = Math.hypot(dx, dy);
    if (len < 10) continue;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const rad = (angle * Math.PI) / 180;
    segments.push({
      x1: w.x1,
      y1: w.y1,
      x2: w.x2,
      y2: w.y2,
      rotationDeg: normalizeRotationDeg(angle),
      inwardNormal: { x: Math.sin(rad), y: -Math.cos(rad) },
      isDiagonal: Math.abs(dx) >= 1.5 && Math.abs(dy) >= 1.5,
    });
  }

  // 2.5. Enclosed architectural restroom & gypsum partition walls (so doors/windows snap like real rooms)
  for (const sym of site.buildingSymbols ?? []) {
    const isWalledRestroom = sym.symbolType === 'restroom' && sym.hasRestroomWalls !== false;
    const isGypsum = sym.symbolType === 'gypsum_partition';
    if (!isWalledRestroom && !isGypsum) continue;
    const hw = Math.max(18, sym.width) / 2;
    const hh = Math.max(10, sym.height) / 2;
    const rad = ((sym.rotationDeg ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toWorld = (lx: number, ly: number): Point => ({
      x: sym.x + lx * cos - ly * sin,
      y: sym.y + lx * sin + ly * cos,
    });
    if (isGypsum) {
      const gCfg = resolveGypsumConfig(sym);
      if (gCfg.layout === 'wall') {
        const a = toWorld(-hw, 0);
        const b = toWorld(hw, 0);
        segments.push({
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          rotationDeg: normalizeRotationDeg(sym.rotationDeg ?? 0),
          inwardNormal: { x: Math.sin(rad), y: -Math.cos(rad) },
          isDiagonal: Math.abs(b.x - a.x) >= 1.5 && Math.abs(b.y - a.y) >= 1.5,
          roomId: sym.roomId,
        });
        continue;
      }
      if (gCfg.layout === 'divider_screen') {
        const divGeom = buildGypsumDividerGeometry(
          sym.width,
          sym.height,
          gCfg.dividerShape,
          gCfg.workZonesCount
        );
        for (const seg of divGeom.segments) {
          const a = toWorld(seg.x1, seg.y1);
          const b = toWorld(seg.x2, seg.y2);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          if (len < 4) continue;
          const ang = normalizeRotationDeg((Math.atan2(dy, dx) * 180) / Math.PI);
          segments.push({
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            rotationDeg: ang,
            inwardNormal: { x: dy / len, y: -dx / len },
            isDiagonal: Math.abs(dx) >= 1.5 && Math.abs(dy) >= 1.5,
            roomId: sym.roomId,
          });
        }
        continue;
      }
    }
    const corners = [
      toWorld(-hw, -hh),
      toWorld(hw, -hh),
      toWorld(hw, hh),
      toWorld(-hw, hh),
    ];
    appendPolygonWallSegments(segments, corners, { roomId: sym.roomId });
  }

  // 3. Building Footprint perimeter walls (supports rectangular, angled facade, multi-island & courtyard holes)
  const fp = resolveFloorStructuralFootprint(site);
  if (fp) {
    const outerPolys = getFootprintWorldOuterPolygons(fp);
    for (const poly of outerPolys) {
      appendPolygonWallSegments(segments, poly, { isBuildingPerimeter: true });
    }
    const holePolys = getFootprintWorldHoles(fp);
    for (const hole of holePolys) {
      appendPolygonWallSegments(segments, hole, {
        isBuildingPerimeter: true,
        invertForHole: true,
      });
    }
  }

  return segments;
}

/**
 * Snaps a door or window symbol flush onto the nearest room wall, architectural wall, or building
 * perimeter within `maxSnapDistPx` and rotates it strictly parallel to that wall (with exact inward swing).
 */
export function snapDoorOrWindowToNearestWall(
  site: SiteFloorPlan,
  point: Point,
  symbolWidth: number,
  maxSnapDistPx = 44
): WallSnapResult {
  const segments = collectFloorWallSegments(site);
  let best: WallSnapResult | null = null;
  let bestIsBroad = true;

  for (const seg of segments) {
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;
    const len = Math.sqrt(lenSq);

    let t = ((point.x - seg.x1) * dx + (point.y - seg.y1) * dy) / lenSq;
    // Clamp slightly inside corners so the door passage never overhangs past a wall end
    const padRatio = Math.min(0.45, Math.min(len * 0.4, symbolWidth * 0.5 + 4) / len);
    t = Math.max(padRatio, Math.min(1 - padRatio, t));

    const projX = seg.x1 + dx * t;
    const projY = seg.y1 + dy * t;
    const dist = Math.hypot(point.x - projX, point.y - projY);

    const segIsBroad = !seg.roomId || Boolean(seg.isBroadZone);
    const isCloser = !best || dist < best.distancePx - 0.5;
    const isTieWithBetterRoom =
      Boolean(best) &&
      Math.abs(dist - best!.distancePx) <= 0.5 &&
      !segIsBroad &&
      bestIsBroad;

    if (dist <= maxSnapDistPx && (isCloser || isTieWithBetterRoom)) {
      best = {
        snapped: true,
        x: Math.round(projX),
        y: Math.round(projY),
        rotationDeg: seg.rotationDeg,
        distancePx: dist,
        isDiagonal: seg.isDiagonal,
        roomId: seg.roomId,
      };
      bestIsBroad = segIsBroad;
    }
  }

  if (best) return best;
  return {
    snapped: false,
    x: Math.round(point.x),
    y: Math.round(point.y),
    rotationDeg: 0,
    distancePx: Infinity,
  };
}

/**
 * Snaps ANY building accessory (door, window, electrical panel, fire cabinet, grounding point,
 * gypsum partition, etc.) to the nearest building or room wall and aligns its angle flush with that wall.
 * - Wall openings (`door_single`, `door_double`, `window`) sit centered ON the wall line with inward swing.
 * - Wall-backed accessories (`electrical_panel`, `fire_safety`, `grounding_point`) sit flush INSIDE
 *   against the inner face of the wall, rotated strictly parallel to the wall (including angled walls!).
 * - Free-standing accessories (`staircase`, `elevator`, `hvac_unit`, etc.) adopt the wall's angle cleanly.
 */
export function snapAccessoryToNearestWall(
  site: SiteFloorPlan,
  point: Point,
  symbolWidth: number,
  symbolHeight: number,
  symbolType: BuildingSymbolType,
  maxSnapDistPx = 44,
  options?: { onlyDiagonalWalls?: boolean; rotateOnly?: boolean }
): WallSnapResult {
  if (isWallMountedSymbolType(symbolType) && !options?.rotateOnly) {
    return snapDoorOrWindowToNearestWall(site, point, symbolWidth, maxSnapDistPx);
  }

  const segments = collectFloorWallSegments(site);
  let bestSeg: WallSegmentCandidate | null = null;
  let bestProj: Point = point;
  let bestDist = Infinity;

  for (const seg of segments) {
    if (options?.onlyDiagonalWalls && !seg.isDiagonal) continue;
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;
    const len = Math.sqrt(lenSq);
    const padRatio = Math.min(0.45, Math.min(len * 0.4, symbolWidth * 0.5 + 3) / len);
    const t = Math.max(
      padRatio,
      Math.min(1 - padRatio, ((point.x - seg.x1) * dx + (point.y - seg.y1) * dy) / lenSq)
    );
    const projX = seg.x1 + dx * t;
    const projY = seg.y1 + dy * t;
    const dist = Math.hypot(point.x - projX, point.y - projY);
    if (dist <= maxSnapDistPx && dist < bestDist - 0.5) {
      bestDist = dist;
      bestSeg = seg;
      bestProj = { x: projX, y: projY };
    }
  }

  if (!bestSeg) {
    return {
      snapped: false,
      x: Math.round(point.x),
      y: Math.round(point.y),
      rotationDeg: 0,
      distancePx: Infinity,
    };
  }

  if (options?.rotateOnly) {
    return {
      snapped: true,
      x: Math.round(point.x),
      y: Math.round(point.y),
      rotationDeg: bestSeg.rotationDeg,
      distancePx: bestDist,
      isDiagonal: bestSeg.isDiagonal,
      roomId: bestSeg.roomId,
    };
  }

  const isWallBacked =
    symbolType === 'electrical_panel' ||
    symbolType === 'fire_safety' ||
    symbolType === 'grounding_point';
  const offsetInward = isWallBacked ? Math.max(4, symbolHeight / 2 + 1) : 0;

  return {
    snapped: true,
    x: Math.round(bestProj.x + bestSeg.inwardNormal.x * offsetInward),
    y: Math.round(bestProj.y + bestSeg.inwardNormal.y * offsetInward),
    rotationDeg: bestSeg.rotationDeg,
    distancePx: bestDist,
    isDiagonal: bestSeg.isDiagonal,
    roomId: bestSeg.roomId,
  };
}

function projectPointOntoPolygons(
  pt: Point,
  outerPolys: readonly Point[][],
  holePolys: readonly Point[][] = [],
  symbolWidth = 36
): { x: number; y: number; rotationDeg: number; inwardNormal: Point; dist: number; isDiagonal: boolean } | null {
  let best: {
    x: number;
    y: number;
    rotationDeg: number;
    inwardNormal: Point;
    dist: number;
    isDiagonal: boolean;
  } | null = null;

  const checkPoly = (pts: readonly Point[], invertForHole: boolean) => {
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 100) continue;
      const len = Math.sqrt(lenSq);
      const padRatio = Math.min(0.42, Math.min(len * 0.35, symbolWidth * 0.5 + 3) / len);
      const t = Math.max(
        padRatio,
        Math.min(1 - padRatio, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq)
      );
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const dist = Math.hypot(pt.x - px, pt.y - py);
      if (!best || dist < best.dist - 0.5) {
        const { rotationDeg, inwardNormal } = computePolygonEdgeInwardRotationDeg(
          a,
          b,
          pts,
          invertForHole
        );
        best = {
          x: Math.round(px),
          y: Math.round(py),
          rotationDeg,
          inwardNormal,
          dist,
          isDiagonal: Math.abs(dx) >= 1.5 && Math.abs(dy) >= 1.5,
        };
      }
    }
  };

  for (const poly of outerPolys) checkPoly(poly, false);
  for (const hole of holePolys) checkPoly(hole, true);
  return best;
}

function isPointInsideFootprintPolys(
  x: number,
  y: number,
  outerPolys: readonly Point[][],
  holePolys: readonly Point[][]
): boolean {
  const inOuter = outerPolys.some((poly) => isPointStrictlyInPolygon(x, y, poly));
  if (!inOuter) return false;
  if (holePolys.some((h) => isPointStrictlyInPolygon(x, y, h))) return false;
  return true;
}

/**
 * Automatically re-positions and re-orients exterior doors, windows, and perimeter accessories
 * whenever a building's footprint changes shape (e.g., applying an angled facade / corner chamfer /
 * slanted wall / V-bay, or trimming empty footprint area), so doors & accessories NEVER float
 * outside the cut corner or keep stale orthogonal angles!
 */
export function realignBuildingAccessoriesToFootprint(
  symbols: readonly BuildingSymbol[] | undefined,
  prevFootprint: BuildingFootprint | null | undefined,
  nextFootprint: BuildingFootprint | null | undefined
): BuildingSymbol[] {
  if (!symbols || symbols.length === 0 || !nextFootprint) {
    return symbols ? [...symbols] : [];
  }

  const prevOuters = prevFootprint ? getFootprintWorldOuterPolygons(prevFootprint) : [];
  const prevHoles = prevFootprint ? getFootprintWorldHoles(prevFootprint) : [];
  const nextOuters = getFootprintWorldOuterPolygons(nextFootprint);
  const nextHoles = getFootprintWorldHoles(nextFootprint);
  if (nextOuters.length === 0) return [...symbols];

  return symbols.map((sym) => {
    if (sym.positionLocked) return sym;
    const isOpening = isWallMountedSymbolType(sym.symbolType);
    const isWallBacked =
      sym.symbolType === 'electrical_panel' ||
      sym.symbolType === 'fire_safety' ||
      sym.symbolType === 'grounding_point';
    if (!isOpening && !isWallBacked) return sym;

    const pt = { x: sym.x, y: sym.y };
    const nextProj = projectPointOntoPolygons(pt, nextOuters, nextHoles, sym.width);
    if (!nextProj) return sym;

    const prevProj =
      prevOuters.length > 0 ? projectPointOntoPolygons(pt, prevOuters, prevHoles, sym.width) : null;
    const wasOnPrevPerimeter = prevProj !== null && prevProj.dist <= 18;
    const isNowOutsideNext = !isPointInsideFootprintPolys(sym.x, sym.y, nextOuters, nextHoles);
    const isRightOnNextPerimeter = nextProj.dist <= 18;

    if (isOpening) {
      // Only re-align exterior / perimeter openings (or openings pushed outside the new angled corner)
      // Leave interior room doors that sit strictly inside the building untouched!
      if (!wasOnPrevPerimeter && !(isNowOutsideNext && nextProj.dist <= 180) && !isRightOnNextPerimeter) {
        return sym;
      }
      // If it belongs to an interior room and stays well inside the building, don't pull it to exterior wall
      if (sym.roomId && !isNowOutsideNext && !isRightOnNextPerimeter) {
        return sym;
      }
      return {
        ...sym,
        x: nextProj.x,
        y: nextProj.y,
        rotationDeg: nextProj.rotationDeg,
      };
    }

    // Wall-backed MEP accessories left outside a newly chamfered corner -> pull inside flush against angled wall
    if (isWallBacked && isNowOutsideNext && nextProj.dist <= 140) {
      const offsetInward = Math.max(4, sym.height / 2 + 1);
      return {
        ...sym,
        x: Math.round(nextProj.x + nextProj.inwardNormal.x * offsetInward),
        y: Math.round(nextProj.y + nextProj.inwardNormal.y * offsetInward),
        rotationDeg: nextProj.rotationDeg,
      };
    }

    return sym;
  });
}

/**
 * Automatically re-positions and re-orients standalone wall-mounted doors/windows attached to a room
 * whenever that room's boundary changes (e.g., adding an angled corner, slanted wall, or notch cutout).
 */
export function realignRoomWallAccessories(
  symbols: readonly BuildingSymbol[] | undefined,
  prevRoom: FloorRoom,
  nextRoom: FloorRoom
): BuildingSymbol[] {
  if (!symbols || symbols.length === 0) return symbols ? [...symbols] : [];

  const getRoomWorldPoly = (r: FloorRoom): Point[] =>
    r.outlinePoints && r.outlinePoints.length >= 3
      ? r.outlinePoints.map((p) => ({ x: r.x + p.x, y: r.y + p.y }))
      : [
          { x: r.x, y: r.y },
          { x: r.x + r.width, y: r.y },
          { x: r.x + r.width, y: r.y + r.height },
          { x: r.x, y: r.y + r.height },
        ];

  const prevPoly = getRoomWorldPoly(prevRoom);
  const nextPoly = getRoomWorldPoly(nextRoom);
  const openSet = new Set(nextRoom.openWallEdges ?? []);

  // Collect solid edges of nextRoom
  const nextEdges: Array<{ a: Point; b: Point }> = [];
  for (let i = 0; i < nextPoly.length; i += 1) {
    if (openSet.has(i)) continue;
    nextEdges.push({ a: nextPoly[i], b: nextPoly[(i + 1) % nextPoly.length] });
  }
  if (nextEdges.length === 0) return [...symbols];

  return symbols.map((sym) => {
    if (sym.positionLocked) return sym;
    if (!isWallMountedSymbolType(sym.symbolType)) return sym;

    const pt = { x: sym.x, y: sym.y };
    const prevProj = projectPointOntoPolygons(pt, [prevPoly], [], sym.width);
    const belongsToRoom = sym.roomId === nextRoom.id || (prevProj !== null && prevProj.dist <= 16);
    if (!belongsToRoom) return sym;

    // Project onto closest remaining solid edge of nextRoom
    let best: { x: number; y: number; rotationDeg: number; dist: number } | null = null;
    for (const edge of nextEdges) {
      const dx = edge.b.x - edge.a.x;
      const dy = edge.b.y - edge.a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 100) continue;
      const len = Math.sqrt(lenSq);
      const padRatio = Math.min(0.42, Math.min(len * 0.35, sym.width * 0.5 + 3) / len);
      const t = Math.max(
        padRatio,
        Math.min(1 - padRatio, ((pt.x - edge.a.x) * dx + (pt.y - edge.a.y) * dy) / lenSq)
      );
      const px = edge.a.x + dx * t;
      const py = edge.a.y + dy * t;
      const dist = Math.hypot(pt.x - px, pt.y - py);
      if (!best || dist < best.dist - 0.5) {
        const { rotationDeg } = computePolygonEdgeInwardRotationDeg(edge.a, edge.b, nextPoly, false);
        best = { x: Math.round(px), y: Math.round(py), rotationDeg, dist };
      }
    }
    if (!best) return sym;
    return {
      ...sym,
      x: best.x,
      y: best.y,
      rotationDeg: best.rotationDeg,
      roomId: nextRoom.id,
    };
  });
}
