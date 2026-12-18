import { DEFAULT_CANVAS_FONT, resolveLabelColorTheme } from '../data/deviceCatalog';
import {
  BlueprintIsometricPrintConfig,
  BlueprintPrintJobConfig,
  BlueprintPrintScope,
  BlueprintSortMode,
  CampusViewMode,
  ComprehensiveEntityReport,
  DeviceCatalogEntry,
  DeviceTypeRecord,
  ExteriorSiteElementKind,
  FacilityProfile,
  IpRangeInput,
  LayerVisibility,
  Point,
  SavedEntityReportRow,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import { buildComprehensiveEntityReport } from './entityReport';
import {
  computeBlueprintWithSiteLegendLayout,
  computeSiteKeyLegendStats,
  drawSiteKeyLegendOnCanvas,
  SiteKeyLegendScope,
} from './siteLegend';
import { classifyArchitecturalFloor } from './floorOrder';
import { getRoomAreaSqMeters, getRoomZoneSpec, resolveRoomDepartmentTheme } from './roomLayout';
import { resolveSiteOpenSpaceGeometry } from './sitePlotSpace';
import { extractAngledFacadeSegments } from './angledFacade';
import { getFootprintLocalHoles, getFootprintLocalOuterPolygons } from './footprintTrim';
import { computeRoomBoundaryGeometry } from './roomBoundary';
import {
  DEFAULT_EXTENSION_ACCENT,
  computeExtensionSharedPassageSegment,
  isSingleStoryExtension,
} from './buildingExtensions';
import type { NetworkScanRangeReportBundle } from './networkRangeReport';
import { computeRoomDoorsGeometry } from './roomDoor';
import { buildCampusTopologyLayout, getCampusDiagramBounds } from './campusLayout';
import { buildEntityMapGraph, ENTITY_MAP_H, ENTITY_MAP_W } from './entityMapLayout';
import { buildEntityMap3DBuildingModel } from './entityMap3dBuilding';
import {
  drawIsometricBlueprintIntoBox,
  resolveIsometricPrintConfig,
  resolveIsometricPrintTarget,
} from './isometricCanvasDraw';
import {
  generateBomReport,
  generateMultiSiteBomReport,
  getSwitchPowerAndPorts,
} from './bomCalculator';
import {
  computeRoomLabelLayout,
  DEFAULT_ELEMENT_SCALE,
} from './canvasResize';
import {
  drawAnnotationVector,
  drawBuildingSymbolVector,
  drawNetworkElementVector,
  drawRoundedRectPath,
  drawTextPillBadge,
  wrapCanvasLines,
} from './canvasVectorDraw';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  canvasVectorFromBearing,
  computeBlueprintLabelLayout,
  computeTextPillSize,
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  distancePx,
  formatCableLengthLabel,
  getCableFullPoints,
  getCableRouteColor,
  hasArabicCharacters,
  isBuildingSymbolLabelVisible,
  isElementLabelVisible,
  metersToPixels,
  midpointOfPolyline,
  pixelsToMeters,
  resolveCableAnchor,
} from './geometry';
import { formatDecimal } from './numberFormat';

export interface NetPlanProjectFile {
  format: 'netplan-project';
  version: 2;
  exportedAtIso: string;
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  activeSubFacilityId: string;
  sites: SiteFloorPlan[];
  activeSiteId: string;
  deviceCatalog?: DeviceCatalogEntry[];
  deviceTypes?: DeviceTypeRecord[];
  savedIpRanges?: IpRangeInput[];
}

export interface PdfRasterPage {
  width: number;
  height: number;
  jpegBytes: Uint8Array;
}

type CanvasSnapshotProvider = (siteId: string) => string | null;

let activeCanvasSnapshotProvider: CanvasSnapshotProvider | null = null;

/**
 * Allows the mounted Konva canvas to provide a high-resolution PNG snapshot of the active floor.
 */
export function registerCanvasSnapshotProvider(provider: CanvasSnapshotProvider | null): void {
  activeCanvasSnapshotProvider = provider;
}

