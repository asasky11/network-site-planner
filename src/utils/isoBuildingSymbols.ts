import { BuildingSymbol, Point } from '../types/network';
import {
  getStairFloorsSpan,
  getStairMaterialSpec,
  getStairRailingStyle,
  getStairStepCount,
  getStairTravelDirection,
  getStairTurnDirection,
  isStairEnclosed,
} from './staircase';
import { buildGypsumDividerGeometry, resolveGypsumConfig } from './gypsumPartition';

export interface IsoBuildingSymbolPrism {
  topFace: Point[];
  sideFaces: Array<{ points: Point[]; fill: string; opacity?: number }>;
  topFill: string;
  stroke: string;
  opacity?: number;
}

export interface IsoBuildingSymbolDetailPoly {
  points: Point[];
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  /** 'back' draws behind prisms (shadows, far-side balustrades); default 'front' draws on top */
  layer?: 'back' | 'front';
}

export interface IsoBuildingSymbolLine {
  points: Point[];
  stroke: string;
  strokeWidth?: number;
  dash?: number[];
  opacity?: number;
  /** 'back' draws behind prisms (far-side handrails); default 'front' draws on top */
  layer?: 'back' | 'front';
}

export interface IsoBuildingSymbolDot {
  x: number;
  y: number;
  r: number;
  fill: string;
  stroke?: string;
}

export interface IsoBuildingSymbolGeometry {
  symbol: BuildingSymbol;
  floorId: string;
  floorIndex: number;
  /** Floor stratum on which this architectural accessory sits (0 = ground floor, 1+ = elevated upper room) */
  elevationLevel: number;
  prisms: IsoBuildingSymbolPrism[];
  detailPolygons?: IsoBuildingSymbolDetailPoly[];
  detailLines?: IsoBuildingSymbolLine[];
  detailDots?: IsoBuildingSymbolDot[];
  labelPoint: Point;
  depth: number;
}

export interface IsoSymbolProjectionContext {
  origin: Point;
  rotationDeg: number;
  projectPoint: (x: number, y: number, z: number) => Point;
  depthScore: (x: number, y: number) => number;
  buildBox: (params: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    zBottom: number;
    zTop: number;
    lightFill: string;
    darkFill: string;
    stroke: string;
  }) => {
    topFace: Point[];
    sideFaces: Array<{ points: Point[]; fill: string; stroke: string }>;
    depth: number;
  };
  includePt: (p: Point) => void;
  /** Active building architectural wall material palette so walled symbols (e.g. restrooms) match rooms seamlessly */
  wallTheme?: {
    sunlitFill: string;
    shadedFill: string;
    capFill: string;
    stroke: string;
    baseboardFill: string;
    defaultOpacity: number;
  };
}

interface PrismColors {
  top: string;
  light: string;
  dark: string;
  stroke: string;
  opacity?: number;
}

/**
 * Bilinearly interpolates a sub-quad `(u0..u1, v0..v1)` on a projected 4-point face
 * `[topLeft, topRight, bottomRight, bottomLeft]`.
 */
function faceQuadLerp(
  quad: readonly Point[],
  u0: number,
  v0: number,
  u1: number,
  v1: number
): Point[] {
  const lerpPt = (u: number, v: number): Point => {
    const topX = quad[0].x + (quad[1].x - quad[0].x) * u;
    const topY = quad[0].y + (quad[1].y - quad[0].y) * u;
    const botX = quad[3].x + (quad[2].x - quad[3].x) * u;
    const botY = quad[3].y + (quad[2].y - quad[3].y) * u;
    return {
      x: Number((topX + (botX - topX) * v).toFixed(2)),
      y: Number((topY + (botY - topY) * v).toFixed(2)),
    };
  };
  return [lerpPt(u0, v0), lerpPt(u1, v0), lerpPt(u1, v1), lerpPt(u0, v1)];
}

function facePointLerp(quad: readonly Point[], u: number, v: number): Point {
  const topX = quad[0].x + (quad[1].x - quad[0].x) * u;
  const topY = quad[0].y + (quad[1].y - quad[0].y) * u;
  const botX = quad[3].x + (quad[2].x - quad[3].x) * u;
  const botY = quad[3].y + (quad[2].y - quad[3].y) * u;
  return {
    x: Number((topX + (botX - topX) * v).toFixed(2)),
    y: Number((topY + (botY - topY) * v).toFixed(2)),
  };
}

/**
 * Picks the widest visible side face of a projected box (primary architectural facade face).
 */
function pickPrimarySideFace(
  sideFaces: ReadonlyArray<{ points: Point[]; fill: string }>
): { points: Point[]; fill: string } | null {
  if (sideFaces.length === 0) return null;
  let best = sideFaces[0];
  let bestSpan = 0;
  for (const sf of sideFaces) {
    if (sf.points.length < 4) continue;
    const span = Math.hypot(sf.points[1].x - sf.points[0].x, sf.points[1].y - sf.points[0].y);
    if (span >= bestSpan) {
      bestSpan = span;
      best = sf;
    }
  }
  return best;
}

/**
 * Picks the narrowest visible side face (used for side louvers/disconnect box on rectangular equipment).
 */
function pickSecondarySideFace(
  sideFaces: ReadonlyArray<{ points: Point[]; fill: string }>
): { points: Point[]; fill: string } | null {
  if (sideFaces.length < 2) return null;
  const primary = pickPrimarySideFace(sideFaces);
  return sideFaces.find((sf) => sf !== primary) ?? sideFaces[1];
}

/**
 * Builds ultra-realistic, architecturally accurate, 360°-rotation-aware 3D Isometric geometry
 * for all 16 building accessories:
 * - Hollow 3D doors (single & double) with swung-open molded/glazed leaves & brass hardware
 * - Hollow 3D double-glazed windows with protruding granite sill, mullions & reflections
 * - All 5 staircase types (straight, L-turn, U-switchback, enclosed fire stairwell, cylindrical spiral)
 *   featuring sloped structural waist slabs, side steel stringers, marble/oak treads with anti-slip
 *   nosings, cantilevered landings with piers, and camera-depth-sorted glass & steel balustrades
 * - Commercial brushed-steel elevator shafts with rooftop penthouse, sliding doors & hall call panel
 * - Industrial HVAC chillers with concrete pad, cylindrical fan shroud(s), blades & copper coils
 * - Electrical MDB panels with DIN-rail breakers, 3-phase meter/LEDs & EMT feeder conduits
 * - Chamfered concrete structural columns with stainless corner guards & molded capital
 * - Telecom/MEP vertical riser shafts with steel cable ladder, clamped fiber conduits & access door
 * - Fire-safety cabinets with alarm strobe, glazed hose reel drum & CO2 extinguisher
 * - Main earthing copper busbars on porcelain standoffs with PE conductors
 * - Fully detailed ceramic-tiled restrooms with stalls, WC toilets, marble vanity, sinks & mirrors
 */
