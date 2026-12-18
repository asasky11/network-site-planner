import type {
  BuildingFacadeSide,
  FloorRoom,
  Point,
  RoomWallOpening,
  RoomWallOpeningKind,
} from '../types/network';

export const ROOM_WALL_OPENING_KIND_META: Record<
  RoomWallOpeningKind,
  { kind: RoomWallOpeningKind; labelAr: string; shortLabelAr: string; defaultWidthM: number }
> = {
  passage: {
    kind: 'passage',
    labelAr: 'فتحة ممر مفتوحة (إزالة الجدار بالكامل)',
    shortLabelAr: 'فتحة ممر',
    defaultWidthM: 1.6,
  },
  arch: {
    kind: 'arch',
    labelAr: 'فتحة بابية بدون باب (مدخل مفتوح)',
    shortLabelAr: 'فتحة مدخل',
    defaultWidthM: 1.2,
  },
  window: {
    kind: 'window',
    labelAr: 'فتحة نافذة / كاونتر استقبال',
    shortLabelAr: 'فتحة نافذة',
    defaultWidthM: 1.5,
  },
};

export interface RoomBoundaryEdgeInfo {
  edgeIndex: number;
  a: Point;
  b: Point;
  mid: Point;
  lengthPx: number;
  lengthMeters: number;
  angleDeg: number;
  isDiagonal: boolean;
  labelAr: string;
  isOpenEdge: boolean;
  openings: RoomWallOpening[];
}

export interface RoomSolidBoundarySegment {
  edgeIndex: number;
  a: Point;
  b: Point;
  mid: Point;
  lengthPx: number;
  lengthMeters: number;
  angleDeg: number;
  isDiagonal: boolean;
}

export interface RoomOpeningGapGeometry {
  opening: RoomWallOpening;
  edgeIndex: number;
  a: Point;
  b: Point;
  mid: Point;
  t0: number;
  t1: number;
  widthPx: number;
  widthMeters: number;
  kind: RoomWallOpeningKind;
  jambA: [Point, Point];
  jambB: [Point, Point];
  /** Unit normal pointing inward into the room */
  inwardNormal: Point;
}

export interface RoomBoundaryGeometry {
  vertices: Point[];
  edges: RoomBoundaryEdgeInfo[];
  solidSegments: RoomSolidBoundarySegment[];
  openingGaps: RoomOpeningGapGeometry[];
  removedEdges: Array<{
    edgeIndex: number;
    a: Point;
    b: Point;
    mid: Point;
    lengthMeters: number;
  }>;
  hasCustomBoundaryEdits: boolean;
}

let openingSeq = 0;
export function createRoomWallOpeningId(): string {
  openingSeq += 1;
  return `ropen-${Date.now().toString(36)}-${openingSeq.toString(36)}`;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Returns local-space vertices `(0..width, 0..height)` of a room's exact current boundary.
 */
export function getRoomLocalBoundaryVertices(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints'>
): Point[] {
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return room.outlinePoints.map((p) => ({ x: p.x, y: p.y }));
  }
  const w = Math.max(10, room.width);
  const h = Math.max(10, room.height);
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

function ensureClockwiseScreen(pts: Point[]): Point[] {
  if (pts.length < 3) return pts;
  let signed = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    signed += a.x * b.y - b.x * a.y;
  }
  return signed < 0 ? [...pts].reverse() : pts;
}

function classifyEdgeLabelAr(
  a: Point,
  b: Point,
  roomW: number,
  roomH: number,
  edgeIndex: number,
  lengthMeters: number,
  angleDeg: number
): string {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if (dx >= 1.5 && dy >= 1.5) {
    return `الضلع ${edgeIndex + 1} — مائل ${round1(angleDeg)}° (${round1(lengthMeters)}م)`;
  }
  if (dy < 1.5) {
    const pos = my <= roomH * 0.35 ? 'علوي' : my >= roomH * 0.65 ? 'سفلي' : 'أفقي';
    return `الضلع ${edgeIndex + 1} — ${pos} (${round1(lengthMeters)}م)`;
  }
  const pos = mx <= roomW * 0.35 ? 'أيسر' : mx >= roomW * 0.65 ? 'أيمن' : 'عمودي';
  return `الضلع ${edgeIndex + 1} — ${pos} (${round1(lengthMeters)}م)`;
}