export function getRegisteredCanvasSnapshotProvider(): CanvasSnapshotProvider | null {
  return activeCanvasSnapshotProvider;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function sanitizeFileSlug(raw: string): string {
  return (raw || 'netplan-project')
    .trim()
    .replace(/[^\w\u0600-\u06FF-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'netplan-project';
}

/**
 * Serializes the full NetPlan project into a structured JSON file and saves it to the computer.
 */
export function buildProjectJsonContent(payload: {
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  activeSubFacilityId: string;
  sites: SiteFloorPlan[];
  activeSiteId: string;
  deviceCatalog?: DeviceCatalogEntry[];
  deviceTypes?: DeviceTypeRecord[];
  savedIpRanges?: IpRangeInput[];
}): string {
  const bundle: NetPlanProjectFile = {
    format: 'netplan-project',
    version: 2,
    exportedAtIso: new Date().toISOString(),
    facility: payload.facility,
    subFacilities: payload.subFacilities,
    activeSubFacilityId: payload.activeSubFacilityId,
    sites: payload.sites,
    activeSiteId: payload.activeSiteId,
    deviceCatalog: payload.deviceCatalog,
    deviceTypes: payload.deviceTypes,
    savedIpRanges: payload.savedIpRanges,
  };
  return JSON.stringify(bundle, null, 2);
}

export function downloadProjectToComputer(payload: Parameters<typeof buildProjectJsonContent>[0]): string {
  const json = buildProjectJsonContent(payload);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(`${payload.facility.siteCode || 'NP'}-${payload.facility.facilityName}`);
  const filename = `${slug}-${dateTag}.netplan.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Parses and validates a `.netplan.json` project bundle selected from the user's computer.
 */
export function parseImportedProjectJson(rawText: string): NetPlanProjectFile {
  const parsed = JSON.parse(rawText) as Partial<NetPlanProjectFile>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('ملف المشروع غير صالح.');
  }
  if (!parsed.facility || !Array.isArray(parsed.sites) || parsed.sites.length === 0) {
    throw new Error('ملف المشروع لا يحتوي على بيانات منشأة وأدوار صالحة.');
  }
  const normalizedSites: SiteFloorPlan[] = parsed.sites.map((s, idx) => ({
    ...s,
    id: s.id || `site-imp-${idx + 1}`,
    siteCode: s.siteCode || `F${idx + 1}`,
    name: s.name || `الدور ${idx + 1}`,
    plannedRoomsCount: Number(s.plannedRoomsCount) || 0,
    plannedDesksCount: Number(s.plannedDesksCount) || 0,
    floorplanUrl: s.floorplanUrl ?? null,
    floorplanOpacity: Number(s.floorplanOpacity) || 0.9,
    pixelsPerMeter: Number(s.pixelsPerMeter) || 25,
    rooms: Array.isArray(s.rooms) ? s.rooms : [],
    desks: Array.isArray(s.desks) ? s.desks : [],
    elements: Array.isArray(s.elements) ? s.elements : [],
    cables: Array.isArray(s.cables) ? s.cables : [],
    walls: Array.isArray(s.walls) ? s.walls : [],
    annotations: Array.isArray(s.annotations) ? s.annotations : [],
    buildingSymbols: Array.isArray(s.buildingSymbols) ? s.buildingSymbols : [],
  }));

  const normalizedSubs: SubFacility[] =
    Array.isArray(parsed.subFacilities) && parsed.subFacilities.length > 0
      ? parsed.subFacilities
      : [
          {
            id: normalizedSites[0].subFacilityId || 'subfac-main',
            name: parsed.facility.facilityName || 'المبنى الرئيسي',
            code: parsed.facility.siteCode || 'HQ',
            floorsCount: normalizedSites.length,
          },
        ];

  return {
    format: 'netplan-project',
    version: 2,
    exportedAtIso: parsed.exportedAtIso || new Date().toISOString(),
    facility: parsed.facility,
    subFacilities: normalizedSubs,
    activeSubFacilityId: parsed.activeSubFacilityId || normalizedSubs[0].id,
    sites: normalizedSites,
    activeSiteId:
      normalizedSites.some((s) => s.id === parsed.activeSiteId) && parsed.activeSiteId
        ? parsed.activeSiteId
        : normalizedSites[0].id,
    deviceCatalog: Array.isArray(parsed.deviceCatalog) ? parsed.deviceCatalog : undefined,
    deviceTypes: Array.isArray(parsed.deviceTypes) ? parsed.deviceTypes : undefined,
    savedIpRanges: Array.isArray(parsed.savedIpRanges) ? parsed.savedIpRanges : undefined,
  };
}

/**
 * Pure zero-dependency PDF 1.4 builder wrapping rendered high-DPI A4 Landscape JPEG pages.
 */
export function assembleJpegPagesToPdf(pages: PdfRasterPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot assemble an empty PDF without pages.');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (text: string) => pushBytes(encoder.encode(text));

  // Header + binary marker comment
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object layout:
  // 1 = Catalog, 2 = Pages, per page i (0..n-1): imgObj = 3 + i*3, contentObj = 4 + i*3, pageObj = 5 + i*3
  const pageObjIds = pages.map((_, i) => 5 + i * 3);
  const totalObjects = 2 + pages.length * 3;
  const xrefOffsets: number[] = new Array(totalObjects + 1).fill(0);

  const beginObj = (id: number) => {
    xrefOffsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };

  // Obj 1: Catalog
  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages Tree (A4 Landscape 841.89 x 595.28 pt)
  beginObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  const ptW = '841.89';
  const ptH = '595.28';

  pages.forEach((page, i) => {
    const imgObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const pageObj = 5 + i * 3;
    const imName = `Im${i + 1}`;

    beginObj(imgObj);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/${imName} Do\nQ\n`;
    beginObj(contentObj);
    pushStr(`<< /Length ${encoder.encode(contentStream).length} >>\nstream\n${contentStream}endstream\nendobj\n`);

    beginObj(pageObj);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /${imName} ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );
  });

  const xrefStart = offset;
  pushStr(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjects; id++) {
    pushStr(`${String(xrefOffsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  const merged = new Uint8Array(offset);
  let cursor = 0;
  for (const c of chunks) {
    merged.set(c, cursor);
    cursor += c.length;
  }
  return merged;
}

const PDF_PAGE_W = 1684;
const PDF_PAGE_H = 1190;

function base64DataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binStr = atob(b64);
  const out = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    out[i] = binStr.charCodeAt(i);
  }
  return out;
}

/**
 * Returns true if the floor has an attached floorplan or at least one drawn engineering object.
 * Completely empty floors are skipped when exporting PDF so no blank pages are generated.
 */
export function hasFloorContent(site: SiteFloorPlan): boolean {
  return Boolean(
    site.floorplanUrl ||
      site.rooms.length > 0 ||
      site.elements.length > 0 ||
      site.cables.length > 0 ||
      site.walls.length > 0 ||
      (site.annotations?.length ?? 0) > 0 ||
      (site.buildingSymbols?.length ?? 0) > 0
  );
}

/**
 * Computes the world-space bounding box of ALL drawn geometry, rotated symbols,
 * cross-floor cable portals, and visible/pinned labels so nothing is cropped on export/print.
 * Returns null if the floor is completely empty.
 */
export function getFloorContentBounds(
  site: SiteFloorPlan,
  padding = 32,
  allSites?: readonly SiteFloorPlan[],
  includeAllLabelsForExport = false
): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePoint = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  const includeRect = (x: number, y: number, w: number, h: number) => {
    includePoint(x, y);
    includePoint(x + w, y + h);
  };

  if (site.buildingFootprint?.openSpace?.enabled) {
    const openSpaceBounds = resolveSiteOpenSpaceGeometry(
      site.buildingFootprint,
      site.pixelsPerMeter
    );
    if (openSpaceBounds) {
      const tr = openSpaceBounds.totalPlotRect;
      includeRect(tr.x, tr.y - 16, tr.width, tr.height + 42);
    }
    const fp = site.buildingFootprint;
    includeRect(fp.x, fp.y - 24, fp.width, fp.height + 24);
  }

  site.rooms.forEach((r) => {
    includeRect(r.x, r.y, r.width, r.height);
    if (r.labelStyle?.visible !== false && (r.labelStyle?.offsetX || r.labelStyle?.offsetY)) {
      const lx = r.x + r.width / 2 + (r.labelStyle?.offsetX ?? 0);
      const ly = r.y + Math.min(r.height / 2, 26) + (r.labelStyle?.offsetY ?? 0);
      includeRect(lx - 60, ly - 24, 120, 48);
    }
  });

  const needsLabelLayout =
    site.elements.length > 0 ||
    site.cables.length > 0 ||
    site.walls.length > 0 ||
    (site.buildingSymbols?.length ?? 0) > 0;

  const layout = needsLabelLayout
    ? computeBlueprintLabelLayout({
        rooms: site.rooms,
        elements: site.elements,
        cables: site.cables,
        walls: site.walls,
        annotations: site.annotations,
        buildingSymbols: site.buildingSymbols,
        pixelsPerMeter: site.pixelsPerMeter,
        showCableLengths: true,
        showWifiCoverage: true,
        showElementLabels: includeAllLabelsForExport,
        site,
        allSites,
      })
    : null;

  site.elements.forEach((el) => {
    const minSc = includeAllLabelsForExport ? 0.56 : 0;
    const sc = Math.max(minSc, el.scale ?? DEFAULT_ELEMENT_SCALE);
    const r = Math.max(24 * sc, 16) + 6;
    includeRect(el.x - r, el.y - r, r * 2, r * 2);

    const lblOff = layout?.elementLabelOffsets.get(el.id);
    if (lblOff) {
      const fontSize = el.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
      const pill = computeTextPillSize(el.name, fontSize, el.labelStyle?.fontFamily);
      const isVert = el.labelStyle?.orientation === 'vertical';
      const w = isVert ? pill.height : pill.width;
      const h = isVert ? pill.width : pill.height;
      includeRect(el.x + lblOff.x - w / 2, el.y + lblOff.y - h / 2, w, h);
    }
  });

  site.walls.forEach((w) => {
    includePoint(w.x1, w.y1);
    includePoint(w.x2, w.y2);
  });

  site.cables.forEach((c) => {
    const anchor = resolveCableAnchor(c, site.elements, site, allSites);
    const pts = getCableFullPoints(c, site.elements, site, allSites);
    pts.forEach((pt) => includePoint(pt.x, pt.y));
    if ((anchor?.isCrossFloor || anchor?.isCrossBuilding) && pts.length > 0) {
      includeRect(pts[0].x - 78, pts[0].y - 26, 156, 34);
    }
    const cLabel = layout?.cableLabels.get(c.id);
    if (cLabel) {
      includeRect(cLabel.x - 42, cLabel.y - 12, 84, 24);
    }
  });

  (site.buildingSymbols ?? []).forEach((sym) => {
    const half = Math.hypot(sym.width, sym.height) / 2 + 4;
    includeRect(sym.x - half, sym.y - half, half * 2, half * 2);

    const bOff = layout?.buildingLabelOffsets.get(sym.id);
    if (bOff) {
      const fontSize = sym.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
      const pill = computeTextPillSize(sym.name, fontSize, sym.labelStyle?.fontFamily, 'bold', 38);
      const isVert = sym.labelStyle?.orientation === 'vertical';
      const w = isVert ? pill.height : pill.width;
      const h = isVert ? pill.width : pill.height;
      includeRect(sym.x + bOff.x - w / 2, sym.y + bOff.y - h / 2, w, h);
    }
  });

  (site.annotations ?? []).forEach((ann) => {
    const tailPad = ann.kind === 'callout' ? 18 : 6;
    const rad = ((ann.rotationDeg ?? 0) * Math.PI) / 180;
    const hw = ann.width / 2 + tailPad;
    const hh = ann.height / 2 + tailPad;
    const rotHalfW = Math.abs(hw * Math.cos(rad)) + Math.abs(hh * Math.sin(rad));
    const rotHalfH = Math.abs(hw * Math.sin(rad)) + Math.abs(hh * Math.cos(rad));
    includeRect(ann.x - rotHalfW, ann.y - rotHalfH, rotHalfW * 2, rotHalfH * 2);
  });

  if (site.floorplanUrl) {
    includeRect(0, 0, 1200, 760);
  }

  const hasVectorGeometry =
    minX !== Infinity && minY !== Infinity && maxX !== -Infinity && maxY !== -Infinity;

  if (!hasVectorGeometry) {
    return null;
  }

  const rawW = Math.max(80, maxX - minX);
  const rawH = Math.max(60, maxY - minY);
  return {
    x: minX - padding,
    y: minY - padding,
    width: rawW + padding * 2,
    height: rawH + padding * 2,
  };
}

/**
 * Filters floors to only those containing actual engineering drawings or floorplans,
 * ordering the active floor first cleanly without emitting empty placeholder floors.
 */
export function filterExportableFloors(
  sites: SiteFloorPlan[],
  activeSiteId: string
): SiteFloorPlan[] {
  const ordered = [
    ...sites.filter((s) => s.id === activeSiteId),
    ...sites.filter((s) => s.id !== activeSiteId),
  ];
  return ordered.filter((s) => hasFloorContent(s));
}

export const BLUEPRINT_PRINT_SCOPE_OPTIONS: Array<{
  id: BlueprintPrintScope;
  labelAr: string;
  descAr: string;
}> = [
  {
    id: 'floor',
    labelAr: 'طباعة الدور الحالي',
    descAr: 'طباعة أو تصدير مخطط الدور المفتوح حالياً فقط',
  },
  {
    id: 'building',
    labelAr: 'طباعة مبنى',
    descAr: 'طباعة أو تصدير جميع مخططات أدوار مبنى محدد مع جدول كميات المبنى',
  },
  {
    id: 'entity',
    labelAr: 'طباعة الكيان كاملاً',
    descAr: 'طباعة أو تصدير جميع المباني والأدوار ومخطط الربط وجدول كميات الكيان',
  },
  {
    id: 'isometric',
    labelAr: 'طباعة أيزومتري 2.5D',
    descAr: 'طباعة المبنى أو الدور أو المخطط العام بالمنظور الثلاثي الأيزومتري (2.5D)',
  },
  {
    id: 'campus',
    labelAr: 'مخطط الربط بين المباني',
    descAr: 'طباعة أو تصدير مخطط التوصيل الهندسي بين المباني والمواقع فقط',
  },
  {
    id: 'entityMap',
    labelAr: 'خريطة الكيان',
    descAr: 'طباعة أو تصدير خريطة الكيان بالمباني ومواقعها والتمديدات والعناصر الخارجية',
  },
];

export const BLUEPRINT_SORT_MODE_OPTIONS: Array<{
  id: BlueprintSortMode;
  labelAr: string;
  descAr: string;
}> = [
  {
    id: 'building_floor_asc',
    labelAr: 'حسب المبنى ثم تسلسل الأدوار (تصاعدي)',
    descAr: 'ترتيب المباني بالتسلسل ومن الدور الأرضي/الأول حتى الأدوار العليا',
  },
  {
    id: 'building_floor_desc',
    labelAr: 'حسب المبنى ثم تسلسل الأدوار (تنازلي)',
    descAr: 'ترتيب المباني بالتسلسل ومن الأدوار العليا نزولاً إلى الدور الأرضي',
  },
  {
    id: 'active_first',
    labelAr: 'الدور / المبنى النشط أولاً',
    descAr: 'وضع الدور المفتوح حالياً في الصفحة الأولى ثم باقي المخططات',
  },
  {
    id: 'name_asc',
    labelAr: 'حسب اسم المخطط / الدور (أ - ي)',
    descAr: 'فرز أبجدي حسب اسم الدور والمبنى',
  },
  {
    id: 'code_asc',
    labelAr: 'حسب كود الدور / المبنى',
    descAr: 'فرز حسب الرمز الهندسي للمبنى والدور (مثل HQ-F1, B2-F1)',
  },
  {
    id: 'cables_desc',
    labelAr: 'حسب إجمالي التمديدات والكابلات (الأعلى أولاً)',
    descAr: 'تقديم الأدوار ذات المسارات وأطوال الكابلات الأعلى أولاً',
  },
  {
    id: 'elements_desc',
    labelAr: 'حسب كثافة الأجهزة والنقاط (الأعلى أولاً)',
    descAr: 'تقديم الأدوار التي تحتوي على أكبر عدد من الأجهزة ونقاط الشبكة',
  },
  {
    id: 'custom',
    labelAr: 'ترتيب يدوي مخصص',
    descAr: 'تحكم يدوي كامل بترتيب صفحات المخططات (تحريك لأعلى أو لأسفل)',
  },
];

export interface FloorPrintMetrics {
  siteId: string;
  hasContent: boolean;
  roomsCount: number;
  elementsCount: number;
  cablesCount: number;
  totalCableMeters: number;
  floorOrderNumber: number;
}

export function inferFloorOrderNumber(site: SiteFloorPlan, fallbackIndex = 0): number {
  if (typeof site.floorNumber === 'number' && Number.isFinite(site.floorNumber)) {
    return site.floorNumber;
  }
  const archInfo = classifyArchitecturalFloor(site.name, site.siteCode);
  if (archInfo.rank !== null) {
    return archInfo.rank;
  }
  const codeMatch = (site.siteCode || '').match(/(-?\d+)/);
  if (codeMatch) {
    return Number(codeMatch[1]);
  }
  const nameMatch = (site.name || '').match(/(-?\d+)/);
  if (nameMatch) {
    return Number(nameMatch[1]);
  }
  return fallbackIndex + 1;
}

export function computeFloorPrintMetrics(
  site: SiteFloorPlan,
  allSites?: readonly SiteFloorPlan[],
  fallbackIndex = 0
): FloorPrintMetrics {
  let totalCableMeters = 0;
  site.cables.forEach((c) => {
    const anchor = resolveCableAnchor(c, site.elements, site, allSites);
    const pts = getCableFullPoints(c, site.elements, site, allSites);
    if (pts.length >= 2) {
      const m = calculateCableMetrics(
        pts,
        site.pixelsPerMeter,
        CABLE_SLACK_MULTIPLIER,
        c.cableType,
        anchor?.verticalMeters ?? 0,
        anchor?.interBuildingMeters ?? 0,
        Boolean(anchor?.isCrossBuilding)
      );
      totalCableMeters += m.totalMeters;
    }
  });

  return {
    siteId: site.id,
    hasContent: hasFloorContent(site),
    roomsCount: site.rooms.length,
    elementsCount: site.elements.length,
    cablesCount: site.cables.length,
    totalCableMeters: Math.round(totalCableMeters * 10) / 10,
    floorOrderNumber: inferFloorOrderNumber(site, fallbackIndex),
  };
}

export function sortAndFilterBlueprints(params: {
  sites: readonly SiteFloorPlan[];
  subFacilities?: readonly SubFacility[];
  activeSiteId?: string;
  activeSubFacilityId?: string;
  scope?: BlueprintPrintScope;
  targetBuildingId?: string;
  buildingFilterId?: string;
  searchQuery?: string;
  sortMode?: BlueprintSortMode;
  orderedSiteIds?: readonly string[];
  excludedSiteIds?: readonly string[];
  skipEmptyFloors?: boolean;
}): SiteFloorPlan[] {
  const {
    sites,
    subFacilities = [],
    activeSiteId = '',
    activeSubFacilityId = '',
    scope = 'entity',
    targetBuildingId,
    buildingFilterId,
    searchQuery = '',
    sortMode = 'building_floor_asc',
    orderedSiteIds,
    excludedSiteIds,
    skipEmptyFloors = true,
  } = params;

  if (scope === 'campus' || scope === 'entityMap' || scope === 'isometric') {
    return [];
  }

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];
  const resolvedBuildingId =
    targetBuildingId ||
    activeSite?.subFacilityId ||
    activeSubFacilityId ||
    subFacilities[0]?.id ||
    '';

  // 1. Scope filter
  let candidates = sites.filter((site) => {
    if (scope === 'floor') {
      return site.id === (activeSite?.id ?? activeSiteId);
    }
    if (scope === 'building') {
      if (!resolvedBuildingId) return true;
      return (site.subFacilityId || resolvedBuildingId) === resolvedBuildingId;
    }
    // scope === 'entity'
    if (buildingFilterId && buildingFilterId !== 'all') {
      return (site.subFacilityId || '') === buildingFilterId;
    }
    return true;
  });

  // 2. Search query filter
  const cleanQuery = searchQuery.trim().toLowerCase();
  if (cleanQuery) {
    candidates = candidates.filter((site) => {
      const sub = subFacilities.find((sf) => sf.id === site.subFacilityId);
      const haystack = `${site.name} ${site.siteCode} ${sub?.name ?? ''} ${sub?.code ?? ''}`.toLowerCase();
      return haystack.includes(cleanQuery);
    });
  }

  // 3. Empty floor filter (note: if scope === 'floor', keep active floor if it has content or if skipEmptyFloors is false)
  if (skipEmptyFloors) {
    candidates = candidates.filter((site) => hasFloorContent(site));
  }

  // 4. Explicit exclusions
  if (excludedSiteIds && excludedSiteIds.length > 0) {
    const excludedSet = new Set(excludedSiteIds);
    candidates = candidates.filter((site) => !excludedSet.has(site.id));
  }

  // Precompute building rank & floor metrics
  const buildingIndexMap = new Map<string, number>();
  subFacilities.forEach((sf, idx) => {
    buildingIndexMap.set(sf.id, idx);
  });

  const metricsMap = new Map<string, FloorPrintMetrics>();
  const rawIndexMap = new Map<string, number>();
  sites.forEach((site, idx) => {
    rawIndexMap.set(site.id, idx);
    metricsMap.set(site.id, computeFloorPrintMetrics(site, sites, idx));
  });

  // 5. Sort
  if (sortMode === 'custom' && orderedSiteIds && orderedSiteIds.length > 0) {
    const orderRank = new Map<string, number>();
    orderedSiteIds.forEach((id, idx) => orderRank.set(id, idx));
    const candidateIdSet = new Set(orderedSiteIds);
    // When orderedSiteIds is explicitly supplied in custom mode, also respect if orderedSiteIds is a subset selection
    const filteredByCustom =
      !excludedSiteIds && orderedSiteIds.length > 0
        ? candidates.filter((s) => candidateIdSet.has(s.id))
        : candidates;
    const baseList = filteredByCustom.length > 0 ? filteredByCustom : candidates;
    return [...baseList].sort((a, b) => {
      const ra = orderRank.get(a.id) ?? 99999 + (rawIndexMap.get(a.id) ?? 0);
      const rb = orderRank.get(b.id) ?? 99999 + (rawIndexMap.get(b.id) ?? 0);
      return ra - rb;
    });
  }

  const compareBuildingThenFloor = (a: SiteFloorPlan, b: SiteFloorPlan, dir: 1 | -1): number => {
    const bIdxA = buildingIndexMap.get(a.subFacilityId || '') ?? 0;
    const bIdxB = buildingIndexMap.get(b.subFacilityId || '') ?? 0;
    if (bIdxA !== bIdxB) return bIdxA - bIdxB;
    const fA = metricsMap.get(a.id)?.floorOrderNumber ?? 0;
    const fB = metricsMap.get(b.id)?.floorOrderNumber ?? 0;
    if (fA !== fB) return (fA - fB) * dir;
    return ((rawIndexMap.get(a.id) ?? 0) - (rawIndexMap.get(b.id) ?? 0)) * dir;
  };

  const sorted = [...candidates].sort((a, b) => {
    switch (sortMode) {
      case 'building_floor_asc':
        return compareBuildingThenFloor(a, b, 1);
      case 'building_floor_desc':
        return compareBuildingThenFloor(a, b, -1);
      case 'active_first': {
        if (a.id === activeSiteId && b.id !== activeSiteId) return -1;
        if (b.id === activeSiteId && a.id !== activeSiteId) return 1;
        const activeBldId = activeSite?.subFacilityId || activeSubFacilityId;
        const aInActiveBld = (a.subFacilityId || '') === activeBldId;
        const bInActiveBld = (b.subFacilityId || '') === activeBldId;
        if (aInActiveBld && !bInActiveBld) return -1;
        if (bInActiveBld && !aInActiveBld) return 1;
        return compareBuildingThenFloor(a, b, 1);
      }
      case 'name_asc': {
        const subA = subFacilities.find((sf) => sf.id === a.subFacilityId)?.name ?? '';
        const subB = subFacilities.find((sf) => sf.id === b.subFacilityId)?.name ?? '';
        const labelA = `${a.name} ${subA}`.trim();
        const labelB = `${b.name} ${subB}`.trim();
        const cmp = labelA.localeCompare(labelB, 'ar');
        return cmp !== 0 ? cmp : compareBuildingThenFloor(a, b, 1);
      }
      case 'code_asc': {
        const subA = subFacilities.find((sf) => sf.id === a.subFacilityId)?.code ?? '';
        const subB = subFacilities.find((sf) => sf.id === b.subFacilityId)?.code ?? '';
        const codeA = `${subA}-${a.siteCode}`;
        const codeB = `${subB}-${b.siteCode}`;
        const cmp = codeA.localeCompare(codeB, 'en', { numeric: true });
        return cmp !== 0 ? cmp : compareBuildingThenFloor(a, b, 1);
      }
      case 'cables_desc': {
        const mA = metricsMap.get(a.id)!;
        const mB = metricsMap.get(b.id)!;
        if (mB.totalCableMeters !== mA.totalCableMeters) {
          return mB.totalCableMeters - mA.totalCableMeters;
        }
        if (mB.cablesCount !== mA.cablesCount) {
          return mB.cablesCount - mA.cablesCount;
        }
        return compareBuildingThenFloor(a, b, 1);
      }
      case 'elements_desc': {
        const mA = metricsMap.get(a.id)!;
        const mB = metricsMap.get(b.id)!;
        if (mB.elementsCount !== mA.elementsCount) {
          return mB.elementsCount - mA.elementsCount;
        }
        if (mB.roomsCount !== mA.roomsCount) {
          return mB.roomsCount - mA.roomsCount;
        }
        return compareBuildingThenFloor(a, b, 1);
      }
      default:
        return compareBuildingThenFloor(a, b, 1);
    }
  });

  // If orderedSiteIds was passed even with non-custom sortMode, preserve only included IDs in that explicit order
  if (orderedSiteIds && orderedSiteIds.length > 0 && sortMode === 'custom') {
    return sorted;
  }

  return sorted;
}

function wrapTextLinesForWidth(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const clean = (rawText || '').trim();
  if (!clean) return ['—'];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      // Split single oversized word/part-number safely
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth - 8 && chunk) {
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
    if (lines.length >= maxLines) break;
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && words.length > 0) {
    const lastIdx = maxLines - 1;
    let lastLine = lines[lastIdx];
    while (ctx.measureText(`${lastLine}…`).width > maxWidth && lastLine.length > 2) {
      lastLine = lastLine.slice(0, -1);
    }
    if (clean !== lines.join(' ')) {
      lines[lastIdx] = `${lastLine}…`;
    }
  }
  return lines;
}

function drawCrispHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillStyle: string,
  haloWidth = 3.5
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = haloWidth;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export interface VectorRenderOptions {
  allSites?: readonly SiteFloorPlan[];
  subFacilities?: readonly SubFacility[];
  layers?: Partial<LayerVisibility>;
  floorplanImg?: HTMLImageElement | null;
  showAllLabels?: boolean;
  /** Draw the CAD Site Key Legend Box (لوحة مفاتيح الموقع) right beside the blueprint at the bottom-right corner */
  showSiteLegend?: boolean;
  siteLegendScope?: SiteKeyLegendScope;
}

export function drawVectorBlueprintIntoBox(
  ctx: CanvasRenderingContext2D,
  site: SiteFloorPlan,
  box: { x: number; y: number; w: number; h: number },
  optionsOrAllSites?: readonly SiteFloorPlan[] | VectorRenderOptions
): void {
  const options: VectorRenderOptions = Array.isArray(optionsOrAllSites)
    ? { allSites: optionsOrAllSites }
    : (optionsOrAllSites as VectorRenderOptions) ?? {};

  const allSites = options.allSites;
  const subFacilities = options.subFacilities ?? [];
  const showWifi = options.layers?.showWifiCoverage ?? true;
  const showCableLengths = options.layers?.showCableLengths ?? true;
  const showRoomDimensions = options.layers?.showRoomDimensions ?? true;
  const showWallLengths = options.layers?.showWallLengths ?? false;
  const showAllLabels = options.showAllLabels ?? (options.layers?.showElementLabels ?? true);
  const showGrid = options.layers?.showGrid ?? true;
  const showFloorplan = options.layers?.showFloorplan ?? true;
  const includeSiteLegend = options.showSiteLegend ?? (options.layers?.showSiteLegend ?? true);

  const { drawingBox, legendBox } = computeBlueprintWithSiteLegendLayout(box, includeSiteLegend);

  const bounds = getFloorContentBounds(site, 44, allSites, showAllLabels) ?? {
    x: 0,
    y: 0,
    width: 1200,
    height: 760,
  };
  const scale = Math.min((drawingBox.w - 32) / bounds.width, (drawingBox.h - 32) / bounds.height);
  const offX =
    drawingBox.x + (drawingBox.w - bounds.width * scale) / 2 - bounds.x * scale;
  const offY =
    drawingBox.y + (drawingBox.h - bounds.height * scale) / 2 - bounds.y * scale;

  const layout = computeBlueprintLabelLayout({
    rooms: site.rooms,
    elements: site.elements,
    cables: site.cables,
    walls: site.walls,
    annotations: site.annotations,
    buildingSymbols: site.buildingSymbols,
    pixelsPerMeter: site.pixelsPerMeter,
    showCableLengths,
    showWallLengths,
    showWifiCoverage: showWifi,
    showElementLabels: showAllLabels,
    site,
    allSites,
  });

  const scopeSites = allSites && allSites.length > 0 ? allSites : [site];
  const projectElements = scopeSites.flatMap((s) => s.elements);
  const projectCables = scopeSites.flatMap((s) => s.cables);

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  // Subtle architectural grid strictly inside drawn bounds
  if (showGrid) {
    const startGridX = Math.floor(bounds.x / 40) * 40;
    const endGridX = Math.ceil((bounds.x + bounds.width) / 40) * 40;
    const startGridY = Math.floor(bounds.y / 40) * 40;
    const endGridY = Math.ceil((bounds.y + bounds.height) / 40) * 40;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = Math.max(0.7, 1 / scale);
    for (let gx = startGridX; gx <= endGridX; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, startGridY);
      ctx.lineTo(gx, endGridY);
      ctx.stroke();
    }
    for (let gy = startGridY; gy <= endGridY; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(startGridX, gy);
      ctx.lineTo(endGridX, gy);
      ctx.stroke();
    }
  }

  // Uploaded Architectural Floorplan Image (drawn cleanly underneath rooms & vectors)
  if (showFloorplan && options.floorplanImg) {
    ctx.save();
    ctx.globalAlpha = site.floorplanOpacity ?? 0.9;
    ctx.drawImage(options.floorplanImg, 0, 0, 1200, 760);
    ctx.restore();
  }

  // Outdoor Open Space & Parking Lot (مساحة الفضاء ومواقف السيارات) drawn underneath building footprint
  if (site.buildingFootprint) {
    const osGeom = resolveSiteOpenSpaceGeometry(site.buildingFootprint, site.pixelsPerMeter);
    if (osGeom) {
      const { totalPlotRect, kindMeta, stalls, driveLanes, primaryZone, badgeTitle, plotSummaryLabel } =
        osGeom;
      ctx.save();
      ctx.fillStyle = kindMeta.fillColor;
      ctx.strokeStyle = kindMeta.borderColor;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 6]);
      ctx.fillRect(totalPlotRect.x, totalPlotRect.y, totalPlotRect.width, totalPlotRect.height);
      ctx.strokeRect(totalPlotRect.x, totalPlotRect.y, totalPlotRect.width, totalPlotRect.height);
      ctx.setLineDash([]);

      // Drive aisles
      if (driveLanes.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([12, 8]);
        for (const lane of driveLanes) {
          ctx.beginPath();
          ctx.moveTo(lane.x1, lane.y1);
          ctx.lineTo(lane.x2, lane.y2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Parking stalls
      if (stalls.length > 0) {
        ctx.save();
        ctx.font = 'bold 9px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const st of stalls) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.05)';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.fillRect(st.x, st.y, st.width, st.height);
          ctx.strokeRect(st.x, st.y, st.width, st.height);
          if (st.width >= 24 && st.height >= 24) {
            ctx.fillStyle = '#334155';
            ctx.fillText('P', st.x + st.width / 2, st.y + st.height / 2);
          }
        }
        ctx.restore();
      }

      // Open space title pill
      const primaryX = primaryZone
        ? primaryZone.x + primaryZone.width / 2
        : totalPlotRect.x + totalPlotRect.width / 2;
      const primaryY = primaryZone
        ? primaryZone.side === 'front'
          ? primaryZone.y + Math.min(20, primaryZone.height / 2)
          : primaryZone.side === 'back'
          ? primaryZone.y + Math.max(16, primaryZone.height - 18)
          : primaryZone.y + primaryZone.height / 2
        : totalPlotRect.y + totalPlotRect.height - 16;

      drawTextPillBadge(ctx, {
        text: badgeTitle,
        x: primaryX,
        y: primaryY,
        fontSize: 9.5,
        fontFamily: DEFAULT_CANVAS_FONT,
        fill: kindMeta.badgeBg,
        border: kindMeta.badgeBorder,
        textColor: '#ffffff',
      });

      drawTextPillBadge(ctx, {
        text: plotSummaryLabel,
        x: totalPlotRect.x + totalPlotRect.width / 2,
        y: totalPlotRect.y + totalPlotRect.height + 14,
        fontSize: 8.8,
        fontFamily: DEFAULT_CANVAS_FONT,
        fill: '#ffffff',
        border: kindMeta.borderColor,
        textColor: '#0f172a',
      });
      ctx.restore();
    }
  }

  // Building Footprint (مسطح البناء) drawn underneath rooms (supports rectangular, angled-facade, trimmed built-only islands & courtyard holes)
  if (site.buildingFootprint) {
    const fp = site.buildingFootprint;
    ctx.save();
    const fpOuterPolys = getFootprintLocalOuterPolygons(fp);
    const fpHoles = getFootprintLocalHoles(fp);
    const isCustomPolyFp =
      (fp.outlinePolygons && fp.outlinePolygons.length > 0) ||
      (fp.outlinePoints && fp.outlinePoints.length >= 3) ||
      fpHoles.length > 0;
    if (isCustomPolyFp) {
      ctx.beginPath();
      for (const poly of fpOuterPolys) {
        if (poly.length < 3) continue;
        ctx.moveTo(fp.x + poly[0].x, fp.y + poly[0].y);
        for (let i = 1; i < poly.length; i += 1) {
          ctx.lineTo(fp.x + poly[i].x, fp.y + poly[i].y);
        }
        ctx.closePath();
      }
      for (const hole of fpHoles) {
        if (hole.length < 3) continue;
        ctx.moveTo(fp.x + hole[0].x, fp.y + hole[0].y);
        for (let i = 1; i < hole.length; i += 1) {
          ctx.lineTo(fp.x + hole[i].x, fp.y + hole[i].y);
        }
        ctx.closePath();
      }
      ctx.fillStyle = '#f8fafc';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      const angledSegs = fpOuterPolys.flatMap((poly) =>
        extractAngledFacadeSegments(
          poly,
          site.pixelsPerMeter || 25,
          fp.angledFacade?.facadeSide
        )
      );
      for (const seg of angledSegs) {
        ctx.beginPath();
        ctx.moveTo(fp.x + seg.a.x, fp.y + seg.a.y);
        ctx.lineTo(fp.x + seg.b.x, fp.y + seg.b.y);
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        drawTextPillBadge(ctx, {
          text: `${formatDecimal(seg.lengthMeters, 1)}م • ${formatDecimal(seg.angleDeg, 1)}°`,
          x: fp.x + seg.mid.x,
          y: fp.y + seg.mid.y,
          fontSize: 8.2,
          fontFamily: DEFAULT_CANVAS_FONT,
          fill: '#78350f',
          border: '#fbbf24',
          textColor: '#ffffff',
        });
      }
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.fillRect(fp.x - 5, fp.y - 5, fp.width + 10, fp.height + 10);
      ctx.strokeRect(fp.x - 5, fp.y - 5, fp.width + 10, fp.height + 10);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(fp.x, fp.y, fp.width, fp.height);
    }
    ctx.restore();
  }

  // Attached Single-Story Extension / Annex Wings (الأجزاء المستحدثة — دور واحد مرتبط بالمبنى)
  if ((site.buildingExtensions ?? []).length > 0) {
    for (const ext of site.buildingExtensions ?? []) {
      const accent = ext.accentColor || DEFAULT_EXTENSION_ACCENT;
      const ppm = Math.max(1, site.pixelsPerMeter || 25);
      const wM = ext.width / ppm;
      const hM = ext.height / ppm;
      const areaM2 = wM * hM;
      const storyTag = isSingleStoryExtension(ext) ? 'دور واحد فقط' : `${ext.storiesCount} أدوار`;
      ctx.save();
      ctx.fillStyle = 'rgba(204, 251, 241, 0.55)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 5]);
      ctx.fillRect(ext.x - 4, ext.y - 4, ext.width + 8, ext.height + 8);
      ctx.strokeRect(ext.x - 4, ext.y - 4, ext.width + 8, ext.height + 8);
      ctx.fillStyle = '#f0fdfa';
      ctx.fillRect(ext.x, ext.y, ext.width, ext.height);
      ctx.setLineDash([]);

      const passage = computeExtensionSharedPassageSegment(ext, site.buildingFootprint, ppm);
      if (passage) {
        ctx.strokeStyle = '#f0fdfa';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(passage.x1, passage.y1);
        ctx.lineTo(passage.x2, passage.y2);
        ctx.stroke();

        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(passage.x1, passage.y1);
        ctx.lineTo(passage.x2, passage.y2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      drawTextPillBadge(ctx, {
        text: `${ext.name} (${storyTag}) • ${formatDecimal(wM, 1)}×${formatDecimal(hM, 1)}م (${formatDecimal(areaM2, 1)}م²)`,
        x: ext.x + ext.width / 2,
        y: ext.attachSide === 'front' ? ext.y + ext.height + 15 : ext.y - 16,
        fontSize: 8.8,
        fontFamily: DEFAULT_CANVAS_FONT,
        fill: '#134e4a',
        border: '#2dd4bf',
        textColor: '#ffffff',
      });
      ctx.restore();
    }
  }

  // Rooms (Ordered back-to-front with opaque fill so front rooms completely hide underlying back room borders)
  // Corridors render as a flat architectural floor walkway without protruding thick wall strokes!
  site.rooms.forEach((r) => {
    const isCorridor = r.zoneKind === 'corridor';
    const zoneSpec = getRoomZoneSpec(r.zoneKind);
    const deptTheme = resolveRoomDepartmentTheme(r);
    ctx.save();
    ctx.fillStyle = deptTheme
      ? deptTheme.solidFill
      : isCorridor
      ? '#f1f5f9'
      : zoneSpec.solidFill;
    ctx.strokeStyle = deptTheme
      ? deptTheme.strokeColor
      : isCorridor
      ? '#94a3b8'
      : r.zoneKind && r.zoneKind !== 'room'
      ? zoneSpec.strokeColor
      : '#0f172a';
    ctx.lineWidth = isCorridor ? 1.1 : deptTheme ? 2.8 : 2.4;
    if (isCorridor) {
      ctx.setLineDash([6, 4]);
    }
    const hasPolyOrCuts = Boolean(
      (r.outlinePoints && r.outlinePoints.length >= 3) ||
        (r.openWallEdges && r.openWallEdges.length > 0) ||
        (r.wallOpenings && r.wallOpenings.length > 0)
    );
    if (hasPolyOrCuts) {
      const bGeom = computeRoomBoundaryGeometry(r, site.pixelsPerMeter || 25);
      const verts = bGeom.vertices;
      ctx.beginPath();
      ctx.moveTo(r.x + verts[0].x, r.y + verts[0].y);
      for (let idx = 1; idx < verts.length; idx += 1) {
        ctx.lineTo(r.x + verts[idx].x, r.y + verts[idx].y);
      }
      ctx.closePath();
      ctx.fill();

      const baseStroke = ctx.strokeStyle;
      const baseWidth = ctx.lineWidth;
      const hasAngled = Boolean(r.angledFacade && r.angledFacade.shape !== 'rectangular');
      for (const seg of bGeom.solidSegments) {
        ctx.beginPath();
        ctx.moveTo(r.x + seg.a.x, r.y + seg.a.y);
        ctx.lineTo(r.x + seg.b.x, r.y + seg.b.y);
        ctx.strokeStyle = hasAngled && seg.isDiagonal ? '#d97706' : baseStroke;
        ctx.lineWidth = hasAngled && seg.isDiagonal ? 2.6 : baseWidth;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const gap of bGeom.openingGaps) {
        ctx.strokeStyle = gap.kind === 'window' ? '#0284c7' : baseStroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x + gap.jambA[0].x, r.y + gap.jambA[0].y);
        ctx.lineTo(r.x + gap.jambA[1].x, r.y + gap.jambA[1].y);
        ctx.moveTo(r.x + gap.jambB[0].x, r.y + gap.jambB[0].y);
        ctx.lineTo(r.x + gap.jambB[1].x, r.y + gap.jambB[1].y);
        ctx.stroke();
        if (gap.kind === 'window') {
          ctx.strokeStyle = '#0ea5e9';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(r.x + gap.a.x, r.y + gap.a.y);
          ctx.lineTo(r.x + gap.b.x, r.y + gap.b.y);
          ctx.stroke();
        }
      }
    } else {
      ctx.fillRect(r.x, r.y, r.width, r.height);
      ctx.strokeRect(r.x, r.y, r.width, r.height);
    }
    ctx.restore();

    if (deptTheme?.departmentName && r.width >= 68 && r.height >= 44) {
      const badgeW = Math.min(
        Math.max(48, Math.min(r.width - 14, 150)),
        Math.max(46, computeTextPillSize(deptTheme.departmentName, 8.5, DEFAULT_CANVAS_FONT, 'bold', 44, 15).width)
      );
      ctx.save();
      drawRoundedRectPath(ctx, r.x + r.width - badgeW - 6, r.y + 5, badgeW, 15, 4);
      ctx.fillStyle = deptTheme.badgeBg;
      ctx.fill();
      ctx.fillStyle = deptTheme.badgeText;
      ctx.font = `bold 8.5px ${DEFAULT_CANVAS_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(deptTheme.departmentName, r.x + r.width - badgeW / 2 - 6, r.y + 12.5, badgeW - 6);
      ctx.restore();
    }

    if (r.labelStyle?.visible === false) return;

    const wM = pixelsToMeters(r.width, site.pixelsPerMeter);
    const hM = pixelsToMeters(r.height, site.pixelsPerMeter);
    const areaM2 = getRoomAreaSqMeters(r, site.pixelsPerMeter);
    const subText = showRoomDimensions
      ? r.outlinePoints && r.outlinePoints.length >= 3
        ? `${formatDecimal(areaM2, 1)}m² (${zoneSpec.labelAr})`
        : `${formatDecimal(wM, 1)}×${formatDecimal(hM, 1)}m (${formatDecimal(areaM2, 1)}m²)`
      : '';
    const roomFontFamily = r.labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT;
    const lay = computeRoomLabelLayout({
      roomWidth: r.width,
      roomHeight: r.height,
      title: r.name,
      subtitle: subText,
      offsetX: r.labelStyle?.offsetX ?? 0,
      offsetY: r.labelStyle?.offsetY ?? 0,
      fontSize: r.labelStyle?.fontSize ?? 13,
      lineHeight: r.labelStyle?.lineHeight,
      orientation: r.labelStyle?.orientation ?? 'horizontal',
    });

    const titleWrapW = Math.max(lay.localW, Math.min(260, r.width + 40));
    const roomLabelTheme = resolveLabelColorTheme(r.labelStyle, '#000000', '#334155');

    ctx.save();
    ctx.translate(r.x + lay.cx, r.y + lay.cy);
    if (lay.rotationDeg) {
      ctx.rotate((lay.rotationDeg * Math.PI) / 180);
    }

    if (!roomLabelTheme.isTransparent) {
      drawRoundedRectPath(
        ctx,
        -lay.localW / 2 - 4,
        -lay.localH / 2 - 3,
        lay.localW + 8,
        lay.localH + 6,
        5
      );
      ctx.fillStyle = roomLabelTheme.fillColor;
      ctx.fill();
      if (roomLabelTheme.borderColor && roomLabelTheme.borderColor !== 'transparent') {
        ctx.strokeStyle = roomLabelTheme.borderColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    ctx.font = `bold ${lay.fontSize}px ${roomFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = hasArabicCharacters(r.name) ? 'rtl' : 'ltr';
    const titleLines = wrapCanvasLines(ctx, r.name, titleWrapW, 3);
    const lineStep = lay.fontSize * lay.lineHeight;
    const titleStartY = showRoomDimensions
      ? -lay.localH / 2 + 4 + (lay.titleBlockH - (titleLines.length - 1) * lineStep) / 2
      : -((titleLines.length - 1) * lineStep) / 2;
    const subCenterY =
      -lay.localH / 2 + 4 + lay.titleBlockH + lay.subtitleGap + Math.round(lay.subFontSize * 0.65);

    titleLines.forEach((ln, idx) => {
      const ly = titleStartY + idx * lineStep;
      if (roomLabelTheme.isTransparent) {
        drawCrispHaloText(ctx, ln, 0, ly, roomLabelTheme.textColor, 4);
      } else {
        ctx.fillStyle = roomLabelTheme.textColor;
        ctx.fillText(ln, 0, ly);
      }
    });

    if (showRoomDimensions && subText) {
      ctx.font = `bold ${lay.subFontSize}px ${roomFontFamily}`;
      ctx.direction = 'ltr';
      if (roomLabelTheme.isTransparent) {
        drawCrispHaloText(ctx, subText, 0, subCenterY, roomLabelTheme.textColor, 3.5);
      } else {
        ctx.fillStyle = roomLabelTheme.textColor;
        ctx.fillText(subText, 0, subCenterY);
      }
    }
    ctx.restore();
  });

  // Integrated Multi-Door Openings Pass (rendered AFTER all room borders so inter-room doors break BOTH touching shared walls cleanly!)
  site.rooms.forEach((r) => {
    const doorGeoms = computeRoomDoorsGeometry(r, site.pixelsPerMeter);
    if (doorGeoms.length === 0) return;
    const zoneSpec = getRoomZoneSpec(r.zoneKind);
    const deptTheme = resolveRoomDepartmentTheme(r);
    const breakColor = deptTheme ? deptTheme.solidFill : zoneSpec.solidFill;

    doorGeoms.forEach((doorGeom) => {
      const isInterRoom = Boolean(doorGeom.door.connectedRoomId);
      const doorColor = isInterRoom ? '#0f766e' : '#92400e';
      const arcColor = isInterRoom ? '#14b8a6' : '#b45309';

      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.strokeStyle = breakColor;
      ctx.lineWidth = 8.2;
      ctx.beginPath();
      ctx.moveTo(doorGeom.openingStart.x, doorGeom.openingStart.y);
      ctx.lineTo(doorGeom.openingEnd.x, doorGeom.openingEnd.y);
      ctx.stroke();

      ctx.strokeStyle = doorColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(doorGeom.jambStart[0].x, doorGeom.jambStart[0].y);
      ctx.lineTo(doorGeom.jambStart[1].x, doorGeom.jambStart[1].y);
      ctx.moveTo(doorGeom.jambEnd[0].x, doorGeom.jambEnd[0].y);
      ctx.lineTo(doorGeom.jambEnd[1].x, doorGeom.jambEnd[1].y);
      ctx.stroke();

      for (const arc of doorGeom.arcs) {
        ctx.save();
        ctx.strokeStyle = arcColor;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        const startRad = (arc.startAngleDeg * Math.PI) / 180;
        const endRad = ((arc.startAngleDeg + arc.sweepAngleDeg) * Math.PI) / 180;
        ctx.arc(arc.cx, arc.cy, arc.radius, startRad, endRad, false);
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = doorColor;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(arc.leafStart.x, arc.leafStart.y);
        ctx.lineTo(arc.leafEnd.x, arc.leafEnd.y);
        ctx.stroke();
      }
      ctx.restore();
    });
  });

  // Wi-Fi Coverage Circles + Non-Overlapping Labels
  if (showWifi) {
    site.elements
      .filter((e) => e.type === 'wifiAp')
      .forEach((ap) => {
        const radiusMeters = ap.coverageRadiusMeters ?? 12;
        const radiusPx = metersToPixels(radiusMeters, site.pixelsPerMeter);
        ctx.save();
        ctx.fillStyle = 'rgba(2, 132, 199, 0.08)';
        ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(ap.x, ap.y, radiusPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        const wLabel = layout.wifiLabels.get(ap.id) ?? { x: 0, y: radiusPx - 20 };
        drawTextPillBadge(ctx, {
          text: `${ap.name}: ${formatDecimal(radiusMeters, 1)}m`,
          x: ap.x + wLabel.x,
          y: ap.y + wLabel.y,
          fontSize: 9.5,
          fill: 'rgba(255,255,255,0.94)',
          border: '#7dd3fc',
          textColor: '#0369a1',
        });
        ctx.restore();
      });
  }

  // Architectural Walls (styled cleanly by solid / partition / glass)
  site.walls.forEach((w) => {
    const isGlass = w.wallKind === 'glass';
    const isPartition = w.wallKind === 'partition';
    ctx.save();
    ctx.strokeStyle = isGlass ? '#0284c7' : isPartition ? '#334155' : '#0f172a';
    ctx.lineWidth = isGlass ? 3.5 : isPartition ? 4 : 5.5;
    ctx.lineCap = 'round';
    if (isGlass) ctx.setLineDash([10, 4]);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.restore();

    const isWallLabelVisible =
      w.labelStyle?.visible !== undefined ? w.labelStyle.visible : showWallLengths;
    if (isWallLabelVisible) {
      const wallPt = layout.wallLabels.get(w.id) ?? {
        x: (w.x1 + w.x2) / 2,
        y: (w.y1 + w.y2) / 2,
      };
      const wallPx = distancePx({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
      const wallMeters = pixelsToMeters(wallPx, site.pixelsPerMeter);
      const wallLabelTheme = resolveLabelColorTheme(w.labelStyle, '#0f172a', '#475569');
      drawTextPillBadge(ctx, {
        text: `${formatDecimal(wallMeters, 1)}m`,
        x: wallPt.x,
        y: wallPt.y,
        fontSize: 10,
        fill: wallLabelTheme.fillColor,
        border: wallLabelTheme.borderColor,
        textColor: wallLabelTheme.textColor,
        padX: 10,
      });
    }
  });

  // Architectural & MEP Building Symbols (Full CAD Vector Icons + Spaced Pill Labels)
  (site.buildingSymbols ?? []).forEach((sym) => {
    drawBuildingSymbolVector(ctx, sym);

    const visible = showAllLabels
      ? sym.labelStyle?.visible !== false
      : isBuildingSymbolLabelVisible(sym, false);
    const bOff = visible ? layout.buildingLabelOffsets.get(sym.id) : undefined;
    if (bOff) {
      const symLabelTheme = resolveLabelColorTheme(sym.labelStyle, '#000000', '#475569');
      drawTextPillBadge(ctx, {
        text: sym.name,
        x: sym.x + bOff.x,
        y: sym.y + bOff.y,
        fontSize: sym.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE,
        fontFamily: sym.labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT,
        lineHeight: sym.labelStyle?.lineHeight,
        vertical: sym.labelStyle?.orientation === 'vertical',
        fill: symLabelTheme.fillColor,
        border: symLabelTheme.borderColor,
        textColor: symLabelTheme.textColor,
      });
    }
  });

  // Cables (each route rendered in its distinct assigned color + cross-floor portals + length pills)
  site.cables.forEach((c, idx) => {
    const anchor = resolveCableAnchor(c, site.elements, site, allSites);
    const pts = getCableFullPoints(c, site.elements, site, allSites);
    if (pts.length < 2) return;
    const metrics = calculateCableMetrics(
      pts,
      site.pixelsPerMeter,
      CABLE_SLACK_MULTIPLIER,
      c.cableType,
      anchor?.verticalMeters ?? 0,
      anchor?.interBuildingMeters ?? 0,
      Boolean(anchor?.isCrossBuilding),
      Boolean(anchor?.isSameRack)
    );
    const routeColor = getCableRouteColor(c, idx, site.cables);
    ctx.strokeStyle = routeColor;
    ctx.lineWidth = 2.6;
    if (metrics.exceedsCat6Limit) {
      ctx.setLineDash([8, 5]);
    } else if (metrics.isFiber) {
      ctx.setLineDash([12, 4, 2, 4]);
    } else if (anchor?.isSameRack) {
      ctx.setLineDash([6, 3]);
    } else {
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw directional feeder arrow on Switch-to-Switch trunks (Feeder -> Fed)
    if (
      anchor?.sourceElement.type === 'switch' &&
      anchor?.targetElement.type === 'switch' &&
      pts.length >= 2
    ) {
      const segIdx = Math.min(pts.length - 2, Math.floor((pts.length - 1) / 2));
      const a = pts[segIdx];
      const b = pts[segIdx + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len >= 10) {
        const ux = dx / len;
        const uy = dy / len;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const tipX = mx + ux * 6;
        const tipY = my + uy * 6;
        const baseX = mx - ux * 5;
        const baseY = my - uy * 5;
        const px = -uy * 4.5;
        const py = ux * 4.5;
        ctx.save();
        ctx.fillStyle = routeColor;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX + px, baseY + py);
        ctx.lineTo(baseX - px, baseY - py);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (anchor?.isCrossFloor || anchor?.isCrossBuilding) {
      const isCrossBld = Boolean(anchor.isCrossBuilding);
      const portalStroke = isCrossBld ? '#0f766e' : '#4f46e5';
      const portalFill = isCrossBld ? '#f0fdfa' : '#eef2ff';
      const portalBorder = isCrossBld ? '#0d9488' : '#6366f1';
      const portalText = isCrossBld ? '#134e4a' : '#312e81';
      const dirDeg = anchor.interBuildingDirectionDeg ?? 90;
      const dirLabel = anchor.interBuildingDirectionLabelAr ?? 'شرق';
      const dirArrow = anchor.interBuildingDirectionArrow ?? '→';
      const portalLabel = isCrossBld
        ? `⇄ ${anchor.sourceFloor?.name ? `${anchor.sourceFloor.name}: ` : ''}${anchor.sourceElement.name} • ${formatDecimal(anchor.interBuildingMeters, 1)}م ${dirArrow}${dirLabel} (${dirDeg}°)`
        : `⇅ ${anchor.sourceElement.name}`;
      ctx.save();
      if (isCrossBld) {
        const { ux, uy } = canvasVectorFromBearing(dirDeg);
        const startX = pts[0].x + ux * 10;
        const startY = pts[0].y + uy * 10;
        const tipX = pts[0].x + ux * 36;
        const tipY = pts[0].y + uy * 36;
        ctx.strokeStyle = portalStroke;
        ctx.fillStyle = portalStroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        const angle = Math.atan2(uy, ux);
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - 8 * Math.cos(angle - 0.45), tipY - 8 * Math.sin(angle - 0.45));
        ctx.lineTo(tipX - 8 * Math.cos(angle + 0.45), tipY - 8 * Math.sin(angle + 0.45));
        ctx.closePath();
        ctx.fill();

        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, 11.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = portalStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, isCrossBld ? 7 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = portalStroke;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, isCrossBld ? 3 : 2.5, 0, Math.PI * 2);
      ctx.fill();

      drawTextPillBadge(ctx, {
        text: portalLabel,
        x: pts[0].x,
        y: pts[0].y - (isCrossBld ? 22 : 16),
        fontSize: 8.5,
        fill: portalFill,
        border: portalBorder,
        textColor: portalText,
      });
      ctx.restore();
    }

    const isCableLabelVisible =
      c.labelStyle?.visible !== undefined ? c.labelStyle.visible : showCableLengths;
    const labelPt = isCableLabelVisible ? layout.cableLabels.get(c.id) : undefined;
    if (labelPt) {
      const lenText = formatCableLengthLabel(metrics, c.cableType, c.extensionMethod);
      const cableDefaultColor = metrics.exceedsCat6Limit ? '#b91c1c' : routeColor;
      const cableLabelTheme = resolveLabelColorTheme(
        c.labelStyle,
        cableDefaultColor,
        metrics.exceedsCat6Limit ? '#dc2626' : routeColor
      );
      drawTextPillBadge(ctx, {
        text: lenText,
        x: labelPt.x,
        y: labelPt.y,
        fontSize: 10.5,
        fill: cableLabelTheme.fillColor,
        border: cableLabelTheme.borderColor,
        textColor: cableLabelTheme.textColor,
        padX: 12,
      });
    }
  });

  // Electrical PDU power-only links between Rack cabinets and their mounted switches/servers
  site.elements.forEach((el) => {
    if ((el.type !== 'switch' && el.type !== 'server') || !el.rackId) return;
    const hostRack = site.elements.find((r) => r.type === 'rack' && r.id === el.rackId);
    if (!hostRack) return;
    const dist = Math.hypot(hostRack.x - el.x, hostRack.y - el.y);
    if (dist < 22) return;
    ctx.save();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(hostRack.x, hostRack.y);
    ctx.lineTo(el.x, el.y);
    ctx.stroke();
    ctx.setLineDash([]);
    drawTextPillBadge(ctx, {
      text: '⚡ كهرباء',
      x: (hostRack.x + el.x) / 2,
      y: (hostRack.y + el.y) / 2,
      fontSize: 7.5,
      fill: '#fffbeb',
      border: '#d97706',
      textColor: '#92400e',
      padX: 6,
    });
    ctx.restore();
  });

  // Network Elements (Full CAD Vector Icons + Rotations + Spaced Non-Overlapping Pill Labels)
  site.elements.forEach((el) => {
    const switchStats =
      el.type === 'switch'
        ? getSwitchPowerAndPorts(el, projectElements, projectCables)
        : null;
    const hasPoeAlert = Boolean(
      switchStats?.isOverPoeBudget || switchStats?.isOverPortCapacity
    );

    drawNetworkElementVector(ctx, el, hasPoeAlert, 0.56);

    const visible = showAllLabels
      ? el.labelStyle?.visible !== false
      : isElementLabelVisible(el, false);
    const eOff = visible ? layout.elementLabelOffsets.get(el.id) : undefined;
    if (eOff) {
      const elLabelTheme = resolveLabelColorTheme(
        el.labelStyle,
        hasPoeAlert ? '#b91c1c' : '#000000',
        hasPoeAlert ? '#dc2626' : '#334155'
      );
      drawTextPillBadge(ctx, {
        text: el.name,
        x: el.x + eOff.x,
        y: el.y + eOff.y,
        fontSize: el.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE,
        fontFamily: el.labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT,
        lineHeight: el.labelStyle?.lineHeight,
        vertical: el.labelStyle?.orientation === 'vertical',
        fill: elLabelTheme.fillColor,
        border: elLabelTheme.borderColor,
        textColor: elLabelTheme.textColor,
      });
    }
  });

  // Annotations (`text`, `callout` w/ tail, `note` w/ header band — clean full wrapping)
  (site.annotations ?? []).forEach((ann) => {
    drawAnnotationVector(ctx, ann);
  });

  ctx.restore();

  // Print CAD Site Key Legend Box (لوحة مفاتيح الموقع) cleanly beside the blueprint at the bottom-right corner
  if (legendBox) {
    const legendScope: SiteKeyLegendScope =
      options.siteLegendScope ?? (subFacilities.length > 0 ? 'site' : 'floor');
    const legendStats = computeSiteKeyLegendStats(
      site,
      allSites ? [...allSites] : [site],
      [...subFacilities],
      legendScope
    );
    drawSiteKeyLegendOnCanvas(ctx, legendStats, legendBox);
  }
}

function drawPdfHeaderAndFooter(
  ctx: CanvasRenderingContext2D,
  facility: FacilityProfile,
  subtitle: string,
  pageIndex: number,
  totalPages: number
): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PDF_PAGE_W, PDF_PAGE_H);

  // Top Band
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(0, 0, PDF_PAGE_W, 96);

  ctx.fillStyle = '#ffffff';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.font = 'bold 26px Arial, Tahoma, sans-serif';
  ctx.fillText(
    `${facility.organizationName} — ${facility.facilityName}`,
    PDF_PAGE_W - 44,
    42,
    PDF_PAGE_W * 0.56
  );

  ctx.font = 'bold 16px Arial, Tahoma, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.fillText(subtitle, PDF_PAGE_W - 44, 74, PDF_PAGE_W * 0.56);

  // Meta on Left side of header (maxWidth guarantees zero collision with right title)
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px Arial, Tahoma, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`كود المنشأة: ${facility.siteCode}`, 44, 38, PDF_PAGE_W * 0.34);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '14px Arial, Tahoma, sans-serif';
  ctx.fillText(
    `التاريخ: ${new Date().toLocaleDateString('ar-SA')}  •  المهندس: ${facility.contactEngineer || 'غير محدد'}`,
    44,
    68,
    PDF_PAGE_W * 0.34
  );

  // Footer
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(40, PDF_PAGE_H - 48);
  ctx.lineTo(PDF_PAGE_W - 40, PDF_PAGE_H - 48);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 13px Arial, Tahoma, sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText(
    'تم الإنشاء بواسطة NetPlan — نظام تخطيط وهندسة الشبكات للمنشآت',
    PDF_PAGE_W - 44,
    PDF_PAGE_H - 22,
    PDF_PAGE_W * 0.65
  );
  ctx.textAlign = 'left';
  ctx.fillText(`صفحة ${pageIndex} من ${totalPages}`, 44, PDF_PAGE_H - 22);
}

async function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Renders a high-resolution vector PNG/JPEG DataURL of a floorplan suitable for crisp native printing.
 */
export async function renderFloorPrintDataUrl(
  site: SiteFloorPlan,
  allSites: readonly SiteFloorPlan[],
  layers?: Partial<LayerVisibility>,
  width = 2100,
  height = 1220
): Promise<string | null> {
  if (!hasFloorContent(site) && typeof document === 'undefined') return null;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const floorplanImg =
    site.floorplanUrl && (layers?.showFloorplan ?? true)
      ? await loadImageFromDataUrl(site.floorplanUrl)
      : null;

  drawVectorBlueprintIntoBox(
    ctx,
    site,
    { x: 0, y: 0, w: width, h: height },
    {
      allSites,
      layers,
      floorplanImg,
      showAllLabels: true,
    }
  );
  return canvas.toDataURL('image/png');
}

/**
 * Generates and downloads a multi-page A4 Landscape PDF containing floor blueprints
 * (filtered and sorted by building, entity, or custom order), optional inter-building schematic,
 * optional summary cover sheet, and the consolidated Engineering Bill of Materials (BOM).
 */
export async function exportProjectToPdf(payload: {
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
  activeSiteId: string;
  layers?: Partial<LayerVisibility>;
  printConfig?: Partial<BlueprintPrintJobConfig>;
}): Promise<string> {
  const cfg = payload.printConfig;
  const scope: BlueprintPrintScope = cfg?.scope ?? 'entity';

  if (scope === 'campus') {
    return exportCampusDiagramPdf({
      facility: payload.facility,
      subFacilities: payload.subFacilities,
      sites: payload.sites,
      showCableLengths: payload.layers?.showCableLengths ?? true,
    });
  }

  if (scope === 'entityMap') {
    return exportEntityMapPdf({
      facility: payload.facility,
      subFacilities: payload.subFacilities,
      sites: payload.sites,
      showCableLengths: payload.layers?.showCableLengths ?? true,
    });
  }

  if (scope === 'isometric') {
    return exportIsometricBlueprintPdf({
      facility: payload.facility,
      subFacilities: payload.subFacilities,
      sites: payload.sites,
      activeSiteId: payload.activeSiteId,
      targetBuildingId: cfg?.targetBuildingId,
      isometricConfig: cfg?.isometricConfig,
      includeBomTable: cfg?.includeBomTable ?? false,
      showFloorKpiBar: cfg?.showFloorKpiBar ?? true,
    });
  }

  const sortMode: BlueprintSortMode = cfg?.sortMode ?? 'active_first';
  const skipEmptyFloors = cfg?.skipEmptyFloors ?? true;
  const showFloorKpiBar = cfg?.showFloorKpiBar ?? true;
  const includeBomTable = cfg?.includeBomTable ?? true;
  const includeEntitySummaryCover = cfg?.includeEntitySummaryCover ?? false;
  const printProjection = cfg?.printProjection ?? '2d';
  const isoCfg = resolveIsometricPrintConfig(cfg?.isometricConfig);
  const includeIsometricView = Boolean(cfg?.includeIsometricView);
  const includeCampusDiagram = Boolean(
    cfg?.includeCampusDiagram && payload.subFacilities.length >= 1
  );
  const includeEntityMap = Boolean(
    cfg?.includeEntityMap && payload.subFacilities.length >= 1
  );
  const campusPlacement = cfg?.campusPlacement ?? 'first';

  let selectedFloors: SiteFloorPlan[];
  if (cfg?.orderedSiteIds && cfg.orderedSiteIds.length > 0) {
    const byId = new Map(payload.sites.map((s) => [s.id, s]));
    selectedFloors = cfg.orderedSiteIds
      .map((id) => byId.get(id))
      .filter((s): s is SiteFloorPlan => Boolean(s))
      .filter((s) => (skipEmptyFloors ? hasFloorContent(s) : true));
  } else {
    selectedFloors = sortAndFilterBlueprints({
      sites: payload.sites,
      subFacilities: payload.subFacilities,
      activeSiteId: payload.activeSiteId,
      scope,
      targetBuildingId: cfg?.targetBuildingId,
      sortMode,
      skipEmptyFloors,
    });
  }

  if (
    selectedFloors.length === 0 &&
    !includeCampusDiagram &&
    !includeEntityMap &&
    !includeIsometricView
  ) {
    throw new Error('المخطط فارغ حالياً — أضف غرفاً أو عناصر هندسية أولاً أو عطّل خيار تخطي الأدوار الفارغة.');
  }

  const targetBuilding =
    scope === 'building'
      ? payload.subFacilities.find(
          (sf) =>
            sf.id ===
            (cfg?.targetBuildingId ||
              payload.sites.find((s) => s.id === payload.activeSiteId)?.subFacilityId)
        )
      : undefined;

  const scopeTitleAr =
    scope === 'floor' && selectedFloors[0]
      ? `${selectedFloors[0].name} (${selectedFloors[0].siteCode})`
      : scope === 'building' && targetBuilding
      ? `مبنى ${targetBuilding.name} (${selectedFloors.length} أدوار)`
      : `كامل الكيان (${selectedFloors.length} مخططات)`;

  const multiReport = generateMultiSiteBomReport(
    selectedFloors.length > 0 ? selectedFloors : payload.sites,
    scopeTitleAr,
    targetBuilding?.code || payload.facility.siteCode,
    payload.facility,
    targetBuilding?.name
  );

  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير ملف PDF.');
  }

  // Pre-compute wrapped BOM pages before drawing floor footers so total page count is exact
  const tableX = 40;
  const tableW = PDF_PAGE_W - 80;
  const colWidths = [200, 340, 520, 110, 115, 389]; // sums to 1674 === tableW
  const colLabels = ['التصنيف', 'البند الهندسي', 'المواصفات الفنية', 'الكمية', 'الوحدة', 'ملاحظات'];
  const headerRowH = 52;
  const maxTableY = PDF_PAGE_H - 68;

  let cursorXRight = tableX + tableW;
  const cols = colWidths.map((w, idx) => {
    const rightEdge = cursorXRight;
    const leftEdge = cursorXRight - w;
    cursorXRight = leftEdge;
    return {
      label: colLabels[idx],
      leftEdge,
      rightEdge,
      w,
    };
  });

  interface BomRenderRow {
    catLines: string[];
    itemLines: string[];
    specLines: string[];
    qtyText: string;
    unitLines: string[];
    noteLines: string[];
    rowH: number;
  }

  const bomChunks: BomRenderRow[][] = [];
  if (includeBomTable && multiReport.lineItems.length > 0) {
    const preparedRows: BomRenderRow[] = multiReport.lineItems.map((item) => {
      ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
      const catLines = wrapTextLinesForWidth(ctx, item.category || '', cols[0].w - 28, 2);
      const itemLines = wrapTextLinesForWidth(ctx, item.itemName || '', cols[1].w - 28, 2);
      ctx.font = '13.5px Arial, Tahoma, sans-serif';
      const specLines = wrapTextLinesForWidth(ctx, item.spec || '', cols[2].w - 28, 3);
      const unitLines = wrapTextLinesForWidth(ctx, item.unit || '', cols[4].w - 22, 2);
      const noteLines = wrapTextLinesForWidth(ctx, item.notes || '—', cols[5].w - 28, 3);
      const maxLines = Math.max(
        catLines.length,
        itemLines.length,
        specLines.length,
        unitLines.length,
        noteLines.length,
        1
      );
      return {
        catLines,
        itemLines,
        specLines,
        qtyText:
          item.unit === 'متر'
            ? formatDecimal(item.quantity, 1)
            : formatDecimal(item.quantity, 0),
        unitLines,
        noteLines,
        rowH: Math.max(58, maxLines * 25 + 26),
      };
    });

    let currentChunk: BomRenderRow[] = [];
    let simulatedY = 122 + headerRowH + 8;
    for (const row of preparedRows) {
      if (simulatedY + row.rowH > maxTableY && currentChunk.length > 0) {
        bomChunks.push(currentChunk);
        currentChunk = [];
        simulatedY = 122 + headerRowH + 8;
      }
      currentChunk.push(row);
      simulatedY += row.rowH;
    }
    if (currentChunk.length > 0) bomChunks.push(currentChunk);
  }

  const coverPagesCount = includeEntitySummaryCover ? 1 : 0;
  const entityMapPagesCount = includeEntityMap ? 1 : 0;
  const campusPagesCount = includeCampusDiagram ? 1 : 0;
  const isoOverviewPagesCount = includeIsometricView ? 1 : 0;
  const floorSheetsMultiplier = printProjection === 'both' ? 2 : 1;
  const totalPages =
    coverPagesCount +
    entityMapPagesCount +
    campusPagesCount +
    isoOverviewPagesCount +
    selectedFloors.length * floorSheetsMultiplier +
    bomChunks.length;
  const pages: PdfRasterPage[] = [];
  let currentPageNumber = 0;

  let loadedEntityMapImg: HTMLImageElement | null = null;
  if (includeEntityMap && payload.facility.entityMapUrl) {
    try {
      loadedEntityMapImg = await loadImageFromDataUrl(payload.facility.entityMapUrl);
    } catch {
      loadedEntityMapImg = null;
    }
  }

  // Optional Page: Executive Cover & Blueprint Sorting Index
  if (includeEntitySummaryCover) {
    currentPageNumber += 1;
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `فهرس وملخص طباعة المخططات الهندسية — ${scopeTitleAr}`,
      currentPageNumber,
      totalPages
    );

    drawRoundedRectPath(ctx, tableX, 118, tableW, 112, 12);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0369a1';
    ctx.font = 'bold 18px Arial, Tahoma, sans-serif';
    ctx.fillText(
      `بطاقة نطاق الطباعة: ${scopeTitleAr}`,
      tableX + tableW - 22,
      150
    );

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14.5px Arial, Tahoma, sans-serif';
    ctx.fillText(
      `الجهة: ${payload.facility.organizationName}  •  الكيان: ${payload.facility.facilityName} (${payload.facility.siteCode})  •  المدينة: ${payload.facility.city || '—'}`,
      tableX + tableW - 22,
      182
    );
    ctx.fillStyle = '#334155';
    ctx.fillText(
      `عدد المخططات المضمنة: ${selectedFloors.length} مخطط  •  إجمالي التمديدات (+15%): ${formatDecimal(multiReport.totalCableMeters, 1)} م  •  السويتشات: ${multiReport.totalSwitches}  •  نقاط الشبكة: ${multiReport.totalWallJacks}`,
      tableX + tableW - 22,
      210
    );

    // Index table of ordered blueprints
    let idxY = 250;
    drawRoundedRectPath(ctx, tableX, idxY, tableW, 44, 8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
    ctx.fillText('ترتيب المخطط في الملف', tableX + tableW - 18, idxY + 27);
    ctx.fillText('المبنى / المرفق', tableX + tableW - 240, idxY + 27);
    ctx.fillText('اسم الدور / المخطط', tableX + tableW - 560, idxY + 27);
    ctx.fillText('الكود', tableX + tableW - 880, idxY + 27);
    ctx.fillText('الغرف والمكونات', tableX + tableW - 1060, idxY + 27);
    ctx.fillText('المسارات وإجمالي الكابلات (+15%)', tableX + tableW - 1340, idxY + 27);
    idxY += 50;

    selectedFloors.slice(0, 16).forEach((fl, flIdx) => {
      const sub = payload.subFacilities.find((sf) => sf.id === fl.subFacilityId);
      const flMetrics = computeFloorPrintMetrics(fl, payload.sites, flIdx);
      const rowH = 44;
      ctx.fillStyle = flIdx % 2 === 0 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(tableX, idxY, tableW, rowH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(tableX, idxY, tableW, rowH);

      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
      ctx.fillText(`مخطط #${flIdx + 1}`, tableX + tableW - 18, idxY + 27);

      ctx.fillStyle = '#0f172a';
      ctx.fillText(sub ? `${sub.name} (${sub.code})` : payload.facility.facilityName, tableX + tableW - 240, idxY + 27, 300);
      ctx.fillText(fl.name, tableX + tableW - 560, idxY + 27, 300);
      ctx.fillText(fl.siteCode, tableX + tableW - 880, idxY + 27, 160);
      ctx.fillStyle = '#334155';
      ctx.fillText(
        `${flMetrics.roomsCount} غرفة • ${flMetrics.elementsCount} مكون`,
        tableX + tableW - 1060,
        idxY + 27,
        260
      );
      ctx.fillStyle = '#047857';
      ctx.fillText(
        `${flMetrics.cablesCount} مسار • ${formatDecimal(flMetrics.totalCableMeters, 1)} م`,
        tableX + tableW - 1340,
        idxY + 27,
        300
      );
      idxY += rowH;
    });

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  }

  const renderCampusPage = () => {
    currentPageNumber += 1;
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `المخطط الهندسي للربط بين المباني والمواقع (${payload.subFacilities.length} مبانٍ)`,
      currentPageNumber,
      totalPages
    );
    const box = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 990 };
    drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawCampusDiagramIntoBox(
      ctx,
      {
        subFacilities: payload.subFacilities,
        sites: payload.sites,
        showCableLengths: payload.layers?.showCableLengths ?? true,
      },
      { x: box.x + 4, y: box.y + 4, w: box.w - 8, h: box.h - 8 }
    );

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  };

  const renderEntityMapPage = () => {
    currentPageNumber += 1;
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `خريطة الكيان التفاعلية والموقع العام (${payload.subFacilities.length} مبانٍ)`,
      currentPageNumber,
      totalPages
    );
    const box = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 990 };
    drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawEntityMapIntoBox(
      ctx,
      {
        facility: payload.facility,
        subFacilities: payload.subFacilities,
        sites: payload.sites,
        showCableLengths: payload.layers?.showCableLengths ?? true,
        entityMapImg: loadedEntityMapImg,
      },
      { x: box.x + 4, y: box.y + 4, w: box.w - 8, h: box.h - 8 }
    );

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  };

  const renderIsometricOverviewPage = () => {
    currentPageNumber += 1;
    const isoTarget = resolveIsometricPrintTarget({
      sites: payload.sites,
      subFacilities: payload.subFacilities,
      activeSiteId: payload.activeSiteId,
      targetBuildingId: cfg?.targetBuildingId ?? targetBuilding?.id,
      config: {
        ...isoCfg,
        isoScope:
          scope === 'entity'
            ? isoCfg.isoScope === 'activeFloor'
              ? 'campus'
              : isoCfg.isoScope
            : scope === 'floor'
            ? 'activeFloor'
            : 'building',
      },
    });
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      isoTarget.titleAr,
      currentPageNumber,
      totalPages
    );
    const box = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 992 };
    drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawIsometricBlueprintIntoBox(
      ctx,
      {
        sites: payload.sites,
        subFacilities: payload.subFacilities,
        activeSiteId: payload.activeSiteId,
        targetBuildingId: cfg?.targetBuildingId ?? targetBuilding?.id,
        config: {
          ...isoCfg,
          isoScope: isoTarget.isoScope,
        },
      },
      { x: box.x + 4, y: box.y + 4, w: box.w - 8, h: box.h - 8 }
    );

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  };

  if (includeEntityMap && campusPlacement === 'first') {
    renderEntityMapPage();
  }

  if (includeCampusDiagram && campusPlacement === 'first') {
    renderCampusPage();
  }

  if (includeIsometricView && campusPlacement === 'first') {
    renderIsometricOverviewPage();
  }

  const drawFloorKpiStrip = (
    floor: SiteFloorPlan,
    floorReport: ReturnType<typeof generateBomReport>
  ) => {
    if (!showFloorKpiBar) return;
    const keyStats = computeSiteKeyLegendStats(floor, payload.sites, payload.subFacilities, 'site');
    const stripY = 1044;
    const stripH = 74;
    const kpis: Array<{ label: string; val: string; bg?: string; border?: string; valColor?: string }> = [
      { label: 'إجمالي الكابلات (+15%)', val: `${formatDecimal(floorReport.totalCableMeters, 1)} م`, bg: '#f0fdf4', border: '#bbf7d0', valColor: '#166534' },
      { label: 'لفات 305م', val: `${floorReport.cableRolls305m}` },
      { label: 'منافذ RJ45', val: `${floorReport.keystoneJacksCount}` },
      { label: 'نقاط Wi-Fi', val: `${floorReport.wifiAp15wCount + floorReport.wifiAp30wCount}` },
      {
        label: 'التغذية الشبكية للموقع',
        val: keyStats.feedingSummaryAr,
        bg: '#f0f9ff',
        border: '#bae6fd',
        valColor: '#0c4a6e',
      },
    ];
    const totalW = PDF_PAGE_W - 80;
    const gap = 12;
    const regularW = Math.round((totalW - gap * 4) * 0.16);
    const feedW = totalW - regularW * 4 - gap * 4;
    let cursorX = PDF_PAGE_W - 40;
    kpis.forEach((k, idx) => {
      const cardW = idx === 4 ? feedW : regularW;
      cursorX -= cardW;
      drawRoundedRectPath(ctx, cursorX, stripY, cardW, stripH, 9);
      ctx.fillStyle = k.bg ?? '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = k.border ?? '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 12px Arial, Tahoma, sans-serif';
      ctx.fillText(k.label, cursorX + cardW / 2, stripY + 24);

      ctx.fillStyle = k.valColor ?? '#0f172a';
      ctx.font = idx === 4 ? 'bold 14px Arial, Tahoma, sans-serif' : 'bold 19px Arial, Tahoma, sans-serif';
      ctx.fillText(k.val, cursorX + cardW / 2, stripY + 53, cardW - 20);
      cursorX -= gap;
    });
  };

  // 1. Render one (or two if 'both') A4 Landscape blueprint sheet(s) per selected Floor in exact sorted order
  for (let i = 0; i < selectedFloors.length; i++) {
    const floor = selectedFloors[i];
    const sub = payload.subFacilities.find((sf) => sf.id === floor.subFacilityId);
    const floorReport = generateBomReport(floor, payload.facility, sub?.name, payload.sites);
    const box = {
      x: 40,
      y: 118,
      w: PDF_PAGE_W - 80,
      h: showFloorKpiBar ? 906 : 994,
    };

    if (printProjection === '2d' || printProjection === 'both') {
      currentPageNumber += 1;
      drawPdfHeaderAndFooter(
        ctx,
        payload.facility,
        `مخطط 2D (${i + 1}/${selectedFloors.length}): ${sub ? `${sub.name} / ` : ''}${floor.name} (${floor.siteCode})`,
        currentPageNumber,
        totalPages
      );
      drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.stroke();

      const floorplanImg =
        floor.floorplanUrl && (payload.layers?.showFloorplan ?? true)
          ? await loadImageFromDataUrl(floor.floorplanUrl)
          : null;

      drawVectorBlueprintIntoBox(
        ctx,
        floor,
        {
          x: box.x + 4,
          y: box.y + 4,
          w: box.w - 8,
          h: box.h - 8,
        },
        {
          allSites: payload.sites,
          subFacilities: payload.subFacilities,
          layers: payload.layers,
          floorplanImg,
          showAllLabels: true,
        }
      );

      drawFloorKpiStrip(floor, floorReport);

      pages.push({
        width: PDF_PAGE_W,
        height: PDF_PAGE_H,
        jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
      });
    }

    if (printProjection === 'iso25d' || printProjection === 'both') {
      currentPageNumber += 1;
      drawPdfHeaderAndFooter(
        ctx,
        payload.facility,
        `منظور أيزومتري 2.5D (${i + 1}/${selectedFloors.length}): ${sub ? `${sub.name} / ` : ''}${floor.name} (${floor.siteCode})`,
        currentPageNumber,
        totalPages
      );
      drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.stroke();

      drawIsometricBlueprintIntoBox(
        ctx,
        {
          sites: payload.sites,
          subFacilities: payload.subFacilities,
          activeSiteId: floor.id,
          explicitFloors: [floor],
          config: { ...isoCfg, isoScope: 'activeFloor' },
        },
        {
          x: box.x + 4,
          y: box.y + 4,
          w: box.w - 8,
          h: box.h - 8,
        }
      );

      drawFloorKpiStrip(floor, floorReport);

      pages.push({
        width: PDF_PAGE_W,
        height: PDF_PAGE_H,
        jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
      });
    }
  }

  if (includeIsometricView && campusPlacement === 'last') {
    renderIsometricOverviewPage();
  }

  if (includeEntityMap && campusPlacement === 'last') {
    renderEntityMapPage();
  }

  if (includeCampusDiagram && campusPlacement === 'last') {
    renderCampusPage();
  }

  // 2. Render Consolidated Project/Building BOM & Schedule Page(s) with wrapped non-overlapping columns
  bomChunks.forEach((chunk) => {
    currentPageNumber += 1;
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `جدول الكميات والمواصفات الهندسية الموحد (Auto-BOM) — ${multiReport.siteName}`,
      currentPageNumber,
      totalPages
    );

    let cursorY = 122;
    drawRoundedRectPath(ctx, tableX, cursorY, tableW, headerRowH, 8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = 'bold 16px Arial, Tahoma, sans-serif';
    cols.forEach((col) => {
      ctx.fillText(col.label, col.rightEdge - 14, cursorY + 33, col.w - 24);
    });
    cursorY += headerRowH + 8;

    chunk.forEach((row, rIdx) => {
      ctx.fillStyle = rIdx % 2 === 0 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(tableX, cursorY, tableW, row.rowH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(tableX, cursorY, tableW, row.rowH);

      const drawCellLines = (
        lines: string[],
        col: { leftEdge: number; rightEdge: number; w: number },
        color: string,
        font: string,
        alignRight = true
      ) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(col.leftEdge + 4, cursorY + 2, col.w - 8, row.rowH - 4);
        ctx.clip();
        ctx.fillStyle = color;
        ctx.font = font;
        ctx.direction = 'rtl';
        ctx.textAlign = alignRight ? 'right' : 'center';
        const blockH = lines.length * 25;
        const baseY = cursorY + (row.rowH - blockH) / 2 + 18;
        lines.forEach((ln, lIdx) => {
          const tx = alignRight ? col.rightEdge - 14 : col.leftEdge + col.w / 2;
          ctx.fillText(ln, tx, baseY + lIdx * 25);
        });
        ctx.restore();
      };

      drawCellLines(row.catLines, cols[0], '#0f172a', 'bold 13.5px Arial, Tahoma, sans-serif');
      drawCellLines(row.itemLines, cols[1], '#000000', 'bold 14px Arial, Tahoma, sans-serif');
      drawCellLines(row.specLines, cols[2], '#1e293b', '13.5px Arial, Tahoma, sans-serif');
      drawCellLines([row.qtyText], cols[3], '#0369a1', 'bold 16px Arial, Tahoma, sans-serif', false);
      drawCellLines(row.unitLines, cols[4], '#000000', '13.5px Arial, Tahoma, sans-serif');
      drawCellLines(row.noteLines, cols[5], '#475569', '13px Arial, Tahoma, sans-serif');

      cursorY += row.rowH;
    });

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(jpegDataUrl),
    });
  });

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const scopeSlug =
    scope === 'building' && targetBuilding
      ? `${payload.facility.siteCode || 'NP'}-${targetBuilding.code}-${targetBuilding.name}`
      : scope === 'floor' && selectedFloors[0]
      ? `${payload.facility.siteCode || 'NP'}-${selectedFloors[0].siteCode}-${selectedFloors[0].name}`
      : `${payload.facility.siteCode || 'NP'}-${payload.facility.facilityName}`;
  const slug = sanitizeFileSlug(scopeSlug);
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}


