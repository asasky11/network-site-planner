import { ElementType, Point } from '../types/network';
import {
  DEFAULT_LABEL_LINE_HEIGHT,
  normalizeTextLineHeight,
} from '../data/deviceCatalog';
import { measureCanvasTextWidth } from './geometry';

export type ResizeHandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface ResizeHandleSpec {
  dir: ResizeHandleDir;
  xFactor: 0 | 0.5 | 1;
  yFactor: 0 | 0.5 | 1;
  cursor: string;
}

export const RESIZE_HANDLES_8: ResizeHandleSpec[] = [
  { dir: 'nw', xFactor: 0, yFactor: 0, cursor: 'nwse-resize' },
  { dir: 'n', xFactor: 0.5, yFactor: 0, cursor: 'ns-resize' },
  { dir: 'ne', xFactor: 1, yFactor: 0, cursor: 'nesw-resize' },
  { dir: 'e', xFactor: 1, yFactor: 0.5, cursor: 'ew-resize' },
  { dir: 'se', xFactor: 1, yFactor: 1, cursor: 'nwse-resize' },
  { dir: 's', xFactor: 0.5, yFactor: 1, cursor: 'ns-resize' },
  { dir: 'sw', xFactor: 0, yFactor: 1, cursor: 'nesw-resize' },
  { dir: 'w', xFactor: 0, yFactor: 0.5, cursor: 'ew-resize' },
];

export interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RotatedCenterBox extends BoxRect {
  rotationDeg: number;
}

/** Computes world coordinates for all 8 perimeter handles around a top-left-anchored rect. */
export function getRectResizeHandles(box: BoxRect) {
  return RESIZE_HANDLES_8.map((spec) => ({
    ...spec,
    x: box.x + box.width * spec.xFactor,
    y: box.y + box.height * spec.yFactor,
  }));
}