/**
 * Computes exact per-edge solid wall segments and carved opening gaps for a room.
 * Any edge in `openWallEdges` or any interval covered by `wallOpenings` is completely omitted
 * from `solidSegments`, guaranteeing zero leftover old boundary strokes in 2D, 2.5D, and PDF!
 */
export function computeRoomBoundaryGeometry(
  room: Pick<
    FloorRoom,
    'width' | 'height' | 'outlinePoints' | 'openWallEdges' | 'wallOpenings'
  >,
  pixelsPerMeter: number = 25
): RoomBoundaryGeometry {
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const vertices = getRoomLocalBoundaryVertices(room);
  const n = vertices.length;
  const openEdgeSet = new Set(
    (room.openWallEdges ?? []).filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < n)
  );
  const validOpenings = (room.wallOpenings ?? []).filter(
    (op) => Number.isInteger(op.edgeIndex) && op.edgeIndex >= 0 && op.edgeIndex < n
  );

  // Centroid used to orient inward normals reliably even on arbitrary polygons
  const cx = vertices.reduce((acc, p) => acc + p.x, 0) / n;
  const cy = vertices.reduce((acc, p) => acc + p.y, 0) / n;

  const edges: RoomBoundaryEdgeInfo[] = [];
  const solidSegments: RoomSolidBoundarySegment[] = [];
  const openingGaps: RoomOpeningGapGeometry[] = [];
  const removedEdges: RoomBoundaryGeometry['removedEdges'] = [];

  for (let i = 0; i < n; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthPx = Math.hypot(dx, dy);
    const lengthMeters = round1(lengthPx / ppm);
    const isDiagonal = Math.abs(dx) >= 1.5 && Math.abs(dy) >= 1.5;
    const angleDeg = isDiagonal
      ? round1((Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI)
      : 0;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const isOpenEdge = openEdgeSet.has(i);
    const edgeOpenings = validOpenings.filter((op) => op.edgeIndex === i);

    edges.push({
      edgeIndex: i,
      a,
      b,
      mid,
      lengthPx,
      lengthMeters,
      angleDeg,
      isDiagonal,
      labelAr: classifyEdgeLabelAr(a, b, room.width, room.height, i, lengthMeters, angleDeg),
      isOpenEdge,
      openings: edgeOpenings,
    });

    if (lengthPx < 1) continue;

    if (isOpenEdge) {
      removedEdges.push({ edgeIndex: i, a, b, mid, lengthMeters });
      continue;
    }

    if (edgeOpenings.length === 0) {
      solidSegments.push({
        edgeIndex: i,
        a,
        b,
        mid,
        lengthPx,
        lengthMeters,
        angleDeg,
        isDiagonal,
      });
      continue;
    }

    // Compute unit inward normal for jamb ticks
    let nx = -dy / lengthPx;
    let ny = dx / lengthPx;
    if (nx * (cx - mid.x) + ny * (cy - mid.y) < 0) {
      nx = -nx;
      ny = -ny;
    }
    const inwardNormal = { x: nx, y: ny };

    const rawIntervals: Array<{ t0: number; t1: number; op: RoomWallOpening }> = [];
    for (const op of edgeOpenings) {
      const desiredW = Math.max(ppm * 0.4, (Number(op.widthMeters) || 1.2) * ppm);
      const clampedW = Math.min(lengthPx, desiredW);
      const halfT = clampedW / (2 * lengthPx);
      const rawCenterT = Number.isFinite(op.offsetRatio)
        ? Math.max(0.02, Math.min(0.98, op.offsetRatio))
        : 0.5;
      const centerT =
        halfT >= 0.49 ? 0.5 : Math.max(halfT, Math.min(1 - halfT, rawCenterT));
      const t0 = Math.max(0, centerT - halfT);
      const t1 = Math.min(1, centerT + halfT);
      if (t1 - t0 > 0.005) {
        rawIntervals.push({ t0, t1, op });
      }
    }

    rawIntervals.sort((u, v) => u.t0 - v.t0);

    // Emit opening gap geometries
    const jambHalf = 4;
    for (const item of rawIntervals) {
      const oA = { x: round2(a.x + dx * item.t0), y: round2(a.y + dy * item.t0) };
      const oB = { x: round2(a.x + dx * item.t1), y: round2(a.y + dy * item.t1) };
      const oMid = { x: (oA.x + oB.x) / 2, y: (oA.y + oB.y) / 2 };
      const widthPx = Math.hypot(oB.x - oA.x, oB.y - oA.y);
      openingGaps.push({
        opening: item.op,
        edgeIndex: i,
        a: oA,
        b: oB,
        mid: oMid,
        t0: item.t0,
        t1: item.t1,
        widthPx,
        widthMeters: round2(widthPx / ppm),
        kind: item.op.kind,
        jambA: [
          { x: oA.x - nx * jambHalf, y: oA.y - ny * jambHalf },
          { x: oA.x + nx * jambHalf, y: oA.y + ny * jambHalf },
        ],
        jambB: [
          { x: oB.x - nx * jambHalf, y: oB.y - ny * jambHalf },
          { x: oB.x + nx * jambHalf, y: oB.y + ny * jambHalf },
        ],
        inwardNormal,
      });
    }

    // Merge overlapping cut intervals and emit ONLY remaining solid wall sub-segments
    const merged: Array<{ t0: number; t1: number }> = [];
    for (const iv of rawIntervals) {
      const last = merged[merged.length - 1];
      if (!last || iv.t0 > last.t1 + 0.002) {
        merged.push({ t0: iv.t0, t1: iv.t1 });
      } else {
        last.t1 = Math.max(last.t1, iv.t1);
      }
    }

    let cursor = 0;
    for (const iv of merged) {
      if (iv.t0 > cursor + 0.005) {
        const sA = { x: round2(a.x + dx * cursor), y: round2(a.y + dy * cursor) };
        const sB = { x: round2(a.x + dx * iv.t0), y: round2(a.y + dy * iv.t0) };
        const segLen = Math.hypot(sB.x - sA.x, sB.y - sA.y);
        solidSegments.push({
          edgeIndex: i,
          a: sA,
          b: sB,
          mid: { x: (sA.x + sB.x) / 2, y: (sA.y + sB.y) / 2 },
          lengthPx: segLen,
          lengthMeters: round1(segLen / ppm),
          angleDeg,
          isDiagonal,
        });
      }
      cursor = Math.max(cursor, iv.t1);
    }
    if (cursor < 0.995) {
      const sA = { x: round2(a.x + dx * cursor), y: round2(a.y + dy * cursor) };
      const sB = { x: round2(b.x), y: round2(b.y) };
      const segLen = Math.hypot(sB.x - sA.x, sB.y - sA.y);
      solidSegments.push({
        edgeIndex: i,
        a: sA,
        b: sB,
        mid: { x: (sA.x + sB.x) / 2, y: (sA.y + sB.y) / 2 },
        lengthPx: segLen,
        lengthMeters: round1(segLen / ppm),
        angleDeg,
        isDiagonal,
      });
    }
  }

  return {
    vertices,
    edges,
    solidSegments,
    openingGaps,
    removedEdges,
    hasCustomBoundaryEdits: openEdgeSet.size > 0 || validOpenings.length > 0,
  };
}

