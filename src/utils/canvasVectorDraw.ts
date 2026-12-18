import { getCableTypeSpec } from '../data/fiberCatalog';
import {
  DEFAULT_ANNOTATION_LINE_HEIGHT,
  DEFAULT_CANVAS_FONT,
  DEFAULT_LABEL_LINE_HEIGHT,
  normalizeTextLineHeight,
} from '../data/deviceCatalog';
import { BuildingSymbol, CanvasAnnotation, NetworkElement } from '../types/network';
import {
  computeTextPillSize,
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  hasArabicCharacters,
} from './geometry';
import { resolveHardwareVisualKind } from './hardwareVisuals';
import { resolveRackMountType } from './rackPower';
import {
  formatStairSpanBadge,
  getStairFloorsSpan,
  getStairTravelDirection,
  getStairTurnDirection,
  isStairEnclosed,
} from './staircase';
import { buildGypsumDividerGeometry, resolveGypsumConfig } from './gypsumPartition';

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const safeR = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + safeR, y);
  ctx.lineTo(x + w - safeR, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + safeR);
  ctx.lineTo(x + w, y + h - safeR);
  ctx.quadraticCurveTo(x + w, y + h, x + w - safeR, y + h);
  ctx.lineTo(x + safeR, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - safeR);
  ctx.lineTo(x, y + safeR);
  ctx.quadraticCurveTo(x, y, x + safeR, y);
  ctx.closePath();
}

