import {
  CableExtensionSpec,
  CableTypeSpec,
  DEFAULT_INTER_BUILDING_METERS,
  getCableExtensionSpec,
  getCableTypeSpec,
  resolveDefaultExtensionMethod,
} from '../data/fiberCatalog';
import {
  CableLink,
  EntityMapDistributionMode,
  NetworkElement,
  Point,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  BUILDING_GRAPHIC_PRESETS,
  BuildingGraphicPreset,
  resolveBuildingGraphicStyle,
  ResolvedBuildingGraphicStyle,
} from './campusLayout';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  getCableFullPoints,
  getCableRouteColor,
  resolveCableAnchor,
} from './geometry';
import { roundDecimal } from './numberFormat';

export const ENTITY_MAP_W = 1400;
export const ENTITY_MAP_H = 820;

export const ENTITY_MAP_DISTRIBUTION_OPTIONS: Array<{
  mode: EntityMapDistributionMode;
  labelAr: string;
  shortLabelAr: string;
}> = [
  { mode: 'hub_spoke', labelAr: 'توزيع نجمي حول المشغّل الرئيسي', shortLabelAr: 'نجمي (مركزي)' },
  { mode: 'boulevard', labelAr: 'توزيع على جانبي محور مركزي', shortLabelAr: 'محور مركزي' },
  { mode: 'ring', labelAr: 'توزيع حلقي (Ring)', shortLabelAr: 'حلقي' },
  { mode: 'grid', labelAr: 'توزيع شبكي منتظم', shortLabelAr: 'شبكي' },
];

export interface EntityMapBuildingNode {
  subFacility: SubFacility;
  x: number;
  y: number;
  resolvedStyle: ResolvedBuildingGraphicStyle;
  preset: BuildingGraphicPreset;
  floorsCount: number;
  switchesCount: number;
  fiberNodesCount: number;
  racksCount: number;
  endpointsCount: number;
  connectableElements: Array<{ element: NetworkElement; floor: SiteFloorPlan }>;
  primaryConnectableId: string | null;
  connectedBuildingIds: string[];
  connectedLinksCount: number;
  isHub: boolean;
}

export interface EntityMapEdge {
  cable: CableLink;
  sourceSubId: string;
  targetSubId: string;
  sourceBuildingName: string;
  targetBuildingName: string;
  sourceElementName: string;
  targetElementName: string;
  sourceFloorName: string;
  targetFloorName: string;
  fromPt: Point;
  toPt: Point;
  controlPt: Point;
  midPt: Point;
  curveOffset: number;
  cableSpec: CableTypeSpec;
  extensionSpec: CableExtensionSpec;
  routeColor: string;
  totalMeters: number;
  interBuildingMeters: number;
  exceedsLimit: boolean;
}

export interface EntityMapGraph {
  buildings: EntityMapBuildingNode[];
  edges: EntityMapEdge[];
  hubSubId: string | null;
  stats: {
    totalBuildings: number;
    connectedBuildings: number;
    isolatedBuildings: number;
    totalLinks: number;
    totalFiberMeters: number;
    totalCopperMeters: number;
  };
}

/**
 * Picks the natural primary hub building (highest inter-building link degree, or core_hub style / fiber presence).
 */
export function detectPrimaryHubSubId(
  subFacilities: readonly SubFacility[],
  sites: readonly SiteFloorPlan[]
): string | null {
  if (subFacilities.length === 0) return null;

  const subIdByElementId = new Map<string, string>();
  const fiberCountBySubId = new Map<string, number>();
  const linkDegreeBySubId = new Map<string, number>();

  for (const fl of sites) {
    const subId = fl.subFacilityId;
    if (!subId) continue;
    for (const el of fl.elements) {
      subIdByElementId.set(el.id, subId);
      if (el.type === 'fiber') {
        fiberCountBySubId.set(subId, (fiberCountBySubId.get(subId) ?? 0) + 1);
      }
    }
  }

  for (const fl of sites) {
    for (const cab of fl.cables) {
      const sSub = subIdByElementId.get(cab.sourceSwitchId);
      const tSub = subIdByElementId.get(cab.targetElementId);
      if (sSub && tSub && sSub !== tSub) {
        linkDegreeBySubId.set(sSub, (linkDegreeBySubId.get(sSub) ?? 0) + 1);
        linkDegreeBySubId.set(tSub, (linkDegreeBySubId.get(tSub) ?? 0) + 1);
      }
    }
  }

  let bestId = subFacilities[0].id;
  let bestScore = -1;

  for (const sub of subFacilities) {
    const bFloors = sites.filter((s) => s.subFacilityId === sub.id);
    const connectables = bFloors.flatMap((fl) =>
      fl.elements
        .filter((e) => e.type === 'switch' || e.type === 'fiber' || e.type === 'rack')
        .map((element) => ({ element }))
    );
    const style = resolveBuildingGraphicStyle(sub, bFloors, connectables);
    const degree = linkDegreeBySubId.get(sub.id) ?? 0;
    const fibers = fiberCountBySubId.get(sub.id) ?? 0;
    const score = degree * 10 + fibers * 4 + (style === 'core_hub' ? 6 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestId = sub.id;
    }
  }

  return bestId;
}

