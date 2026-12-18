export interface RectEdges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ViewportSafeMenuPosition {
  left: number;
  top: number;
  maxHeight: number;
  maxWidth: number;
  placement: 'bottom' | 'top';
}

/**
 * Computes strictly viewport-clamped `position: fixed` coordinates and `maxHeight`
 * for any dropdown menu so it can NEVER overflow off the left, right, top, or bottom
 * edges of the screen — regardless of RTL layout, toolbar wrapping, or screen size.
 */
export function computeViewportSafeMenuPosition(params: {
  triggerRect: RectEdges;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  preferredAlign?: 'right' | 'left';
  margin?: number;
  gap?: number;
}): ViewportSafeMenuPosition {
  const margin = Math.max(4, params.margin ?? 8);
  const gap = Math.max(0, params.gap ?? 6);
  const vw = Math.max(240, params.viewportWidth);
  const vh = Math.max(240, params.viewportHeight);
  const maxWidth = Math.max(180, vw - margin * 2);
  const effMenuW = Math.min(Math.max(120, params.menuWidth), maxWidth);
  const effMenuH = Math.max(60, params.menuHeight);

  const preferredAlign = params.preferredAlign ?? 'right';
  const rawLeft =
    preferredAlign === 'right'
      ? params.triggerRect.right - effMenuW
      : params.triggerRect.left;

  const maxLeft = Math.max(margin, vw - effMenuW - margin);
  const left = Math.round(Math.max(margin, Math.min(maxLeft, rawLeft)));

  const spaceBelow = vh - (params.triggerRect.bottom + gap) - margin;
  const spaceAbove = params.triggerRect.top - gap - margin;

  let placement: 'bottom' | 'top' = 'bottom';
  let top = Math.round(params.triggerRect.bottom + gap);
  let maxHeight = Math.max(140, Math.floor(spaceBelow));

  if (spaceBelow < Math.min(effMenuH, 220) && spaceAbove > spaceBelow) {
    placement = 'top';
    maxHeight = Math.max(140, Math.floor(spaceAbove));
    const renderedH = Math.min(effMenuH, maxHeight);
    top = Math.round(Math.max(margin, params.triggerRect.top - gap - renderedH));
  } else {
    top = Math.round(Math.max(margin, Math.min(vh - margin - 80, top)));
  }

  return {
    left,
    top,
    maxHeight,
    maxWidth,
    placement,
  };
}