export function drawTextPillBadge(
  ctx: CanvasRenderingContext2D,
  opts: {
    text: string;
    x: number;
    y: number;
    fontSize?: number;
    fontFamily?: string;
    lineHeight?: number;
    vertical?: boolean;
    fill?: string;
    border?: string;
    textColor?: string;
    cornerRadius?: number;
    minWidth?: number;
    padX?: number;
  }
): void {
  const fontSize = opts.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
  const fontFamily = opts.fontFamily ?? DEFAULT_CANVAS_FONT;
  const lineHeight = normalizeTextLineHeight(opts.lineHeight, DEFAULT_LABEL_LINE_HEIGHT);
  const { width, height } = computeTextPillSize(
    opts.text,
    fontSize,
    fontFamily,
    'bold',
    opts.minWidth ?? 42,
    opts.padX ?? 16,
    lineHeight
  );

  ctx.save();
  ctx.translate(opts.x, opts.y);
  if (opts.vertical) {
    ctx.rotate(-Math.PI / 2);
  }

  const isTransparent = !opts.fill || opts.fill === 'transparent';
  const effectiveRadius = opts.cornerRadius ?? Math.max(2, Math.min(4.5, fontSize * 0.45));
  if (!isTransparent) {
    drawRoundedRectPath(ctx, -width / 2, -height / 2, width, height, effectiveRadius);
    ctx.fillStyle = opts.fill!;
    ctx.fill();
    if (opts.border && opts.border !== 'transparent') {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = Math.max(0.65, Math.min(1, fontSize / 9));
      ctx.stroke();
    }
  }

  ctx.font = `bold ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = hasArabicCharacters(opts.text) ? 'rtl' : 'ltr';
  const textLines = String(opts.text || '').split(/\r?\n/);
  const lineStep = fontSize * lineHeight;
  const startY = -((textLines.length - 1) * lineStep) / 2 + 0.4;
  const haloWidth = Math.max(1.2, Math.min(3.5, fontSize * 0.36));
  textLines.forEach((line, idx) => {
    const ly = startY + idx * lineStep;
    if (isTransparent) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = haloWidth;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.strokeText(line, 0, ly);
    }
    ctx.fillStyle = opts.textColor ?? '#000000';
    ctx.fillText(line, 0, ly);
  });
  ctx.restore();
}

export function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  const clean = (rawText || '').trim();
  if (!clean) return ['—'];
  const paragraphs = clean.split(/\n+/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else if (!current) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth - 6 && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        lines.push(current);
        current = word;
      }
      if (maxLines && lines.length >= maxLines) break;
    }

    if (current && (!maxLines || lines.length < maxLines)) {
      lines.push(current);
    }
    if (maxLines && lines.length >= maxLines) break;
  }

  if (maxLines && lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  return lines.length > 0 ? lines : ['—'];
}

/**
 * Draws full CAD vector graphics for every NetworkElement type matching Konva canvas shapes.
 * Guarantees crisp full icon detail in print/PDF exports even when element scale is 0.3.
 */
export function drawNetworkElementVector(
  ctx: CanvasRenderingContext2D,
  el: NetworkElement,
  hasPoeAlert: boolean,
  minPrintScale = 0.56
): void {
  const sc = Math.max(minPrintScale, el.scale ?? 0.3);
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(((el.rotationDeg ?? 0) * Math.PI) / 180);
  ctx.scale(sc, sc);

  const renderKind = resolveHardwareVisualKind(el) ?? el.type;

  switch (renderKind) {
    case 'rack': {
      const isWallMount = resolveRackMountType(el) === 'wall_mounted';
      if (isWallMount) {
        drawRoundedRectPath(ctx, -21, -16, 42, 4.5, 1.5);
        ctx.fillStyle = '#64748b';
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.stroke();

        drawRoundedRectPath(ctx, -17, -12, 34, 28, 5);
        ctx.fillStyle = '#f1f5f9';
        ctx.fill();
        ctx.strokeStyle = '#0f766e';
        ctx.lineWidth = 2;
        ctx.stroke();

        [
          { y: -8, h: 5, color: '#0f766e' },
          { y: -1, h: 5, color: '#14b8a6' },
          { y: 6, h: 3, color: '#d97706' },
        ].forEach((u) => {
          drawRoundedRectPath(ctx, -12, u.y, 24, u.h, 1.5);
          ctx.fillStyle = u.color;
          ctx.fill();
        });

        ctx.fillStyle = '#115e59';
        ctx.font = 'bold 5.8px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`جداري ${el.rackUnits ?? 12}U`, 0, 12.5);
      } else {
        // Floor-standing cabinet feet
        drawRoundedRectPath(ctx, -17, 20, 8, 4, 1);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        drawRoundedRectPath(ctx, 9, 20, 8, 4, 1);
        ctx.fillStyle = '#1e293b';
        ctx.fill();

        drawRoundedRectPath(ctx, -20, -23, 40, 44, 5);
        ctx.fillStyle = '#eef2ff';
        ctx.fill();
        ctx.strokeStyle = '#3730a3';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        drawRoundedRectPath(ctx, -15, -18, 30, 30, 2.5);
        ctx.fillStyle = '#e0e7ff';
        ctx.fill();
        ctx.strokeStyle = '#6366f1';
        ctx.lineWidth = 1;
        ctx.stroke();

        [
          { y: -15, h: 5, color: '#4338ca' },
          { y: -8, h: 5, color: '#4f46e5' },
          { y: -1, h: 7, color: '#0e7490' },
          { y: 8, h: 3, color: '#d97706' },
        ].forEach((u) => {
          drawRoundedRectPath(ctx, -12, u.y, 24, u.h, 1.5);
          ctx.fillStyle = u.color;
          ctx.fill();
        });

        ctx.fillStyle = '#1e1b4b';
        ctx.font = 'bold 6.2px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`دولاب ${el.rackUnits ?? 42}U`, 0, 16);
      }
      break;
    }

    case 'switch': {
      drawRoundedRectPath(ctx, -22, -15, 44, 30, 6);
      ctx.fillStyle = hasPoeAlert ? '#fef2f2' : '#f0f9ff';
      ctx.fill();
      ctx.strokeStyle = hasPoeAlert ? '#dc2626' : '#0369a1';
      ctx.lineWidth = 2;
      ctx.stroke();

      [-14, -7, 0, 7, 14].forEach((px) => {
        drawRoundedRectPath(ctx, px - 2, -3, 4, 10, 1);
        ctx.fillStyle = hasPoeAlert ? '#dc2626' : '#0284c7';
        ctx.fill();
      });

      ctx.fillStyle = hasPoeAlert ? '#991b1b' : '#000000';
      ctx.font = 'bold 7.5px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      ctx.fillText(el.isPoe ? `${el.ports ?? 24}P PoE` : `${el.ports ?? 24}P`, 0, -9);
      break;
    }

    case 'server': {
      drawRoundedRectPath(ctx, -20, -16, 40, 32, 6);
      ctx.fillStyle = '#ecfeff';
      ctx.fill();
      ctx.strokeStyle = '#0e7490';
      ctx.lineWidth = 2;
      ctx.stroke();

      drawRoundedRectPath(ctx, -14, -9, 28, 6, 1.5);
      ctx.fillStyle = '#0891b2';
      ctx.fill();

      drawRoundedRectPath(ctx, -14, 1, 28, 6, 1.5);
      ctx.fillStyle = '#06b6d4';
      ctx.fill();

      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(10, -6, 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(10, 4, 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0e7490';
      ctx.font = 'bold 7px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      ctx.fillText(`${el.serverUnits ?? 2}U`, 0, 12);
      break;
    }

    case 'wallJack': {
      drawRoundedRectPath(ctx, -16, -16, 32, 32, 6);
      ctx.fillStyle = '#ecfdf5';
      ctx.fill();
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#059669';
      if (el.jackVariant === 'dual') {
        drawRoundedRectPath(ctx, -10, -7, 8, 12, 1.5);
        ctx.fill();
        drawRoundedRectPath(ctx, 2, -7, 8, 12, 1.5);
        ctx.fill();
      } else {
        drawRoundedRectPath(ctx, -5, -7, 10, 12, 1.5);
        ctx.fill();
      }

      ctx.fillStyle = '#000000';
      ctx.font = 'bold 8px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      ctx.fillText(el.jackVariant === 'dual' ? '2x' : '1x', 0, 10);
      break;
    }

    case 'wifiAp': {
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#f0f9ff';
      ctx.fill();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 8, (210 * Math.PI) / 180, (330 * Math.PI) / 180);
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 13, (210 * Math.PI) / 180, (330 * Math.PI) / 180);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'computer': {
      drawRoundedRectPath(ctx, -16, -15, 32, 22, 4);
      ctx.fillStyle = '#f0fdfa';
      ctx.fill();
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 2;
      ctx.stroke();

      drawRoundedRectPath(ctx, -12, -11, 24, 14, 2);
      ctx.fillStyle = 'rgba(20, 184, 166, 0.28)';
      ctx.fill();

      ctx.fillStyle = '#0f766e';
      ctx.fillRect(-4, 7, 8, 5);
      drawRoundedRectPath(ctx, -10, 12, 20, 3, 1.5);
      ctx.fill();
      break;
    }

    case 'printer': {
      drawRoundedRectPath(ctx, -10, -16, 20, 6, 1.5);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      drawRoundedRectPath(ctx, -17, -10, 34, 20, 5);
      ctx.fillStyle = '#fffbeb';
      ctx.fill();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#16a34a';
      ctx.beginPath();
      ctx.arc(10, -4, 2, 0, Math.PI * 2);
      ctx.fill();

      drawRoundedRectPath(ctx, -10, 4, 20, 11, 1.5);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#92400e';
      ctx.fillRect(-6, 8, 12, 1.8);
      break;
    }

    case 'fiber': {
      const spec = getCableTypeSpec(el.cableType ?? 'SMF_OS2');
      const role = el.fiberRole ?? 'termination';
      const accent = spec.defaultColor;
      const roleBadge =
        role === 'odf'
          ? 'ODF'
          : role === 'splice_box'
          ? 'FOSC'
          : role === 'ont_converter'
          ? 'ONT'
          : role === 'armored_drop'
          ? 'ARM-FO'
          : role === 'trunk_mpo'
          ? 'MPO'
          : role === 'aerial_adss'
          ? 'ADSS'
          : spec.shortCode;

      if (role === 'odf') {
        drawRoundedRectPath(ctx, -20, -15, 40, 30, 5);
        ctx.fillStyle = '#fffbeb';
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        [-12, -4, 4, 12].forEach((px) => {
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(px, -4, 2.4, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.beginPath();
        ctx.moveTo(-15, 2);
        ctx.lineTo(15, 2);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = '#000000';
        ctx.font = 'bold 7.5px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText(roleBadge, 0, 9);
      } else if (role === 'splice_box') {
        drawRoundedRectPath(ctx, -18, -16, 36, 32, 9);
        ctx.fillStyle = '#eff6ff';
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-12, -4);
        ctx.lineTo(0, -9);
        ctx.lineTo(12, -4);
        ctx.moveTo(-12, 0);
        ctx.lineTo(0, -4);
        ctx.lineTo(12, 0);
        ctx.stroke();

        ctx.fillStyle = '#000000';
        ctx.font = 'bold 7.5px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText(roleBadge, 0, 9);
      } else {
        ctx.save();
        if (role === 'armored_drop' || role === 'aerial_adss') {
          ctx.setLineDash([5, 2]);
        }
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(0, -2, 7, Math.PI, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(0, -2, 2.4, 0, Math.PI * 2);
        ctx.fill();

        const bSize = roleBadge.length > 5 ? 6.1 : 7;
        ctx.fillStyle = '#000000';
        ctx.font = `bold ${bSize}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText(roleBadge, 0, 9.5);
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws detailed CAD vector symbols for all architectural & MEP building symbols.
 */
export function drawBuildingSymbolVector(ctx: CanvasRenderingContext2D, sym: BuildingSymbol): void {
  const w = Math.max(16, sym.width);
  const h = Math.max(14, sym.height);
  const stroke = '#0f172a';

  ctx.save();
  ctx.translate(sym.x, sym.y);
  ctx.rotate(((sym.rotationDeg ?? 0) * Math.PI) / 180);

  switch (sym.symbolType) {
    case 'door_single': {
      const r = Math.min(w, h);
      // Wall-break passage cut centered on y=0
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();

      // Jamb ticks + open door leaf
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -4.5);
      ctx.lineTo(-w / 2, 4.5);
      ctx.moveTo(w / 2, -4.5);
      ctx.lineTo(w / 2, 4.5);
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(-w / 2, -r);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = '#b45309';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-w / 2, 0, r, Math.PI * 1.5, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'door_double': {
      const r = Math.min(w / 2, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();

      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -4.5);
      ctx.lineTo(-w / 2, 4.5);
      ctx.moveTo(w / 2, -4.5);
      ctx.lineTo(w / 2, 4.5);
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(-w / 2, -r);
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, -r);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = '#b45309';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(-w / 2, 0, r, Math.PI * 1.5, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, 0, r, Math.PI, Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'window': {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(-w / 2 - 1.5, -h / 2, w + 3, h);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-w / 2 - 1.5, -h / 2, w + 3, h);

      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(-w / 2 + 2, -h * 0.34, Math.max(6, w - 4), h * 0.68);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-w / 2 + 2, -h * 0.34, Math.max(6, w - 4), h * 0.68);

      ctx.beginPath();
      ctx.moveTo(-w / 2 + 3, -1.2);
      ctx.lineTo(w / 2 - 3, -1.2);
      ctx.moveTo(-w / 2 + 3, 1.2);
      ctx.lineTo(w / 2 - 3, 1.2);
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.fillStyle = stroke;
      ctx.fillRect(-w / 2, -h / 2, 3.6, h);
      ctx.fillRect(w / 2 - 3.6, -h / 2, 3.6, h);
      ctx.fillRect(-1.4, -h * 0.4, 2.8, h * 0.8);
      break;
    }

    case 'staircase': {
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(18, w - pad * 2);
      const ih = Math.max(14, h - pad * 2);
      const steps = Math.max(6, Math.min(14, Math.floor(iw / 9)));
      const stepW = iw / steps;
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      if (enclosed) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.8;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      for (let i = 0; i < steps; i += 1) {
        const xPos = -iw / 2 + stepW * i;
        ctx.fillStyle = i === steps - 1 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fillRect(xPos, -ih / 2, stepW, ih);
        if (i > 0) {
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.05;
          ctx.beginPath();
          ctx.moveTo(xPos, -ih / 2);
          ctx.lineTo(xPos, ih / 2);
          ctx.stroke();
        }
      }
      // Side handrails
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-iw / 2, -ih / 2 + 2.4);
      ctx.lineTo(iw / 2, -ih / 2 + 2.4);
      ctx.moveTo(-iw / 2, ih / 2 - 2.4);
      ctx.lineTo(iw / 2, ih / 2 - 2.4);
      ctx.stroke();

      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-iw / 2, -ih / 2, iw, ih);

      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-iw * 0.35, 0);
      ctx.lineTo(iw * 0.35, 0);
      if (travel === 'up' || travel === 'both') {
        ctx.moveTo(iw * 0.22, -5.5);
        ctx.lineTo(iw * 0.35, 0);
        ctx.lineTo(iw * 0.22, 5.5);
      }
      if (travel === 'down' || travel === 'both') {
        ctx.moveTo(-iw * 0.22, -5.5);
        ctx.lineTo(-iw * 0.35, 0);
        ctx.lineTo(-iw * 0.22, 5.5);
      }
      ctx.stroke();
      if (span > 1) {
        drawTextPillBadge(ctx, {
          text: formatStairSpanBadge(span, travel),
          x: 0,
          y: -ih / 2 - 9,
          fontSize: 8,
          fill: '#0369a1',
          border: '#0369a1',
          textColor: '#ffffff',
        });
      }
      break;
    }

    case 'staircase_l': {
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(24, w - pad * 2);
      const ih = Math.max(24, h - pad * 2);
      const isCw = getStairTurnDirection(sym) === 'cw';
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const flightBandX = Math.max(18, iw * 0.42);
      const flightBandY = Math.max(18, ih * 0.42);
      const landX = iw / 2 - flightBandX;
      const landY = isCw ? -ih / 2 : ih / 2 - flightBandY;
      const f1X = -iw / 2;
      const f1Y = landY;
      const f1W = iw - flightBandX;
      const f1H = flightBandY;
      const f2X = landX;
      const f2Y = isCw ? -ih / 2 + flightBandY : -ih / 2;
      const f2W = flightBandX;
      const f2H = ih - flightBandY;
      const f1Steps = Math.max(3, Math.min(7, Math.floor(f1W / 11)));
      const f2Steps = Math.max(3, Math.min(7, Math.floor(f2H / 11)));

      if (enclosed) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.7;
      ctx.fillRect(f1X, f1Y, f1W, f1H);
      ctx.strokeRect(f1X, f1Y, f1W, f1H);
      ctx.fillRect(f2X, f2Y, f2W, f2H);
      ctx.strokeRect(f2X, f2Y, f2W, f2H);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(landX, landY, flightBandX, flightBandY);
      ctx.strokeRect(landX, landY, flightBandX, flightBandY);

      ctx.lineWidth = 1;
      for (let i = 0; i < f1Steps - 1; i += 1) {
        const xp = f1X + (f1W / f1Steps) * (i + 1);
        ctx.beginPath();
        ctx.moveTo(xp, f1Y);
        ctx.lineTo(xp, f1Y + f1H);
        ctx.stroke();
      }
      for (let i = 0; i < f2Steps - 1; i += 1) {
        const yp = f2Y + (f2H / f2Steps) * (i + 1);
        ctx.beginPath();
        ctx.moveTo(f2X, yp);
        ctx.lineTo(f2X + f2W, yp);
        ctx.stroke();
      }

      const pStartX = f1X + 6;
      const pStartY = f1Y + f1H / 2;
      const pCornerX = landX + flightBandX / 2;
      const pEndY = isCw ? ih / 2 - 6 : -ih / 2 + 6;
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pStartX, pStartY);
      ctx.lineTo(pCornerX, pStartY);
      ctx.lineTo(pCornerX, pEndY);
      if (travel === 'up' || travel === 'both') {
        const dy = isCw ? -7 : 7;
        ctx.moveTo(pCornerX - 5, pEndY + dy);
        ctx.lineTo(pCornerX, pEndY);
        ctx.lineTo(pCornerX + 5, pEndY + dy);
      }
      if (travel === 'down' || travel === 'both') {
        ctx.moveTo(pStartX + 7, pStartY - 5);
        ctx.lineTo(pStartX, pStartY);
        ctx.lineTo(pStartX + 7, pStartY + 5);
      }
      ctx.stroke();
      if (span > 1) {
        drawTextPillBadge(ctx, {
          text: formatStairSpanBadge(span, travel),
          x: 0,
          y: -ih / 2 - 9,
          fontSize: 8,
          fill: '#0369a1',
          border: '#0369a1',
          textColor: '#ffffff',
        });
      }
      break;
    }

    case 'staircase_u':
    case 'stairwell': {
      const isCoreShaft = sym.symbolType === 'stairwell' || isStairEnclosed(sym);
      const wallThick = isCoreShaft ? 6 : 0;
      const iw = Math.max(28, w - wallThick * 2);
      const ih = Math.max(24, h - wallThick * 2);
      const isCw = getStairTurnDirection(sym) === 'cw';
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const landingW = Math.max(16, iw * 0.28);
      const flightW = iw - landingW;
      const gap = Math.max(3, ih * 0.08);
      const runH = (ih - gap) / 2;
      const steps = Math.max(4, Math.min(8, Math.floor(flightW / 11)));
      const topRunY = -ih / 2;
      const botRunY = -ih / 2 + runH + gap;
      const firstRunY = isCw ? topRunY : botRunY;
      const secondRunY = isCw ? botRunY : topRunY;
      const landX = -iw / 2 + flightW;

      if (isCoreShaft) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-w / 2, firstRunY + 3);
        ctx.lineTo(-w / 2, firstRunY + runH - 3);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-iw / 2, -ih / 2, iw, ih);
      ctx.strokeRect(-iw / 2, -ih / 2, iw, ih);

      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-iw / 2, topRunY + runH, flightW, gap);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(landX, -ih / 2, landingW, ih);
      ctx.strokeRect(landX, -ih / 2, landingW, ih);

      ctx.lineWidth = 1;
      for (let i = 0; i < steps - 1; i += 1) {
        const xp = -iw / 2 + (flightW / steps) * (i + 1);
        ctx.beginPath();
        ctx.moveTo(xp, topRunY);
        ctx.lineTo(xp, topRunY + runH);
        ctx.moveTo(xp, botRunY);
        ctx.lineTo(xp, botRunY + runH);
        ctx.stroke();
      }

      const pStartX = -iw / 2 + 6;
      const p1MidY = firstRunY + runH / 2;
      const pTurnX = landX + landingW * 0.52;
      const p2MidY = secondRunY + runH / 2;
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pStartX, p1MidY);
      ctx.lineTo(pTurnX, p1MidY);
      ctx.lineTo(pTurnX, p2MidY);
      ctx.lineTo(pStartX, p2MidY);
      if (travel === 'up' || travel === 'both') {
        ctx.moveTo(pStartX + 7, p2MidY - 5);
        ctx.lineTo(pStartX, p2MidY);
        ctx.lineTo(pStartX + 7, p2MidY + 5);
      }
      if (travel === 'down' || travel === 'both') {
        ctx.moveTo(pStartX + 7, p1MidY - 5);
        ctx.lineTo(pStartX, p1MidY);
        ctx.lineTo(pStartX + 7, p1MidY + 5);
      }
      ctx.stroke();
      if (span > 1 || sym.symbolType === 'stairwell') {
        drawTextPillBadge(ctx, {
          text: formatStairSpanBadge(span, travel),
          x: 0,
          y: -h / 2 - 9,
          fontSize: 8,
          fill: sym.symbolType === 'stairwell' ? '#0f766e' : '#0369a1',
          border: sym.symbolType === 'stairwell' ? '#0f766e' : '#0369a1',
          textColor: '#ffffff',
        });
      }
      break;
    }

    case 'staircase_three_flight': {
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(30, w - pad * 2);
      const ih = Math.max(28, h - pad * 2);
      const isCw = getStairTurnDirection(sym) === 'cw';
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const bandX = Math.max(16, iw * 0.28);
      const bandY = Math.max(16, ih * 0.3);
      const f1W = iw - bandX;
      const f2H = Math.max(14, ih - bandY * 2);
      const topY = -ih / 2;
      const botY = ih / 2 - bandY;
      const landX = iw / 2 - bandX;
      const f1Y = isCw ? topY : botY;
      const f3Y = isCw ? botY : topY;
      const f1Steps = Math.max(4, Math.min(7, Math.floor(f1W / 10)));
      const f2Steps = Math.max(3, Math.min(6, Math.floor(f2H / 9)));

      if (enclosed) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.6;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      ctx.fillStyle = sym.stairHasCentralCore ? '#cbd5e1' : '#f8fafc';
      ctx.fillRect(-iw / 2, topY + bandY, f1W, f2H);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sym.stairHasCentralCore ? 1.8 : 1;
      ctx.strokeRect(-iw / 2, topY + bandY, f1W, f2H);
      if (sym.stairHasCentralCore && f1W >= 14 && f2H >= 14) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-iw / 2 + 4, topY + bandY + 4, f1W - 8, f2H - 8);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.9;
        ctx.strokeRect(-iw / 2 + 4, topY + bandY + 4, f1W - 8, f2H - 8);
      }
      for (let i = 0; i < f1Steps; i += 1) {
        const xp = -iw / 2 + (f1W / f1Steps) * i;
        const sw = f1W / f1Steps;
        ctx.fillStyle = i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fillRect(xp, f1Y, sw, bandY);
        ctx.fillStyle = i === 0 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fillRect(xp, f3Y, sw, bandY);
        if (i > 0) {
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(xp, f1Y);
          ctx.lineTo(xp, f1Y + bandY);
          ctx.moveTo(xp, f3Y);
          ctx.lineTo(xp, f3Y + bandY);
          ctx.stroke();
        }
      }
      for (let i = 0; i < f2Steps; i += 1) {
        const yp = topY + bandY + (f2H / f2Steps) * i;
        ctx.fillStyle = i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fillRect(landX, yp, bandX, f2H / f2Steps);
        if (i > 0) {
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(landX, yp);
          ctx.lineTo(landX + bandX, yp);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#e8e2d8';
      ctx.fillRect(landX, topY, bandX, bandY);
      ctx.fillRect(landX, botY, bandX, bandY);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-iw / 2, f1Y, f1W, bandY);
      ctx.strokeRect(-iw / 2, f3Y, f1W, bandY);
      ctx.strokeRect(landX, topY + bandY, bandX, f2H);
      ctx.strokeRect(landX, topY, bandX, bandY);
      ctx.strokeRect(landX, botY, bandX, bandY);

      const p1X = -iw / 2 + 6;
      const p1Y = f1Y + bandY / 2;
      const pTurnX = landX + bandX / 2;
      const p3Y = f3Y + bandY / 2;
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(p1X, p1Y);
      ctx.lineTo(pTurnX, p1Y);
      ctx.lineTo(pTurnX, p3Y);
      ctx.lineTo(p1X, p3Y);
      if (travel === 'up' || travel === 'both') {
        ctx.moveTo(p1X + 6.5, p3Y - 5);
        ctx.lineTo(p1X, p3Y);
        ctx.lineTo(p1X + 6.5, p3Y + 5);
      }
      ctx.stroke();
      if (span > 1) {
        drawTextPillBadge(ctx, { text: formatStairSpanBadge(span, travel), x: 0, y: -h / 2 - 9, fontSize: 8, fill: '#0369a1', border: '#0369a1', textColor: '#ffffff' });
      }
      break;
    }

    case 'staircase_winder_u': {
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(28, w - pad * 2);
      const ih = Math.max(24, h - pad * 2);
      const isCw = getStairTurnDirection(sym) === 'cw';
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const turnR = Math.min(ih / 2, iw * 0.44);
      const pivotX = iw / 2 - turnR;
      const straightW = Math.max(14, pivotX - -iw / 2);
      const gap = Math.max(3, ih * 0.06);
      const runH = (ih - gap) / 2;
      const topY = -ih / 2;
      const botY = -ih / 2 + runH + gap;
      const firstY = isCw ? topY : botY;
      const secondY = isCw ? botY : topY;
      const sSteps = Math.max(4, Math.min(7, Math.floor(straightW / 9)));
      const winderSteps = 7;

      if (enclosed) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.6;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      for (let i = 0; i < sSteps; i += 1) {
        const xp = -iw / 2 + (straightW / sSteps) * i;
        const sw = straightW / sSteps;
        ctx.fillStyle = i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fillRect(xp, firstY, sw, runH);
        ctx.fillStyle = i === 0 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fillRect(xp, secondY, sw, runH);
        if (i > 0) {
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(xp, firstY);
          ctx.lineTo(xp, firstY + runH);
          ctx.moveTo(xp, secondY);
          ctx.lineTo(xp, secondY + runH);
          ctx.stroke();
        }
      }
      const inR = gap / 2;
      const outR = ih / 2;
      for (let i = 0; i < winderSteps; i += 1) {
        const a0 = isCw ? -Math.PI / 2 + (Math.PI * i) / winderSteps : Math.PI / 2 - (Math.PI * i) / winderSteps;
        const a1 = isCw ? -Math.PI / 2 + (Math.PI * (i + 1)) / winderSteps : Math.PI / 2 - (Math.PI * (i + 1)) / winderSteps;
        ctx.beginPath();
        ctx.moveTo(pivotX + Math.cos(a0) * inR, Math.sin(a0) * inR);
        ctx.lineTo(pivotX + Math.cos(a0) * outR, Math.sin(a0) * outR);
        ctx.lineTo(pivotX + Math.cos(a1) * outR, Math.sin(a1) * outR);
        ctx.lineTo(pivotX + Math.cos(a1) * inR, Math.sin(a1) * inR);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.95;
        ctx.stroke();
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-iw / 2, firstY, straightW, runH);
      ctx.strokeRect(-iw / 2, secondY, straightW, runH);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-iw / 2, -gap / 2, straightW + 2, gap);

      const p1X = -iw / 2 + 6;
      const p1Y = firstY + runH / 2;
      const p2Y = secondY + runH / 2;
      const arcR = runH / 2 + gap / 2;
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(p1X, p1Y);
      ctx.arc(pivotX, 0, arcR, isCw ? -Math.PI / 2 : Math.PI / 2, isCw ? Math.PI / 2 : -Math.PI / 2, !isCw);
      ctx.lineTo(p1X, p2Y);
      if (travel === 'up' || travel === 'both') {
        ctx.moveTo(p1X + 6.5, p2Y - 5);
        ctx.lineTo(p1X, p2Y);
        ctx.lineTo(p1X + 6.5, p2Y + 5);
      }
      ctx.stroke();
      if (span > 1) {
        drawTextPillBadge(ctx, { text: formatStairSpanBadge(span, travel), x: 0, y: -h / 2 - 9, fontSize: 8, fill: '#0369a1', border: '#0369a1', textColor: '#ffffff' });
      }
      break;
    }

    case 'staircase_curved': {
      const enclosed = isStairEnclosed(sym);
      const outerR = Math.max(16, Math.min(w, h) / 2 - (enclosed ? 4 : 1));
      const innerR = Math.max(7, outerR * 0.44);
      const treadCount = 15;
      const dirSign = getStairTurnDirection(sym) === 'ccw' ? -1 : 1;
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const startDeg = -85 * dirSign;
      const sweepDeg = 175 * dirSign;

      if (enclosed) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.6;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      for (let i = 0; i < treadCount; i += 1) {
        const a0 = ((startDeg + (sweepDeg * i) / treadCount) * Math.PI) / 180;
        const a1 = ((startDeg + (sweepDeg * (i + 1)) / treadCount) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
        ctx.lineTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
        ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
        ctx.lineTo(Math.cos(a1) * innerR, Math.sin(a1) * innerR);
        ctx.closePath();
        ctx.fillStyle = i === treadCount - 1 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df';
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.95;
        ctx.stroke();
      }
      const arrowR = (innerR + outerR) * 0.52;
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = ((startDeg + sweepDeg) * Math.PI) / 180;
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(0, 0, arrowR, startRad, endRad, dirSign < 0);
      ctx.stroke();
      if (span > 1) {
        drawTextPillBadge(ctx, { text: formatStairSpanBadge(span, travel), x: 0, y: -h / 2 - 9, fontSize: 8, fill: '#0369a1', border: '#0369a1', textColor: '#ffffff' });
      }
      break;
    }

    case 'spiral_staircase': {
      const enclosed = isStairEnclosed(sym);
      const outerR = Math.max(12, Math.min(w, h) / 2 - (enclosed ? 4 : 1));
      const poleR = Math.max(3.5, outerR * 0.2);
      const treadCount = 12;
      const dirSign = getStairTurnDirection(sym) === 'ccw' ? -1 : 1;
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const startDeg = 20;
      const sweepDeg = 300 * dirSign;

      if (enclosed) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.8;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }

      // Outer circular stair perimeter
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.9;
      ctx.stroke();

      // Radial treads
      for (let i = 0; i <= treadCount; i += 1) {
        const rad = ((startDeg + (sweepDeg * i) / treadCount) * Math.PI) / 180;
        ctx.strokeStyle = i === 0 || i === treadCount ? stroke : '#475569';
        ctx.lineWidth = i === 0 || i === treadCount ? 1.6 : 1.05;
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * poleR, Math.sin(rad) * poleR);
        ctx.lineTo(Math.cos(rad) * outerR, Math.sin(rad) * outerR);
        ctx.stroke();
      }

      // Curved ascending arrow
      const arrowR = outerR * 0.62;
      const startRad = ((startDeg + 12 * dirSign) * Math.PI) / 180;
      const endRad = ((startDeg + sweepDeg - 24 * dirSign) * Math.PI) / 180;
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, arrowR, startRad, endRad, dirSign < 0);
      ctx.stroke();

      const tipX = Math.cos(endRad) * arrowR;
      const tipY = Math.sin(endRad) * arrowR;
      const tangentRad = endRad + (Math.PI / 2) * dirSign;
      const headLen = Math.max(5, outerR * 0.19);
      if (travel === 'up' || travel === 'both') {
        ctx.beginPath();
        ctx.moveTo(
          tipX - Math.cos(tangentRad - 0.52) * headLen,
          tipY - Math.sin(tangentRad - 0.52) * headLen
        );
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(
          tipX - Math.cos(tangentRad + 0.52) * headLen,
          tipY - Math.sin(tangentRad + 0.52) * headLen
        );
        ctx.stroke();
      }

      // Central structural pole
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, poleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (span > 1) {
        drawTextPillBadge(ctx, {
          text: formatStairSpanBadge(span, travel),
          x: 0,
          y: -h / 2 - 9,
          fontSize: 8,
          fill: '#0369a1',
          border: '#0369a1',
          textColor: '#ffffff',
        });
      }
      break;
    }

    case 'elevator': {
      const wallT = Math.max(3.5, Math.min(6, Math.min(w, h) * 0.1));
      const cabW = Math.max(10, w - wallT * 2 - 4);
      const cabH = Math.max(10, h - wallT * 2 - 6);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);

      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-w / 2 + wallT, -h / 2 + wallT, w - wallT * 2, h - wallT * 2);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-cabW * 0.35, -h / 2 + wallT + 1, cabW * 0.7, 2.4);

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-cabW / 2, -cabH / 2 + 1, cabW, cabH);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(-cabW / 2, -cabH / 2 + 1, cabW, cabH);

      ctx.save();
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-cabW / 2 + 2, -cabH / 2 + 3);
      ctx.lineTo(cabW / 2 - 2, cabH / 2 - 1);
      ctx.moveTo(cabW / 2 - 2, -cabH / 2 + 3);
      ctx.lineTo(-cabW / 2 + 2, cabH / 2 - 1);
      ctx.stroke();
      ctx.restore();

      // Sliding steel double doors on front edge
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = wallT + 1.5;
      ctx.beginPath();
      ctx.moveTo(-cabW * 0.36, h / 2 - wallT / 2);
      ctx.lineTo(cabW * 0.36, h / 2 - wallT / 2);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-cabW * 0.36, h / 2 - wallT + 0.5, cabW * 0.35, wallT - 1);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(cabW * 0.01, h / 2 - wallT + 0.5, cabW * 0.35, wallT - 1);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-cabW * 0.36, h / 2 - wallT + 0.5, cabW * 0.35, wallT - 1);
      ctx.strokeRect(cabW * 0.01, h / 2 - wallT + 0.5, cabW * 0.35, wallT - 1);
      break;
    }

    case 'column': {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);

      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-w / 2 + 2.5, -h / 2 + 2.5, Math.max(4, w - 5), Math.max(4, h - 5));
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-w / 2 + 2.5, -h / 2 + 2.5, Math.max(4, w - 5), Math.max(4, h - 5));
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 2.5, 0);
      ctx.lineTo(0, -h / 2 + 2.5);
      ctx.moveTo(-w / 2 + 2.5, h / 2 - 2.5);
      ctx.lineTo(w / 2 - 2.5, -h / 2 + 2.5);
      ctx.moveTo(0, h / 2 - 2.5);
      ctx.lineTo(w / 2 - 2.5, 0);
      ctx.stroke();
      break;
    }

    case 'riser_shaft': {
      const innerW = Math.max(8, w - 6);
      const innerH = Math.max(8, h - 6);
      const rPipe = Math.max(2.2, Math.min(innerW, innerH) * 0.14);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-innerW / 2, -innerH / 2, innerW, innerH);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-innerW * 0.38, -innerH * 0.3);
      ctx.lineTo(innerW * 0.38, -innerH * 0.3);
      ctx.moveTo(-innerW * 0.38, innerH * 0.3);
      ctx.lineTo(innerW * 0.38, innerH * 0.3);
      ctx.stroke();

      [
        { x: -innerW * 0.28, c: '#f59e0b' },
        { x: 0, c: '#06b6d4' },
        { x: innerW * 0.28, c: '#3b82f6' },
      ].forEach(({ x, c }) => {
        ctx.beginPath();
        ctx.arc(x, 0, rPipe, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
      break;
    }

    case 'electrical_panel': {
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.9;
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-w * 0.38, -h * 0.3, w * 0.54, h * 0.6);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-w * 0.33, -h * 0.2, Math.max(3, w * 0.14), h * 0.4);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.4;
      [-0.12, -0.02, 0.08].forEach((u) => {
        ctx.beginPath();
        ctx.moveTo(w * u, -h * 0.18);
        ctx.lineTo(w * u, h * 0.18);
        ctx.stroke();
      });
      [
        { y: -h * 0.22, c: '#ef4444' },
        { y: 0, c: '#f59e0b' },
        { y: h * 0.22, c: '#22c55e' },
      ].forEach(({ y, c }) => {
        ctx.beginPath();
        ctx.arc(w * 0.3, y, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
      });

      ctx.fillStyle = '#0f172a';
      ctx.font = `bold ${Math.max(6.5, Math.min(8.5, h * 0.26))}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      ctx.fillText('DB ⚡', -w * 0.1, h * 0.39);
      break;
    }

    case 'grounding_point': {
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 3);
      ctx.fillStyle = '#ecfdf5';
      ctx.fill();
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#d97706';
      ctx.fillRect(-w * 0.36, -h * 0.32, w * 0.72, Math.max(3.2, h * 0.18));
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-w * 0.36, -h * 0.32, w * 0.72, Math.max(3.2, h * 0.18));

      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.12);
      ctx.lineTo(0, h * 0.08);
      ctx.moveTo(-w * 0.26, h * 0.08);
      ctx.lineTo(w * 0.26, h * 0.08);
      ctx.moveTo(-w * 0.16, h * 0.2);
      ctx.lineTo(w * 0.16, h * 0.2);
      ctx.moveTo(-w * 0.08, h * 0.31);
      ctx.lineTo(w * 0.08, h * 0.31);
      ctx.stroke();
      break;
    }

    case 'hvac_unit': {
      const fanCount = w >= 62 ? 2 : 1;
      const fanR = Math.max(5.5, Math.min(h * 0.36, (w / fanCount) * 0.34));
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 3.5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = 'rgba(180, 83, 9, 0.75)';
      ctx.fillRect(-w / 2 + 2.5, -h / 2 + 2, w - 5, 3);

      for (let f = 0; f < fanCount; f += 1) {
        const cx = fanCount === 2 ? (f === 0 ? -w * 0.23 : w * 0.23) : 0;
        const cy = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, fanR, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - fanR * 0.8, cy - fanR * 0.22);
        ctx.lineTo(cx + fanR * 0.8, cy + fanR * 0.22);
        ctx.moveTo(cx + fanR * 0.22, cy - fanR * 0.8);
        ctx.lineTo(cx - fanR * 0.22, cy + fanR * 0.8);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1.8, fanR * 0.24), 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
      }
      break;
    }

    case 'fire_safety': {
      const rReel = Math.max(4, Math.min(w, h) * 0.24);
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 3);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.9;
      ctx.stroke();

      drawRoundedRectPath(ctx, -w * 0.38, -h * 0.36, w * 0.76, h * 0.72, 2);
      ctx.fillStyle = '#fef2f2';
      ctx.fill();
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-w * 0.08, 0, rReel, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-w * 0.08, 0, rReel * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(w * 0.04, 0);
      ctx.lineTo(w * 0.28, h * 0.2);
      ctx.stroke();
      break;
    }

    case 'restroom': {
      const hasWalls = sym.hasRestroomWalls !== false;
      const wallT = hasWalls ? Math.max(2.6, Math.min(4.2, Math.min(w, h) * 0.06)) : 0;
      const innerL = -w / 2 + wallT;
      const innerR = w / 2 - wallT;
      const innerT = -h / 2 + wallT;
      const innerB = h / 2 - wallT;
      const innerW = Math.max(12, innerR - innerL);
      const innerH = Math.max(10, innerB - innerT);

      const splitX = innerL + innerW * 0.58;
      const stallCount = innerW >= 74 ? 2 : 1;
      const stallZoneW = Math.max(10, splitX - (innerL + 1.5));
      const singleStallW = stallZoneW / stallCount;
      const vanityX = splitX + 2.4;
      const vanityW = Math.max(6, innerR - 1.5 - vanityX);
      const vanityD = Math.min(13, Math.max(7, innerH * 0.3));
      const pitch = Math.max(9, Math.min(14, Math.round(Math.min(innerW, innerH) / 4)));

      if (hasWalls) {
        drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2.6;
        ctx.stroke();

        ctx.fillStyle = '#f0fdfa';
        ctx.fillRect(innerL, innerT, innerW, innerH);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.85;
        ctx.strokeRect(innerL, innerT, innerW, innerH);
      } else {
        drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 2);
        ctx.fillStyle = '#f0fdfa';
        ctx.fill();
        ctx.strokeStyle = '#0f766e';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.strokeStyle = '#ccfbf1';
      ctx.lineWidth = 0.7;
      for (let gx = innerL + pitch; gx < innerR - 1.5; gx += pitch) {
        ctx.beginPath();
        ctx.moveTo(gx, innerT + 1);
        ctx.lineTo(gx, innerB - 1);
        ctx.stroke();
      }
      for (let gy = innerT + pitch; gy < innerB - 1.5; gy += pitch) {
        ctx.beginPath();
        ctx.moveTo(innerL + 1, gy);
        ctx.lineTo(innerR - 1, gy);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(3, 105, 161, 0.72)';
      ctx.fillRect(innerL, innerT, innerW, 2.6);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(splitX - 1.1, innerT + 2.6, 2.2, innerH * 0.56);
      if (stallCount === 2) {
        ctx.fillRect(innerL + 1.5 + stallZoneW / 2 - 0.9, innerT + 2.6, 1.8, innerH * 0.56);
      }

      for (let st = 0; st < stallCount; st += 1) {
        const cx = innerL + 1.5 + (st + 0.5) * singleStallW;
        const tankW = Math.min(10.5, singleStallW * 0.5);
        const bowlR = Math.min(4.8, tankW * 0.48);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.95;
        ctx.fillRect(cx - tankW / 2, innerT + 3.4, tankW, 4);
        ctx.strokeRect(cx - tankW / 2, innerT + 3.4, tankW, 4);
        ctx.beginPath();
        ctx.arc(cx, innerT + 7.2 + bowlR * 0.85, bowlR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, innerT + 7.2 + bowlR * 0.85, bowlR * 0.52, 0, Math.PI * 2);
        ctx.fillStyle = '#bae6fd';
        ctx.fill();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 0.65;
        ctx.stroke();
      }

      if (vanityW >= 7) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.fillRect(vanityX, innerT + 2.6, vanityW, vanityD);
        ctx.strokeRect(vanityX, innerT + 2.6, vanityW, vanityD);
        drawRoundedRectPath(
          ctx,
          vanityX + vanityW * 0.16,
          innerT + 2.6 + vanityD * 0.24,
          vanityW * 0.68,
          vanityD * 0.58,
          3
        );
        ctx.fillStyle = '#e0f2fe';
        ctx.fill();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(vanityX + vanityW / 2, innerT + 4.4, 1.15, 0, Math.PI * 2);
        ctx.fillStyle = '#64748b';
        ctx.fill();
      }

      if (hasWalls) {
        const doorSide = sym.restroomDoorSide ?? 'bottom';
        const doorSwing = sym.restroomDoorSwing ?? 'inward';
        const doorSpan =
          doorSide === 'bottom' || doorSide === 'top'
            ? Math.max(12, Math.min(24, innerW * 0.36))
            : Math.max(12, Math.min(22, innerH * 0.38));

        let bx0 = 0;
        let by0 = 0;
        let bx1 = 0;
        let by1 = 0;
        let hx = 0;
        let hy = 0;
        let lx1 = 0;
        let ly1 = 0;
        let aStart = Math.PI;
        let aEnd = Math.PI * 1.5;

        if (doorSide === 'bottom' || doorSide === 'top') {
          const yEdge = doorSide === 'bottom' ? h / 2 : -h / 2;
          const minCx = innerL + doorSpan / 2 + 2;
          const maxCx = innerR - doorSpan / 2 - 2;
          const ox = Math.max(minCx, Math.min(maxCx, innerL + innerW * 0.72));
          bx0 = ox - doorSpan / 2;
          bx1 = ox + doorSpan / 2;
          by0 = yEdge;
          by1 = yEdge;
          const dirY =
            doorSide === 'bottom'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          hx = bx1;
          hy = yEdge;
          lx1 = bx1;
          ly1 = yEdge + dirY * doorSpan;
          aStart = dirY < 0 ? Math.PI : Math.PI * 0.5;
          aEnd = dirY < 0 ? Math.PI * 1.5 : Math.PI;
        } else {
          const xEdge = doorSide === 'right' ? w / 2 : -w / 2;
          const minCy = innerT + doorSpan / 2 + 2;
          const maxCy = innerB - doorSpan / 2 - 2;
          const oy = Math.max(minCy, Math.min(maxCy, innerT + innerH * 0.68));
          by0 = oy - doorSpan / 2;
          by1 = oy + doorSpan / 2;
          bx0 = xEdge;
          bx1 = xEdge;
          const dirX =
            doorSide === 'right'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          hx = xEdge;
          hy = by1;
          lx1 = xEdge + dirX * doorSpan;
          ly1 = by1;
          aStart = dirX < 0 ? Math.PI : Math.PI * 1.5;
          aEnd = dirX < 0 ? Math.PI * 1.5 : Math.PI * 2;
        }

        // Wall break cutting across the solid structural room wall
        ctx.save();
        ctx.strokeStyle = '#f0fdfa';
        ctx.lineWidth = wallT * 2.25;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(bx0, by0);
        ctx.lineTo(bx1, by1);
        ctx.stroke();

        // Threshold dashed line
        ctx.setLineDash([2.5, 2.5]);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx0, by0);
        ctx.lineTo(bx1, by1);
        ctx.stroke();

        // Door swing arc
        ctx.setLineDash([3.5, 2.5]);
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(hx, hy, doorSpan, aStart, aEnd, false);
        ctx.stroke();

        // Door jambs + swung door leaf
        ctx.setLineDash([]);
        ctx.strokeStyle = '#78350f';
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (doorSide === 'bottom' || doorSide === 'top') {
          ctx.moveTo(bx0, by0 - wallT * 0.85);
          ctx.lineTo(bx0, by0 + wallT * 0.85);
          ctx.moveTo(bx1, by1 - wallT * 0.85);
          ctx.lineTo(bx1, by1 + wallT * 0.85);
        } else {
          ctx.moveTo(bx0 - wallT * 0.85, by0);
          ctx.lineTo(bx0 + wallT * 0.85, by0);
          ctx.moveTo(bx1 - wallT * 0.85, by1);
          ctx.lineTo(bx1 + wallT * 0.85, by1);
        }
        ctx.stroke();
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(lx1, ly1);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'gypsum_partition': {
      const cfg = resolveGypsumConfig(sym);
      const { layout, style: gStyle, doorMode, doorSide, doorSwing, dividerShape, workZonesCount } = cfg;
      const isGlassTop = gStyle === 'glass_top';
      const isHalf = gStyle === 'half_height';
      const wallStroke = isGlassTop ? '#0369a1' : '#475569';
      const coreFill = isGlassTop ? '#f0f9ff' : isHalf ? '#fefce8' : '#f8fafc';

      if (layout === 'wall') {
        ctx.save();
        drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 1.5);
        ctx.fillStyle = coreFill;
        ctx.fill();
        if (isHalf) ctx.setLineDash([5, 3]);
        ctx.strokeStyle = wallStroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);

        const studStep = Math.max(10, Math.min(18, Math.round(w / 6)));
        const innerY = Math.max(2, h / 2 - 2.5);
        ctx.strokeStyle = isGlassTop ? '#38bdf8' : '#94a3b8';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        let first = true;
        for (let x = -w / 2 + 4, idx = 0; x <= w / 2 - 4; x += studStep / 2, idx += 1) {
          const y = idx % 2 === 0 ? -innerY : innerY;
          if (first) {
            ctx.moveTo(x, y);
            first = false;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();

        if (isGlassTop) {
          ctx.setLineDash([6, 3]);
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-w / 2 + 3, 0);
          ctx.lineTo(w / 2 - 3, 0);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = '#334155';
        ctx.fillRect(-w / 2, -h / 2, 3.2, h);
        ctx.fillRect(w / 2 - 3.2, -h / 2, 3.2, h);
        ctx.restore();
        break;
      }

      if (layout === 'divider_screen') {
        const divGeom = buildGypsumDividerGeometry(w, h, dividerShape, workZonesCount);
        const zoneTints = [
          'rgba(241, 245, 249, 0.52)',
          'rgba(224, 242, 254, 0.42)',
          'rgba(240, 253, 250, 0.48)',
          'rgba(254, 249, 195, 0.36)',
        ];
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.setLineDash([]);

        divGeom.zones.forEach((z, idx) => {
          ctx.fillStyle = zoneTints[idx % zoneTints.length];
          ctx.fillRect(z.x, z.y, z.width, z.height);
          if (z.width >= 26 && z.height >= 16) {
            ctx.fillStyle = isGlassTop ? '#0369a1' : '#475569';
            ctx.font = `700 ${Math.round(Math.max(6.5, Math.min(8.5, z.width * 0.16)))}px Arial, Tahoma, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(z.labelAr, z.x + z.width / 2, z.y + z.height / 2);
          }
        });

        divGeom.segments.forEach((seg) => {
          const isHoriz = Math.abs(seg.y2 - seg.y1) <= Math.abs(seg.x2 - seg.x1);
          const rx = isHoriz ? Math.min(seg.x1, seg.x2) : seg.x1 - seg.thickness / 2;
          const ry = isHoriz ? seg.y1 - seg.thickness / 2 : Math.min(seg.y1, seg.y2);
          const rw = isHoriz ? Math.abs(seg.x2 - seg.x1) : seg.thickness;
          const rh = isHoriz ? seg.thickness : Math.abs(seg.y2 - seg.y1);
          drawRoundedRectPath(ctx, rx, ry, rw, rh, 1.5);
          ctx.fillStyle = coreFill;
          ctx.fill();
          if (isHalf) ctx.setLineDash([5, 2.5]);
          ctx.strokeStyle = wallStroke;
          ctx.lineWidth = 1.35;
          ctx.stroke();
          ctx.setLineDash([]);
          if (isGlassTop) {
            ctx.setLineDash([5, 3]);
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        });

        const ps = Math.max(3.6, divGeom.thickness * 0.92);
        ctx.fillStyle = '#334155';
        divGeom.posts.forEach((pt) => {
          ctx.fillRect(pt.x - ps / 2, pt.y - ps / 2, ps, ps);
        });
        ctx.restore();
        break;
      }

      // Enclosed 4-wall gypsum partition room / cubicle
      const wallT = Math.max(3, Math.min(4.6, Math.min(w, h) * 0.05));
      const innerL = -w / 2 + wallT;
      const innerR = w / 2 - wallT;
      const innerT = -h / 2 + wallT;
      const innerB = h / 2 - wallT;
      const innerW = Math.max(12, innerR - innerL);
      const innerH = Math.max(10, innerB - innerT);

      ctx.save();
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 2);
      ctx.fillStyle = coreFill;
      ctx.fill();
      ctx.setLineDash(isHalf ? [6, 3] : [9, 2.5]);
      ctx.strokeStyle = wallStroke;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isGlassTop ? 'rgba(240, 249, 255, 0.55)' : 'rgba(248, 250, 252, 0.72)';
      ctx.fillRect(innerL, innerT, innerW, innerH);
      ctx.strokeStyle = isGlassTop ? '#38bdf8' : '#94a3b8';
      ctx.lineWidth = 0.95;
      ctx.strokeRect(innerL, innerT, innerW, innerH);

      ctx.fillStyle = '#334155';
      ctx.fillRect(-w / 2, -h / 2, wallT, wallT);
      ctx.fillRect(innerR, -h / 2, wallT, wallT);
      ctx.fillRect(-w / 2, innerB, wallT, wallT);
      ctx.fillRect(innerR, innerB, wallT, wallT);

      if (doorMode !== 'none') {
        const doorSpan =
          doorSide === 'bottom' || doorSide === 'top'
            ? Math.max(14, Math.min(26, innerW * 0.34))
            : Math.max(14, Math.min(24, innerH * 0.34));

        let bx0 = 0;
        let by0 = 0;
        let bx1 = 0;
        let by1 = 0;
        let hx = 0;
        let hy = 0;
        let lx1 = 0;
        let ly1 = 0;
        let aStart = Math.PI;
        let aEnd = Math.PI * 1.5;

        if (doorSide === 'bottom' || doorSide === 'top') {
          const yEdge = doorSide === 'bottom' ? h / 2 : -h / 2;
          bx0 = -doorSpan / 2;
          bx1 = doorSpan / 2;
          by0 = yEdge;
          by1 = yEdge;
          const dirY =
            doorSide === 'bottom'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          hx = bx1;
          hy = yEdge;
          lx1 = bx1;
          ly1 = yEdge + dirY * doorSpan;
          aStart = dirY < 0 ? Math.PI : Math.PI * 0.5;
          aEnd = dirY < 0 ? Math.PI * 1.5 : Math.PI;
        } else {
          const xEdge = doorSide === 'right' ? w / 2 : -w / 2;
          by0 = -doorSpan / 2;
          by1 = doorSpan / 2;
          bx0 = xEdge;
          bx1 = xEdge;
          const dirX =
            doorSide === 'right'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          hx = xEdge;
          hy = by1;
          lx1 = xEdge + dirX * doorSpan;
          ly1 = by1;
          aStart = dirX < 0 ? Math.PI : Math.PI * 1.5;
          aEnd = dirX < 0 ? Math.PI * 1.5 : Math.PI * 2;
        }

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = wallT * 2.2;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(bx0, by0);
        ctx.lineTo(bx1, by1);
        ctx.stroke();

        if (doorMode === 'door') {
          ctx.setLineDash([3.5, 2.5]);
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(hx, hy, doorSpan, aStart, aEnd, false);
          ctx.stroke();

          ctx.setLineDash([]);
          ctx.strokeStyle = '#334155';
          ctx.lineCap = 'round';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(lx1, ly1);
          ctx.stroke();
        }
      }
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws CanvasAnnotation (`text`, `callout` w/ tail, `note` w/ header band) preserving
 * orientation, fonts, colors, and clean line wrapping without aggressive clipping.
 */
