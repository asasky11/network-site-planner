import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampWindowDragOffset,
  DragOffset,
  RectBounds,
} from '../utils/windowDrag';

export interface UseDraggableWindowOptions {
  /** Constrains dragging to the closest positioned parent (`offsetParent`) instead of the viewport. */
  constrainToParent?: boolean;
  /** Safe pixel padding kept inside the constraining container or viewport. */
  padding?: number;
  /** Optional localStorage key to remember the user's preferred window offset. */
  storageKey?: string;
  /** Reset offset whenever this dependency flips/closes cleanly (optional). */
  resetKey?: string | number | boolean | null;
  /** Re-clamp persistent stored offset whenever modal/panel visibility flips open. */
  activeKey?: string | number | boolean | null;
}

function readStoredOffset(storageKey?: string): DragOffset {
  if (!storageKey || typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { x: 0, y: 0 };
    const parsed = JSON.parse(raw) as Partial<DragOffset>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // Ignore malformed localStorage entries
  }
  return { x: 0, y: 0 };
}

function isInteractiveChild(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, a, input, select, textarea, label, [role="button"], [data-no-drag="true"]'
    )
  );
}

/**
 * Reusable pointer-drag hook for floating detail panels and modal dialogs.
 * Dragging the header translates the window smoothly and clamps within viewport/container bounds.
 */
export function useDraggableWindow(options: UseDraggableWindowOptions = {}) {
  const { constrainToParent = false, padding = 8, storageKey, resetKey, activeKey } = options;

  const windowRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState<DragOffset>(() => readStoredOffset(storageKey));
  const [isDragging, setIsDragging] = useState(false);

  const dragSessionRef = useRef<{
    startPointerX: number;
    startPointerY: number;
    startOffsetX: number;
    startOffsetY: number;
    baseRect: RectBounds;
    containerRect: RectBounds;
  } | null>(null);

  const offsetRef = useRef(offset);
  offsetRef.current = offset;

  const saveStored = useCallback(
    (next: DragOffset) => {
      if (!storageKey || typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [storageKey]
  );

  const getBoundsPair = useCallback(
    (currentOff: DragOffset): { baseRect: RectBounds; containerRect: RectBounds } | null => {
      const el = windowRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const baseRect: RectBounds = {
        left: rect.left - currentOff.x,
        top: rect.top - currentOff.y,
        width: rect.width,
        height: rect.height,
      };

      if (constrainToParent) {
        const parent = el.offsetParent ?? el.parentElement;
        if (parent) {
          const pRect = parent.getBoundingClientRect();
          return {
            baseRect,
            containerRect: {
              left: pRect.left,
              top: pRect.top,
              width: pRect.width,
              height: pRect.height,
            },
          };
        }
      }

      return {
        baseRect,
        containerRect: {
          left: 0,
          top: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        },
      };
    },
    [constrainToParent]
  );

  const clampCurrentOffset = useCallback(() => {
    const curr = offsetRef.current;
    if (curr.x === 0 && curr.y === 0) return;
    const pair = getBoundsPair(curr);
    if (!pair) return;
    const clamped = clampWindowDragOffset(curr, pair.baseRect, pair.containerRect, padding);
    if (clamped.x !== curr.x || clamped.y !== curr.y) {
      setOffset(clamped);
      saveStored(clamped);
    }
  }, [getBoundsPair, padding, saveStored]);

  useEffect(() => {
    if (resetKey !== undefined) {
      setOffset({ x: 0, y: 0 });
    }
  }, [resetKey]);

  useEffect(() => {
    clampCurrentOffset();
    window.addEventListener('resize', clampCurrentOffset);
    return () => window.removeEventListener('resize', clampCurrentOffset);
  }, [clampCurrentOffset]);

  useEffect(() => {
    if (activeKey) {
      clampCurrentOffset();
    }
  }, [activeKey, clampCurrentOffset]);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      const dx = e.clientX - session.startPointerX;
      const dy = e.clientY - session.startPointerY;
      const next = clampWindowDragOffset(
        { x: session.startOffsetX + dx, y: session.startOffsetY + dy },
        session.baseRect,
        session.containerRect,
        padding
      );
      setOffset(next);
    };

    const handlePointerUp = () => {
      dragSessionRef.current = null;
      setIsDragging(false);
      saveStored(offsetRef.current);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDragging, padding, saveStored]);

  const handleHeaderPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      if (isInteractiveChild(e.target)) return;
      const curr = offsetRef.current;
      const pair = getBoundsPair(curr);
      if (!pair) return;
      e.preventDefault();
      dragSessionRef.current = {
        startPointerX: e.clientX,
        startPointerY: e.clientY,
        startOffsetX: curr.x,
        startOffsetY: curr.y,
        baseRect: pair.baseRect,
        containerRect: pair.containerRect,
      };
      setIsDragging(true);
    },
    [getBoundsPair]
  );

  const resetPosition = useCallback(() => {
    const zero = { x: 0, y: 0 };
    setOffset(zero);
    saveStored(zero);
  }, [saveStored]);

  return {
    windowRef,
    offset,
    isDragging,
    isMoved: offset.x !== 0 || offset.y !== 0,
    resetPosition,
    clampCurrentOffset,
    windowStyle: {
      transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
    } as React.CSSProperties,
    dragHandleProps: {
      onPointerDown: handleHeaderPointerDown,
      onDoubleClick: resetPosition,
      style: {
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none',
        userSelect: 'none',
      } as React.CSSProperties,
      title: 'اسحب لتحريك النافذة أو انقر مرتين لاستعادة الموضع الافتراضي',
    },
  };
}