/**
 * Computes clean, non-overlapping map coordinates `(mapX, mapY)` for all buildings
 * according to the requested distribution strategy (`hub_spoke`, `boulevard`, `ring`, or `grid`).
 */
export function computeEntityMapDistribution(
  subFacilities: readonly SubFacility[],
  sites: readonly SiteFloorPlan[],
  mode: EntityMapDistributionMode
): Map<string, Point> {
  const result = new Map<string, Point>();
  const n = subFacilities.length;
  if (n === 0) return result;

  const cx = ENTITY_MAP_W / 2;
  const cy = ENTITY_MAP_H / 2;

  if (n === 1) {
    result.set(subFacilities[0].id, { x: cx, y: cy });
    return result;
  }

  if (mode === 'hub_spoke') {
    const hubId = detectPrimaryHubSubId(subFacilities, sites) ?? subFacilities[0].id;
    result.set(hubId, { x: cx, y: cy });
    const spokes = subFacilities.filter((sf) => sf.id !== hubId);
    const k = spokes.length;
    const rx = k <= 4 ? 380 : 470;
    const ry = k <= 4 ? 235 : 285;
    spokes.forEach((sf, idx) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / k;
      result.set(sf.id, {
        x: Math.round((cx + Math.cos(angle) * rx) / 10) * 10,
        y: Math.round((cy + Math.sin(angle) * ry) / 10) * 10,
      });
    });
    return result;
  }

  if (mode === 'boulevard') {
    const topRow: SubFacility[] = [];
    const botRow: SubFacility[] = [];
    subFacilities.forEach((sf, idx) => {
      if (idx % 2 === 0) topRow.push(sf);
      else botRow.push(sf);
    });
    const placeRow = (row: SubFacility[], y: number) => {
      const count = row.length;
      if (count === 0) return;
      const span = Math.min(1060, Math.max(320, (count - 1) * 260));
      const startX = cx + span / 2; // RTL right-to-left
      const step = count > 1 ? span / (count - 1) : 0;
      row.forEach((sf, idx) => {
        result.set(sf.id, {
          x: Math.round((count === 1 ? cx : startX - idx * step) / 10) * 10,
          y,
        });
      });
    };
    placeRow(topRow, 210);
    placeRow(botRow, 610);
    return result;
  }

  if (mode === 'ring') {
    const rx = n <= 4 ? 360 : 470;
    const ry = n <= 4 ? 230 : 280;
    subFacilities.forEach((sf, idx) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
      result.set(sf.id, {
        x: Math.round((cx + Math.cos(angle) * rx) / 10) * 10,
        y: Math.round((cy + Math.sin(angle) * ry) / 10) * 10,
      });
    });
    return result;
  }

  // Grid distribution (RTL)
  const cols = n <= 2 ? 2 : n <= 6 ? 3 : 4;
  const rows = Math.ceil(n / cols);
  const gapX = 310;
  const gapY = 250;
  const totalW = (cols - 1) * gapX;
  const totalH = (rows - 1) * gapY;
  const rightX = cx + totalW / 2;
  const topY = cy - totalH / 2;

  subFacilities.forEach((sf, idx) => {
    const row = Math.floor(idx / cols);
    const colFromRight = idx % cols;
    result.set(sf.id, {
      x: Math.round((rightX - colFromRight * gapX) / 10) * 10,
      y: Math.round((topY + row * gapY) / 10) * 10,
    });
  });

  return result;
}

/**
 * Builds the complete Entity Master Map graph of Building Icons and Inter-Building Network Links.
 */