/**
 * Carves a recessed architectural cutout/notch directly into one side of a room's boundary,
 * completely replacing the old straight boundary edge with the new indented polygon boundary.
 */
export function buildRecessedNotchBoundary(
  widthPx: number,
  heightPx: number,
  pixelsPerMeter: number,
  params: {
    side: BuildingFacadeSide;
    position: 'start' | 'center' | 'end';
    widthMeters: number;
    depthMeters: number;
  }
): { outlinePoints: Point[]; notchBackEdgeIndex: number } {
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const W = Math.max(24, widthPx);
  const H = Math.max(24, heightPx);
  const isSide = params.side === 'right' || params.side === 'left';
  const S = isSide ? H : W;
  const D = isSide ? W : H;

  const notchW = Math.max(ppm * 0.4, Math.min(S * 0.85, (Number(params.widthMeters) || 1.5) * ppm));
  const notchD = Math.max(ppm * 0.3, Math.min(D * 0.65, (Number(params.depthMeters) || 1.2) * ppm));
  const margin = Math.max(ppm * 0.2, Math.min(S * 0.12, (S - notchW) / 2));

  let u0: number;
  let u1: number;
  if (params.position === 'start') {
    u0 = margin;
    u1 = Math.min(S - margin, u0 + notchW);
  } else if (params.position === 'end') {
    u1 = S - margin;
    u0 = Math.max(margin, u1 - notchW);
  } else {
    u0 = Math.max(margin, (S - notchW) / 2);
    u1 = Math.min(S - margin, u0 + notchW);
  }

  // Canonical notch carved into bottom edge (v = D), clockwise winding:
  // 0:(0,0) -> 1:(S,0) -> 2:(S,D) -> 3:(u1,D) -> 4:(u1,D-notchD) -> 5:(u0,D-notchD) -> 6:(u0,D) -> 7:(0,D)
  const canon: Point[] = [
    { x: 0, y: 0 },
    { x: S, y: 0 },
    { x: S, y: D },
    { x: round2(u1), y: D },
    { x: round2(u1), y: round2(D - notchD) },
    { x: round2(u0), y: round2(D - notchD) },
    { x: round2(u0), y: D },
    { x: 0, y: D },
  ];

  // Track which point pair forms the inner back edge of the notch: canon[4] <-> canon[5]
  const mapPt = (p: Point): Point => {
    if (params.side === 'front') return { x: p.x, y: p.y };
    if (params.side === 'back') return { x: p.x, y: round2(H - p.y) };
    if (params.side === 'right') return { x: p.y, y: p.x };
    return { x: round2(W - p.y), y: p.x };
  };

  const mapped = canon.map(mapPt);
  const backA = mapped[4];
  const backB = mapped[5];
  const cw = ensureClockwiseScreen(mapped);

  // Locate the inner notch back edge index after clockwise normalization
  let notchBackEdgeIndex = 4;
  for (let i = 0; i < cw.length; i += 1) {
    const a = cw[i];
    const b = cw[(i + 1) % cw.length];
    const matchFwd =
      Math.hypot(a.x - backA.x, a.y - backA.y) < 0.5 &&
      Math.hypot(b.x - backB.x, b.y - backB.y) < 0.5;
    const matchRev =
      Math.hypot(a.x - backB.x, a.y - backB.y) < 0.5 &&
      Math.hypot(b.x - backA.x, b.y - backA.y) < 0.5;
    if (matchFwd || matchRev) {
      notchBackEdgeIndex = i;
      break;
    }
  }

  return { outlinePoints: cw, notchBackEdgeIndex };
}

