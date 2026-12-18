import {
  BomReport,
  ComprehensiveEntityReport,
  FacilityProfile,
  LayerVisibility,
  NetworkScanSession,
  ReportColorThemeId,
  ReportCoverStyleId,
  ReportPageNumberFormat,
  ReportTableStyleId,
  ReportWizardConfig,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import { drawRoundedRectPath, wrapCanvasLines } from './canvasVectorDraw';
import { buildComprehensiveEntityReport } from './entityReport';
import { generateBomReport, generateMultiSiteBomReport } from './bomCalculator';
import { drawIsometricBlueprintIntoBox } from './isometricCanvasDraw';
import { formatDecimal, roundDecimal } from './numberFormat';
import {
  computeFloorPrintMetrics,
  drawEntityMapIntoBox,
  drawVectorBlueprintIntoBox,
  hasFloorContent,
} from './projectExport';
import { getRoomAreaSqMeters } from './roomLayout';
import { sortFloorsArchitecturally } from './floorOrder';
import { ensureTransparentLogoDataUrl } from './logoTransparency';

export interface ReportColorThemeSpec {
  id: ReportColorThemeId;
  labelAr: string;
  primary: string;
  secondary: string;
  accent: string;
  softBg: string;
  border: string;
  darkBg: string;
}

export const REPORT_COLOR_THEMES: Record<ReportColorThemeId, ReportColorThemeSpec> = {
  official_navy: {
    id: 'official_navy',
    labelAr: 'الأزرق الكحلي الرسمي',
    primary: '#0f2a52',
    secondary: '#0369a1',
    accent: '#b45309',
    softBg: '#f0f5fb',
    border: '#cbd5e1',
    darkBg: '#0b1e3b',
  },
  corporate_emerald: {
    id: 'corporate_emerald',
    labelAr: 'الأخضر المؤسسي الرسمي',
    primary: '#064e3b',
    secondary: '#047857',
    accent: '#b45309',
    softBg: '#ecfdf5',
    border: '#a7f3d0',
    darkBg: '#042f24',
  },
  executive_burgundy: {
    id: 'executive_burgundy',
    labelAr: 'العنابي التنفيذي الفاخر',
    primary: '#5c1228',
    secondary: '#9f1239',
    accent: '#a16207',
    softBg: '#fff1f2',
    border: '#fecdd3',
    darkBg: '#3b0a19',
  },
  engineering_slate: {
    id: 'engineering_slate',
    labelAr: 'الرمادي الهندسي المحايد',
    primary: '#1e293b',
    secondary: '#334155',
    accent: '#0284c7',
    softBg: '#f8fafc',
    border: '#cbd5e1',
    darkBg: '#0f172a',
  },
  technical_teal: {
    id: 'technical_teal',
    labelAr: 'البترولي التقني الحديث',
    primary: '#115e59',
    secondary: '#0f766e',
    accent: '#1d4ed8',
    softBg: '#f0fdfa',
    border: '#99f6e4',
    darkBg: '#0a3a37',
  },
};

export interface CmykColorValues {
  c: number; // 0..100
  m: number; // 0..100
  y: number; // 0..100
  k: number; // 0..100
  totalInk: number; // 0..300
}

/**
 * Print-calibrated sRGB (0..255) -> CMYK (0..100%) with K-only black preservation for crisp
 * Arabic text and UCR/GCR Total Ink Limit (TIL <= 300%, FOGRA39 / ISO Coated v2).
 */
export function rgbToCmyk(r: number, g: number, b: number, maxInkPct = 300): CmykColorValues {
  const cr = Math.max(0, Math.min(255, r));
  const cg = Math.max(0, Math.min(255, g));
  const cb = Math.max(0, Math.min(255, b));

  // Pure white -> 0% ink
  if (cr >= 254 && cg >= 254 && cb >= 254) {
    return { c: 0, m: 0, y: 0, k: 0, totalInk: 0 };
  }

  // Pure/near-neutral dark grays and black -> K-only plate so text prints razor sharp without CMY halo
  const maxC = Math.max(cr, cg, cb);
  const minC = Math.min(cr, cg, cb);
  if (maxC - minC <= 6 && maxC <= 92) {
    const k = Math.round(((255 - (cr + cg + cb) / 3) / 255) * 100);
    return { c: 0, m: 0, y: 0, k, totalInk: k };
  }

  const rn = cr / 255;
  const gn = cg / 255;
  const bn = cb / 255;
  const k0 = 1 - Math.max(rn, gn, bn);
  if (k0 >= 0.999) {
    return { c: 0, m: 0, y: 0, k: 100, totalInk: 100 };
  }
  const denom = 1 - k0;
  let c = ((1 - rn - k0) / denom) * 100;
  let m = ((1 - gn - k0) / denom) * 100;
  let y = ((1 - bn - k0) / denom) * 100;
  let k = k0 * 100;

  // Enforce commercial offset Total Ink Limit (default 300% FOGRA39)
  const sum = c + m + y + k;
  if (sum > maxInkPct) {
    const cmySum = c + m + y;
    const allowedCmy = Math.max(0, maxInkPct - k);
    if (cmySum > 0) {
      const ratio = allowedCmy / cmySum;
      c *= ratio;
      m *= ratio;
      y *= ratio;
    } else {
      k = Math.min(100, maxInkPct);
    }
  }

  const rc = Math.round(c);
  const rm = Math.round(m);
  const ry = Math.round(y);
  const rk = Math.round(k);
  return { c: rc, m: rm, y: ry, k: rk, totalInk: rc + rm + ry + rk };
}

export function hexToCmyk(hex: string): CmykColorValues {
  const clean = hex.replace(/^#/, '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { c: 0, m: 0, y: 0, k: 100, totalInk: 100 };
  return rgbToCmyk((num >> 16) & 255, (num >> 8) & 255, num & 255);
}

/**
 * Fast, allocation-efficient RGBA (4 bytes/px) -> Print-Calibrated CMYK (4 bytes/px, 0..255)
 * buffer converter with K-only neutral text preservation and 300% Total Ink Limit.
 */
export function rgbaBufferToCmykBuffer(rgba: Uint8ClampedArray, maxInkByteSum = 765): Uint8Array {
  const pixelCount = Math.floor(rgba.length / 4);
  const out = new Uint8Array(pixelCount * 4);
  for (let i = 0; i < pixelCount; i += 1) {
    const p = i * 4;
    const a = rgba[p + 3];
    // Composite alpha over white paper
    const r = a === 255 ? rgba[p] : Math.round((rgba[p] * a + 255 * (255 - a)) / 255);
    const g = a === 255 ? rgba[p + 1] : Math.round((rgba[p + 1] * a + 255 * (255 - a)) / 255);
    const b = a === 255 ? rgba[p + 2] : Math.round((rgba[p + 2] * a + 255 * (255 - a)) / 255);

    if (r >= 254 && g >= 254 && b >= 254) {
      // Pure paper white -> 0,0,0,0
      continue;
    }

    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    // Neutral / near-neutral dark gray or black -> K-only plate for ultra-crisp print text
    if (maxC - minC <= 6 && maxC <= 96) {
      const gray = (r + g + b) / 3;
      out[p + 3] = Math.max(0, Math.min(255, Math.round(255 - gray)));
      continue;
    }

    const kByte = 255 - maxC;
    if (maxC === 0) {
      out[p + 3] = 255;
      continue;
    }

    let cByte = Math.round(((maxC - r) * 255) / maxC);
    let mByte = Math.round(((maxC - g) * 255) / maxC);
    let yByte = Math.round(((maxC - b) * 255) / maxC);

    const sum = cByte + mByte + yByte + kByte;
    if (sum > maxInkByteSum) {
      const cmySum = cByte + mByte + yByte;
      const allowedCmy = Math.max(0, maxInkByteSum - kByte);
      if (cmySum > 0) {
        const scale = allowedCmy / cmySum;
        cByte = Math.round(cByte * scale);
        mByte = Math.round(mByte * scale);
        yByte = Math.round(yByte * scale);
      }
    }

    out[p] = cByte;
    out[p + 1] = mByte;
    out[p + 2] = yByte;
    out[p + 3] = kByte;
  }
  return out;
}

/**
 * Pure RFC 1950 zlib stream compression using native CompressionStream('deflate') with a
 * zero-dependency valid zlib stored-block fallback so it works in every browser & test runtime.
 */
function buildUncompressedZlib(input: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(input.length / maxBlock));
  const out = new Uint8Array(2 + input.length + numBlocks * 5 + 4);
  let pos = 0;
  // Standard zlib header (CM=8 deflate, CINFO=7 32K window, FCHECK valid)
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  let offset = 0;
  for (let b = 0; b < numBlocks; b += 1) {
    const len = Math.min(maxBlock, input.length - offset);
    const isLast = b === numBlocks - 1 ? 1 : 0;
    out[pos++] = isLast;
    out[pos++] = len & 0xff;
    out[pos++] = (len >> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >> 8) & 0xff;
    if (len > 0) {
      out.set(input.subarray(offset, offset + len), pos);
      pos += len;
      offset += len;
    }
  }

  // Adler-32 checksum (big-endian)
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    s1 = (s1 + input[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  const adler = ((s2 << 16) | s1) >>> 0;
  out[pos++] = (adler >>> 24) & 0xff;
  out[pos++] = (adler >>> 16) & 0xff;
  out[pos++] = (adler >>> 8) & 0xff;
  out[pos++] = adler & 0xff;
  return out.subarray(0, pos);
}

export async function compressZlibDeflate(input: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate');
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(input.byteLength);
      copy.set(input);
      const writePromise = writer.write(copy).then(() => writer.close());
      const reader = cs.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      await writePromise;
      const merged = new Uint8Array(total);
      let cursor = 0;
      for (const c of chunks) {
        merged.set(c, cursor);
        cursor += c.byteLength;
      }
      if (merged.length >= 6) return merged;
    } catch {
      // Fallback below
    }
  }
  return buildUncompressedZlib(input);
}

export interface CmykPdfRasterPage {
  width: number;
  height: number;
  pageWidthPt: number;
  pageHeightPt: number;
  compressedCmykBytes: Uint8Array;
}

export interface RgbPdfRasterPage {
  width: number;
  height: number;
  pageWidthPt: number;
  pageHeightPt: number;
  jpegBytes: Uint8Array;
}

export interface PdfPrintMetadata {
  title?: string;
  author?: string;
  subject?: string;
  includeCropMarksAndBleed?: boolean;
}

function escapePdfLiteralString(raw: string): string {
  // Encode non-ASCII safely as PDF UTF-16BE hex string or ASCII literal
  const hasNonAscii = /[^\x20-\x7E]/.test(raw);
  if (!hasNonAscii) {
    return `(${raw.replace(/([()\\])/g, '\\$1')})`;
  }
  let hex = 'FEFF';
  for (let i = 0; i < raw.length; i += 1) {
    hex += raw.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  }
  return `<${hex}>`;
}

export function getPdfPagePoints(
  pageSize: 'A4' | 'A3',
  orientation: 'portrait' | 'landscape'
): { widthPt: number; heightPt: number } {
  const shortPt = pageSize === 'A3' ? 841.89 : 595.28;
  const longPt = pageSize === 'A3' ? 1190.55 : 841.89;
  return orientation === 'landscape'
    ? { widthPt: longPt, heightPt: shortPt }
    : { widthPt: shortPt, heightPt: longPt };
}

export function getReportCanvasPixels(
  orientation: 'portrait' | 'landscape',
  quality: 'print' | 'preview' = 'print'
): { width: number; height: number } {
  if (quality === 'preview') {
    return orientation === 'landscape'
      ? { width: 1120, height: 792 }
      : { width: 792, height: 1120 };
  }
  // High-DPI 150 DPI A4 canvas (lossless FlateDecode CMYK preserves crisp Arabic text & thin lines)
  return orientation === 'landscape'
    ? { width: 1754, height: 1240 }
    : { width: 1240, height: 1754 };
}

/**
 * Pure zero-dependency PDF 1.4 True `/DeviceCMYK` Print-Ready Builder.
 * Embeds `/ColorSpace /DeviceCMYK` FlateDecode lossless pages, `/OutputIntents` (GTS_PDFX FOGRA39),
 * optional 3mm BleedBox + TrimBox + CMYK registration crop marks, and PDF Info metadata.
 */
export function assembleCmykPagesToPdf(
  pages: CmykPdfRasterPage[],
  meta: PdfPrintMetadata = {}
): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot assemble an empty CMYK PDF without pages.');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (text: string) => pushBytes(encoder.encode(text));

  // PDF 1.4 Header + binary high-byte marker
  pushBytes(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
    ])
  );

  // Object layout:
  // 1 = Catalog, 2 = Pages, 3 = OutputIntent (GTS_PDFX FOGRA39 CMYK), 4 = Info
  // per page i (0..n-1): imgObj = 5 + i*3, contentObj = 6 + i*3, pageObj = 7 + i*3
  const pageObjIds = pages.map((_, i) => 7 + i * 3);
  const totalObjects = 4 + pages.length * 3;
  const xrefOffsets: number[] = new Array(totalObjects + 1).fill(0);

  const beginObj = (id: number) => {
    xrefOffsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };

  // Obj 1: Catalog with CMYK Print OutputIntent
  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R /OutputIntents [3 0 R] >>\nendobj\n');

  // Obj 2: Pages Tree
  beginObj(2);
  pushStr(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );

  // Obj 3: OutputIntent for Commercial CMYK Print (FOGRA39 / ISO Coated v2 300%)
  beginObj(3);
  pushStr(
    '<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (FOGRA39) /RegistryName (http://www.color.org) /OutputCondition (Offset Commercial CMYK Print - ISO Coated v2 300%) /Info (FOGRA39 DeviceCMYK Print-Ready Output) >>\nendobj\n'
  );

  // Obj 4: Document Info Metadata
  beginObj(4);
  pushStr(
    `<< /Title ${escapePdfLiteralString(meta.title || 'NetPlan Engineering Report')} /Author ${escapePdfLiteralString(
      meta.author || 'NetPlan Studio'
    )} /Subject ${escapePdfLiteralString(
      meta.subject || 'Professional Engineering & Network Infrastructure Report (CMYK Print)'
    )} /Creator (NetPlan Professional CMYK Report Studio) /Producer (NetPlan Pure DeviceCMYK PDF 1.4 Engine) >>\nendobj\n`
  );

  const useMarks = Boolean(meta.includeCropMarksAndBleed);
  const bleedPt = useMarks ? 8.5 : 0; // 3mm print bleed
  const markPadPt = useMarks ? 18 : 0; // outer margin for crop marks

  pages.forEach((page, i) => {
    const imgObj = 5 + i * 3;
    const contentObj = 6 + i * 3;
    const pageObj = 7 + i * 3;
    const imName = `Im${i + 1}`;

    beginObj(imgObj);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /FlateDecode /Length ${page.compressedCmykBytes.length} >>\nstream\n`
    );
    pushBytes(page.compressedCmykBytes);
    pushStr('\nendstream\nendobj\n');

    const trimW = page.pageWidthPt;
    const trimH = page.pageHeightPt;
    const mediaW = trimW + (bleedPt + markPadPt) * 2;
    const mediaH = trimH + (bleedPt + markPadPt) * 2;
    const trimX0 = bleedPt + markPadPt;
    const trimY0 = bleedPt + markPadPt;
    const trimX1 = trimX0 + trimW;
    const trimY1 = trimY0 + trimH;

    let contentStream = `q\n${trimW.toFixed(2)} 0 0 ${trimH.toFixed(2)} ${trimX0.toFixed(2)} ${trimY0.toFixed(2)} cm\n/${imName} Do\nQ\n`;

    if (useMarks) {
      const mLen = 10;
      const gap = 3;
      // CMYK crisp registration black crop marks (0 0 0 1 K)
      const lines = [
        // Bottom-left
        `${(trimX0 - gap - mLen).toFixed(2)} ${trimY0.toFixed(2)} m ${(trimX0 - gap).toFixed(2)} ${trimY0.toFixed(2)} l`,
        `${trimX0.toFixed(2)} ${(trimY0 - gap - mLen).toFixed(2)} m ${trimX0.toFixed(2)} ${(trimY0 - gap).toFixed(2)} l`,
        // Bottom-right
        `${(trimX1 + gap).toFixed(2)} ${trimY0.toFixed(2)} m ${(trimX1 + gap + mLen).toFixed(2)} ${trimY0.toFixed(2)} l`,
        `${trimX1.toFixed(2)} ${(trimY0 - gap - mLen).toFixed(2)} m ${trimX1.toFixed(2)} ${(trimY0 - gap).toFixed(2)} l`,
        // Top-left
        `${(trimX0 - gap - mLen).toFixed(2)} ${trimY1.toFixed(2)} m ${(trimX0 - gap).toFixed(2)} ${trimY1.toFixed(2)} l`,
        `${trimX0.toFixed(2)} ${(trimY1 + gap).toFixed(2)} m ${trimX0.toFixed(2)} ${(trimY1 + gap + mLen).toFixed(2)} l`,
        // Top-right
        `${(trimX1 + gap).toFixed(2)} ${trimY1.toFixed(2)} m ${(trimX1 + gap + mLen).toFixed(2)} ${trimY1.toFixed(2)} l`,
        `${trimX1.toFixed(2)} ${(trimY1 + gap).toFixed(2)} m ${trimX1.toFixed(2)} ${(trimY1 + gap + mLen).toFixed(2)} l`,
      ];
      contentStream += `q\n0 0 0 1 K\n0.5 w\n${lines.join('\n')}\nS\nQ\n`;
    }

    const contentBytes = encoder.encode(contentStream);
    beginObj(contentObj);
    pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr('endstream\nendobj\n');

    const boxDict = useMarks
      ? `/MediaBox [0 0 ${mediaW.toFixed(2)} ${mediaH.toFixed(2)}] /BleedBox [${markPadPt.toFixed(2)} ${markPadPt.toFixed(2)} ${(mediaW - markPadPt).toFixed(2)} ${(mediaH - markPadPt).toFixed(2)}] /TrimBox [${trimX0.toFixed(2)} ${trimY0.toFixed(2)} ${trimX1.toFixed(2)} ${trimY1.toFixed(2)}]`
      : `/MediaBox [0 0 ${trimW.toFixed(2)} ${trimH.toFixed(2)}]`;

    beginObj(pageObj);
    pushStr(
      `<< /Type /Page /Parent 2 0 R ${boxDict} /Resources << /XObject << /${imName} ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );
  });

  const xrefStart = offset;
  pushStr(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjects; id += 1) {
    pushStr(`${String(xrefOffsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  );

  const merged = new Uint8Array(offset);
  let cursor = 0;
  for (const c of chunks) {
    merged.set(c, cursor);
    cursor += c.length;
  }
  return merged;
}

/**
 * Pure PDF 1.4 RGB JPEG multi-page assembler supporting portrait/landscape A4/A3 pages.
 */
export function assembleRgbPagesToPdf(
  pages: RgbPdfRasterPage[],
  meta: PdfPrintMetadata = {}
): Uint8Array {
  if (pages.length === 0) throw new Error('Cannot assemble an empty RGB PDF without pages.');
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (text: string) => pushBytes(encoder.encode(text));

  pushBytes(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
    ])
  );

  const pageObjIds = pages.map((_, i) => 6 + i * 3);
  const totalObjects = 3 + pages.length * 3;
  const xrefOffsets: number[] = new Array(totalObjects + 1).fill(0);
  const beginObj = (id: number) => {
    xrefOffsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };

  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  beginObj(2);
  pushStr(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  beginObj(3);
  pushStr(
    `<< /Title ${escapePdfLiteralString(meta.title || 'NetPlan Report')} /Author ${escapePdfLiteralString(
      meta.author || 'NetPlan Studio'
    )} /Creator (NetPlan Report Studio) >>\nendobj\n`
  );

  pages.forEach((page, i) => {
    const imgObj = 4 + i * 3;
    const contentObj = 5 + i * 3;
    const pageObj = 6 + i * 3;
    const imName = `Im${i + 1}`;
    beginObj(imgObj);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const contentStream = `q\n${page.pageWidthPt.toFixed(2)} 0 0 ${page.pageHeightPt.toFixed(2)} 0 0 cm\n/${imName} Do\nQ\n`;
    const cb = encoder.encode(contentStream);
    beginObj(contentObj);
    pushStr(`<< /Length ${cb.length} >>\nstream\n`);
    pushBytes(cb);
    pushStr('endstream\nendobj\n');

    beginObj(pageObj);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.pageWidthPt.toFixed(2)} ${page.pageHeightPt.toFixed(2)}] /Resources << /XObject << /${imName} ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );
  });

  const xrefStart = offset;
  pushStr(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjects; id += 1) {
    pushStr(`${String(xrefOffsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  );

  const merged = new Uint8Array(offset);
  let cursor = 0;
  for (const c of chunks) {
    merged.set(c, cursor);
    cursor += c.length;
  }
  return merged;
}

// ==================== Arabic Page Number & Canvas Typography Helpers ====================

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicIndicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => ARABIC_INDIC_DIGITS[Number(d)] ?? d);
}

