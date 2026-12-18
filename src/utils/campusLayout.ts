import {
  DEFAULT_INTER_BUILDING_METERS,
  getCableExtensionSpec,
  getCableTypeSpec,
  resolveDefaultExtensionMethod,
  CableExtensionSpec,
  CableTypeSpec,
} from '../data/fiberCatalog';
import {
  BuildingGraphicStyle,
  CableLink,
  CampusViewMode,
  NetworkElement,
  Point,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  getCableFullPoints,
  getCableRouteColor,
  resolveCableAnchor,
} from './geometry';
import { roundDecimal } from './numberFormat';

export const CAMPUS_CANVAS_W = 1400;
export const CAMPUS_CANVAS_H = 840;
export const DEFAULT_BUILDING_W = 280;
export const DEFAULT_BUILDING_BASE_H = 120;

export type ResolvedBuildingGraphicStyle = Exclude<BuildingGraphicStyle, 'auto'>;

export interface BuildingGraphicPreset {
  style: ResolvedBuildingGraphicStyle;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
  badgeText: string;
  headerFill: string;
  facadeFill: string;
  facadeAltFill: string;
  sideWallFill: string;
  sideWindowFill: string;
  roofFill: string;
  roofTrimStroke: string;
  borderStroke: string;
  windowFill: string;
  windowStroke: string;
  plinthFill: string;
  accentFill: string;
  badgeBg: string;
  badgeTextColor: string;
  roofFeature: 'core_mast' | 'tower_penthouse' | 'modern_parapet' | 'sloped_garden' | 'hall_skylight';
  isoDepthX: number;
  isoDepthY: number;
}

export const BUILDING_GRAPHIC_STYLE_OPTIONS: Array<{
  value: BuildingGraphicStyle;
  labelAr: string;
  shortLabelAr: string;
}> = [
  { value: 'auto', labelAr: 'تلقائي (حسب الأدوار والتجهيزات)', shortLabelAr: 'تلقائي' },
  { value: 'core_hub', labelAr: 'مركز بيانات / مشغّل رئيسي (Core / MDF)', shortLabelAr: 'مشغّل رئيسي' },
  { value: 'high_rise', labelAr: 'برج / مبنى متعدد الطوابق (High-Rise)', shortLabelAr: 'برج متعدد' },
  { value: 'mid_rise', labelAr: 'مبنى إداري متوسط (Mid-Rise)', shortLabelAr: 'إداري متوسط' },
  { value: 'low_rise', labelAr: 'مبنى منخفض / مجمّع (Low-Rise)', shortLabelAr: 'مبنى منخفض' },
  { value: 'annex_hall', labelAr: 'قاعة / مستودع / ملحق (Annex / Hall)', shortLabelAr: 'قاعة / ملحق' },
];

