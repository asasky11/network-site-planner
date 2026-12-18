import {
  BuildingSymbol,
  BuildingSymbolType,
  StairMaterialFinish,
  StairPathDirection,
  StairRailingStyle,
  StairTravelDirection,
} from '../types/network';

export type StairSymbolType =
  | 'staircase'
  | 'staircase_l'
  | 'staircase_u'
  | 'staircase_three_flight'
  | 'staircase_winder_u'
  | 'staircase_curved'
  | 'stairwell'
  | 'spiral_staircase';

export const STAIR_SYMBOL_TYPES: readonly StairSymbolType[] = [
  'staircase',
  'staircase_l',
  'staircase_u',
  'staircase_three_flight',
  'staircase_winder_u',
  'staircase_curved',
  'stairwell',
  'spiral_staircase',
];

export function isStairSymbolType(type: BuildingSymbolType): type is StairSymbolType {
  return (
    type === 'staircase' ||
    type === 'staircase_l' ||
    type === 'staircase_u' ||
    type === 'staircase_three_flight' ||
    type === 'staircase_winder_u' ||
    type === 'staircase_curved' ||
    type === 'stairwell' ||
    type === 'spiral_staircase'
  );
}

/**
 * Returns true for vertical circulation shafts/cores (elevators and all 8 staircase types)
 * that physically connect floors up and down across multi-story buildings.
 */
export function isVerticalCoreSymbolType(type: BuildingSymbolType): boolean {
  return type === 'elevator' || isStairSymbolType(type);
}

/**
 * Resolves the canonical vertical circulation direction on a specific floor index (0 = lowest, N-1 = top)
 * within an N-story building:
 * - Single-story building (N <= 1): 'up'
 * - Lowest floor (0): 'up' (صعود للأدوار العليا)
 * - Middle floors (0 < idx < N-1): 'both' (صعود ونزول ⇅)
 * - Top floor (N-1): 'down' (نزول للأدوار السفلى)
 */
export function resolveVerticalCoreTravelDirection(
  floorIndex: number,
  totalFloors: number
): StairTravelDirection {
  if (totalFloors <= 1) return 'up';
  if (floorIndex <= 0) return 'up';
  if (floorIndex >= totalFloors - 1) return 'down';
  return 'both';
}

export const STAIR_TYPE_OPTIONS_AR: ReadonlyArray<{
  symbolType: StairSymbolType;
  labelAr: string;
  shortAr: string;
  descriptionAr: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultSteps: number;
  supportsTurn: boolean;
  supportsCoreShaft?: boolean;
}> = [
  {
    symbolType: 'staircase',
    labelAr: 'درج مستقيم',
    shortAr: 'مستقيم',
    descriptionAr: 'مسار صعود واحد مستقيم ببلاطة مائلة نظيفة',
    defaultWidth: 108,
    defaultHeight: 54,
    defaultSteps: 12,
    supportsTurn: false,
  },
  {
    symbolType: 'staircase_l',
    labelAr: 'درج زاوية L',
    shortAr: 'زاوية L',
    descriptionAr: 'قلبتان بزاوية 90° مع بسطة زاوية (يدعم قلب خرساني/مصعد)',
    defaultWidth: 96,
    defaultHeight: 96,
    defaultSteps: 14,
    supportsTurn: true,
    supportsCoreShaft: true,
  },
  {
    symbolType: 'staircase_u',
    labelAr: 'درج مزدوج U',
    shortAr: 'مزدوج U',
    descriptionAr: 'قلبتان متوازيتان متعاكستان مع بسطة استراحة وسطية',
    defaultWidth: 112,
    defaultHeight: 86,
    defaultSteps: 14,
    supportsTurn: true,
    supportsCoreShaft: true,
  },
  {
    symbolType: 'staircase_three_flight',
    labelAr: 'درج 3 قلبات',
    shortAr: '3 قلبات',
    descriptionAr: 'ثلاث قلبات مفتوحة تلتف حول بئر مركزي أو مصعد',
    defaultWidth: 118,
    defaultHeight: 104,
    defaultSteps: 16,
    supportsTurn: true,
    supportsCoreShaft: true,
  },
  {
    symbolType: 'staircase_winder_u',
    labelAr: 'درج مروحي 180°',
    shortAr: 'مروحي 180°',
    descriptionAr: 'درج مزدوج بالتفاف مروحي متصل بدون بسطة لتوفير المساحة',
    defaultWidth: 106,
    defaultHeight: 88,
    defaultSteps: 16,
    supportsTurn: true,
  },
  {
    symbolType: 'staircase_curved',
    labelAr: 'درج مقوّس حر',
    shortAr: 'مقوّس حر',
    descriptionAr: 'درج معماري مقوّس انسيابي بدون عمود مركزي للصالات والبهو',
    defaultWidth: 102,
    defaultHeight: 96,
    defaultSteps: 15,
    supportsTurn: true,
  },
  {
    symbolType: 'stairwell',
    labelAr: 'بيت الدرج',
    shortAr: 'بيت درج',
    descriptionAr: 'بئر درج خرساني مغلق بجدران وباب طوارئ ولوحة EXIT',
    defaultWidth: 122,
    defaultHeight: 94,
    defaultSteps: 14,
    supportsTurn: true,
  },
  {
    symbolType: 'spiral_staircase',
    labelAr: 'درج حلزوني',
    shortAr: 'حلزوني',
    descriptionAr: 'مسار دائري حلزوني ملتف حول عمود مركزي أسطواني',
    defaultWidth: 78,
    defaultHeight: 78,
    defaultSteps: 14,
    supportsTurn: true,
  },
];

