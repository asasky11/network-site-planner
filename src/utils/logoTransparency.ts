/**
 * Transparent Logo Processing Utility for Professional Reports
 *
 * Ensures organization logos are always added to reports with a true transparent background
 * (PNG alpha channel / transparent SVG) and ZERO solid white backdrop boxes:
 * 1. Already-transparent PNG / SVG / WebP logos keep their exact original transparency untouched.
 * 2. Logos uploaded with a solid background (e.g. JPG or white-backed PNG) automatically have
 *    their outer connected background stripped via 4-connected edge flood-fill with smooth
 *    anti-aliased edge feathering, leaving interior logo details completely intact.
 * 3. Excess empty transparent margins are trimmed cleanly so the logo fits cover/header boxes crisply.
 */

export interface StripBackgroundOptions {
  /** Color distance tolerance (0..120, default 38). Higher removes stronger off-white/compression tint. */
  tolerance?: number;
  /** Anti-alias feather band width beyond tolerance (default 26). */
  feather?: number;
  /**
   * When false (default), automatically strips neutral light/white studio backgrounds and solid black
   * backdrops while protecting intentional colored square emblems. When true, strips any uniform
   * detected border color.
   */
  stripAnyCornerColor?: boolean;
  /** Force stripping even if some border pixels are already transparent. */
  forceStrip?: boolean;
}

export interface ContentBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface StripBackgroundStats {
  alreadyTransparent: boolean;
  modified: boolean;
  removedPixels: number;
  detectedBgRgb: [number, number, number] | null;
  contentBounds: ContentBounds | null;
}

export interface TransparentLogoProcessOptions extends StripBackgroundOptions {
  /** Trim excessive empty transparent padding around the logo (default true). */
  trimTransparentPadding?: boolean;
  /** Maximum width or height when rasterizing to transparent PNG (default 960). */
  maxDimension?: number;
  /** Enable/disable automatic solid background stripping (default true). */
  removeSolidBackground?: boolean;
}

export interface TransparentLogoProcessResult extends StripBackgroundStats {
  dataUrl: string;
  width: number;
  height: number;
  wasSvgPreserved: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function colorDistance(
  r: number,
  g: number,
  b: number,
  bgR: number,
  bgG: number,
  bgB: number
): number {
  const dr = Math.abs(r - bgR);
  const dg = Math.abs(g - bgG);
  const db = Math.abs(b - bgB);
  const maxDiff = Math.max(dr, dg, db);
  const euc = Math.sqrt(dr * dr + dg * dg + db * db) / 1.7320508;
  return maxDiff * 0.65 + euc * 0.35;
}

function computeOpaqueBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 10
): ContentBounds | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[rowOff + x * 4 + 3] >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Pure pixel-level solid background remover operating in-place on RGBA buffer.
 * Safe in Node/Vitest and browser environments with zero DOM dependencies.
 */
export function stripSolidBackgroundFromRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: StripBackgroundOptions = {}
): StripBackgroundStats {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return {
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: null,
    };
  }

  const tolerance = clamp(options.tolerance ?? 38, 6, 120);
  const feather = clamp(options.feather ?? 26, 0, 80);
  const stripAnyCornerColor = Boolean(options.stripAnyCornerColor);
  const forceStrip = Boolean(options.forceStrip);

  // Step 1: Collect border pixel indices
  const borderIndices: number[] = [];
  for (let x = 0; x < width; x++) {
    borderIndices.push(x);
    if (height > 1) borderIndices.push((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    borderIndices.push(y * width);
    if (width > 1) borderIndices.push(y * width + (width - 1));
  }

  let transparentBorderCount = 0;
  let opaqueBorderCount = 0;
  const buckets = new Map<number, { count: number; sumR: number; sumG: number; sumB: number }>();

  for (let i = 0; i < borderIndices.length; i++) {
    const idx = borderIndices[i];
    const off = idx * 4;
    const a = data[off + 3];
    if (a < 20) {
      transparentBorderCount++;
      continue;
    }
    opaqueBorderCount++;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key);
    if (cur) {
      cur.count++;
      cur.sumR += r;
      cur.sumG += g;
      cur.sumB += b;
    } else {
      buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
    }
  }

  const transparentBorderRatio =
    borderIndices.length > 0 ? transparentBorderCount / borderIndices.length : 0;

  if (!forceStrip && transparentBorderRatio >= 0.12) {
    return {
      alreadyTransparent: true,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: computeOpaqueBounds(data, width, height),
    };
  }

  if (opaqueBorderCount === 0 || buckets.size === 0) {
    return {
      alreadyTransparent: true,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: computeOpaqueBounds(data, width, height),
    };
  }

  // Step 2: Detect dominant border color
  let bestBucket = { count: 0, sumR: 0, sumG: 0, sumB: 0 };
  for (const b of buckets.values()) {
    if (b.count > bestBucket.count) bestBucket = b;
  }
  const approxR = bestBucket.sumR / bestBucket.count;
  const approxG = bestBucket.sumG / bestBucket.count;
  const approxB = bestBucket.sumB / bestBucket.count;

  let matchSumR = 0;
  let matchSumG = 0;
  let matchSumB = 0;
  let matchBorderCount = 0;

  for (let i = 0; i < borderIndices.length; i++) {
    const off = borderIndices[i] * 4;
    if (data[off + 3] < 20) continue;
    const d = colorDistance(data[off], data[off + 1], data[off + 2], approxR, approxG, approxB);
    if (d <= Math.max(26, tolerance * 0.85)) {
      matchSumR += data[off];
      matchSumG += data[off + 1];
      matchSumB += data[off + 2];
      matchBorderCount++;
    }
  }

  if (matchBorderCount === 0) {
    return {
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: computeOpaqueBounds(data, width, height),
    };
  }

  const bgR = Math.round(matchSumR / matchBorderCount);
  const bgG = Math.round(matchSumG / matchBorderCount);
  const bgB = Math.round(matchSumB / matchBorderCount);
  const matchingBorderRatio = matchBorderCount / opaqueBorderCount;

  // Guard against full-frame photos without a consistent backdrop
  if (!forceStrip && matchingBorderRatio < 0.45) {
    return {
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: [bgR, bgG, bgB],
      contentBounds: computeOpaqueBounds(data, width, height),
    };
  }

  const maxC = Math.max(bgR, bgG, bgB);
  const minC = Math.min(bgR, bgG, bgB);
  const chroma = maxC - minC;
  const isLightNeutral = minC >= 200 && chroma <= 36;
  const isVeryDarkNeutral = maxC <= 28 && chroma <= 18 && matchingBorderRatio >= 0.78;

  if (!stripAnyCornerColor && !isLightNeutral && !isVeryDarkNeutral) {
    return {
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: [bgR, bgG, bgB],
      contentBounds: computeOpaqueBounds(data, width, height),
    };
  }

  // Step 3: 4-connected BFS flood fill starting strictly from matching border pixels
  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const removed = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (idx: number) => {
    if (visited[idx]) return;
    const off = idx * 4;
    const a = data[off + 3];
    if (a < 20 || colorDistance(data[off], data[off + 1], data[off + 2], bgR, bgG, bgB) <= tolerance) {
      visited[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let i = 0; i < borderIndices.length; i++) {
    trySeed(borderIndices[i]);
  }

  let removedPixels = 0;
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const off = idx * 4;
    if (data[off + 3] > 0) {
      removed[idx] = 1;
      removedPixels++;
    }

    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) trySeed(idx - 1);
    if (x + 1 < width) trySeed(idx + 1);
    if (y > 0) trySeed(idx - width);
    if (y + 1 < height) trySeed(idx + width);
  }

  // Safety guard: never erase the entire logo if almost every pixel matched
  if (removedPixels === 0 || removedPixels >= totalPixels * 0.985) {
    return {
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: [bgR, bgG, bgB],
      contentBounds: computeOpaqueBounds(data, width, height),
    };
  }

  // Commit alpha = 0 for all flood-filled background pixels
  for (let idx = 0; idx < totalPixels; idx++) {
    if (removed[idx]) {
      data[idx * 4 + 3] = 0;
    }
  }

  // Step 4: Smooth anti-aliased 1px edge feathering on immediate neighbors of removed background
  if (feather > 0) {
    const featherEnd = tolerance + feather;
    const featherStart = tolerance * 0.55;
    const featherSpan = Math.max(1, featherEnd - featherStart);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (removed[idx]) continue;
        const off = idx * 4;
        const origA = data[off + 3];
        if (origA === 0) continue;

        let touchesRemoved = false;
        for (let dy = -1; dy <= 1 && !touchesRemoved; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            if (removed[ny * width + nx]) {
              touchesRemoved = true;
              break;
            }
          }
        }

        if (!touchesRemoved) continue;
        const d = colorDistance(data[off], data[off + 1], data[off + 2], bgR, bgG, bgB);
        if (d < featherEnd) {
          const factor = clamp((d - featherStart) / featherSpan, 0, 1);
          data[off + 3] = Math.round(origA * factor);
        }
      }
    }
  }

  return {
    alreadyTransparent: false,
    modified: true,
    removedPixels,
    detectedBgRgb: [bgR, bgG, bgB],
    contentBounds: computeOpaqueBounds(data, width, height),
  };
}

// Small bounded in-memory cache so repeated preview/PDF renders do not re-process the same logo
const processedLogoCache = new Map<string, TransparentLogoProcessResult>();

function makeLogoCacheKey(rawDataUrl: string, opts: TransparentLogoProcessOptions): string {
  const sig = `${rawDataUrl.length}:${rawDataUrl.slice(0, 64)}:${rawDataUrl.slice(-32)}`;
  return `${sig}|t=${opts.tolerance ?? 38}|any=${opts.stripAnyCornerColor ? 1 : 0}|rm=${opts.removeSolidBackground !== false ? 1 : 0}|trim=${opts.trimTransparentPadding !== false ? 1 : 0}`;
}