export const BUILDING_GRAPHIC_PRESETS: Record<ResolvedBuildingGraphicStyle, BuildingGraphicPreset> = {
  core_hub: {
    style: 'core_hub',
    labelAr: 'مركز بيانات / مشغّل رئيسي (Core / MDF)',
    shortLabelAr: 'مشغّل رئيسي',
    descriptionAr: 'مبنى الربط المركزي للألياف الضوئية والـ ODF الرئيسي',
    badgeText: 'CORE / MDF',
    headerFill: '#1e3a8a',
    facadeFill: '#eff6ff',
    facadeAltFill: '#dbeafe',
    sideWallFill: '#1e40af',
    sideWindowFill: '#93c5fd',
    roofFill: '#bfdbfe',
    roofTrimStroke: '#1d4ed8',
    borderStroke: '#1e3a8a',
    windowFill: '#3b82f6',
    windowStroke: '#1d4ed8',
    plinthFill: '#cbd5e1',
    accentFill: '#f59e0b',
    badgeBg: '#fef3c7',
    badgeTextColor: '#92400e',
    roofFeature: 'core_mast',
    isoDepthX: 30,
    isoDepthY: 20,
  },
  high_rise: {
    style: 'high_rise',
    labelAr: 'برج / مبنى متعدد الطوابق (High-Rise)',
    shortLabelAr: 'برج متعدد',
    descriptionAr: 'مبنى مرتفع متعدد الأدوار بواجهة زجاجية وصاعد رأسي',
    badgeText: 'HIGH-RISE',
    headerFill: '#0369a1',
    facadeFill: '#f0f9ff',
    facadeAltFill: '#e0f2fe',
    sideWallFill: '#0284c7',
    sideWindowFill: '#bae6fd',
    roofFill: '#cbd5e1',
    roofTrimStroke: '#0369a1',
    borderStroke: '#0369a1',
    windowFill: '#38bdf8',
    windowStroke: '#0284c7',
    plinthFill: '#cbd5e1',
    accentFill: '#0ea5e9',
    badgeBg: '#e0f2fe',
    badgeTextColor: '#075985',
    roofFeature: 'tower_penthouse',
    isoDepthX: 32,
    isoDepthY: 22,
  },
  mid_rise: {
    style: 'mid_rise',
    labelAr: 'مبنى إداري متوسط (Mid-Rise)',
    shortLabelAr: 'إداري متوسط',
    descriptionAr: 'مبنى إداري من 2 إلى 3 أدوار بنوافذ شريطية منظمة',
    badgeText: 'MID-RISE',
    headerFill: '#0f766e',
    facadeFill: '#f0fdfa',
    facadeAltFill: '#ccfbf1',
    sideWallFill: '#115e59',
    sideWindowFill: '#99f6e4',
    roofFill: '#cbd5e1',
    roofTrimStroke: '#0f766e',
    borderStroke: '#0f766e',
    windowFill: '#2dd4bf',
    windowStroke: '#0d9488',
    plinthFill: '#d1d5db',
    accentFill: '#14b8a6',
    badgeBg: '#ccfbf1',
    badgeTextColor: '#115e59',
    roofFeature: 'modern_parapet',
    isoDepthX: 28,
    isoDepthY: 18,
  },
  low_rise: {
    style: 'low_rise',
    labelAr: 'مبنى منخفض / مجمّع (Low-Rise)',
    shortLabelAr: 'مبنى منخفض',
    descriptionAr: 'مبنى منخفض بطابق واحد بتمديد أفقي مباشر',
    badgeText: 'LOW-RISE',
    headerFill: '#047857',
    facadeFill: '#f8fafc',
    facadeAltFill: '#ecfdf5',
    sideWallFill: '#065f46',
    sideWindowFill: '#a7f3d0',
    roofFill: '#d1fae5',
    roofTrimStroke: '#047857',
    borderStroke: '#047857',
    windowFill: '#34d399',
    windowStroke: '#059669',
    plinthFill: '#d6d3d1',
    accentFill: '#10b981',
    badgeBg: '#d1fae5',
    badgeTextColor: '#065f46',
    roofFeature: 'sloped_garden',
    isoDepthX: 24,
    isoDepthY: 16,
  },
  annex_hall: {
    style: 'annex_hall',
    labelAr: 'قاعة / مستودع / ملحق (Annex / Hall)',
    shortLabelAr: 'قاعة / ملحق',
    descriptionAr: 'قاعة واسعة أو ملحق خدمات بسقف مضلّع ومدخل عريض',
    badgeText: 'HALL / ANNEX',
    headerFill: '#b45309',
    facadeFill: '#fffbeb',
    facadeAltFill: '#fef3c7',
    sideWallFill: '#92400e',
    sideWindowFill: '#fde68a',
    roofFill: '#fde68a',
    roofTrimStroke: '#b45309',
    borderStroke: '#b45309',
    windowFill: '#fbbf24',
    windowStroke: '#d97706',
    plinthFill: '#d6d3d1',
    accentFill: '#d97706',
    badgeBg: '#fef3c7',
    badgeTextColor: '#92400e',
    roofFeature: 'hall_skylight',
    isoDepthX: 24,
    isoDepthY: 15,
  },
};

const CORE_HUB_NAME_REGEX =
  /اتصالات|تقنية|سيرفر|خادم|رئيسي|مشغل|ألياف|الياف|مركز\s*بيانات|mdf|core|hub|noc|data\s*center|telecom/i;
const ANNEX_HALL_NAME_REGEX =
  /قاعة|قاعه|مسرح|مستودع|مخزن|ورشة|ورشه|ملحق|موقف|بوابة|بوابه|حراسة|مسجد|صالة|صاله|hall|annex|warehouse|gate/i;

