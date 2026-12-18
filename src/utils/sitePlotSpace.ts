import type {
  BuildingFootprint,
  BuildingOpenSpaceConfig,
  OpenSpaceKind,
  OpenSpacePlacement,
} from '../types/network';

export const DEFAULT_PARKING_STALL_WIDTH_M = 2.5;
export const DEFAULT_PARKING_STALL_LENGTH_M = 5.0;
export const DEFAULT_DRIVE_AISLE_M = 5.5;
export const MAX_OPEN_SPACE_SETBACK_M = 180;

export type OpenSpaceSide = 'front' | 'back' | 'right' | 'left';

export interface OpenSpaceKindVisualMeta {
  kind: OpenSpaceKind;
  labelAr: string;
  shortLabelAr: string;
  fillColor: string;
  borderColor: string;
  accentColor: string;
  stripeColor: string;
  badgeBg: string;
  badgeBorder: string;
  iconText: string;
}

export const OPEN_SPACE_KIND_META: Record<OpenSpaceKind, OpenSpaceKindVisualMeta> = {
  parking: {
    kind: 'parking',
    labelAr: 'مواقف سيارات',
    shortLabelAr: 'مواقف',
    fillColor: '#dbe2ea',
    borderColor: '#334155',
    accentColor: '#0284c7',
    stripeColor: '#ffffff',
    badgeBg: '#0f172a',
    badgeBorder: '#38bdf8',
    iconText: '🅿️',
  },
  yard: {
    kind: 'yard',
    labelAr: 'ساحة خارجية وممرات',
    shortLabelAr: 'ساحة',
    fillColor: '#e7e5e4',
    borderColor: '#57534e',
    accentColor: '#78716c',
    stripeColor: '#fafaf9',
    badgeBg: '#292524',
    badgeBorder: '#a8a29e',
    iconText: '🏛️',
  },
  garden: {
    kind: 'garden',
    labelAr: 'مسطحات خضراء وحدائق',
    shortLabelAr: 'حدائق',
    fillColor: '#dcfce7',
    borderColor: '#15803d',
    accentColor: '#16a34a',
    stripeColor: '#bbf7d0',
    badgeBg: '#14532d',
    badgeBorder: '#4ade80',
    iconText: '🌿',
  },
  loading: {
    kind: 'loading',
    labelAr: 'منطقة تحميل وخدمات',
    shortLabelAr: 'تحميل',
    fillColor: '#fef3c7',
    borderColor: '#b45309',
    accentColor: '#d97706',
    stripeColor: '#fde68a',
    badgeBg: '#78350f',
    badgeBorder: '#fbbf24',
    iconText: '🚛',
  },
};

export const OPEN_SPACE_PLACEMENT_LABELS: Record<OpenSpacePlacement, string> = {
  front: 'أمام المبنى (واجهة ومواقف)',
  surrounding: 'محيط بالمبنى (4 جهات)',
  back: 'خلف المبنى',
  right: 'يمين المبنى',
  left: 'يسار المبنى',
};

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OpenSpaceZoneRect extends RectBox {
  side: OpenSpaceSide;
  depthM: number;
  spanM: number;
  areaM2: number;
}

export interface ParkingStallRect extends RectBox {
  side: OpenSpaceSide;
  orientation: 'vertical' | 'horizontal';
  bayIndex: number;
  parallel?: boolean;
}

export interface OpenSpaceDriveLane {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  side: OpenSpaceSide;
}

export interface ResolvedSiteOpenSpaceGeometry {
  config: BuildingOpenSpaceConfig;
  kindMeta: OpenSpaceKindVisualMeta;
  setbacksM: { front: number; back: number; right: number; left: number };
  setbacksPx: { front: number; back: number; right: number; left: number };
  buildingRect: RectBox;
  totalPlotRect: RectBox;
  buildingWidthM: number;
  buildingHeightM: number;
  totalPlotWidthM: number;
  totalPlotHeightM: number;
  buildingAreaM2: number;
  openSpaceAreaM2: number;
  totalPlotAreaM2: number;
  buildingCoveragePercent: number;
  openSpacePercent: number;
  zones: OpenSpaceZoneRect[];
  primaryZone: OpenSpaceZoneRect | null;
  stalls: ParkingStallRect[];
  driveLanes: OpenSpaceDriveLane[];
  computedParkingSpots: number;
  parkingSpotsCount: number;
  badgeTitle: string;
  plotSummaryLabel: string;
}

