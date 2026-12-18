import {
  BuildingSymbol,
  GypsumDividerShape,
  GypsumDoorMode,
  GypsumPartitionLayout,
  GypsumPartitionStyle,
  Point,
  RoomDoorSide,
} from '../types/network';

export interface GypsumWallSegmentLocal {
  /** Center-line endpoints in symbol-local coordinates (origin at symbol center) */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Wall visual thickness in px */
  thickness: number;
}

export interface GypsumWorkZoneBadge {
  /** Local coordinates inside symbol bounds */
  x: number;
  y: number;
  width: number;
  height: number;
  labelAr: string;
  index: number;
}

export interface ResolvedGypsumConfig {
  layout: GypsumPartitionLayout;
  style: GypsumPartitionStyle;
  doorMode: GypsumDoorMode;
  doorSide: RoomDoorSide;
  doorSwing: 'inward' | 'outward';
  dividerShape: GypsumDividerShape;
  workZonesCount: number;
}

export const GYPSUM_DIVIDER_SHAPE_META: Record<
  GypsumDividerShape,
  { labelAr: string; shortAr: string; defaultZones: number; descAr: string }
> = {
  straight: {
    labelAr: 'ساتر مستقيم (منطقتان)',
    shortAr: 'مستقيم',
    defaultZones: 2,
    descAr: 'حاجز جبسي مستقيم يفصل المساحة إلى منطقتي عمل',
  },
  l_shape: {
    labelAr: 'حاجز زاوية L',
    shortAr: 'زاوية L',
    defaultZones: 2,
    descAr: 'ساتر بزاوية قائمة لفصل ركن عمل مستقل',
  },
  t_shape: {
    labelAr: 'حاجز حرف T (3 مناطق)',
    shortAr: 'حرف T',
    defaultZones: 3,
    descAr: 'ساتر ثلاثي الأذرع يفصل المساحة إلى 3 مناطق عمل',
  },
  cross: {
    labelAr: 'حاجز صليبي + (4 مناطق)',
    shortAr: 'صليبي +',
    defaultZones: 4,
    descAr: 'حاجز متقاطع يقسم المساحة إلى 4 مناطق عمل مستقلة',
  },
  bays: {
    labelAr: 'فواصل عدة مناطق عمل',
    shortAr: 'عدة مناطق',
    defaultZones: 3,
    descAr: 'ساتر رئيسي مع قواطع فرعية لتقسيم الصالة إلى 2–6 مناطق عمل',
  },
};

export const GYPSUM_DOOR_MODE_META: Record<
  GypsumDoorMode,
  { labelAr: string; shortAr: string; descAr: string }
> = {
  none: {
    labelAr: 'غرفة بدون باب (مغلقة)',
    shortAr: 'بدون باب',
    descAr: '4 جدران جبس بورد كاملة بدون باب مدمج (يمكنك إضافة أي باب من المكتبة لاحقاً)',
  },
  open_entry: {
    labelAr: 'فتحة دخول بدون باب',
    shortAr: 'فتحة مفتوحة',
    descAr: 'غرفة جبس بورد بمدخل مفتوح بدون ضلفة باب',
  },
  door: {
    labelAr: 'غرفة بباب مدمج',
    shortAr: 'بباب مدمج',
    descAr: 'غرفة جبس بورد بمدخل وباب مدمج مع قوس فتح',
  },
};

/**
 * Resolves normalized Gypsum Board configuration with full backward compatibility
 * for existing saved gypsum symbols.
 */
