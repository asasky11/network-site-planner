export interface DragOffset {
  x: number;
  y: number;
}

export interface RectBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Computes safe drag offset limits `[min, max]` for `baseRect` inside `containerRect`
 * so movable cards and floating dialogs stay visibly reachable and within the viewport.
 */
export function computeDragBoundsDelta(
  baseRect: RectBounds,
  containerRect: RectBounds,
  padding = 8
): { minX: number; maxX: number; minY: number; maxY: number } {
  const cRight = containerRect.left + containerRect.width;
  const cBottom = containerRect.top + containerRect.height;

  const rawMinX = containerRect.left + padding - baseRect.left;
  const rawMaxX = cRight - baseRect.width - padding - baseRect.left;

  const rawMinY = containerRect.top + padding - baseRect.top;
  const rawMaxY = cBottom - baseRect.height - padding - baseRect.top;

  const minX = Math.min(rawMinX, rawMaxX);
  const maxX = Math.max(rawMinX, rawMaxX);

  const minY = Math.min(rawMinY, rawMaxY);
  const maxY = Math.max(rawMinY, rawMaxY);

  return { minX, maxX, minY, maxY };
}

/**
 * Clamps a candidate drag offset `{ x, y }` within the computed container bounds.
 */
export function clampWindowDragOffset(
  candidate: DragOffset,
  baseRect: RectBounds,
  containerRect: RectBounds,
  padding = 8
): DragOffset {
  const { minX, maxX, minY, maxY } = computeDragBoundsDelta(baseRect, containerRect, padding);
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, candidate.x))),
    y: Math.round(Math.max(minY, Math.min(maxY, candidate.y))),
  };
}
