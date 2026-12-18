import type {
  BuildingAngledBayDirection,
  BuildingAngledFacadeConfig,
  BuildingFacadeCorner,
  BuildingFacadeShape,
  BuildingFacadeSide,
  BuildingFootprint,
  Point,
} from '../types/network';

export interface BuildingFacadeShapeMeta {
  shape: BuildingFacadeShape;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
}

export const BUILDING_FACADE_SHAPE_META: Record<BuildingFacadeShape, BuildingFacadeShapeMeta> = {
  rectangular: {
    shape: 'rectangular',
    labelAr: 'واجهة مستقيمة (قياسي)',
    shortLabelAr: 'مستقيم',
    descriptionAr: 'مسطح مبنى مستطيل قياسي بزوايا قائمة 90°',
  },
  corner_chamfer: {
    shape: 'corner_chamfer',
    labelAr: 'شطف ركن بزاوية (واجهة ركنية)',
    shortLabelAr: 'شطف ركن',
    descriptionAr: 'مبنى بزاوية مشطوفة في أحد أركان الواجهة (مثل 45° للمداخل الركنية)',
  },
  double_chamfer: {
    shape: 'double_chamfer',
    labelAr: 'شطف زاويتين بالواجهة (شبه منحرف)',
    shortLabelAr: 'شطف زاويتين',
    descriptionAr: 'واجهة متماثلة بزاويتين مشطوفتين على الجانبين مع مدخل وسطي مستقيم',
  },
  slanted_facade: {
    shape: 'slanted_facade',
    labelAr: 'واجهة مائلة بزاوية كاملة',
    shortLabelAr: 'واجهة مائلة',
    descriptionAr: 'جدار الواجهة بالكامل مائل بزاوية ليتطابق مع ميلان الشارع أو قطعة الأرض',
  },
  angled_bay: {
    shape: 'angled_bay',
    labelAr: 'واجهة بزاوية مركزية (بارزة / غائرة)',
    shortLabelAr: 'زاوية بارزة V',
    descriptionAr: 'واجهة منكسرة بزاوية مركزية بارزة للخارج أو غائرة لمدخل المبنى',
  },
};

export const ANGLED_FACADE_SHAPES: readonly Exclude<BuildingFacadeShape, 'rectangular'>[] = [
  'corner_chamfer',
  'double_chamfer',
  'slanted_facade',
  'angled_bay',
];

export const BUILDING_FACADE_SIDE_LABELS: Record<BuildingFacadeSide, string> = {
  front: 'الواجهة الأمامية (أسفل)',
  back: 'الواجهة الخلفية (أعلى)',
  right: 'الواجهة اليمنى',
  left: 'الواجهة اليسرى',
};

export const BUILDING_FACADE_CORNER_LABELS: Record<BuildingFacadeCorner, string> = {
  right: 'الزاوية اليمنى',
  left: 'الزاوية اليسرى',
};

export const BUILDING_BAY_DIRECTION_LABELS: Record<BuildingAngledBayDirection, string> = {
  outward: 'بارزة للخارج (▽)',
  inward: 'غائرة للداخل (△)',
};

export const QUICK_FACADE_ANGLES_DEG = [30, 45, 60] as const;

export interface AngledFacadeSegmentMetric {
  /** Start vertex in local footprint pixels (0..width, 0..height) */
  a: Point;
  /** End vertex in local footprint pixels (0..width, 0..height) */
  b: Point;
  /** Segment midpoint in local footprint pixels */
  mid: Point;
  /** Exact real-world wall length in meters */
  lengthMeters: number;
  /** Acute architectural angle in degrees relative to the facade axis */
  angleDeg: number;
}