export function formatReportPageNumber(
  pageNumber: number,
  totalPages: number,
  format: ReportPageNumberFormat
): string {
  if (format === 'arabic_slash') {
    return `${toArabicIndicDigits(pageNumber)} / ${toArabicIndicDigits(totalPages)}`;
  }
  if (format === 'arabic_word') {
    return `صفحة ${toArabicIndicDigits(pageNumber)} من ${toArabicIndicDigits(totalPages)}`;
  }
  if (format === 'number_only') {
    return toArabicIndicDigits(pageNumber);
  }
  return `${pageNumber} / ${totalPages}`;
}

function ptToCanvasPx(pt: number, canvasWidth: number, orientation: 'portrait' | 'landscape'): number {
  // Base 1240px portrait width = 595.28pt (scale ≈ 2.083 px/pt)
  const basePtWidth = orientation === 'landscape' ? 841.89 : 595.28;
  return Math.max(9, Math.round((pt * canvasWidth) / basePtWidth));
}

function buildFontSpec(
  weight: '400' | '600' | '700' | '800',
  sizePx: number,
  family: string
): string {
  return `${weight} ${sizePx}px "${family}", "IBM Plex Sans Arabic", "Cairo", "Segoe UI", Tahoma, Arial, sans-serif`;
}

async function loadImageOptional(dataUrl: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function loadTransparentLogoOptional(
  config: ReportWizardConfig
): Promise<HTMLImageElement | null> {
  if (!config.logoDataUrl) return null;
  let effectiveUrl = config.logoDataUrl;
  if (config.logoTransparentBg !== false) {
    try {
      const processed = await ensureTransparentLogoDataUrl(config.logoDataUrl, {
        tolerance: config.logoBgTolerance ?? 38,
        stripAnyCornerColor: Boolean(config.logoStripAnyCornerColor),
        removeSolidBackground: true,
        trimTransparentPadding: true,
      });
      effectiveUrl = processed.dataUrl;
    } catch {
      effectiveUrl = config.logoDataUrl;
    }
  }
  return loadImageOptional(effectiveUrl);
}

function drawLogoInBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  box: { x: number; y: number; w: number; h: number },
  align: 'right' | 'center' | 'left' = 'center'
): void {
  const ratio = Math.min(box.w / (img.naturalWidth || img.width || 1), box.h / (img.naturalHeight || img.height || 1));
  const dw = (img.naturalWidth || img.width) * ratio;
  const dh = (img.naturalHeight || img.height) * ratio;
  const dx =
    align === 'right'
      ? box.x + box.w - dw
      : align === 'left'
      ? box.x
      : box.x + (box.w - dw) / 2;
  const dy = box.y + (box.h - dh) / 2;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Pure transparent compositing directly over the cover/header — never draw any background box
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

// ==================== Cover Page Renderer (5 Distinct Professional Designs) ====================

export function drawReportCoverOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: ReportWizardConfig,
  report: ComprehensiveEntityReport,
  logoImg: HTMLImageElement | null
): void {
  const theme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const scale = w / (config.orientation === 'landscape' ? 1754 : 1240);
  const pad = Math.round(72 * scale);
  const style: ReportCoverStyleId = config.coverStyle;
  const isDark = style === 'dark_blueprint';

  ctx.save();
  ctx.direction = 'rtl';

  // Background base
  ctx.fillStyle = isDark ? theme.darkBg : '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Optional subtle architectural grid motif
  if (config.showCoverGridMotif) {
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 42, 82, 0.05)';
    ctx.lineWidth = Math.max(1, scale);
    const step = Math.round(44 * scale);
    for (let gx = 0; gx < w; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Cover Style-Specific Architectural Geometry
  if (style === 'executive_band') {
    // Bold right executive pillar + top accent strip
    const bandW = Math.round(w * 0.075);
    ctx.fillStyle = theme.primary;
    ctx.fillRect(w - bandW, 0, bandW, h);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(w - bandW - Math.round(10 * scale), 0, Math.round(10 * scale), h);
    ctx.fillStyle = theme.softBg;
    ctx.fillRect(0, 0, w - bandW - Math.round(10 * scale), Math.round(h * 0.27));
    ctx.fillStyle = theme.secondary;
    ctx.fillRect(0, Math.round(h * 0.27), w - bandW - Math.round(10 * scale), Math.round(5 * scale));
  } else if (style === 'dark_blueprint') {
    // Technical blueprint inner frame + cyan corner ticks
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = Math.round(2 * scale);
    ctx.strokeRect(pad * 0.55, pad * 0.55, w - pad * 1.1, h - pad * 1.1);
    ctx.fillStyle = theme.secondary;
    ctx.fillRect(pad * 0.55, pad * 0.55, w - pad * 1.1, Math.round(12 * scale));
    ctx.fillStyle = theme.accent;
    ctx.fillRect(w - pad * 0.55 - Math.round(220 * scale), pad * 0.55, Math.round(220 * scale), Math.round(12 * scale));
  } else if (style === 'ministerial_frame') {
    // Formal classic double frame
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = Math.round(6 * scale);
    ctx.strokeRect(pad * 0.5, pad * 0.5, w - pad, h - pad);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = Math.round(2 * scale);
    ctx.strokeRect(pad * 0.65, pad * 0.65, w - pad * 1.3, h - pad * 1.3);
    ctx.fillStyle = theme.softBg;
    ctx.fillRect(pad * 0.72, pad * 0.72, w - pad * 1.44, Math.round(h * 0.23));
  } else if (style === 'modern_split') {
    // Asymmetric modern top header block + diagonal accent stripe
    const hdrH = Math.round(h * 0.34);
    ctx.fillStyle = theme.primary;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, hdrH);
    ctx.lineTo(0, hdrH - Math.round(75 * scale));
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.moveTo(0, hdrH - Math.round(75 * scale));
    ctx.lineTo(w, hdrH);
    ctx.lineTo(w, hdrH + Math.round(14 * scale));
    ctx.lineTo(0, hdrH - Math.round(61 * scale));
    ctx.closePath();
    ctx.fill();
  } else {
    // minimal_print — clean white press-optimized cover with crisp top & bottom rules
    ctx.fillStyle = theme.primary;
    ctx.fillRect(pad, pad * 0.75, w - pad * 2, Math.round(8 * scale));
    ctx.fillStyle = theme.accent;
    ctx.fillRect(w - pad - Math.round(180 * scale), pad * 0.75, Math.round(180 * scale), Math.round(8 * scale));
    ctx.fillStyle = theme.border;
    ctx.fillRect(pad, h - pad * 0.9, w - pad * 2, Math.round(2 * scale));
  }

  const contentRight =
    style === 'executive_band' ? w - Math.round(w * 0.075) - Math.round(48 * scale) : w - pad * 1.15;
  const contentLeft = pad * 1.15;
  const contentWidth = contentRight - contentLeft;
  const headerTextColor =
    isDark || style === 'modern_split' ? '#ffffff' : theme.primary;

  // Logo + Organization Name Header Block
  const logoMaxW = Math.round(185 * scale * (config.logoScale || 1));
  const logoMaxH = Math.round(120 * scale * (config.logoScale || 1));
  const topY = Math.round(pad * 1.05);

  if (logoImg) {
    const logoBox = {
      x:
        config.logoPosition === 'left'
          ? contentLeft
          : config.logoPosition === 'center'
          ? contentLeft + (contentWidth - logoMaxW) / 2
          : contentRight - logoMaxW,
      y: topY,
      w: logoMaxW,
      h: logoMaxH,
    };
    // Render logo directly with transparent background (no opaque white box or backing rectangle)
    drawLogoInBox(ctx, logoImg, logoBox, config.logoPosition);
  }

  // Organization & Classification Badge
  const orgTextAlign: CanvasTextAlign =
    style === 'ministerial_frame' || config.logoPosition === 'center' ? 'center' : 'right';
  const orgX =
    orgTextAlign === 'center'
      ? contentLeft + contentWidth / 2
      : logoImg && config.logoPosition === 'right'
      ? contentRight - logoMaxW - Math.round(24 * scale)
      : contentRight;
  const orgY = logoImg && config.logoPosition === 'center' ? topY + logoMaxH + Math.round(34 * scale) : topY + Math.round(36 * scale);

  ctx.textAlign = orgTextAlign;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = headerTextColor;
  ctx.font = buildFontSpec('800', ptToCanvasPx(14, w, config.orientation), config.fontFamily);
  ctx.fillText(config.organizationName || report.facility.organizationName || 'الجهة / المؤسسة', orgX, orgY);

  // Classification + Reference pill on left top
  const badgeText = `${config.classification || 'رسمي'}${config.referenceNumber ? ` • ${config.referenceNumber}` : ''}`;
  ctx.font = buildFontSpec('700', ptToCanvasPx(9.5, w, config.orientation), config.fontFamily);
  const badgeW = Math.min(contentWidth * 0.48, ctx.measureText(badgeText).width + 32 * scale);
  const badgeH = Math.round(34 * scale);
  const badgeX = contentLeft;
  const badgeY = topY + Math.round(14 * scale);
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 8 * scale);
  ctx.fillStyle = isDark || style === 'modern_split' ? 'rgba(255,255,255,0.16)' : theme.primary;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

  // Main Cover Title & Subtitle Zone
  const titleZoneY =
    style === 'modern_split'
      ? Math.round(h * 0.42)
      : Math.round(h * 0.36);
  const titleAlign: CanvasTextAlign =
    style === 'ministerial_frame' ? 'center' : 'right';
  const titleX = titleAlign === 'center' ? contentLeft + contentWidth / 2 : contentRight;

  const titlePx = ptToCanvasPx(config.coverTitleSizePt || 26, w, config.orientation);
  ctx.font = buildFontSpec('800', titlePx, config.fontFamily);
  ctx.fillStyle = isDark ? '#ffffff' : theme.primary;
  ctx.textAlign = titleAlign;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasLines(
    ctx,
    config.reportTitle || `التقرير الهندسي الشامل — ${report.facility.facilityName}`,
    contentWidth * 0.96,
    3
  );
  let cursorY = titleZoneY;
  for (const line of titleLines) {
    ctx.fillText(line, titleX, cursorY);
    cursorY += Math.round(titlePx * 1.32);
  }

  // Decorative accent underline
  const ruleW = Math.round(140 * scale);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(
    titleAlign === 'center' ? titleX - ruleW / 2 : contentRight - ruleW,
    cursorY + Math.round(6 * scale),
    ruleW,
    Math.round(5 * scale)
  );
  cursorY += Math.round(28 * scale);

  // Subtitle
  const subPx = ptToCanvasPx(Math.max(11, (config.headingSizePt || 16) - 2), w, config.orientation);
  ctx.font = buildFontSpec('600', subPx, config.fontFamily);
  ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
  const subLines = wrapCanvasLines(
    ctx,
    config.reportSubtitle || `${report.facility.facilityName} • ${report.facility.facilityType} • ${report.facility.city || ''}`.replace(/\s*•\s*$/, ''),
    contentWidth * 0.94,
    2
  );
  for (const line of subLines) {
    ctx.fillText(line, titleX, cursorY);
    cursorY += Math.round(subPx * 1.45);
  }

  // Executive KPI Strip on Cover (Quick Project Snapshot)
  const kpiY = Math.max(cursorY + Math.round(28 * scale), Math.round(h * 0.58));
  const kpiItems = [
    { label: 'المباني والمرافق', value: formatDecimal(report.sitesCount, 0) },
    { label: 'الأدوار والغرف', value: `${report.floorsCount} / ${report.roomsCount}` },
    { label: 'النقاط الشبكية', value: formatDecimal(report.wallJacksCount + report.wifiApsCount, 0) },
    { label: 'إجمالي الكوابل', value: `${formatDecimal(report.totalCableMeters, 0)} م` },
  ];
  const kpiGap = Math.round(14 * scale);
  const kpiW = (contentWidth - kpiGap * (kpiItems.length - 1)) / kpiItems.length;
  const kpiH = Math.round(84 * scale);

  kpiItems.forEach((item, idx) => {
    const kx = contentRight - (idx + 1) * kpiW - idx * kpiGap;
    drawRoundedRectPath(ctx, kx, kpiY, kpiW, kpiH, 10 * scale);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : theme.softBg;
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.3)' : theme.border;
    ctx.lineWidth = Math.max(1, scale);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDark ? '#38bdf8' : theme.primary;
    ctx.font = buildFontSpec('800', ptToCanvasPx(15, w, config.orientation), config.fontFamily);
    ctx.fillText(item.value, kx + kpiW / 2, kpiY + kpiH * 0.42);
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.font = buildFontSpec('600', ptToCanvasPx(9, w, config.orientation), config.fontFamily);
    ctx.fillText(item.label, kx + kpiW / 2, kpiY + kpiH * 0.76);
  });

  // Formal Metadata Box at Bottom of Cover
  const metaH = Math.round(150 * scale);
  const metaY = h - pad - metaH;
  drawRoundedRectPath(ctx, contentLeft, metaY, contentWidth, metaH, 12 * scale);
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.35)' : theme.border;
  ctx.lineWidth = Math.max(1.2, 1.5 * scale);
  ctx.stroke();

  const metaRows = [
    [
      { label: 'إعداد المهندس', value: config.preparedBy || report.facility.contactEngineer || 'الفريق الهندسي' },
      { label: 'الاعتماد والمراجعة', value: config.approvedBy || 'إدارة تقنية المعلومات والشبكات' },
    ],
    [
      { label: 'تاريخ الإصدار', value: config.issueDate || new Date().toISOString().slice(0, 10) },
      {
        label: 'ملف ألوان الطباعة',
        value:
          config.colorProfile === 'cmyk_fogra39'
            ? 'CMYK Print-Ready (FOGRA39 • TIL ≤ 300%)'
            : 'RGB Screen Preview',
      },
    ],
  ];

  const cellW = contentWidth / 2;
  const rowH = metaH / 2;
  metaRows.forEach((row, rIdx) => {
    row.forEach((cell, cIdx) => {
      const cx = contentRight - cIdx * cellW - Math.round(20 * scale);
      const cy = metaY + rIdx * rowH + Math.round(22 * scale);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = buildFontSpec('600', ptToCanvasPx(8.5, w, config.orientation), config.fontFamily);
      ctx.fillText(cell.label, cx, cy);
      ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
      ctx.font = buildFontSpec('700', ptToCanvasPx(10.5, w, config.orientation), config.fontFamily);
      ctx.fillText(cell.value, cx, cy + Math.round(22 * scale));
    });
  });

  // Approval Stamp Badge when Approved
  if (config.approvalStatus === 'approved') {
    const stampW = Math.round(210 * scale);
    const stampH = Math.round(44 * scale);
    const sx = contentLeft + Math.round(16 * scale);
    const sy = metaY - stampH - Math.round(14 * scale);
    drawRoundedRectPath(ctx, sx, sy, stampW, stampH, 8 * scale);
    ctx.fillStyle = '#ecfdf5';
    ctx.fill();
    ctx.strokeStyle = '#047857';
    ctx.lineWidth = Math.round(2 * scale);
    ctx.stroke();
    ctx.fillStyle = '#065f46';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = buildFontSpec('800', ptToCanvasPx(10, w, config.orientation), config.fontFamily);
    ctx.fillText('✓ معتمد للطباعة النهائية', sx + stampW / 2, sy + stampH / 2 + 1);
  }

  ctx.restore();
}