function clampSetbackMeters(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(MAX_OPEN_SPACE_SETBACK_M, Math.round(n * 10) / 10));
}

function computePolygonAreaPx2(points: ReadonlyArray<{ x: number; y: number }>): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    sum += curr.x * next.y - next.x * curr.y;
  }
  return Math.abs(sum) / 2;
}

export function createDefaultOpenSpaceConfig(
  overrides?: Partial<BuildingOpenSpaceConfig>
): BuildingOpenSpaceConfig {
  return {
    enabled: true,
    kind: 'parking',
    placement: 'front',
    frontMeters: 12,
    backMeters: 4,
    rightMeters: 5,
    leftMeters: 5,
    parkingStallWidthM: DEFAULT_PARKING_STALL_WIDTH_M,
    parkingStallLengthM: DEFAULT_PARKING_STALL_LENGTH_M,
    manualParkingSpots: null,
    ...overrides,
  };
}

export function normalizeOpenSpaceConfig(
  cfg?: BuildingOpenSpaceConfig | null
): BuildingOpenSpaceConfig | null {
  if (!cfg) return null;
  const kind: OpenSpaceKind =
    cfg.kind === 'yard' || cfg.kind === 'garden' || cfg.kind === 'loading'
      ? cfg.kind
      : 'parking';
  const placement: OpenSpacePlacement =
    cfg.placement === 'back' ||
    cfg.placement === 'right' ||
    cfg.placement === 'left' ||
    cfg.placement === 'surrounding'
      ? cfg.placement
      : 'front';
  const stallW = Number(cfg.parkingStallWidthM);
  const stallL = Number(cfg.parkingStallLengthM);
  const manual =
    cfg.manualParkingSpots != null && Number.isFinite(Number(cfg.manualParkingSpots))
      ? Math.max(0, Math.round(Number(cfg.manualParkingSpots)))
      : null;

  return {
    enabled: Boolean(cfg.enabled),
    kind,
    ...(cfg.label ? { label: cfg.label.trim() } : {}),
    placement,
    frontMeters: clampSetbackMeters(cfg.frontMeters, 12),
    backMeters: clampSetbackMeters(cfg.backMeters, 0),
    rightMeters: clampSetbackMeters(cfg.rightMeters, 0),
    leftMeters: clampSetbackMeters(cfg.leftMeters, 0),
    parkingStallWidthM:
      Number.isFinite(stallW) && stallW >= 2.0 && stallW <= 4.5
        ? Math.round(stallW * 10) / 10
        : DEFAULT_PARKING_STALL_WIDTH_M,
    parkingStallLengthM:
      Number.isFinite(stallL) && stallL >= 4.0 && stallL <= 8.0
        ? Math.round(stallL * 10) / 10
        : DEFAULT_PARKING_STALL_LENGTH_M,
    manualParkingSpots: manual && manual > 0 ? manual : null,
  };
}

export function getEffectiveOpenSpaceSetbacksM(
  cfg?: BuildingOpenSpaceConfig | null
): { front: number; back: number; right: number; left: number } {
  const norm = normalizeOpenSpaceConfig(cfg);
  if (!norm || !norm.enabled) {
    return { front: 0, back: 0, right: 0, left: 0 };
  }
  switch (norm.placement) {
    case 'front':
      return { front: Math.max(0, norm.frontMeters), back: 0, right: 0, left: 0 };
    case 'back':
      return { front: 0, back: Math.max(0, norm.backMeters), right: 0, left: 0 };
    case 'right':
      return { front: 0, back: 0, right: Math.max(0, norm.rightMeters), left: 0 };
    case 'left':
      return { front: 0, back: 0, right: 0, left: Math.max(0, norm.leftMeters) };
    case 'surrounding':
    default:
      return {
        front: Math.max(0, norm.frontMeters),
        back: Math.max(0, norm.backMeters),
        right: Math.max(0, norm.rightMeters),
        left: Math.max(0, norm.leftMeters),
      };
  }
}

/**
 * Computes the single-side outdoor setback depth (in meters) needed to produce a target open-space area (m²)
 * given the building footprint width & height and placement side.
 */