export interface AngledFacadeAnalysis {
  config: BuildingAngledFacadeConfig | null;
  isAngled: boolean;
  /** Local polygon vertices relative to (fp.x, fp.y), or undefined when rectangular */
  outlinePoints?: Point[];
  /** Angled / non-orthogonal exterior facade wall segments */
  angledSegments: AngledFacadeSegmentMetric[];
  /** True polygon net area in m² */
  netAreaM2: number;
  /** Bounding box area (widthM * heightM) in m² */
  boundingAreaM2: number;
  /** Area trimmed by the angle(s) in m² */
  cutAreaM2: number;
  /** Primary facade angle in degrees (0 when rectangular) */
  primaryAngleDeg: number;
  /** Length of the primary diagonal/angled wall in meters (0 when rectangular) */
  primaryDiagonalMeters: number;
  /** Concise Arabic badge label describing the angled facade */
  summaryAr: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createDefaultAngledFacadeConfig(
  overrides?: Partial<BuildingAngledFacadeConfig>
): BuildingAngledFacadeConfig {
  const shape: BuildingFacadeShape = overrides?.shape ?? 'corner_chamfer';
  return {
    shape,
    facadeSide: overrides?.facadeSide ?? 'front',
    corner: overrides?.corner ?? 'right',
    cutWidthMeters: Math.max(1, round1(Number(overrides?.cutWidthMeters ?? 6) || 6)),
    cutDepthMeters: Math.max(1, round1(Number(overrides?.cutDepthMeters ?? 6) || 6)),
    bayDirection: overrides?.bayDirection ?? 'outward',
  };
}

export function normalizeAngledFacadeConfig(
  raw?: Partial<BuildingAngledFacadeConfig> | null
): BuildingAngledFacadeConfig | null {
  if (!raw || !raw.shape || raw.shape === 'rectangular') return null;
  const validShapes: readonly BuildingFacadeShape[] = [
    'corner_chamfer',
    'double_chamfer',
    'slanted_facade',
    'angled_bay',
  ];
  if (!validShapes.includes(raw.shape)) return null;
  const validSides: readonly BuildingFacadeSide[] = ['front', 'back', 'right', 'left'];
  const facadeSide: BuildingFacadeSide = validSides.includes(raw.facadeSide as BuildingFacadeSide)
    ? (raw.facadeSide as BuildingFacadeSide)
    : 'front';
  const corner: BuildingFacadeCorner = raw.corner === 'left' ? 'left' : 'right';
  const bayDirection: BuildingAngledBayDirection =
    raw.bayDirection === 'inward' ? 'inward' : 'outward';

  const cutWidthMeters = Math.max(0.2, Math.min(200, round1(Number(raw.cutWidthMeters) || 1.5)));
  const cutDepthMeters = Math.max(0.2, Math.min(200, round1(Number(raw.cutDepthMeters) || 1.5)));

  return {
    shape: raw.shape,
    facadeSide,
    corner,
    cutWidthMeters,
    cutDepthMeters,
    bayDirection,
  };
}

/**
 * Computes the matching cut depth (in meters) for a desired facade angle in degrees
 * given the building span and active shape.
 */
export function computeCutDepthForAngleDeg(
  angleDeg: number,
  widthM: number,
  heightM: number,
  config: Pick<BuildingAngledFacadeConfig, 'shape' | 'facadeSide' | 'cutWidthMeters'>
): number {
  const clampedAngle = Math.max(5, Math.min(75, Number(angleDeg) || 45));
  const rad = (clampedAngle * Math.PI) / 180;
  const isSideFacade = config.facadeSide === 'right' || config.facadeSide === 'left';
  const spanM = isSideFacade ? Math.max(1, heightM) : Math.max(1, widthM);
  const depthM = isSideFacade ? Math.max(1, widthM) : Math.max(1, heightM);

  let runM = Math.max(0.2, config.cutWidthMeters || 1.5);
  if (config.shape === 'slanted_facade') {
    runM = spanM;
  } else if (config.shape === 'angled_bay') {
    runM = spanM / 2;
  } else if (config.shape === 'double_chamfer') {
    runM = Math.min(runM, spanM * 0.44);
  } else {
    runM = Math.min(runM, spanM * 0.82);
  }

  const maxDepth =
    config.shape === 'angled_bay'
      ? Math.max(0.2, depthM * 0.55)
      : config.shape === 'slanted_facade'
      ? Math.max(0.2, depthM * 0.75)
      : Math.max(0.2, depthM * 0.82);

  return Math.max(0.2, Math.min(round1(maxDepth), round1(runM * Math.tan(rad))));
}

export function computePolygonAreaPx2(points: readonly Point[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    sum += curr.x * next.y - next.x * curr.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Ensures vertices follow clockwise winding in screen coordinates (+X right, +Y down)
 * where signed area = sum(x_i * y_{i+1} - x_{i+1} * y_i) > 0.
 */
function ensureClockwiseScreenWinding(pts: Point[]): Point[] {
  if (pts.length < 3) return pts;
  let signed = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    signed += a.x * b.y - b.x * a.y;
  }
  return signed < 0 ? [...pts].reverse() : pts;
}

function deduplicateAdjacentPoints(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.5) {
      out.push({ x: round2(pt.x), y: round2(pt.y) });
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.5) {
      out.pop();
    }
  }
  return out;
}