// ==================== Running Header, Footer & Page Numbering ====================

function drawRunningChrome(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: ReportWizardConfig,
  pageNumber: number,
  totalPages: number,
  sectionTitle: string,
  logoImg: HTMLImageElement | null
): { contentTop: number; contentBottom: number; padX: number } {
  const theme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const scale = w / (config.orientation === 'landscape' ? 1754 : 1240);
  const padX = Math.round(58 * scale);
  const headerH = Math.round(64 * scale);
  const footerH = Math.round(48 * scale);

  ctx.save();
  ctx.direction = 'rtl';

  // Running Header
  if (config.showRunningHeader) {
    ctx.fillStyle = theme.softBg;
    ctx.fillRect(0, 0, w, headerH);
    ctx.fillStyle = theme.primary;
    ctx.fillRect(0, headerH - Math.round(3 * scale), w, Math.round(3 * scale));

    if (logoImg) {
      drawLogoInBox(
        ctx,
        logoImg,
        { x: w - padX - Math.round(52 * scale), y: Math.round(10 * scale), w: Math.round(52 * scale), h: headerH - Math.round(20 * scale) },
        'right'
      );
    }

    const textRight = logoImg ? w - padX - Math.round(64 * scale) : w - padX;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.primary;
    ctx.font = buildFontSpec('800', ptToCanvasPx(10, w, config.orientation), config.fontFamily);
    ctx.fillText(
      (config.reportTitle || 'التقرير الهندسي').slice(0, 62),
      textRight,
      headerH * 0.36
    );
    ctx.fillStyle = '#475569';
    ctx.font = buildFontSpec('600', ptToCanvasPx(8.5, w, config.orientation), config.fontFamily);
    ctx.fillText(sectionTitle, textRight, headerH * 0.72);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = buildFontSpec('700', ptToCanvasPx(8.5, w, config.orientation), config.fontFamily);
    ctx.fillText(
      `${config.organizationName || ''}${config.referenceNumber ? ` • ${config.referenceNumber}` : ''}`,
      padX,
      headerH * 0.52
    );
  }

  // Running Footer
  if (config.showRunningFooter) {
    ctx.fillStyle = theme.border;
    ctx.fillRect(padX, h - footerH, w - padX * 2, Math.max(1, scale));
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#475569';
    ctx.font = buildFontSpec('600', ptToCanvasPx(8, w, config.orientation), config.fontFamily);

    // Avoid colliding with page number corner
    const numPos = config.showPageNumbers ? config.pageNumberPosition : null;
    if (numPos !== 'bottom-right') {
      ctx.textAlign = 'right';
      ctx.fillText(
        `${config.classification || 'رسمي'} • ${config.issueDate || ''}`,
        w - padX,
        h - footerH * 0.45
      );
    }
    if (numPos !== 'bottom-left') {
      ctx.textAlign = 'left';
      ctx.fillText(
        config.colorProfile === 'cmyk_fogra39' ? 'CMYK Print-Ready • NetPlan' : 'NetPlan Report Studio',
        padX,
        h - footerH * 0.45
      );
    }
  }

  // Page Number Placement in User's Exact Chosen Position
  const shouldDrawNumber =
    config.showPageNumbers && !(config.excludeCoverPageNumber && pageNumber === 1);
  if (shouldDrawNumber) {
    const displayedNum = config.excludeCoverPageNumber ? Math.max(1, pageNumber - 1) : pageNumber;
    const displayedTotal = config.excludeCoverPageNumber
      ? Math.max(1, totalPages - 1)
      : totalPages;
    const label = formatReportPageNumber(displayedNum, displayedTotal, config.pageNumberFormat);

    ctx.font = buildFontSpec('800', ptToCanvasPx(9, w, config.orientation), config.fontFamily);
    const pillW = ctx.measureText(label).width + Math.round(22 * scale);
    const pillH = Math.round(24 * scale);

    const isTop = config.pageNumberPosition.startsWith('top-');
    const py = isTop
      ? Math.round((headerH - pillH) / 2)
      : Math.round(h - footerH * 0.48 - pillH / 2);

    let px = Math.round((w - pillW) / 2);
    if (config.pageNumberPosition.endsWith('-right')) {
      px = w - padX - pillW;
    } else if (config.pageNumberPosition.endsWith('-left')) {
      px = padX;
    }

    drawRoundedRectPath(ctx, px, py, pillW, pillH, 6 * scale);
    ctx.fillStyle = theme.primary;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 1);
  }

  ctx.restore();
  return {
    contentTop: config.showRunningHeader ? headerH + Math.round(22 * scale) : Math.round(48 * scale),
    contentBottom: h - footerH - Math.round(18 * scale),
    padX,
  };
}

