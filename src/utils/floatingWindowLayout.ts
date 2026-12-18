export type FloatingCorner = 'bottom-right' | 'top-right' | 'bottom-left' | 'top-left';

export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SafeDockLayoutInput {
  containerWidth: number;
  containerHeight: number;
  cardWidth: number;
  cardHeight: number;
  topInset?: number;
  bottomInset?: number;
  leftInset?: number;
  rightInset?: number;
  gap?: number;
  avoidRects?: readonly ViewportRect[];
  preferredCorner?: FloatingCorner;
}

export interface SafeDockPlacement {
  corner: FloatingCorner;
  x: number;
  y: number;
  maxHeight: number;
  overlapAreaPx2: number;
}

export function computeRectIntersectionArea(a: ViewportRect, b: ViewportRect): number {
  const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return ox * oy;
}

/**
 * Picks a safe, non-overlapping corner inside `[leftInset, containerWidth - rightInset] x
 * [topInset, containerHeight - bottomInset]` for a floating inspector/details window so that:
 * 1. It NEVER overlaps the top HUD bar or bottom controls/dock.
 * 2. When the user selects an object/room to work on or edit, it automatically avoids covering
 *    the selected work target (`avoidRects`) and any other floating HUD box!
 */
export function pickNonOverlappingDockCorner(input: SafeDockLayoutInput): SafeDockPlacement {
  const gap = Math.max(4, input.gap ?? 12);
  const cw = Math.max(240, input.containerWidth);
  const ch = Math.max(200, input.containerHeight);

  const topInset = Math.max(gap, input.topInset ?? gap);
  const bottomInset = Math.max(gap, input.bottomInset ?? gap);
  const leftInset = Math.max(gap, input.leftInset ?? gap);
  const rightInset = Math.max(gap, input.rightInset ?? gap);

  const safeW = Math.max(180, cw - leftInset - rightInset);
  const safeH = Math.max(120, ch - topInset - bottomInset);
  const cardW = Math.min(Math.max(160, input.cardWidth), safeW);
  const cardH = Math.min(Math.max(100, input.cardHeight), safeH);

  const rightX = Math.max(leftInset, cw - rightInset - cardW);
  const leftX = leftInset;
  const bottomY = Math.max(topInset, ch - bottomInset - cardH);
  const topY = topInset;

  const preferred = input.preferredCorner ?? 'bottom-right';
  const defaultOrder: FloatingCorner[] = ['bottom-right', 'top-right', 'bottom-left', 'top-left'];
  const orderedCorners: FloatingCorner[] = [
    preferred,
    ...defaultOrder.filter((c) => c !== preferred),
  ];

  const coordsForCorner = (corner: FloatingCorner): { x: number; y: number } => {
    switch (corner) {
      case 'bottom-right':
        return { x: rightX, y: bottomY };
      case 'top-right':
        return { x: rightX, y: topY };
      case 'bottom-left':
        return { x: leftX, y: bottomY };
      case 'top-left':
        return { x: leftX, y: topY };
    }
  };

  const avoidRects = (input.avoidRects ?? []).filter(
    (r) => Number.isFinite(r.x) && Number.isFinite(r.y) && r.width > 0 && r.height > 0
  );

  let best: SafeDockPlacement | null = null;

  for (const corner of orderedCorners) {
    const pos = coordsForCorner(corner);
    const candidateRect: ViewportRect = {
      x: pos.x,
      y: pos.y,
      width: cardW,
      height: cardH,
    };

    let overlapArea = 0;
    for (const avoid of avoidRects) {
      overlapArea += computeRectIntersectionArea(candidateRect, avoid);
    }

    if (!best || overlapArea < best.overlapAreaPx2 - 1) {
      best = {
        corner,
        x: Math.round(pos.x),
        y: Math.round(pos.y),
        maxHeight: Math.round(safeH),
        overlapAreaPx2: overlapArea,
      };
      if (overlapArea === 0 && corner === preferred) {
        break;
      }
    }
  }

  return (
    best ?? {
      corner: preferred,
      x: Math.round(rightX),
      y: Math.round(bottomY),
      maxHeight: Math.round(safeH),
      overlapAreaPx2: 0,
    }
  );
}

/**
 * Clamps a user-dragged floating window offset strictly inside the safe inner viewport region
 * so dragged windows never cover the top toolbar/HUD or bottom dock.
 */
export function clampFloatingWindowToSafeArea(params: {
  baseX: number;
  baseY: number;
  dx: number;
  dy: number;
  cardWidth: number;
  cardHeight: number;
  containerWidth: number;
  containerHeight: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
}): { x: number; y: number } {
  const minX = params.leftInset;
  const maxX = Math.max(minX, params.containerWidth - params.rightInset - params.cardWidth);
  const minY = params.topInset;
  const maxY = Math.max(minY, params.containerHeight - params.bottomInset - params.cardHeight);

  const clampedAbsX = Math.max(minX, Math.min(maxX, params.baseX + params.dx));
  const clampedAbsY = Math.max(minY, Math.min(maxY, params.baseY + params.dy));

  return {
    x: Math.round(clampedAbsX - params.baseX),
    y: Math.round(clampedAbsY - params.baseY),
  };
}