/**
 * Browser helper: guarantees the returned logo data URL has a transparent background
 * (preserving native SVG/PNG transparency and automatically stripping solid backgrounds
 * from JPG/opaque PNG uploads into a crisp transparent PNG).
 */
export async function ensureTransparentLogoDataUrl(
  rawDataUrl: string,
  options: TransparentLogoProcessOptions = {}
): Promise<TransparentLogoProcessResult> {
  const removeSolidBackground = options.removeSolidBackground !== false;
  const trimTransparentPadding = options.trimTransparentPadding !== false;
  const maxDimension = clamp(options.maxDimension ?? 960, 128, 2048);

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      dataUrl: rawDataUrl,
      width: 0,
      height: 0,
      alreadyTransparent: true,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: null,
      wasSvgPreserved: rawDataUrl.startsWith('data:image/svg+xml'),
    };
  }

  const cacheKey = makeLogoCacheKey(rawDataUrl, options);
  const cached = processedLogoCache.get(cacheKey);
  if (cached) return cached;

  const isSvg = /^data:image\/svg\+xml/i.test(rawDataUrl);

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = rawDataUrl;
  });

  if (!img) {
    return {
      dataUrl: rawDataUrl,
      width: 0,
      height: 0,
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: null,
      wasSvgPreserved: false,
    };
  }

  const natW = Math.max(1, img.naturalWidth || img.width || 512);
  const natH = Math.max(1, img.naturalHeight || img.height || 512);
  const scale = Math.min(1, maxDimension / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      dataUrl: rawDataUrl,
      width: w,
      height: h,
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: null,
      wasSvgPreserved: isSvg,
    };
  }

  // Strictly transparent canvas — NEVER fill white
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let stats: StripBackgroundStats;
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    if (removeSolidBackground) {
      stats = stripSolidBackgroundFromRgba(imgData.data, w, h, options);
      if (stats.modified) {
        ctx.putImageData(imgData, 0, 0);
      }
    } else {
      stats = {
        alreadyTransparent: false,
        modified: false,
        removedPixels: 0,
        detectedBgRgb: null,
        contentBounds: computeOpaqueBounds(imgData.data, w, h),
      };
    }
  } catch {
    return {
      dataUrl: rawDataUrl,
      width: w,
      height: h,
      alreadyTransparent: false,
      modified: false,
      removedPixels: 0,
      detectedBgRgb: null,
      contentBounds: null,
      wasSvgPreserved: isSvg,
    };
  }

  // Native SVG that already has transparent edges stays infinitely crisp as SVG!
  if (isSvg && stats.alreadyTransparent && !stats.modified) {
    const svgResult: TransparentLogoProcessResult = {
      ...stats,
      dataUrl: rawDataUrl,
      width: w,
      height: h,
      wasSvgPreserved: true,
    };
    if (processedLogoCache.size > 16) processedLogoCache.clear();
    processedLogoCache.set(cacheKey, svgResult);
    return svgResult;
  }

  // Optional tight crop around opaque logo pixels (with 2px clean margin)
  let outCanvas = canvas;
  let outW = w;
  let outH = h;
  const bounds = stats.contentBounds;
  if (trimTransparentPadding && bounds) {
    const pad = 2;
    const sx = Math.max(0, bounds.minX - pad);
    const sy = Math.max(0, bounds.minY - pad);
    const ex = Math.min(w - 1, bounds.maxX + pad);
    const ey = Math.min(h - 1, bounds.maxY + pad);
    const cw = ex - sx + 1;
    const ch = ey - sy + 1;
    const trimmedSignificant = cw < w - 8 || ch < h - 8;
    if (trimmedSignificant && cw >= 8 && ch >= 8) {
      const cropped = document.createElement('canvas');
      cropped.width = cw;
      cropped.height = ch;
      const cctx = cropped.getContext('2d');
      if (cctx) {
        cctx.clearRect(0, 0, cw, ch);
        cctx.drawImage(canvas, sx, sy, cw, ch, 0, 0, cw, ch);
        outCanvas = cropped;
        outW = cw;
        outH = ch;
      }
    }
  }

  // Preserve original PNG/WebP untouched if already transparent and no crop/resize needed
  const isAlreadyAlphaFormat = /^data:image\/(png|webp)/i.test(rawDataUrl);
  const outDataUrl =
    !stats.modified && stats.alreadyTransparent && isAlreadyAlphaFormat && outCanvas === canvas && scale === 1
      ? rawDataUrl
      : outCanvas.toDataURL('image/png');

  const result: TransparentLogoProcessResult = {
    ...stats,
    dataUrl: outDataUrl,
    width: outW,
    height: outH,
    wasSvgPreserved: false,
  };

  if (processedLogoCache.size > 16) processedLogoCache.clear();
  processedLogoCache.set(cacheKey, result);
  return result;
}