/**
 * Splits a specific room perimeter edge in half by inserting a new draggable vertex at its midpoint,
 * shifting `openWallEdges` & `wallOpenings` indices cleanly so existing openings stay attached.
 */
export function splitRoomBoundaryEdge(
  room: Pick<FloorRoom, 'width' | 'height' | 'outlinePoints' | 'openWallEdges' | 'wallOpenings'>,
  edgeIndex: number
): Pick<FloorRoom, 'outlinePoints' | 'openWallEdges' | 'wallOpenings'> {
  const verts = getRoomLocalBoundaryVertices(room);
  const n = verts.length;
  if (edgeIndex < 0 || edgeIndex >= n) {
    return {
      outlinePoints: verts,
      openWallEdges: room.openWallEdges ?? [],
      wallOpenings: room.wallOpenings ?? [],
    };
  }
  const a = verts[edgeIndex];
  const b = verts[(edgeIndex + 1) % n];
  const mid = { x: round2((a.x + b.x) / 2), y: round2((a.y + b.y) / 2) };
  const nextVerts = [...verts.slice(0, edgeIndex + 1), mid, ...verts.slice(edgeIndex + 1)];

  // Shift edge indices > edgeIndex by +1; if edgeIndex itself was open, keep both halves open
  const nextOpenEdges: number[] = [];
  for (const idx of room.openWallEdges ?? []) {
    if (idx < edgeIndex) nextOpenEdges.push(idx);
    else if (idx === edgeIndex) {
      nextOpenEdges.push(idx, idx + 1);
    } else {
      nextOpenEdges.push(idx + 1);
    }
  }

  const nextOpenings: RoomWallOpening[] = [];
  for (const op of room.wallOpenings ?? []) {
    if (op.edgeIndex < edgeIndex) {
      nextOpenings.push({ ...op });
    } else if (op.edgeIndex === edgeIndex) {
      if (op.offsetRatio <= 0.5) {
        nextOpenings.push({
          ...op,
          edgeIndex,
          offsetRatio: Math.max(0.08, Math.min(0.92, op.offsetRatio * 2)),
        });
      } else {
        nextOpenings.push({
          ...op,
          edgeIndex: edgeIndex + 1,
          offsetRatio: Math.max(0.08, Math.min(0.92, (op.offsetRatio - 0.5) * 2)),
        });
      }
    } else {
      nextOpenings.push({ ...op, edgeIndex: op.edgeIndex + 1 });
    }
  }

  return {
    outlinePoints: nextVerts,
    openWallEdges: nextOpenEdges,
    wallOpenings: nextOpenings,
  };
}