/**
 * Resolves the concrete 2.5D architectural graphic style for a building.
 * Honors explicit user choice (`subFacility.buildingGraphicStyle`), or auto-detects
 * intelligently from fiber/core presence, floor count, and building name.
 */
export function resolveBuildingGraphicStyle(
  subFacility: SubFacility,
  floors: readonly SiteFloorPlan[],
  nodes: readonly { element: NetworkElement }[]
): ResolvedBuildingGraphicStyle {
  if (subFacility.buildingGraphicStyle && subFacility.buildingGraphicStyle !== 'auto') {
    return subFacility.buildingGraphicStyle;
  }

  const hasFiberNode = nodes.some((n) => n.element.type === 'fiber');
  const floorCount = Math.max(floors.length, subFacility.floorsCount || 1);

  if (hasFiberNode || CORE_HUB_NAME_REGEX.test(subFacility.name)) {
    return 'core_hub';
  }
  if (floorCount >= 4) {
    return 'high_rise';
  }
  if (ANNEX_HALL_NAME_REGEX.test(subFacility.name) && floorCount <= 2) {
    return 'annex_hall';
  }
  if (floorCount >= 2) {
    return 'mid_rise';
  }
  return 'low_rise';
}

export interface BuildingCampusNode {
  element: NetworkElement;
  floor: SiteFloorPlan;
  subFacilityId: string;
  slotX: number;
  slotY: number;
  localIndex: number;
}

export interface CampusFloorCutawayBand {
  floor: SiteFloorPlan;
  floorNumber: number;
  bandY: number;
  bandH: number;
  nodes: BuildingCampusNode[];
}

export interface BuildingCampusBlock {
  subFacility: SubFacility;
  x: number;
  y: number;
  width: number;
  height: number;
  nodes: BuildingCampusNode[];
  floors: SiteFloorPlan[];
  totalElementsCount: number;
  totalDevicesEndpointsCount: number;
  resolvedStyle: ResolvedBuildingGraphicStyle;
  preset: BuildingGraphicPreset;
  visualFloorsCount: number;
  isCutaway: boolean;
  isoDepthX: number;
  isoDepthY: number;
  floorBands: CampusFloorCutawayBand[];
  riserX: number;
  riserTopY: number;
  riserBottomY: number;
  entryPointLeft: Point;
  entryPointRight: Point;
}

export interface CampusInterBuildingLink {
  cable: CableLink;
  cableIndex: number;
  sourceBuilding: BuildingCampusBlock;
  sourceFloor: SiteFloorPlan;
  sourceNode: BuildingCampusNode;
  targetBuilding: BuildingCampusBlock;
  targetFloor: SiteFloorPlan;
  targetNode: BuildingCampusNode;
  points: Point[];
  horizontalMeters: number;
  verticalMeters: number;
  interBuildingMeters: number;
  totalMeters: number;
  exceedsLimit: boolean;
  cableSpec: CableTypeSpec;
  extensionSpec: CableExtensionSpec;
  routeColor: string;
}

export interface CampusTopologyLayout {
  blocks: BuildingCampusBlock[];
  links: CampusInterBuildingLink[];
  viewMode: CampusViewMode;
}

export function getDefaultBuildingCampusPosition(
  index: number,
  total: number
): { x: number; y: number } {
  if (total <= 1) {
    return {
      x: Math.round((CAMPUS_CANVAS_W - DEFAULT_BUILDING_W) / 2),
      y: Math.round((CAMPUS_CANVAS_H - 220) / 2),
    };
  }
  if (total === 2) {
    // RTL friendly & centered: first (main) building on right, second building on left across site road
    const gapX = 340;
    const totalW = DEFAULT_BUILDING_W * 2 + gapX;
    const leftX = Math.round((CAMPUS_CANVAS_W - totalW) / 2);
    const rightX = leftX + DEFAULT_BUILDING_W + gapX;
    const centerY = Math.round((CAMPUS_CANVAS_H - 220) / 2);
    return index === 0 ? { x: rightX, y: centerY } : { x: leftX, y: centerY };
  }
  const cols = total <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(total / cols));
  const row = Math.floor(index / cols);
  const colFromRight = index % cols;
  const gapX = 180;
  const gapY = 140;
  const blockH = 240;
  const totalGridW = cols * DEFAULT_BUILDING_W + (cols - 1) * gapX;
  const totalGridH = rows * blockH + (rows - 1) * gapY;
  const rightEdge = Math.round((CAMPUS_CANVAS_W + totalGridW) / 2);
  const startY = Math.max(70, Math.round((CAMPUS_CANVAS_H - totalGridH) / 2));
  const x = rightEdge - (colFromRight + 1) * DEFAULT_BUILDING_W - colFromRight * gapX;
  const y = startY + row * (blockH + gapY);
  return { x, y };
}