/**
 * Builds closed local polygon vertices (`0..widthPx`, `0..heightPx`) for a parametric angled facade.
 * Always preserves the exact bounding box `(0, 0) .. (widthPx, heightPx)` and clockwise winding.
 */
export function buildAngledFacadeOutlinePoints(
  widthPx: number,
  heightPx: number,
  pixelsPerMeter: number,
  rawConfig?: Partial<BuildingAngledFacadeConfig> | null
): Point[] | undefined {
  const config = normalizeAngledFacadeConfig(rawConfig);
  if (!config) return undefined;

  const ppm = Math.max(5, pixelsPerMeter || 25);
  const W = Math.max(20, widthPx);
  const H = Math.max(20, heightPx);
  const isSideFacade = config.facadeSide === 'right' || config.facadeSide === 'left';

  // Canonical space: facade lies on bottom edge (v = D), span along u in [0..S], depth along v in [0..D]
  const S = isSideFacade ? H : W;
  const D = isSideFacade ? W : H;

  const rawCw = Math.max(ppm * 0.2, config.cutWidthMeters * ppm);
  const rawCd = Math.max(ppm * 0.2, config.cutDepthMeters * ppm);
  const corner = config.corner ?? 'right';

  let canon: Point[];
  if (config.shape === 'corner_chamfer') {
    const cw = Math.min(rawCw, S * 0.82);
    const cd = Math.min(rawCd, D * 0.82);
    if (corner === 'right') {
      canon = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: S, y: D - cd },
        { x: S - cw, y: D },
        { x: 0, y: D },
      ];
    } else {
      canon = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: S, y: D },
        { x: cw, y: D },
        { x: 0, y: D - cd },
      ];
    }
  } else if (config.shape === 'double_chamfer') {
    const cw = Math.min(rawCw, S * 0.44);
    const cd = Math.min(rawCd, D * 0.8);
    canon = [
      { x: 0, y: 0 },
      { x: S, y: 0 },
      { x: S, y: D - cd },
      { x: S - cw, y: D },
      { x: cw, y: D },
      { x: 0, y: D - cd },
    ];
  } else if (config.shape === 'slanted_facade') {
    const cd = Math.min(rawCd, D * 0.75);
    if (corner === 'right') {
      canon = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: S, y: D - cd },
        { x: 0, y: D },
      ];
    } else {
      canon = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: S, y: D },
        { x: 0, y: D - cd },
      ];
    }
  } else {
    // 'angled_bay': central V-angle facade (outward peak or inward recessed entry)
    const cd = Math.min(rawCd, D * 0.55);
    if (config.bayDirection === 'inward') {
      canon = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: S, y: D },
        { x: S / 2, y: D - cd },
        { x: 0, y: D },
      ];
    } else {
      canon = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: S, y: D - cd },
        { x: S / 2, y: D },
        { x: 0, y: D - cd },
      ];
    }
  }

  // Transform canonical (u in [0..S], v in [0..D]) to actual local (x in [0..W], y in [0..H])
  let mapped: Point[];
  if (config.facadeSide === 'front') {
    mapped = canon;
  } else if (config.facadeSide === 'back') {
    mapped = canon.map((p) => ({ x: p.x, y: H - p.y }));
  } else if (config.facadeSide === 'right') {
    mapped = canon.map((p) => ({ x: p.y, y: p.x }));
  } else {
    // 'left'
    mapped = canon.map((p) => ({ x: W - p.y, y: p.x }));
  }

  return ensureClockwiseScreenWinding(deduplicateAdjacentPoints(mapped));
}