export function computeOpenSpaceDepthFromArea(
  targetAreaM2: number,
  buildingWidthM: number,
  buildingHeightM: number,
  placement: OpenSpacePlacement
): number {
  const safeArea = Math.max(0, Number(targetAreaM2) || 0);
  if (safeArea <= 0) return 0;
  const w = Math.max(1, Number(buildingWidthM) || 1);
  const h = Math.max(1, Number(buildingHeightM) || 1);
  if (placement === 'front' || placement === 'back') {
    return clampSetbackMeters(safeArea / w, 0);
  }
  if (placement === 'right' || placement === 'left') {
    return clampSetbackMeters(safeArea / h, 0);
  }
  // For uniform surrounding setback d: (w + 2d)(h + 2d) - wh = targetAreaM2 => 4d^2 + 2(w+h)d - A = 0
  const b = 2 * (w + h);
  const disc = b * b + 16 * safeArea;
  const d = (-b + Math.sqrt(disc)) / 8;
  return clampSetbackMeters(d, 0);
}

/**
 * Generates realistic architectural parking stalls & driving aisles strictly inside a single outdoor zone.
 */
function generateParkingStallsForZone(
  zone: OpenSpaceZoneRect,
  ppm: number,
  stallWidthM: number,
  stallLengthM: number,
  startBayIndex: number,
  maxRenderStalls: number
): { stalls: ParkingStallRect[]; driveLanes: OpenSpaceDriveLane[]; totalCount: number } {
  const stalls: ParkingStallRect[] = [];
  const driveLanes: OpenSpaceDriveLane[] = [];
  let totalCount = 0;

  const isHorizontalStrip = zone.side === 'front' || zone.side === 'back';
  const curbPadPx = Math.min(Math.round(0.6 * ppm), Math.floor(Math.min(zone.width, zone.height) * 0.12));
  const innerPadPx = Math.min(Math.round(0.75 * ppm), Math.floor(Math.min(zone.width, zone.height) * 0.14));
  const stallWPx = stallWidthM * ppm;
  const stallLPx = stallLengthM * ppm;
  const aislePx = DEFAULT_DRIVE_AISLE_M * ppm;

  const pushStall = (rect: ParkingStallRect) => {
    totalCount += 1;
    if (stalls.length < maxRenderStalls) {
      stalls.push(rect);
    }
  };

  if (isHorizontalStrip) {
    const availW = zone.width - curbPadPx * 2;
    if (availW < stallWPx) {
      return { stalls, driveLanes, totalCount };
    }

    const depthPx = zone.height;
    const minPerpDepth = stallLPx + curbPadPx + innerPadPx * 0.5;
    const parallelLengthPx = 5.4 * ppm;
    const parallelWidthPx = 2.2 * ppm;

    if (depthPx < minPerpDepth) {
      // Narrow strip (2.6m - 5.4m): parallel curbside stalls
      if (depthPx >= parallelWidthPx + curbPadPx && availW >= parallelLengthPx) {
        const count = Math.floor(availW / parallelLengthPx);
        const totalRowW = count * parallelLengthPx;
        const startX = zone.x + (zone.width - totalRowW) / 2;
        const y =
          zone.side === 'front'
            ? zone.y + zone.height - curbPadPx - parallelWidthPx
            : zone.y + curbPadPx;
        for (let i = 0; i < count; i += 1) {
          pushStall({
            x: startX + i * parallelLengthPx,
            y,
            width: parallelLengthPx,
            height: parallelWidthPx,
            side: zone.side,
            orientation: 'horizontal',
            bayIndex: startBayIndex + totalCount + 1,
            parallel: true,
          });
        }
      }
      return { stalls, driveLanes, totalCount };
    }

    // Standard perpendicular nose-in rows (single-loaded or multi-row with driving aisles)
    const cols = Math.floor(availW / stallWPx);
    if (cols <= 0) return { stalls, driveLanes, totalCount };
    const rowSpanW = cols * stallWPx;
    const startX = zone.x + (zone.width - rowSpanW) / 2;

    const addHorizontalRow = (rowY: number) => {
      for (let c = 0; c < cols; c += 1) {
        pushStall({
          x: startX + c * stallWPx,
          y: rowY,
          width: stallWPx,
          height: stallLPx,
          side: zone.side,
          orientation: 'vertical',
          bayIndex: startBayIndex + totalCount + 1,
        });
      }
    };

    if (zone.side === 'front') {
      // Build rows from outer south curb inward toward the building wall (north)
      let cursorY = zone.y + zone.height - curbPadPx;
      const limitY = zone.y + innerPadPx;
      let rowNum = 0;

      while (cursorY - stallLPx >= limitY - 0.5 && rowNum < 12) {
        const rowY = cursorY - stallLPx;
        addHorizontalRow(rowY);
        rowNum += 1;

        const spaceAbove = rowY - limitY;
        if (spaceAbove >= aislePx + stallLPx) {
          const laneY = rowY - aislePx / 2;
          driveLanes.push({
            x1: startX + 8,
            y1: laneY,
            x2: startX + rowSpanW - 8,
            y2: laneY,
            side: zone.side,
          });
          cursorY = rowY - aislePx;
        } else if (spaceAbove >= aislePx * 0.55) {
          const laneY = limitY + spaceAbove / 2;
          driveLanes.push({
            x1: startX + 8,
            y1: laneY,
            x2: startX + rowSpanW - 8,
            y2: laneY,
            side: zone.side,
          });
          break;
        } else {
          break;
        }
      }
    } else {
      // Back strip: build rows from outer north curb inward toward building wall (south)
      let cursorY = zone.y + curbPadPx;
      const limitY = zone.y + zone.height - innerPadPx;
      let rowNum = 0;

      while (cursorY + stallLPx <= limitY + 0.5 && rowNum < 12) {
        const rowY = cursorY;
        addHorizontalRow(rowY);
        rowNum += 1;

        const spaceBelow = limitY - (rowY + stallLPx);
        if (spaceBelow >= aislePx + stallLPx) {
          const laneY = rowY + stallLPx + aislePx / 2;
          driveLanes.push({
            x1: startX + 8,
            y1: laneY,
            x2: startX + rowSpanW - 8,
            y2: laneY,
            side: zone.side,
          });
          cursorY = rowY + stallLPx + aislePx;
        } else if (spaceBelow >= aislePx * 0.55) {
          const laneY = rowY + stallLPx + spaceBelow / 2;
          driveLanes.push({
            x1: startX + 8,
            y1: laneY,
            x2: startX + rowSpanW - 8,
            y2: laneY,
            side: zone.side,
          });
          break;
        } else {
          break;
        }
      }
    }
  } else {
    // Vertical strip (right / left of building)
    const availH = zone.height - curbPadPx * 2;
    if (availH < stallWPx) {
      return { stalls, driveLanes, totalCount };
    }

    const depthPx = zone.width;
    const minPerpDepth = stallLPx + curbPadPx + innerPadPx * 0.5;
    const parallelLengthPx = 5.4 * ppm;
    const parallelWidthPx = 2.2 * ppm;

    if (depthPx < minPerpDepth) {
      if (depthPx >= parallelWidthPx + curbPadPx && availH >= parallelLengthPx) {
        const count = Math.floor(availH / parallelLengthPx);
        const totalColH = count * parallelLengthPx;
        const startY = zone.y + (zone.height - totalColH) / 2;
        const x =
          zone.side === 'right'
            ? zone.x + zone.width - curbPadPx - parallelWidthPx
            : zone.x + curbPadPx;
        for (let i = 0; i < count; i += 1) {
          pushStall({
            x,
            y: startY + i * parallelLengthPx,
            width: parallelWidthPx,
            height: parallelLengthPx,
            side: zone.side,
            orientation: 'vertical',
            bayIndex: startBayIndex + totalCount + 1,
            parallel: true,
          });
        }
      }
      return { stalls, driveLanes, totalCount };
    }

    const rows = Math.floor(availH / stallWPx);
    if (rows <= 0) return { stalls, driveLanes, totalCount };
    const colSpanH = rows * stallWPx;
    const startY = zone.y + (zone.height - colSpanH) / 2;

    const addVerticalCol = (colX: number) => {
      for (let r = 0; r < rows; r += 1) {
        pushStall({
          x: colX,
          y: startY + r * stallWPx,
          width: stallLPx,
          height: stallWPx,
          side: zone.side,
          orientation: 'horizontal',
          bayIndex: startBayIndex + totalCount + 1,
        });
      }
    };

    if (zone.side === 'right') {
      let cursorX = zone.x + zone.width - curbPadPx;
      const limitX = zone.x + innerPadPx;
      let colNum = 0;
      while (cursorX - stallLPx >= limitX - 0.5 && colNum < 12) {
        const colX = cursorX - stallLPx;
        addVerticalCol(colX);
        colNum += 1;

        const spaceLeft = colX - limitX;
        if (spaceLeft >= aislePx + stallLPx) {
          const laneX = colX - aislePx / 2;
          driveLanes.push({
            x1: laneX,
            y1: startY + 8,
            x2: laneX,
            y2: startY + colSpanH - 8,
            side: zone.side,
          });
          cursorX = colX - aislePx;
        } else if (spaceLeft >= aislePx * 0.55) {
          const laneX = limitX + spaceLeft / 2;
          driveLanes.push({
            x1: laneX,
            y1: startY + 8,
            x2: laneX,
            y2: startY + colSpanH - 8,
            side: zone.side,
          });
          break;
        } else {
          break;
        }
      }
    } else {
      let cursorX = zone.x + curbPadPx;
      const limitX = zone.x + zone.width - innerPadPx;
      let colNum = 0;
      while (cursorX + stallLPx <= limitX + 0.5 && colNum < 12) {
        const colX = cursorX;
        addVerticalCol(colX);
        colNum += 1;

        const spaceRight = limitX - (colX + stallLPx);
        if (spaceRight >= aislePx + stallLPx) {
          const laneX = colX + stallLPx + aislePx / 2;
          driveLanes.push({
            x1: laneX,
            y1: startY + 8,
            x2: laneX,
            y2: startY + colSpanH - 8,
            side: zone.side,
          });
          cursorX = colX + stallLPx + aislePx;
        } else if (spaceRight >= aislePx * 0.55) {
          const laneX = colX + stallLPx + spaceRight / 2;
          driveLanes.push({
            x1: laneX,
            y1: startY + 8,
            x2: laneX,
            y2: startY + colSpanH - 8,
            side: zone.side,
          });
          break;
        } else {
          break;
        }
      }
    }
  }

  return { stalls, driveLanes, totalCount };
}