/**
 * Deletes a vertex from a polygon room (keeping at least 3 vertices), re-normalizing
 * `(x, y, width, height, outlinePoints)` so dead outer bounds are removed immediately.
 */
export function deleteRoomBoundaryVertex(
  room: Pick<
    FloorRoom,
    'x' | 'y' | 'width' | 'height' | 'outlinePoints' | 'openWallEdges' | 'wallOpenings'
  >,
  vertexIndex: number
): Pick<
  FloorRoom,
  'x' | 'y' | 'width' | 'height' | 'outlinePoints' | 'openWallEdges' | 'wallOpenings'
> | null {
  const verts = getRoomLocalBoundaryVertices(room);
  if (verts.length <= 3 || vertexIndex < 0 || vertexIndex >= verts.length) return null;
  const worldRemaining = verts
    .filter((_, i) => i !== vertexIndex)
    .map((p) => ({ x: room.x + p.x, y: room.y + p.y }));
  const minX = Math.min(...worldRemaining.map((p) => p.x));
  const minY = Math.min(...worldRemaining.map((p) => p.y));
  const maxX = Math.max(...worldRemaining.map((p) => p.x));
  const maxY = Math.max(...worldRemaining.map((p) => p.y));
  const width = Math.max(20, round2(maxX - minX));
  const height = Math.max(20, round2(maxY - minY));
  const nextVerts = worldRemaining.map((p) => ({
    x: round2(p.x - minX),
    y: round2(p.y - minY),
  }));
  const maxEdge = nextVerts.length;
  return {
    x: round2(minX),
    y: round2(minY),
    width,
    height,
    outlinePoints: nextVerts,
    openWallEdges: (room.openWallEdges ?? []).filter((idx) => idx < maxEdge),
    wallOpenings: (room.wallOpenings ?? []).filter((op) => op.edgeIndex < maxEdge),
  };
}