export const STAIR_MATERIAL_OPTIONS_AR: ReadonlyArray<{
  id: StairMaterialFinish;
  labelAr: string;
  treadLight: string;
  treadAlt: string;
  riserLight: string;
  riserDark: string;
  soffitFill: string;
  stroke: string;
  nosingColor: string;
}> = [
  {
    id: 'concrete_modern',
    labelAr: 'خرسانة معمارية بيضاء',
    treadLight: '#ffffff',
    treadAlt: '#f4f6f8',
    riserLight: '#e2e8f0',
    riserDark: '#cbd5e1',
    soffitFill: '#cbd5e1',
    stroke: '#64748b',
    nosingColor: '#94a3b8',
  },
  {
    id: 'marble_glass',
    labelAr: 'رخام وترافرتين حديث',
    treadLight: '#faf6ef',
    treadAlt: '#f1e9dc',
    riserLight: '#dcd3c5',
    riserDark: '#b8aea0',
    soffitFill: '#cbd5e1',
    stroke: '#475569',
    nosingColor: '#78716c',
  },
  {
    id: 'oak_steel',
    labelAr: 'خشب بلوط وفولاذ',
    treadLight: '#e8cfa9',
    treadAlt: '#dcc095',
    riserLight: '#b99364',
    riserDark: '#8c6941',
    soffitFill: '#334155',
    stroke: '#1e293b',
    nosingColor: '#451a03',
  },
  {
    id: 'industrial_steel',
    labelAr: 'خرسانة وفولاذ طوارئ',
    treadLight: '#e2e8f0',
    treadAlt: '#cbd5e1',
    riserLight: '#94a3b8',
    riserDark: '#64748b',
    soffitFill: '#64748b',
    stroke: '#334155',
    nosingColor: '#475569',
  },
];

export const STAIR_RAILING_OPTIONS_AR: ReadonlyArray<{
  id: StairRailingStyle;
  labelAr: string;
}> = [
  { id: 'glass', labelAr: 'زجاج مقسّى' },
  { id: 'pickets', labelAr: 'قضبان معدنية' },
  { id: 'solid_wall', labelAr: 'حائط خرساني' },
  { id: 'none', labelAr: 'بدون درابزين' },
];

export const STAIR_DIRECTION_PRESETS_AR: ReadonlyArray<{
  deg: number;
  labelAr: string;
  arrow: string;
}> = [
  { deg: 0, labelAr: 'يمين', arrow: '→' },
  { deg: 45, labelAr: 'أسفل يمين', arrow: '↘' },
  { deg: 90, labelAr: 'أسفل', arrow: '↓' },
  { deg: 135, labelAr: 'أسفل يسار', arrow: '↙' },
  { deg: 180, labelAr: 'يسار', arrow: '←' },
  { deg: 225, labelAr: 'أعلى يسار', arrow: '↖' },
  { deg: 270, labelAr: 'أعلى', arrow: '↑' },
  { deg: 315, labelAr: 'أعلى يمين', arrow: '↗' },
];

export function getStairFloorsSpan(sym: Pick<BuildingSymbol, 'stairFloorsSpan'>): number {
  const raw = sym.stairFloorsSpan;
  if (raw == null || !Number.isFinite(raw)) return 1;
  return Math.max(1, Math.min(20, Math.round(raw)));
}

export function getStairTurnDirection(
  sym: Pick<BuildingSymbol, 'stairTurnDirection'>
): StairPathDirection {
  return sym.stairTurnDirection === 'ccw' ? 'ccw' : 'cw';
}

export function getStairTravelDirection(
  sym: Pick<BuildingSymbol, 'stairTravelDirection'>
): StairTravelDirection {
  if (sym.stairTravelDirection === 'down' || sym.stairTravelDirection === 'both') {
    return sym.stairTravelDirection;
  }
  return 'up';
}