/** Computes world coordinates for all 8 perimeter handles around a rotated center-anchored box. */
export function getCenterBoxResizeHandles(box: RotatedCenterBox) {
  const rad = ((box.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return RESIZE_HANDLES_8.map((spec) => {
    const lx = (spec.xFactor - 0.5) * box.width;
    const ly = (spec.yFactor - 0.5) * box.height;
    return {
      ...spec,
      x: box.x + lx * cos - ly * sin,
      y: box.y + lx * sin + ly * cos,
    };
  });
}

/** Resizes a top-left-anchored rectangle from any of the 8 directions while keeping the opposite edge anchored. */
export function computeResizedBox(
  start: BoxRect,
  dir: ResizeHandleDir,
  pointerWorld: { x: number; y: number },
  minW = 60,
  minH = 60
): BoxRect {
  let left = start.x;
  let right = start.x + start.width;
  let top = start.y;
  let bottom = start.y + start.height;

  if (dir === 'nw' || dir === 'w' || dir === 'sw') {
    left = Math.min(right - minW, pointerWorld.x);
  }
  if (dir === 'ne' || dir === 'e' || dir === 'se') {
    right = Math.max(left + minW, pointerWorld.x);
  }
  if (dir === 'nw' || dir === 'n' || dir === 'ne') {
    top = Math.min(bottom - minH, pointerWorld.y);
  }
  if (dir === 'sw' || dir === 's' || dir === 'se') {
    bottom = Math.max(top + minH, pointerWorld.y);
  }

  return {
    x: left,
    y: top,
    width: Math.max(minW, right - left),
    height: Math.max(minH, bottom - top),
  };
}

/** Resizes a center-anchored rotated box (desk) from any of the 8 handles cleanly. */
export function computeResizedCenterBox(
  start: RotatedCenterBox,
  dir: ResizeHandleDir,
  pointerWorld: { x: number; y: number },
  minW = 28,
  minH = 18
): BoxRect {
  const rad = ((start.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // Project pointer delta into start-box local rotated axes
  const wx = pointerWorld.x - start.x;
  const wy = pointerWorld.y - start.y;
  const localX = wx * cos + wy * sin;
  const localY = -wx * sin + wy * cos;

  let left = -start.width / 2;
  let right = start.width / 2;
  let top = -start.height / 2;
  let bottom = start.height / 2;

  if (dir === 'nw' || dir === 'w' || dir === 'sw') {
    left = Math.min(right - minW, localX);
  }
  if (dir === 'ne' || dir === 'e' || dir === 'se') {
    right = Math.max(left + minW, localX);
  }
  if (dir === 'nw' || dir === 'n' || dir === 'ne') {
    top = Math.min(bottom - minH, localY);
  }
  if (dir === 'sw' || dir === 's' || dir === 'se') {
    bottom = Math.max(top + minH, localY);
  }

  const newW = Math.max(minW, right - left);
  const newH = Math.max(minH, bottom - top);
  const centerShiftLocalX = (left + right) / 2;
  const centerShiftLocalY = (top + bottom) / 2;

  return {
    x: start.x + centerShiftLocalX * cos - centerShiftLocalY * sin,
    y: start.y + centerShiftLocalX * sin + centerShiftLocalY * cos,
    width: newW,
    height: newH,
  };
}

export const DEFAULT_ELEMENT_SCALE = 0.3;
export const MIN_ELEMENT_SCALE = 0.2;
export const MAX_ELEMENT_SCALE = 3.0;
export const ZOOM_DETAIL_THRESHOLD = 1.35;

export interface ElementDisplayMode {
  scale: number;
  visualScale: number;
  renderAsDot: boolean;
  dotRadius: number;
  hitRadius: number;
}

/**
 * Resolves how a placed network node appears on the 2D CAD floorplan:
 * - Default scale is 30% (0.3), rendering as a clean map point dot at normal overview zoom
 *   (realistic hardware graphics are reserved exclusively for the 2.5D Isometric view).
 * - Expands into crisp CAD vector symbol when clicked/selected or zoomed in (>= 1.35).
 */
export function resolveElementDisplayMode(params: {
  scale?: number;
  stageScale: number;
  isSelected: boolean;
  isHighlighted?: boolean;
  elementType?: ElementType;
}): ElementDisplayMode {
  const scale = params.scale ?? DEFAULT_ELEMENT_SCALE;
  const isZoomedIn = params.stageScale >= ZOOM_DETAIL_THRESHOLD;
  const showFullSymbol =
    isZoomedIn || params.isSelected || Boolean(params.isHighlighted) || scale >= 0.55;
  const visualScale =
    params.isSelected && !isZoomedIn && scale < 0.72 ? 0.72 : scale;
  const dotRadius = Math.max(4.5, Math.min(8, 16 * scale));
  const hitRadius = Math.max(13, 22 * visualScale);
  return {
    scale,
    visualScale,
    renderAsDot: !showFullSymbol,
    dotRadius,
    hitRadius,
  };
}

export interface ResizeHandleMetrics {
  size: number;
  strokeWidth: number;
  frameStrokeWidth: number;
  dash: number[];
  filterCornersOnly: boolean;
}

/**
 * Computes sleek zoom-compensated handle and frame dimensions so resize grips remain crisp
 * without obscuring small components such as 30% points or compact building symbols.
 */
export function getResizeHandleMetrics(
  stageScale: number,
  boxWidth: number,
  boxHeight: number
): ResizeHandleMetrics {
  const safeZoom = Math.max(0.25, stageScale || 1);
  const minDim = Math.max(8, Math.min(boxWidth, boxHeight));
  const targetWorld = 5.5 / safeZoom;
  const maxForBox = Math.max(2.6 / safeZoom, minDim * 0.22);
  const size = Number(Math.max(2.8 / safeZoom, Math.min(targetWorld, maxForBox)).toFixed(2));
  const strokeWidth = Number((1 / safeZoom).toFixed(2));
  const frameStrokeWidth = Number((0.9 / safeZoom).toFixed(2));
  const dashLen = Number((3.5 / safeZoom).toFixed(2));
  return {
    size,
    strokeWidth,
    frameStrokeWidth,
    dash: [dashLen, Number((dashLen * 0.7).toFixed(2))],
    filterCornersOnly: minDim < 42,
  };
}

/** Computes clamped uniform scale factor (0.2 - 3.0) for a center-anchored rotated network symbol. */
export function computeElementScaleFromHandle(
  center: { x: number; y: number },
  dir: ResizeHandleDir,
  pointerWorld: { x: number; y: number },
  baseHalfSize = 24,
  rotationDeg = 0
): number {
  const rad = ((rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const wx = pointerWorld.x - center.x;
  const wy = pointerWorld.y - center.y;
  const dx = Math.abs(wx * cos + wy * sin);
  const dy = Math.abs(-wx * sin + wy * cos);

  let targetHalf = baseHalfSize;
  if (dir === 'e' || dir === 'w') {
    targetHalf = dx;
  } else if (dir === 'n' || dir === 's') {
    targetHalf = dy;
  } else {
    targetHalf = Math.max(dx, dy);
  }

  const rawScale = targetHalf / baseHalfSize;
  return Number(Math.max(MIN_ELEMENT_SCALE, Math.min(MAX_ELEMENT_SCALE, rawScale)).toFixed(2));
}

export interface RotationHandleGeometry {
  topX: number;
  topY: number;
  knobX: number;
  knobY: number;
}

/**
 * Computes the world-space stem anchor (top-center edge) and circular rotation grip coordinates
 * extending above a center-anchored bounding box rotated by `rotationDeg`.
 */
export function getRotationHandlePoint(
  center: { x: number; y: number },
  boxHeight: number,
  rotationDeg = 0,
  stemGap = 18
): RotationHandleGeometry {
  const halfH = Math.max(4, boxHeight / 2);
  const rad = ((rotationDeg ?? 0) * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  return {
    topX: center.x + halfH * sin,
    topY: center.y - halfH * cos,
    knobX: center.x + (halfH + stemGap) * sin,
    knobY: center.y - (halfH + stemGap) * cos,
  };
}

/**
 * Computes clockwise rotation angle in degrees [0, 359] around `center` where top `(0, -1)` is 0 deg.
 * Soft-snaps within 3 deg of cardinal orthogonal angles (0, 90, 180, 270) unless `snapStepDeg > 1`.
 */
export function computeRotationDegFromPointer(
  center: { x: number; y: number },
  pointerWorld: { x: number; y: number },
  snapStepDeg = 0
): number {
  const dx = pointerWorld.x - center.x;
  const dy = pointerWorld.y - center.y;
  if (Math.hypot(dx, dy) < 1) return 0;
  let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  if (snapStepDeg > 1) {
    deg = Math.round(deg / snapStepDeg) * snapStepDeg;
  } else {
    const nearestCardinal = Math.round(deg / 90) * 90;
    if (Math.abs(deg - nearestCardinal) <= 3) {
      deg = nearestCardinal;
    }
  }
  return ((Math.round(deg) % 360) + 360) % 360;
}

export interface RoomLabelLayoutInput {
  roomWidth: number;
  roomHeight: number;
  title: string;
  subtitle: string;
  offsetX?: number;
  offsetY?: number;
  fontSize?: number;
  lineHeight?: number;
  orientation?: 'horizontal' | 'vertical';
  padding?: number;
}

export interface RoomLabelLayoutResult {
  isVertical: boolean;
  rotationDeg: number;
  fontSize: number;
  subFontSize: number;
  lineHeight: number;
  titleBlockH: number;
  subtitleGap: number;
  localW: number;
  localH: number;
  visualW: number;
  visualH: number;
  defaultCx: number;
  defaultCy: number;
  minCx: number;
  maxCx: number;
  minCy: number;
  maxCy: number;
  cx: number;
  cy: number;
}

export function clampCenterCoord(val: number, min: number, max: number, fallbackCenter: number): number {
  if (min > max) return fallbackCenter;
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes room label dimensions, rotation, default anchor, and strict inner-frame bounds
 * so both horizontal and vertical labels remain inside the room border with clean line spacing.
 */
export function computeRoomLabelLayout({
  roomWidth,
  roomHeight,
  title,
  subtitle,
  offsetX = 0,
  offsetY = 0,
  fontSize = 13,
  lineHeight: rawLineHeight,
  orientation = 'horizontal',
  padding = 6,
}: RoomLabelLayoutInput): RoomLabelLayoutResult {
  const isVertical = orientation === 'vertical';
  const hasSubtitle = Boolean(subtitle && subtitle.trim().length > 0);
  const lineHeight = normalizeTextLineHeight(rawLineHeight, DEFAULT_LABEL_LINE_HEIGHT);
  const subFontSize = Math.max(8, Math.round(fontSize * 0.8));
  const titleParagraphs = String(title || '').split(/\r?\n/);
  const maxParaEstPx = titleParagraphs.reduce(
    (max, p) => Math.max(max, measureCanvasTextWidth(p, fontSize, undefined, 'bold') + 20),
    20
  );
  const subEstPx = hasSubtitle
    ? measureCanvasTextWidth(subtitle, subFontSize, undefined, 'normal') + 16
    : 0;
  const maxSpanAllowed = Math.max(36, (isVertical ? roomHeight : roomWidth) - padding * 2);

  const rawTitleW = Math.max(maxParaEstPx, subEstPx);
  const localW = Math.min(maxSpanAllowed, Math.max(56, Math.ceil(rawTitleW)));

  // Estimate wrapped line count per explicit paragraph so tall Arabic glyphs never collide vertically
  const usableTitleW = Math.max(24, localW - 6);
  const estimatedTitleLines = Math.min(
    4,
    Math.max(
      1,
      titleParagraphs.reduce((sum, p) => {
        const pw = measureCanvasTextWidth(p, fontSize, undefined, 'bold') + 6;
        return sum + Math.max(1, Math.ceil(pw / usableTitleW));
      }, 0)
    )
  );
  const titleBlockH = Math.ceil(estimatedTitleLines * fontSize * lineHeight);
  const subtitleH = hasSubtitle ? Math.ceil(subFontSize * 1.45) : 0;
  const subtitleGap = hasSubtitle ? Math.max(4, Math.round(fontSize * 0.35)) : 0;
  const localH = hasSubtitle
    ? titleBlockH + subtitleGap + subtitleH + 8
    : titleBlockH + 8;

  const visualW = isVertical ? localH : localW;
  const visualH = isVertical ? localW : localH;

  const defaultCx = roomWidth / 2;
  const defaultCy = isVertical
    ? roomHeight / 2
    : Math.min(roomHeight / 2, padding + visualH / 2);

  const minCx = padding + visualW / 2;
  const maxCx = roomWidth - padding - visualW / 2;
  const minCy = padding + visualH / 2;
  const maxCy = roomHeight - padding - visualH / 2;

  const cx = clampCenterCoord(defaultCx + offsetX, minCx, maxCx, roomWidth / 2);
  const cy = clampCenterCoord(defaultCy + offsetY, minCy, maxCy, roomHeight / 2);

  return {
    isVertical,
    rotationDeg: isVertical ? -90 : 0,
    fontSize,
    subFontSize,
    lineHeight,
    titleBlockH,
    subtitleGap,
    localW,
    localH,
    visualW,
    visualH,
    defaultCx,
    defaultCy,
    minCx,
    maxCx,
    minCy,
    maxCy,
    cx,
    cy,
  };
}

export interface PolygonRoomHandle {
  id: string;
  kind: 'vertex' | 'edge';
  index: number;
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical' | 'diagonal' | 'corner';
  cursor: string;
}

export interface NormalizedPolygonRoomGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  outlinePoints: Point[];
}

/**
 * Generates transform/resize handles strictly ON the actual vertices and edge midpoints
 * of a merged polygon room (`outlinePoints`) so handles NEVER float in empty bounding-box space!
 */
export function getPolygonRoomHandles(room: {
  x: number;
  y: number;
  width: number;
  height: number;
  outlinePoints: readonly Point[];
}): PolygonRoomHandle[] {
  const pts = room.outlinePoints;
  const n = pts.length;
  if (n < 3) return [];

  const handles: PolygonRoomHandle[] = [];

  // 1. Edge midpoint handles for pushing/pulling each actual polygon wall segment
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 16) continue;
    const isHoriz = Math.abs(dy) <= 1.5;
    const isVert = Math.abs(dx) <= 1.5;
    const orientation = isHoriz ? 'horizontal' : isVert ? 'vertical' : 'diagonal';
    const cursor = isHoriz ? 'ns-resize' : isVert ? 'ew-resize' : 'move';
    handles.push({
      id: `edge-${i}`,
      kind: 'edge',
      index: i,
      x: Number((room.x + (a.x + b.x) / 2).toFixed(2)),
      y: Number((room.y + (a.y + b.y) / 2).toFixed(2)),
      orientation,
      cursor,
    });
  }

  // 2. Corner vertex handles strictly on every actual vertex of the merged shape
  for (let i = 0; i < n; i += 1) {
    const pt = pts[i];
    handles.push({
      id: `vertex-${i}`,
      kind: 'vertex',
      index: i,
      x: Number((room.x + pt.x).toFixed(2)),
      y: Number((room.y + pt.y).toFixed(2)),
      orientation: 'corner',
      cursor: 'move',
    });
  }

  return handles;
}

function normalizePolygonWorldPoints(
  worldPoints: readonly Point[],
  minSpanPx = 30
): NormalizedPolygonRoomGeometry | null {
  if (worldPoints.length < 3) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of worldPoints) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < minSpanPx || height < minSpanPx) {
    return null;
  }
  return {
    x: Number(minX.toFixed(1)),
    y: Number(minY.toFixed(1)),
    width: Number(width.toFixed(1)),
    height: Number(height.toFixed(1)),
    outlinePoints: worldPoints.map((pt) => ({
      x: Number((pt.x - minX).toFixed(1)),
      y: Number((pt.y - minY).toFixed(1)),
    })),
  };
}

/**
 * Slides a single edge segment (`edgeIndex` -> `(edgeIndex + 1) % n`) of a merged polygon room
 * cleanly along its normal (keeping orthogonal edges crisp) and re-normalizes bounding box & outline.
 */
export function computePolygonEdgeDrag(
  startRoom: { x: number; y: number; width: number; height: number; outlinePoints: readonly Point[] },
  edgeIndex: number,
  pointerWorld: Point,
  minSpanPx = 30
): NormalizedPolygonRoomGeometry {
  const pts = startRoom.outlinePoints;
  const n = pts.length;
  const fallback: NormalizedPolygonRoomGeometry = {
    x: startRoom.x,
    y: startRoom.y,
    width: startRoom.width,
    height: startRoom.height,
    outlinePoints: pts.map((p) => ({ ...p })),
  };
  if (n < 3 || edgeIndex < 0 || edgeIndex >= n) return fallback;

  const worldPts = pts.map((p) => ({ x: startRoom.x + p.x, y: startRoom.y + p.y }));
  const i = edgeIndex;
  const j = (edgeIndex + 1) % n;
  const a = worldPts[i];
  const b = worldPts[j];

  if (Math.abs(b.y - a.y) <= 1.5) {
    // Horizontal edge: slide both endpoints vertically together
    a.y = pointerWorld.y;
    b.y = pointerWorld.y;
  } else if (Math.abs(b.x - a.x) <= 1.5) {
    // Vertical edge: slide both endpoints horizontally together
    a.x = pointerWorld.x;
    b.x = pointerWorld.x;
  } else {
    // Diagonal edge: translate edge midpoint to pointer
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dx = pointerWorld.x - midX;
    const dy = pointerWorld.y - midY;
    a.x += dx;
    a.y += dy;
    b.x += dx;
    b.y += dy;
  }

  return normalizePolygonWorldPoints(worldPts, minSpanPx) ?? fallback;
}

/**
 * Moves a single vertex (`vertexIndex`) of a merged polygon room directly to `pointerWorld`
 * and re-normalizes `(x, y, width, height, outlinePoints)`.
 */
export function computePolygonVertexDrag(
  startRoom: { x: number; y: number; width: number; height: number; outlinePoints: readonly Point[] },
  vertexIndex: number,
  pointerWorld: Point,
  minSpanPx = 30
): NormalizedPolygonRoomGeometry {
  const pts = startRoom.outlinePoints;
  const n = pts.length;
  const fallback: NormalizedPolygonRoomGeometry = {
    x: startRoom.x,
    y: startRoom.y,
    width: startRoom.width,
    height: startRoom.height,
    outlinePoints: pts.map((p) => ({ ...p })),
  };
  if (n < 3 || vertexIndex < 0 || vertexIndex >= n) return fallback;

  const worldPts = pts.map((p) => ({ x: startRoom.x + p.x, y: startRoom.y + p.y }));
  worldPts[vertexIndex] = { x: pointerWorld.x, y: pointerWorld.y };
  return normalizePolygonWorldPoints(worldPts, minSpanPx) ?? fallback;
}