// ==================== Table Drawing Engine (5 Selectable Styles) ====================

export interface ReportTableColumn {
  header: string;
  widthRatio: number;
  align?: 'right' | 'center' | 'left';
}

function drawStyledTableSlice(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; maxBottom: number },
  title: string,
  columns: ReportTableColumn[],
  rows: string[][],
  startRowIdx: number,
  config: ReportWizardConfig,
  canvasWidth: number
): { nextRowIdx: number; endY: number } {
  const theme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const scale = canvasWidth / (config.orientation === 'landscape' ? 1754 : 1240);
  const style: ReportTableStyleId = config.tableStyle;
  const bodyPx = ptToCanvasPx(Math.max(8, config.bodySizePt - 1), canvasWidth, config.orientation);
  const subHeadPx = ptToCanvasPx(config.subheadingSizePt || 13, canvasWidth, config.orientation);

  ctx.save();
  ctx.direction = 'rtl';

  let y = box.y;

  // Section / Table heading
  if (title) {
    ctx.fillStyle = theme.primary;
    ctx.font = buildFontSpec('800', subHeadPx, config.fontFamily);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(title, box.x + box.w, y);
    y += Math.round(subHeadPx * 1.45);
  }

  const hdrH = Math.round((style === 'dense_audit' ? 30 : 38) * scale);
  const rowH = Math.round((style === 'dense_audit' ? 27 : 34) * scale);
  const colWidths = columns.map((c) => Math.round(c.widthRatio * box.w));
  const widthDiff = box.w - colWidths.reduce((a, b) => a + b, 0);
  if (colWidths.length > 0) colWidths[0] += widthDiff;

  // Table Header Row
  if (style === 'minimal_lines') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(box.x, y, box.w, hdrH);
    ctx.fillStyle = theme.primary;
    ctx.fillRect(box.x, y + hdrH - Math.round(3 * scale), box.w, Math.round(3 * scale));
  } else if (style === 'modern_cards') {
    drawRoundedRectPath(ctx, box.x, y, box.w, hdrH, 8 * scale);
    ctx.fillStyle = theme.secondary;
    ctx.fill();
  } else {
    ctx.fillStyle = theme.primary;
    ctx.fillRect(box.x, y, box.w, hdrH);
  }

  ctx.font = buildFontSpec('800', Math.max(10, bodyPx), config.fontFamily);
  ctx.fillStyle = style === 'minimal_lines' ? theme.primary : '#ffffff';
  ctx.textBaseline = 'middle';

  let colRight = box.x + box.w;
  columns.forEach((col, cIdx) => {
    const cw = colWidths[cIdx];
    const align = col.align ?? 'right';
    ctx.textAlign = align;
    const tx =
      align === 'center'
        ? colRight - cw / 2
        : align === 'left'
        ? colRight - cw + Math.round(8 * scale)
        : colRight - Math.round(8 * scale);
    ctx.fillText(col.header, tx, y + hdrH / 2);
    if (style === 'bordered_grid' || style === 'dense_audit') {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = Math.max(1, scale);
      ctx.beginPath();
      ctx.moveTo(colRight - cw, y);
      ctx.lineTo(colRight - cw, y + hdrH);
      ctx.stroke();
    }
    colRight -= cw;
  });

  y += hdrH + (style === 'modern_cards' ? Math.round(5 * scale) : 0);

  // Data Rows
  let idx = startRowIdx;
  while (idx < rows.length && y + rowH <= box.maxBottom) {
    const row = rows[idx];
    const isAlt = idx % 2 === 1;

    if (style === 'modern_cards') {
      drawRoundedRectPath(ctx, box.x, y, box.w, rowH - Math.round(3 * scale), 6 * scale);
      ctx.fillStyle = isAlt ? theme.softBg : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = Math.max(1, scale * 0.85);
      ctx.stroke();
    } else {
      ctx.fillStyle =
        style === 'executive_striped' || style === 'dense_audit'
          ? isAlt
            ? theme.softBg
            : '#ffffff'
          : '#ffffff';
      ctx.fillRect(box.x, y, box.w, rowH);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = Math.max(1, scale * 0.85);
      if (style === 'bordered_grid' || style === 'dense_audit') {
        ctx.strokeRect(box.x, y, box.w, rowH);
      } else {
        ctx.beginPath();
        ctx.moveTo(box.x, y + rowH);
        ctx.lineTo(box.x + box.w, y + rowH);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = buildFontSpec('600', Math.max(9.5, bodyPx), config.fontFamily);
    ctx.textBaseline = 'middle';

    let cx = box.x + box.w;
    columns.forEach((col, cIdx) => {
      const cw = colWidths[cIdx];
      const cellVal = String(row[cIdx] ?? '—');
      const align = col.align ?? 'right';
      ctx.textAlign = align;
      const tx =
        align === 'center'
          ? cx - cw / 2
          : align === 'left'
          ? cx - cw + Math.round(8 * scale)
          : cx - Math.round(8 * scale);

      // Truncate cleanly to fit column width
      let fitted = cellVal;
      const maxTxtW = cw - Math.round(14 * scale);
      while (fitted.length > 3 && ctx.measureText(fitted).width > maxTxtW) {
        fitted = `${fitted.slice(0, -2)}…`;
      }
      ctx.fillText(fitted, tx, y + rowH / 2);

      if (style === 'bordered_grid' || style === 'dense_audit') {
        ctx.strokeStyle = theme.border;
        ctx.beginPath();
        ctx.moveTo(cx - cw, y);
        ctx.lineTo(cx - cw, y + rowH);
        ctx.stroke();
      }
      cx -= cw;
    });

    y += rowH;
    idx += 1;
  }

  ctx.restore();
  return { nextRowIdx: idx, endY: y + Math.round(16 * scale) };
}

// ==================== Statistics Cards & Vector Charts Renderer ====================

function drawStatsAndChartsContent(
  ctx: CanvasRenderingContext2D,
  area: { x: number; y: number; w: number; h: number },
  config: ReportWizardConfig,
  report: ComprehensiveEntityReport,
  bom: BomReport,
  canvasWidth: number
): void {
  const theme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const scale = canvasWidth / (config.orientation === 'landscape' ? 1754 : 1240);
  let y = area.y;

  ctx.save();
  ctx.direction = 'rtl';

  // KPI Statistics Block
  if (config.statsStyle !== 'none') {
    const kpis = [
      { label: 'المباني والمرافق', value: formatDecimal(report.sitesCount, 0), sub: `${report.floorsCount} دور` },
      { label: 'إجمالي الغرف', value: formatDecimal(report.roomsCount, 0), sub: `${report.desksCount} مكتب` },
      { label: 'نقاط الشبكة (RJ45)', value: formatDecimal(report.keystoneJacksCount, 0), sub: `${report.wallJacksCount} مخرج` },
      { label: 'السويتشات والكبائن', value: `${report.switchesCount} / ${report.racksCount}`, sub: `${report.wifiApsCount} Wi-Fi` },
      { label: 'أمتار النحاس', value: `${formatDecimal(report.totalCopperMeters, 0)} م`, sub: `${bom.cableRolls305m} لفة 305م` },
      { label: 'أمتار الألياف', value: `${formatDecimal(report.totalFiberMeters, 0)} م`, sub: `${report.fiberExtensions.length} مسار` },
    ];

    if (config.statsStyle === 'compact_bar') {
      const barH = Math.round(68 * scale);
      drawRoundedRectPath(ctx, area.x, y, area.w, barH, 10 * scale);
      ctx.fillStyle = theme.softBg;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = Math.max(1, scale);
      ctx.stroke();

      const segW = area.w / kpis.length;
      kpis.forEach((k, i) => {
        const sx = area.x + area.w - (i + 1) * segW;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = theme.primary;
        ctx.font = buildFontSpec('800', ptToCanvasPx(12.5, canvasWidth, config.orientation), config.fontFamily);
        ctx.fillText(k.value, sx + segW / 2, y + barH * 0.36);
        ctx.fillStyle = '#334155';
        ctx.font = buildFontSpec('600', ptToCanvasPx(8, canvasWidth, config.orientation), config.fontFamily);
        ctx.fillText(k.label, sx + segW / 2, y + barH * 0.72);
      });
      y += barH + Math.round(22 * scale);
    } else {
      // Prominent KPI Cards (3 cols x 2 rows in portrait, 6 cols in landscape)
      const cols = config.orientation === 'landscape' ? 6 : 3;
      const gap = Math.round(12 * scale);
      const cardW = (area.w - gap * (cols - 1)) / cols;
      const cardH = Math.round(88 * scale);
      kpis.forEach((k, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = area.x + area.w - (col + 1) * cardW - col * gap;
        const cy = y + row * (cardH + gap);

        drawRoundedRectPath(ctx, cx, cy, cardW, cardH, 10 * scale);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = Math.max(1.2, scale);
        ctx.stroke();

        ctx.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        ctx.fillRect(cx + cardW - Math.round(6 * scale), cy + Math.round(10 * scale), Math.round(6 * scale), cardH - Math.round(20 * scale));

        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        ctx.font = buildFontSpec('700', ptToCanvasPx(8.5, canvasWidth, config.orientation), config.fontFamily);
        ctx.fillText(k.label, cx + cardW - Math.round(16 * scale), cy + Math.round(12 * scale));

        ctx.fillStyle = theme.primary;
        ctx.font = buildFontSpec('800', ptToCanvasPx(14, canvasWidth, config.orientation), config.fontFamily);
        ctx.fillText(k.value, cx + cardW - Math.round(16 * scale), cy + Math.round(35 * scale));

        ctx.fillStyle = '#64748b';
        ctx.font = buildFontSpec('600', ptToCanvasPx(8, canvasWidth, config.orientation), config.fontFamily);
        ctx.fillText(k.sub, cx + cardW - Math.round(16 * scale), cy + Math.round(64 * scale));
      });
      const rowsUsed = Math.ceil(kpis.length / cols);
      y += rowsUsed * cardH + (rowsUsed - 1) * gap + Math.round(24 * scale);
    }
  }

  // Vector Charts Zone
  const remainingH = area.y + area.h - y;
  if (remainingH < Math.round(160 * scale)) {
    ctx.restore();
    return;
  }

  const activeCharts: Array<'cable' | 'buildings' | 'devices'> = [];
  if (config.showCableChart) activeCharts.push('cable');
  if (config.showBuildingsChart) activeCharts.push('buildings');
  if (config.showDevicesChart) activeCharts.push('devices');
  if (activeCharts.length === 0) {
    ctx.restore();
    return;
  }

  const chartGap = Math.round(16 * scale);
  const chartCols = config.orientation === 'landscape' ? Math.min(3, activeCharts.length) : Math.min(2, activeCharts.length);
  const chartRows = Math.ceil(activeCharts.length / chartCols);
  const chartW = (area.w - chartGap * (chartCols - 1)) / chartCols;
  const chartH = Math.min(Math.round(270 * scale), (remainingH - chartGap * (chartRows - 1)) / chartRows);

  activeCharts.forEach((kind, idx) => {
    const col = idx % chartCols;
    const row = Math.floor(idx / chartCols);
    const bx = area.x + area.w - (col + 1) * chartW - col * chartGap;
    const by = y + row * (chartH + chartGap);

    drawRoundedRectPath(ctx, bx, by, chartW, chartH, 12 * scale);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = Math.max(1, scale);
    ctx.stroke();

    const innerPad = Math.round(18 * scale);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.primary;
    ctx.font = buildFontSpec('800', ptToCanvasPx(10.5, canvasWidth, config.orientation), config.fontFamily);

    const chartTitle =
      kind === 'cable'
        ? 'توزيع أطوال الكوابل (النحاس مقابل الألياف)'
        : kind === 'buildings'
        ? 'النقاط الشبكية حسب المباني والمرافق'
        : 'توزيع الأجهزة والمعدات الشبكية';
    ctx.fillText(chartTitle, bx + chartW - innerPad, by + innerPad);

    const bars: Array<{ label: string; value: number; unit: string; color: string }> =
      kind === 'cable'
        ? [
            { label: 'كوابل نحاسية (Copper)', value: roundDecimal(report.totalCopperMeters, 1), unit: 'م', color: theme.secondary },
            { label: 'ألياف بصرية (Fiber)', value: roundDecimal(report.totalFiberMeters, 1), unit: 'م', color: theme.accent },
            { label: 'الربط بين المباني', value: roundDecimal(report.crossBuildingCablesCount, 0), unit: 'مسار', color: theme.primary },
          ]
        : kind === 'buildings'
        ? report.siteBreakdowns.slice(0, 5).map((sr, sIdx) => ({
            label: sr.siteName,
            value: sr.wallJacksCount + sr.wifiApsCount,
            unit: 'نقطة',
            color: sIdx % 2 === 0 ? theme.primary : theme.secondary,
          }))
        : [
            { label: 'مخارج جدارية', value: report.wallJacksCount, unit: '', color: theme.primary },
            { label: 'أجهزة كمبيوتر', value: report.computersCount, unit: '', color: theme.secondary },
            { label: 'طابعات شبكية', value: report.printersCount, unit: '', color: theme.accent },
            { label: 'نقاط Wi-Fi', value: report.wifiApsCount, unit: '', color: '#0284c7' },
            { label: 'سويتشات', value: report.switchesCount, unit: '', color: '#4f46e5' },
          ];

    const maxVal = Math.max(1, ...bars.map((b) => b.value));
    const listTop = by + Math.round(48 * scale);
    const barSpace = (chartH - Math.round(64 * scale)) / Math.max(1, bars.length);
    const barMaxW = chartW - innerPad * 2;

    bars.forEach((bar, bIdx) => {
      const rowY = listTop + bIdx * barSpace;
      ctx.fillStyle = '#1e293b';
      ctx.font = buildFontSpec('700', ptToCanvasPx(8.5, canvasWidth, config.orientation), config.fontFamily);
      ctx.textAlign = 'right';
      ctx.fillText(bar.label.slice(0, 26), bx + chartW - innerPad, rowY);

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.primary;
      ctx.fillText(
        `${formatDecimal(bar.value, bar.value % 1 === 0 ? 0 : 1)}${bar.unit ? ` ${bar.unit}` : ''}`,
        bx + innerPad,
        rowY
      );

      const trackY = rowY + Math.round(18 * scale);
      const trackH = Math.round(10 * scale);
      drawRoundedRectPath(ctx, bx + innerPad, trackY, barMaxW, trackH, 5 * scale);
      ctx.fillStyle = theme.softBg;
      ctx.fill();

      const fillW = Math.max(Math.round(6 * scale), Math.round((bar.value / maxVal) * barMaxW));
      drawRoundedRectPath(ctx, bx + chartW - innerPad - fillW, trackY, fillW, trackH, 5 * scale);
      ctx.fillStyle = bar.color;
      ctx.fill();
    });
  });

  ctx.restore();
}

// ==================== Blueprint + Per-Blueprint Data Sheet Page Renderer ====================

function drawFloorBlueprintAndDataPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  _h: number,
  area: { x: number; y: number; w: number; h: number },
  site: SiteFloorPlan,
  allSites: SiteFloorPlan[],
  subFacilities: SubFacility[],
  config: ReportWizardConfig,
  layers: Partial<LayerVisibility>
): void {
  const theme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const scale = w / (config.orientation === 'landscape' ? 1754 : 1240);
  const sub = subFacilities.find((sf) => sf.id === site.subFacilityId);
  const metrics = computeFloorPrintMetrics(site, allSites);
  const floorBom = generateBomReport(site, undefined, undefined, allSites);
  const drawnAreaSqM = roundDecimal(
    site.rooms.reduce((acc, r) => acc + getRoomAreaSqMeters(r, site.pixelsPerMeter), 0),
    1
  );
  const computersCount = site.elements.filter((e) => e.type === 'computer').length;
  const printersCount = site.elements.filter((e) => e.type === 'printer').length;
  const racksCount = site.elements.filter((e) => e.type === 'rack').length;
  const switchesCount = site.elements.filter((e) => e.type === 'switch').length;
  const serversCount = site.elements.filter((e) => e.type === 'server').length;
  const wallJacksCount = site.elements.filter((e) => e.type === 'wallJack').length;
  const wifiCount = site.elements.filter((e) => e.type === 'wifiAp').length;
  const extensionsCount = site.buildingExtensions?.length ?? 0;
  const accessoriesCount = site.buildingSymbols?.length ?? 0;

  ctx.save();
  ctx.direction = 'rtl';

  // Blueprint Title Bar
  const titleBarH = Math.round(44 * scale);
  drawRoundedRectPath(ctx, area.x, area.y, area.w, titleBarH, 8 * scale);
  ctx.fillStyle = theme.primary;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = buildFontSpec('800', ptToCanvasPx(11.5, w, config.orientation), config.fontFamily);
  ctx.fillText(
    `المخطط الهندسي: ${sub ? `${sub.name} (${sub.code}) — ` : ''}${site.name} (${site.siteCode})`,
    area.x + area.w - Math.round(16 * scale),
    area.y + titleBarH / 2
  );
  ctx.textAlign = 'left';
  ctx.font = buildFontSpec('700', ptToCanvasPx(9, w, config.orientation), config.fontFamily);
  ctx.fillText(
    `المقياس: 1م = ${site.pixelsPerMeter}px • المساحة: ${formatDecimal(drawnAreaSqM, 1)} م²`,
    area.x + Math.round(16 * scale),
    area.y + titleBarH / 2
  );

  const dataCardH = config.includeBlueprintDataCard ? Math.round(165 * scale) : 0;
  const gap = Math.round(14 * scale);
  const bpBox = {
    x: area.x,
    y: area.y + titleBarH + Math.round(10 * scale),
    w: area.w,
    h: area.h - titleBarH - Math.round(10 * scale) - (dataCardH > 0 ? dataCardH + gap : 0),
  };

  // Frame and Render Real Drawn Blueprint
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bpBox.x, bpBox.y, bpBox.w, bpBox.h);
  drawVectorBlueprintIntoBox(ctx, site, bpBox, {
    allSites,
    subFacilities,
    layers,
    showAllLabels: layers.showElementLabels ?? true,
  });
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = Math.max(1.5, 1.5 * scale);
  ctx.strokeRect(bpBox.x, bpBox.y, bpBox.w, bpBox.h);

  // Per-Blueprint Data Sheet Card underneath
  if (config.includeBlueprintDataCard) {
    const cardY = bpBox.y + bpBox.h + gap;
    drawRoundedRectPath(ctx, area.x, cardY, area.w, dataCardH, 10 * scale);
    ctx.fillStyle = theme.softBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = Math.max(1, scale);
    ctx.stroke();

    ctx.fillStyle = theme.primary;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = buildFontSpec('800', ptToCanvasPx(10, w, config.orientation), config.fontFamily);
    ctx.fillText(
      `بيانات ومؤشرات المخطط — ${site.name} (${site.siteCode})`,
      area.x + area.w - Math.round(16 * scale),
      cardY + Math.round(12 * scale)
    );

    const cells = [
      { k: 'المبنى / المرفق', v: sub ? `${sub.name} (${sub.code})` : 'المبنى الرئيسي' },
      {
        k: 'الغرف والمكاتب والملحقات',
        v: `${site.rooms.length} غرفة • ${site.desks.length} مكتب${
          extensionsCount > 0 ? ` • ${extensionsCount} ملحق` : ''
        }${accessoriesCount > 0 ? ` • ${accessoriesCount} إضافة` : ''}`,
      },
      { k: 'إجمالي المساحة', v: `${formatDecimal(drawnAreaSqM, 1)} م²` },
      { k: 'نقاط الشبكة (مخارج)', v: `${wallJacksCount} مخرج • ${wifiCount} Wi-Fi` },
      {
        k: 'الكبائن والسويتشات والخوادم',
        v: `${racksCount} كابينة • ${switchesCount} سويتش${serversCount > 0 ? ` • ${serversCount} سيرفر` : ''}`,
      },
      { k: 'الكمبيوترات والطابعات', v: `${computersCount} كمبيوتر • ${printersCount} طابعة` },
      { k: 'كوابل النحاس', v: `${formatDecimal(floorBom.totalCopperMeters ?? 0, 1)} م` },
      { k: 'الألياف البصرية', v: `${formatDecimal(floorBom.totalFiberMeters ?? 0, 1)} م (${metrics.cablesCount} مسار)` },
    ];

    const cols = 4;
    const cellGap = Math.round(10 * scale);
    const cw = (area.w - Math.round(32 * scale) - cellGap * (cols - 1)) / cols;
    const ch = Math.round(52 * scale);
    const startY = cardY + Math.round(40 * scale);

    cells.forEach((cell, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = area.x + area.w - Math.round(16 * scale) - (col + 1) * cw - col * cellGap;
      const cy = startY + row * (ch + Math.round(8 * scale));
      drawRoundedRectPath(ctx, cx, cy, cw, ch, 7 * scale);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = Math.max(0.8, scale * 0.8);
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#64748b';
      ctx.font = buildFontSpec('600', ptToCanvasPx(7.8, w, config.orientation), config.fontFamily);
      ctx.fillText(cell.k, cx + cw - Math.round(8 * scale), cy + Math.round(7 * scale));

      ctx.fillStyle = '#0f172a';
      ctx.font = buildFontSpec('800', ptToCanvasPx(9, w, config.orientation), config.fontFamily);
      ctx.fillText(cell.v, cx + cw - Math.round(8 * scale), cy + Math.round(26 * scale));
    });
  }

  ctx.restore();
}