export function resolveGypsumConfig(sym: Pick<
  BuildingSymbol,
  | 'width'
  | 'height'
  | 'gypsumLayout'
  | 'gypsumStyle'
  | 'gypsumDoorMode'
  | 'gypsumDividerShape'
  | 'gypsumWorkZonesCount'
  | 'restroomDoorSide'
  | 'restroomDoorSwing'
>): ResolvedGypsumConfig {
  const layout: GypsumPartitionLayout =
    sym.gypsumLayout ?? (sym.width >= 46 && sym.height >= 42 ? 'enclosure' : 'wall');
  const style: GypsumPartitionStyle = sym.gypsumStyle ?? 'full_height';
  const doorMode: GypsumDoorMode = sym.gypsumDoorMode ?? 'door';
  const doorSide: RoomDoorSide = sym.restroomDoorSide ?? 'bottom';
  const doorSwing: 'inward' | 'outward' = sym.restroomDoorSwing ?? 'inward';
  const dividerShape: GypsumDividerShape = sym.gypsumDividerShape ?? 'bays';
  const defaultZones = GYPSUM_DIVIDER_SHAPE_META[dividerShape]?.defaultZones ?? 3;
  const rawZones = sym.gypsumWorkZonesCount ?? defaultZones;
  const workZonesCount =
    dividerShape === 'bays'
      ? Math.max(2, Math.min(6, Math.round(rawZones)))
      : defaultZones;

  return {
    layout,
    style,
    doorMode,
    doorSide,
    doorSwing,
    dividerShape,
    workZonesCount,
  };
}

/**
 * Computes exact local-space wall segments and workzone label regions for a
 * 'divider_screen' gypsum partition (straight, L-shape, T-shape, Cross +, or multi-bay bays).
 * Shared identically across 2D Konva, 2D Print/PDF, Wall Snapping, and 2.5D Isometric!
 */