function formatShortM2(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

/**
 * Resolves the full architectural geometry, non-overlapping outdoor zones,
 * realistic parking bays, drive lanes, and exact area accounting for a BuildingFootprint's
 * outdoor open space (مساحة الفضاء ومواقف السيارات).
 *
 * Returns `null` when `fp` has no enabled openSpace (preserving 100% backward compatibility).
 */
export function resolveSiteOpenSpaceGeometry(
  fp: BuildingFootprint | null | undefined,
  pixelsPerMeter: number = 25
): ResolvedSiteOpenSpaceGeometry | null {
  if (!fp) return null;
  const config = normalizeOpenSpaceConfig(fp.openSpace);
  if (!config || !config.enabled) return null;

  const ppm = Math.max(5, pixelsPerMeter || 25);
  const setbacksM = getEffectiveOpenSpaceSetbacksM(config);
  const totalSetback =
    setbacksM.front + setbacksM.back + setbacksM.right + setbacksM.left;
  if (totalSetback <= 0) return null;

  const setbacksPx = {
    front: Math.round(setbacksM.front * ppm),
    back: Math.round(setbacksM.back * ppm),
    right: Math.round(setbacksM.right * ppm),
    left: Math.round(setbacksM.left * ppm),
  };

  const buildingRect: RectBox = {
    x: fp.x,
    y: fp.y,
    width: fp.width,
    height: fp.height,
  };

  const totalPlotRect: RectBox = {
    x: fp.x - setbacksPx.left,
    y: fp.y - setbacksPx.back,
    width: fp.width + setbacksPx.left + setbacksPx.right,
    height: fp.height + setbacksPx.back + setbacksPx.front,
  };

  const buildingWidthM = Math.round((fp.width / ppm) * 10) / 10;
  const buildingHeightM = Math.round((fp.height / ppm) * 10) / 10;
  const totalPlotWidthM = Math.round((totalPlotRect.width / ppm) * 10) / 10;
  const totalPlotHeightM = Math.round((totalPlotRect.height / ppm) * 10) / 10;

  const buildingAreaM2 =
    fp.outlinePoints && fp.outlinePoints.length >= 3
      ? computePolygonAreaPx2(fp.outlinePoints) / (ppm * ppm)
      : (fp.width / ppm) * (fp.height / ppm);
  const totalPlotAreaM2 = (totalPlotRect.width / ppm) * (totalPlotRect.height / ppm);
  const openSpaceAreaM2 = Math.max(0, totalPlotAreaM2 - buildingAreaM2);
  const buildingCoveragePercent =
    totalPlotAreaM2 > 0 ? Math.round((buildingAreaM2 / totalPlotAreaM2) * 1000) / 10 : 100;
  const openSpacePercent =
    totalPlotAreaM2 > 0 ? Math.round((openSpaceAreaM2 / totalPlotAreaM2) * 1000) / 10 : 0;

  // Exact non-overlapping decomposition of totalPlotRect \ buildingRect
  const zones: OpenSpaceZoneRect[] = [];
  if (setbacksPx.front > 0) {
    const w = totalPlotRect.width;
    const h = setbacksPx.front;
    zones.push({
      side: 'front',
      x: totalPlotRect.x,
      y: fp.y + fp.height,
      width: w,
      height: h,
      depthM: setbacksM.front,
      spanM: Math.round((w / ppm) * 10) / 10,
      areaM2: (w / ppm) * (h / ppm),
    });
  }
  if (setbacksPx.back > 0) {
    const w = totalPlotRect.width;
    const h = setbacksPx.back;
    zones.push({
      side: 'back',
      x: totalPlotRect.x,
      y: totalPlotRect.y,
      width: w,
      height: h,
      depthM: setbacksM.back,
      spanM: Math.round((w / ppm) * 10) / 10,
      areaM2: (w / ppm) * (h / ppm),
    });
  }
  if (setbacksPx.right > 0) {
    const w = setbacksPx.right;
    const h = fp.height;
    zones.push({
      side: 'right',
      x: fp.x + fp.width,
      y: fp.y,
      width: w,
      height: h,
      depthM: setbacksM.right,
      spanM: Math.round((h / ppm) * 10) / 10,
      areaM2: (w / ppm) * (h / ppm),
    });
  }
  if (setbacksPx.left > 0) {
    const w = setbacksPx.left;
    const h = fp.height;
    zones.push({
      side: 'left',
      x: totalPlotRect.x,
      y: fp.y,
      width: w,
      height: h,
      depthM: setbacksM.left,
      spanM: Math.round((h / ppm) * 10) / 10,
      areaM2: (w / ppm) * (h / ppm),
    });
  }

  const primaryZone =
    zones.length > 0
      ? zones.reduce((best, z) => (z.areaM2 > best.areaM2 ? z : best), zones[0])
      : null;

  const stalls: ParkingStallRect[] = [];
  const driveLanes: OpenSpaceDriveLane[] = [];
  let computedParkingSpots = 0;

  if (config.kind === 'parking') {
    const stallW = config.parkingStallWidthM ?? DEFAULT_PARKING_STALL_WIDTH_M;
    const stallL = config.parkingStallLengthM ?? DEFAULT_PARKING_STALL_LENGTH_M;
    const maxRender = 400;
    for (const z of zones) {
      const remainingBudget = Math.max(0, maxRender - stalls.length);
      const gen = generateParkingStallsForZone(
        z,
        ppm,
        stallW,
        stallL,
        computedParkingSpots,
        remainingBudget
      );
      stalls.push(...gen.stalls);
      driveLanes.push(...gen.driveLanes);
      computedParkingSpots += gen.totalCount;
    }
  }

  const parkingSpotsCount =
    config.kind === 'parking'
      ? config.manualParkingSpots && config.manualParkingSpots > 0
        ? config.manualParkingSpots
        : computedParkingSpots
      : 0;

  const kindMeta = OPEN_SPACE_KIND_META[config.kind];
  const titlePrefix = config.label || `مساحة الفضاء — ${kindMeta.labelAr}`;
  const spotsSuffix =
    config.kind === 'parking' && parkingSpotsCount > 0
      ? ` • ${parkingSpotsCount} موقف`
      : '';
  const badgeTitle = `${kindMeta.iconText} ${titlePrefix} • ${formatShortM2(openSpaceAreaM2)}م²${spotsSuffix}`;
  const plotSummaryLabel = `إجمالي الموقع: ${formatShortM2(totalPlotAreaM2)}م² (${totalPlotWidthM}×${totalPlotHeightM}م) • بناء ${buildingCoveragePercent}% • فضاء ${openSpacePercent}%`;

  return {
    config,
    kindMeta,
    setbacksM,
    setbacksPx,
    buildingRect,
    totalPlotRect,
    buildingWidthM,
    buildingHeightM,
    totalPlotWidthM,
    totalPlotHeightM,
    buildingAreaM2,
    openSpaceAreaM2,
    totalPlotAreaM2,
    buildingCoveragePercent,
    openSpacePercent,
    zones,
    primaryZone,
    stalls,
    driveLanes,
    computedParkingSpots,
    parkingSpotsCount,
    badgeTitle,
    plotSummaryLabel,
  };
}