export function buildRealisticIsoBuildingSymbol(params: {
  sym: BuildingSymbol;
  floorId: string;
  floorIndex: number;
  elevationLevel: number;
  symBaseZ: number;
  wallHeight: number;
  storySpacing?: number;
  hasUpperSyncedCore?: boolean;
  hasLowerSyncedCore?: boolean;
  worldOffset: Point;
  ctx: IsoSymbolProjectionContext;
}): IsoBuildingSymbolGeometry {
  const {
    sym,
    floorId,
    floorIndex,
    elevationLevel,
    symBaseZ,
    wallHeight,
    storySpacing,
    hasUpperSyncedCore = false,
    hasLowerSyncedCore = false,
    worldOffset,
    ctx,
  } = params;

  const rawW = Math.max(16, sym.width || 36);
  const rawH = Math.max(12, sym.height || 24);
  const sx = sym.x + worldOffset.x;
  const sy = sym.y + worldOffset.y;
  const effWallH = Math.max(22, wallHeight);

  const prisms: IsoBuildingSymbolPrism[] = [];
  const detailPolygons: IsoBuildingSymbolDetailPoly[] = [];
  const detailLines: IsoBuildingSymbolLine[] = [];
  const detailDots: IsoBuildingSymbolDot[] = [];
  const includePts = (pts: readonly Point[]) => pts.forEach(ctx.includePt);

  // Rotation-aware local coordinate helper factory
  const makeLocalFrame = (rotDeg: number) => {
    const norm = ((rotDeg % 360) + 360) % 360;
    const rad = (norm * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const toWorld = (u: number, v: number): Point => ({
      x: sx + u * c - v * s,
      y: sy + u * s + v * c,
    });
    const proj = (u: number, v: number, z: number): Point => {
      const w = toWorld(u, v);
      const p = ctx.projectPoint(w.x, w.y, z);
      ctx.includePt(p);
      return p;
    };
    const depthUV = (u: number, v: number): number => {
      const w = toWorld(u, v);
      return ctx.depthScore(w.x, w.y);
    };

    const buildPolygonPrism = (
      worldCorners: readonly Point[],
      zBot: number,
      zTop: number,
      colors: PrismColors,
      depthBias = 0
    ): { prism: IsoBuildingSymbolPrism; depth: number; sideFaces: Array<{ points: Point[]; fill: string }> } => {
      const n = worldCorners.length;
      const topFace = worldCorners.map((p) => ctx.projectPoint(p.x, p.y, zTop));
      const botFace = worldCorners.map((p) => ctx.projectPoint(p.x, p.y, zBot));
      includePts(topFace);
      includePts(botFace);

      const cxW = worldCorners.reduce((acc, p) => acc + p.x, 0) / n;
      const cyW = worldCorners.reduce((acc, p) => acc + p.y, 0) / n;
      const centerDepth = ctx.depthScore(cxW, cyW);

      const candidateFaces: Array<{ points: Point[]; fill: string; depth: number }> = [];
      for (let i = 0; i < n; i += 1) {
        const j = (i + 1) % n;
        const a = worldCorners[i];
        const b = worldCorners[j];
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const faceDepth = ctx.depthScore(midX, midY);
        const isSunlit = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
        candidateFaces.push({
          points: [topFace[i], topFace[j], botFace[j], botFace[i]],
          fill: isSunlit ? colors.light : colors.dark,
          depth: faceDepth,
        });
      }

      // For quads keep the 2 camera-facing sides; for cylinders/polygons keep all outward faces facing the camera
      candidateFaces.sort((a, b) => a.depth - b.depth);
      const keepCount = n <= 4 ? 2 : Math.max(2, Math.ceil(n / 2));
      const visibleRaw =
        n <= 4
          ? candidateFaces.slice(n - keepCount)
          : candidateFaces.filter((f) => f.depth >= centerDepth - 0.15);
      const chosen = visibleRaw.length >= 2 ? visibleRaw : candidateFaces.slice(n - keepCount);

      const sideFaces = chosen.map(({ points, fill }) => ({
        points,
        fill,
        ...(colors.opacity != null ? { opacity: colors.opacity } : {}),
      }));

      const prism: IsoBuildingSymbolPrism = {
        topFace,
        sideFaces,
        topFill: colors.top,
        stroke: colors.stroke,
        ...(colors.opacity != null ? { opacity: colors.opacity } : {}),
      };
      // Painter's depth combines planar camera depth + vertical Z elevation so upper flights always sort cleanly above lower ones
      const painterDepth = centerDepth + zBot * 0.55 + zTop * 0.25 + depthBias;
      return { prism, depth: painterDepth, sideFaces };
    };

    const buildRectPrism = (
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      zBot: number,
      zTop: number,
      colors: PrismColors,
      depthBias = 0
    ) => {
      const minU = Math.min(u0, u1);
      const maxU = Math.max(u0, u1);
      const minV = Math.min(v0, v1);
      const maxV = Math.max(v0, v1);
      return buildPolygonPrism(
        [
          toWorld(minU, minV),
          toWorld(maxU, minV),
          toWorld(maxU, maxV),
          toWorld(minU, maxV),
        ],
        zBot,
        zTop,
        colors,
        depthBias
      );
    };

    const buildCylinder = (
      cu: number,
      cv: number,
      radius: number,
      segments: number,
      zBot: number,
      zTop: number,
      colors: PrismColors,
      depthBias = 0
    ) => {
      const pts: Point[] = [];
      for (let i = 0; i < segments; i += 1) {
        const ang = (i / segments) * Math.PI * 2;
        pts.push(toWorld(cu + Math.cos(ang) * radius, cv + Math.sin(ang) * radius));
      }
      return buildPolygonPrism(pts, zBot, zTop, colors, depthBias);
    };

    return { toWorld, proj, depthUV, buildPolygonPrism, buildRectPrism, buildCylinder };
  };

  let labelZ = symBaseZ + 16;

  switch (sym.symbolType) {
    // =========================================================================
    // 1. REALISTIC HOLLOW 3D DOORS (Single & Double) WITH SWUNG-OPEN LEAF(S)
    // =========================================================================
    case 'door_single':
    case 'door_double': {
      const isDouble = sym.symbolType === 'door_double';
      const doorH = Math.max(18, Math.round(effWallH * 0.8));
      const frameThick = 2.8;
      const halfThick = frameThick / 2;
      const majorSpan = Math.max(rawW, rawH);
      const halfOpen = Math.max(12, majorSpan / 2);
      const jambW = Math.max(2.2, Math.min(3.5, majorSpan * 0.08));
      const headerH = 2.6;

      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const doorParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addDoorPrism = (
        cornersUV: readonly [number, number][],
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const wPts = cornersUV.map(([u, v]) => frame.toWorld(u, v));
        const res = frame.buildPolygonPrism(wPts, zBot, zTop, colors, depthBias);
        doorParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };
      const rectUV = (u0: number, v0: number, u1: number, v1: number): [number, number][] => [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ];

      // Subtle architectural floor shadow beneath the swung doorway
      detailPolygons.push({
        points: [
          frame.proj(-halfOpen, -halfThick - 1, symBaseZ + 0.1),
          frame.proj(halfOpen, -halfThick - 1, symBaseZ + 0.1),
          frame.proj(halfOpen, -halfOpen * 0.45, symBaseZ + 0.1),
          frame.proj(-halfOpen, -halfOpen * 0.45, symBaseZ + 0.1),
        ],
        fill: 'rgba(15, 23, 42, 0.10)',
        layer: 'back',
      });

      // 1. Brushed granite / aluminum floor threshold sill plate
      addDoorPrism(
        rectUV(-halfOpen - 1, -halfThick - 1.2, halfOpen + 1, halfThick + 1.2),
        symBaseZ,
        symBaseZ + 1.3,
        {
          top: '#cbd5e1',
          light: '#94a3b8',
          dark: '#64748b',
          stroke: '#334155',
        },
        -100
      );

      // 2. Hollow 3D Architectural Timber Door Frame (left jamb + right jamb + top lintel header)
      const frameColors: PrismColors = {
        top: '#5c2d0c',
        light: '#78350f',
        dark: '#451a03',
        stroke: '#290f02',
      };
      addDoorPrism(
        rectUV(-halfOpen, -halfThick - 0.6, -halfOpen + jambW, halfThick + 0.6),
        symBaseZ + 1.3,
        symBaseZ + doorH,
        frameColors
      );
      addDoorPrism(
        rectUV(halfOpen - jambW, -halfThick - 0.6, halfOpen, halfThick + 0.6),
        symBaseZ + 1.3,
        symBaseZ + doorH,
        frameColors
      );
      addDoorPrism(
        rectUV(-halfOpen, -halfThick - 0.6, halfOpen, halfThick + 0.6),
        symBaseZ + doorH - headerH,
        symBaseZ + doorH,
        frameColors,
        25
      );

      // 3. Realistic Swung-Open 3D Wooden / Glazed Door Leaf (swung ~34° inward into room along -v)
      const leafTopZ = symBaseZ + doorH - headerH - 0.3;
      const leafBotZ = symBaseZ + 1.5;
      const leafThick = 2.0;
      const openAngleRad = (34 * Math.PI) / 180;
      const oCos = Math.cos(openAngleRad);
      const oSin = Math.sin(openAngleRad);

      const buildSwungLeaf = (hingeU: number, dirSign: 1 | -1, leafLen: number) => {
        const du = dirSign * leafLen * oCos;
        const dv = -leafLen * oSin;
        const nx = (leafThick / 2) * oSin;
        const ny = (leafThick / 2) * dirSign * oCos;
        const corners: [number, number][] = [
          [hingeU - nx, -ny],
          [hingeU + du - nx, dv - ny],
          [hingeU + du + nx, dv + ny],
          [hingeU + nx, ny],
        ];
        const leafBox = addDoorPrism(corners, leafBotZ, leafTopZ, {
          top: isDouble ? '#92400e' : '#b45309',
          light: isDouble ? '#b45309' : '#d97706',
          dark: isDouble ? '#78350f' : '#92400e',
          stroke: '#451a03',
        });

        const front = pickPrimarySideFace(leafBox.sideFaces);
        if (front) {
          if (isDouble) {
            const panelFrame = faceQuadLerp(front.points, 0.08, 0.07, 0.92, 0.94);
            const glassPane = faceQuadLerp(front.points, 0.16, 0.13, 0.84, 0.64);
            const glassSheen = faceQuadLerp(front.points, 0.2, 0.16, 0.42, 0.56);
            detailPolygons.push(
              { points: panelFrame, fill: '#92400e', stroke: '#451a03', strokeWidth: 0.65 },
              { points: glassPane, fill: '#bae6fd', stroke: '#0369a1', strokeWidth: 0.6, opacity: 0.88 },
              { points: glassSheen, fill: '#e0f2fe', opacity: 0.65 }
            );
          } else {
            const upperPanel = faceQuadLerp(front.points, 0.16, 0.12, 0.84, 0.46);
            const lowerPanel = faceQuadLerp(front.points, 0.16, 0.54, 0.84, 0.88);
            const kickPlate = faceQuadLerp(front.points, 0.05, 0.9, 0.95, 0.98);
            detailPolygons.push(
              { points: upperPanel, fill: '#b45309', stroke: '#78350f', strokeWidth: 0.6 },
              { points: lowerPanel, fill: '#b45309', stroke: '#78350f', strokeWidth: 0.6 },
              { points: kickPlate, fill: '#cbd5e1', stroke: '#64748b', strokeWidth: 0.45 }
            );
          }
          const handleU = dirSign === 1 ? 0.82 : 0.18;
          const handlePt = facePointLerp(front.points, handleU, 0.52);
          detailDots.push({
            x: handlePt.x,
            y: handlePt.y,
            r: 1.55,
            fill: '#fde047',
            stroke: '#78350f',
          });
        }
      };

      const clearSpan = Math.max(10, halfOpen * 2 - jambW * 2);
      if (isDouble) {
        const singleLeafLen = clearSpan * 0.49;
        buildSwungLeaf(-halfOpen + jambW, 1, singleLeafLen);
        buildSwungLeaf(halfOpen - jambW, -1, singleLeafLen);
      } else {
        buildSwungLeaf(-halfOpen + jambW, 1, clearSpan * 0.96);
      }

      // 4. Crisp architectural floor-level swing arc(s) matching the open door leaf
      const buildSwingArc = (hingeU: number, dirSign: 1 | -1, radius: number) => {
        const arcPts: Point[] = [];
        const steps = 8;
        for (let i = 0; i <= steps; i += 1) {
          const theta = (i / steps) * openAngleRad;
          const u = hingeU + dirSign * Math.cos(theta) * radius;
          const v = -Math.sin(theta) * radius;
          arcPts.push(frame.proj(u, v, symBaseZ + 0.4));
        }
        detailLines.push({
          points: arcPts,
          stroke: '#92400e',
          strokeWidth: 0.95,
          dash: [3, 2.5],
          opacity: 0.72,
          layer: 'back',
        });
      };

      if (isDouble) {
        const singleLeafLen = clearSpan * 0.49;
        buildSwingArc(-halfOpen + jambW, 1, singleLeafLen);
        buildSwingArc(halfOpen - jambW, -1, singleLeafLen);
      } else {
        buildSwingArc(-halfOpen + jambW, 1, clearSpan * 0.96);
      }

      doorParts.sort((a, b) => a.depth - b.depth);
      doorParts.forEach((dp) => prisms.push(dp.prism));
      labelZ = symBaseZ + doorH + 5;
      break;
    }

    // =========================================================================
    // 2. REALISTIC HOLLOW 3D DOUBLE-GLAZED ARCHITECTURAL WINDOW (360° ROTATED)
    // =========================================================================
    case 'window': {
      const sillZ = symBaseZ + Math.max(6, Math.round(effWallH * 0.28));
      const topZ = symBaseZ + Math.max(18, Math.round(effWallH * 0.86));
      const majorSpan = Math.max(rawW, rawH);
      const halfOpen = Math.max(12, majorSpan / 2);
      const frameDepth = 2.6;
      const halfD = frameDepth / 2;
      const jambT = Math.max(1.8, Math.min(2.6, majorSpan * 0.055));
      const headT = 2.0;

      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const winParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addWinBox = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        winParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      // 1. Protruding architectural granite/aluminum sill ledge with drip nose
      addWinBox(
        -halfOpen - 2.2,
        -halfD - 2.0,
        halfOpen + 2.2,
        halfD + 2.0,
        sillZ - 2.2,
        sillZ,
        {
          top: '#f1f5f9',
          light: '#cbd5e1',
          dark: '#94a3b8',
          stroke: '#475569',
        },
        -40
      );

      // 2. Hollow dark-anodized aluminum perimeter frame (left jamb, right jamb, center mullion, top lintel)
      const aluColors: PrismColors = {
        top: '#334155',
        light: '#1e293b',
        dark: '#0f172a',
        stroke: '#0f172a',
      };
      addWinBox(-halfOpen, -halfD, -halfOpen + jambT, halfD, sillZ, topZ, aluColors);
      addWinBox(halfOpen - jambT, -halfD, halfOpen, halfD, sillZ, topZ, aluColors);
      addWinBox(-jambT * 0.45, -halfD * 0.85, jambT * 0.45, halfD * 0.85, sillZ, topZ - headT, aluColors, 2);
      addWinBox(-halfOpen, -halfD, halfOpen, halfD, topZ - headT, topZ, aluColors, 18);

      // 3. Translucent double-glazed sky glass panes (left & right casements) with diagonal reflections
      const glassBotZ = sillZ + 0.8;
      const glassTopZ = topZ - headT - 0.3;
      const glassMidZ = glassBotZ + (glassTopZ - glassBotZ) * 0.56;
      const addGlassPane = (u0: number, u1: number) => {
        const pBL = frame.proj(u0, 0, glassBotZ);
        const pBR = frame.proj(u1, 0, glassBotZ);
        const pTR = frame.proj(u1, 0, glassTopZ);
        const pTL = frame.proj(u0, 0, glassTopZ);
        const quad = [pTL, pTR, pBR, pBL];
        detailPolygons.push(
          {
            points: quad,
            fill: '#7dd3fc',
            stroke: '#0284c7',
            strokeWidth: 0.7,
            opacity: 0.62,
          },
          // Specular diagonal glass glare stripe
          {
            points: [
              facePointLerp(quad, 0.14, 0.08),
              facePointLerp(quad, 0.42, 0.08),
              facePointLerp(quad, 0.24, 0.9),
              facePointLerp(quad, 0.06, 0.9),
            ],
            fill: '#ffffff',
            opacity: 0.45,
          },
          // Subtle interior roller-blind valance strip at top of glass
          {
            points: faceQuadLerp(quad, 0.03, 0.02, 0.97, 0.16),
            fill: '#e2e8f0',
            opacity: 0.48,
          }
        );
      };
      addGlassPane(-halfOpen + jambT, -jambT * 0.45);
      addGlassPane(jambT * 0.45, halfOpen - jambT);

      // Horizontal aluminum transom bar across both panes
      detailLines.push({
        points: [
          frame.proj(-halfOpen + jambT, 0, glassMidZ),
          frame.proj(halfOpen - jambT, 0, glassMidZ),
        ],
        stroke: '#1e293b',
        strokeWidth: 1.35,
      });

      // Tiny brushed-chrome casement handle on center mullion
      const latchPt = frame.proj(jambT * 0.6, 0, glassBotZ + (glassTopZ - glassBotZ) * 0.44);
      detailDots.push({
        x: latchPt.x,
        y: latchPt.y,
        r: 1.15,
        fill: '#e2e8f0',
        stroke: '#334155',
      });

      winParts.sort((a, b) => a.depth - b.depth);
      winParts.forEach((wp) => prisms.push(wp.prism));
      labelZ = topZ + 4;
      break;
    }

    // =========================================================================
    // 3. MONOLITHIC SCULPTED ARCHITECTURAL STAIRCASES (Straight, L, U, 3-Flight,
    //    Half-Turn 180° Winder, Free-Span Curved, & Multi-Story Fire Stairwell)
    //    - Sawtooth-top / razor-smooth diagonal underside monolithic concrete soffit
    //    - Selectable material finishes (white architectural concrete, marble, oak, steel)
    //    - Selectable railings (frameless glass, steel pickets, concrete parapet, exposed)
    //    - Optional hollow concrete structural/elevator central core shaft
    // =========================================================================
    case 'staircase':
    case 'staircase_l':
    case 'staircase_u':
    case 'staircase_three_flight':
    case 'staircase_winder_u':
    case 'stairwell': {
      const floorsSpan = hasUpperSyncedCore ? 1 : getStairFloorsSpan(sym);
      const turnDir = getStairTurnDirection(sym);
      const travelDir = getStairTravelDirection(sym);
      const enclosed = isStairEnclosed(sym);
      const isCw = turnDir === 'cw';
      const mat = getStairMaterialSpec(sym);
      const railStyle = getStairRailingStyle(sym);
      const totalCustomSteps = getStairStepCount(sym);
      const hasCore = Boolean(sym.stairHasCentralCore);

      // Top floor of a multi-story synced staircase: arrives from the floor directly below,
      // so render a clean architectural stair arrival well + descending top steps + safety balustrade
      // instead of extending another flight upward above the top roof!
      if (hasLowerSyncedCore && !hasUpperSyncedCore) {
        const hw = rawW / 2;
        const hd = rawH / 2;
        const frame = makeLocalFrame(sym.rotationDeg ?? 0);
        const arrivalParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
        const addArrBox = (
          u0: number,
          v0: number,
          u1: number,
          v1: number,
          zBot: number,
          zTop: number,
          colors: PrismColors,
          depthBias = 0
        ) => {
          const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
          arrivalParts.push({ depth: res.depth, prism: res.prism });
          return res;
        };

        // Top landing curb frame around stairwell opening
        addArrBox(-hw, -hd, hw, hd, symBaseZ, symBaseZ + 1.6, {
          top: mat.treadLight,
          light: mat.riserLight,
          dark: mat.riserDark,
          stroke: mat.stroke,
        }, -1000);

        // Recessed stairwell drop pit (dark depth opening showing arrival from floor below)
        const pitPad = Math.max(4, Math.min(8, Math.min(rawW, rawH) * 0.14));
        const pitQuad = [
          frame.proj(-hw + pitPad, -hd + pitPad, symBaseZ + 1.7),
          frame.proj(hw - pitPad, -hd + pitPad, symBaseZ + 1.7),
          frame.proj(hw - pitPad, hd - pitPad, symBaseZ + 1.7),
          frame.proj(-hw + pitPad, hd - pitPad, symBaseZ + 1.7),
        ];
        detailPolygons.push({
          points: pitQuad,
          fill: '#1e293b',
          stroke: '#0f172a',
          strokeWidth: 0.9,
          opacity: 0.85,
          layer: 'back',
        });

        // 3 descending entry tread stripes visible inside the stairwell opening
        const stepBands = 4;
        for (let si = 0; si < stepBands; si += 1) {
          const uA = -hw + pitPad + ((rawW - pitPad * 2) * si) / stepBands;
          const uB = -hw + pitPad + ((rawW - pitPad * 2) * (si + 1)) / stepBands;
          detailPolygons.push({
            points: [
              frame.proj(uA, -hd + pitPad + 1, symBaseZ + 1.75),
              frame.proj(uB, -hd + pitPad + 1, symBaseZ + 1.75),
              frame.proj(uB, hd - pitPad - 1, symBaseZ + 1.75),
              frame.proj(uA, hd - pitPad - 1, symBaseZ + 1.75),
            ],
            fill: si % 2 === 0 ? mat.treadLight : mat.treadAlt,
            stroke: mat.stroke,
            strokeWidth: 0.55,
            opacity: Math.max(0.28, 0.9 - si * 0.18),
            layer: 'back',
          });
        }

        // Safety perimeter balustrade around 3 sides (leaving entry side open)
        const guardH = 10.5;
        const railSegments: Array<[number, number, number, number]> = [
          [-hw + 1.5, -hd + 1.5, hw - 1.5, -hd + 1.5],
          [hw - 1.5, -hd + 1.5, hw - 1.5, hd - 1.5],
          [-hw + 1.5, hd - 1.5, hw - 1.5, hd - 1.5],
        ];
        for (const [u0, v0, u1, v1] of railSegments) {
          const b0 = frame.proj(u0, v0, symBaseZ + 1.6);
          const b1 = frame.proj(u1, v1, symBaseZ + 1.6);
          const t0 = frame.proj(u0, v0, symBaseZ + 1.6 + guardH);
          const t1 = frame.proj(u1, v1, symBaseZ + 1.6 + guardH);
          detailPolygons.push({
            points: [b0, b1, t1, t0],
            fill: railStyle === 'solid_wall' ? mat.treadAlt : '#e0f2fe',
            stroke: railStyle === 'solid_wall' ? mat.stroke : '#38bdf8',
            strokeWidth: 0.65,
            opacity: railStyle === 'solid_wall' ? 0.9 : 0.42,
          });
          detailLines.push(
            { points: [t0, t1], stroke: '#0f172a', strokeWidth: 1.9 },
            { points: [b0, t0], stroke: '#334155', strokeWidth: 1.2 },
            { points: [b1, t1], stroke: '#334155', strokeWidth: 1.2 }
          );
        }

        if (enclosed) {
          const wallT = 2.6;
          const headH = Math.max(20, Math.round(effWallH * 0.85));
          const concreteWallColors: PrismColors = {
            top: '#475569',
            light: '#e2e8f0',
            dark: '#cbd5e1',
            stroke: '#334155',
            opacity: 0.62,
          };
          addArrBox(hw - wallT, -hd, hw, hd, symBaseZ, symBaseZ + headH, concreteWallColors, -50);
          addArrBox(-hw, -hd, hw, -hd + wallT, symBaseZ, symBaseZ + headH, concreteWallColors, -20);
          addArrBox(-hw, hd - wallT, hw, hd, symBaseZ, symBaseZ + headH, concreteWallColors, 900);
          labelZ = symBaseZ + headH + 8;
        } else {
          labelZ = symBaseZ + guardH + 8;
        }

        arrivalParts.sort((a, b) => a.depth - b.depth);
        arrivalParts.forEach((ap) => prisms.push(ap.prism));
        break;
      }

      const singleStoryClimbH = hasUpperSyncedCore
        ? Math.max(18, Math.round(Math.min(effWallH * 1.06, (storySpacing ?? effWallH) - 1)))
        : Math.max(18, Math.round(effWallH * 0.9));
      const totalMultiClimbH = singleStoryClimbH * floorsSpan;

      const baseRot = sym.rotationDeg ?? 0;
      const effectiveRot =
        sym.symbolType === 'staircase' && travelDir === 'down' ? baseRot + 180 : baseRot;
      const frame = makeLocalFrame(effectiveRot);

      const stairParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addStairBox = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        stairParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      // True Monolithic Sawtooth-Top / Smooth-Diagonal-Underside Concrete Cheek Profile!
      // Matches real architectural concrete & modern marble stairs (smooth diagonal soffit, zero hanging block seams).
      const addMonolithicSideCheek = (cfg: {
        axis: 'u' | 'v';
        dir: 1 | -1;
        startCoord: number;
        length: number;
        edgeCross: number;
        zStart: number;
        zEnd: number;
        stepsCount: number;
        waistThick: number;
        flightCenterU: number;
        flightCenterV: number;
      }) => {
        const {
          axis,
          dir,
          startCoord,
          length,
          edgeCross,
          zStart,
          zEnd,
          stepsCount,
          waistThick,
          flightCenterU,
          flightCenterV,
        } = cfg;
        const midCoord = startCoord + (dir * length) / 2;
        const midU = axis === 'u' ? midCoord : edgeCross;
        const midV = axis === 'v' ? midCoord : edgeCross;
        const isBack = frame.depthUV(midU, midV) < frame.depthUV(flightCenterU, flightCenterV);
        const stepRise = (zEnd - zStart) / stepsCount;
        const ptAt = (coord: number, z: number): Point =>
          axis === 'u' ? frame.proj(coord, edgeCross, z) : frame.proj(edgeCross, coord, z);

        // Trace sawtooth upper step profile from step 0 -> step N, then return along smooth straight diagonal soffit!
        const cheekPts: Point[] = [ptAt(startCoord, zStart)];
        for (let st = 0; st < stepsCount; st += 1) {
          const c0 = startCoord + dir * ((length * st) / stepsCount);
          const c1 = startCoord + dir * ((length * (st + 1)) / stepsCount);
          const zTop = zStart + stepRise * (st + 1);
          cheekPts.push(ptAt(c0, zTop), ptAt(c1, zTop));
        }
        const endCoord = startCoord + dir * length;
        cheekPts.push(ptAt(endCoord, Math.max(zStart, zEnd - waistThick)));
        cheekPts.push(ptAt(startCoord + dir * (length / stepsCount) * 0.4, zStart));

        detailPolygons.push({
          points: cheekPts,
          fill: isBack ? mat.riserDark : mat.soffitFill,
          stroke: mat.stroke,
          strokeWidth: 0.7,
          opacity: 0.98,
          layer: isBack ? 'back' : 'front',
        });
      };

      // Architectural Multi-Style Balustrade Builder ('glass' | 'pickets' | 'solid_wall' | 'none')
      const addBalustradeRun = (
        u0: number,
        v0: number,
        z0: number,
        u1: number,
        v1: number,
        z1: number,
        refCenterU: number,
        refCenterV: number,
        opts?: { railH?: number; posts?: number; forceLayer?: 'back' | 'front' }
      ) => {
        if (railStyle === 'none') return;
        const railH = opts?.railH ?? 9.5;
        const basePosts = Math.max(2, opts?.posts ?? 4);
        const midU = (u0 + u1) / 2;
        const midV = (v0 + v1) / 2;
        const layer: 'back' | 'front' =
          opts?.forceLayer ??
          (frame.depthUV(midU, midV) < frame.depthUV(refCenterU, refCenterV) ? 'back' : 'front');

        if (railStyle === 'solid_wall') {
          // Solid sculpted concrete architectural parapet wall following stair slope
          const wallPts = [
            frame.proj(u0, v0, z0),
            frame.proj(u1, v1, z1),
            frame.proj(u1, v1, z1 + railH),
            frame.proj(u0, v0, z0 + railH),
          ];
          detailPolygons.push({
            points: wallPts,
            fill: layer === 'back' ? mat.riserDark : mat.treadAlt,
            stroke: mat.stroke,
            strokeWidth: 0.85,
            opacity: 0.94,
            layer,
          });
          detailLines.push({
            points: [frame.proj(u0, v0, z0 + railH), frame.proj(u1, v1, z1 + railH)],
            stroke: '#334155',
            strokeWidth: 1.6,
            layer,
          });
          return;
        }

        if (railStyle === 'glass') {
          // Modern frameless tempered architectural glass infill + stainless stanchions (Image 3 style)
          const glassPts = [
            frame.proj(u0, v0, z0 + 1.1),
            frame.proj(u1, v1, z1 + 1.1),
            frame.proj(u1, v1, z1 + railH - 1.1),
            frame.proj(u0, v0, z0 + railH - 1.1),
          ];
          detailPolygons.push({
            points: glassPts,
            fill: layer === 'back' ? '#bae6fd' : '#e0f2fe',
            stroke: '#38bdf8',
            strokeWidth: 0.45,
            opacity: layer === 'back' ? 0.28 : 0.44,
            layer,
          });
        }

        // Dense vertical tubular steel safety pickets for 'pickets' (Image 2 style), or architectural stanchions for 'glass'
        const picketCount = railStyle === 'pickets' ? Math.max(basePosts * 2, 7) : basePosts;
        for (let i = 0; i <= picketCount; i += 1) {
          const t = i / picketCount;
          const pu = u0 + (u1 - u0) * t;
          const pv = v0 + (v1 - v0) * t;
          const pz = z0 + (z1 - z0) * t;
          const isEndPost = i === 0 || i === picketCount;
          const pBot = frame.proj(pu, pv, pz);
          const pTop = frame.proj(pu, pv, pz + railH);
          detailLines.push({
            points: [pBot, pTop],
            stroke: isEndPost ? '#334155' : railStyle === 'pickets' ? '#475569' : '#64748b',
            strokeWidth: isEndPost ? 1.35 : railStyle === 'pickets' ? 0.85 : 0.8,
            opacity: layer === 'back' ? 0.72 : 0.95,
            layer,
          });
          if (isEndPost && layer === 'front') {
            detailDots.push({
              x: pTop.x,
              y: pTop.y,
              r: 1.1,
              fill: '#e2e8f0',
              stroke: '#1e293b',
            });
          }
        }

        if (railStyle === 'pickets') {
          // Lower horizontal safety bar for tubular steel picket railings
          detailLines.push({
            points: [
              frame.proj(u0, v0, z0 + 1.8),
              frame.proj(u1, v1, z1 + 1.8),
            ],
            stroke: '#475569',
            strokeWidth: 0.95,
            opacity: layer === 'back' ? 0.65 : 0.9,
            layer,
          });
        }

        // Continuous tubular brushed-steel top handrail + bright metallic top sheen
        detailLines.push(
          {
            points: [frame.proj(u0, v0, z0 + railH), frame.proj(u1, v1, z1 + railH)],
            stroke: '#1e293b',
            strokeWidth: 1.95,
            opacity: layer === 'back' ? 0.78 : 1,
            layer,
          },
          {
            points: [
              frame.proj(u0, v0, z0 + railH + 0.45),
              frame.proj(u1, v1, z1 + railH + 0.45),
            ],
            stroke: '#cbd5e1',
            strokeWidth: 0.7,
            opacity: layer === 'back' ? 0.5 : 0.85,
            layer,
          }
        );
      };

      // Monolithic sculpted flight builder (steps + smooth diagonal side cheeks + anti-slip nosing)
      const addFlightSteps = (cfg: {
        axis: 'u' | 'v';
        dir: 1 | -1;
        startCoord: number;
        length: number;
        crossMin: number;
        crossMax: number;
        zStart: number;
        zEnd: number;
        stepsCount: number;
        isTopExitFlight: boolean;
        storyIdx: number;
        baseBias: number;
      }) => {
        const {
          axis,
          dir,
          startCoord,
          length,
          crossMin,
          crossMax,
          zStart,
          zEnd,
          stepsCount,
          isTopExitFlight,
          storyIdx,
          baseBias,
        } = cfg;
        const stepRise = (zEnd - zStart) / stepsCount;
        const waistThick = Math.max(3.6, stepRise * 1.45);
        const flightCenterU =
          axis === 'u' ? startCoord + (dir * length) / 2 : (crossMin + crossMax) / 2;
        const flightCenterV =
          axis === 'v' ? startCoord + (dir * length) / 2 : (crossMin + crossMax) / 2;

        for (let st = 0; st < stepsCount; st += 1) {
          const c0 = startCoord + dir * ((length * st) / stepsCount);
          const c1 = startCoord + dir * ((length * (st + 1)) / stepsCount);
          const stepTopZ = zStart + stepRise * (st + 1);
          const stepBotZ =
            storyIdx === 0 && st === 0
              ? zStart
              : Math.max(zStart, stepTopZ - waistThick);

          const isFinalStep = isTopExitFlight && st === stepsCount - 1;
          const colors: PrismColors = {
            top: isFinalStep ? '#e0e7ff' : st % 2 === 0 ? mat.treadLight : mat.treadAlt,
            light: mat.riserLight,
            dark: mat.riserDark,
            stroke: mat.stroke,
          };

          const u0 = axis === 'u' ? c0 : crossMin;
          const u1 = axis === 'u' ? c1 : crossMax;
          const v0 = axis === 'v' ? c0 : crossMin;
          const v1 = axis === 'v' ? c1 : crossMax;

          addStairBox(u0, v0, u1, v1, stepBotZ, stepTopZ, colors, baseBias + st * 0.25);

          // Crisp architectural anti-slip tread nosing strip
          const noseCoord = c0 + dir * 0.4;
          const nA =
            axis === 'u'
              ? frame.proj(noseCoord, crossMin + 0.8, stepTopZ + 0.14)
              : frame.proj(crossMin + 0.8, noseCoord, stepTopZ + 0.14);
          const nB =
            axis === 'u'
              ? frame.proj(noseCoord, crossMax - 0.8, stepTopZ + 0.14)
              : frame.proj(crossMax - 0.8, noseCoord, stepTopZ + 0.14);
          detailLines.push({
            points: [nA, nB],
            stroke: mat.nosingColor,
            strokeWidth: 0.78,
            opacity: 0.82,
            layer: 'front',
          });
        }

        // Smooth monolithic concrete sawtooth-top / diagonal-bottom side cheeks on BOTH sides!
        addMonolithicSideCheek({
          axis,
          dir,
          startCoord,
          length,
          edgeCross: crossMin,
          zStart,
          zEnd,
          stepsCount,
          waistThick,
          flightCenterU,
          flightCenterV,
        });
        addMonolithicSideCheek({
          axis,
          dir,
          startCoord,
          length,
          edgeCross: crossMax,
          zStart,
          zEnd,
          stepsCount,
          waistThick,
          flightCenterU,
          flightCenterV,
        });
      };

      // Optional hollow concrete central core shaft (like Image 1 Row 2 #2 — L/U/Three-Flight wrapping elevator/structural core)
      const addHollowCentralCore = (u0: number, v0: number, u1: number, v1: number) => {
        const coreH = totalMultiClimbH + 4;
        const coreBox = addStairBox(
          u0,
          v0,
          u1,
          v1,
          symBaseZ,
          symBaseZ + coreH,
          { top: '#94a3b8', light: '#e2e8f0', dark: '#cbd5e1', stroke: '#334155' },
          -40
        );
        const hollowOpening = faceQuadLerp(coreBox.prism.topFace, 0.18, 0.18, 0.82, 0.82);
        detailPolygons.push({
          points: hollowOpening,
          fill: '#334155',
          stroke: '#0f172a',
          strokeWidth: 0.75,
        });
      };

      const pad = enclosed ? 5.5 : 0;
      const innerW = Math.max(24, rawW - pad * 2);
      const innerH = Math.max(22, rawH - pad * 2);
      const landingColors: PrismColors = {
        top: mat.treadLight,
        light: mat.riserLight,
        dark: mat.riserDark,
        stroke: mat.stroke,
      };
      const pierColors: PrismColors = {
        top: '#94a3b8',
        light: '#cbd5e1',
        dark: '#64748b',
        stroke: '#334155',
      };

      // Subtle architectural floor contact shadow
      detailPolygons.push({
        points: [
          frame.proj(-innerW / 2, -innerH / 2, symBaseZ + 0.1),
          frame.proj(innerW / 2, -innerH / 2, symBaseZ + 0.1),
          frame.proj(innerW / 2, innerH / 2, symBaseZ + 0.1),
          frame.proj(-innerW / 2, innerH / 2, symBaseZ + 0.1),
        ],
        fill: 'rgba(15, 23, 42, 0.12)',
        layer: 'back',
      });

      for (let story = 0; story < floorsSpan; story += 1) {
        const storyBaseZ = symBaseZ + story * singleStoryClimbH;
        const storyBias = story * 260;

        if (sym.symbolType === 'staircase') {
          const stepsCount = Math.max(8, Math.min(20, totalCustomSteps));
          addFlightSteps({
            axis: 'u',
            dir: 1,
            startCoord: -innerW / 2,
            length: innerW,
            crossMin: -innerH / 2,
            crossMax: innerH / 2,
            zStart: storyBaseZ,
            zEnd: storyBaseZ + singleStoryClimbH,
            stepsCount,
            isTopExitFlight: true,
            storyIdx: story,
            baseBias: storyBias,
          });
          const startZ = storyBaseZ + singleStoryClimbH / stepsCount;
          const endZ = storyBaseZ + singleStoryClimbH;
          addBalustradeRun(-innerW / 2 + 1.5, -innerH / 2 + 1, startZ, innerW / 2 - 1.5, -innerH / 2 + 1, endZ, 0, 0, {
            posts: 5,
          });
          addBalustradeRun(-innerW / 2 + 1.5, innerH / 2 - 1, startZ, innerW / 2 - 1.5, innerH / 2 - 1, endZ, 0, 0, {
            posts: 5,
          });
        } else if (sym.symbolType === 'staircase_l') {
          const bandU = Math.max(18, innerW * 0.42);
          const bandV = Math.max(18, innerH * 0.42);
          const landU0 = innerW / 2 - bandU;
          const landU1 = innerW / 2;
          const landV0 = isCw ? -innerH / 2 : innerH / 2 - bandV;
          const landV1 = landV0 + bandV;
          const midH = Math.round(singleStoryClimbH * 0.5);
          const landingThick = 3.8;
          const halfSteps = Math.max(4, Math.min(10, Math.round(totalCustomSteps / 2)));
          const f1Len = innerW - bandU;
          const f2Len = innerH - bandV;

          addFlightSteps({
            axis: 'u',
            dir: 1,
            startCoord: -innerW / 2,
            length: f1Len,
            crossMin: landV0,
            crossMax: landV1,
            zStart: storyBaseZ,
            zEnd: storyBaseZ + midH,
            stepsCount: halfSteps,
            isTopExitFlight: false,
            storyIdx: story,
            baseBias: storyBias,
          });

          if (story === 0 && !hasCore) {
            const pierS = 3.6;
            const pierU = landU1 - pierS;
            const pierV = isCw ? landV0 : landV1 - pierS;
            addStairBox(pierU, pierV, pierU + pierS, pierV + pierS, storyBaseZ, storyBaseZ + midH - landingThick, pierColors, storyBias - 12);
          }

          addStairBox(
            landU0,
            landV0,
            landU1,
            landV1,
            storyBaseZ + Math.max(0, midH - landingThick),
            storyBaseZ + midH,
            landingColors,
            storyBias + 22
          );

          const f2StartV = isCw ? landV1 : landV0;
          addFlightSteps({
            axis: 'v',
            dir: isCw ? 1 : -1,
            startCoord: f2StartV,
            length: f2Len,
            crossMin: landU0,
            crossMax: landU1,
            zStart: storyBaseZ + midH,
            zEnd: storyBaseZ + singleStoryClimbH,
            stepsCount: halfSteps,
            isTopExitFlight: true,
            storyIdx: story,
            baseBias: storyBias + 42,
          });

          const f1MidV = (landV0 + landV1) / 2;
          const f1StartZ = storyBaseZ + midH / halfSteps;
          addBalustradeRun(-innerW / 2 + 1, landV0 + 1, f1StartZ, landU0, landV0 + 1, storyBaseZ + midH, -innerW / 4, f1MidV, { posts: 3 });
          addBalustradeRun(-innerW / 2 + 1, landV1 - 1, f1StartZ, landU0, landV1 - 1, storyBaseZ + midH, -innerW / 4, f1MidV, { posts: 3 });

          const outerLandV = isCw ? landV0 + 1 : landV1 - 1;
          addBalustradeRun(landU0, outerLandV, storyBaseZ + midH, landU1 - 1, outerLandV, storyBaseZ + midH, (landU0 + landU1) / 2, f1MidV, { posts: 2 });
          addBalustradeRun(landU1 - 1, landV0 + 1, storyBaseZ + midH, landU1 - 1, landV1 - 1, storyBaseZ + midH, (landU0 + landU1) / 2, f1MidV, { posts: 2 });

          const f2EndV = isCw ? innerH / 2 - 1 : -innerH / 2 + 1;
          const f2MidU = (landU0 + landU1) / 2;
          const f2MidV = (f2StartV + f2EndV) / 2;
          addBalustradeRun(landU0 + 1, f2StartV, storyBaseZ + midH, landU0 + 1, f2EndV, storyBaseZ + singleStoryClimbH, f2MidU, f2MidV, { posts: 3 });
          addBalustradeRun(landU1 - 1, f2StartV, storyBaseZ + midH, landU1 - 1, f2EndV, storyBaseZ + singleStoryClimbH, f2MidU, f2MidV, { posts: 3 });

          // Optional hollow concrete structural/elevator core tucked cleanly into inner L corner (Image 1 Row 2 #2!)
          if (hasCore && story === 0) {
            const coreU0 = -innerW / 2 + 4;
            const coreU1 = landU0 - 2;
            const coreV0 = isCw ? landV1 + 2 : -innerH / 2 + 4;
            const coreV1 = isCw ? innerH / 2 - 4 : landV0 - 2;
            if (coreU1 - coreU0 >= 12 && coreV1 - coreV0 >= 12) {
              addHollowCentralCore(coreU0, coreV0, coreU1, coreV1);
            }
          }
        } else if (sym.symbolType === 'staircase_three_flight') {
          // Three-Flight Open-Well Staircase (Image 1 Row 1 #1): Flight 1 (+U) -> Landing 1 -> Flight 2 (+V/-V) -> Landing 2 -> Flight 3 (-U)
          const bandU = Math.max(16, innerW * 0.28);
          const bandV = Math.max(16, innerH * 0.3);
          const f1Len = innerW - bandU;
          const f2Len = Math.max(14, innerH - bandV * 2);
          const f3Len = f1Len;
          const z1 = storyBaseZ + Math.round(singleStoryClimbH * 0.34);
          const z2 = storyBaseZ + Math.round(singleStoryClimbH * 0.67);
          const landingThick = 3.6;

          const topV0 = -innerH / 2;
          const topV1 = topV0 + bandV;
          const botV0 = innerH / 2 - bandV;
          const botV1 = innerH / 2;
          const f1V0 = isCw ? topV0 : botV0;
          const f1V1 = isCw ? topV1 : botV1;
          const f3V0 = isCw ? botV0 : topV0;
          const f3V1 = isCw ? botV1 : topV1;
          const landU0 = innerW / 2 - bandU;
          const landU1 = innerW / 2;

          const f1Steps = Math.max(4, Math.round(totalCustomSteps * 0.35));
          const f2Steps = Math.max(3, Math.round(totalCustomSteps * 0.3));
          const f3Steps = Math.max(4, totalCustomSteps - f1Steps - f2Steps);

          // Flight 1 (Entry -> Corner Landing 1)
          addFlightSteps({
            axis: 'u',
            dir: 1,
            startCoord: -innerW / 2,
            length: f1Len,
            crossMin: f1V0,
            crossMax: f1V1,
            zStart: storyBaseZ,
            zEnd: z1,
            stepsCount: f1Steps,
            isTopExitFlight: false,
            storyIdx: story,
            baseBias: storyBias,
          });
          // Corner Landing 1
          addStairBox(landU0, f1V0, landU1, f1V1, Math.max(storyBaseZ, z1 - landingThick), z1, landingColors, storyBias + 18);

          // Flight 2 (Back transverse flight between Corner Landing 1 & Corner Landing 2)
          const f2StartV = isCw ? topV1 : botV0;
          addFlightSteps({
            axis: 'v',
            dir: isCw ? 1 : -1,
            startCoord: f2StartV,
            length: f2Len,
            crossMin: landU0,
            crossMax: landU1,
            zStart: z1,
            zEnd: z2,
            stepsCount: f2Steps,
            isTopExitFlight: false,
            storyIdx: story,
            baseBias: storyBias + 34,
          });
          // Corner Landing 2
          addStairBox(landU0, f3V0, landU1, f3V1, Math.max(storyBaseZ, z2 - landingThick), z2, landingColors, storyBias + 52);

          // Flight 3 (Return flight -> Upper Floor Exit)
          addFlightSteps({
            axis: 'u',
            dir: -1,
            startCoord: landU0,
            length: f3Len,
            crossMin: f3V0,
            crossMax: f3V1,
            zStart: z2,
            zEnd: storyBaseZ + singleStoryClimbH,
            stepsCount: f3Steps,
            isTopExitFlight: true,
            storyIdx: story,
            baseBias: storyBias + 68,
          });

          // Wrap-around inner-well & outer balustrades for all 3 flights
          const f1MidV = (f1V0 + f1V1) / 2;
          const f3MidV = (f3V0 + f3V1) / 2;
          const f1InnerV = isCw ? f1V1 - 0.8 : f1V0 + 0.8;
          const f3InnerV = isCw ? f3V0 + 0.8 : f3V1 - 0.8;
          const f1StartZ = storyBaseZ + (z1 - storyBaseZ) / f1Steps;
          addBalustradeRun(-innerW / 2 + 1, f1InnerV, f1StartZ, landU0, f1InnerV, z1, 0, f1MidV, { posts: 3 });
          addBalustradeRun(landU0 + 0.8, f2StartV, z1, landU0 + 0.8, isCw ? botV0 : topV1, z2, (landU0 + landU1) / 2, 0, { posts: 3 });
          addBalustradeRun(landU0, f3InnerV, z2, -innerW / 2 + 1, f3InnerV, storyBaseZ + singleStoryClimbH, 0, f3MidV, { posts: 3 });
          if (!enclosed) {
            const f1OuterV = isCw ? f1V0 + 1 : f1V1 - 1;
            const f3OuterV = isCw ? f3V1 - 1 : f3V0 + 1;
            addBalustradeRun(-innerW / 2 + 1, f1OuterV, f1StartZ, landU1 - 1, f1OuterV, z1, 0, f1MidV, { posts: 3 });
            addBalustradeRun(landU1 - 1, f2StartV, z1, landU1 - 1, isCw ? botV0 : topV1, z2, (landU0 + landU1) / 2, 0, { posts: 3 });
            addBalustradeRun(landU1 - 1, f3OuterV, z2, -innerW / 2 + 1, f3OuterV, storyBaseZ + singleStoryClimbH, 0, f3MidV, { posts: 3 });
          }

          // Optional hollow elevator/structural central core right inside the 3-flight open atrium well!
          if (hasCore && story === 0 && f1Len >= 18 && f2Len >= 14) {
            addHollowCentralCore(-innerW / 2 + 4, topV1 + 2, landU0 - 2.5, botV0 - 2);
          }
        } else if (sym.symbolType === 'staircase_winder_u') {
          // Half-Turn 180° Radial Winder Staircase (Image 1 Row 1 #2):
          // Straight lower flight -> seamless 180° sculpted radial fan of 7 winder treads -> straight upper return flight!
          const turnR = Math.min(innerH / 2, innerW * 0.44);
          const pivotU = innerW / 2 - turnR;
          const straightLen = Math.max(16, pivotU - -innerW / 2);
          const gap = Math.max(3, innerH * 0.06);
          const runH = (innerH - gap) / 2;
          const topRunV0 = -innerH / 2;
          const botRunV0 = -innerH / 2 + runH + gap;
          const firstV0 = isCw ? topRunV0 : botRunV0;
          const secondV0 = isCw ? botRunV0 : topRunV0;

          const f1Steps = Math.max(4, Math.round(totalCustomSteps * 0.28));
          const winderSteps = Math.max(6, Math.round(totalCustomSteps * 0.44));
          const f2Steps = Math.max(4, totalCustomSteps - f1Steps - winderSteps);
          const zWinderStart = storyBaseZ + (singleStoryClimbH * f1Steps) / totalCustomSteps;
          const zWinderEnd = storyBaseZ + (singleStoryClimbH * (f1Steps + winderSteps)) / totalCustomSteps;

          // Lower straight monolithic flight
          addFlightSteps({
            axis: 'u',
            dir: 1,
            startCoord: -innerW / 2,
            length: straightLen,
            crossMin: firstV0,
            crossMax: firstV0 + runH,
            zStart: storyBaseZ,
            zEnd: zWinderStart,
            stepsCount: f1Steps,
            isTopExitFlight: false,
            storyIdx: story,
            baseBias: storyBias,
          });

          // Slim central vertical spine pivot pillar at the center of the 180° winder curve
          if (story === 0) {
            addStairBox(pivotU - 2.2, -gap / 2, pivotU + 2.2, gap / 2, storyBaseZ, storyBaseZ + totalMultiClimbH, pierColors, storyBias + 14);
          }

          // 180° Radial Winder Fan Steps (wrapping cleanly from -90° -> +90° for cw, or +90° -> -90° for ccw)
          const innerPivotR = Math.max(2.2, gap / 2);
          const outerCurveR = innerH / 2;
          const winderRise = (zWinderEnd - zWinderStart) / winderSteps;
          const winderWaist = Math.max(3.4, winderRise * 1.45);
          const winderOuterRailPts: Point[] = [];
          const winderOuterBotPts: Point[] = [];

          for (let ws = 0; ws < winderSteps; ws += 1) {
            const a0 = isCw
              ? -Math.PI / 2 + (Math.PI * ws) / winderSteps
              : Math.PI / 2 - (Math.PI * ws) / winderSteps;
            const a1 = isCw
              ? -Math.PI / 2 + (Math.PI * (ws + 1)) / winderSteps
              : Math.PI / 2 - (Math.PI * (ws + 1)) / winderSteps;
            const zTop = zWinderStart + winderRise * (ws + 1);
            const zBot = Math.max(storyBaseZ, zTop - winderWaist);

            const cornersW = [
              frame.toWorld(pivotU + Math.cos(a0) * innerPivotR, Math.sin(a0) * innerPivotR),
              frame.toWorld(pivotU + Math.cos(a0) * outerCurveR, Math.sin(a0) * outerCurveR),
              frame.toWorld(pivotU + Math.cos(a1) * outerCurveR, Math.sin(a1) * outerCurveR),
              frame.toWorld(pivotU + Math.cos(a1) * innerPivotR, Math.sin(a1) * innerPivotR),
            ];
            const wPrism = frame.buildPolygonPrism(
              cornersW,
              zBot,
              zTop,
              {
                top: ws % 2 === 0 ? mat.treadLight : mat.treadAlt,
                light: mat.riserLight,
                dark: mat.riserDark,
                stroke: mat.stroke,
              },
              storyBias + 20 + ws * 2.4
            );
            stairParts.push({ depth: wPrism.depth, prism: wPrism.prism });

            // Radial nosing strip
            detailLines.push({
              points: [
                frame.proj(pivotU + Math.cos(a0) * (innerPivotR + 0.8), Math.sin(a0) * (innerPivotR + 0.8), zTop + 0.14),
                frame.proj(pivotU + Math.cos(a0) * (outerCurveR - 0.6), Math.sin(a0) * (outerCurveR - 0.6), zTop + 0.14),
              ],
              stroke: mat.nosingColor,
              strokeWidth: 0.78,
              opacity: 0.82,
            });

            const aMid = (a0 + a1) / 2;
            const railU = pivotU + Math.cos(aMid) * (outerCurveR - 0.9);
            const railV = Math.sin(aMid) * (outerCurveR - 0.9);
            winderOuterBotPts.push(frame.proj(railU, railV, zTop));
            winderOuterRailPts.push(frame.proj(railU, railV, zTop + 9.5));
          }

          // Curved outer railing along the 180° winder fan
          if (railStyle !== 'none' && winderOuterRailPts.length >= 2) {
            const wLayer: 'back' | 'front' =
              frame.depthUV(pivotU + outerCurveR, 0) < frame.depthUV(0, 0) ? 'back' : 'front';
            for (let i = 0; i < winderOuterRailPts.length; i += 1) {
              detailLines.push({
                points: [winderOuterBotPts[i], winderOuterRailPts[i]],
                stroke: '#475569',
                strokeWidth: 0.85,
                layer: wLayer,
              });
            }
            detailLines.push({
              points: winderOuterRailPts,
              stroke: '#1e293b',
              strokeWidth: 1.9,
              layer: wLayer,
            });
          }

          // Upper straight monolithic return flight
          addFlightSteps({
            axis: 'u',
            dir: -1,
            startCoord: pivotU,
            length: straightLen,
            crossMin: secondV0,
            crossMax: secondV0 + runH,
            zStart: zWinderEnd,
            zEnd: storyBaseZ + singleStoryClimbH,
            stepsCount: f2Steps,
            isTopExitFlight: true,
            storyIdx: story,
            baseBias: storyBias + 56,
          });

          const f1MidV = firstV0 + runH / 2;
          const f2MidV = secondV0 + runH / 2;
          const f1StartZ = storyBaseZ + (zWinderStart - storyBaseZ) / f1Steps;
          const f1InnerV = isCw ? firstV0 + runH - 0.8 : firstV0 + 0.8;
          const f1OuterV = isCw ? firstV0 + 1 : firstV0 + runH - 1;
          const f2InnerV = isCw ? secondV0 + 0.8 : secondV0 + runH - 0.8;
          const f2OuterV = isCw ? secondV0 + runH - 1 : secondV0 + 1;
          addBalustradeRun(-innerW / 2 + 1, f1InnerV, f1StartZ, pivotU, f1InnerV, zWinderStart, 0, f1MidV, { posts: 3 });
          addBalustradeRun(pivotU, f2InnerV, zWinderEnd, -innerW / 2 + 1, f2InnerV, storyBaseZ + singleStoryClimbH, 0, f2MidV, { posts: 3 });
          if (!enclosed) {
            addBalustradeRun(-innerW / 2 + 1, f1OuterV, f1StartZ, pivotU, f1OuterV, zWinderStart, 0, f1MidV, { posts: 3 });
            addBalustradeRun(pivotU, f2OuterV, zWinderEnd, -innerW / 2 + 1, f2OuterV, storyBaseZ + singleStoryClimbH, 0, f2MidV, { posts: 3 });
          }
        } else {
          // 'staircase_u' or 'stairwell': Twin switchback monolithic flights + cantilevered half-landing
          const landingW = Math.max(16, innerW * 0.28);
          const flightW = innerW - landingW;
          const gap = Math.max(4, innerH * 0.1);
          const runH = (innerH - gap) / 2;
          const topRunV0 = -innerH / 2;
          const botRunV0 = -innerH / 2 + runH + gap;
          const firstV0 = isCw ? topRunV0 : botRunV0;
          const secondV0 = isCw ? botRunV0 : topRunV0;
          const midH = Math.round(singleStoryClimbH * 0.5);
          const landingThick = 3.8;
          const stepsPerFlight = Math.max(5, Math.min(10, Math.round(totalCustomSteps / 2)));
          const landU0 = -innerW / 2 + flightW;

          // Flight 1 (Floor -> Intermediate Landing)
          addFlightSteps({
            axis: 'u',
            dir: 1,
            startCoord: -innerW / 2,
            length: flightW,
            crossMin: firstV0,
            crossMax: firstV0 + runH,
            zStart: storyBaseZ,
            zEnd: storyBaseZ + midH,
            stepsCount: stepsPerFlight,
            isTopExitFlight: false,
            storyIdx: story,
            baseBias: storyBias,
          });

          if (story === 0) {
            const pierS = 3.4;
            addStairBox(innerW / 2 - pierS, -innerH / 2, innerW / 2, -innerH / 2 + pierS, storyBaseZ, storyBaseZ + midH - landingThick, pierColors, storyBias - 15);
            addStairBox(innerW / 2 - pierS, innerH / 2 - pierS, innerW / 2, innerH / 2, storyBaseZ, storyBaseZ + midH - landingThick, pierColors, storyBias - 15);
          }

          // Full-width cantilevered intermediate landing (بسطة استراحة)
          addStairBox(
            landU0,
            -innerH / 2,
            innerW / 2,
            innerH / 2,
            storyBaseZ + Math.max(0, midH - landingThick),
            storyBaseZ + midH,
            landingColors,
            storyBias + 22
          );
          detailLines.push({
            points: [
              frame.proj(landU0 + 1, 0, storyBaseZ + midH + 0.15),
              frame.proj(innerW / 2 - 1, 0, storyBaseZ + midH + 0.15),
            ],
            stroke: '#cbd5e1',
            strokeWidth: 0.75,
          });

          // Flight 2 (Intermediate Landing -> Upper Floor Exit)
          addFlightSteps({
            axis: 'u',
            dir: -1,
            startCoord: landU0,
            length: flightW,
            crossMin: secondV0,
            crossMax: secondV0 + runH,
            zStart: storyBaseZ + midH,
            zEnd: storyBaseZ + singleStoryClimbH,
            stepsCount: stepsPerFlight,
            isTopExitFlight: true,
            storyIdx: story,
            baseBias: storyBias + 48,
          });

          // Optional central structural divider wall inside U-stair well
          if (hasCore && story === 0 && gap >= 4) {
            addStairBox(-innerW / 2 + 2, -gap / 2 + 0.4, landU0 - 1, gap / 2 - 0.4, symBaseZ, symBaseZ + totalMultiClimbH, pierColors, storyBias + 26);
          }

          const f1MidV = firstV0 + runH / 2;
          const f2MidV = secondV0 + runH / 2;
          const f1StartZ = storyBaseZ + midH / stepsPerFlight;
          const innerWellV1 = isCw ? firstV0 + runH - 0.8 : firstV0 + 0.8;
          const outerEdgeV1 = isCw ? firstV0 + 1 : firstV0 + runH - 1;
          const innerWellV2 = isCw ? secondV0 + 0.8 : secondV0 + runH - 0.8;
          const outerEdgeV2 = isCw ? secondV0 + runH - 1 : secondV0 + 1;

          addBalustradeRun(-innerW / 2 + 1, innerWellV1, f1StartZ, landU0, innerWellV1, storyBaseZ + midH, 0, f1MidV, { posts: 3 });
          addBalustradeRun(landU0, innerWellV2, storyBaseZ + midH, -innerW / 2 + 1, innerWellV2, storyBaseZ + singleStoryClimbH, 0, f2MidV, { posts: 3 });
          if (!enclosed) {
            addBalustradeRun(-innerW / 2 + 1, outerEdgeV1, f1StartZ, landU0, outerEdgeV1, storyBaseZ + midH, 0, f1MidV, { posts: 3 });
            addBalustradeRun(innerW / 2 - 1, -innerH / 2 + 1, storyBaseZ + midH, innerW / 2 - 1, innerH / 2 - 1, storyBaseZ + midH, 0, 0, { posts: 3 });
            addBalustradeRun(landU0, outerEdgeV2, storyBaseZ + midH, -innerW / 2 + 1, outerEdgeV2, storyBaseZ + singleStoryClimbH, 0, f2MidV, { posts: 3 });
          }

          // Multi-Story Emergency Stairwell Details per Floor (Image 2 style: Fire Exit Door + Green EXIT Sign + Red Fire Cabinet!)
          if (enclosed) {
            const entryDoorH = Math.min(singleStoryClimbH * 0.78, 22);
            const doorSpan = Math.min(rawH * 0.36, 20);
            const doorCenterV = isCw ? -rawH * 0.22 : rawH * 0.22;
            const wallT = 3.6;
            const fireFrameColors: PrismColors = {
              top: '#334155',
              light: '#475569',
              dark: '#1e293b',
              stroke: '#0f172a',
            };
            addStairBox(-rawW / 2, doorCenterV - doorSpan / 2, -rawW / 2 + wallT, doorCenterV - doorSpan / 2 + 2.0, storyBaseZ, storyBaseZ + entryDoorH, fireFrameColors, storyBias + 170);
            addStairBox(-rawW / 2, doorCenterV + doorSpan / 2 - 2.0, -rawW / 2 + wallT, doorCenterV + doorSpan / 2, storyBaseZ, storyBaseZ + entryDoorH, fireFrameColors, storyBias + 170);
            addStairBox(-rawW / 2, doorCenterV - doorSpan / 2, -rawW / 2 + wallT, doorCenterV + doorSpan / 2, storyBaseZ + entryDoorH - 2.0, storyBaseZ + entryDoorH, fireFrameColors, storyBias + 175);

            // Glowing emerald EXIT emergency header sign on every floor!
            detailPolygons.push({
              points: [
                frame.proj(-rawW / 2 - 0.5, doorCenterV - 5.2, storyBaseZ + entryDoorH + 0.6),
                frame.proj(-rawW / 2 - 0.5, doorCenterV + 5.2, storyBaseZ + entryDoorH + 0.6),
                frame.proj(-rawW / 2 - 0.5, doorCenterV + 5.2, storyBaseZ + entryDoorH + 3.8),
                frame.proj(-rawW / 2 - 0.5, doorCenterV - 5.2, storyBaseZ + entryDoorH + 3.8),
              ],
              fill: '#10b981',
              stroke: '#065f46',
              strokeWidth: 0.75,
            });

            // Ground-floor red fire hose cabinet beside stairwell fire exit door (Image 2 signature detail!)
            if (story === 0) {
              const cabV = isCw ? doorCenterV - doorSpan / 2 - 4.5 : doorCenterV + doorSpan / 2 + 4.5;
              detailPolygons.push({
                points: [
                  frame.proj(-rawW / 2 - 0.6, cabV - 3.2, storyBaseZ + 4),
                  frame.proj(-rawW / 2 - 0.6, cabV + 3.2, storyBaseZ + 4),
                  frame.proj(-rawW / 2 - 0.6, cabV + 3.2, storyBaseZ + 14.5),
                  frame.proj(-rawW / 2 - 0.6, cabV - 3.2, storyBaseZ + 14.5),
                ],
                fill: '#dc2626',
                stroke: '#7f1d1d',
                strokeWidth: 0.7,
              });
            }
          }
        }
      }

      // Enclosed Concrete Stairwell Shaft Cutaway Core Walls (back + both sides; entry left open for interior visibility)
      if (enclosed) {
        const wallT = 3.6;
        const shaftTopZ = symBaseZ + totalMultiClimbH + 4;
        const concreteWallColors: PrismColors = {
          top: '#475569',
          light: '#e2e8f0',
          dark: '#cbd5e1',
          stroke: '#334155',
          opacity: 0.62,
        };
        addStairBox(rawW / 2 - wallT, -rawH / 2, rawW / 2, rawH / 2, symBaseZ, shaftTopZ, concreteWallColors, -50);
        addStairBox(-rawW / 2, -rawH / 2, rawW / 2, -rawH / 2 + wallT, symBaseZ, shaftTopZ, concreteWallColors, -20);
        addStairBox(-rawW / 2, rawH / 2 - wallT, rawW / 2, rawH / 2, symBaseZ, shaftTopZ, concreteWallColors, 900);
      }

      stairParts.sort((a, b) => a.depth - b.depth);
      stairParts.forEach((sp) => prisms.push(sp.prism));

      labelZ = symBaseZ + totalMultiClimbH + 10;
      break;
    }

    // =========================================================================
    // 4. FREE-SPAN SWEPT CURVED ARCHITECTURAL STAIRCASE (WITHOUT CENTRAL POLE!)
    //    Matches Image 1 Row 2 #4 — graceful floating curved concrete/marble arc
    //    with smooth curved inner & outer monolithic soffits + dual curved rails
    // =========================================================================
    case 'staircase_curved': {
      const floorsSpan = hasUpperSyncedCore ? 1 : getStairFloorsSpan(sym);
      const dirSign = getStairTurnDirection(sym) === 'ccw' ? -1 : 1;
      const mat = getStairMaterialSpec(sym);
      const railStyle = getStairRailingStyle(sym);
      const stepsPerFloor = Math.max(10, Math.min(20, getStairStepCount(sym)));
      const totalSteps = stepsPerFloor * floorsSpan;
      const singleStoryH = hasUpperSyncedCore
        ? Math.max(18, Math.round(Math.min(effWallH * 1.06, (storySpacing ?? effWallH) - 1)))
        : Math.max(18, Math.round(effWallH * 0.9));
      const totalClimbH = singleStoryH * floorsSpan;

      const outerR = Math.max(22, Math.min(rawW, rawH) / 2 - 1);
      const innerR = Math.max(10, outerR * 0.44); // Open sweeping floating center — NO pole!
      const frame = makeLocalFrame(0);

      // Top-floor arrival well for multi-story synced curved staircase (no extra flight poking above the roof!)
      if (hasLowerSyncedCore && !hasUpperSyncedCore) {
        const curbCyl = frame.buildCylinder(0, 0, outerR, 14, symBaseZ, symBaseZ + 1.5, {
          top: mat.treadLight,
          light: mat.riserLight,
          dark: mat.riserDark,
          stroke: mat.stroke,
        }, -1000);
        prisms.push(curbCyl.prism);
        const pitPts: Point[] = [];
        const railBot: Point[] = [];
        const railTop: Point[] = [];
        const guardH = 10.5;
        for (let i = 0; i <= 14; i += 1) {
          const a = (i / 14) * Math.PI * 2;
          pitPts.push(frame.proj(Math.cos(a) * (outerR * 0.78), Math.sin(a) * (outerR * 0.78), symBaseZ + 1.65));
          if (i <= 11) {
            const ra = ((sym.rotationDeg ?? 0) * Math.PI) / 180 + (i / 11) * Math.PI * 1.5;
            railBot.push(frame.proj(Math.cos(ra) * (outerR - 1), Math.sin(ra) * (outerR - 1), symBaseZ + 1.5));
            railTop.push(frame.proj(Math.cos(ra) * (outerR - 1), Math.sin(ra) * (outerR - 1), symBaseZ + 1.5 + guardH));
          }
        }
        detailPolygons.push(
          { points: pitPts, fill: '#1e293b', stroke: '#0f172a', strokeWidth: 0.85, opacity: 0.84, layer: 'back' },
          { points: [...railBot, ...railTop.slice().reverse()], fill: '#e0f2fe', stroke: '#38bdf8', strokeWidth: 0.55, opacity: 0.4 }
        );
        detailLines.push({ points: railTop, stroke: '#0f172a', strokeWidth: 1.9 });
        labelZ = symBaseZ + guardH + 8;
        break;
      }

      const startDeg = (sym.rotationDeg ?? 0) - 85 * dirSign;
      const sweepPerFloor = 175 * dirSign;
      const waistThick = Math.max(3.2, (singleStoryH / stepsPerFloor) * 1.45);
      const curvedParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];

      // Curved arc ground shadow underneath the floating concrete sweep
      const shadowOuter: Point[] = [];
      const shadowInner: Point[] = [];
      for (let i = 0; i <= 12; i += 1) {
        const a = ((startDeg + (sweepPerFloor * i) / 12) * Math.PI) / 180;
        shadowOuter.push(frame.proj(Math.cos(a) * outerR, Math.sin(a) * outerR, symBaseZ + 0.1));
        shadowInner.unshift(frame.proj(Math.cos(a) * innerR, Math.sin(a) * innerR, symBaseZ + 0.1));
      }
      detailPolygons.push({
        points: [...shadowOuter, ...shadowInner],
        fill: 'rgba(15, 23, 42, 0.11)',
        layer: 'back',
      });

      const outerRailTop: Point[] = [];
      const outerRailBot: Point[] = [];
      const innerRailTop: Point[] = [];
      const innerRailBot: Point[] = [];
      const railH = 9.5;

      for (let st = 0; st < totalSteps; st += 1) {
        const a0 = ((startDeg + (sweepPerFloor * st) / stepsPerFloor) * Math.PI) / 180;
        const a1 = ((startDeg + (sweepPerFloor * (st + 1)) / stepsPerFloor) * Math.PI) / 180;
        const aMid = (a0 + a1) / 2;
        const stepTopZ = symBaseZ + ((st + 1) / totalSteps) * totalClimbH;
        const stepBotZ = st === 0 ? symBaseZ : Math.max(symBaseZ, stepTopZ - waistThick);

        const wCorners: Point[] = [
          { x: sx + Math.cos(a0) * innerR, y: sy + Math.sin(a0) * innerR },
          { x: sx + Math.cos(a0) * outerR, y: sy + Math.sin(a0) * outerR },
          { x: sx + Math.cos(a1) * outerR, y: sy + Math.sin(a1) * outerR },
          { x: sx + Math.cos(a1) * innerR, y: sy + Math.sin(a1) * innerR },
        ];
        const isLast = st === totalSteps - 1;
        const stepRes = frame.buildPolygonPrism(
          wCorners,
          stepBotZ,
          stepTopZ,
          {
            top: isLast ? '#e0e7ff' : st % 2 === 0 ? mat.treadLight : mat.treadAlt,
            light: mat.riserLight,
            dark: mat.soffitFill,
            stroke: mat.stroke,
          },
          st * 3.5
        );
        curvedParts.push({ depth: stepRes.depth, prism: stepRes.prism });

        // Crisp anti-slip nosing along radial leading edge
        detailLines.push({
          points: [
            ctx.projectPoint(sx + Math.cos(a0) * (innerR + 0.8), sy + Math.sin(a0) * (innerR + 0.8), stepTopZ + 0.14),
            ctx.projectPoint(sx + Math.cos(a0) * (outerR - 0.8), sy + Math.sin(a0) * (outerR - 0.8), stepTopZ + 0.14),
          ],
          stroke: mat.nosingColor,
          strokeWidth: 0.78,
          opacity: 0.82,
        });

        const ox = sx + Math.cos(aMid) * (outerR - 0.9);
        const oy = sy + Math.sin(aMid) * (outerR - 0.9);
        const ix = sx + Math.cos(aMid) * (innerR + 0.9);
        const iy = sy + Math.sin(aMid) * (innerR + 0.9);
        outerRailBot.push(ctx.projectPoint(ox, oy, stepTopZ));
        outerRailTop.push(ctx.projectPoint(ox, oy, stepTopZ + railH));
        innerRailBot.push(ctx.projectPoint(ix, iy, stepTopZ));
        innerRailTop.push(ctx.projectPoint(ix, iy, stepTopZ + railH));
      }

      // Dual sweeping curved architectural balustrades (outer + inner curved glass/pickets/parapet)
      if (railStyle !== 'none' && outerRailTop.length >= 2) {
        const renderCurvedRail = (bots: Point[], tops: Point[]) => {
          includePts(tops);
          if (railStyle === 'glass' || railStyle === 'solid_wall') {
            detailPolygons.push({
              points: [...bots, ...tops.slice().reverse()],
              fill: railStyle === 'glass' ? '#e0f2fe' : mat.treadAlt,
              stroke: railStyle === 'glass' ? '#38bdf8' : mat.stroke,
              strokeWidth: 0.5,
              opacity: railStyle === 'glass' ? 0.36 : 0.92,
            });
          }
          if (railStyle !== 'solid_wall') {
            const stepStride = railStyle === 'pickets' ? 1 : 2;
            for (let i = 0; i < bots.length; i += stepStride) {
              detailLines.push({
                points: [bots[i], tops[i]],
                stroke: '#475569',
                strokeWidth: 0.9,
              });
            }
          }
          detailLines.push({
            points: tops,
            stroke: '#1e293b',
            strokeWidth: 1.95,
          });
        };
        renderCurvedRail(innerRailBot, innerRailTop);
        renderCurvedRail(outerRailBot, outerRailTop);
      }

      curvedParts.sort((a, b) => a.depth - b.depth);
      curvedParts.forEach((cp) => prisms.push(cp.prism));
      labelZ = symBaseZ + totalClimbH + 11;
      break;
    }

    // =========================================================================
    // 5. HYPER-REALISTIC 3D CYLINDRICAL SPIRAL STAIRCASE (Image 1 Row 1 #4)
    //    - 8-sided cylindrical concrete/steel central core + bolted base flange + finial
    //    - 14 TRUE 3D depth-sorted sculpted wedge tread prisms per floor
    //    - Selectable helical glass/pickets/parapet/exposed architectural finish
    // =========================================================================
    case 'spiral_staircase': {
      const floorsSpan = hasUpperSyncedCore ? 1 : getStairFloorsSpan(sym);
      const dirSign = getStairTurnDirection(sym) === 'ccw' ? -1 : 1;
      const mat = getStairMaterialSpec(sym);
      const railStyle = getStairRailingStyle(sym);
      const stepsPerFloor = Math.max(10, Math.min(20, getStairStepCount(sym)));
      const totalSteps = stepsPerFloor * floorsSpan;
      const singleStoryH = hasUpperSyncedCore
        ? Math.max(18, Math.round(Math.min(effWallH * 1.06, (storySpacing ?? effWallH) - 1)))
        : Math.max(18, Math.round(effWallH * 0.92));
      const totalClimbH = singleStoryH * floorsSpan;
      const outerR = Math.max(16, Math.min(rawW, rawH) / 2 - 1);
      const poleR = Math.max(3.2, Math.min(6.2, outerR * 0.19));
      const startDeg = 20 + (sym.rotationDeg ?? 0);
      const sweepPerFloor = 315 * dirSign;
      const treadThickness = Math.max(2.4, singleStoryH / (stepsPerFloor * 0.95));

      const frame = makeLocalFrame(0);

      // Top-floor arrival well for multi-story synced spiral staircase (central finial + circular safety railing)
      if (hasLowerSyncedCore && !hasUpperSyncedCore) {
        const guardH = 10.5;
        const curbCyl = frame.buildCylinder(0, 0, outerR, 14, symBaseZ, symBaseZ + 1.5, {
          top: mat.treadLight,
          light: mat.riserLight,
          dark: mat.riserDark,
          stroke: mat.stroke,
        }, -1000);
        const poleTop = frame.buildCylinder(0, 0, poleR, 8, symBaseZ, symBaseZ + guardH + 3, {
          top: mat.treadAlt,
          light: mat.riserLight,
          dark: mat.riserDark,
          stroke: mat.stroke,
        }, 50);
        prisms.push(curbCyl.prism, poleTop.prism);
        const pitPts: Point[] = [];
        const railBot: Point[] = [];
        const railTop: Point[] = [];
        for (let i = 0; i <= 14; i += 1) {
          const a = (i / 14) * Math.PI * 2;
          pitPts.push(frame.proj(Math.cos(a) * (outerR * 0.8), Math.sin(a) * (outerR * 0.8), symBaseZ + 1.65));
          if (i <= 11) {
            const ra = ((sym.rotationDeg ?? 0) * Math.PI) / 180 + (i / 11) * Math.PI * 1.5;
            railBot.push(frame.proj(Math.cos(ra) * (outerR - 1), Math.sin(ra) * (outerR - 1), symBaseZ + 1.5));
            railTop.push(frame.proj(Math.cos(ra) * (outerR - 1), Math.sin(ra) * (outerR - 1), symBaseZ + 1.5 + guardH));
          }
        }
        detailPolygons.push(
          { points: pitPts, fill: '#1e293b', stroke: '#0f172a', strokeWidth: 0.85, opacity: 0.84, layer: 'back' },
          { points: [...railBot, ...railTop.slice().reverse()], fill: '#e0f2fe', stroke: '#38bdf8', strokeWidth: 0.55, opacity: 0.4 }
        );
        detailLines.push({ points: railTop, stroke: '#0f172a', strokeWidth: 1.9 });
        labelZ = symBaseZ + guardH + 8;
        break;
      }

      const spiralParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];

      // Soft circular floor shadow under spiral stair
      const shadowPts: Point[] = [];
      for (let i = 0; i < 14; i += 1) {
        const a = (i / 14) * Math.PI * 2;
        shadowPts.push(frame.proj(Math.cos(a) * (outerR * 0.96), Math.sin(a) * (outerR * 0.96), symBaseZ + 0.1));
      }
      detailPolygons.push({
        points: shadowPts,
        fill: 'rgba(15, 23, 42, 0.12)',
        layer: 'back',
      });

      // Heavy circular bolted base flange plate on the floor
      const baseFlange = frame.buildCylinder(
        0,
        0,
        poleR * 1.75,
        10,
        symBaseZ,
        symBaseZ + 1.4,
        { top: '#64748b', light: '#94a3b8', dark: '#475569', stroke: '#1e293b' },
        -500
      );
      spiralParts.push({ depth: baseFlange.depth, prism: baseFlange.prism });

      // True 8-sided cylindrical concrete/steel central column segmented for clean 3D depth sorting
      const poleSegments = Math.max(2, floorsSpan * 2);
      for (let ps = 0; ps < poleSegments; ps += 1) {
        const zB = symBaseZ + 1.4 + ((totalClimbH + 6) * ps) / poleSegments;
        const zT = symBaseZ + 1.4 + ((totalClimbH + 6) * (ps + 1)) / poleSegments;
        const poleRes = frame.buildCylinder(
          0,
          0,
          poleR,
          8,
          zB,
          zT,
          { top: mat.riserLight, light: mat.treadAlt, dark: mat.riserDark, stroke: mat.stroke },
          ps * 12
        );
        spiralParts.push({ depth: poleRes.depth, prism: poleRes.prism });
      }

      const railTopPts: Point[] = [];
      const railBotPts: Point[] = [];
      const midCable1Pts: Point[] = [];
      const midCable2Pts: Point[] = [];
      const railH = 9.5;

      for (let st = 0; st < totalSteps; st += 1) {
        const a0 = ((startDeg + (sweepPerFloor * st) / stepsPerFloor) * Math.PI) / 180;
        const a1 = ((startDeg + (sweepPerFloor * (st + 1)) / stepsPerFloor) * Math.PI) / 180;
        const aMid = (a0 + a1) / 2;
        const stepTopZ = symBaseZ + ((st + 1) / totalSteps) * totalClimbH;
        const stepBotZ = Math.max(symBaseZ, stepTopZ - treadThickness);

        const wCorners: Point[] = [
          { x: sx + Math.cos(a0) * (poleR * 0.92), y: sy + Math.sin(a0) * (poleR * 0.92) },
          { x: sx + Math.cos(a0) * outerR, y: sy + Math.sin(a0) * outerR },
          { x: sx + Math.cos(a1) * outerR, y: sy + Math.sin(a1) * outerR },
          { x: sx + Math.cos(a1) * (poleR * 0.92), y: sy + Math.sin(a1) * (poleR * 0.92) },
        ];
        const isLastStep = st === totalSteps - 1;
        const treadPrism = frame.buildPolygonPrism(
          wCorners,
          stepBotZ,
          stepTopZ,
          {
            top: isLastStep ? '#e0e7ff' : st % 2 === 0 ? mat.treadLight : mat.treadAlt,
            light: mat.riserLight,
            dark: mat.soffitFill,
            stroke: mat.stroke,
          },
          st * 4.5
        );
        spiralParts.push({ depth: treadPrism.depth, prism: treadPrism.prism });

        // Crisp leading anti-slip nosing strip on each wedge step
        const pInNose = ctx.projectPoint(
          sx + Math.cos(a0) * (poleR + 0.8),
          sy + Math.sin(a0) * (poleR + 0.8),
          stepTopZ + 0.15
        );
        const pOutNose = ctx.projectPoint(
          sx + Math.cos(a0) * (outerR - 0.6),
          sy + Math.sin(a0) * (outerR - 0.6),
          stepTopZ + 0.15
        );
        detailLines.push({
          points: [pInNose, pOutNose],
          stroke: mat.nosingColor,
          strokeWidth: 0.8,
          opacity: 0.82,
        });

        const bx = sx + Math.cos(aMid) * (outerR - 0.9);
        const by = sy + Math.sin(aMid) * (outerR - 0.9);
        const postBot = ctx.projectPoint(bx, by, stepTopZ);
        const postMid1 = ctx.projectPoint(bx, by, stepTopZ + railH * 0.38);
        const postMid2 = ctx.projectPoint(bx, by, stepTopZ + railH * 0.68);
        const postTop = ctx.projectPoint(bx, by, stepTopZ + railH);
        includePts([postBot, postTop]);
        railBotPts.push(postBot);
        railTopPts.push(postTop);
        midCable1Pts.push(postMid1);
        midCable2Pts.push(postMid2);
        if (railStyle !== 'none' && railStyle !== 'solid_wall') {
          detailLines.push({
            points: [postBot, postTop],
            stroke: '#475569',
            strokeWidth: 0.95,
          });
        }
      }

      if (railStyle !== 'none' && railTopPts.length >= 2) {
        if (railStyle === 'solid_wall' || railStyle === 'glass') {
          detailPolygons.push({
            points: [...railBotPts, ...railTopPts.slice().reverse()],
            fill: railStyle === 'glass' ? '#e0f2fe' : mat.treadAlt,
            stroke: railStyle === 'glass' ? '#38bdf8' : mat.stroke,
            strokeWidth: 0.5,
            opacity: railStyle === 'glass' ? 0.34 : 0.9,
          });
        }
        detailLines.push(
          { points: midCable1Pts, stroke: '#94a3b8', strokeWidth: 0.7, opacity: 0.82 },
          { points: midCable2Pts, stroke: '#94a3b8', strokeWidth: 0.7, opacity: 0.82 },
          { points: railTopPts, stroke: '#0f172a', strokeWidth: 2.05 }
        );
      }

      const poleCap = ctx.projectPoint(sx, sy, symBaseZ + totalClimbH + 7.4);
      detailDots.push({
        x: poleCap.x,
        y: poleCap.y,
        r: 2.3,
        fill: '#e2e8f0',
        stroke: '#0f172a',
      });

      spiralParts.sort((a, b) => a.depth - b.depth);
      spiralParts.forEach((sp) => prisms.push(sp.prism));

      labelZ = symBaseZ + totalClimbH + 11;
      break;
    }

    // =========================================================================
    // 5. REALISTIC 3D ARCHITECTURAL ELEVATOR SHAFT & BRUSHED-STEEL DOORS
    // =========================================================================
    case 'elevator': {
      const shaftH = hasUpperSyncedCore
        ? Math.max(24, Math.round(Math.max(effWallH, (storySpacing ?? effWallH) - 1)))
        : Math.max(24, Math.round(effWallH * 0.98));
      const hw = rawW / 2;
      const hd = rawH / 2;
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const elevParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addElevBox = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        elevParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      // 1. Structural granite-cladded elevator hoistway shaft (connects flush to slab above on lower/middle stories)
      const shaftBox = addElevBox(-hw, -hd, hw, hd, symBaseZ, symBaseZ + shaftH, {
        top: '#cbd5e1',
        light: '#dce3ec',
        dark: '#94a3b8',
        stroke: '#334155',
      });

      // 2. Rooftop mechanical penthouse & vent cap ONLY on top floor (never blocking lower/middle story continuity!)
      if (!hasUpperSyncedCore) {
        const capBox = addElevBox(
          -hw + 3.5,
          -hd + 3.5,
          hw - 3.5,
          hd - 3.5,
          symBaseZ + shaftH,
          symBaseZ + shaftH + 4.2,
          {
            top: '#64748b',
            light: '#475569',
            dark: '#334155',
            stroke: '#1e293b',
          },
          30
        );
        // Rooftop ventilation grille inset on penthouse top
        const roofGrille = faceQuadLerp(capBox.prism.topFace, 0.2, 0.2, 0.8, 0.8);
        detailPolygons.push({
          points: roofGrille,
          fill: '#1e293b',
          stroke: '#94a3b8',
          strokeWidth: 0.65,
        });
      }

      // 3. Detailed brushed-steel elevator lobby facade on front face
      const front = pickPrimarySideFace(shaftBox.sideFaces);
      if (front) {
        // Horizontal architectural cladding joints on facade
        detailLines.push(
          {
            points: [facePointLerp(front.points, 0.02, 0.24), facePointLerp(front.points, 0.98, 0.24)],
            stroke: '#64748b',
            strokeWidth: 0.65,
            opacity: 0.6,
          },
          {
            points: [facePointLerp(front.points, 0.02, 0.58), facePointLerp(front.points, 0.14, 0.58)],
            stroke: '#64748b',
            strokeWidth: 0.6,
            opacity: 0.55,
          }
        );

        // Beveled granite/dark-steel portal architrave + grooved floor sill
        const portalArch = faceQuadLerp(front.points, 0.15, 0.22, 0.81, 0.99);
        const leftDoor = faceQuadLerp(front.points, 0.2, 0.27, 0.475, 0.98);
        const rightDoor = faceQuadLerp(front.points, 0.485, 0.27, 0.76, 0.98);
        const leftSheen = faceQuadLerp(front.points, 0.25, 0.29, 0.35, 0.96);
        const rightSheen = faceQuadLerp(front.points, 0.54, 0.29, 0.64, 0.96);
        const sillBar = faceQuadLerp(front.points, 0.16, 0.96, 0.8, 0.995);
        // Overhead black-glass digital floor display + side stainless hall-call button plate
        const indicatorBox = faceQuadLerp(front.points, 0.31, 0.08, 0.65, 0.18);
        const callPlate = faceQuadLerp(front.points, 0.84, 0.54, 0.93, 0.76);

        detailPolygons.push(
          { points: portalArch, fill: '#334155', stroke: '#0f172a', strokeWidth: 0.75 },
          { points: leftDoor, fill: '#e2e8f0', stroke: '#475569', strokeWidth: 0.65 },
          { points: rightDoor, fill: '#cbd5e1', stroke: '#475569', strokeWidth: 0.65 },
          { points: leftSheen, fill: '#ffffff', opacity: 0.42 },
          { points: rightSheen, fill: '#f8fafc', opacity: 0.32 },
          { points: sillBar, fill: '#64748b', stroke: '#1e293b', strokeWidth: 0.45 },
          { points: indicatorBox, fill: '#0f172a', stroke: '#475569', strokeWidth: 0.6 },
          { points: callPlate, fill: '#e2e8f0', stroke: '#475569', strokeWidth: 0.55 }
        );

        // Center rubber door astragal seam
        detailLines.push({
          points: [
            facePointLerp(front.points, 0.48, 0.27),
            facePointLerp(front.points, 0.48, 0.98),
          ],
          stroke: '#1e293b',
          strokeWidth: 1.0,
        });

        // Illuminated digital LEDs (overhead floor arrow + hall call buttons)
        const ledUp = facePointLerp(front.points, 0.42, 0.13);
        const ledDown = facePointLerp(front.points, 0.54, 0.13);
        const callBtnUp = facePointLerp(front.points, 0.885, 0.61);
        const callBtnDn = facePointLerp(front.points, 0.885, 0.69);
        detailDots.push(
          { x: ledUp.x, y: ledUp.y, r: 1.15, fill: '#22c55e' },
          { x: ledDown.x, y: ledDown.y, r: 1.15, fill: '#38bdf8' },
          { x: callBtnUp.x, y: callBtnUp.y, r: 0.85, fill: '#f59e0b', stroke: '#334155' },
          { x: callBtnDn.x, y: callBtnDn.y, r: 0.85, fill: '#38bdf8', stroke: '#334155' }
        );
      }

      elevParts.sort((a, b) => a.depth - b.depth);
      elevParts.forEach((ep) => prisms.push(ep.prism));
      labelZ = symBaseZ + shaftH + 7;
      break;
    }

    // =========================================================================
    // 6. REALISTIC 3D COMMERCIAL HVAC / CHILLER CONDENSER UNIT
    // =========================================================================
    case 'hvac_unit': {
      const hw = rawW / 2;
      const hd = rawH / 2;
      const padH = 1.8;
      const bodyBotZ = symBaseZ + padH + 1.0;
      const bodyTopZ = bodyBotZ + 14.5;
      const shroudTopZ = bodyTopZ + 2.6;
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const hvacParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addHvacBox = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        hvacParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      // 1. Concrete anti-vibration equipment pad + 4 dark rubber isolation feet
      addHvacBox(-hw - 2, -hd - 2, hw + 2, hd + 2, symBaseZ, symBaseZ + padH, {
        top: '#cbd5e1',
        light: '#94a3b8',
        dark: '#64748b',
        stroke: '#334155',
      }, -200);
      for (const fx of [-hw + 3, hw - 3]) {
        for (const fy of [-hd + 3, hd - 3]) {
          addHvacBox(fx - 2, fy - 1.8, fx + 2, fy + 1.8, symBaseZ + padH, bodyBotZ, {
            top: '#1e293b',
            light: '#334155',
            dark: '#0f172a',
            stroke: '#0f172a',
          }, -120);
        }
      }

      // 2. Heavy powder-coated galvanized steel condenser cabinet + top overhang lid
      const hvacBox = addHvacBox(-hw, -hd, hw, hd, bodyBotZ, bodyTopZ, {
        top: '#e2e8f0',
        light: '#f1f5f9',
        dark: '#cbd5e1',
        stroke: '#334155',
      });

      // 3. Raised cylindrical top exhaust fan shroud(s) (twin fans when wide!) + pitched blades + wire grille
      const fanCount = rawW >= 62 ? 2 : 1;
      const fanR = Math.max(5.5, Math.min(hd * 0.68, (rawW / fanCount) * 0.34));
      for (let f = 0; f < fanCount; f += 1) {
        const fu = fanCount === 2 ? (f === 0 ? -hw * 0.44 : hw * 0.44) : 0;
        const shroud = frame.buildCylinder(
          fu,
          0,
          fanR,
          10,
          bodyTopZ,
          shroudTopZ,
          { top: '#475569', light: '#64748b', dark: '#334155', stroke: '#0f172a' },
          40
        );
        hvacParts.push({ depth: shroud.depth, prism: shroud.prism });

        // Recessed dark circular fan plenum inside shroud
        const innerRing: Point[] = [];
        for (let i = 0; i < 10; i += 1) {
          const a = (i / 10) * Math.PI * 2;
          innerRing.push(frame.proj(fu + Math.cos(a) * (fanR * 0.82), Math.sin(a) * (fanR * 0.82), shroudTopZ + 0.1));
        }
        detailPolygons.push({
          points: innerRing,
          fill: '#0f172a',
          stroke: '#64748b',
          strokeWidth: 0.75,
        });

        // 4 pitched industrial fan blades + concentric protective safety grille ring
        for (let b = 0; b < 4; b += 1) {
          const ang = (b * Math.PI) / 2 + 0.38;
          const pA = frame.proj(fu + Math.cos(ang) * (fanR * 0.18), Math.sin(ang) * (fanR * 0.18), shroudTopZ + 0.2);
          const pB = frame.proj(fu + Math.cos(ang) * (fanR * 0.78), Math.sin(ang) * (fanR * 0.78), shroudTopZ + 0.2);
          detailLines.push({ points: [pA, pB], stroke: '#94a3b8', strokeWidth: 1.55 });
        }
        const grilleMid: Point[] = [];
        for (let i = 0; i <= 10; i += 1) {
          const a = (i / 10) * Math.PI * 2;
          grilleMid.push(frame.proj(fu + Math.cos(a) * (fanR * 0.48), Math.sin(a) * (fanR * 0.48), shroudTopZ + 0.25));
        }
        detailLines.push({ points: grilleMid, stroke: '#64748b', strokeWidth: 0.65, opacity: 0.8 });

        const hubPt = frame.proj(fu, 0, shroudTopZ + 0.3);
        detailDots.push({ x: hubPt.x, y: hubPt.y, r: 1.8, fill: '#38bdf8', stroke: '#0f172a' });
      }

      // 4. Deep recessed dark copper/aluminum condenser coil louver bank on primary side + electrical service box on secondary side
      const front = pickPrimarySideFace(hvacBox.sideFaces);
      if (front) {
        const coilBank = faceQuadLerp(front.points, 0.08, 0.16, 0.92, 0.86);
        detailPolygons.push({
          points: coilBank,
          fill: '#334155',
          stroke: '#1e293b',
          strokeWidth: 0.75,
        });
        for (const v of [0.28, 0.42, 0.56, 0.7, 0.8]) {
          detailLines.push({
            points: [facePointLerp(front.points, 0.1, v), facePointLerp(front.points, 0.9, v)],
            stroke: '#94a3b8',
            strokeWidth: 0.85,
          });
        }
      }
      const side = pickSecondarySideFace(hvacBox.sideFaces);
      if (side) {
        const ctrlBox = faceQuadLerp(side.points, 0.14, 0.2, 0.58, 0.78);
        detailPolygons.push({
          points: ctrlBox,
          fill: '#e2e8f0',
          stroke: '#475569',
          strokeWidth: 0.65,
        });
        // Red rotary electrical disconnect isolator knob
        const isoPt = facePointLerp(side.points, 0.36, 0.44);
        detailDots.push({ x: isoPt.x, y: isoPt.y, r: 1.35, fill: '#dc2626', stroke: '#ffffff' });
        // Twin insulated copper refrigerant pipes exiting side cabinet down to pad
        for (const uPipe of [0.72, 0.84]) {
          detailLines.push({
            points: [
              facePointLerp(side.points, uPipe, 0.66),
              facePointLerp(side.points, uPipe, 0.98),
            ],
            stroke: '#b45309',
            strokeWidth: 1.5,
          });
        }
      }

      hvacParts.sort((a, b) => a.depth - b.depth);
      hvacParts.forEach((hp) => prisms.push(hp.prism));
      labelZ = shroudTopZ + 5;
      break;
    }

    // =========================================================================
    // 7. REALISTIC 3D ELECTRICAL DISTRIBUTION BOARD (MDB / SMDB) WITH BREAKERS & CONDUITS
    // =========================================================================
    case 'electrical_panel': {
      const zBot = symBaseZ + 7;
      const zTop = symBaseZ + Math.min(effWallH - 3, 28);
      const halfSpan = Math.max(10, Math.min(22, Math.max(rawW, rawH) / 2));
      const halfThick = Math.min(4.8, Math.max(3.2, Math.min(rawW, rawH) / 2));
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const dbParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];

      // Top & bottom galvanized EMT steel vertical feeder conduits entering cabinet
      for (const cu of [-halfSpan * 0.48, 0, halfSpan * 0.48]) {
        detailLines.push(
          {
            points: [frame.proj(cu, 0, zTop), frame.proj(cu, 0, Math.min(effWallH + symBaseZ, zTop + 7))],
            stroke: '#64748b',
            strokeWidth: 1.9,
          },
          {
            points: [frame.proj(cu, 0, symBaseZ + 1), frame.proj(cu, 0, zBot)],
            stroke: '#64748b',
            strokeWidth: 1.6,
            layer: 'back',
          }
        );
      }

      // Main powder-coated steel enclosure + beveled outer door flange
      const panelBox = frame.buildRectPrism(-halfSpan, -halfThick, halfSpan, halfThick, zBot, zTop, {
        top: '#cbd5e1',
        light: '#e2e8f0',
        dark: '#94a3b8',
        stroke: '#334155',
      });
      dbParts.push({ depth: panelBox.depth, prism: panelBox.prism });

      const front = pickPrimarySideFace(panelBox.sideFaces);
      if (front) {
        // Beveled cabinet door + smoked acrylic breaker inspection window + digital 3-phase meter
        const doorRect = faceQuadLerp(front.points, 0.08, 0.07, 0.92, 0.93);
        const meterScreen = faceQuadLerp(front.points, 0.16, 0.14, 0.52, 0.27);
        const breakerWin = faceQuadLerp(front.points, 0.16, 0.34, 0.84, 0.66);
        const mainMccb = faceQuadLerp(front.points, 0.22, 0.4, 0.38, 0.58);
        const hazardBadge = faceQuadLerp(front.points, 0.35, 0.72, 0.65, 0.88);
        const lockBar = faceQuadLerp(front.points, 0.85, 0.42, 0.9, 0.58);

        detailPolygons.push(
          { points: doorRect, fill: '#f1f5f9', stroke: '#475569', strokeWidth: 0.75 },
          { points: meterScreen, fill: '#0f172a', stroke: '#334155', strokeWidth: 0.55 },
          { points: breakerWin, fill: '#1e293b', stroke: '#475569', strokeWidth: 0.65 },
          { points: mainMccb, fill: '#dc2626', stroke: '#7f1d1d', strokeWidth: 0.45 },
          { points: hazardBadge, fill: '#facc15', stroke: '#854d0e', strokeWidth: 0.7 },
          { points: lockBar, fill: '#475569', stroke: '#0f172a', strokeWidth: 0.45 }
        );

        // DIN-rail row of miniature circuit breakers (MCBs) inside inspection window
        for (let b = 0; b < 5; b += 1) {
          const uB = 0.45 + b * 0.075;
          detailLines.push({
            points: [
              facePointLerp(front.points, uB, 0.4),
              facePointLerp(front.points, uB, 0.6),
            ],
            stroke: '#e2e8f0',
            strokeWidth: 1.15,
          });
        }

        // 3-phase power indicator LEDs (R / Y / G)
        const ledColors = ['#ef4444', '#f59e0b', '#22c55e'];
        ledColors.forEach((clr, idx) => {
          const p = facePointLerp(front.points, 0.6 + idx * 0.11, 0.2);
          detailDots.push({ x: p.x, y: p.y, r: 1.2, fill: clr, stroke: '#1e293b' });
        });
      }

      dbParts.forEach((dp) => prisms.push(dp.prism));
      labelZ = zTop + 6;
      break;
    }

    // =========================================================================
    // 8. REALISTIC 3D ARCHITECTURAL STRUCTURAL CONCRETE COLUMN
    // =========================================================================
    case 'column': {
      const colH = Math.max(22, effWallH);
      const colHW = Math.min(13, rawW / 2);
      const colHD = Math.min(13, rawH / 2);
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const colParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addColBox = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        colParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      // Ground contact shadow
      detailPolygons.push({
        points: [
          frame.proj(-colHW - 3.5, -colHD - 3.5, symBaseZ + 0.1),
          frame.proj(colHW + 3.5, -colHD - 3.5, symBaseZ + 0.1),
          frame.proj(colHW + 3.5, colHD + 3.5, symBaseZ + 0.1),
          frame.proj(-colHW - 3.5, colHD + 3.5, symBaseZ + 0.1),
        ],
        fill: 'rgba(15, 23, 42, 0.14)',
        layer: 'back',
      });

      // 1. Stepped granite base plinth
      addColBox(-colHW - 2.4, -colHD - 2.4, colHW + 2.4, colHD + 2.4, symBaseZ, symBaseZ + 3.2, {
        top: '#94a3b8',
        light: '#cbd5e1',
        dark: '#64748b',
        stroke: '#334155',
      }, -50);

      // 2. Smooth architectural concrete shaft
      const shaft = addColBox(-colHW, -colHD, colHW, colHD, symBaseZ + 3.2, symBaseZ + colH - 4.2, {
        top: '#e2e8f0',
        light: '#ece8e1',
        dark: '#cbd5e1',
        stroke: '#475569',
      });

      // Vertical architectural reveal flutes & stainless protective lower corner kick-guards
      for (const sf of shaft.sideFaces) {
        const kickGuard = faceQuadLerp(sf.points, 0.02, 0.72, 0.98, 0.98);
        detailPolygons.push({
          points: kickGuard,
          fill: '#94a3b8',
          stroke: '#475569',
          strokeWidth: 0.55,
          opacity: 0.7,
        });
        for (const uFlute of [0.28, 0.72]) {
          detailLines.push({
            points: [facePointLerp(sf.points, uFlute, 0.06), facePointLerp(sf.points, uFlute, 0.7)],
            stroke: '#94a3b8',
            strokeWidth: 0.7,
            opacity: 0.65,
          });
        }
      }

      // 3. Molded capital collar + ceiling drop-panel slab head
      addColBox(-colHW - 1.4, -colHD - 1.4, colHW + 1.4, colHD + 1.4, symBaseZ + colH - 4.2, symBaseZ + colH - 2.0, {
        top: '#e2e8f0',
        light: '#cbd5e1',
        dark: '#94a3b8',
        stroke: '#334155',
      }, 30);
      addColBox(-colHW - 2.6, -colHD - 2.6, colHW + 2.6, colHD + 2.6, symBaseZ + colH - 2.0, symBaseZ + colH, {
        top: '#f8fafc',
        light: '#e2e8f0',
        dark: '#94a3b8',
        stroke: '#1e293b',
      }, 60);

      colParts.sort((a, b) => a.depth - b.depth);
      colParts.forEach((cp) => prisms.push(cp.prism));
      labelZ = symBaseZ + colH + 4;
      break;
    }

    // =========================================================================
    // 9. REALISTIC 3D TELECOM & MEP VERTICAL RISER SHAFT WITH CABLE LADDER & CONDUITS
    // =========================================================================
    case 'riser_shaft': {
      const riserH = Math.max(22, effWallH);
      const hw = rawW / 2;
      const hd = rawH / 2;
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);

      // Fire-rated concrete/gypsum vertical riser chase enclosure
      const shaftBox = frame.buildRectPrism(-hw, -hd, hw, hd, symBaseZ, symBaseZ + riserH, {
        top: '#475569',
        light: '#e2e8f0',
        dark: '#cbd5e1',
        stroke: '#334155',
        opacity: 0.88,
      });
      prisms.push(shaftBox.prism);

      // Front fire-rated steel maintenance access door with louvers & recessed latch
      const front = pickPrimarySideFace(shaftBox.sideFaces);
      if (front) {
        const accessDoor = faceQuadLerp(front.points, 0.18, 0.16, 0.82, 0.94);
        detailPolygons.push({
          points: accessDoor,
          fill: '#cbd5e1',
          stroke: '#475569',
          strokeWidth: 0.75,
        });
        // Door vent louvers
        for (const v of [0.26, 0.33, 0.4]) {
          detailLines.push({
            points: [facePointLerp(front.points, 0.28, v), facePointLerp(front.points, 0.72, v)],
            stroke: '#475569',
            strokeWidth: 0.7,
          });
        }
        const latchPt = facePointLerp(front.points, 0.74, 0.56);
        detailDots.push({ x: latchPt.x, y: latchPt.y, r: 1.15, fill: '#334155', stroke: '#f8fafc' });
      }

      // Open top inspection cutaway revealing dark shaft cavity + orange firestop collar + vertical cable ladder + 3 backbone conduits
      const innerOpening = faceQuadLerp(shaftBox.prism.topFace, 0.14, 0.14, 0.86, 0.86);
      const firestopCollar = faceQuadLerp(shaftBox.prism.topFace, 0.2, 0.2, 0.8, 0.8);
      detailPolygons.push(
        { points: innerOpening, fill: '#0f172a', stroke: '#64748b', strokeWidth: 0.8 },
        { points: firestopCollar, fill: '#ea580c', stroke: '#9a3412', strokeWidth: 0.65, opacity: 0.78 }
      );

      // Galvanized steel vertical cable ladder tray rails + rungs rising slightly above floor slab
      const ladderRailL0 = frame.proj(-hw * 0.5, -hd * 0.22, symBaseZ + 2);
      const ladderRailL1 = frame.proj(-hw * 0.5, -hd * 0.22, symBaseZ + riserH + 5);
      const ladderRailR0 = frame.proj(hw * 0.5, -hd * 0.22, symBaseZ + 2);
      const ladderRailR1 = frame.proj(hw * 0.5, -hd * 0.22, symBaseZ + riserH + 5);
      detailLines.push(
        { points: [ladderRailL0, ladderRailL1], stroke: '#94a3b8', strokeWidth: 1.2 },
        { points: [ladderRailR0, ladderRailR1], stroke: '#94a3b8', strokeWidth: 1.2 }
      );
      for (let r = 1; r <= 4; r += 1) {
        const rz = symBaseZ + (riserH * r) / 4.2;
        detailLines.push({
          points: [frame.proj(-hw * 0.5, -hd * 0.22, rz), frame.proj(hw * 0.5, -hd * 0.22, rz)],
          stroke: '#cbd5e1',
          strokeWidth: 0.8,
        });
      }

      // Three color-coded vertical fiber/Cat6A backbone conduits clamped to the riser ladder
      const conduitSpecs = [
        { u: -hw * 0.34, color: '#f59e0b' }, // SMF Yellow Fiber
        { u: 0, color: '#06b6d4' },          // MMF Aqua Fiber
        { u: hw * 0.34, color: '#3b82f6' },  // Cat6A Backbone Trunk
      ];
      conduitSpecs.forEach(({ u, color }) => {
        const pBot = frame.proj(u, 0, symBaseZ + 2);
        const pTop = frame.proj(u, 0, symBaseZ + riserH + 6);
        detailLines.push({ points: [pBot, pTop], stroke: color, strokeWidth: 2.15 });
        detailDots.push({ x: pTop.x, y: pTop.y, r: 1.2, fill: color, stroke: '#ffffff' });
      });

      labelZ = symBaseZ + riserH + 8;
      break;
    }

    // =========================================================================
    // 10. REALISTIC 3D FIRE HOSE REEL & EXTINGUISHER CABINET (FHC) + STROBE
    // =========================================================================
    case 'fire_safety': {
      const zBot = symBaseZ + 6;
      const zTop = symBaseZ + Math.min(effWallH - 4, 26);
      const halfSpan = Math.max(10, Math.min(19, Math.max(rawW, rawH) / 2));
      const halfThick = Math.min(4.6, Math.max(3.2, Math.min(rawW, rawH) / 2));
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const fireParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];

      // 1. Crimson enameled steel fire cabinet enclosure
      const fireBox = frame.buildRectPrism(-halfSpan, -halfThick, halfSpan, halfThick, zBot, zTop, {
        top: '#ef4444',
        light: '#dc2626',
        dark: '#991b1b',
        stroke: '#7f1d1d',
      });
      fireParts.push({ depth: fireBox.depth, prism: fireBox.prism });

      // 2. Top red fire-alarm strobe beacon
      const strobe = frame.buildCylinder(0, 0, 2.2, 8, zTop, zTop + 2.4, {
        top: '#fca5a5',
        light: '#ef4444',
        dark: '#b91c1c',
        stroke: '#7f1d1d',
      }, 20);
      fireParts.push({ depth: strobe.depth, prism: strobe.prism });

      const front = pickPrimarySideFace(fireBox.sideFaces);
      if (front) {
        // Upper glazed fire-hose reel compartment + lower extinguisher compartment
        const upperWin = faceQuadLerp(front.points, 0.14, 0.1, 0.86, 0.56);
        const lowerPanel = faceQuadLerp(front.points, 0.14, 0.62, 0.86, 0.92);
        const extBody = faceQuadLerp(front.points, 0.24, 0.67, 0.42, 0.89);
        const whiteBadge = faceQuadLerp(front.points, 0.52, 0.7, 0.8, 0.86);
        detailPolygons.push(
          { points: upperWin, fill: '#fef2f2', stroke: '#7f1d1d', strokeWidth: 0.75 },
          { points: lowerPanel, fill: '#b91c1c', stroke: '#7f1d1d', strokeWidth: 0.6 },
          { points: extBody, fill: '#ef4444', stroke: '#7f1d1d', strokeWidth: 0.55 },
          { points: whiteBadge, fill: '#ffffff', stroke: '#dc2626', strokeWidth: 0.5 }
        );
        // Brass hose nozzle line + extinguisher discharge hose
        detailLines.push(
          {
            points: [facePointLerp(front.points, 0.5, 0.34), facePointLerp(front.points, 0.76, 0.46)],
            stroke: '#d97706',
            strokeWidth: 1.35,
          },
          {
            points: [facePointLerp(front.points, 0.33, 0.67), facePointLerp(front.points, 0.46, 0.78)],
            stroke: '#0f172a',
            strokeWidth: 1.0,
          }
        );
        // Coiled red hose reel drum + chrome cabinet latch
        const reel = facePointLerp(front.points, 0.48, 0.33);
        const latch = facePointLerp(front.points, 0.89, 0.54);
        detailDots.push(
          { x: reel.x, y: reel.y, r: 2.5, fill: '#dc2626', stroke: '#ffffff' },
          { x: latch.x, y: latch.y, r: 1.0, fill: '#e2e8f0', stroke: '#334155' }
        );
      }

      fireParts.sort((a, b) => a.depth - b.depth);
      fireParts.forEach((fp) => prisms.push(fp.prism));
      labelZ = zTop + 6;
      break;
    }

    // =========================================================================
    // 11. REALISTIC 3D MAIN EARTHING COPPER BUSBAR & INSPECTION PIT
    // =========================================================================
    case 'grounding_point': {
      const gH = 6.5;
      const gHW = Math.min(14, rawW / 2);
      const gHD = Math.min(11, rawH / 2);
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const gParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];

      // Heavy cast-concrete / steel earthing inspection pit enclosure
      const pit = frame.buildRectPrism(-gHW, -gHD, gHW, gHD, symBaseZ, symBaseZ + gH, {
        top: '#e2e8f0',
        light: '#cbd5e1',
        dark: '#64748b',
        stroke: '#334155',
      }, -20);
      gParts.push({ depth: pit.depth, prism: pit.prism });

      // Twin red porcelain stand-off insulators
      for (const iu of [-gHW * 0.55, gHW * 0.55]) {
        const ins = frame.buildCylinder(iu, 0, 1.8, 6, symBaseZ + gH, symBaseZ + gH + 1.8, {
          top: '#dc2626',
          light: '#ef4444',
          dark: '#991b1b',
          stroke: '#7f1d1d',
        }, 10);
        gParts.push({ depth: ins.depth, prism: ins.prism });
      }

      // Solid gleaming electrolytic copper Main Earthing Bar (MEB) elevated on insulators
      const copperBar = frame.buildRectPrism(
        -gHW * 0.72,
        -2.2,
        gHW * 0.72,
        2.2,
        symBaseZ + gH + 1.8,
        symBaseZ + gH + 3.4,
        {
          top: '#f59e0b',
          light: '#d97706',
          dark: '#b45309',
          stroke: '#78350f',
        },
        25
      );
      gParts.push({ depth: copperBar.depth, prism: copperBar.prism });

      // Green-yellow PE earthing conductors descending from copper bar
      [-gHW * 0.45, 0, gHW * 0.45].forEach((uTerm, idx) => {
        const bolt = frame.proj(uTerm, 0, symBaseZ + gH + 3.5);
        detailDots.push({
          x: bolt.x,
          y: bolt.y,
          r: 1.25,
          fill: idx === 1 ? '#facc15' : '#16a34a',
          stroke: '#0f172a',
        });
        detailLines.push({
          points: [
            frame.proj(uTerm, 2.2, symBaseZ + gH + 2.6),
            frame.proj(uTerm, gHD + 1.5, symBaseZ + 1.5),
          ],
          stroke: '#16a34a',
          strokeWidth: 1.4,
          dash: [3, 2],
        });
      });

      gParts.sort((a, b) => a.depth - b.depth);
      gParts.forEach((gp) => prisms.push(gp.prism));
      labelZ = symBaseZ + gH + 7;
      break;
    }

    // =========================================================================
    // 12. REALISTIC 2.5D ARCHITECTURAL RESTROOM ROOM (FULL WALLS + DOORWAY + INTERIOR)
    // =========================================================================
    case 'restroom': {
      const halfW = rawW / 2;
      const halfH = rawH / 2;
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const wcParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addWcPrism = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        wcParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      const hasWalls = sym.hasRestroomWalls !== false;
      const doorSide = sym.restroomDoorSide ?? 'bottom';
      const doorSwing = sym.restroomDoorSwing ?? 'inward';
      const floorTopZ = symBaseZ + 1.6;
      const fullWallH = hasWalls ? Math.max(24, effWallH) : Math.max(18, Math.round(effWallH * 0.72));
      const wallTopZ = symBaseZ + fullWallH;
      const stallPartH = Math.max(13, Math.round(fullWallH * 0.52));
      const wallT = hasWalls ? 2.8 : 2.6;
      const innerL = -halfW + (hasWalls ? wallT : 0.8);
      const innerR = halfW - (hasWalls ? wallT : 0.8);
      const innerT = -halfH + wallT;
      const innerB = halfH - (hasWalls ? wallT : 0.8);
      const innerW = Math.max(12, innerR - innerL);
      const innerH = Math.max(10, innerB - innerT);

      const wallTheme = ctx.wallTheme;
      const roomWallOpacity = Math.min(0.88, Math.max(0.62, wallTheme?.defaultOpacity ?? 0.84));
      const perimeterWallColors: PrismColors = {
        top: wallTheme?.capFill ?? '#334155',
        light: wallTheme?.sunlitFill ?? '#f1f5f9',
        dark: wallTheme?.shadedFill ?? '#dbe3ee',
        stroke: wallTheme?.stroke ?? '#334155',
        opacity: roomWallOpacity,
      };
      const wetBackWallColors: PrismColors = hasWalls
        ? {
            top: wallTheme?.capFill ?? '#0284c7',
            light: '#e0f2fe',
            dark: '#bae6fd',
            stroke: wallTheme?.stroke ?? '#0369a1',
            opacity: Math.min(0.92, roomWallOpacity + 0.04),
          }
        : {
            top: '#cbd5e1',
            light: '#e0f2fe',
            dark: '#bae6fd',
            stroke: '#0369a1',
          };

      // 1. Ceramic Wet-Area Tile Floor Slab
      addWcPrism(
        -halfW,
        -halfH,
        halfW,
        halfH,
        symBaseZ,
        floorTopZ,
        {
          top: '#f0fdfa',
          light: '#ccfbf1',
          dark: '#99f6e4',
          stroke: '#0f766e',
        },
        -1000
      );

      // Ceramic tile grout grid across interior wet floor
      const tilePitch = Math.max(8, Math.min(14, Math.round(Math.min(innerW, innerH) / 4)));
      for (let u = innerL + tilePitch; u < innerR - 1; u += tilePitch) {
        detailLines.push({
          points: [
            frame.proj(u, innerT + 0.4, floorTopZ + 0.15),
            frame.proj(u, innerB - 0.4, floorTopZ + 0.15),
          ],
          stroke: '#99f6e4',
          strokeWidth: 0.65,
          opacity: 0.85,
          layer: 'back',
        });
      }
      for (let v = innerT + tilePitch; v < innerB - 1; v += tilePitch) {
        detailLines.push({
          points: [
            frame.proj(innerL + 0.4, v, floorTopZ + 0.15),
            frame.proj(innerR - 0.4, v, floorTopZ + 0.15),
          ],
          stroke: '#99f6e4',
          strokeWidth: 0.65,
          opacity: 0.85,
          layer: 'back',
        });
      }

      // Metallic stainless floor drain grate
      detailPolygons.push({
        points: [
          frame.proj(innerL + innerW * 0.56 - 2, innerT + innerH * 0.68 - 2, floorTopZ + 0.25),
          frame.proj(innerL + innerW * 0.56 + 2, innerT + innerH * 0.68 - 2, floorTopZ + 0.25),
          frame.proj(innerL + innerW * 0.56 + 2, innerT + innerH * 0.68 + 2, floorTopZ + 0.25),
          frame.proj(innerL + innerW * 0.56 - 2, innerT + innerH * 0.68 + 2, floorTopZ + 0.25),
        ],
        fill: '#94a3b8',
        stroke: '#475569',
        strokeWidth: 0.6,
        layer: 'back',
      });

      // 2. Full-Height Architectural Perimeter Room Walls (matching FloorRoom walls + real carved doorway cutout!)
      const doorHeadZ = floorTopZ + Math.max(15, Math.round((fullWallH - 1.6) * 0.78));
      const frameColor: PrismColors = {
        top: '#92400e',
        light: '#78350f',
        dark: '#451a03',
        stroke: '#451a03',
      };
      const leafColor: PrismColors = {
        top: '#f59e0b',
        light: '#d97706',
        dark: '#b45309',
        stroke: '#78350f',
      };

      const addWallWithDoorway = (
        side: 'top' | 'bottom' | 'left' | 'right',
        colors: PrismColors
      ) => {
        const isDoorWall = hasWalls && side === doorSide;
        const isHoriz = side === 'top' || side === 'bottom';

        if (!isDoorWall) {
          if (side === 'top') {
            return addWcPrism(-halfW, -halfH, halfW, -halfH + wallT, floorTopZ, wallTopZ, colors);
          }
          if (side === 'bottom') {
            return addWcPrism(-halfW, halfH - wallT, halfW, halfH, floorTopZ, wallTopZ, colors);
          }
          if (side === 'left') {
            return addWcPrism(
              -halfW,
              -halfH + wallT,
              -halfW + wallT,
              halfH - wallT,
              floorTopZ,
              wallTopZ,
              colors
            );
          }
          return addWcPrism(
            halfW - wallT,
            -halfH + wallT,
            halfW,
            halfH - wallT,
            floorTopZ,
            wallTopZ,
            colors
          );
        }

        // Wall with carved entry doorway + structural lintel + 3D frame + swung-open 3D door leaf
        const doorSpan = isHoriz
          ? Math.max(12, Math.min(24, innerW * 0.36))
          : Math.max(12, Math.min(22, innerH * 0.38));
        const jambT = 1.6;
        const leafT = 1.5;

        if (isHoriz) {
          const v0 = side === 'bottom' ? halfH - wallT : -halfH;
          const v1 = side === 'bottom' ? halfH : -halfH + wallT;
          const minCx = innerL + doorSpan / 2 + 2;
          const maxCx = innerR - doorSpan / 2 - 2;
          const ox = Math.max(minCx, Math.min(maxCx, innerL + innerW * 0.72));
          const du0 = ox - doorSpan / 2;
          const du1 = ox + doorSpan / 2;

          // Left & right full-height wall piers
          if (du0 - -halfW > 1.2) {
            addWcPrism(-halfW, v0, du0, v1, floorTopZ, wallTopZ, colors);
          }
          if (halfW - du1 > 1.2) {
            addWcPrism(du1, v0, halfW, v1, floorTopZ, wallTopZ, colors);
          }
          // Structural lintel header directly over doorway
          if (wallTopZ - doorHeadZ > 1.2) {
            addWcPrism(du0, v0, du1, v1, doorHeadZ, wallTopZ, colors);
          }
          // 3D Door Frame Jambs & Head Bar
          addWcPrism(du0, v0 - 0.2, du0 + jambT, v1 + 0.2, floorTopZ, doorHeadZ, frameColor);
          addWcPrism(du1 - jambT, v0 - 0.2, du1, v1 + 0.2, floorTopZ, doorHeadZ, frameColor);
          addWcPrism(du0, v0 - 0.2, du1, v1 + 0.2, doorHeadZ - 1.5, doorHeadZ, frameColor);

          // 3D Swung-Open Door Leaf (hinged at du1, swung open ~68° into circulation zone)
          const dirY =
            side === 'bottom'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          const hingeV = side === 'bottom' ? v0 + wallT / 2 : v1 - wallT / 2;
          const leafLen = Math.max(9, (doorSpan - jambT * 2) * 0.85);
          const leafU0 = du1 - jambT - leafT;
          const leafU1 = du1 - jambT;
          const leafV0 = dirY < 0 ? hingeV - leafLen : hingeV;
          const leafV1 = dirY < 0 ? hingeV : hingeV + leafLen;
          const leafRes = addWcPrism(
            leafU0,
            leafV0,
            leafU1,
            leafV1,
            floorTopZ + 0.3,
            doorHeadZ - 1.5,
            leafColor
          );
          const handlePt = frame.proj(
            (leafU0 + leafU1) / 2,
            dirY < 0 ? leafV0 + 2.4 : leafV1 - 2.4,
            floorTopZ + (doorHeadZ - floorTopZ) * 0.46
          );
          detailDots.push({ x: handlePt.x, y: handlePt.y, r: 1.2, fill: '#fde68a', stroke: '#78350f' });

          // Quarter-circle dashed floor swing arc
          const arcPts: Point[] = [];
          const arcSteps = 8;
          for (let ai = 0; ai <= arcSteps; ai += 1) {
            const ang = (Math.PI * 0.5 * ai) / arcSteps;
            const au = du1 - jambT - Math.cos(ang) * leafLen;
            const av = hingeV + dirY * Math.sin(ang) * leafLen;
            arcPts.push(frame.proj(au, av, floorTopZ + 0.22));
          }
          detailLines.push({
            points: arcPts,
            stroke: '#b45309',
            strokeWidth: 0.9,
            dash: [2.5, 2],
            opacity: 0.78,
            layer: 'back',
          });
          return leafRes;
        } else {
          const u0 = side === 'right' ? halfW - wallT : -halfW;
          const u1 = side === 'right' ? halfW : -halfW + wallT;
          const minCy = innerT + doorSpan / 2 + 2;
          const maxCy = innerB - doorSpan / 2 - 2;
          const oy = Math.max(minCy, Math.min(maxCy, innerT + innerH * 0.68));
          const dv0 = oy - doorSpan / 2;
          const dv1 = oy + doorSpan / 2;

          if (dv0 - (-halfH + wallT) > 1.2) {
            addWcPrism(u0, -halfH + wallT, u1, dv0, floorTopZ, wallTopZ, colors);
          }
          if (halfH - wallT - dv1 > 1.2) {
            addWcPrism(u0, dv1, u1, halfH - wallT, floorTopZ, wallTopZ, colors);
          }
          if (wallTopZ - doorHeadZ > 1.2) {
            addWcPrism(u0, dv0, u1, dv1, doorHeadZ, wallTopZ, colors);
          }
          addWcPrism(u0 - 0.2, dv0, u1 + 0.2, dv0 + jambT, floorTopZ, doorHeadZ, frameColor);
          addWcPrism(u0 - 0.2, dv1 - jambT, u1 + 0.2, dv1, floorTopZ, doorHeadZ, frameColor);
          addWcPrism(u0 - 0.2, dv0, u1 + 0.2, dv1, doorHeadZ - 1.5, doorHeadZ, frameColor);

          const dirX =
            side === 'right'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          const hingeU = side === 'right' ? u0 + wallT / 2 : u1 - wallT / 2;
          const leafLen = Math.max(9, (doorSpan - jambT * 2) * 0.85);
          const leafV0 = dv1 - jambT - leafT;
          const leafV1 = dv1 - jambT;
          const leafU0 = dirX < 0 ? hingeU - leafLen : hingeU;
          const leafU1 = dirX < 0 ? hingeU : hingeU + leafLen;
          const leafRes = addWcPrism(
            leafU0,
            leafV0,
            leafU1,
            leafV1,
            floorTopZ + 0.3,
            doorHeadZ - 1.5,
            leafColor
          );
          const handlePt = frame.proj(
            dirX < 0 ? leafU0 + 2.4 : leafU1 - 2.4,
            (leafV0 + leafV1) / 2,
            floorTopZ + (doorHeadZ - floorTopZ) * 0.46
          );
          detailDots.push({ x: handlePt.x, y: handlePt.y, r: 1.2, fill: '#fde68a', stroke: '#78350f' });

          const arcPts: Point[] = [];
          const arcSteps = 8;
          for (let ai = 0; ai <= arcSteps; ai += 1) {
            const ang = (Math.PI * 0.5 * ai) / arcSteps;
            const au = hingeU + dirX * Math.sin(ang) * leafLen;
            const av = dv1 - jambT - Math.cos(ang) * leafLen;
            arcPts.push(frame.proj(au, av, floorTopZ + 0.22));
          }
          detailLines.push({
            points: arcPts,
            stroke: '#b45309',
            strokeWidth: 0.9,
            dash: [2.5, 2],
            opacity: 0.78,
            layer: 'back',
          });
          return leafRes;
        }
      };

      // Build Back Sanitary Wet Wall (-v edge) + optional Left, Right & Front Full Room Walls
      const backWallBox = addWallWithDoorway('top', wetBackWallColors);
      if (hasWalls) {
        addWallWithDoorway('left', perimeterWallColors);
        addWallWithDoorway('right', perimeterWallColors);
        addWallWithDoorway('bottom', perimeterWallColors);
      }

      const backFront = backWallBox ? pickPrimarySideFace(backWallBox.sideFaces) : null;
      if (backFront) {
        const dadoBand = faceQuadLerp(backFront.points, 0.04, 0.54, 0.96, 0.62);
        const mirrorQuad = faceQuadLerp(backFront.points, 0.62, 0.16, 0.92, 0.52);
        const mirrorSheen = faceQuadLerp(backFront.points, 0.66, 0.2, 0.77, 0.46);
        detailPolygons.push(
          { points: dadoBand, fill: '#38bdf8', opacity: 0.4 },
          { points: mirrorQuad, fill: '#e0f2fe', stroke: '#475569', strokeWidth: 0.95 },
          { points: mirrorSheen, fill: '#ffffff', opacity: 0.78 }
        );
      }

      // 3. HPL Privacy Cubicle Partition(s) strictly inset inside the 4 room walls
      const splitU = innerL + innerW * 0.58;
      const stallCount = innerW >= 74 ? 2 : 1;
      const stallZoneW = Math.max(10, splitU - (innerL + 1.2));
      const stallDepth = Math.min(innerH * 0.58, Math.max(16, innerH - 10));

      addWcPrism(
        splitU - 1.0,
        innerT,
        splitU + 1.0,
        innerT + stallDepth,
        floorTopZ + 1.4,
        symBaseZ + stallPartH,
        {
          top: '#64748b',
          light: '#e2e8f0',
          dark: '#cbd5e1',
          stroke: '#475569',
          opacity: 0.92,
        }
      );

      if (stallCount === 2) {
        const midStallU = innerL + 1.2 + stallZoneW / 2;
        addWcPrism(
          midStallU - 0.85,
          innerT,
          midStallU + 0.85,
          innerT + stallDepth,
          floorTopZ + 1.4,
          symBaseZ + stallPartH,
          {
            top: '#64748b',
            light: '#e2e8f0',
            dark: '#cbd5e1',
            stroke: '#475569',
            opacity: 0.92,
          }
        );
      }

      // 4. Realistic 3D Porcelain WC Toilet(s) (Cistern + Dual-Flush Chrome Button + Pedestal Bowl + Basin)
      const singleStallW = stallZoneW / stallCount;
      for (let st = 0; st < stallCount; st += 1) {
        const wcCenterU = innerL + 1.2 + (st + 0.5) * singleStallW;
        const tankW = Math.min(10, singleStallW * 0.44);
        const tankD = Math.min(4.4, innerH * 0.14);
        const tankH = 10.5;
        const bowlW = Math.min(8.8, tankW * 0.9);
        const bowlD = Math.min(10.8, Math.max(6.5, stallDepth * 0.46));
        const bowlH = 6.0;

        const tankBox = addWcPrism(
          wcCenterU - tankW / 2,
          innerT + 0.5,
          wcCenterU + tankW / 2,
          innerT + 0.5 + tankD,
          floorTopZ + 3.8,
          floorTopZ + tankH,
          { top: '#ffffff', light: '#f1f5f9', dark: '#cbd5e1', stroke: '#475569' }
        );
        const flushBtn = facePointLerp(tankBox.prism.topFace, 0.5, 0.5);
        detailDots.push({ x: flushBtn.x, y: flushBtn.y, r: 1.15, fill: '#94a3b8', stroke: '#334155' });

        const bowlBox = addWcPrism(
          wcCenterU - bowlW / 2,
          innerT + 0.5 + tankD - 0.5,
          wcCenterU + bowlW / 2,
          innerT + 0.5 + tankD + bowlD,
          floorTopZ,
          floorTopZ + bowlH,
          { top: '#ffffff', light: '#f8fafc', dark: '#e2e8f0', stroke: '#475569' }
        );
        const innerBowl = faceQuadLerp(bowlBox.prism.topFace, 0.2, 0.16, 0.8, 0.84);
        detailPolygons.push({
          points: innerBowl,
          fill: '#bae6fd',
          stroke: '#0284c7',
          strokeWidth: 0.65,
        });
      }

      // 5. Marble Vanity Washbasin Countertop + Recessed Porcelain Sink(s) + Gooseneck Chrome Faucet(s)
      const vanityU0 = splitU + 2.2;
      const vanityU1 = innerR - 1.2;
      const vanitySpan = vanityU1 - vanityU0;
      const vanityD = Math.min(12.5, Math.max(7.5, innerH * 0.28));
      const vanityTopZ = floorTopZ + 11.2;

      if (vanitySpan >= 7.5) {
        addWcPrism(
          vanityU0 + 0.5,
          innerT + 0.4,
          vanityU1 - 0.5,
          innerT + vanityD - 0.5,
          floorTopZ + 1.4,
          vanityTopZ - 1.5,
          { top: '#64748b', light: '#475569', dark: '#334155', stroke: '#1e293b' }
        );
        const counterBox = addWcPrism(
          vanityU0,
          innerT,
          vanityU1,
          innerT + vanityD,
          vanityTopZ - 1.5,
          vanityTopZ,
          { top: '#ffffff', light: '#f1f5f9', dark: '#cbd5e1', stroke: '#475569' }
        );

        const sinkCount = vanitySpan >= 34 ? 2 : 1;
        for (let sk = 0; sk < sinkCount; sk += 1) {
          const uFrac0 = sinkCount === 2 ? (sk === 0 ? 0.1 : 0.56) : 0.2;
          const uFrac1 = sinkCount === 2 ? (sk === 0 ? 0.44 : 0.9) : 0.8;
          const basinQuad = faceQuadLerp(counterBox.prism.topFace, uFrac0, 0.24, uFrac1, 0.84);
          detailPolygons.push({
            points: basinQuad,
            fill: '#e0f2fe',
            stroke: '#0284c7',
            strokeWidth: 0.75,
          });
          const sinkCenterU = vanityU0 + ((uFrac0 + uFrac1) / 2) * vanitySpan;
          const tapBase = frame.proj(sinkCenterU, innerT + 1.4, vanityTopZ);
          const tapTop = frame.proj(sinkCenterU, innerT + 1.8, vanityTopZ + 2.5);
          const tapSpout = frame.proj(sinkCenterU, innerT + 3.6, vanityTopZ + 2.1);
          detailLines.push({
            points: [tapBase, tapTop, tapSpout],
            stroke: '#475569',
            strokeWidth: 1.35,
          });
          detailDots.push({ x: tapBase.x, y: tapBase.y, r: 1.2, fill: '#cbd5e1', stroke: '#0f172a' });
        }
      }

      wcParts.sort((a, b) => a.depth - b.depth);
      wcParts.forEach((wp) => prisms.push(wp.prism));

      labelZ = wallTopZ + 5;
      break;
    }

    // =========================================================================
    // 13. REALISTIC 2.5D GYPSUM BOARD PARTITIONS (LINEAR WALL OR ENCLOSED CUBICLE)
    //     Supports full_height drywall, half_height office divider, and glass_top transom
    // =========================================================================
    case 'gypsum_partition': {
      const halfW = rawW / 2;
      const halfH = rawH / 2;
      const cfg = resolveGypsumConfig(sym);
      const { layout, style: gStyle, doorMode, doorSide, doorSwing, dividerShape, workZonesCount } = cfg;
      const isGlassTop = gStyle === 'glass_top';
      const isHalf = gStyle === 'half_height';
      const totalH = isHalf
        ? Math.max(14, Math.round(effWallH * 0.52))
        : Math.max(22, Math.round(effWallH * 0.96));
      const lowerSolidH = isGlassTop ? Math.max(14, Math.round(totalH * 0.56)) : totalH;
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const gypParts: Array<{ depth: number; prism: IsoBuildingSymbolPrism }> = [];
      const addGypBox = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        zBot: number,
        zTop: number,
        colors: PrismColors,
        depthBias = 0
      ) => {
        const res = frame.buildRectPrism(u0, v0, u1, v1, zBot, zTop, colors, depthBias);
        gypParts.push({ depth: res.depth, prism: res.prism });
        return res;
      };

      const gypsumColors: PrismColors = {
        top: '#cbd5e1',
        light: '#f8fafc',
        dark: '#e2e8f0',
        stroke: '#64748b',
        opacity: 0.88,
      };
      const glassColors: PrismColors = {
        top: '#7dd3fc',
        light: '#e0f2fe',
        dark: '#bae6fd',
        stroke: '#0284c7',
        opacity: 0.44,
      };
      const trackColors: PrismColors = {
        top: '#475569',
        light: '#64748b',
        dark: '#334155',
        stroke: '#1e293b',
      };

      const buildGypsumSegment = (u0: number, v0: number, u1: number, v1: number) => {
        // Metallic anodized floor runner track
        addGypBox(u0, v0, u1, v1, symBaseZ, symBaseZ + 1.6, trackColors, -10);
        // Main gypsum drywall board body
        const bodyRes = addGypBox(u0, v0, u1, v1, symBaseZ + 1.6, symBaseZ + lowerSolidH, gypsumColors);
        // Optional frosted/tinted office glass transom panel above solid drywall
        if (isGlassTop && totalH - lowerSolidH > 2) {
          addGypBox(u0, v0, u1, v1, symBaseZ + lowerSolidH, symBaseZ + totalH - 1.2, glassColors, 5);
        }
        // Top anodized aluminum capping channel
        addGypBox(u0, v0, u1, v1, symBaseZ + totalH - 1.2, symBaseZ + totalH, trackColors, 12);

        // Subtle vertical drywall panel seam lines along primary face
        const face = pickPrimarySideFace(bodyRes.sideFaces);
        const span = Math.max(Math.abs(u1 - u0), Math.abs(v1 - v0));
        if (face && span >= 34) {
          const panels = Math.min(6, Math.max(2, Math.floor(span / 24)));
          for (let p = 1; p < panels; p += 1) {
            const frac = p / panels;
            detailLines.push({
              points: [facePointLerp(face.points, frac, 0.04), facePointLerp(face.points, frac, 0.96)],
              stroke: '#cbd5e1',
              strokeWidth: 0.65,
              opacity: 0.8,
            });
          }
        }
      };

      if (layout === 'wall') {
        const thick = Math.max(2.6, Math.min(5.5, rawH * 0.45));
        buildGypsumSegment(-halfW, -thick / 2, halfW, thick / 2);
      } else if (layout === 'divider_screen') {
        // Multi-workzone gypsum privacy screen / barrier (straight, L, T, Cross +, or multi-bay)
        const divGeom = buildGypsumDividerGeometry(rawW, rawH, dividerShape, workZonesCount);
        const thick = Math.max(2.4, Math.min(4.2, divGeom.thickness * 0.62));
        for (const seg of divGeom.segments) {
          const isHoriz = Math.abs(seg.y2 - seg.y1) <= Math.abs(seg.x2 - seg.x1);
          const u0 = isHoriz ? Math.min(seg.x1, seg.x2) : seg.x1 - thick / 2;
          const u1 = isHoriz ? Math.max(seg.x1, seg.x2) : seg.x1 + thick / 2;
          const v0 = isHoriz ? seg.y1 - thick / 2 : Math.min(seg.y1, seg.y2);
          const v1 = isHoriz ? seg.y1 + thick / 2 : Math.max(seg.y1, seg.y2);
          buildGypsumSegment(u0, v0, u1, v1);
        }
        // Anodized vertical corner/junction posts
        const ps = thick * 1.15;
        for (const pt of divGeom.posts) {
          addGypBox(
            pt.x - ps / 2,
            pt.y - ps / 2,
            pt.x + ps / 2,
            pt.y + ps / 2,
            symBaseZ,
            symBaseZ + totalH + 0.4,
            trackColors,
            15
          );
        }
      } else {
        // 4-wall enclosed gypsum partition room/cubicle (with door, open entrance, or NO door!)
        const wallT = 2.6;
        const doorHeadZ = symBaseZ + Math.min(totalH - 2, Math.max(15, Math.round(totalH * 0.8)));

        const addGypPerimeterWall = (side: 'top' | 'bottom' | 'left' | 'right') => {
          const isHoriz = side === 'top' || side === 'bottom';
          if (doorMode === 'none' || side !== doorSide) {
            if (side === 'top') buildGypsumSegment(-halfW, -halfH, halfW, -halfH + wallT);
            else if (side === 'bottom') buildGypsumSegment(-halfW, halfH - wallT, halfW, halfH);
            else if (side === 'left') buildGypsumSegment(-halfW, -halfH + wallT, -halfW + wallT, halfH - wallT);
            else buildGypsumSegment(halfW - wallT, -halfH + wallT, halfW, halfH - wallT);
            return;
          }
          const innerSpan = isHoriz ? Math.max(14, rawW - wallT * 2) : Math.max(14, rawH - wallT * 2);
          const doorSpan = Math.max(14, Math.min(26, innerSpan * 0.34));
          const leafColor: PrismColors = {
            top: '#e2e8f0',
            light: '#f1f5f9',
            dark: '#cbd5e1',
            stroke: '#475569',
          };

          if (isHoriz) {
            const v0 = side === 'bottom' ? halfH - wallT : -halfH;
            const v1 = side === 'bottom' ? halfH : -halfH + wallT;
            const du0 = -doorSpan / 2;
            const du1 = doorSpan / 2;
            if (du0 - -halfW > 1.5) buildGypsumSegment(-halfW, v0, du0, v1);
            if (halfW - du1 > 1.5) buildGypsumSegment(du1, v0, halfW, v1);
            if (symBaseZ + totalH - doorHeadZ > 1.5) {
              addGypBox(du0, v0, du1, v1, doorHeadZ, symBaseZ + totalH, isGlassTop ? glassColors : gypsumColors);
            }
            addGypBox(du0, v0 - 0.15, du0 + 1.4, v1 + 0.15, symBaseZ, doorHeadZ, trackColors);
            addGypBox(du1 - 1.4, v0 - 0.15, du1, v1 + 0.15, symBaseZ, doorHeadZ, trackColors);

            if (doorMode === 'door') {
              const dirY =
                side === 'bottom'
                  ? doorSwing === 'inward'
                    ? -1
                    : 1
                  : doorSwing === 'inward'
                  ? 1
                  : -1;
              const hingeV = side === 'bottom' ? v0 + wallT / 2 : v1 - wallT / 2;
              const leafLen = Math.max(10, (doorSpan - 3) * 0.84);
              const leafV0 = dirY < 0 ? hingeV - leafLen : hingeV;
              const leafV1 = dirY < 0 ? hingeV : hingeV + leafLen;
              addGypBox(du1 - 2.8, leafV0, du1 - 1.4, leafV1, symBaseZ + 0.4, doorHeadZ - 1, leafColor);
            }
          } else {
            const u0 = side === 'right' ? halfW - wallT : -halfW;
            const u1 = side === 'right' ? halfW : -halfW + wallT;
            const dv0 = -doorSpan / 2;
            const dv1 = doorSpan / 2;
            if (dv0 - (-halfH + wallT) > 1.5) buildGypsumSegment(u0, -halfH + wallT, u1, dv0);
            if (halfH - wallT - dv1 > 1.5) buildGypsumSegment(u0, dv1, u1, halfH - wallT);
            if (symBaseZ + totalH - doorHeadZ > 1.5) {
              addGypBox(u0, dv0, u1, dv1, doorHeadZ, symBaseZ + totalH, isGlassTop ? glassColors : gypsumColors);
            }
            addGypBox(u0 - 0.15, dv0, u1 + 0.15, dv0 + 1.4, symBaseZ, doorHeadZ, trackColors);
            addGypBox(u0 - 0.15, dv1 - 1.4, u1 + 0.15, dv1, symBaseZ, doorHeadZ, trackColors);

            if (doorMode === 'door') {
              const dirX =
                side === 'right'
                  ? doorSwing === 'inward'
                    ? -1
                    : 1
                  : doorSwing === 'inward'
                  ? 1
                  : -1;
              const hingeU = side === 'right' ? u0 + wallT / 2 : u1 - wallT / 2;
              const leafLen = Math.max(10, (doorSpan - 3) * 0.84);
              const leafU0 = dirX < 0 ? hingeU - leafLen : hingeU;
              const leafU1 = dirX < 0 ? hingeU : hingeU + leafLen;
              addGypBox(leafU0, dv1 - 2.8, leafU1, dv1 - 1.4, symBaseZ + 0.4, doorHeadZ - 1, leafColor);
            }
          }
        };

        addGypPerimeterWall('top');
        addGypPerimeterWall('left');
        addGypPerimeterWall('right');
        addGypPerimeterWall('bottom');
      }

      gypParts.sort((a, b) => a.depth - b.depth);
      gypParts.forEach((gp) => prisms.push(gp.prism));
      labelZ = symBaseZ + totalH + 5;
      break;
    }

    default: {
      const defH = 12;
      const frame = makeLocalFrame(sym.rotationDeg ?? 0);
      const box = frame.buildRectPrism(-rawW / 2, -rawH / 2, rawW / 2, rawH / 2, symBaseZ, symBaseZ + defH, {
        top: '#e2e8f0',
        light: '#cbd5e1',
        dark: '#94a3b8',
        stroke: '#475569',
      });
      prisms.push(box.prism);
      labelZ = symBaseZ + defH + 4;
      break;
    }
  }

  const labelPoint = ctx.projectPoint(sx, sy, labelZ);
  ctx.includePt(labelPoint);

  return {
    symbol: sym,
    floorId,
    floorIndex,
    elevationLevel,
    prisms,
    ...(detailPolygons.length > 0 ? { detailPolygons } : {}),
    ...(detailLines.length > 0 ? { detailLines } : {}),
    ...(detailDots.length > 0 ? { detailDots } : {}),
    labelPoint,
    depth: ctx.depthScore(sx, sy),
  };
}