// ==================== Full Multi-Page Report Orchestrator ====================

export interface BuildProfessionalReportPayload {
  config: ReportWizardConfig;
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
  activeSiteId: string;
  layers?: Partial<LayerVisibility>;
  latestNetworkScan?: NetworkScanSession | null;
}

/**
 * Renders a single live preview page ('cover' | 'content' | 'blueprint') directly onto a target
 * HTML canvas element so Step 6 preview matches the exported CMYK PDF 1:1.
 */
export async function renderWizardPreviewToCanvas(
  canvas: HTMLCanvasElement,
  mode: 'cover' | 'content' | 'blueprint',
  payload: BuildProfessionalReportPayload
): Promise<void> {
  const { config, facility, subFacilities, sites, activeSiteId, layers } = payload;
  const dims = getReportCanvasPixels(config.orientation, 'preview');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const report = buildComprehensiveEntityReport({ facility, subFacilities, sites });
  const bom = generateMultiSiteBomReport(sites, facility.facilityName, facility.siteCode, facility);
  const logoImg = await loadTransparentLogoOptional(config);

  if (mode === 'cover') {
    drawReportCoverOnCanvas(ctx, dims.width, dims.height, config, report, logoImg);
    if (config.showPageNumbers && !config.excludeCoverPageNumber) {
      drawRunningChrome(ctx, dims.width, dims.height, { ...config, showRunningHeader: false, showRunningFooter: false }, 1, 6, 'الغلاف', logoImg);
    }
    return;
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dims.width, dims.height);

  if (mode === 'content') {
    const chrome = drawRunningChrome(
      ctx,
      dims.width,
      dims.height,
      config,
      2,
      6,
      'الإحصائيات والجداول التنفيذية',
      logoImg
    );
    const w = dims.width - chrome.padX * 2;
    const statsAreaH = Math.round((chrome.contentBottom - chrome.contentTop) * 0.56);
    drawStatsAndChartsContent(
      ctx,
      { x: chrome.padX, y: chrome.contentTop, w, h: statsAreaH },
      config,
      report,
      bom,
      dims.width
    );

    const tableCols: ReportTableColumn[] = [
      { header: 'المبنى / المرفق', widthRatio: 0.32 },
      { header: 'الأدوار', widthRatio: 0.12, align: 'center' },
      { header: 'الغرف', widthRatio: 0.12, align: 'center' },
      { header: 'النقاط', widthRatio: 0.14, align: 'center' },
      { header: 'نحاس (م)', widthRatio: 0.15, align: 'center' },
      { header: 'ألياف (م)', widthRatio: 0.15, align: 'center' },
    ];
    const tableRows = report.siteBreakdowns.map((sr) => [
      `${sr.siteName} (${sr.siteCode})`,
      String(sr.floorsCount),
      String(sr.roomsCount),
      String(sr.wallJacksCount + sr.wifiApsCount),
      formatDecimal(sr.copperMeters, 1),
      formatDecimal(sr.fiberMeters, 1),
    ]);
    drawStyledTableSlice(
      ctx,
      {
        x: chrome.padX,
        y: chrome.contentTop + statsAreaH + 8,
        w,
        maxBottom: chrome.contentBottom,
      },
      'ملخص الجهات والمباني والامتار الممددة',
      tableCols,
      tableRows,
      0,
      config,
      dims.width
    );
    return;
  }

  // Blueprint Preview Mode
  const chrome = drawRunningChrome(
    ctx,
    dims.width,
    dims.height,
    config,
    3,
    6,
    'المخططات الهندسية المرسومة وبيانات كل مخطط',
    logoImg
  );
  const selectedFloors = sortFloorsArchitecturally(
    sites.filter((s) =>
      config.selectedFloorIds.length > 0 ? config.selectedFloorIds.includes(s.id) : hasFloorContent(s)
    )
  );
  const previewSite =
    selectedFloors.find((s) => s.id === activeSiteId) ??
    selectedFloors[0] ??
    sites.find((s) => s.id === activeSiteId) ??
    sites[0];

  if (previewSite) {
    drawFloorBlueprintAndDataPage(
      ctx,
      dims.width,
      dims.height,
      {
        x: chrome.padX,
        y: chrome.contentTop,
        w: dims.width - chrome.padX * 2,
        h: chrome.contentBottom - chrome.contentTop,
      },
      previewSite,
      sites,
      subFacilities,
      config,
      layers ?? {}
    );
  }
}