/**
 * Extracts all non-axis-aligned (diagonal/angled) facade wall segments from a local footprint polygon,
 * returning exact real-world length (m) and acute angle (°) for canvas annotations & architectural summaries.
 */
export function extractAngledFacadeSegments(
  outlinePoints: readonly Point[] | undefined,
  pixelsPerMeter: number,
  facadeSide?: BuildingFacadeSide
): AngledFacadeSegmentMetric[] {
  if (!outlinePoints || outlinePoints.length < 3) return [];
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const isSideFacade = facadeSide === 'right' || facadeSide === 'left';
  const segments: AngledFacadeSegmentMetric[] = [];

  for (let i = 0; i < outlinePoints.length; i += 1) {
    const a = outlinePoints[i];
    const b = outlinePoints[(i + 1) % outlinePoints.length];
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (dx < 1 || dy < 1) continue; // Orthogonal horizontal/vertical edge

    const lengthMeters = round1(Math.hypot(dx, dy) / ppm);
    // Angle relative to the facade's primary span axis
    const rise = isSideFacade ? dx : dy;
    const run = isSideFacade ? dy : dx;
    const angleDeg = round1((Math.atan2(rise, Math.max(0.01, run)) * 180) / Math.PI);
    segments.push({
      a: { ...a },
      b: { ...b },
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      lengthMeters,
      angleDeg,
    });
  }
  return segments;
}

/**
 * Complete parametric analysis of a building's facade geometry (for live preview, badges & area calculators).
 */
export function analyzeAngledFacade(
  widthMeters: number,
  heightMeters: number,
  rawConfig?: Partial<BuildingAngledFacadeConfig> | null,
  pixelsPerMeter = 25
): AngledFacadeAnalysis {
  const safeW = Math.max(1, Number(widthMeters) || 30);
  const safeH = Math.max(1, Number(heightMeters) || 18);
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const boundingAreaM2 = round2(safeW * safeH);
  const config = normalizeAngledFacadeConfig(rawConfig);

  if (!config) {
    return {
      config: null,
      isAngled: false,
      outlinePoints: undefined,
      angledSegments: [],
      netAreaM2: boundingAreaM2,
      boundingAreaM2,
      cutAreaM2: 0,
      primaryAngleDeg: 0,
      primaryDiagonalMeters: 0,
      summaryAr: 'واجهة مستقيمة',
    };
  }

  const wPx = Math.round(safeW * ppm);
  const hPx = Math.round(safeH * ppm);
  const outlinePoints = buildAngledFacadeOutlinePoints(wPx, hPx, ppm, config);
  const angledSegments = extractAngledFacadeSegments(outlinePoints, ppm, config.facadeSide);
  const netAreaM2 = outlinePoints
    ? round2(computePolygonAreaPx2(outlinePoints) / (ppm * ppm))
    : boundingAreaM2;
  const cutAreaM2 = Math.max(0, round2(boundingAreaM2 - netAreaM2));
  const primarySeg = angledSegments[0];
  const primaryAngleDeg = primarySeg?.angleDeg ?? 45;
  const primaryDiagonalMeters = primarySeg?.lengthMeters ?? 0;
  const meta = BUILDING_FACADE_SHAPE_META[config.shape];
  const summaryAr = `${meta.shortLabelAr} (${primaryAngleDeg}°)`;

  return {
    config,
    isAngled: true,
    outlinePoints,
    angledSegments,
    netAreaM2,
    boundingAreaM2,
    cutAreaM2,
    primaryAngleDeg,
    primaryDiagonalMeters,
    summaryAr,
  };
}

/**
 * Returns world-space polygon vertices of a BuildingFootprint (polygon or 4 rectangle corners).
 */
export function getFootprintWorldPolygon(
  fp: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>
): Point[] {
  if (fp.outlinePoints && fp.outlinePoints.length >= 3) {
    return fp.outlinePoints.map((pt) => ({ x: fp.x + pt.x, y: fp.y + pt.y }));
  }
  return [
    { x: fp.x, y: fp.y },
    { x: fp.x + fp.width, y: fp.y },
    { x: fp.x + fp.width, y: fp.y + fp.height },
    { x: fp.x, y: fp.y + fp.height },
  ];
}