export function isStairEnclosed(
  sym: Pick<BuildingSymbol, 'symbolType' | 'hasStairwellWalls'>
): boolean {
  return sym.symbolType === 'stairwell' || Boolean(sym.hasStairwellWalls);
}

export function getStairMaterialFinish(
  sym: Pick<BuildingSymbol, 'symbolType' | 'stairMaterial'>
): StairMaterialFinish {
  if (sym.stairMaterial) return sym.stairMaterial;
  if (sym.symbolType === 'stairwell') return 'industrial_steel';
  if (sym.symbolType === 'spiral_staircase') return 'oak_steel';
  return 'concrete_modern';
}

export function getStairMaterialSpec(
  sym: Pick<BuildingSymbol, 'symbolType' | 'stairMaterial'>
) {
  const id = getStairMaterialFinish(sym);
  return STAIR_MATERIAL_OPTIONS_AR.find((m) => m.id === id) ?? STAIR_MATERIAL_OPTIONS_AR[0];
}

export function getStairRailingStyle(
  sym: Pick<BuildingSymbol, 'symbolType' | 'stairRailingStyle'>
): StairRailingStyle {
  if (sym.stairRailingStyle) return sym.stairRailingStyle;
  if (sym.symbolType === 'stairwell') return 'pickets';
  return 'glass';
}

export function getStairStepCount(
  sym: Pick<BuildingSymbol, 'symbolType' | 'stairStepCount'>
): number {
  const opt = STAIR_TYPE_OPTIONS_AR.find((o) => o.symbolType === sym.symbolType);
  const fallback = opt?.defaultSteps ?? 12;
  if (sym.stairStepCount == null || !Number.isFinite(sym.stairStepCount)) {
    return fallback;
  }
  return Math.max(6, Math.min(28, Math.round(sym.stairStepCount)));
}

export interface StaircaseDesignSpecs {
  stepsPerFloor: number;
  floorHeightM: number;
  riserHeightCm: number;
  treadDepthCm: number;
  blondelValueCm: number;
  blondelStatus: 'optimal' | 'steep' | 'shallow';
  slopeDeg: number;
  flightWidthM: number;
  totalRunMeters: number;
  footprintAreaM2: number;
  engineeringTipAr: string;
}

/**
 * Computes real architectural stair design specifications (Blondel rule 2R + T = 60..65 cm,
 * riser height, tread depth, slope angle, flight width & engineering recommendation).
 */