export function buildEntityMapGraph(params: {
  subFacilities: readonly SubFacility[];
  sites: readonly SiteFloorPlan[];
  overrides?: Readonly<Record<string, Point>>;
}): EntityMapGraph {
  const { subFacilities, sites, overrides } = params;

  const fallbackCoords = computeEntityMapDistribution(subFacilities, sites, 'hub_spoke');
  const hubSubId = detectPrimaryHubSubId(subFacilities, sites);

  const subByElementId = new Map<string, { subId: string; element: NetworkElement; floor: SiteFloorPlan }>();
  const buildingBySubId = new Map<string, EntityMapBuildingNode>();
  const buildings: EntityMapBuildingNode[] = [];

  for (const sub of subFacilities) {
    const bFloors = sites
      .filter((s) => s.subFacilityId === sub.id)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));

    const connectables: Array<{ element: NetworkElement; floor: SiteFloorPlan }> = [];
    let switchesCount = 0;
    let fiberNodesCount = 0;
    let racksCount = 0;
    let endpointsCount = 0;

    for (const fl of bFloors) {
      for (const el of fl.elements) {
        subByElementId.set(el.id, { subId: sub.id, element: el, floor: fl });
        if (el.type === 'switch') {
          switchesCount += 1;
          connectables.push({ element: el, floor: fl });
        } else if (el.type === 'fiber') {
          fiberNodesCount += 1;
          connectables.push({ element: el, floor: fl });
        } else if (el.type === 'rack') {
          racksCount += 1;
          connectables.push({ element: el, floor: fl });
        } else {
          endpointsCount += 1;
        }
      }
    }

    const resolvedStyle = resolveBuildingGraphicStyle(sub, bFloors, connectables);
    const preset = BUILDING_GRAPHIC_PRESETS[resolvedStyle];
    const fallback = fallbackCoords.get(sub.id) ?? { x: ENTITY_MAP_W / 2, y: ENTITY_MAP_H / 2 };
    const over = overrides?.[sub.id];
    const x =
      over?.x ??
      (typeof sub.mapX === 'number' && Number.isFinite(sub.mapX) ? sub.mapX : fallback.x);
    const y =
      over?.y ??
      (typeof sub.mapY === 'number' && Number.isFinite(sub.mapY) ? sub.mapY : fallback.y);

    // Prefer fiber ODF, then switch, then rack as primary inter-building link endpoint
    const primary =
      connectables.find((c) => c.element.type === 'fiber') ??
      connectables.find((c) => c.element.type === 'switch') ??
      connectables[0];

    const node: EntityMapBuildingNode = {
      subFacility: sub,
      x,
      y,
      resolvedStyle,
      preset,
      floorsCount: Math.max(1, bFloors.length || sub.floorsCount || 1),
      switchesCount,
      fiberNodesCount,
      racksCount,
      endpointsCount,
      connectableElements: connectables,
      primaryConnectableId: primary?.element.id ?? null,
      connectedBuildingIds: [],
      connectedLinksCount: 0,
      isHub: sub.id === hubSubId,
    };

    buildings.push(node);
    buildingBySubId.set(sub.id, node);
  }

  // Collect raw cross-building links first so parallel links between the same two buildings curve neatly apart
  const rawEdges: Array<{
    cable: CableLink;
    floor: SiteFloorPlan;
    srcNode: EntityMapBuildingNode;
    dstNode: EntityMapBuildingNode;
    srcEl: NetworkElement;
    dstEl: NetworkElement;
    srcFloor: SiteFloorPlan;
    dstFloor: SiteFloorPlan;
    pairKey: string;
    cableIdx: number;
  }> = [];

  let cableCounter = 0;
  for (const floor of sites) {
    for (const cable of floor.cables) {
      const srcInfo = subByElementId.get(cable.sourceSwitchId);
      const dstInfo = subByElementId.get(cable.targetElementId);
      if (!srcInfo || !dstInfo) continue;
      if (srcInfo.subId === dstInfo.subId) continue;

      const srcNode = buildingBySubId.get(srcInfo.subId);
      const dstNode = buildingBySubId.get(dstInfo.subId);
      if (!srcNode || !dstNode) continue;

      const pairKey = [srcInfo.subId, dstInfo.subId].sort().join('::');
      rawEdges.push({
        cable,
        floor,
        srcNode,
        dstNode,
        srcEl: srcInfo.element,
        dstEl: dstInfo.element,
        srcFloor: srcInfo.floor,
        dstFloor: dstInfo.floor,
        pairKey,
        cableIdx: cableCounter++,
      });
    }
  }

  const pairCounts = new Map<string, number>();
  const pairSeen = new Map<string, number>();
  for (const r of rawEdges) {
    pairCounts.set(r.pairKey, (pairCounts.get(r.pairKey) ?? 0) + 1);
  }

  const neighborSets = new Map<string, Set<string>>();
  const edges: EntityMapEdge[] = rawEdges.map((r) => {
    const totalInPair = pairCounts.get(r.pairKey) ?? 1;
    const idxInPair = pairSeen.get(r.pairKey) ?? 0;
    pairSeen.set(r.pairKey, idxInPair + 1);

    // Symmetrical perpendicular curve offset so multiple cables between the same two buildings never overlap
    const curveOffset =
      totalInPair === 1
        ? 0
        : (idxInPair - (totalInPair - 1) / 2) * 34;

    const fromPt = { x: r.srcNode.x, y: r.srcNode.y };
    const toPt = { x: r.dstNode.x, y: r.dstNode.y };
    const dx = toPt.x - fromPt.x;
    const dy = toPt.y - fromPt.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const controlPt: Point = {
      x: (fromPt.x + toPt.x) / 2 + nx * curveOffset,
      y: (fromPt.y + toPt.y) / 2 + ny * curveOffset,
    };
    // Quadratic Bezier midpoint at t = 0.5
    const midPt: Point = {
      x: 0.25 * fromPt.x + 0.5 * controlPt.x + 0.25 * toPt.x,
      y: 0.25 * fromPt.y + 0.5 * controlPt.y + 0.25 * toPt.y,
    };

    const anchor = resolveCableAnchor(r.cable, r.floor.elements, r.floor, sites, subFacilities);
    const indoorPts = getCableFullPoints(r.cable, r.floor.elements, r.floor, sites, subFacilities);
    const metrics = calculateCableMetrics(
      indoorPts,
      r.floor.pixelsPerMeter,
      CABLE_SLACK_MULTIPLIER,
      r.cable.cableType,
      anchor?.verticalMeters ?? 0,
      anchor?.interBuildingMeters ?? DEFAULT_INTER_BUILDING_METERS,
      true
    );
    const cableSpec = getCableTypeSpec(r.cable.cableType);
    const extMethod =
      r.cable.extensionMethod ??
      resolveDefaultExtensionMethod(cableSpec.type, true, Boolean(anchor?.isCrossFloor));
    const extensionSpec = getCableExtensionSpec(extMethod);
    const routeColor = getCableRouteColor(r.cable, r.cableIdx, r.floor.cables);

    if (!neighborSets.has(r.srcNode.subFacility.id)) {
      neighborSets.set(r.srcNode.subFacility.id, new Set());
    }
    if (!neighborSets.has(r.dstNode.subFacility.id)) {
      neighborSets.set(r.dstNode.subFacility.id, new Set());
    }
    neighborSets.get(r.srcNode.subFacility.id)!.add(r.dstNode.subFacility.id);
    neighborSets.get(r.dstNode.subFacility.id)!.add(r.srcNode.subFacility.id);
    r.srcNode.connectedLinksCount += 1;
    r.dstNode.connectedLinksCount += 1;

    return {
      cable: r.cable,
      sourceSubId: r.srcNode.subFacility.id,
      targetSubId: r.dstNode.subFacility.id,
      sourceBuildingName: r.srcNode.subFacility.name,
      targetBuildingName: r.dstNode.subFacility.name,
      sourceElementName: r.srcEl.name,
      targetElementName: r.dstEl.name,
      sourceFloorName: r.srcFloor.name,
      targetFloorName: r.dstFloor.name,
      fromPt,
      toPt,
      controlPt,
      midPt,
      curveOffset,
      cableSpec,
      extensionSpec,
      routeColor,
      totalMeters: roundDecimal(metrics.totalMeters, 1),
      interBuildingMeters: roundDecimal(metrics.interBuildingMeters, 1),
      exceedsLimit: metrics.exceedsCat6Limit,
    };
  });

  for (const b of buildings) {
    b.connectedBuildingIds = Array.from(neighborSets.get(b.subFacility.id) ?? []);
  }

  const connectedBuildings = buildings.filter((b) => b.connectedLinksCount > 0).length;
  const totalFiberMeters = roundDecimal(
    edges.filter((e) => e.cableSpec.isFiber).reduce((sum, e) => sum + e.totalMeters, 0),
    1
  );
  const totalCopperMeters = roundDecimal(
    edges.filter((e) => !e.cableSpec.isFiber).reduce((sum, e) => sum + e.totalMeters, 0),
    1
  );

  return {
    buildings,
    edges,
    hubSubId,
    stats: {
      totalBuildings: buildings.length,
      connectedBuildings,
      isolatedBuildings: buildings.length - connectedBuildings,
      totalLinks: edges.length,
      totalFiberMeters,
      totalCopperMeters,
    },
  };
}