export function drawAnnotationVector(ctx: CanvasRenderingContext2D, ann: CanvasAnnotation): void {
  const annW = Math.max(40, ann.width);
  const annH = Math.max(24, ann.height);
  const fillColor = ann.fillColor ?? (ann.kind === 'text' ? 'transparent' : '#fef9c3');
  const borderColor = ann.borderColor ?? (ann.kind === 'callout' ? '#0284c7' : '#d97706');
  const textColor = ann.textColor ?? '#000000';
  const fontSize = ann.fontSize ?? (ann.kind === 'text' ? 14 : 11);
  const fontFamily = ann.fontFamily ?? DEFAULT_CANVAS_FONT;
  const lineHeight = normalizeTextLineHeight(ann.lineHeight, DEFAULT_ANNOTATION_LINE_HEIGHT);
  const isVertical = ann.orientation === 'vertical';
  const headerH = ann.kind === 'note' ? 26 : ann.kind === 'callout' && ann.title ? 22 : 0;

  ctx.save();
  ctx.translate(ann.x, ann.y);
  ctx.rotate(((ann.rotationDeg ?? 0) * Math.PI) / 180);

  if (ann.kind === 'text') {
    if (fillColor !== 'transparent') {
      drawRoundedRectPath(ctx, -annW / 2, -annH / 2, annW, annH, 4);
      ctx.fillStyle = fillColor;
      ctx.fill();
    }
  } else {
    const bgFill = fillColor === 'transparent' ? '#ffffff' : fillColor;
    drawRoundedRectPath(ctx, -annW / 2, -annH / 2, annW, annH, ann.kind === 'callout' ? 8 : 6);
    ctx.fillStyle = bgFill;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (ann.kind === 'callout') {
      const dir = ann.calloutTailDir ?? 'bottom';
      const hw = annW / 2;
      const hh = annH / 2;
      let tailPts: [number, number][] = [
        [-9, hh - 1],
        [0, hh + 13],
        [9, hh - 1],
      ];
      if (dir === 'top') {
        tailPts = [
          [-9, -hh + 1],
          [0, -hh - 13],
          [9, -hh + 1],
        ];
      } else if (dir === 'left') {
        tailPts = [
          [-hw + 1, -8],
          [-hw - 13, 0],
          [-hw + 1, 8],
        ];
      } else if (dir === 'right') {
        tailPts = [
          [hw - 1, -8],
          [hw + 13, 0],
          [hw - 1, 8],
        ];
      }
      ctx.beginPath();
      ctx.moveTo(tailPts[0][0], tailPts[0][1]);
      ctx.lineTo(tailPts[1][0], tailPts[1][1]);
      ctx.lineTo(tailPts[2][0], tailPts[2][1]);
      ctx.closePath();
      ctx.fillStyle = bgFill;
      ctx.fill();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    if (ann.kind === 'note') {
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = borderColor;
      ctx.fillRect(-annW / 2, -annH / 2, annW, headerH);
      ctx.restore();
    }
  }

  if (headerH > 0 && (ann.title || ann.kind === 'note')) {
    ctx.save();
    ctx.fillStyle = borderColor;
    ctx.font = `bold 10.5px ${fontFamily}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(ann.title || 'ملاحظة', annW / 2 - 8, -annH / 2 + headerH / 2, Math.max(20, annW - 16));
    ctx.restore();
  }

  const bodyPadTop = headerH > 0 ? 6 : 4;
  const bodyPadBottom = 6;
  const bodyW = Math.max(24, annW - 16);
  const bodyH = Math.max(16, annH - headerH - bodyPadTop - bodyPadBottom);
  const bodyCenterY = -annH / 2 + headerH + bodyPadTop + bodyH / 2;

  ctx.save();
  ctx.translate(0, bodyCenterY);
  if (isVertical) {
    ctx.rotate(-Math.PI / 2);
  }
  const availW = isVertical ? bodyH : bodyW;
  const availH = isVertical ? bodyW : bodyH;
  const lineStep = fontSize * lineHeight;
  const maxL = Math.max(1, Math.floor(availH / Math.max(10, lineStep)));
  const weight = ann.kind === 'text' ? 'bold' : 'normal';
  ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = hasArabicCharacters(ann.text) ? 'rtl' : 'ltr';

  const lines = wrapCanvasLines(ctx, ann.text, availW, Math.max(maxL, 4));
  const startY = -((lines.length - 1) * lineStep) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, startY + idx * lineStep);
  });
  ctx.restore();

  ctx.restore();
}