interface PdfRtlColumnSpec {
  label: string;
  w: number;
  align?: 'right' | 'center';
  bold?: boolean;
  color?: string;
}

function paginateRtlTableSections(
  ctx: CanvasRenderingContext2D,
  sections: Array<{
    sectionTitle: string;
    columns: PdfRtlColumnSpec[];
    rows: Array<{ cells: string[]; highlightColor?: string }>;
  }>,
  tableW: number,
  startY: number,
  maxY: number
): Array<
  Array<{
    sectionTitle: string;
    columns: Array<PdfRtlColumnSpec & { leftEdge: number; rightEdge: number }>;
    rows: Array<{ cellLines: string[][]; rowH: number; highlightColor?: string }>;
  }>
> {
  const pages: Array<
    Array<{
      sectionTitle: string;
      columns: Array<PdfRtlColumnSpec & { leftEdge: number; rightEdge: number }>;
      rows: Array<{ cellLines: string[][]; rowH: number; highlightColor?: string }>;
    }>
  > = [];

  let currentPageBlocks: (typeof pages)[number] = [];
  let cursorY = startY;

  const pushPage = () => {
    if (currentPageBlocks.length > 0) {
      pages.push(currentPageBlocks);
      currentPageBlocks = [];
    }
    cursorY = startY;
  };

  for (const sec of sections) {
    if (sec.rows.length === 0) continue;
    const sumW = sec.columns.reduce((s, c) => s + c.w, 0);
    const scaleW = sumW > 0 ? tableW / sumW : 1;
    let rightCur = 40 + tableW;
    const cols = sec.columns.map((c) => {
      const scaledW = Math.round(c.w * scaleW);
      const rightEdge = rightCur;
      const leftEdge = rightCur - scaledW;
      rightCur = leftEdge;
      return { ...c, w: scaledW, leftEdge, rightEdge };
    });

    const prepared = sec.rows.map((r) => {
      const cellLines = r.cells.map((val, cIdx) => {
        ctx.font = cols[cIdx].bold
          ? 'bold 13.5px Arial, Tahoma, sans-serif'
          : '13px Arial, Tahoma, sans-serif';
        return wrapTextLinesForWidth(ctx, val || '—', Math.max(40, cols[cIdx].w - 20), 2);
      });
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      return {
        cellLines,
        rowH: Math.max(46, maxLines * 24 + 20),
        highlightColor: r.highlightColor,
      };
    });

    const sectionTitleH = 38;
    const headerRowH = 44;

    if (cursorY + sectionTitleH + headerRowH + prepared[0].rowH > maxY) {
      pushPage();
    }

    let currentBlockRows: typeof prepared = [];
    cursorY += sectionTitleH + headerRowH + 6;

    for (const row of prepared) {
      if (cursorY + row.rowH > maxY && currentBlockRows.length > 0) {
        currentPageBlocks.push({
          sectionTitle: sec.sectionTitle,
          columns: cols,
          rows: currentBlockRows,
        });
        pushPage();
        cursorY += sectionTitleH + headerRowH + 6;
        currentBlockRows = [];
      }
      currentBlockRows.push(row);
      cursorY += row.rowH;
    }

    if (currentBlockRows.length > 0) {
      currentPageBlocks.push({
        sectionTitle: sec.sectionTitle,
        columns: cols,
        rows: currentBlockRows,
      });
      cursorY += 20;
    }
  }

  if (currentPageBlocks.length > 0) {
    pages.push(currentPageBlocks);
  }
  return pages;
}