export function computeStaircaseDesignSpecs(
  sym: Pick<
    BuildingSymbol,
    'symbolType' | 'width' | 'height' | 'stairStepCount' | 'hasStairwellWalls'
  >,
  pixelsPerMeter: number,
  floorHeightMeters = 3.2
): StaircaseDesignSpecs {
  const ppm = Math.max(5, pixelsPerMeter || 25);
  const floorH = Math.max(2.4, Math.min(6.0, floorHeightMeters || 3.2));
  const steps = getStairStepCount(sym);
  const wM = Math.max(0.6, (sym.width || 96) / ppm);
  const hM = Math.max(0.6, (sym.height || 64) / ppm);
  const enclosed = isStairEnclosed(sym);
  const wallDeductM = enclosed ? 0.3 : 0;
  const iwM = Math.max(0.8, wM - wallDeductM);
  const ihM = Math.max(0.8, hM - wallDeductM);

  let totalRunMeters = iwM;
  let flightWidthM = ihM;

  switch (sym.symbolType) {
    case 'staircase':
      totalRunMeters = iwM;
      flightWidthM = ihM;
      break;
    case 'staircase_l': {
      const bandM = Math.min(iwM, ihM) * 0.42;
      flightWidthM = Math.max(0.85, bandM);
      totalRunMeters = Math.max(1.2, (iwM - bandM) + (ihM - bandM));
      break;
    }
    case 'staircase_u':
    case 'stairwell': {
      const landM = Math.max(0.9, iwM * 0.28);
      flightWidthM = Math.max(0.85, (ihM - 0.15) / 2);
      totalRunMeters = Math.max(1.4, (iwM - landM) * 2);
      break;
    }
    case 'staircase_three_flight': {
      const bandM = Math.min(iwM, ihM) * 0.3;
      flightWidthM = Math.max(0.85, bandM);
      totalRunMeters = Math.max(1.8, (iwM - bandM) * 2 + (ihM - bandM * 2));
      break;
    }
    case 'staircase_winder_u': {
      flightWidthM = Math.max(0.85, (ihM - 0.12) / 2);
      const straightRun = Math.max(0.5, iwM - flightWidthM);
      const curveRun = Math.PI * (flightWidthM * 0.65);
      totalRunMeters = straightRun * 2 + curveRun;
      break;
    }
    case 'staircase_curved': {
      const outerR = Math.min(iwM, ihM) * 0.5;
      const innerR = outerR * 0.42;
      flightWidthM = Math.max(0.85, outerR - innerR);
      const walkLineR = innerR + flightWidthM * 0.55;
      totalRunMeters = (Math.PI * 1.1) * walkLineR;
      break;
    }
    case 'spiral_staircase': {
      const outerR = Math.min(iwM, ihM) * 0.5;
      const poleR = outerR * 0.18;
      flightWidthM = Math.max(0.7, outerR - poleR);
      const walkLineR = poleR + flightWidthM * 0.65;
      totalRunMeters = ((315 * Math.PI) / 180) * walkLineR;
      break;
    }
    default:
      totalRunMeters = iwM;
      flightWidthM = ihM;
      break;
  }

  const riserHeightCm = Number(((floorH * 100) / steps).toFixed(1));
  const treadDepthCm = Number(((totalRunMeters * 100) / Math.max(1, steps - 1)).toFixed(1));
  const blondelValueCm = Number((2 * riserHeightCm + treadDepthCm).toFixed(1));
  const slopeDeg = Number(
    ((Math.atan2(riserHeightCm, Math.max(8, treadDepthCm)) * 180) / Math.PI).toFixed(1)
  );

  let blondelStatus: 'optimal' | 'steep' | 'shallow' = 'optimal';
  let engineeringTipAr = 'مطابق لمعادلة بلونديل المعمارية (2R + T بين 60–65 سم) ومريح للاستخدام اليومي.';

  if (riserHeightCm > 19 || treadDepthCm < 24 || blondelValueCm < 58) {
    blondelStatus = 'steep';
    engineeringTipAr =
      riserHeightCm > 19
        ? `القائمة (${riserHeightCm} سم) مرتفعة — يُنصح بزيادة عدد الدرجات إلى ${Math.ceil((floorH * 100) / 17.5)} درجة.`
        : `النائمة (${treadDepthCm} سم) ضيقة — يُنصح بزيادة طول مساحة الدرج أو اختيار شكل U / ثلاث قلبات.`;
  } else if (riserHeightCm < 14 || blondelValueCm > 67) {
    blondelStatus = 'shallow';
    engineeringTipAr = `الدرج ممدود (2R+T = ${blondelValueCm} سم) — يمكن تقليل عدد الدرجات أو تقليص الطول لتوفير المساحة.`;
  }

  return {
    stepsPerFloor: steps,
    floorHeightM: floorH,
    riserHeightCm,
    treadDepthCm,
    blondelValueCm,
    blondelStatus,
    slopeDeg,
    flightWidthM: Number(flightWidthM.toFixed(2)),
    totalRunMeters: Number(totalRunMeters.toFixed(2)),
    footprintAreaM2: Number((wM * hM).toFixed(2)),
    engineeringTipAr,
  };
}

export function formatStairSpanBadge(
  floorsSpan: number,
  travel: StairTravelDirection = 'up'
): string {
  const safeSpan = Math.max(1, Math.min(20, Math.round(floorsSpan || 1)));
  const arrow = travel === 'down' ? '↓' : travel === 'both' ? '⇅' : '↑';
  if (safeSpan === 1) return `${arrow} طابق`;
  if (safeSpan === 2) return `${arrow} طابقين`;
  return `${arrow} ${safeSpan} طوابق`;
}

export function formatStairClimbTargetSummary(
  currentFloorNumber: number,
  floorsSpan: number,
  travel: StairTravelDirection = 'up'
): string {
  const safeSpan = Math.max(1, Math.min(20, Math.round(floorsSpan || 1)));
  const baseFloor = Math.max(1, Math.round(currentFloorNumber || 1));
  const floorLabel = (n: number) =>
    n <= 1 ? 'الدور الأرضي' : n === 2 ? 'الدور الأول' : n === 3 ? 'الدور الثاني' : `الدور ${n - 1}`;
  if (travel === 'down') {
    const dest = Math.max(1, baseFloor - safeSpan);
    return `ينزل ${safeSpan === 1 ? 'طابق واحد' : safeSpan === 2 ? 'طابقين' : `${safeSpan} طوابق`} (إلى ${floorLabel(dest)})`;
  }
  const dest = baseFloor + safeSpan;
  const verb = travel === 'both' ? 'يخدم صعوداً ونزولاً' : 'يصعد';
  return `${verb} ${safeSpan === 1 ? 'طابق واحد' : safeSpan === 2 ? 'طابقين' : `${safeSpan} طوابق`} (من ${floorLabel(baseFloor)} إلى ${floorLabel(dest)})`;
}