/**
 * Checks whether a closed polygon is convex (allowing exact Sutherland-Hodgman room clipping).
 */
export function isPolygonConvex(poly: readonly Point[]): boolean {
  if (poly.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = poly[(i + 2) % poly.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-4) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return sign !== 0;
}

/**
 * Insets a convex clockwise screen-space polygon inward by `insetPx` along every edge normal.
 * Falls back cleanly to the original polygon if inset would collapse any edge.
 */
export function insetConvexPolygon(poly: readonly Point[], insetPx: number): Point[] {
  if (insetPx <= 0 || poly.length < 3 || !isPolygonConvex(poly)) {
    return poly.map((p) => ({ ...p }));
  }
  const cw = ensureClockwiseScreenWinding(poly.map((p) => ({ ...p })));
  const shiftedLines: Array<{ px: number; py: number; dx: number; dy: number }> = [];

  for (let i = 0; i < cw.length; i += 1) {
    const a = cw[i];
    const b = cw[(i + 1) % cw.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    // In screen coords (+X right, +Y down), clockwise inward normal is (-dy/len, dx/len)
    const nx = -dy / len;
    const ny = dx / len;
    shiftedLines.push({
      px: a.x + nx * insetPx,
      py: a.y + ny * insetPx,
      dx,
      dy,
    });
  }

  if (shiftedLines.length < 3) return cw;

  const result: Point[] = [];
  for (let i = 0; i < shiftedLines.length; i += 1) {
    const l1 = shiftedLines[i];
    const l2 = shiftedLines[(i + 1) % shiftedLines.length];
    const denom = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(denom) < 1e-6) return cw;
    const t = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / denom;
    result.push({
      x: round2(l1.px + t * l1.dx),
      y: round2(l1.py + t * l1.dy),
    });
  }

  if (computePolygonAreaPx2(result) < 100) return cw;
  return result;
}

/**
 * Clips an axis-aligned rectangle against a convex clockwise screen-space polygon using
 * Sutherland-Hodgman half-plane clipping. Returns clipped world-space polygon vertices.
 */
export function clipRectToConvexPolygon(
  rect: { x: number; y: number; width: number; height: number },
  clipPoly: readonly Point[]
): Point[] {
  if (clipPoly.length < 3 || !isPolygonConvex(clipPoly)) {
    return [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ];
  }

  const cwClip = ensureClockwiseScreenWinding(clipPoly.map((p) => ({ ...p })));
  let output: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];

  // For clockwise polygon in screen coords (+Y down), point P is inside half-plane A->B iff cross(B-A, P-A) >= 0
  const isInside = (p: Point, a: Point, b: Point) =>
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-4;

  const intersect = (s: Point, e: Point, a: Point, b: Point): Point => {
    const dcX = a.x - b.x;
    const dcY = a.y - b.y;
    const dpX = s.x - e.x;
    const dpY = s.y - e.y;
    const n1 = a.x * b.y - a.y * b.x;
    const n2 = s.x * e.y - s.y * e.x;
    const denom = dcX * dpY - dcY * dpX;
    if (Math.abs(denom) < 1e-6) return { ...e };
    return {
      x: round2((n1 * dpX - n2 * dcX) / denom),
      y: round2((n1 * dpY - n2 * dcY) / denom),
    };
  };

  for (let i = 0; i < cwClip.length; i += 1) {
    const edgeA = cwClip[i];
    const edgeB = cwClip[(i + 1) % cwClip.length];
    const input = output;
    output = [];
    if (input.length === 0) break;

    let s = input[input.length - 1];
    for (const e of input) {
      if (isInside(e, edgeA, edgeB)) {
        if (!isInside(s, edgeA, edgeB)) {
          output.push(intersect(s, e, edgeA, edgeB));
        }
        output.push(e);
      } else if (isInside(s, edgeA, edgeB)) {
        output.push(intersect(s, e, edgeA, edgeB));
      }
      s = e;
    }
  }

  return deduplicateAdjacentPoints(output);
}
