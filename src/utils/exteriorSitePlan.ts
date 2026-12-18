import {
  ExteriorSiteElement,
  ExteriorSiteElementKind,
  Point,
  SubFacility,
} from '../types/network';
import { EntityMap3DBuildingModel } from './entityMap3dBuilding';

export const DEFAULT_EXTERIOR_SITE_PPM = 5;

export interface ExteriorElementVisualSpec {
  kind: ExteriorSiteElementKind;
  labelAr: string;
  shortLabelAr: string;
  defaultName: string;
  fill: string;
  stroke: string;
  accentColor: string;
  dash?: number[];
  isPointStamp?: boolean;
  defaultW?: number;
  defaultH?: number;
}

export const EXTERIOR_ELEMENT_SPECS: Record<ExteriorSiteElementKind, ExteriorElementVisualSpec> = {
  perimeter: {
    kind: 'perimeter',
    labelAr: 'سور / حدود الموقع',
    shortLabelAr: 'سور الموقع',
    defaultName: 'سور وحدود الكيان',
    fill: 'rgba(241, 245, 249, 0.25)',
    stroke: '#0f172a',
    accentColor: '#334155',
    dash: [14, 6],
  },
  road: {
    kind: 'road',
    labelAr: 'طريق / ممر خارجي',
    shortLabelAr: 'طريق',
    defaultName: 'طريق رئيسي',
    fill: '#94a3b8',
    stroke: '#475569',
    accentColor: '#ffffff',
  },
  parking: {
    kind: 'parking',
    labelAr: 'مواقف سيارات',
    shortLabelAr: 'مواقف',
    defaultName: 'مواقف سيارات',
    fill: '#cbd5e1',
    stroke: '#475569',
    accentColor: '#1e293b',
  },
  green_zone: {
    kind: 'green_zone',
    labelAr: 'مسطح أخضر / ساحة',
    shortLabelAr: 'مسطح أخضر',
    defaultName: 'ساحة خضراء',
    fill: '#bbf7d0',
    stroke: '#16a34a',
    accentColor: '#15803d',
  },
  gate: {
    kind: 'gate',
    labelAr: 'بوابة رئيسية',
    shortLabelAr: 'بوابة',
    defaultName: 'البوابة الرئيسية',
    fill: '#fef3c7',
    stroke: '#b45309',
    accentColor: '#d97706',
    isPointStamp: true,
    defaultW: 54,
    defaultH: 24,
  },
  manhole: {
    kind: 'manhole',
    labelAr: 'غرفة تفتيش ألياف (MH)',
    shortLabelAr: 'منهول ألياف',
    defaultName: 'MH-01',
    fill: '#e0f2fe',
    stroke: '#0284c7',
    accentColor: '#0369a1',
    isPointStamp: true,
    defaultW: 26,
    defaultH: 26,
  },
  pole: {
    kind: 'pole',
    labelAr: 'عمود تمديد هوائي',
    shortLabelAr: 'عمود',
    defaultName: 'عمود ألياف',
    fill: '#e2e8f0',
    stroke: '#334155',
    accentColor: '#0f172a',
    isPointStamp: true,
    defaultW: 20,
    defaultH: 20,
  },
};

export interface BuildingExteriorRect {
  x: number;
  y: number;
  width: number;
  height: number;
  widthM: number;
  depthM: number;
}

/**
 * Computes the top-down architectural exterior rectangle of a building on the Exterior Master Plan
 * centered at `(centerX, centerY)`, staying synchronized with `subFacility.exteriorWidthM/DepthM`
 * and the interior blueprint footprint (`model3D.footprintWidthM/DepthM`).
 */
export function computeBuildingExteriorRect(params: {
  centerX: number;
  centerY: number;
  subFacility: SubFacility;
  model3D?: EntityMap3DBuildingModel | null;
  ppm?: number;
}): BuildingExteriorRect {
  const ppm = Math.max(2, params.ppm ?? DEFAULT_EXTERIOR_SITE_PPM);
  const widthM =
    typeof params.subFacility.exteriorWidthM === 'number' && params.subFacility.exteriorWidthM > 0
      ? params.subFacility.exteriorWidthM
      : params.model3D?.footprintWidthM && params.model3D.footprintWidthM > 0
      ? params.model3D.footprintWidthM
      : 28;
  const depthM =
    typeof params.subFacility.exteriorDepthM === 'number' && params.subFacility.exteriorDepthM > 0
      ? params.subFacility.exteriorDepthM
      : params.model3D?.footprintDepthM && params.model3D.footprintDepthM > 0
      ? params.model3D.footprintDepthM
      : 18;

  const width = Math.max(66, Math.min(340, Math.round(widthM * ppm)));
  const height = Math.max(48, Math.min(260, Math.round(depthM * ppm)));

  return {
    x: Math.round(params.centerX - width / 2),
    y: Math.round(params.centerY - height / 2),
    width,
    height,
    widthM: Math.round(widthM * 10) / 10,
    depthM: Math.round(depthM * 10) / 10,
  };
}

export interface ExteriorDragBox {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  widthM: number;
  depthM: number;
}

/**
 * Normalizes a drag-to-draw rectangle on the Exterior Master Plan canvas into snapped pixel
 * geometry and real-world metric dimensions.
 */
export function normalizeExteriorDragBox(
  start: Point,
  end: Point,
  ppm: number = DEFAULT_EXTERIOR_SITE_PPM,
  minPx = 30
): ExteriorDragBox {
  const snap = (v: number) => Math.round(v / 5) * 5;
  const x0 = snap(Math.min(start.x, end.x));
  const y0 = snap(Math.min(start.y, end.y));
  const x1 = snap(Math.max(start.x, end.x));
  const y1 = snap(Math.max(start.y, end.y));
  const width = Math.max(minPx, x1 - x0);
  const height = Math.max(minPx, y1 - y0);
  const safePpm = Math.max(2, ppm || DEFAULT_EXTERIOR_SITE_PPM);
  return {
    x: x0,
    y: y0,
    width,
    height,
    centerX: Math.round(x0 + width / 2),
    centerY: Math.round(y0 + height / 2),
    widthM: Math.round((width / safePpm) * 10) / 10,
    depthM: Math.round((height / safePpm) * 10) / 10,
  };
}

/**
 * Sorts exterior site elements in clean architectural painter's order (perimeter at bottom,
 * landscaping/roads/parking in the middle, gates/manholes/poles on top).
 */
export function sortExteriorElementsForRender(
  elements: readonly ExteriorSiteElement[]
): ExteriorSiteElement[] {
  const rank: Record<ExteriorSiteElementKind, number> = {
    perimeter: 0,
    green_zone: 1,
    parking: 2,
    road: 3,
    gate: 4,
    manhole: 5,
    pole: 6,
  };
  return [...elements].sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3));
}