/**
 * Generates and downloads a formal Comprehensive Entity Report PDF covering:
 * - Entity Identity & Total Sites / Floors Breakdown
 * - Cabling Breakdown by Media Type & Extension Method + Cross-Building Uplinks
 * - Consolidated BOM Schedule & Optional Floor Blueprints
 */
export async function exportComprehensiveReportPdf(payload: {
  entityId?: string | null;
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
  activeSiteId: string;
  layers?: Partial<LayerVisibility>;
  includeBlueprints?: boolean;
  blueprintSortMode?: BlueprintSortMode;
  orderedSiteIds?: string[];
  systemEntities?: SavedEntityReportRow[];
  reportOverride?: ComprehensiveEntityReport;
}): Promise<string> {
  const report =
    payload.reportOverride ??
    buildComprehensiveEntityReport({
      entityId: payload.entityId,
      facility: payload.facility,
      subFacilities: payload.subFacilities,
      sites: payload.sites,
    });

  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير التقرير الشامل.');
  }

  const tableX = 40;
  const tableW = PDF_PAGE_W - 80;
  const maxTableY = PDF_PAGE_H - 68;

  const tableSections: Parameters<typeof paginateRtlTableSections>[1] = [
    {
      sectionTitle: `1. تفصيل المواقع والمباني التابعة للكيان (${report.sitesCount} مواقع / ${report.floorsCount} أدوار)`,
      columns: [
        { label: 'الموقع / المبنى', w: 280, bold: true },
        { label: 'الكود', w: 90, align: 'center', bold: true },
        { label: 'الأدوار', w: 90, align: 'center' },
        { label: 'الغرف', w: 90, align: 'center' },
        { label: 'سويتشات / كبائن', w: 140, align: 'center' },
        { label: 'نقاط الشبكة / Wi-Fi', w: 150, align: 'center' },
        { label: 'مسارات التمديد', w: 120, align: 'center', bold: true },
        { label: 'نحاسي (م)', w: 130, align: 'center' },
        { label: 'ألياف (م)', w: 130, align: 'center' },
        { label: 'الإجمالي (+15%)', w: 160, align: 'center', bold: true, color: '#0369a1' },
        { label: 'لفات 305م', w: 110, align: 'center' },
        { label: 'الحالة', w: 120, align: 'center', bold: true },
      ],
      rows: report.siteBreakdowns.map((s) => {
        const alerts = s.overLimitCablesCount + s.overPoeSwitchesCount;
        return {
          highlightColor: alerts > 0 ? '#fff1f2' : undefined,
          cells: [
            s.siteName,
            s.siteCode,
            `${s.floorsCount}`,
            `${s.roomsCount}`,
            `${s.switchesCount} سويتش / ${s.racksCount} كابينة`,
            `${s.wallJacksCount} نقطة / ${s.wifiApsCount} Wi-Fi`,
            `${s.cablesCount}${s.crossBuildingCablesCount > 0 ? ` (${s.crossBuildingCablesCount} مباني)` : ''}`,
            `${formatDecimal(s.copperMeters, 1)} م`,
            `${formatDecimal(s.fiberMeters, 1)} م`,
            `${formatDecimal(s.totalCableMeters, 1)} م`,
            `${s.cableRolls305m}`,
            alerts > 0 ? `تنبيه (${alerts})` : 'مطابق',
          ],
        };
      }),
    },
    {
      sectionTitle: `2. إجمالي التمديدات حسب نوع الكيبل والألياف البصرية`,
      columns: [
        { label: 'نوع الكيبل / الألياف', w: 420, bold: true },
        { label: 'التصنيف', w: 170, align: 'center' },
        { label: 'عدد المسارات', w: 140, align: 'center', bold: true },
        { label: 'أفقي (م)', w: 180, align: 'center' },
        { label: 'صاعد رأسي (م)', w: 180, align: 'center' },
        { label: 'خارجي بين المباني', w: 200, align: 'center' },
        { label: 'الإجمالي (+15%)', w: 210, align: 'center', bold: true, color: '#0369a1' },
        { label: 'التجاوزات', w: 110, align: 'center' },
      ],
      rows: report.cablingByType.map((t) => ({
        highlightColor: t.overLimitCount > 0 ? '#fff1f2' : undefined,
        cells: [
          t.labelAr,
          t.isFiber ? 'ألياف بصرية' : 'كيبل نحاسي',
          `${t.count}`,
          `${formatDecimal(t.horizontalMeters, 1)} م`,
          `${formatDecimal(t.verticalMeters, 1)} م`,
          `${formatDecimal(t.interBuildingMeters, 1)} م`,
          `${formatDecimal(t.totalMeters, 1)} م`,
          t.overLimitCount > 0 ? `${t.overLimitCount} مسار` : 'مطابق',
        ],
      })),
    },
    {
      sectionTitle: `3. إجمالي التمديدات حسب طريقة التمديد الهندسي`,
      columns: [
        { label: 'طريقة التمديد الهندسي', w: 720, bold: true },
        { label: 'عدد المسارات', w: 220, align: 'center', bold: true },
        { label: 'المسار الخارجي بين المباني (م)', w: 320, align: 'center' },
        { label: 'إجمالي الأطوال الفعلي (+15%)', w: 350, align: 'center', bold: true, color: '#0369a1' },
      ],
      rows: report.cablingByExtension.map((ex) => ({
        cells: [
          ex.labelAr,
          `${ex.count}`,
          `${formatDecimal(ex.interBuildingMeters, 1)} م`,
          `${formatDecimal(ex.totalMeters, 1)} م`,
        ],
      })),
    },
    {
      sectionTitle: `4. روابط التوصيل بين المواقع والمباني (${report.crossBuildingLinks.length} مسار)`,
      columns: [
        { label: 'المصدر', w: 240, bold: true },
        { label: 'الموقع المصدر', w: 240 },
        { label: 'الهدف', w: 240, bold: true },
        { label: 'الموقع الهدف', w: 240 },
        { label: 'نوع التوصيل', w: 260 },
        { label: 'طريقة التمديد', w: 260 },
        { label: 'الطول (+15%)', w: 160, align: 'center', bold: true, color: '#0f766e' },
      ],
      rows: report.crossBuildingLinks.map((lnk) => ({
        highlightColor: lnk.exceedsLimit ? '#fff1f2' : undefined,
        cells: [
          lnk.sourceName,
          lnk.sourceSiteName,
          lnk.targetName,
          lnk.targetSiteName,
          lnk.cableTypeLabel,
          lnk.extensionMethodLabel,
          `${formatDecimal(lnk.totalMeters, 1)} م`,
        ],
      })),
    },
    ...(report.fiberDestinations.length > 0
      ? [
          {
            sectionTitle: `5. الجهات والمباني التي تم توصيل الألياف البصرية إليها (${report.fiberDestinations.length} جهة/مبنى)`,
            columns: [
              { label: 'الجهة / المبنى الموصل إليه', w: 290, bold: true },
              { label: 'الكود', w: 95, align: 'center' as const, bold: true },
              { label: 'المصادر المرتبطة', w: 260 },
              { label: 'الغرف الموصل إليها', w: 250 },
              { label: 'مسارات الألياف', w: 120, align: 'center' as const, bold: true },
              { label: 'أنواع الألياف', w: 220, align: 'center' as const },
              { label: 'خارجي (م)', w: 170, align: 'center' as const },
              { label: 'إجمالي الألياف (+15%)', w: 205, align: 'center' as const, bold: true, color: '#b45309' },
            ],
            rows: report.fiberDestinations.map((fd) => ({
              cells: [
                `${fd.destinationEntityName} (${fd.organizationName})`,
                fd.destinationSiteCode,
                fd.connectedFromSites.join(' / '),
                fd.destinationRooms.join(' / ') || '—',
                `${fd.fiberLinksCount}`,
                fd.cableTypesUsed.join(' • '),
                `${formatDecimal(fd.interBuildingFiberMeters, 1)} م`,
                `${formatDecimal(fd.totalFiberMeters, 1)} م`,
              ],
            })),
          },
        ]
      : []),
    ...(report.fiberExtensions.length > 0
      ? [
          {
            sectionTitle: `6. تفاصيل تمديدات الألياف البصرية (${report.fiberExtensions.length} مسار)`,
            columns: [
              { label: 'المصدر (المبنى / الجهاز)', w: 280, bold: true },
              { label: 'الجهة / المبنى الموصل إليه', w: 260, bold: true },
              { label: 'الدور / الغرفة / النقطة', w: 280 },
              { label: 'نطاق الربط', w: 160, align: 'center' as const },
              { label: 'نوع الألياف', w: 230 },
              { label: 'طريقة التمديد', w: 230 },
              { label: 'الطول (+15%)', w: 170, align: 'center' as const, bold: true, color: '#b45309' },
            ],
            rows: report.fiberExtensions.map((fe) => ({
              highlightColor: fe.exceedsLimit ? '#fff1f2' : undefined,
              cells: [
                `${fe.sourceSiteName} — ${fe.sourceElementName}`,
                `${fe.destinationEntityName} (${fe.destinationSiteCode})`,
                `${fe.destinationFloorName} / ${fe.destinationRoomName} — ${fe.destinationElementName}`,
                fe.connectionScopeLabelAr,
                fe.cableTypeLabel,
                fe.extensionMethodLabel,
                `${formatDecimal(fe.totalMeters, 1)} م`,
              ],
            })),
          },
        ]
      : []),
    ...(report.switchToSwitchLinks.length > 0
      ? [
          {
            sectionTitle: `7. تقرير اتصال سويتش بسويتش آخر (${report.switchToSwitchLinks.length} اتصال)`,
            columns: [
              { label: 'السويتش المصدر والموقع', w: 320, bold: true },
              { label: 'السويتش الهدف والموقع', w: 320, bold: true },
              { label: 'نطاق الاتصال', w: 170, align: 'center' as const },
              { label: 'نوع الكيبل', w: 250 },
              { label: 'طريقة التمديد', w: 240 },
              { label: 'الطول (+15%)', w: 170, align: 'center' as const, bold: true, color: '#4338ca' },
              { label: 'الحالة', w: 140, align: 'center' as const, bold: true },
            ],
            rows: report.switchToSwitchLinks.map((sw) => ({
              highlightColor: sw.exceedsLimit ? '#fff1f2' : undefined,
              cells: [
                `${sw.sourceSwitchName} (${sw.sourceSwitchPorts}P) — ${sw.sourceSiteName} / ${sw.sourceFloorName}`,
                `${sw.targetSwitchName} (${sw.targetSwitchPorts}P) — ${sw.targetSiteName} / ${sw.targetFloorName}`,
                sw.connectionScopeLabelAr,
                sw.cableTypeLabel,
                sw.extensionMethodLabel,
                `${formatDecimal(sw.totalMeters, 1)} م`,
                sw.exceedsLimit ? 'تجاوز الحد' : 'مطابق',
              ],
            })),
          },
        ]
      : []),
    ...(report.roomNetworkBreakdowns.length > 0
      ? [
          {
            sectionTitle: `8. جدول بيانات الجهات والغرف وعدد كل نقطة شبكية والأمتار الممددة (${report.roomNetworkBreakdowns.length} غرفة/نطاق)`,
            columns: [
              { label: 'الجهة / المبنى', w: 230, bold: true },
              { label: 'الدور', w: 140 },
              { label: 'الغرفة / المساحة', w: 200, bold: true },
              { label: 'إجمالي النقاط', w: 115, align: 'center' as const, bold: true, color: '#0369a1' },
              { label: 'جداري / RJ45', w: 135, align: 'center' as const },
              { label: 'Wi-Fi / ألياف', w: 130, align: 'center' as const },
              { label: 'أجهزة / سويتشات', w: 150, align: 'center' as const },
              { label: 'المسارات', w: 95, align: 'center' as const },
              { label: 'الأمتار الممددة (+15%)', w: 165, align: 'center' as const, bold: true, color: '#047857' },
              { label: 'تفصيل النقاط في الغرفة', w: 250 },
            ],
            rows: report.roomNetworkBreakdowns.map((rm) => ({
              cells: [
                `${rm.siteName} (${rm.siteCode})`,
                rm.floorName,
                `${rm.roomName}${rm.roomAreaSqM > 0 ? ` (${formatDecimal(rm.roomAreaSqM, 1)}م²)` : ''}`,
                `${rm.totalNetworkPoints}`,
                `${rm.wallJacksCount} / ${rm.keystonePortsCount}`,
                `${rm.wifiApsCount} / ${rm.fiberNodesCount}`,
                `${rm.computersCount + rm.printersCount + rm.serversCount} جهاز • ${rm.switchesCount} سويتش`,
                `${rm.cablesCount}`,
                `${formatDecimal(rm.totalCableMeters, 1)} م`,
                rm.pointsSummaryAr,
              ],
            })),
          },
        ]
      : []),
    ...(payload.systemEntities && payload.systemEntities.length > 0
      ? [
          {
            sectionTitle: `9. ملخص كافة الكيانات المسجلة في النظام (${payload.systemEntities.length} كيانات)`,
            columns: [
              { label: 'الجهة', w: 320, bold: true },
              { label: 'الكيان / المنشأة', w: 340, bold: true },
              { label: 'الكود', w: 120, align: 'center' as const },
              { label: 'النوع', w: 170, align: 'center' as const },
              { label: 'المواقع', w: 110, align: 'center' as const },
              { label: 'الأدوار', w: 110, align: 'center' as const },
              { label: 'المكونات', w: 120, align: 'center' as const },
              { label: 'المسارات', w: 120, align: 'center' as const },
              { label: 'إجمالي التمديدات', w: 200, align: 'center' as const, bold: true, color: '#0369a1' },
            ],
            rows: payload.systemEntities.map((ent) => ({
              highlightColor: ent.isActiveWorkspace ? '#f0f9ff' : undefined,
              cells: [
                ent.organizationName,
                `${ent.facilityName}${ent.isActiveWorkspace ? ' (النشط)' : ''}`,
                ent.siteCode,
                ent.facilityType,
                `${ent.sitesCount}`,
                `${ent.floorsCount}`,
                `${ent.elementsCount}`,
                `${ent.cablesCount}`,
                `${formatDecimal(ent.totalCableMeters, 1)} م`,
              ],
            })),
          },
        ]
      : []),
    {
      sectionTitle: `بنود جدول الكميات والمواصفات الموحد (Auto-BOM)`,
      columns: [
        { label: 'التصنيف', w: 220, bold: true },
        { label: 'البند الهندسي', w: 340, bold: true },
        { label: 'المواصفات الفنية', w: 480 },
        { label: 'الكمية', w: 120, align: 'center', bold: true, color: '#0369a1' },
        { label: 'الوحدة', w: 110, align: 'center' },
        { label: 'ملاحظات', w: 340 },
      ],
      rows: report.bomReport.lineItems.map((item) => ({
        cells: [
          item.category,
          item.itemName,
          item.spec,
          item.unit === 'متر' ? formatDecimal(item.quantity, 1) : formatDecimal(item.quantity, 0),
          item.unit,
          item.notes || '—',
        ],
      })),
    },
  ];

  const paginatedTables = paginateRtlTableSections(ctx, tableSections, tableW, 122, maxTableY);
  const includeCampusPage =
    payload.includeBlueprints !== false && payload.subFacilities.length >= 2;
  const blueprintFloors =
    payload.includeBlueprints !== false
      ? payload.orderedSiteIds && payload.orderedSiteIds.length > 0
        ? payload.orderedSiteIds
            .map((id) => payload.sites.find((s) => s.id === id))
            .filter((s): s is SiteFloorPlan => Boolean(s) && hasFloorContent(s!))
        : payload.blueprintSortMode
        ? sortAndFilterBlueprints({
            sites: payload.sites,
            subFacilities: payload.subFacilities,
            activeSiteId: payload.activeSiteId,
            scope: 'entity',
            sortMode: payload.blueprintSortMode,
            skipEmptyFloors: true,
          })
        : filterExportableFloors(payload.sites, payload.activeSiteId)
      : [];

  const totalPages =
    1 + paginatedTables.length + (includeCampusPage ? 1 : 0) + blueprintFloors.length;
  const pages: PdfRasterPage[] = [];

  // Page 1: Executive Entity & Cabling Overview
  drawPdfHeaderAndFooter(
    ctx,
    payload.facility,
    `التقرير الشامل للكيان والمواقع وإجمالي التمديدات`,
    1,
    totalPages
  );

  drawRoundedRectPath(ctx, tableX, 118, tableW, 134, 12);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 18px Arial, Tahoma, sans-serif';
  ctx.fillText('بطاقة تعريف الكيان ونطاق التقرير الشامل', tableX + tableW - 22, 148);

  const metaItems = [
    `الجهة: ${payload.facility.organizationName}`,
    `اسم الكيان / المنشأة: ${payload.facility.facilityName} (${payload.facility.facilityType})`,
    `كود الكيان: ${payload.facility.siteCode} • المدينة: ${payload.facility.city || '—'}`,
    `المهندس المسؤول: ${payload.facility.contactEngineer || '—'} • المرجع: ${payload.facility.referenceNumber || '—'}`,
    `العنوان: ${payload.facility.address || '—'}`,
    `ملخص التمديدات: ${report.sameFloorCablesCount} بنفس الدور • ${report.crossFloorCablesCount} صاعد رأسي • ${report.crossBuildingCablesCount} ربط بين المباني`,
  ];
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 15px Arial, Tahoma, sans-serif';
  metaItems.forEach((txt, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = col === 0 ? tableX + tableW - 22 : tableX + tableW / 2 - 16;
    const ty = 180 + row * 28;
    ctx.fillText(txt, tx, ty, tableW / 2 - 42);
  });

  // 6 Large Executive KPI Cards
  const kpiCards = [
    {
      label: 'إجمالي المواقع والأدوار',
      val: `${report.sitesCount} مواقع / ${report.floorsCount} أدوار`,
      sub: `${report.roomsCount} غرفة و مساحة • ${report.desksCount} مكتب`,
      bg: '#f0f9ff',
      border: '#38bdf8',
      color: '#0369a1',
    },
    {
      label: 'إجمالي أطوال التمديدات (+15%)',
      val: `${formatDecimal(report.totalCableMeters, 1)} م`,
      sub: `من خلال ${report.totalCablesCount} مسار ربط هندسي`,
      bg: '#ecfdf5',
      border: '#34d399',
      color: '#047857',
    },
    {
      label: 'التمديدات النحاسية (Copper)',
      val: `${formatDecimal(report.totalCopperMeters, 1)} م`,
      sub: `${report.cableRolls305m} لفة قياسية (305م)`,
      bg: '#f8fafc',
      border: '#94a3b8',
      color: '#0f172a',
    },
    {
      label: 'تمديدات الألياف البصرية (Fiber)',
      val: `${formatDecimal(report.totalFiberMeters, 1)} م`,
      sub: `${report.fiberNodesCount} نقطة/موزع ضوئي • ${report.crossBuildingCablesCount} بين المباني`,
      bg: '#fffbeb',
      border: '#fbbf24',
      color: '#b45309',
    },
    {
      label: 'الأجهزة النشطة ونقاط الشبكة',
      val: `${report.totalElementsCount} مكون`,
      sub: `${report.switchesCount} سويتش • ${report.racksCount} كابينة • ${report.keystoneJacksCount} RJ45 • ${report.wifiApsCount} Wi-Fi`,
      bg: '#f5f3ff',
      border: '#a78bfa',
      color: '#5b21b6',
    },
    {
      label: 'التمديد الأفقي / الرأسي / الخارجي',
      val: `${formatDecimal(report.totalHorizontalMeters, 1)} م أفقي`,
      sub: `+${formatDecimal(report.totalVerticalMeters, 1)}م رأسي • +${formatDecimal(report.totalInterBuildingMeters, 1)}م بين المباني`,
      bg: report.overLimitCablesCount + report.overPoeSwitchesCount > 0 ? '#fff1f2' : '#f8fafc',
      border: report.overLimitCablesCount + report.overPoeSwitchesCount > 0 ? '#fb7185' : '#cbd5e1',
      color: report.overLimitCablesCount + report.overPoeSwitchesCount > 0 ? '#be123c' : '#0f172a',
    },
  ];

  const gap = 16;
  const kCardW = (tableW - gap * 2) / 3;
  const kCardH = 128;
  kpiCards.forEach((k, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const kx = tableX + tableW - kCardW - col * (kCardW + gap);
    const ky = 276 + row * (kCardH + 16);
    drawRoundedRectPath(ctx, kx, ky, kCardW, kCardH, 12);
    ctx.fillStyle = k.bg;
    ctx.fill();
    ctx.strokeStyle = k.border;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 15px Arial, Tahoma, sans-serif';
    ctx.fillText(k.label, kx + kCardW - 20, ky + 32, kCardW - 40);

    ctx.fillStyle = k.color;
    ctx.font = 'bold 26px Arial, Tahoma, sans-serif';
    ctx.fillText(k.val, kx + kCardW - 20, ky + 76, kCardW - 40);

    ctx.fillStyle = '#475569';
    ctx.font = '13.5px Arial, Tahoma, sans-serif';
    ctx.fillText(k.sub, kx + kCardW - 20, ky + 108, kCardW - 40);
  });

  // Compact Quick Site & Method Glance Box at bottom of Page 1
  drawRoundedRectPath(ctx, tableX, 562, tableW, 540, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px Arial, Tahoma, sans-serif';
  ctx.fillText(
    'ملخص المواقع التابعة وإجمالي التمديدات السريع (التفاصيل الكاملة في الصفحات التالية)',
    tableX + tableW - 22,
    598
  );

  const previewSites = report.siteBreakdowns.slice(0, 10);
  previewSites.forEach((st, idx) => {
    const sy = 620 + idx * 46;
    drawRoundedRectPath(ctx, tableX + 20, sy, tableW - 40, 38, 8);
    ctx.fillStyle = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
    ctx.fillText(
      `${idx + 1}. ${st.siteName} (${st.siteCode}) — ${st.floorsCount} أدوار • ${st.roomsCount} غرف • ${st.totalElementsCount} مكون`,
      tableX + tableW - 36,
      sy + 24,
      tableW * 0.56
    );
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0369a1';
    ctx.fillText(
      `${st.cablesCount} مسار | إجمالي التمديدات: ${formatDecimal(st.totalCableMeters, 1)} م (نحاسي: ${formatDecimal(st.copperMeters, 1)}م • ألياف: ${formatDecimal(st.fiberMeters, 1)}م)`,
      tableX + 36,
      sy + 24,
      tableW * 0.42
    );
    ctx.textAlign = 'right';
  });

  pages.push({
    width: PDF_PAGE_W,
    height: PDF_PAGE_H,
    jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
  });

  // Paginated Tables Pages
  paginatedTables.forEach((blocks, pageOffset) => {
    const pageNo = 2 + pageOffset;
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `التقرير الشامل — الجداول التفصيلية للمواقع والتمديدات والكميات`,
      pageNo,
      totalPages
    );

    let cursorY = 122;
    blocks.forEach((block) => {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 17px Arial, Tahoma, sans-serif';
      ctx.fillText(block.sectionTitle, tableX + tableW - 6, cursorY + 24, tableW);
      cursorY += 38;

      drawRoundedRectPath(ctx, tableX, cursorY, tableW, 44, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
      block.columns.forEach((col) => {
        ctx.textAlign = col.align === 'center' ? 'center' : 'right';
        const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
        ctx.fillText(col.label, tx, cursorY + 27, col.w - 16);
      });
      cursorY += 50;

      block.rows.forEach((r, rIdx) => {
        ctx.fillStyle = r.highlightColor ?? (rIdx % 2 === 0 ? '#f8fafc' : '#ffffff');
        ctx.fillRect(tableX, cursorY, tableW, r.rowH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(tableX, cursorY, tableW, r.rowH);

        r.cellLines.forEach((lines, cIdx) => {
          const col = block.columns[cIdx];
          ctx.save();
          ctx.beginPath();
          ctx.rect(col.leftEdge + 2, cursorY + 2, col.w - 4, r.rowH - 4);
          ctx.clip();
          ctx.fillStyle = col.color ?? '#0f172a';
          ctx.font = col.bold
            ? 'bold 13.5px Arial, Tahoma, sans-serif'
            : '13px Arial, Tahoma, sans-serif';
          ctx.direction = 'rtl';
          ctx.textAlign = col.align === 'center' ? 'center' : 'right';
          const blockH = lines.length * 24;
          const baseY = cursorY + (r.rowH - blockH) / 2 + 16;
          lines.forEach((ln, lIdx) => {
            const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
            ctx.fillText(ln, tx, baseY + lIdx * 24);
          });
          ctx.restore();
        });
        cursorY += r.rowH;
      });

      cursorY += 20;
    });

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  });

  // Optional Inter-Building Campus Schematic
  if (includeCampusPage) {
    const campusPageNo = 2 + paginatedTables.length;
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `مخطط الربط الهندسي بين المباني والمواقع (${payload.subFacilities.length} مواقع)`,
      campusPageNo,
      totalPages
    );
    const box = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 990 };
    drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawCampusDiagramIntoBox(
      ctx,
      { subFacilities: payload.subFacilities, sites: payload.sites },
      { x: box.x + 4, y: box.y + 4, w: box.w - 8, h: box.h - 8 }
    );

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  }

  // Optional Floor Blueprints
  for (let i = 0; i < blueprintFloors.length; i += 1) {
    const floor = blueprintFloors[i];
    const sub = payload.subFacilities.find((sf) => sf.id === floor.subFacilityId);
    const pageNo = 2 + paginatedTables.length + (includeCampusPage ? 1 : 0) + i;

    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `مخطط مرفق بالتقرير: ${sub ? `${sub.name} / ` : ''}${floor.name} (${floor.siteCode})`,
      pageNo,
      totalPages
    );

    const box = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 990 };
    drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    const floorplanImg =
      floor.floorplanUrl && (payload.layers?.showFloorplan ?? true)
        ? await loadImageFromDataUrl(floor.floorplanUrl)
        : null;

    drawVectorBlueprintIntoBox(
      ctx,
      floor,
      { x: box.x + 4, y: box.y + 4, w: box.w - 8, h: box.h - 8 },
      {
        allSites: payload.sites,
        subFacilities: payload.subFacilities,
        layers: payload.layers,
        floorplanImg,
        showAllLabels: true,
      }
    );

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  }

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(`Report-${payload.facility.siteCode || 'NP'}-${payload.facility.facilityName}`);
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}


