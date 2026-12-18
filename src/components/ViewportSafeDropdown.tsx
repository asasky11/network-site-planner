import React, { useLayoutEffect, useRef } from 'react';
import { computeViewportSafeMenuPosition } from '../utils/viewportMenu';

interface ViewportSafeDropdownProps {
  preferredAlign?: 'right' | 'left';
  className?: string;
  children: React.ReactNode;
}

const BASE_MENU_STYLE: React.CSSProperties = {
  position: 'fixed',
  overflowY: 'auto',
  zIndex: 60,
};

/**
 * Renders a dropdown menu using `position: fixed` anchored cleanly to its parent trigger wrapper,
 * clamping horizontally and vertically inside the visible browser viewport with automatic scroll
 * when the menu is taller than available screen height.
 *
 * Positions directly via imperative DOM styles inside `useLayoutEffect` so menus open on the
 * very first frame with zero secondary React re-render or flash.
 */
export const ViewportSafeDropdown: React.FC<ViewportSafeDropdownProps> = ({
  preferredAlign = 'right',
  className = '',
  children,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let rafId: number | null = null;

    const updatePosition = () => {
      const menuEl = menuRef.current;
      const anchorEl = menuEl?.parentElement;
      if (!menuEl || !anchorEl) return;

      const triggerRect = anchorEl.getBoundingClientRect();
      const menuWidth = menuEl.offsetWidth || menuEl.getBoundingClientRect().width || 260;
      const menuHeight = menuEl.scrollHeight || menuEl.offsetHeight || 300;
      const next = computeViewportSafeMenuPosition({
        triggerRect,
        menuWidth,
        menuHeight,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredAlign,
        margin: 8,
        gap: 6,
      });

      const leftPx = `${next.left}px`;
      const topPx = `${next.top}px`;
      const maxHeightPx = `${next.maxHeight}px`;
      const maxWidthPx = `${next.maxWidth}px`;
      if (menuEl.style.left !== leftPx) menuEl.style.left = leftPx;
      if (menuEl.style.top !== topPx) menuEl.style.top = topPx;
      if (menuEl.style.maxHeight !== maxHeightPx) menuEl.style.maxHeight = maxHeightPx;
      if (menuEl.style.maxWidth !== maxWidthPx) menuEl.style.maxWidth = maxWidthPx;
    };

    const scheduleUpdate = (ev?: Event) => {
      // Ignore scrolling inside the dropdown menu itself or unrelated scrollable panes
      if (ev && ev.type === 'scroll') {
        const target = ev.target as Node | null;
        if (target && menuRef.current && menuRef.current.contains(target)) {
          return;
        }
      }
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updatePosition();
      });
    };

    updatePosition();
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('scroll', scheduleUpdate, { passive: true, capture: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [preferredAlign]);

  return (
    <div
      ref={menuRef}
      role="menu"
      style={BASE_MENU_STYLE}
      className={`rounded-xl border border-slate-300 bg-white shadow-xl text-xs ${className}`}
    >
      {children}
    </div>
  );
};