export function buildGypsumDividerGeometry(
  width: number,
  height: number,
  dividerShape: GypsumDividerShape,
  workZonesCount: number
): {
  segments: GypsumWallSegmentLocal[];
  posts: Array<{ x: number; y: number }>;
  zones: GypsumWorkZoneBadge[];
  thickness: number;
} {
  const w = Math.max(28, width);
  const h = Math.max(14, height);
  const hw = w / 2;
  const hh = h / 2;
  const t = Math.max(4, Math.min(7, Math.min(w, h) * 0.085));
  const ht = t / 2;

  const segments: GypsumWallSegmentLocal[] = [];
  const posts: Array<{ x: number; y: number }> = [];
  const zones: GypsumWorkZoneBadge[] = [];

  if (dividerShape === 'straight') {
    const segT = Math.max(4.5, Math.min(10, h * 0.45));
    segments.push({ x1: -hw, y1: 0, x2: hw, y2: 0, thickness: segT });
    posts.push({ x: -hw + segT / 2, y: 0 }, { x: hw - segT / 2, y: 0 });
    if (h >= 34) {
      zones.push(
        { x: -hw, y: -hh, width: w, height: hh - segT / 2, labelAr: 'منطقة عمل 1', index: 1 },
        { x: -hw, y: segT / 2, width: w, height: hh - segT / 2, labelAr: 'منطقة عمل 2', index: 2 }
      );
    }
    return { segments, posts, zones, thickness: segT };
  }

  if (dividerShape === 'l_shape') {
    // Top horizontal spine + right vertical return wing (clean corner booth)
    segments.push(
      { x1: -hw, y1: -hh + ht, x2: hw, y2: -hh + ht, thickness: t },
      { x1: hw - ht, y1: -hh + ht, x2: hw - ht, y2: hh, thickness: t }
    );
    posts.push(
      { x: -hw + ht, y: -hh + ht },
      { x: hw - ht, y: -hh + ht },
      { x: hw - ht, y: hh - ht }
    );
    zones.push({
      x: -hw + 4,
      y: -hh + t + 2,
      width: Math.max(18, w - t - 8),
      height: Math.max(16, h - t - 6),
      labelAr: 'منطقة عمل 1',
      index: 1,
    });
    return { segments, posts, zones, thickness: t };
  }

  if (dividerShape === 't_shape') {
    // Top horizontal spine + center vertical divider creating 2 lower bays + 1 upper side (3 zones)
    segments.push(
      { x1: -hw, y1: -hh + ht, x2: hw, y2: -hh + ht, thickness: t },
      { x1: 0, y1: -hh + ht, x2: 0, y2: hh, thickness: t }
    );
    posts.push(
      { x: -hw + ht, y: -hh + ht },
      { x: 0, y: -hh + ht },
      { x: hw - ht, y: -hh + ht },
      { x: 0, y: hh - ht }
    );
    const bayW = Math.max(14, hw - ht - 2);
    const bayH = Math.max(14, h - t - 4);
    zones.push(
      { x: ht + 1, y: -hh + t + 2, width: bayW, height: bayH, labelAr: 'منطقة 1', index: 1 },
      { x: -hw + 1, y: -hh + t + 2, width: bayW, height: bayH, labelAr: 'منطقة 2', index: 2 }
    );
    return { segments, posts, zones, thickness: t };
  }

  if (dividerShape === 'cross') {
    // Full '+' cross screen dividing space into 4 distinct workstation quadrants
    segments.push(
      { x1: -hw, y1: 0, x2: hw, y2: 0, thickness: t },
      { x1: 0, y1: -hh, x2: 0, y2: hh, thickness: t }
    );
    posts.push(
      { x: -hw + ht, y: 0 },
      { x: hw - ht, y: 0 },
      { x: 0, y: -hh + ht },
      { x: 0, y: hh - ht },
      { x: 0, y: 0 }
    );
    const qw = Math.max(12, hw - ht - 2);
    const qh = Math.max(12, hh - ht - 2);
    zones.push(
      { x: ht + 1, y: -hh + 1, width: qw, height: qh, labelAr: 'منطقة 1', index: 1 },
      { x: -hw + 1, y: -hh + 1, width: qw, height: qh, labelAr: 'منطقة 2', index: 2 },
      { x: ht + 1, y: ht + 1, width: qw, height: qh, labelAr: 'منطقة 3', index: 3 },
      { x: -hw + 1, y: ht + 1, width: qw, height: qh, labelAr: 'منطقة 4', index: 4 }
    );
    return { segments, posts, zones, thickness: t };
  }

  // 'bays': Horizontal rear spine + (count + 1) perpendicular divider wings forming N organized work bays
  const count = Math.max(2, Math.min(6, Math.round(workZonesCount || 3)));
  segments.push({ x1: -hw, y1: -hh + ht, x2: hw, y2: -hh + ht, thickness: t });

  const baySpan = w / count;
  for (let i = 0; i <= count; i += 1) {
    const rawX = -hw + i * baySpan;
    const cx = i === 0 ? -hw + ht : i === count ? hw - ht : rawX;
    segments.push({ x1: cx, y1: -hh + ht, x2: cx, y2: hh, thickness: t });
    posts.push({ x: cx, y: -hh + ht }, { x: cx, y: hh - ht });
  }

  // Number bays right-to-left (Arabic RTL natural order: منطقة 1 on the right)
  for (let i = 0; i < count; i += 1) {
    const leftX = -hw + i * baySpan + ht + 1;
    const zoneW = Math.max(10, baySpan - t - 2);
    const rtlIndex = count - i;
    zones.push({
      x: leftX,
      y: -hh + t + 2,
      width: zoneW,
      height: Math.max(12, h - t - 4),
      labelAr: `منطقة ${rtlIndex}`,
      index: rtlIndex,
    });
  }

  return { segments, posts, zones, thickness: t };
}

/**
 * Checks whether a world-space point (px, py) lies inside an enclosed gypsum room symbol
 * (accounting for rotation), so network points inside gypsum rooms are properly counted!
 */
export function isPointInsideGypsumEnclosure(
  px: number,
  py: number,
  sym: BuildingSymbol,
  tolerancePx = 6
): boolean {
  if (sym.symbolType !== 'gypsum_partition') return false;
  const cfg = resolveGypsumConfig(sym);
  if (cfg.layout !== 'enclosure') return false;
  const rad = -(((sym.rotationDeg ?? 0) * Math.PI) / 180);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - sym.x;
  const dy = py - sym.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return (
    Math.abs(lx) <= sym.width / 2 + tolerancePx &&
    Math.abs(ly) <= sym.height / 2 + tolerancePx
  );
}

/**
 * Converts a local-space gypsum segment to world-space coordinates for wall snapping.
 */
export function transformGypsumPointToWorld(
  lx: number,
  ly: number,
  sym: Pick<BuildingSymbol, 'x' | 'y' | 'rotationDeg'>
): Point {
  const rad = ((sym.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: sym.x + lx * cos - ly * sin,
    y: sym.y + lx * sin + ly * cos,
  };
}