/**
 * Renders the Campus Inter-Building Connection Schematic directly onto any 2D Canvas box
 * (used for PDF export and A4 native print).
 */
export function drawCampusDiagramIntoBox(
  ctx: CanvasRenderingContext2D,
  payload: {
    subFacilities: readonly SubFacility[];
    sites: readonly SiteFloorPlan[];
    showCableLengths?: boolean;
    viewMode?: CampusViewMode;
    expandAllCutaway?: boolean;
  },
  box: { x: number; y: number; w: number; h: number }
): void {
  const showCableLengths = payload.showCableLengths ?? true;
  const viewMode: CampusViewMode = payload.viewMode ?? 'graphic25d';
  const layout = buildCampusTopologyLayout({
    subFacilities: payload.subFacilities,
    sites: payload.sites,
    viewMode,
    expandAllCutaway: payload.expandAllCutaway,
  });
  const bounds = getCampusDiagramBounds(layout);

  const scale = Math.min(box.w / bounds.width, box.h / bounds.height);
  const drawW = bounds.width * scale;
  const drawH = bounds.height * scale;
  const offX = box.x + (box.w - drawW) / 2 - bounds.x * scale;
  const offY = box.y + (box.h - drawH) / 2 - bounds.y * scale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.fillStyle = viewMode === 'graphic25d' ? '#f8fafc' : '#ffffff';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  // Engineering site grid
  const step = 40;
  const gx0 = Math.floor(bounds.x / step) * step;
  const gx1 = Math.ceil((bounds.x + bounds.width) / step) * step;
  const gy0 = Math.floor(bounds.y / step) * step;
  const gy1 = Math.ceil((bounds.y + bounds.height) / step) * step;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = Math.max(0.7, 1 / scale);
  for (let gx = gx0; gx <= gx1; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, gy0);
    ctx.lineTo(gx, gy1);
    ctx.stroke();
  }
  for (let gy = gy0; gy <= gy1; gy += step) {
    ctx.beginPath();
    ctx.moveTo(gx0, gy);
    ctx.lineTo(gx1, gy);
    ctx.stroke();
  }

  // Buildings
  layout.blocks.forEach((b) => {
    const is25d = viewMode === 'graphic25d';
    const dx = is25d ? b.isoDepthX : 0;
    const dy = is25d ? b.isoDepthY : 0;
    const preset = b.preset;

    if (is25d) {
      // Soft ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.beginPath();
      ctx.moveTo(b.x - 6, b.y + b.height + 7);
      ctx.lineTo(b.x + b.width + 6, b.y + b.height + 7);
      ctx.lineTo(b.x + b.width + dx + 12, b.y + b.height - dy + 7);
      ctx.lineTo(b.x + dx + 6, b.y + b.height - dy + 7);
      ctx.closePath();
      ctx.fill();

      // 3D Roof Parallelogram
      ctx.fillStyle = preset.roofFill;
      ctx.strokeStyle = preset.borderStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + dx, b.y - dy);
      ctx.lineTo(b.x + b.width + dx, b.y - dy);
      ctx.lineTo(b.x + b.width, b.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 3D Right Side Wall
      ctx.fillStyle = preset.sideWallFill;
      ctx.beginPath();
      ctx.moveTo(b.x + b.width, b.y);
      ctx.lineTo(b.x + b.width + dx, b.y - dy);
      ctx.lineTo(b.x + b.width + dx, b.y + b.height - dy);
      ctx.lineTo(b.x + b.width, b.y + b.height);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    drawRoundedRectPath(ctx, b.x, b.y, b.width, b.height, is25d ? 5 : 10);
    ctx.fillStyle = is25d ? '#ffffff' : '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = is25d ? preset.borderStroke : '#0369a1';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Header strip
    ctx.fillStyle = is25d ? preset.headerFill : '#0369a1';
    drawRoundedRectPath(ctx, b.x, b.y, b.width, 40, is25d ? 5 : 10);
    ctx.fill();
    ctx.fillRect(b.x, b.y + 24, b.width, 16);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12.5px Arial, Tahoma, sans-serif';
    ctx.fillText(
      `${b.subFacility.name} [${b.subFacility.code}]`,
      b.x + b.width - 12,
      b.y + 22,
      b.width - 102
    );

    ctx.textAlign = 'left';
    ctx.font = 'bold 10.5px Arial, Tahoma, sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(
      is25d ? `${preset.shortLabelAr} • ${b.floors.length}د` : `${b.floors.length} أدوار`,
      b.x + 10,
      b.y + 22,
      90
    );

    // 2.5D Facade Architectural Story Windows (when not cutaway)
    if (is25d && !b.isCutaway) {
      const storyUnitH =
        b.resolvedStyle === 'high_rise' ? 28 : b.resolvedStyle === 'annex_hall' ? 40 : 32;
      const facadeBodyH = Math.max(58, Math.min(200, b.visualFloorsCount * storyUnitH));
      const stories = Math.max(1, b.visualFloorsCount);
      const storyH = facadeBodyH / stories;
      const cols = b.resolvedStyle === 'high_rise' ? 6 : b.resolvedStyle === 'annex_hall' ? 4 : 5;
      const padX = 14;
      const gapX = 6;
      const winW = (b.width - padX * 2 - gapX * (cols - 1)) / cols;
      const winH = Math.max(9, Math.min(16, storyH - 10));

      ctx.fillStyle = preset.facadeFill;
      ctx.fillRect(b.x + 1, b.y + 40, b.width - 2, facadeBodyH);

      for (let sIdx = 0; sIdx < stories; sIdx += 1) {
        const sy = b.y + 40 + sIdx * storyH;
        const winY = sy + Math.max(4, (storyH - winH) / 2);
        if (sIdx > 0) {
          ctx.strokeStyle = preset.borderStroke;
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(b.x + 2, sy);
          ctx.lineTo(b.x + b.width - 2, sy);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        for (let cIdx = 0; cIdx < cols; cIdx += 1) {
          const wx = b.x + padX + cIdx * (winW + gapX);
          ctx.fillStyle = preset.windowFill;
          ctx.globalAlpha = 0.35;
          ctx.fillRect(wx, winY, winW, winH);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = preset.windowStroke;
          ctx.lineWidth = 0.8;
          ctx.strokeRect(wx, winY, winW, winH);
        }
      }

      // Ground plinth separator
      ctx.fillStyle = preset.plinthFill;
      ctx.fillRect(b.x + 1, b.y + 40 + facadeBodyH, b.width - 2, 8);
    }

    // Internal switches/racks/fiber nodes
    if (b.nodes.length === 0) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.font = '10.5px Arial, Tahoma, sans-serif';
      ctx.fillText('لا توجد سويتشات / نقاط ألياف مضافة', b.x + b.width / 2, b.y + b.height - 16);
    } else {
      b.nodes.forEach((node) => {
        const chipW = b.width - 24;
        const chipH = is25d ? 24 : 28;
        const cx = b.x + 12;
        const cy = node.slotY - chipH / 2;
        drawRoundedRectPath(ctx, cx, cy, chipW, chipH, 6);
        ctx.fillStyle =
          node.element.type === 'rack'
            ? '#f1f5f9'
            : node.element.type === 'fiber'
            ? '#fffbeb'
            : '#e0f2fe';
        ctx.fill();
        ctx.strokeStyle =
          node.element.type === 'rack'
            ? '#475569'
            : node.element.type === 'fiber'
            ? '#d97706'
            : '#0284c7';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 10.5px Arial, Tahoma, sans-serif';
        ctx.fillText(node.element.name, cx + chipW - 10, node.slotY + 3.5, chipW - 84);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 9.5px Arial, Tahoma, sans-serif';
        ctx.fillText(node.floor.name, cx + 10, node.slotY + 3.5, 68);
      });
    }
  });

  // Inter-Building Links (Coded by Extension Method & Media Type)
  layout.links.forEach((lnk) => {
    const { points, routeColor, extensionSpec, cableSpec, totalMeters, exceedsLimit } = lnk;
    if (points.length < 2) return;

    // Outer conduit sheath for underground HDPE duct or conduit
    if (extensionSpec.method === 'underground_duct' || extensionSpec.method === 'conduit_wall') {
      ctx.save();
      ctx.strokeStyle = extensionSpec.method === 'underground_duct' ? '#f59e0b' : '#94a3b8';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = exceedsLimit ? '#dc2626' : routeColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (extensionSpec.method === 'aerial_messenger') {
      ctx.setLineDash([12, 6]);
    } else if (cableSpec.isFiber) {
      ctx.setLineDash([14, 4, 3, 4]);
    } else {
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Terminal dots & Manholes along waypoints
    points.forEach((pt, idx) => {
      if (idx === 0 || idx === points.length - 1) {
        ctx.fillStyle = routeColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        // Intermediate manhole / pole marker diamond
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.fillStyle = extensionSpec.method === 'aerial_messenger' ? '#ecfeff' : '#fef3c7';
        ctx.strokeStyle = extensionSpec.method === 'aerial_messenger' ? '#0891b2' : '#d97706';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 7);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    });

    if (showCableLengths) {
      const mid = midpointOfPolyline(points);
      const pillLabel = `${cableSpec.shortCode} • ${extensionSpec.shortLabelAr} • ${formatDecimal(totalMeters, 1)}م`;
      drawTextPillBadge(ctx, {
        text: pillLabel,
        x: mid.x,
        y: mid.y,
        fontSize: 10.5,
        fill: '#ffffff',
        border: exceedsLimit ? '#dc2626' : routeColor,
        textColor: exceedsLimit ? '#b91c1c' : '#0f172a',
        padX: 16,
      });
    }
  });

  ctx.restore();
}

/**
 * Generates and downloads a formal PDF containing the Inter-Building Campus Connection Diagram
 * plus a detailed table of every building-to-building link.
 */
export async function exportCampusDiagramPdf(payload: {
  facility: FacilityProfile;
  subFacilities: readonly SubFacility[];
  sites: readonly SiteFloorPlan[];
  showCableLengths?: boolean;
  viewMode?: CampusViewMode;
  expandAllCutaway?: boolean;
}): Promise<string> {
  const layout = buildCampusTopologyLayout({
    subFacilities: payload.subFacilities,
    sites: payload.sites,
    viewMode: payload.viewMode ?? 'graphic25d',
    expandAllCutaway: payload.expandAllCutaway,
  });
  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير مخطط الربط بين المباني.');
  }

  const tablePages =
    layout.links.length > 0
      ? paginateRtlTableSections(
          ctx,
          [
            {
              sectionTitle: `جدول مسارات التوصيل الهندسي بين المباني (${layout.links.length} مسار)`,
              columns: [
                { label: 'المبنى المصدر', w: 230, bold: true },
                { label: 'السويتش / ODF المصدر', w: 220, bold: true },
                { label: 'المبنى الهدف', w: 230, bold: true },
                { label: 'السويتش / ODF الهدف', w: 220, bold: true },
                { label: 'نوع التوصيل', w: 240 },
                { label: 'طريقة التمديد', w: 250 },
                { label: 'الطول الإجمالي (+15%)', w: 210, align: 'center', bold: true, color: '#0369a1' },
              ],
              rows: layout.links.map((l) => ({
                highlightColor: l.exceedsLimit ? '#fff1f2' : undefined,
                cells: [
                  `${l.sourceBuilding.subFacility.name} (${l.sourceFloor.name})`,
                  l.sourceNode.element.name,
                  `${l.targetBuilding.subFacility.name} (${l.targetFloor.name})`,
                  l.targetNode.element.name,
                  l.cableSpec.labelAr,
                  l.extensionSpec.labelAr,
                  `${formatDecimal(l.totalMeters, 1)} م`,
                ],
              })),
            },
          ],
          PDF_PAGE_W - 80,
          122,
          PDF_PAGE_H - 68
        )
      : [];

  const totalPages = 1 + tablePages.length;
  const pages: PdfRasterPage[] = [];

  // Page 1: Full Vector Campus Schematic
  drawPdfHeaderAndFooter(
    ctx,
    payload.facility,
    `المخطط الهندسي للتوصيل بين المباني (${layout.blocks.length} مبانٍ • ${layout.links.length} مسار ربط)`,
    1,
    totalPages
  );

  const box = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 906 };
  drawRoundedRectPath(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawCampusDiagramIntoBox(ctx, payload, {
    x: box.x + 4,
    y: box.y + 4,
    w: box.w - 8,
    h: box.h - 8,
  });

  // Bottom Legend Bar
  const legY = 1040;
  const legendItems = [
    { label: 'عدد المباني والمواقع', val: `${layout.blocks.length}` },
    { label: 'إجمالي مسارات الربط بين المباني', val: `${layout.links.length}` },
    {
      label: 'ألياف بصرية بين المباني',
      val: `${formatDecimal(
        layout.links.filter((l) => l.cableSpec.isFiber).reduce((s, l) => s + l.totalMeters, 0),
        1
      )} م`,
    },
    {
      label: 'كابلات نحاسية بين المباني',
      val: `${formatDecimal(
        layout.links.filter((l) => !l.cableSpec.isFiber).reduce((s, l) => s + l.totalMeters, 0),
        1
      )} م`,
    },
  ];
  const cardW = (PDF_PAGE_W - 80 - (legendItems.length - 1) * 14) / legendItems.length;
  legendItems.forEach((k, idx) => {
    const kx = PDF_PAGE_W - 40 - cardW - idx * (cardW + 14);
    drawRoundedRectPath(ctx, kx, legY, cardW, 78, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
    ctx.fillText(k.label, kx + cardW / 2, legY + 28);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px Arial, Tahoma, sans-serif';
    ctx.fillText(k.val, kx + cardW / 2, legY + 60);
  });

  pages.push({
    width: PDF_PAGE_W,
    height: PDF_PAGE_H,
    jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
  });

  if (tablePages.length > 0) {
    tablePages.forEach((blocks, pIdx) => {
      drawPdfHeaderAndFooter(
        ctx,
        payload.facility,
        `جدول تفاصيل الربط بين المباني`,
        2 + pIdx,
        totalPages
      );
      let cursorY = 122;
      blocks.forEach((block) => {
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 17px Arial, Tahoma, sans-serif';
        ctx.fillText(block.sectionTitle, PDF_PAGE_W - 46, cursorY + 24, PDF_PAGE_W - 80);
        cursorY += 38;

        drawRoundedRectPath(ctx, 40, cursorY, PDF_PAGE_W - 80, 44, 6);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
        block.columns.forEach((col) => {
          ctx.textAlign = col.align === 'center' ? 'center' : 'right';
          const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
          ctx.fillText(col.label, tx, cursorY + 27, col.w - 16);
        });
        cursorY += 50;

        block.rows.forEach((r, rIdx) => {
          ctx.fillStyle = r.highlightColor ?? (rIdx % 2 === 0 ? '#f8fafc' : '#ffffff');
          ctx.fillRect(40, cursorY, PDF_PAGE_W - 80, r.rowH);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1;
          ctx.strokeRect(40, cursorY, PDF_PAGE_W - 80, r.rowH);
          r.cellLines.forEach((lines, cIdx) => {
            const col = block.columns[cIdx];
            ctx.fillStyle = col.color ?? '#0f172a';
            ctx.font = col.bold
              ? 'bold 13.5px Arial, Tahoma, sans-serif'
              : '13px Arial, Tahoma, sans-serif';
            ctx.direction = 'rtl';
            ctx.textAlign = col.align === 'center' ? 'center' : 'right';
            const blockH = lines.length * 24;
            const baseY = cursorY + (r.rowH - blockH) / 2 + 16;
            lines.forEach((ln, lIdx) => {
              const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
              ctx.fillText(ln, tx, baseY + lIdx * 24);
            });
          });
          cursorY += r.rowH;
        });
      });

      pages.push({
        width: PDF_PAGE_W,
        height: PDF_PAGE_H,
        jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
      });
    });
  }

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(`CampusDiagram-${payload.facility.siteCode || 'NP'}-${payload.facility.facilityName}`);
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}


const EXTERIOR_PRINT_STYLES: Record<
  ExteriorSiteElementKind,
  { fill: string; stroke: string; dash?: number[]; labelColor: string; zOrder: number }
> = {
  perimeter: {
    fill: 'rgba(254, 243, 199, 0.22)',
    stroke: '#92400e',
    dash: [12, 6],
    labelColor: '#78350f',
    zOrder: 0,
  },
  green_zone: {
    fill: '#bbf7d0',
    stroke: '#15803d',
    labelColor: '#14532d',
    zOrder: 1,
  },
  road: {
    fill: '#64748b',
    stroke: '#334155',
    labelColor: '#ffffff',
    zOrder: 2,
  },
  parking: {
    fill: '#e2e8f0',
    stroke: '#475569',
    labelColor: '#1e293b',
    zOrder: 3,
  },
  gate: {
    fill: '#fef3c7',
    stroke: '#b45309',
    labelColor: '#78350f',
    zOrder: 4,
  },
  manhole: {
    fill: '#e0f2fe',
    stroke: '#0369a1',
    labelColor: '#0369a1',
    zOrder: 5,
  },
  pole: {
    fill: '#f1f5f9',
    stroke: '#334155',
    labelColor: '#1e293b',
    zOrder: 5,
  },
};

function drawLocalIsoPolygon(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pts: readonly Point[],
  fill?: string,
  stroke?: string,
  lineWidth = 1.2
): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(ox + pts[0].x, oy + pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(ox + pts[i].x, oy + pts[i].y);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Renders the Interactive Entity Map (site background, exterior master plan props,
 * inter-building curved network/fiber links, and 3D isometric buildings) directly into
 * any 2D Canvas rectangle for native A4 printing and PDF export.
 */
export function drawEntityMapIntoBox(
  ctx: CanvasRenderingContext2D,
  payload: {
    facility: FacilityProfile;
    subFacilities: readonly SubFacility[];
    sites: readonly SiteFloorPlan[];
    showCableLengths?: boolean;
    entityMapImg?: HTMLImageElement | null;
  },
  box: { x: number; y: number; w: number; h: number }
): void {
  const showCableLengths = payload.showCableLengths ?? true;
  const graph = buildEntityMapGraph({
    subFacilities: payload.subFacilities,
    sites: payload.sites,
  });
  const exteriorElements = [...(payload.facility.exteriorSitePlan?.elements ?? [])].sort(
    (a, b) =>
      (EXTERIOR_PRINT_STYLES[a.kind]?.zOrder ?? 2) -
      (EXTERIOR_PRINT_STYLES[b.kind]?.zOrder ?? 2)
  );

  const scale = Math.min(box.w / ENTITY_MAP_W, box.h / ENTITY_MAP_H);
  const drawW = ENTITY_MAP_W * scale;
  const drawH = ENTITY_MAP_H * scale;
  const offX = box.x + (box.w - drawW) / 2;
  const offY = box.y + (box.h - drawH) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();

  // Base canvas backdrop
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(box.x, box.y, box.w, box.h);

  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  // Map board background & crisp border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ENTITY_MAP_W, ENTITY_MAP_H);

  // Architectural site grid
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = Math.max(0.75, 1 / scale);
  for (let gx = 40; gx < ENTITY_MAP_W; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, ENTITY_MAP_H);
    ctx.stroke();
  }
  for (let gy = 40; gy < ENTITY_MAP_H; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(ENTITY_MAP_W, gy);
    ctx.stroke();
  }

  // Optional uploaded site / satellite map background
  if (payload.entityMapImg && payload.entityMapImg.width > 0 && payload.entityMapImg.height > 0) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, Math.min(1, payload.facility.entityMapOpacity ?? 0.9));
    const imgRatio = Math.min(
      ENTITY_MAP_W / payload.entityMapImg.width,
      ENTITY_MAP_H / payload.entityMapImg.height
    );
    const iw = payload.entityMapImg.width * imgRatio;
    const ih = payload.entityMapImg.height * imgRatio;
    ctx.drawImage(
      payload.entityMapImg,
      (ENTITY_MAP_W - iw) / 2,
      (ENTITY_MAP_H - ih) / 2,
      iw,
      ih
    );
    ctx.restore();
  }

  // 1. Exterior Site Plan Elements (perimeter, green zones, roads, parking, gates, manholes)
  for (const el of exteriorElements) {
    const spec = EXTERIOR_PRINT_STYLES[el.kind] ?? EXTERIOR_PRINT_STYLES.road;
    const w = Math.max(12, el.width);
    const h = Math.max(12, el.height);

    ctx.save();
    ctx.translate(el.x, el.y);
    if (el.rotationDeg) {
      ctx.translate(w / 2, h / 2);
      ctx.rotate((el.rotationDeg * Math.PI) / 180);
      ctx.translate(-w / 2, -h / 2);
    }

    if (el.kind === 'manhole' || el.kind === 'pole') {
      const r = Math.max(10, Math.min(w, h) / 2);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      ctx.fillStyle = spec.fill;
      ctx.fill();
      ctx.strokeStyle = spec.stroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w / 2 - r + 3, h / 2);
      ctx.lineTo(w / 2 + r - 3, h / 2);
      if (el.kind === 'pole') {
        ctx.moveTo(w / 2, h / 2 - r + 3);
        ctx.lineTo(w / 2, h / 2 + r - 3);
      }
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (el.name) {
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = spec.labelColor;
        ctx.font = 'bold 10px Arial, Tahoma, sans-serif';
        ctx.fillText(el.name, w / 2, h + 13);
      }
    } else if (el.kind === 'gate') {
      drawRoundedRectPath(ctx, 0, 0, w, h, 4);
      ctx.fillStyle = spec.fill;
      ctx.fill();
      ctx.strokeStyle = spec.stroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2;
      ctx.setLineDash?.([6, 4]);
      ctx.beginPath();
      ctx.moveTo(4, h / 2);
      ctx.lineTo(w - 4, h / 2);
      ctx.stroke();
      ctx.restore();

      if (el.name) {
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = spec.labelColor;
        ctx.font = 'bold 10.5px Arial, Tahoma, sans-serif';
        ctx.fillText(el.name, w / 2, -6);
      }
    } else {
      drawRoundedRectPath(ctx, 0, 0, w, h, el.kind === 'green_zone' ? 10 : 4);
      ctx.fillStyle = spec.fill;
      ctx.fill();
      ctx.save();
      if (spec.dash) ctx.setLineDash?.(spec.dash);
      ctx.strokeStyle = spec.stroke;
      ctx.lineWidth = el.kind === 'perimeter' ? 2.6 : 1.6;
      ctx.stroke();
      ctx.restore();

      if (el.kind === 'road') {
        const isHorizontal = w >= h;
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash?.([10, 8]);
        ctx.beginPath();
        if (isHorizontal) {
          ctx.moveTo(8, h / 2);
          ctx.lineTo(w - 8, h / 2);
        } else {
          ctx.moveTo(w / 2, 8);
          ctx.lineTo(w / 2, h - 8);
        }
        ctx.stroke();
        ctx.restore();
      } else if (el.kind === 'parking') {
        const slots = Math.min(18, Math.max(2, Math.floor(w / 18)));
        const stepX = w / slots;
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        for (let i = 1; i < slots; i += 1) {
          ctx.beginPath();
          ctx.moveTo(i * stepX, 4);
          ctx.lineTo(i * stepX, h - 4);
          ctx.stroke();
        }
      }

      if (el.name) {
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = spec.labelColor;
        ctx.font = 'bold 11px Arial, Tahoma, sans-serif';
        const labelY = el.kind === 'perimeter' ? 16 : h / 2 + 4;
        ctx.fillText(el.name, w / 2, labelY, Math.max(30, w - 12));
      }
    }

    ctx.restore();
  }

  // 2. Inter-Building Curved Network / Fiber Links
  for (const edge of graph.edges) {
    // Crisp white halo underneath cable
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(edge.fromPt.x, edge.fromPt.y);
    ctx.quadraticCurveTo(edge.controlPt.x, edge.controlPt.y, edge.toPt.x, edge.toPt.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Primary cable stroke
    ctx.beginPath();
    ctx.moveTo(edge.fromPt.x, edge.fromPt.y);
    ctx.quadraticCurveTo(edge.controlPt.x, edge.controlPt.y, edge.toPt.x, edge.toPt.y);
    ctx.strokeStyle = edge.exceedsLimit ? '#dc2626' : edge.routeColor;
    ctx.lineWidth = 3.2;
    if (edge.extensionSpec.method === 'aerial_messenger') {
      ctx.setLineDash?.([8, 5]);
    } else if (edge.extensionSpec.method === 'underground_duct') {
      ctx.setLineDash?.([12, 4]);
    }
    ctx.stroke();
    ctx.restore();

    // Cable endpoint nodes
    for (const pt of [edge.fromPt, edge.toPt]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = edge.exceedsLimit ? '#dc2626' : edge.routeColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Midpoint label pill
    if (showCableLengths) {
      const label = `${edge.cableSpec.shortCode} • ${formatDecimal(edge.totalMeters, 1)}م`;
      ctx.save();
      ctx.font = 'bold 10.5px Arial, Tahoma, sans-serif';
      const measuredW = Math.max(66, Math.min(180, ctx.measureText(label).width + 18));
      const pillH = 22;
      const px = edge.midPt.x - measuredW / 2;
      const py = edge.midPt.y - pillH / 2;
      drawRoundedRectPath(ctx, px, py, measuredW, pillH, 11);
      ctx.fillStyle = edge.exceedsLimit ? '#fef2f2' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = edge.exceedsLimit ? '#dc2626' : edge.routeColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = edge.exceedsLimit ? '#991b1b' : '#0f172a';
      ctx.fillText(label, edge.midPt.x, edge.midPt.y + 4, measuredW - 10);
      ctx.restore();
    }
  }

  // 3. 3D Isometric Architectural Buildings (depth-sorted by y)
  const sortedBuildings = [...graph.buildings].sort((a, b) => a.y - b.y);
  for (const b of sortedBuildings) {
    const bFloors = payload.sites.filter((s) => s.subFacilityId === b.subFacility.id);
    const model = buildEntityMap3DBuildingModel({
      subFacility: b.subFacility,
      floors: bFloors,
      resolvedStyle: b.resolvedStyle,
      preset: b.preset,
      isHub: b.isHub,
    });

    // Ground shadow
    drawLocalIsoPolygon(ctx, b.x, b.y, model.shadowPolygon, 'rgba(15, 23, 42, 0.14)');

    // Concrete plinth slab
    drawLocalIsoPolygon(ctx, b.x, b.y, model.plinthLeft, '#cbd5e1', '#64748b', 1);
    drawLocalIsoPolygon(ctx, b.x, b.y, model.plinthRight, '#94a3b8', '#64748b', 1);
    drawLocalIsoPolygon(ctx, b.x, b.y, model.plinthTop, '#e2e8f0', '#64748b', 1);

    // Stacked architectural stories
    for (const story of model.stories) {
      drawLocalIsoPolygon(
        ctx,
        b.x,
        b.y,
        story.leftWall,
        b.preset.facadeFill,
        b.preset.borderStroke,
        1.25
      );
      drawLocalIsoPolygon(
        ctx,
        b.x,
        b.y,
        story.rightWall,
        b.preset.sideWallFill,
        b.preset.borderStroke,
        1.25
      );

      for (const feat of story.features) {
        const featFill =
          feat.kind === 'door' || feat.kind === 'door_double'
            ? '#7c2d12'
            : feat.kind === 'window'
            ? '#bae6fd'
            : 'rgba(148, 163, 184, 0.25)';
        const featStroke =
          feat.kind === 'door' || feat.kind === 'door_double'
            ? '#431407'
            : b.preset.borderStroke;
        drawLocalIsoPolygon(ctx, b.x, b.y, feat.quad, featFill, featStroke, 0.8);
        if (feat.canopy) {
          drawLocalIsoPolygon(ctx, b.x, b.y, feat.canopy, '#334155', '#0f172a', 0.7);
        }
      }
    }

    // Roof face
    drawLocalIsoPolygon(
      ctx,
      b.x,
      b.y,
      model.roofFace,
      b.preset.roofFill,
      b.preset.borderStroke,
      1.5
    );

    // Rooftop structures (penthouse, elevator bulkhead, HVAC)
    for (const rb of model.roofBoxes) {
      drawLocalIsoPolygon(ctx, b.x, b.y, rb.leftFace, '#cbd5e1', '#475569', 0.9);
      drawLocalIsoPolygon(ctx, b.x, b.y, rb.rightFace, '#94a3b8', '#475569', 0.9);
      drawLocalIsoPolygon(ctx, b.x, b.y, rb.topFace, '#f1f5f9', '#475569', 0.9);
    }

    // Optional fiber mast
    if (model.fiberMast) {
      const [mBase, mTop] = model.fiberMast;
      ctx.beginPath();
      ctx.moveTo(b.x + mBase.x, b.y + mBase.y);
      ctx.lineTo(b.x + mTop.x, b.y + mTop.y);
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(b.x + mTop.x, b.y + mTop.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#0ea5e9';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Ground entry demarcation point
    ctx.beginPath();
    ctx.arc(b.x + model.entryDemarcPoint.x, b.y + model.entryDemarcPoint.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#10b981';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Hub badge above building
    if (b.isHub) {
      const hubText = '★ المركز الرئيسي';
      const hubW = 98;
      const hubH = 20;
      const hx = b.x - hubW / 2;
      const hy = b.y + model.topApexY - 30;
      drawRoundedRectPath(ctx, hx, hy, hubW, hubH, 10);
      ctx.fillStyle = '#0369a1';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10.5px Arial, Tahoma, sans-serif';
      ctx.fillText(hubText, b.x, hy + 14);
    }

    // Building Nameplate Card below plinth
    const titleLine = `${b.subFacility.name} [${b.subFacility.code}]`;
    const subLine = `${b.floorsCount} أدوار • ${b.connectedLinksCount} روابط • ${model.footprintWidthM}×${model.footprintDepthM}م`;
    ctx.font = 'bold 11.5px Arial, Tahoma, sans-serif';
    const w1 = ctx.measureText(titleLine).width;
    ctx.font = '10px Arial, Tahoma, sans-serif';
    const w2 = ctx.measureText(subLine).width;
    const plateW = Math.max(122, Math.min(230, Math.max(w1, w2) + 22));
    const plateH = 38;
    const px = b.x - plateW / 2;
    const py = b.y + model.bottomApexY + 8;

    drawRoundedRectPath(ctx, px, py, plateW, plateH, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.fill();
    ctx.strokeStyle = b.isHub ? '#0284c7' : b.preset.borderStroke;
    ctx.lineWidth = b.isHub ? 2 : 1.5;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11.5px Arial, Tahoma, sans-serif';
    ctx.fillText(titleLine, b.x, py + 15, plateW - 12);

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 9.5px Arial, Tahoma, sans-serif';
    ctx.fillText(subLine, b.x, py + 30, plateW - 12);
  }

  // 4. Compass Rose (top-left of map)
  const cx = 56;
  const cy = 56;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // North arrow triangle
  ctx.beginPath();
  ctx.moveTo(cx, cy - 18);
  ctx.lineTo(cx - 7, cy + 4);
  ctx.lineTo(cx, cy - 1);
  ctx.closePath();
  ctx.fillStyle = '#dc2626';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy - 18);
  ctx.lineTo(cx + 7, cy + 4);
  ctx.lineTo(cx, cy - 1);
  ctx.closePath();
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 11px Arial, Tahoma, sans-serif';
  ctx.fillText('N', cx, cy + 18);

  // 5. Bottom-Left Map Stamp Banner
  const stampText = `${payload.facility.facilityName} (${payload.facility.siteCode})  •  ${graph.stats.totalBuildings} مبانٍ  •  ${graph.stats.totalLinks} مسار ربط خارجي`;
  ctx.font = 'bold 12px Arial, Tahoma, sans-serif';
  const stampW = Math.max(260, Math.min(540, ctx.measureText(stampText).width + 28));
  drawRoundedRectPath(ctx, 18, ENTITY_MAP_H - 46, stampW, 30, 8);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(stampText, 18 + stampW / 2, ENTITY_MAP_H - 27, stampW - 18);

  // Outer frame border of the map area
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, ENTITY_MAP_W, ENTITY_MAP_H);

  ctx.restore();
}

/**
 * Exports a standalone high-resolution A4 Landscape PDF for the Interactive Entity Map
 * (Page 1: Full Entity Map + KPI bar, optional Page 2: Buildings & Inter-Building Links Directory).
 */
export async function exportEntityMapPdf(payload: {
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
  showCableLengths?: boolean;
}): Promise<string> {
  const graph = buildEntityMapGraph({
    subFacilities: payload.subFacilities,
    sites: payload.sites,
  });

  let loadedEntityMapImg: HTMLImageElement | null = null;
  if (payload.facility.entityMapUrl) {
    try {
      loadedEntityMapImg = await loadImageFromDataUrl(payload.facility.entityMapUrl);
    } catch {
      loadedEntityMapImg = null;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير خريطة الكيان.');
  }

  const exteriorCount = payload.facility.exteriorSitePlan?.elements?.length ?? 0;
  const includeDirectoryPage = graph.buildings.length > 0 || graph.edges.length > 0;
  const totalPages = includeDirectoryPage ? 2 : 1;
  const pages: PdfRasterPage[] = [];

  // Page 1: Full Entity Map
  drawPdfHeaderAndFooter(
    ctx,
    payload.facility,
    `خريطة الكيان التفاعلية والموقع العام (${graph.stats.totalBuildings} مبانٍ • ${graph.stats.totalLinks} مسارات ربط)`,
    1,
    totalPages
  );

  const mapBox = { x: 40, y: 118, w: PDF_PAGE_W - 80, h: 904 };
  drawRoundedRectPath(ctx, mapBox.x, mapBox.y, mapBox.w, mapBox.h, 12);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawEntityMapIntoBox(
    ctx,
    {
      facility: payload.facility,
      subFacilities: payload.subFacilities,
      sites: payload.sites,
      showCableLengths: payload.showCableLengths ?? true,
      entityMapImg: loadedEntityMapImg,
    },
    { x: mapBox.x + 4, y: mapBox.y + 4, w: mapBox.w - 8, h: mapBox.h - 8 }
  );

  // Bottom KPI Strip
  const kpiY = 1040;
  const kpiCards = [
    { label: 'عدد المباني والمواقع', val: `${graph.stats.totalBuildings}` },
    { label: 'مسارات الربط بين المباني', val: `${graph.stats.totalLinks}` },
    {
      label: 'ألياف بصرية بين المباني',
      val: `${formatDecimal(graph.stats.totalFiberMeters, 1)} م`,
    },
    {
      label: 'عناصر المخطط الخارجي',
      val: `${exteriorCount}`,
    },
  ];
  const cardW = (PDF_PAGE_W - 80 - (kpiCards.length - 1) * 14) / kpiCards.length;
  kpiCards.forEach((k, idx) => {
    const kx = PDF_PAGE_W - 40 - cardW - idx * (cardW + 14);
    drawRoundedRectPath(ctx, kx, kpiY, cardW, 78, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
    ctx.fillText(k.label, kx + cardW / 2, kpiY + 28);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px Arial, Tahoma, sans-serif';
    ctx.fillText(k.val, kx + cardW / 2, kpiY + 60);
  });

  pages.push({
    width: PDF_PAGE_W,
    height: PDF_PAGE_H,
    jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
  });

  // Page 2: Buildings & Inter-Building Links Directory Table
  if (includeDirectoryPage) {
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `دليل مباني الكيان والتمديدات الخارجية بين المباني`,
      2,
      totalPages
    );

    const tableX = 40;
    const tableW = PDF_PAGE_W - 80;
    let cursorY = 124;

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 17px Arial, Tahoma, sans-serif';
    ctx.fillText(
      `1. قائمة المباني والمواقع داخل الكيان (${graph.buildings.length})`,
      tableX + tableW - 6,
      cursorY + 22
    );
    cursorY += 36;

    drawRoundedRectPath(ctx, tableX, cursorY, tableW, 42, 8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
    ctx.fillText('اسم المبنى', tableX + tableW - 18, cursorY + 26);
    ctx.fillText('الكود', tableX + tableW - 360, cursorY + 26);
    ctx.fillText('الأدوار', tableX + tableW - 520, cursorY + 26);
    ctx.fillText('السويتشات / الألياف', tableX + tableW - 690, cursorY + 26);
    ctx.fillText('الروابط الخارجية', tableX + tableW - 960, cursorY + 26);
    ctx.fillText('الدور الوظيفي', tableX + tableW - 1220, cursorY + 26);
    cursorY += 46;

    graph.buildings.slice(0, 10).forEach((b, idx) => {
      const rowH = 38;
      ctx.fillStyle = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(tableX, cursorY, tableW, rowH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(tableX, cursorY, tableW, rowH);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
      ctx.fillText(b.subFacility.name, tableX + tableW - 18, cursorY + 24, 320);
      ctx.fillStyle = '#0369a1';
      ctx.fillText(b.subFacility.code, tableX + tableW - 360, cursorY + 24, 140);
      ctx.fillStyle = '#334155';
      ctx.fillText(`${b.floorsCount}`, tableX + tableW - 520, cursorY + 24, 120);
      ctx.fillText(
        `${b.switchesCount} سويتش • ${b.fiberNodesCount} فايبر`,
        tableX + tableW - 690,
        cursorY + 24,
        240
      );
      ctx.fillStyle = '#047857';
      ctx.fillText(`${b.connectedLinksCount} روابط`, tableX + tableW - 960, cursorY + 24, 200);
      ctx.fillStyle = b.isHub ? '#0284c7' : '#475569';
      ctx.fillText(
        b.isHub ? 'المركز الرئيسي (Hub)' : b.preset.shortLabelAr,
        tableX + tableW - 1220,
        cursorY + 24,
        360
      );
      cursorY += rowH;
    });

    if (graph.edges.length > 0 && cursorY < PDF_PAGE_H - 220) {
      cursorY += 24;
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 17px Arial, Tahoma, sans-serif';
      ctx.fillText(
        `2. مسارات الربط والتمديدات الخارجية بين المباني (${graph.edges.length})`,
        tableX + tableW - 6,
        cursorY + 22
      );
      cursorY += 36;

      drawRoundedRectPath(ctx, tableX, cursorY, tableW, 42, 8);
      ctx.fillStyle = '#0369a1';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
      ctx.fillText('من المبنى', tableX + tableW - 18, cursorY + 26);
      ctx.fillText('إلى المبنى', tableX + tableW - 360, cursorY + 26);
      ctx.fillText('نوع الكيبل', tableX + tableW - 720, cursorY + 26);
      ctx.fillText('طريقة التمديد', tableX + tableW - 1020, cursorY + 26);
      ctx.fillText('الطول الإجمالي (+15%)', tableX + tableW - 1340, cursorY + 26);
      cursorY += 46;

      const maxEdgeRows = Math.max(1, Math.floor((PDF_PAGE_H - 90 - cursorY) / 38));
      graph.edges.slice(0, maxEdgeRows).forEach((edge, idx) => {
        const rowH = 38;
        ctx.fillStyle = edge.exceedsLimit
          ? '#fef2f2'
          : idx % 2 === 0
          ? '#f8fafc'
          : '#ffffff';
        ctx.fillRect(tableX, cursorY, tableW, rowH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(tableX, cursorY, tableW, rowH);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px Arial, Tahoma, sans-serif';
        ctx.fillText(edge.sourceBuildingName, tableX + tableW - 18, cursorY + 24, 320);
        ctx.fillText(edge.targetBuildingName, tableX + tableW - 360, cursorY + 24, 320);
        ctx.fillStyle = '#0369a1';
        ctx.fillText(edge.cableSpec.labelAr, tableX + tableW - 720, cursorY + 24, 280);
        ctx.fillStyle = '#334155';
        ctx.fillText(edge.extensionSpec.labelAr, tableX + tableW - 1020, cursorY + 24, 290);
        ctx.fillStyle = edge.exceedsLimit ? '#dc2626' : '#047857';
        ctx.fillText(
          `${formatDecimal(edge.totalMeters, 1)} م`,
          tableX + tableW - 1340,
          cursorY + 24,
          260
        );
        cursorY += rowH;
      });
    }

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  }

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(
    `EntityMap-${payload.facility.siteCode || 'NP'}-${payload.facility.facilityName}`
  );
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}


/**
 * Exports a standalone high-resolution A4 Landscape PDF of the 2.5D Isometric Architectural & Network Blueprint
 * (supporting Full Stacked Building, Single Active Floor, or Entire Multi-Building Campus, plus optional BOM sheet).
 */
export async function exportIsometricBlueprintPdf(payload: {
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
  activeSiteId: string;
  targetBuildingId?: string;
  isometricConfig?: Partial<BlueprintIsometricPrintConfig>;
  includeBomTable?: boolean;
  showFloorKpiBar?: boolean;
}): Promise<string> {
  const isoCfg = resolveIsometricPrintConfig(payload.isometricConfig);
  const target = resolveIsometricPrintTarget({
    sites: payload.sites,
    subFacilities: payload.subFacilities,
    activeSiteId: payload.activeSiteId,
    targetBuildingId: payload.targetBuildingId,
    config: isoCfg,
  });

  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير المخطط الأيزومتري.');
  }

  const showKpiBar = payload.showFloorKpiBar ?? true;
  const scopeSites = target.targetFloors.length > 0 ? target.targetFloors : payload.sites;
  const multiReport = generateMultiSiteBomReport(
    scopeSites,
    target.titleAr,
    target.targetBuilding?.code || payload.facility.siteCode,
    payload.facility,
    target.targetBuilding?.name
  );

  const includeBom = Boolean(payload.includeBomTable && multiReport.lineItems.length > 0);
  const totalPages = includeBom ? 2 : 1;
  const pages: PdfRasterPage[] = [];

  // Page 1: Full-Resolution 2.5D Isometric Blueprint
  drawPdfHeaderAndFooter(ctx, payload.facility, target.titleAr, 1, totalPages);

  const isoBox = {
    x: 40,
    y: 118,
    w: PDF_PAGE_W - 80,
    h: showKpiBar ? 904 : 994,
  };
  drawRoundedRectPath(ctx, isoBox.x, isoBox.y, isoBox.w, isoBox.h, 12);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawIsometricBlueprintIntoBox(
    ctx,
    {
      sites: payload.sites,
      subFacilities: payload.subFacilities,
      activeSiteId: payload.activeSiteId,
      targetBuildingId: payload.targetBuildingId,
      config: isoCfg,
    },
    { x: isoBox.x + 4, y: isoBox.y + 4, w: isoBox.w - 8, h: isoBox.h - 8 }
  );

  if (showKpiBar) {
    const totalRooms = scopeSites.reduce((sum, fl) => sum + fl.rooms.length, 0);
    const totalElements = scopeSites.reduce((sum, fl) => sum + fl.elements.length, 0);
    const kpiY = 1038;
    const kpiCards = [
      {
        label: target.isoScope === 'campus' ? 'المباني / الأدوار' : 'عدد الأدوار',
        val:
          target.isoScope === 'campus'
            ? `${payload.subFacilities.length} / ${scopeSites.length}`
            : `${scopeSites.length}`,
      },
      { label: 'الغرف والمساحات', val: `${totalRooms}` },
      { label: 'الأجهزة والنقاط', val: `${totalElements}` },
      {
        label: 'الكبائن والسويتشات',
        val: `${multiReport.racksCount} / ${multiReport.totalSwitches}`,
      },
      {
        label: 'إجمالي الكابلات (+15%)',
        val: `${formatDecimal(multiReport.totalCableMeters, 1)} م`,
      },
      { label: 'لفات 305م', val: `${multiReport.cableRolls305m}` },
    ];
    const cardW = (PDF_PAGE_W - 80 - (kpiCards.length - 1) * 12) / kpiCards.length;
    kpiCards.forEach((k, idx) => {
      const kx = PDF_PAGE_W - 40 - cardW - idx * (cardW + 12);
      drawRoundedRectPath(ctx, kx, kpiY, cardW, 82, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
      ctx.fillText(k.label, kx + cardW / 2, kpiY + 30);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px Arial, Tahoma, sans-serif';
      ctx.fillText(k.val, kx + cardW / 2, kpiY + 62);
    });
  }

  pages.push({
    width: PDF_PAGE_W,
    height: PDF_PAGE_H,
    jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
  });

  // Optional Page 2: Consolidated BOM summary table
  if (includeBom) {
    drawPdfHeaderAndFooter(
      ctx,
      payload.facility,
      `جدول الكميات والمواصفات (Auto-BOM) — ${target.titleAr}`,
      2,
      totalPages
    );
    const tableX = 40;
    const tableW = PDF_PAGE_W - 80;
    let cursorY = 122;

    drawRoundedRectPath(ctx, tableX, cursorY, tableW, 46, 8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = 'bold 14.5px Arial, Tahoma, sans-serif';
    ctx.fillText('التصنيف', tableX + tableW - 18, cursorY + 29);
    ctx.fillText('البند الهندسي', tableX + tableW - 250, cursorY + 29);
    ctx.fillText('المواصفات الفنية', tableX + tableW - 650, cursorY + 29);
    ctx.fillText('الكمية', tableX + tableW - 1220, cursorY + 29);
    ctx.fillText('الوحدة', tableX + tableW - 1350, cursorY + 29);
    cursorY += 52;

    const maxRows = Math.max(1, Math.floor((PDF_PAGE_H - 96 - cursorY) / 38));
    multiReport.lineItems.slice(0, maxRows).forEach((item, idx) => {
      const rowH = 38;
      ctx.fillStyle = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(tableX, cursorY, tableW, rowH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(tableX, cursorY, tableW, rowH);

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 13px Arial, Tahoma, sans-serif';
      ctx.fillText(item.category, tableX + tableW - 18, cursorY + 24, 220);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(item.itemName, tableX + tableW - 250, cursorY + 24, 380);
      ctx.fillStyle = '#475569';
      ctx.font = '12.5px Arial, Tahoma, sans-serif';
      ctx.fillText(item.spec, tableX + tableW - 650, cursorY + 24, 540);
      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
      ctx.fillText(
        item.unit === 'متر' ? formatDecimal(item.quantity, 1) : formatDecimal(item.quantity, 0),
        tableX + tableW - 1220,
        cursorY + 24,
        110
      );
      ctx.fillStyle = '#334155';
      ctx.fillText(item.unit, tableX + tableW - 1350, cursorY + 24, 140);
      cursorY += rowH;
    });

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  }

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(
    `Isometric-25D-${target.targetBuilding?.code || payload.facility.siteCode || 'NP'}-${payload.facility.facilityName}`
  );
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}


export type EntityDataTablePdfMode = 'rooms_data' | 'fiber' | 'switches' | 'all_specialized';

/**
 * Exports a dedicated A4 Landscape PDF containing the Entities/Rooms/Network Points/Meters
 * data table, Fiber Extensions & Connected Entities report, and/or Switch-to-Switch report.
 */
export async function exportEntityDataTablesPdf(payload: {
  report: ComprehensiveEntityReport;
  mode?: EntityDataTablePdfMode;
  systemEntities?: SavedEntityReportRow[];
}): Promise<string> {
  const { report, mode = 'all_specialized', systemEntities } = payload;

  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير جدول البيانات بصيغة PDF.');
  }

  const tableX = 40;
  const tableW = PDF_PAGE_W - 80;
  const maxTableY = PDF_PAGE_H - 68;
  const sections: Parameters<typeof paginateRtlTableSections>[1] = [];

  if (mode === 'rooms_data' || mode === 'all_specialized') {
    sections.push({
      sectionTitle: `جدول بيانات الجهات والمباني وعدد الغرف والنقاط والأمتار (${report.sitesCount} مباني)`,
      columns: [
        { label: 'الجهة والمبنى', w: 300, bold: true },
        { label: 'الكود', w: 90, align: 'center', bold: true },
        { label: 'الأدوار', w: 90, align: 'center' },
        { label: 'الغرف', w: 95, align: 'center', bold: true },
        { label: 'إجمالي النقاط', w: 120, align: 'center', bold: true, color: '#0369a1' },
        { label: 'مخارج / RJ45', w: 140, align: 'center' },
        { label: 'Wi-Fi / ألياف', w: 135, align: 'center' },
        { label: 'سويتشات / كبائن', w: 140, align: 'center' },
        { label: 'نحاسي (م)', w: 150, align: 'center' },
        { label: 'ألياف (م)', w: 150, align: 'center' },
        { label: 'إجمالي الأمتار (+15%)', w: 200, align: 'center', bold: true, color: '#047857' },
      ],
      rows: report.siteBreakdowns.map((s) => {
        const pts =
          s.keystoneJacksCount +
          s.wifiApsCount +
          s.fiberNodesCount +
          s.computersCount +
          s.printersCount;
        return {
          cells: [
            `${report.facility.organizationName} — ${s.siteName}`,
            s.siteCode,
            `${s.floorsCount}`,
            `${s.roomsCount}`,
            `${pts}`,
            `${s.wallJacksCount} / ${s.keystoneJacksCount}`,
            `${s.wifiApsCount} / ${s.fiberNodesCount}`,
            `${s.switchesCount} / ${s.racksCount}`,
            `${formatDecimal(s.copperMeters, 1)} م`,
            `${formatDecimal(s.fiberMeters, 1)} م`,
            `${formatDecimal(s.totalCableMeters, 1)} م`,
          ],
        };
      }),
    });

    sections.push({
      sectionTitle: `جدول تفصيل الغرف وعدد كل نقطة شبكية والأمتار الممددة (${report.roomNetworkBreakdowns.length} غرفة/نطاق)`,
      columns: [
        { label: 'الجهة / المبنى', w: 225, bold: true },
        { label: 'الدور', w: 145 },
        { label: 'الغرفة / المساحة', w: 200, bold: true },
        { label: 'إجمالي النقاط', w: 110, align: 'center', bold: true, color: '#0369a1' },
        { label: 'مخارج / RJ45', w: 130, align: 'center' },
        { label: 'Wi-Fi / ألياف', w: 125, align: 'center' },
        { label: 'أجهزة / سويتشات', w: 150, align: 'center' },
        { label: 'المسارات', w: 95, align: 'center' },
        { label: 'الأمتار الممددة (+15%)', w: 170, align: 'center', bold: true, color: '#047857' },
        { label: 'تفصيل كل نقطة في الغرفة', w: 260 },
      ],
      rows:
        report.roomNetworkBreakdowns.length > 0
          ? report.roomNetworkBreakdowns.map((rm) => ({
              cells: [
                `${rm.siteName} (${rm.siteCode})`,
                rm.floorName,
                `${rm.roomName}${rm.roomAreaSqM > 0 ? ` (${formatDecimal(rm.roomAreaSqM, 1)}م²)` : ''}`,
                `${rm.totalNetworkPoints}`,
                `${rm.wallJacksCount} / ${rm.keystonePortsCount}`,
                `${rm.wifiApsCount} / ${rm.fiberNodesCount}`,
                `${rm.computersCount + rm.printersCount + rm.serversCount} جهاز • ${rm.switchesCount} سويتش`,
                `${rm.cablesCount}`,
                `${formatDecimal(rm.totalCableMeters, 1)} م`,
                rm.pointsSummaryAr,
              ],
            }))
          : [
              {
                cells: ['لا توجد غرف مرسومة بعد', '—', '—', '0', '0', '0', '0', '0', '0 م', '—'],
              },
            ],
    });
  }

  if (mode === 'fiber' || mode === 'all_specialized') {
    sections.push({
      sectionTitle: `الجهات والمباني التي تم توصيل الألياف البصرية إليها (${report.fiberDestinations.length} جهة/مبنى)`,
      columns: [
        { label: 'الجهة / المبنى الموصل إليه', w: 300, bold: true },
        { label: 'الكود', w: 95, align: 'center', bold: true },
        { label: 'المصادر المرتبطة', w: 260 },
        { label: 'الغرف الموصل إليها', w: 245 },
        { label: 'مسارات الألياف', w: 120, align: 'center', bold: true },
        { label: 'أنواع الألياف', w: 220, align: 'center' },
        { label: 'خارجي (م)', w: 170, align: 'center' },
        { label: 'إجمالي الألياف (+15%)', w: 200, align: 'center', bold: true, color: '#b45309' },
      ],
      rows:
        report.fiberDestinations.length > 0
          ? report.fiberDestinations.map((fd) => ({
              cells: [
                `${fd.destinationEntityName} (${fd.organizationName})`,
                fd.destinationSiteCode,
                fd.connectedFromSites.join(' / '),
                fd.destinationRooms.join(' / ') || '—',
                `${fd.fiberLinksCount}`,
                fd.cableTypesUsed.join(' • '),
                `${formatDecimal(fd.interBuildingFiberMeters, 1)} م`,
                `${formatDecimal(fd.totalFiberMeters, 1)} م`,
              ],
            }))
          : [
              {
                cells: ['لا توجد جهات موصلة بالألياف حالياً', '—', '—', '—', '0', '—', '0 م', '0 م'],
              },
            ],
    });

    sections.push({
      sectionTitle: `تفصيل مسارات تمديدات الألياف البصرية (${report.fiberExtensions.length} مسار)`,
      columns: [
        { label: 'المصدر (المبنى / الجهاز)', w: 280, bold: true },
        { label: 'الجهة / المبنى الموصل إليه', w: 260, bold: true },
        { label: 'الدور / الغرفة / النقطة', w: 280 },
        { label: 'نطاق الربط', w: 160, align: 'center' },
        { label: 'نوع الألياف', w: 230 },
        { label: 'طريقة التمديد', w: 230 },
        { label: 'الطول (+15%)', w: 170, align: 'center', bold: true, color: '#b45309' },
      ],
      rows:
        report.fiberExtensions.length > 0
          ? report.fiberExtensions.map((fe) => ({
              highlightColor: fe.exceedsLimit ? '#fff1f2' : undefined,
              cells: [
                `${fe.sourceSiteName} — ${fe.sourceElementName}`,
                `${fe.destinationEntityName} (${fe.destinationSiteCode})`,
                `${fe.destinationFloorName} / ${fe.destinationRoomName} — ${fe.destinationElementName}`,
                fe.connectionScopeLabelAr,
                fe.cableTypeLabel,
                fe.extensionMethodLabel,
                `${formatDecimal(fe.totalMeters, 1)} م`,
              ],
            }))
          : [
              {
                cells: ['لا توجد تمديدات ألياف مرسومة حالياً', '—', '—', '—', '—', '—', '0 م'],
              },
            ],
    });
  }

  if (mode === 'switches' || mode === 'all_specialized') {
    sections.push({
      sectionTitle: `تقرير اتصال سويتش بسويتش آخر (${report.switchToSwitchLinks.length} اتصال)`,
      columns: [
        { label: 'السويتش المصدر والموقع', w: 320, bold: true },
        { label: 'السويتش الهدف والموقع', w: 320, bold: true },
        { label: 'نطاق الاتصال', w: 170, align: 'center' },
        { label: 'نوع الكيبل', w: 250 },
        { label: 'طريقة التمديد', w: 240 },
        { label: 'الطول (+15%)', w: 170, align: 'center', bold: true, color: '#4338ca' },
        { label: 'الحالة', w: 140, align: 'center', bold: true },
      ],
      rows:
        report.switchToSwitchLinks.length > 0
          ? report.switchToSwitchLinks.map((sw) => ({
              highlightColor: sw.exceedsLimit ? '#fff1f2' : undefined,
              cells: [
                `${sw.sourceSwitchName} (${sw.sourceSwitchPorts}P) — ${sw.sourceSiteName} / ${sw.sourceFloorName}`,
                `${sw.targetSwitchName} (${sw.targetSwitchPorts}P) — ${sw.targetSiteName} / ${sw.targetFloorName}`,
                sw.connectionScopeLabelAr,
                sw.cableTypeLabel,
                sw.extensionMethodLabel,
                `${formatDecimal(sw.totalMeters, 1)} م`,
                sw.exceedsLimit ? 'تجاوز الحد' : 'مطابق',
              ],
            }))
          : [
              {
                cells: ['لا توجد اتصالات سويتش بسويتش حالياً', '—', '—', '—', '—', '0 م', '—'],
              },
            ],
    });
  }

  if (mode === 'rooms_data' && systemEntities && systemEntities.length > 0) {
    sections.push({
      sectionTitle: `ملخص كافة الجهات والكيانات المسجلة في النظام (${systemEntities.length})`,
      columns: [
        { label: 'الجهة', w: 320, bold: true },
        { label: 'الكيان / المنشأة', w: 340, bold: true },
        { label: 'الكود', w: 120, align: 'center' },
        { label: 'النوع', w: 170, align: 'center' },
        { label: 'المواقع', w: 110, align: 'center' },
        { label: 'الأدوار', w: 110, align: 'center' },
        { label: 'المكونات', w: 120, align: 'center' },
        { label: 'المسارات', w: 120, align: 'center' },
        { label: 'إجمالي التمديدات', w: 200, align: 'center', bold: true, color: '#0369a1' },
      ],
      rows: systemEntities.map((ent) => ({
        highlightColor: ent.isActiveWorkspace ? '#f0f9ff' : undefined,
        cells: [
          ent.organizationName,
          ent.facilityName,
          ent.siteCode,
          ent.facilityType,
          `${ent.sitesCount}`,
          `${ent.floorsCount}`,
          `${ent.elementsCount}`,
          `${ent.cablesCount}`,
          `${formatDecimal(ent.totalCableMeters, 1)} م`,
        ],
      })),
    });
  }

  const paginated = paginateRtlTableSections(ctx, sections, tableW, 122, maxTableY);
  const totalPages = Math.max(1, paginated.length);
  const titleByMode: Record<EntityDataTablePdfMode, string> = {
    rooms_data: 'جدول بيانات الجهات والغرف والنقاط الشبكية والأمتار الممددة',
    fiber: 'تقرير تمديدات الألياف البصرية والجهات الموصلة إليها',
    switches: 'تقرير اتصال السويتشات (سويتش بسويتش آخر)',
    all_specialized: 'جداول بيانات الجهات والغرف والألياف واتصال السويتشات',
  };

  const pages: PdfRasterPage[] = [];
  paginated.forEach((blocks, pageOffset) => {
    drawPdfHeaderAndFooter(ctx, report.facility, titleByMode[mode], pageOffset + 1, totalPages);

    let cursorY = 122;
    blocks.forEach((block) => {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 17px Arial, Tahoma, sans-serif';
      ctx.fillText(block.sectionTitle, tableX + tableW - 6, cursorY + 24, tableW);
      cursorY += 38;

      drawRoundedRectPath(ctx, tableX, cursorY, tableW, 44, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13.5px Arial, Tahoma, sans-serif';
      block.columns.forEach((col) => {
        ctx.textAlign = col.align === 'center' ? 'center' : 'right';
        const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
        ctx.fillText(col.label, tx, cursorY + 27, col.w - 16);
      });
      cursorY += 50;

      block.rows.forEach((r, rIdx) => {
        ctx.fillStyle = r.highlightColor ?? (rIdx % 2 === 0 ? '#f8fafc' : '#ffffff');
        ctx.fillRect(tableX, cursorY, tableW, r.rowH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(tableX, cursorY, tableW, r.rowH);

        r.cellLines.forEach((lines, cIdx) => {
          const col = block.columns[cIdx];
          ctx.fillStyle = col.color ?? '#0f172a';
          ctx.font = col.bold
            ? 'bold 13.5px Arial, Tahoma, sans-serif'
            : '13px Arial, Tahoma, sans-serif';
          ctx.direction = 'rtl';
          ctx.textAlign = col.align === 'center' ? 'center' : 'right';
          const blockH = lines.length * 24;
          const baseY = cursorY + (r.rowH - blockH) / 2 + 16;
          lines.forEach((ln, lIdx) => {
            const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
            ctx.fillText(ln, tx, baseY + lIdx * 24);
          });
        });
        cursorY += r.rowH;
      });
      cursorY += 16;
    });

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  });

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(
    `DataTables-${mode}-${report.facility.siteCode || 'NP'}-${report.facility.facilityName}`
  );
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}

/**
 * Exports a print-ready A4 Landscape Arabic RTL PDF report for scanned/searched IP ranges,
 * including a master per-range summary table (total devices + breakdown by device type)
 * followed by a detailed device inventory section for each included IP range.
 */
export async function exportNetworkRangeReportPdf(payload: {
  bundle: NetworkScanRangeReportBundle;
  onlyRangeKey?: string | null;
}): Promise<string> {
  const { bundle, onlyRangeKey = null } = payload;
  const targetRanges = onlyRangeKey
    ? bundle.rangeReports.filter((r) => r.rangeKey === onlyRangeKey)
    : bundle.rangeReports;

  const canvas = document.createElement('canvas');
  canvas.width = PDF_PAGE_W;
  canvas.height = PDF_PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير تقرير نطاقات IP بصيغة PDF.');
  }

  const tableX = 40;
  const tableW = PDF_PAGE_W - 80;
  const maxTableY = PDF_PAGE_H - 68;
  const sections: Parameters<typeof paginateRtlTableSections>[1] = [];

  const totalAcross = targetRanges.reduce((acc, r) => acc + r.totalDevices, 0);
  const sumCat = (cat: keyof (typeof targetRanges)[number]['categoryCounts']) =>
    targetRanges.reduce((acc, r) => acc + (r.categoryCounts[cat] ?? 0), 0);
  const sumActive = targetRanges.reduce((acc, r) => acc + r.activeCount, 0);
  const sumSilent = targetRanges.reduce((acc, r) => acc + r.silentCount, 0);
  const sumDormant = targetRanges.reduce((acc, r) => acc + r.dormantCount, 0);

  // Section 1: Master Summary per IP Range (Counts & Device Types)
  const summaryRows = targetRanges.map((r) => ({
    cells: [
      r.rangeLabel,
      `${r.totalDevices}`,
      `${r.activeCount} / ${r.silentCount} / ${r.dormantCount}`,
      `${r.categoryCounts.computer}`,
      `${r.categoryCounts.printer}`,
      `${r.categoryCounts.switch}`,
      `${r.categoryCounts.router}`,
      `${r.categoryCounts.server}`,
      `${r.categoryCounts.wifiAp}`,
      `${r.categoryCounts.camera}`,
      `${r.categoryCounts.mobile}`,
      `${r.categoryCounts.unknown}`,
    ],
  }));

  if (targetRanges.length > 1) {
    summaryRows.push({
      highlightColor: '#e0f2fe',
      cells: [
        `الإجمالي الكلي (${targetRanges.length} نطاقات)`,
        `${totalAcross}`,
        `${sumActive} / ${sumSilent} / ${sumDormant}`,
        `${sumCat('computer')}`,
        `${sumCat('printer')}`,
        `${sumCat('switch')}`,
        `${sumCat('router')}`,
        `${sumCat('server')}`,
        `${sumCat('wifiAp')}`,
        `${sumCat('camera')}`,
        `${sumCat('mobile')}`,
        `${sumCat('unknown')}`,
      ],
    } as (typeof summaryRows)[number] & { highlightColor: string });
  }

  sections.push({
    sectionTitle: onlyRangeKey
      ? `ملخص نطاق IP: ${targetRanges[0]?.rangeLabel ?? onlyRangeKey} (${totalAcross} جهاز)`
      : `ملخص نطاقات IP المبحوثة وعدد الأجهزة وتوزيع أنواعها (${targetRanges.length} نطاق • ${totalAcross} جهاز)${
          bundle.searchFilterLabel ? ` • فلتر: ${bundle.searchFilterLabel}` : ''
        }`,
    columns: [
      { label: 'نطاق IP / التسمية', w: 320, bold: true },
      { label: 'الإجمالي', w: 95, align: 'center', bold: true, color: '#0369a1' },
      { label: 'نشط/صامت/خامل', w: 155, align: 'center' },
      { label: 'كمبيوتر', w: 95, align: 'center', bold: true },
      { label: 'طابعة', w: 95, align: 'center', bold: true, color: '#b45309' },
      { label: 'سويتش', w: 95, align: 'center' },
      { label: 'راوتر', w: 95, align: 'center' },
      { label: 'خادم', w: 95, align: 'center' },
      { label: 'Wi-Fi', w: 95, align: 'center' },
      { label: 'كاميرا', w: 95, align: 'center' },
      { label: 'جوال', w: 95, align: 'center' },
      { label: 'أخرى', w: 95, align: 'center' },
    ],
    rows:
      summaryRows.length > 0
        ? summaryRows
        : [
            {
              cells: ['لا توجد أجهزة مطابقة لفلتر البحث', '0', '0/0/0', '0', '0', '0', '0', '0', '0', '0', '0', '0'],
            },
          ],
  });

  // Section 2..N: Detailed Device Inventory for EACH IP Range
  for (const r of targetRanges) {
    const typesSummaryText = r.categoryBreakdown
      .map((cb) => `${cb.labelAr}: ${cb.count}`)
      .join(' | ');
    sections.push({
      sectionTitle: `جرد أجهزة النطاق: ${r.rangeLabel} — الإجمالي: ${r.totalDevices} (${typesSummaryText || 'لا توجد أجهزة'})`,
      columns: [
        { label: 'عنوان IP', w: 155, align: 'center', bold: true, color: '#0369a1' },
        { label: 'عنوان MAC', w: 185, align: 'center' },
        { label: 'اسم الجهاز', w: 185, bold: true },
        { label: 'نوع الجهاز', w: 165, bold: true },
        { label: 'الشركة والموديل', w: 265 },
        { label: 'نظام التشغيل', w: 185 },
        { label: 'الحالة / RTT', w: 150, align: 'center' },
        { label: 'المبنى والموقع', w: 235 },
      ],
      rows: r.devices.map((d) => ({
        cells: [
          d.ipAddress,
          d.macAddress,
          d.hostname,
          d.categoryLabelAr,
          `${d.vendorDisplay} — ${d.modelDisplay}`,
          d.osLabelAr,
          `${d.statusLabelAr} (${d.rttDisplay})`,
          d.locationDisplay,
        ],
      })),
    });
  }

  const paginated = paginateRtlTableSections(ctx, sections, tableW, 122, maxTableY);
  const totalPages = Math.max(1, paginated.length);
  const reportTitle = onlyRangeKey
    ? `تقرير فحص نطاق IP: ${onlyRangeKey}`
    : bundle.searchFilterLabel
    ? `تقرير فحص نطاقات IP (فلتر: ${bundle.searchFilterLabel})`
    : 'تقرير فحص الشبكة وتوزيع الأجهزة حسب نطاقات IP';

  const pages: PdfRasterPage[] = [];
  paginated.forEach((blocks, pageOffset) => {
    drawPdfHeaderAndFooter(ctx, bundle.facility, reportTitle, pageOffset + 1, totalPages);

    let cursorY = 122;
    blocks.forEach((block) => {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16.5px Arial, Tahoma, sans-serif';
      ctx.fillText(block.sectionTitle, tableX + tableW - 6, cursorY + 24, tableW);
      cursorY += 38;

      drawRoundedRectPath(ctx, tableX, cursorY, tableW, 44, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px Arial, Tahoma, sans-serif';
      block.columns.forEach((col) => {
        ctx.textAlign = col.align === 'center' ? 'center' : 'right';
        const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
        ctx.fillText(col.label, tx, cursorY + 27, col.w - 14);
      });
      cursorY += 50;

      block.rows.forEach((r, rIdx) => {
        ctx.fillStyle = r.highlightColor ?? (rIdx % 2 === 0 ? '#f8fafc' : '#ffffff');
        ctx.fillRect(tableX, cursorY, tableW, r.rowH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(tableX, cursorY, tableW, r.rowH);

        r.cellLines.forEach((lines, cIdx) => {
          const col = block.columns[cIdx];
          ctx.fillStyle = col.color ?? '#0f172a';
          ctx.font = col.bold
            ? 'bold 13px Arial, Tahoma, sans-serif'
            : '12.5px Arial, Tahoma, sans-serif';
          ctx.direction = 'rtl';
          ctx.textAlign = col.align === 'center' ? 'center' : 'right';
          const blockH = lines.length * 24;
          const baseY = cursorY + (r.rowH - blockH) / 2 + 16;
          lines.forEach((ln, lIdx) => {
            const tx = col.align === 'center' ? col.leftEdge + col.w / 2 : col.rightEdge - 10;
            ctx.fillText(ln, tx, baseY + lIdx * 24);
          });
        });
        cursorY += r.rowH;
      });
      cursorY += 16;
    });

    pages.push({
      width: PDF_PAGE_W,
      height: PDF_PAGE_H,
      jpegBytes: base64DataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    });
  });

  const pdfBytes = assembleJpegPagesToPdf(pages);
  const dateTag = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(
    `IP-Range-Report-${onlyRangeKey || bundle.searchFilterLabel || 'AllRanges'}-${bundle.facility.siteCode || 'NP'}`
  );
  const filename = `${slug}-${dateTag}.pdf`;
  const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}