/**
 * Generates every high-DPI page canvas for the complete professional report (Cover, Agent Narrative,
 * Statistics & Charts, Configured Tables, Entity Map, Isometric View, and Selected Drawn Blueprints
 * with per-blueprint data cards), converts them to True DeviceCMYK (FOGRA39) or RGB PDF, and downloads.
 */
export async function exportProfessionalReportPdf(
  payload: BuildProfessionalReportPayload,
  onProgress?: (pct: number, statusAr: string) => void
): Promise<{ filename: string; pageCount: number; byteLength: number; colorSpace: 'DeviceCMYK' | 'DeviceRGB' }> {
  const { config, facility, subFacilities, sites, activeSiteId, layers, latestNetworkScan } = payload;
  const report = buildComprehensiveEntityReport({ facility, subFacilities, sites });
  const bom = generateMultiSiteBomReport(sites, facility.facilityName, facility.siteCode, facility);
  const logoImg = await loadTransparentLogoOptional(config);
  const dims = getReportCanvasPixels(config.orientation, 'print');
  const pts = getPdfPagePoints(config.pageSize, config.orientation);
  const theme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const scale = dims.width / (config.orientation === 'landscape' ? 1754 : 1240);

  onProgress?.(8, 'جاري تجهيز صفحات التقرير والمخططات...');

  type PageDrawer = {
    sectionTitle: string;
    isCover?: boolean;
    draw: (ctx: CanvasRenderingContext2D, pageNum: number, totalPages: number) => void;
  };
  const plannedPages: PageDrawer[] = [];

  // 1. Cover Page
  plannedPages.push({
    sectionTitle: 'الغلاف',
    isCover: true,
    draw: (ctx, pageNum, totalPages) => {
      drawReportCoverOnCanvas(ctx, dims.width, dims.height, config, report, logoImg);
      if (config.showPageNumbers && !config.excludeCoverPageNumber) {
        drawRunningChrome(
          ctx,
          dims.width,
          dims.height,
          { ...config, showRunningHeader: false, showRunningFooter: false },
          pageNum,
          totalPages,
          'الغلاف',
          logoImg
        );
      }
    },
  });

  // 2. Agent-Authored Professional Narrative Sections (paginated automatically)
  if (config.includeExecutiveSections && config.sections.length > 0) {
    // Pre-measure lines on a scratch canvas so pagination is exact
    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = dims.width;
    measureCanvas.height = dims.height;
    const mCtx = measureCanvas.getContext('2d')!;
    const padX = Math.round(58 * scale);
    const contentW = dims.width - padX * 2;
    const contentTop = (config.showRunningHeader ? Math.round(86 * scale) : Math.round(48 * scale));
    const contentBottom = dims.height - Math.round(66 * scale);
    const h1Px = ptToCanvasPx(config.headingSizePt || 16, dims.width, config.orientation);
    const bodyPx = ptToCanvasPx(config.bodySizePt || 11, dims.width, config.orientation);
    const lineStep = Math.round(bodyPx * (config.lineHeight || 1.55));

    interface NarrativeBlock {
      kind: 'heading' | 'paragraph';
      text: string;
    }
    const blocks: NarrativeBlock[] = [];
    for (const sec of config.sections) {
      blocks.push({ kind: 'heading', text: sec.title });
      const rawParas = sec.content.split(/\n+/).map((p) => p.trim()).filter(Boolean);
      for (const p of rawParas) {
        mCtx.font = buildFontSpec('400', bodyPx, config.fontFamily);
        const wrapped = wrapCanvasLines(mCtx, p, contentW - Math.round(16 * scale), 30);
        for (const wl of wrapped) {
          blocks.push({ kind: 'paragraph', text: wl });
        }
        blocks.push({ kind: 'paragraph', text: '' });
      }
    }

    const pagesOfBlocks: NarrativeBlock[][] = [];
    let currentBlocks: NarrativeBlock[] = [];
    let yCursor = contentTop;

    for (const blk of blocks) {
      const hNeeded = blk.kind === 'heading' ? Math.round(h1Px * 1.7) : blk.text ? lineStep : Math.round(lineStep * 0.45);
      if (yCursor + hNeeded > contentBottom && currentBlocks.length > 0) {
        pagesOfBlocks.push(currentBlocks);
        currentBlocks = [];
        yCursor = contentTop;
      }
      currentBlocks.push(blk);
      yCursor += hNeeded;
    }
    if (currentBlocks.length > 0) pagesOfBlocks.push(currentBlocks);

    pagesOfBlocks.forEach((pageBlocks, pIdx) => {
      plannedPages.push({
        sectionTitle: pIdx === 0 ? 'الملخص التنفيذي والتحليل المهني' : 'التحليل والتوصيات الهندسية (تابع)',
        draw: (ctx, pageNum, totalPages) => {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, dims.width, dims.height);
          const chrome = drawRunningChrome(
            ctx,
            dims.width,
            dims.height,
            config,
            pageNum,
            totalPages,
            pIdx === 0 ? 'الملخص التنفيذي والتحليل المهني' : 'التحليل والتوصيات الهندسية (تابع)',
            logoImg
          );
          ctx.save();
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          let y = chrome.contentTop;
          for (const blk of pageBlocks) {
            if (blk.kind === 'heading') {
              ctx.fillStyle = theme.primary;
              ctx.font = buildFontSpec('800', h1Px, config.fontFamily);
              ctx.fillText(blk.text, dims.width - chrome.padX, y);
              ctx.fillStyle = theme.accent;
              ctx.fillRect(
                dims.width - chrome.padX - Math.round(80 * scale),
                y + Math.round(h1Px * 1.25),
                Math.round(80 * scale),
                Math.round(3 * scale)
              );
              y += Math.round(h1Px * 1.7);
            } else if (!blk.text) {
              y += Math.round(lineStep * 0.45);
            } else {
              ctx.fillStyle = '#0f172a';
              ctx.font = buildFontSpec('400', bodyPx, config.fontFamily);
              ctx.fillText(blk.text, dims.width - chrome.padX, y);
              y += lineStep;
            }
          }
          ctx.restore();
        },
      });
    });
  }

  // 3. Statistics & Visual Charts Page
  if (
    config.statsStyle !== 'none' ||
    config.showCableChart ||
    config.showBuildingsChart ||
    config.showDevicesChart
  ) {
    plannedPages.push({
      sectionTitle: 'لوحة الإحصائيات والرسوم البيانية',
      draw: (ctx, pageNum, totalPages) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dims.width, dims.height);
        const chrome = drawRunningChrome(
          ctx,
          dims.width,
          dims.height,
          config,
          pageNum,
          totalPages,
          'لوحة الإحصائيات والرسوم البيانية',
          logoImg
        );
        drawStatsAndChartsContent(
          ctx,
          {
            x: chrome.padX,
            y: chrome.contentTop,
            w: dims.width - chrome.padX * 2,
            h: chrome.contentBottom - chrome.contentTop,
          },
          config,
          report,
          bom,
          dims.width
        );
      },
    });
  }

  // Helper to push paginated data tables cleanly
  const enqueueTablePages = (
    sectionTitle: string,
    tableTitle: string,
    columns: ReportTableColumn[],
    rows: string[][]
  ) => {
    if (rows.length === 0) return;
    const rowH = Math.round((config.tableStyle === 'dense_audit' ? 27 : 34) * scale);
    const headerReserve = Math.round(180 * scale);
    const rowsPerPage = Math.max(4, Math.floor((dims.height - headerReserve - Math.round(90 * scale)) / rowH));
    for (let start = 0; start < rows.length; start += rowsPerPage) {
      const slice = rows.slice(start, start + rowsPerPage);
      const isCont = start > 0;
      plannedPages.push({
        sectionTitle,
        draw: (ctx, pageNum, totalPages) => {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, dims.width, dims.height);
          const chrome = drawRunningChrome(
            ctx,
            dims.width,
            dims.height,
            config,
            pageNum,
            totalPages,
            isCont ? `${sectionTitle} (تابع)` : sectionTitle,
            logoImg
          );
          drawStyledTableSlice(
            ctx,
            {
              x: chrome.padX,
              y: chrome.contentTop,
              w: dims.width - chrome.padX * 2,
              maxBottom: chrome.contentBottom,
            },
            isCont ? `${tableTitle} (تابع)` : tableTitle,
            columns,
            slice,
            0,
            config,
            dims.width
          );
        },
      });
    }
  };

  // 4. Buildings / Entities Summary Table
  if (config.includeBuildingsTable) {
    enqueueTablePages(
      'بيانات الجهات والمباني',
      'ملخص المباني والمرافق وإجمالي النقاط والأمتار',
      [
        { header: 'المبنى / الجهة', widthRatio: 0.28 },
        { header: 'الأدوار', widthRatio: 0.09, align: 'center' },
        { header: 'الغرف', widthRatio: 0.09, align: 'center' },
        { header: 'مخارج RJ45', widthRatio: 0.12, align: 'center' },
        { header: 'Wi-Fi', widthRatio: 0.09, align: 'center' },
        { header: 'سويتش/راك', widthRatio: 0.11, align: 'center' },
        { header: 'نحاس (م)', widthRatio: 0.11, align: 'center' },
        { header: 'ألياف (م)', widthRatio: 0.11, align: 'center' },
      ],
      report.siteBreakdowns.map((sr) => [
        `${sr.siteName} (${sr.siteCode})`,
        String(sr.floorsCount),
        String(sr.roomsCount),
        `${sr.wallJacksCount} (${sr.keystoneJacksCount})`,
        String(sr.wifiApsCount),
        `${sr.switchesCount}/${sr.racksCount}`,
        formatDecimal(sr.copperMeters, 1),
        formatDecimal(sr.fiberMeters, 1),
      ])
    );
  }

  // 5. Rooms, Network Points & Cable Meters Table
  if (config.includeRoomsPointsTable && report.roomNetworkBreakdowns.length > 0) {
    enqueueTablePages(
      'تفاصيل الغرف والنقاط الشبكية',
      'جدول الغرف وعدد النقاط الشبكية والأمتار الممددة لكل غرفة',
      [
        { header: 'المبنى / الدور', widthRatio: 0.24 },
        { header: 'الغرفة / القسم', widthRatio: 0.22 },
        { header: 'المساحة م²', widthRatio: 0.1, align: 'center' },
        { header: 'النقاط الشبكية', widthRatio: 0.22 },
        { header: 'المسارات', widthRatio: 0.09, align: 'center' },
        { header: 'الأمتار (م)', widthRatio: 0.13, align: 'center' },
      ],
      report.roomNetworkBreakdowns.map((rm) => [
        `${rm.siteName} • ${rm.floorName}`,
        rm.roomName,
        formatDecimal(rm.roomAreaSqM, 1),
        rm.pointsSummaryAr || String(rm.totalNetworkPoints),
        String(rm.cablesCount),
        formatDecimal(rm.totalCableMeters, 1),
      ])
    );
  }

  // 6. Fiber Optic & Switch-to-Switch Links Table
  if (config.includeFiberSwitchesTable) {
    if (report.fiberExtensions.length > 0) {
      enqueueTablePages(
        'تمديدات الألياف البصرية',
        'تقرير تمديدات الألياف البصرية والجهات الموصلة إليها',
        [
          { header: 'نقطة المصدر', widthRatio: 0.24 },
          { header: 'الجهة / الوجهة', widthRatio: 0.26 },
          { header: 'نوع الألياف', widthRatio: 0.16, align: 'center' },
          { header: 'طريقة التمديد', widthRatio: 0.16, align: 'center' },
          { header: 'الطول (م)', widthRatio: 0.18, align: 'center' },
        ],
        report.fiberExtensions.map((fr) => [
          `${fr.sourceElementName} (${fr.sourceSiteName})`,
          `${fr.destinationElementName} (${fr.destinationEntityName})`,
          fr.shortCode,
          fr.extensionMethodLabel,
          formatDecimal(fr.totalMeters, 1),
        ])
      );
    }
    if (report.switchToSwitchLinks.length > 0) {
      enqueueTablePages(
        'اتصال سويتش بسويتش آخر',
        'تقرير مصفوفة ربط السويتشات (Switch-to-Switch Links)',
        [
          { header: 'السويتش المصدر', widthRatio: 0.25 },
          { header: 'السويتش الهدف', widthRatio: 0.25 },
          { header: 'الوسط / الكيبل', widthRatio: 0.16, align: 'center' },
          { header: 'النطاق', widthRatio: 0.18, align: 'center' },
          { header: 'الطول (م)', widthRatio: 0.16, align: 'center' },
        ],
        report.switchToSwitchLinks.map((sw) => [
          `${sw.sourceSwitchName} (${sw.sourceSiteName})`,
          `${sw.targetSwitchName} (${sw.targetSiteName})`,
          sw.shortCode,
          sw.connectionScopeLabelAr,
          formatDecimal(sw.totalMeters, 1),
        ])
      );
    }
  }

  // 7. BOM Table
  if (config.includeBomTable && bom.lineItems.length > 0) {
    enqueueTablePages(
      'جدول الكميات والمواد (BOM)',
      'حصر الكميات والمواد والمواصفات الهندسية للمشروع',
      [
        { header: 'البند / المادة', widthRatio: 0.34 },
        { header: 'المواصفات الفنية', widthRatio: 0.36 },
        { header: 'الكمية', widthRatio: 0.14, align: 'center' },
        { header: 'الوحدة', widthRatio: 0.16, align: 'center' },
      ],
      bom.lineItems.map((item) => [
        item.itemName,
        item.spec,
        formatDecimal(item.quantity, item.quantity % 1 === 0 ? 0 : 1),
        item.unit,
      ])
    );
  }

  // 8. Optional Network Scan Discovery Table
  if (config.includeNetworkScanTable && latestNetworkScan && latestNetworkScan.devices.length > 0) {
    enqueueTablePages(
      'نتائج فحص ومسح الشبكة',
      `الأجهزة المكتشفة على الشبكة (${latestNetworkScan.subnetCidr})`,
      [
        { header: 'اسم الجهاز / IP', widthRatio: 0.24 },
        { header: 'عنوان MAC', widthRatio: 0.18, align: 'center' },
        { header: 'نظام التشغيل', widthRatio: 0.2 },
        { header: 'الشركة / الموديل', widthRatio: 0.22 },
        { header: 'الموقع المسجل', widthRatio: 0.16 },
      ],
      latestNetworkScan.devices.slice(0, 60).map((d) => [
        `${d.hostname || 'جهاز'} • ${d.ipAddress}`,
        d.macAddress,
        d.detectedOs || 'غير محدد',
        d.recognizedModel || d.hardwareModel || d.vendor || '—',
        d.assignedLocation || '—',
      ])
    );
  }

  // 9. Optional Entity Map Blueprint Page
  if (config.includeEntityMap) {
    plannedPages.push({
      sectionTitle: 'خريطة الكيان وتوزيع المباني',
      draw: (ctx, pageNum, totalPages) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dims.width, dims.height);
        const chrome = drawRunningChrome(
          ctx,
          dims.width,
          dims.height,
          config,
          pageNum,
          totalPages,
          'خريطة الكيان وتوزيع المباني',
          logoImg
        );
        const box = {
          x: chrome.padX,
          y: chrome.contentTop,
          w: dims.width - chrome.padX * 2,
          h: chrome.contentBottom - chrome.contentTop,
        };
        drawEntityMapIntoBox(ctx, { facility, subFacilities, sites }, box);
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = Math.max(1.5, scale);
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      },
    });
  }

  // 10. Optional 2.5D Isometric View Blueprint Page
  if (config.includeIsometricView) {
    plannedPages.push({
      sectionTitle: 'المنظور الهندسي الأيزومتريك (2.5D)',
      draw: (ctx, pageNum, totalPages) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dims.width, dims.height);
        const chrome = drawRunningChrome(
          ctx,
          dims.width,
          dims.height,
          config,
          pageNum,
          totalPages,
          'المنظور الهندسي الأيزومتريك (2.5D)',
          logoImg
        );
        const box = {
          x: chrome.padX,
          y: chrome.contentTop,
          w: dims.width - chrome.padX * 2,
          h: chrome.contentBottom - chrome.contentTop,
        };
        drawIsometricBlueprintIntoBox(
          ctx,
          {
            sites,
            subFacilities,
            activeSiteId,
            config: {
              isoScope: subFacilities.length > 1 ? 'campus' : 'building',
              rotationDeg: 45,
              wallHeight: 36,
              floorGap: 52,
              showLabels: true,
              showCables: true,
            },
          },
          box
        );
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = Math.max(1.5, scale);
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      },
    });
  }

  // 11. Selected Drawn Blueprints + Per-Blueprint Data Cards
  const floorsToInclude = sortFloorsArchitecturally(
    sites.filter((s) =>
      config.selectedFloorIds.length > 0 ? config.selectedFloorIds.includes(s.id) : hasFloorContent(s)
    )
  );
  floorsToInclude.forEach((site) => {
    const sub = subFacilities.find((sf) => sf.id === site.subFacilityId);
    plannedPages.push({
      sectionTitle: `المخطط المرسوم: ${sub ? `${sub.name} — ` : ''}${site.name}`,
      draw: (ctx, pageNum, totalPages) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dims.width, dims.height);
        const chrome = drawRunningChrome(
          ctx,
          dims.width,
          dims.height,
          config,
          pageNum,
          totalPages,
          `المخطط الهندسي: ${sub ? `${sub.name} — ` : ''}${site.name}`,
          logoImg
        );
        drawFloorBlueprintAndDataPage(
          ctx,
          dims.width,
          dims.height,
          {
            x: chrome.padX,
            y: chrome.contentTop,
            w: dims.width - chrome.padX * 2,
            h: chrome.contentBottom - chrome.contentTop,
          },
          site,
          sites,
          subFacilities,
          config,
          layers ?? {}
        );
      },
    });
  });

  // Render every planned page & encode as True DeviceCMYK (or RGB)
  const totalPages = plannedPages.length;
  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = dims.width;
  pageCanvas.height = dims.height;
  const pageCtx = pageCanvas.getContext('2d', { willReadFrequently: true });
  if (!pageCtx) throw new Error('تعذر تهيئة سياق الرسم لتصدير التقرير PDF');

  const isCmyk = config.colorProfile === 'cmyk_fogra39';
  const cmykPages: CmykPdfRasterPage[] = [];
  const rgbPages: RgbPdfRasterPage[] = [];

  for (let i = 0; i < totalPages; i += 1) {
    const pct = Math.round(15 + ((i + 1) / totalPages) * 75);
    onProgress?.(
      pct,
      isCmyk
        ? `جاري تحويل الصفحة ${i + 1} من ${totalPages} إلى ألوان الطباعة CMYK...`
        : `جاري تجهيز الصفحة ${i + 1} من ${totalPages}...`
    );

    pageCtx.clearRect(0, 0, dims.width, dims.height);
    plannedPages[i].draw(pageCtx, i + 1, totalPages);

    if (isCmyk) {
      const imgData = pageCtx.getImageData(0, 0, dims.width, dims.height);
      const rawCmyk = rgbaBufferToCmykBuffer(imgData.data);
      const compressed = await compressZlibDeflate(rawCmyk);
      cmykPages.push({
        width: dims.width,
        height: dims.height,
        pageWidthPt: pts.widthPt,
        pageHeightPt: pts.heightPt,
        compressedCmykBytes: compressed,
      });
    } else {
      const dataUrl = pageCanvas.toDataURL('image/jpeg', 0.92);
      const comma = dataUrl.indexOf(',');
      const bin = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
      const jpegBytes = new Uint8Array(bin.length);
      for (let b = 0; b < bin.length; b += 1) jpegBytes[b] = bin.charCodeAt(b);
      rgbPages.push({
        width: dims.width,
        height: dims.height,
        pageWidthPt: pts.widthPt,
        pageHeightPt: pts.heightPt,
        jpegBytes,
      });
    }
  }

  onProgress?.(94, 'جاري تجميع ملف PDF النهائي للطباعة...');

  const pdfBytes = isCmyk
    ? assembleCmykPagesToPdf(cmykPages, {
        title: config.reportTitle || facility.facilityName,
        author: config.preparedBy || facility.contactEngineer || 'NetPlan',
        subject: config.reportSubtitle || 'Professional CMYK Network Engineering Report',
        includeCropMarksAndBleed: config.includeCropMarksAndBleed,
      })
    : assembleRgbPagesToPdf(rgbPages, {
        title: config.reportTitle || facility.facilityName,
        author: config.preparedBy || facility.contactEngineer || 'NetPlan',
      });

  const dateTag = config.issueDate || new Date().toISOString().slice(0, 10);
  const slug = (config.reportTitle || facility.facilityName || 'report')
    .trim()
    .replace(/[^\w\u0600-\u06FF-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `${slug || 'NetPlan-Report'}-${isCmyk ? 'CMYK-Print' : 'RGB'}-${dateTag}.pdf`;

  const arrayBufferCopy = new ArrayBuffer(pdfBytes.byteLength);
  new Uint8Array(arrayBufferCopy).set(pdfBytes);
  const blob = new Blob([arrayBufferCopy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  onProgress?.(100, 'تم تصدير التقرير بنجاح!');
  return {
    filename,
    pageCount: totalPages,
    byteLength: pdfBytes.byteLength,
    colorSpace: isCmyk ? 'DeviceCMYK' : 'DeviceRGB',
  };
}