export function buildCampusTopologyLayout(params: {
  subFacilities: readonly SubFacility[];
  sites: readonly SiteFloorPlan[];
  viewMode?: CampusViewMode;
  cutawaySubIds?: ReadonlySet<string>;
  expandAllCutaway?: boolean;
}): CampusTopologyLayout {
  const { subFacilities, sites } = params;
  const viewMode: CampusViewMode = params.viewMode ?? 'schematic2d';
  const expandAllCutaway = Boolean(params.expandAllCutaway);
  const cutawaySubIds = params.cutawaySubIds;

  const connectableTypes = new Set<NetworkElement['type']>(['switch', 'fiber']);
  const total = subFacilities.length;

  const blocks: BuildingCampusBlock[] = [];
  const blockBySubId = new Map<string, BuildingCampusBlock>();
  const nodeByElId = new Map<string, { node: BuildingCampusNode; block: BuildingCampusBlock }>();

  subFacilities.forEach((sub, idx) => {
    const bFloors = sites
      .filter((s) => s.subFacilityId === sub.id)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    const connectablePairs: Array<{ element: NetworkElement; floor: SiteFloorPlan }> = [];
    let totalElementsCount = 0;
    let totalDevicesEndpointsCount = 0;

    for (const fl of bFloors) {
      totalElementsCount += fl.elements.length;
      for (const el of fl.elements) {
        if (connectableTypes.has(el.type)) {
          connectablePairs.push({ element: el, floor: fl });
        } else {
          totalDevicesEndpointsCount += 1;
        }
      }
    }

    const resolvedStyle = resolveBuildingGraphicStyle(sub, bFloors, connectablePairs);
    const preset = BUILDING_GRAPHIC_PRESETS[resolvedStyle];
    const visualFloorsCount = Math.max(1, Math.min(8, Math.max(bFloors.length, sub.floorsCount || 1)));
    const isCutaway =
      viewMode === 'graphic25d' &&
      (expandAllCutaway || Boolean(cutawaySubIds?.has(sub.id)));

    const fallbackPos = getDefaultBuildingCampusPosition(idx, total);
    const x =
      typeof sub.campusX === 'number' && Number.isFinite(sub.campusX)
        ? sub.campusX
        : fallbackPos.x;
    const y =
      typeof sub.campusY === 'number' && Number.isFinite(sub.campusY)
        ? sub.campusY
        : fallbackPos.y;
    const width =
      typeof sub.campusWidth === 'number' && Number.isFinite(sub.campusWidth)
        ? Math.max(220, sub.campusWidth)
        : DEFAULT_BUILDING_W;

    const nodes: BuildingCampusNode[] = [];
    const floorBands: CampusFloorCutawayBand[] = [];
    let computedH: number;

    if (viewMode === 'graphic25d' && isCutaway) {
      // Architectural Cutaway: stack floors vertically from top floor down to Ground Floor
      const headerH = 44;
      const baseFootH = 26;
      const topDownFloors = [...bFloors].reverse();
      let cursorY = y + headerH + 6;
      let nodeIdx = 0;

      if (topDownFloors.length === 0) {
        computedH = Math.max(170, headerH + 74 + baseFootH);
      } else {
        for (const fl of topDownFloors) {
          const flEls = connectablePairs.filter((p) => p.floor.id === fl.id);
          const bandH = Math.max(46, 24 + Math.max(1, flEls.length) * 30);
          const bandNodes: BuildingCampusNode[] = flEls.map((pair, localIdx) => {
            const node: BuildingCampusNode = {
              element: pair.element,
              floor: fl,
              subFacilityId: sub.id,
              slotX: x + width / 2,
              slotY: cursorY + 26 + localIdx * 30,
              localIndex: nodeIdx++,
            };
            nodes.push(node);
            return node;
          });
          floorBands.push({
            floor: fl,
            floorNumber: fl.floorNumber ?? 1,
            bandY: cursorY,
            bandH,
            nodes: bandNodes,
          });
          cursorY += bandH + 4;
        }
        computedH = Math.max(175, cursorY - y + baseFootH);
      }
    } else if (viewMode === 'graphic25d') {
      // Standard 2.5D Facade Mode: architectural story facade on top + compact interactive trunk tray on ground plinth
      const headerH = 42;
      const storyUnitH = resolvedStyle === 'high_rise' ? 28 : resolvedStyle === 'annex_hall' ? 40 : 32;
      const facadeBodyH = Math.max(58, Math.min(200, visualFloorsCount * storyUnitH));
      const trayTopOffset = headerH + facadeBodyH + 14;
      const visibleTraySlots = Math.max(1, Math.min(connectablePairs.length, 6));
      const extraRows = Math.max(0, connectablePairs.length - 6);
      const trayH =
        connectablePairs.length === 0
          ? 38
          : 12 + (visibleTraySlots + extraRows) * 30;
      computedH = Math.max(168, trayTopOffset + trayH + 10);

      // Build lightweight floor bands across the architectural facade for reference
      const topDownFloors = [...bFloors].reverse();
      const storiesCount = Math.max(1, topDownFloors.length);
      const perStoryH = facadeBodyH / storiesCount;
      topDownFloors.forEach((fl, fIdx) => {
        floorBands.push({
          floor: fl,
          floorNumber: fl.floorNumber ?? storiesCount - fIdx,
          bandY: y + headerH + fIdx * perStoryH,
          bandH: perStoryH,
          nodes: [],
        });
      });

      connectablePairs.forEach((pair, nIdx) => {
        nodes.push({
          element: pair.element,
          floor: pair.floor,
          subFacilityId: sub.id,
          slotX: x + width / 2,
          slotY: y + trayTopOffset + 14 + nIdx * 30,
          localIndex: nIdx,
        });
      });
    } else {
      // Classic 2D Engineering Schematic Card
      const visibleSlots = Math.max(1, connectablePairs.length);
      computedH = Math.max(150, DEFAULT_BUILDING_BASE_H + visibleSlots * 38);
      connectablePairs.forEach((pair, nIdx) => {
        nodes.push({
          element: pair.element,
          floor: pair.floor,
          subFacilityId: sub.id,
          slotX: x + width / 2,
          slotY: y + 88 + nIdx * 38,
          localIndex: nIdx,
        });
      });
    }

    const height =
      typeof sub.campusHeight === 'number' && Number.isFinite(sub.campusHeight)
        ? Math.max(computedH, sub.campusHeight)
        : computedH;

    const entryY = Math.round(y + height - 22);
    const riserX = Math.round(x + 22);
    const riserTopY =
      floorBands.length > 0 ? Math.round(floorBands[0].bandY + 12) : Math.round(y + 54);
    const riserBottomY = Math.round(y + height - 16);

    const block: BuildingCampusBlock = {
      subFacility: sub,
      x,
      y,
      width,
      height,
      nodes,
      floors: bFloors,
      totalElementsCount,
      totalDevicesEndpointsCount,
      resolvedStyle,
      preset,
      visualFloorsCount,
      isCutaway,
      isoDepthX: viewMode === 'graphic25d' ? preset.isoDepthX : 0,
      isoDepthY: viewMode === 'graphic25d' ? preset.isoDepthY : 0,
      floorBands,
      riserX,
      riserTopY,
      riserBottomY,
      entryPointLeft: { x, y: entryY },
      entryPointRight: { x: x + width + (viewMode === 'graphic25d' ? preset.isoDepthX : 0), y: entryY },
    };

    blocks.push(block);
    blockBySubId.set(sub.id, block);
    nodes.forEach((n) => nodeByElId.set(n.element.id, { node: n, block }));
  });

  const links: CampusInterBuildingLink[] = [];
  let cableCounter = 0;

  for (const floor of sites) {
    const targetBlock = floor.subFacilityId ? blockBySubId.get(floor.subFacilityId) : undefined;
    if (!targetBlock) continue;

    for (const cable of floor.cables) {
      const srcInfo = nodeByElId.get(cable.sourceSwitchId);
      const dstInfo = nodeByElId.get(cable.targetElementId);
      if (!srcInfo || !dstInfo) continue;
      if (srcInfo.block.subFacility.id === dstInfo.block.subFacility.id) continue;

      const anchor = resolveCableAnchor(cable, floor.elements, floor, sites, subFacilities);
      const indoorPts = getCableFullPoints(cable, floor.elements, floor, sites, subFacilities);
      const metrics = calculateCableMetrics(
        indoorPts,
        floor.pixelsPerMeter,
        CABLE_SLACK_MULTIPLIER,
        cable.cableType,
        anchor?.verticalMeters ?? 0,
        anchor?.interBuildingMeters ?? DEFAULT_INTER_BUILDING_METERS,
        true
      );
      const cableSpec = getCableTypeSpec(cable.cableType);
      const extMethod =
        cable.extensionMethod ??
        resolveDefaultExtensionMethod(
          cableSpec.type,
          true,
          Boolean(anchor?.isCrossFloor)
        );
      const extensionSpec = getCableExtensionSpec(extMethod);
      const routeColor = getCableRouteColor(cable, cableCounter, floor.cables);

      const firstWay = cable.campusWaypoints?.[0];
      const lastWay = cable.campusWaypoints?.[cable.campusWaypoints.length - 1];
      const srcEdgeAnchor = computePerimeterExitPoint(
        srcInfo.block,
        srcInfo.node,
        firstWay ? { slotX: firstWay.x, slotY: firstWay.y } : dstInfo.node,
        viewMode
      );
      const dstEdgeAnchor = computePerimeterExitPoint(
        dstInfo.block,
        dstInfo.node,
        lastWay ? { slotX: lastWay.x, slotY: lastWay.y } : srcInfo.node,
        viewMode
      );

      const points: Point[] = [
        srcEdgeAnchor,
        ...(cable.campusWaypoints ?? []),
        dstEdgeAnchor,
      ];

      links.push({
        cable,
        cableIndex: cableCounter,
        sourceBuilding: srcInfo.block,
        sourceFloor: srcInfo.node.floor,
        sourceNode: srcInfo.node,
        targetBuilding: dstInfo.block,
        targetFloor: floor,
        targetNode: dstInfo.node,
        points,
        horizontalMeters: roundDecimal(metrics.horizontalMeters, 1),
        verticalMeters: roundDecimal(metrics.verticalMeters, 1),
        interBuildingMeters: roundDecimal(metrics.interBuildingMeters, 1),
        totalMeters: roundDecimal(metrics.totalMeters, 1),
        exceedsLimit: metrics.exceedsCat6Limit,
        cableSpec,
        extensionSpec,
        routeColor,
      });
      cableCounter += 1;
    }
  }

  return { blocks, links, viewMode };
}

function computePerimeterExitPoint(
  block: BuildingCampusBlock,
  node: BuildingCampusNode,
  toward: { slotX: number; slotY: number },
  viewMode: CampusViewMode
): Point {
  const dx = toward.slotX - node.slotX;
  const dy = toward.slotY - node.slotY;
  const rightEdge =
    block.x + block.width + (viewMode === 'graphic25d' ? Math.round(block.isoDepthX * 0.5) : 0);
  if (Math.abs(dx) >= Math.abs(dy) * 0.65) {
    return {
      x: dx >= 0 ? rightEdge : block.x,
      y: node.slotY,
    };
  }
  return {
    x: node.slotX,
    y: dy >= 0 ? block.y + block.height : block.y - (viewMode === 'graphic25d' ? block.isoDepthY : 0),
  };
}

export function getCampusDiagramBounds(layout: CampusTopologyLayout): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  if (layout.blocks.length === 0) {
    return { x: 0, y: 0, width: CAMPUS_CANVAS_W, height: CAMPUS_CANVAS_H };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const b of layout.blocks) {
    minX = Math.min(minX, b.x - 10);
    minY = Math.min(minY, b.y - b.isoDepthY - 18);
    maxX = Math.max(maxX, b.x + b.width + b.isoDepthX + 10);
    maxY = Math.max(maxY, b.y + b.height + 14);
  }
  for (const lnk of layout.links) {
    for (const p of lnk.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }

  const pad = 70;
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(420, maxX - minX + pad * 2),
    height: Math.max(280, maxY - minY + pad * 2),
  };
}
