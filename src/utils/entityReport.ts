import {
  getCableExtensionSpec,
  getCableTypeSpec,
  resolveDefaultExtensionMethod,
} from '../data/fiberCatalog';
import {
  CableExtensionMethod,
  CableType,
  ComprehensiveEntityReport,
  EntityCablingByExtensionSummary,
  EntityCablingByTypeSummary,
  EntityFiberDestinationSummary,
  EntityFiberExtensionRow,
  EntityInterBuildingLinkSummary,
  EntityRoomNetworkRow,
  EntitySiteBreakdownSummary,
  EntitySwitchToSwitchLinkRow,
  FacilityProfile,
  FloorRoom,
  NetworkElement,
  ReportConnectionScope,
  SavedEntityReportRow,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  CABLE_ROLL_METERS,
  generateMultiSiteBomReport,
  getSwitchPowerAndPorts,
} from './bomCalculator';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  getCableFullPoints,
  resolveBuildingElement,
  resolveCableAnchor,
} from './geometry';
import { findContainingRoomId, getRoomAreaSqMeters, getRoomZoneSpec } from './roomLayout';
import { resolveRoomExtensionWingId } from './buildingExtensions';
import { formatDecimal, roundDecimal } from './numberFormat';

function resolveElementRoom(
  el: NetworkElement,
  floor: SiteFloorPlan
): FloorRoom | undefined {
  if (el.roomId) {
    const explicit = floor.rooms.find((r) => r.id === el.roomId);
    if (explicit) return explicit;
  }
  const containingId = findContainingRoomId(el.x, el.y, floor.rooms, 8);
  return containingId ? floor.rooms.find((r) => r.id === containingId) : undefined;
}

function getConnectionScopeLabelAr(scope: ReportConnectionScope): string {
  if (scope === 'cross_building') return 'بين المباني / الجهات';
  if (scope === 'cross_floor') return 'بين الأدوار (صاعد)';
  return 'داخل الدور';
}

function formatRoomPointsSummaryAr(acc: {
  wallJacksCount: number;
  keystonePortsCount: number;
  wifiApsCount: number;
  fiberNodesCount: number;
  computersCount: number;
  printersCount: number;
  serversCount: number;
  switchesCount: number;
  racksCount: number;
}): string {
  const parts: string[] = [];
  if (acc.wallJacksCount > 0) {
    parts.push(`${acc.wallJacksCount} مخرج جداري (${acc.keystonePortsCount} RJ45)`);
  }
  if (acc.wifiApsCount > 0) parts.push(`${acc.wifiApsCount} Wi-Fi`);
  if (acc.fiberNodesCount > 0) parts.push(`${acc.fiberNodesCount} ألياف`);
  if (acc.computersCount > 0) parts.push(`${acc.computersCount} حاسب`);
  if (acc.printersCount > 0) parts.push(`${acc.printersCount} طابعة`);
  if (acc.serversCount > 0) parts.push(`${acc.serversCount} سيرفر`);
  if (acc.switchesCount > 0) parts.push(`${acc.switchesCount} سويتش`);
  if (acc.racksCount > 0) parts.push(`${acc.racksCount} كابينة`);
  return parts.length > 0 ? parts.join(' • ') : 'بدون نقاط مضافة';
}

export function buildComprehensiveEntityReport(params: {
  entityId?: string | null;
  facility: FacilityProfile;
  subFacilities: readonly SubFacility[];
  sites: readonly SiteFloorPlan[];
}): ComprehensiveEntityReport {
  const { entityId, facility, subFacilities, sites } = params;
  const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
  const allElements = sites.flatMap((s) => s.elements);
  const allCables = sites.flatMap((s) => s.cables);

  // Preserve registered subFacilities order; group any unassigned floors cleanly
  const siteGroups: Array<{
    subFacilityId: string;
    siteName: string;
    siteCode: string;
    floors: SiteFloorPlan[];
  }> = [];
  const assignedFloorIds = new Set<string>();

  for (const sf of subFacilities) {
    const matchingFloors = sites
      .filter((s) => s.subFacilityId === sf.id)
      .slice()
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    matchingFloors.forEach((f) => assignedFloorIds.add(f.id));
    siteGroups.push({
      subFacilityId: sf.id,
      siteName: sf.name,
      siteCode: sf.code,
      floors: matchingFloors,
    });
  }

  const unassignedFloors = sites
    .filter((s) => !assignedFloorIds.has(s.id))
    .slice()
    .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
  if (unassignedFloors.length > 0) {
    siteGroups.push({
      subFacilityId: 'unassigned',
      siteName: facility.facilityName || 'الموقع الرئيسي',
      siteCode: facility.siteCode || 'MAIN',
      floors: unassignedFloors,
    });
  }

  const byTypeMap = new Map<CableType, EntityCablingByTypeSummary>();
  const byExtMap = new Map<CableExtensionMethod, EntityCablingByExtensionSummary>();
  const crossBuildingLinks: EntityInterBuildingLinkSummary[] = [];
  const fiberExtensions: EntityFiberExtensionRow[] = [];
  const switchToSwitchLinks: EntitySwitchToSwitchLinkRow[] = [];
  const roomNetworkBreakdowns: EntityRoomNetworkRow[] = [];
  const fiberDestMap = new Map<
    string,
    {
      destinationSubFacilityId: string;
      organizationName: string;
      destinationEntityName: string;
      destinationSiteCode: string;
      connectedFromSites: Set<string>;
      destinationRooms: Set<string>;
      fiberLinksCount: number;
      fiberNodesCount: number;
      cableTypesUsed: Set<string>;
      interBuildingFiberMeters: number;
      totalFiberMeters: number;
    }
  >();
  const siteBreakdowns: EntitySiteBreakdownSummary[] = [];

  let totalRooms = 0;
  let totalDesks = 0;
  let totalElementsCount = 0;
  let totalRacks = 0;
  let totalSwitches = 0;
  let totalWallJacks = 0;
  let totalKeystoneJacks = 0;
  let totalWifiAps = 0;
  let totalComputers = 0;
  let totalPrinters = 0;
  let totalFiberNodes = 0;

  let totalCablesCount = 0;
  let sameFloorCablesCount = 0;
  let crossFloorCablesCount = 0;
  let crossBuildingCablesCount = 0;
  let totalHorizontalMeters = 0;
  let totalVerticalMeters = 0;
  let totalInterBuildingMeters = 0;
  let totalCopperMeters = 0;
  let totalFiberMeters = 0;
  let totalCableMeters = 0;
  let overLimitCablesCount = 0;
  let overPoeSwitchesCount = 0;

  for (const group of siteGroups) {
    let roomsCount = 0;
    let desksCount = 0;
    let racksCount = 0;
    let switchesCount = 0;
    let wallJacksCount = 0;
    let keystoneJacksCount = 0;
    let wifiApsCount = 0;
    let computersCount = 0;
    let printersCount = 0;
    let fiberNodesCount = 0;
    let siteElementsCount = 0;

    let siteCablesCount = 0;
    let siteSameFloorCables = 0;
    let siteCrossFloorCables = 0;
    let siteCrossBuildingCables = 0;
    let siteCopperMeters = 0;
    let siteFiberMeters = 0;
    let siteTotalCableMeters = 0;
    let siteOverLimit = 0;
    let siteOverPoe = 0;

    for (const floor of group.floors) {
      roomsCount += floor.rooms.length;
      desksCount += floor.desks.length;
      siteElementsCount += floor.elements.length;

      interface RoomBucket {
        roomId: string | null;
        roomName: string;
        roomZoneLabel: string;
        roomAreaSqM: number;
        wallJacksCount: number;
        keystonePortsCount: number;
        wifiApsCount: number;
        fiberNodesCount: number;
        computersCount: number;
        printersCount: number;
        serversCount: number;
        switchesCount: number;
        racksCount: number;
        cablesCount: number;
        copperMeters: number;
        fiberMeters: number;
        totalCableMeters: number;
      }

      const createRoomBucket = (room: FloorRoom | null): RoomBucket => {
        const extId =
          room && (floor.buildingExtensions?.length ?? 0) > 0
            ? resolveRoomExtensionWingId(room, floor.buildingExtensions, floor.buildingFootprint)
            : null;
        const extWing = extId
          ? (floor.buildingExtensions ?? []).find((e) => e.id === extId)
          : undefined;
        const baseZoneLabel = room ? getRoomZoneSpec(room.zoneKind).labelAr : 'مساحة مفتوحة';
        return {
          roomId: room ? room.id : null,
          roomName: room ? room.name : 'خارج الغرف / مساحات مفتوحة',
          roomZoneLabel: extWing ? `${baseZoneLabel} • ${extWing.name}` : baseZoneLabel,
          roomAreaSqM: room
            ? roundDecimal(getRoomAreaSqMeters(room, floor.pixelsPerMeter), 1)
            : 0,
          wallJacksCount: 0,
          keystonePortsCount: 0,
          wifiApsCount: 0,
          fiberNodesCount: 0,
          computersCount: 0,
          printersCount: 0,
          serversCount: 0,
          switchesCount: 0,
          racksCount: 0,
          cablesCount: 0,
          copperMeters: 0,
          fiberMeters: 0,
          totalCableMeters: 0,
        };
      };

      const roomBucketById = new Map<string, RoomBucket>();
      for (const rm of floor.rooms) {
        roomBucketById.set(rm.id, createRoomBucket(rm));
      }
      const unassignedBucket = createRoomBucket(null);
      const elementRoomById = new Map<string, FloorRoom | undefined>();

      for (const el of floor.elements) {
        const room = resolveElementRoom(el, floor);
        elementRoomById.set(el.id, room);
        const bucket = room ? roomBucketById.get(room.id) ?? unassignedBucket : unassignedBucket;

        if (el.type === 'rack') {
          racksCount += 1;
          bucket.racksCount += 1;
        } else if (el.type === 'switch') {
          switchesCount += 1;
          bucket.switchesCount += 1;
          const swStats = getSwitchPowerAndPorts(el, allElements, allCables);
          if (swStats.isOverPoeBudget) siteOverPoe += 1;
        } else if (el.type === 'wallJack') {
          const portsDelta = el.jackVariant === 'dual' ? 2 : 1;
          wallJacksCount += 1;
          keystoneJacksCount += portsDelta;
          bucket.wallJacksCount += 1;
          bucket.keystonePortsCount += portsDelta;
        } else if (el.type === 'wifiAp') {
          wifiApsCount += 1;
          bucket.wifiApsCount += 1;
        } else if (el.type === 'computer') {
          computersCount += 1;
          bucket.computersCount += 1;
        } else if (el.type === 'printer') {
          printersCount += 1;
          bucket.printersCount += 1;
        } else if (el.type === 'server') {
          bucket.serversCount += 1;
        } else if (el.type === 'fiber') {
          fiberNodesCount += 1;
          bucket.fiberNodesCount += 1;
        }
      }

      for (const cable of floor.cables) {
        const anchor = resolveCableAnchor(cable, floor.elements, floor, sites, subFacilities);
        const pts = getCableFullPoints(cable, floor.elements, floor, sites, subFacilities);
        const metrics = calculateCableMetrics(
          pts,
          floor.pixelsPerMeter,
          CABLE_SLACK_MULTIPLIER,
          cable.cableType,
          anchor?.verticalMeters ?? 0,
          anchor?.interBuildingMeters ?? 0,
          Boolean(anchor?.isCrossBuilding),
          Boolean(anchor?.isSameRack)
        );
        const spec = getCableTypeSpec(cable.cableType);
        const extMethod =
          cable.extensionMethod ??
          resolveDefaultExtensionMethod(
            spec.type,
            Boolean(anchor?.isCrossBuilding),
            Boolean(anchor?.isCrossFloor)
          );
        const extSpec = getCableExtensionSpec(extMethod);

        siteCablesCount += 1;
        totalCablesCount += 1;

        const connScope: ReportConnectionScope = anchor?.isCrossBuilding
          ? 'cross_building'
          : anchor?.isCrossFloor
          ? 'cross_floor'
          : 'same_floor';

        if (connScope === 'cross_building') {
          siteCrossBuildingCables += 1;
          crossBuildingCablesCount += 1;
        } else if (connScope === 'cross_floor') {
          siteCrossFloorCables += 1;
          crossFloorCablesCount += 1;
        } else {
          siteSameFloorCables += 1;
          sameFloorCablesCount += 1;
        }

        if (spec.isFiber) {
          siteFiberMeters += metrics.totalMeters;
          totalFiberMeters += metrics.totalMeters;
        } else {
          siteCopperMeters += metrics.totalMeters;
          totalCopperMeters += metrics.totalMeters;
        }

        siteTotalCableMeters += metrics.totalMeters;
        totalCableMeters += metrics.totalMeters;
        totalHorizontalMeters += metrics.horizontalMeters;
        totalVerticalMeters += metrics.verticalMeters;
        totalInterBuildingMeters += metrics.interBuildingMeters;

        // Attribute cable length cleanly to the target element's room on this floor
        const targetRoom = anchor
          ? elementRoomById.get(anchor.targetElement.id) ??
            resolveElementRoom(anchor.targetElement, floor)
          : undefined;
        const targetBucket = targetRoom
          ? roomBucketById.get(targetRoom.id) ?? unassignedBucket
          : unassignedBucket;
        targetBucket.cablesCount += 1;
        targetBucket.totalCableMeters += metrics.totalMeters;
        if (spec.isFiber) {
          targetBucket.fiberMeters += metrics.totalMeters;
        } else {
          targetBucket.copperMeters += metrics.totalMeters;
        }

        if (metrics.exceedsCat6Limit) {
          siteOverLimit += 1;
          overLimitCablesCount += 1;
        }

        const prevType = byTypeMap.get(spec.type) ?? {
          cableType: spec.type,
          labelAr: spec.labelAr,
          shortCode: spec.shortCode,
          isFiber: spec.isFiber,
          count: 0,
          horizontalMeters: 0,
          verticalMeters: 0,
          interBuildingMeters: 0,
          totalMeters: 0,
          overLimitCount: 0,
        };
        byTypeMap.set(spec.type, {
          ...prevType,
          count: prevType.count + 1,
          horizontalMeters: prevType.horizontalMeters + metrics.horizontalMeters,
          verticalMeters: prevType.verticalMeters + metrics.verticalMeters,
          interBuildingMeters: prevType.interBuildingMeters + metrics.interBuildingMeters,
          totalMeters: prevType.totalMeters + metrics.totalMeters,
          overLimitCount: prevType.overLimitCount + (metrics.exceedsCat6Limit ? 1 : 0),
        });

        const prevExt = byExtMap.get(extMethod) ?? {
          method: extMethod,
          labelAr: extSpec.labelAr,
          shortLabelAr: extSpec.shortLabelAr,
          count: 0,
          totalMeters: 0,
          interBuildingMeters: 0,
        };
        byExtMap.set(extMethod, {
          ...prevExt,
          count: prevExt.count + 1,
          totalMeters: prevExt.totalMeters + metrics.totalMeters,
          interBuildingMeters: prevExt.interBuildingMeters + metrics.interBuildingMeters,
        });

        const srcResolved = anchor
          ? resolveBuildingElement(cable.sourceSwitchId, floor, sites)
          : undefined;
        const srcFloor = srcResolved?.floor ?? anchor?.sourceFloor ?? floor;
        const sourceSub = srcFloor.subFacilityId ? subById.get(srcFloor.subFacilityId) : undefined;
        const sourceSiteName = sourceSub?.name ?? group.siteName;
        const sourceSiteCode = sourceSub?.code ?? group.siteCode;
        const sourceRoom = anchor ? resolveElementRoom(anchor.sourceElement, srcFloor) : undefined;
        const sourceRoomName = sourceRoom?.name ?? 'خارج الغرف / ممر عام';
        const targetRoomName = targetRoom?.name ?? 'خارج الغرف / ممر عام';

        if (anchor?.isCrossBuilding) {
          crossBuildingLinks.push({
            cableId: cable.id,
            sourceName: anchor.sourceElement.name,
            sourceSiteName: sourceSub?.name ?? anchor.sourceFloor?.name ?? 'موقع مصدر',
            sourceFloorName: anchor.sourceFloor?.name ?? '',
            targetName: anchor.targetElement.name,
            targetSiteName: group.siteName,
            targetFloorName: floor.name,
            cableType: spec.type,
            cableTypeLabel: spec.labelAr,
            extensionMethod: extMethod,
            extensionMethodLabel: extSpec.labelAr,
            horizontalMeters: roundDecimal(metrics.horizontalMeters, 1),
            verticalMeters: roundDecimal(metrics.verticalMeters, 1),
            interBuildingMeters: roundDecimal(metrics.interBuildingMeters, 1),
            totalMeters: roundDecimal(metrics.totalMeters, 1),
            exceedsLimit: metrics.exceedsCat6Limit,
          });
        }

        // Fiber Extensions & Connected Destinations Report
        if (
          anchor &&
          (spec.isFiber ||
            anchor.sourceElement.type === 'fiber' ||
            anchor.targetElement.type === 'fiber')
        ) {
          fiberExtensions.push({
            cableId: cable.id,
            sourceSiteName,
            sourceSiteCode,
            sourceFloorName: srcFloor.name,
            sourceRoomName,
            sourceElementName: anchor.sourceElement.name,
            sourceElementType: anchor.sourceElement.type,
            destinationEntityName: group.siteName,
            destinationSiteCode: group.siteCode,
            destinationFloorName: floor.name,
            destinationRoomName: targetRoomName,
            destinationElementName: anchor.targetElement.name,
            destinationElementType: anchor.targetElement.type,
            connectionScope: connScope,
            connectionScopeLabelAr: getConnectionScopeLabelAr(connScope),
            cableType: spec.type,
            cableTypeLabel: spec.labelAr,
            shortCode: spec.shortCode,
            extensionMethod: extMethod,
            extensionMethodLabel: extSpec.labelAr,
            horizontalMeters: roundDecimal(metrics.horizontalMeters, 1),
            verticalMeters: roundDecimal(metrics.verticalMeters, 1),
            interBuildingMeters: roundDecimal(metrics.interBuildingMeters, 1),
            totalMeters: roundDecimal(metrics.totalMeters, 1),
            exceedsLimit: metrics.exceedsCat6Limit,
          });

          const destEntry = fiberDestMap.get(group.subFacilityId) ?? {
            destinationSubFacilityId: group.subFacilityId,
            organizationName: facility.organizationName,
            destinationEntityName: group.siteName,
            destinationSiteCode: group.siteCode,
            connectedFromSites: new Set<string>(),
            destinationRooms: new Set<string>(),
            fiberLinksCount: 0,
            fiberNodesCount: 0,
            cableTypesUsed: new Set<string>(),
            interBuildingFiberMeters: 0,
            totalFiberMeters: 0,
          };
          destEntry.connectedFromSites.add(sourceSiteName);
          if (targetRoom?.name) destEntry.destinationRooms.add(targetRoom.name);
          destEntry.fiberLinksCount += 1;
          destEntry.cableTypesUsed.add(spec.shortCode);
          destEntry.interBuildingFiberMeters += metrics.interBuildingMeters;
          destEntry.totalFiberMeters += metrics.totalMeters;
          fiberDestMap.set(group.subFacilityId, destEntry);
        }

        // Switch-to-Switch Interconnection Report
        if (
          anchor &&
          anchor.sourceElement.type === 'switch' &&
          anchor.targetElement.type === 'switch'
        ) {
          const sharedRackEl = anchor.isSameRack
            ? floor.elements.find((e) => e.type === 'rack' && e.id === anchor.sharedRackId)
            : undefined;
          const scopeLabelAr = anchor.isSameRack
            ? `داخل نفس الكابينة (${sharedRackEl?.name ?? 'كابينة'})`
            : getConnectionScopeLabelAr(connScope);
          switchToSwitchLinks.push({
            cableId: cable.id,
            sourceSwitchId: anchor.sourceElement.id,
            sourceSwitchName: anchor.sourceElement.name,
            sourceSiteName,
            sourceSiteCode,
            sourceFloorName: srcFloor.name,
            sourceRoomName,
            sourceSwitchPorts: anchor.sourceElement.ports ?? 24,
            targetSwitchId: anchor.targetElement.id,
            targetSwitchName: anchor.targetElement.name,
            targetSiteName: group.siteName,
            targetSiteCode: group.siteCode,
            targetFloorName: floor.name,
            targetRoomName,
            targetSwitchPorts: anchor.targetElement.ports ?? 24,
            connectionScope: connScope,
            connectionScopeLabelAr: scopeLabelAr,
            cableType: spec.type,
            cableTypeLabel: spec.labelAr,
            shortCode: spec.shortCode,
            isFiber: spec.isFiber,
            extensionMethod: extMethod,
            extensionMethodLabel: extSpec.labelAr,
            horizontalMeters: roundDecimal(metrics.horizontalMeters, 1),
            verticalMeters: roundDecimal(metrics.verticalMeters, 1),
            interBuildingMeters: roundDecimal(metrics.interBuildingMeters, 1),
            totalMeters: roundDecimal(metrics.totalMeters, 1),
            exceedsLimit: metrics.exceedsCat6Limit,
          });
        }
      }

      const emitRoomRow = (bucket: RoomBucket) => {
        const totalNetworkPoints =
          bucket.keystonePortsCount +
          bucket.wifiApsCount +
          bucket.fiberNodesCount +
          bucket.computersCount +
          bucket.printersCount +
          bucket.serversCount;
        roomNetworkBreakdowns.push({
          rowKey: `${floor.id}:${bucket.roomId ?? '__unassigned__'}`,
          organizationName: facility.organizationName,
          facilityName: facility.facilityName,
          subFacilityId: group.subFacilityId,
          siteName: group.siteName,
          siteCode: group.siteCode,
          floorId: floor.id,
          floorName: floor.name,
          floorCode: floor.siteCode,
          roomId: bucket.roomId,
          roomName: bucket.roomName,
          roomZoneLabel: bucket.roomZoneLabel,
          roomAreaSqM: bucket.roomAreaSqM,
          wallJacksCount: bucket.wallJacksCount,
          keystonePortsCount: bucket.keystonePortsCount,
          wifiApsCount: bucket.wifiApsCount,
          fiberNodesCount: bucket.fiberNodesCount,
          computersCount: bucket.computersCount,
          printersCount: bucket.printersCount,
          serversCount: bucket.serversCount,
          switchesCount: bucket.switchesCount,
          racksCount: bucket.racksCount,
          totalNetworkPoints,
          cablesCount: bucket.cablesCount,
          copperMeters: roundDecimal(bucket.copperMeters, 1),
          fiberMeters: roundDecimal(bucket.fiberMeters, 1),
          totalCableMeters: roundDecimal(bucket.totalCableMeters, 1),
          pointsSummaryAr: formatRoomPointsSummaryAr(bucket),
        });
      };

      for (const rm of floor.rooms) {
        const b = roomBucketById.get(rm.id);
        if (b) emitRoomRow(b);
      }
      const hasUnassignedActivity =
        unassignedBucket.wallJacksCount +
          unassignedBucket.wifiApsCount +
          unassignedBucket.fiberNodesCount +
          unassignedBucket.computersCount +
          unassignedBucket.printersCount +
          unassignedBucket.serversCount +
          unassignedBucket.switchesCount +
          unassignedBucket.racksCount +
          unassignedBucket.cablesCount >
        0;
      if (hasUnassignedActivity) {
        emitRoomRow(unassignedBucket);
      }
    }

    if (fiberDestMap.has(group.subFacilityId)) {
      fiberDestMap.get(group.subFacilityId)!.fiberNodesCount = fiberNodesCount;
    }

    const roundedSiteCopper = roundDecimal(siteCopperMeters, 1);
    const roundedSiteFiber = roundDecimal(siteFiberMeters, 1);
    const roundedSiteTotal = roundDecimal(siteTotalCableMeters, 1);

    siteBreakdowns.push({
      subFacilityId: group.subFacilityId,
      siteName: group.siteName,
      siteCode: group.siteCode,
      floorsCount: group.floors.length,
      roomsCount,
      desksCount,
      racksCount,
      switchesCount,
      wallJacksCount,
      keystoneJacksCount,
      wifiApsCount,
      computersCount,
      printersCount,
      fiberNodesCount,
      totalElementsCount: siteElementsCount,
      cablesCount: siteCablesCount,
      sameFloorCablesCount: siteSameFloorCables,
      crossFloorCablesCount: siteCrossFloorCables,
      crossBuildingCablesCount: siteCrossBuildingCables,
      copperMeters: roundedSiteCopper,
      fiberMeters: roundedSiteFiber,
      totalCableMeters: roundedSiteTotal,
      cableRolls305m: roundedSiteCopper > 0 ? Math.ceil(roundedSiteCopper / CABLE_ROLL_METERS) : 0,
      overLimitCablesCount: siteOverLimit,
      overPoeSwitchesCount: siteOverPoe,
    });

    totalRooms += roomsCount;
    totalDesks += desksCount;
    totalElementsCount += siteElementsCount;
    totalRacks += racksCount;
    totalSwitches += switchesCount;
    totalWallJacks += wallJacksCount;
    totalKeystoneJacks += keystoneJacksCount;
    totalWifiAps += wifiApsCount;
    totalComputers += computersCount;
    totalPrinters += printersCount;
    totalFiberNodes += fiberNodesCount;
    overPoeSwitchesCount += siteOverPoe;
  }

  const roundedCopper = roundDecimal(totalCopperMeters, 1);
  const cablingByType = Array.from(byTypeMap.values())
    .map((row) => ({
      ...row,
      horizontalMeters: roundDecimal(row.horizontalMeters, 1),
      verticalMeters: roundDecimal(row.verticalMeters, 1),
      interBuildingMeters: roundDecimal(row.interBuildingMeters, 1),
      totalMeters: roundDecimal(row.totalMeters, 1),
    }))
    .sort((a, b) => Number(a.isFiber) - Number(b.isFiber) || b.totalMeters - a.totalMeters);

  const cablingByExtension = Array.from(byExtMap.values())
    .map((row) => ({
      ...row,
      totalMeters: roundDecimal(row.totalMeters, 1),
      interBuildingMeters: roundDecimal(row.interBuildingMeters, 1),
    }))
    .sort((a, b) => b.totalMeters - a.totalMeters);

  const fiberDestinations: EntityFiberDestinationSummary[] = Array.from(fiberDestMap.values())
    .map((entry) => ({
      destinationSubFacilityId: entry.destinationSubFacilityId,
      organizationName: entry.organizationName,
      destinationEntityName: entry.destinationEntityName,
      destinationSiteCode: entry.destinationSiteCode,
      connectedFromSites: Array.from(entry.connectedFromSites),
      destinationRooms: Array.from(entry.destinationRooms),
      fiberLinksCount: entry.fiberLinksCount,
      fiberNodesCount: entry.fiberNodesCount,
      cableTypesUsed: Array.from(entry.cableTypesUsed),
      interBuildingFiberMeters: roundDecimal(entry.interBuildingFiberMeters, 1),
      totalFiberMeters: roundDecimal(entry.totalFiberMeters, 1),
    }))
    .sort((a, b) => b.totalFiberMeters - a.totalFiberMeters);

  const bomReport = generateMultiSiteBomReport(
    [...sites],
    `التقرير الشامل للكيان (${siteBreakdowns.length} مواقع • ${sites.length} أدوار)`,
    facility.siteCode,
    facility
  );

  return {
    entityId,
    facility,
    generatedAtIso: new Date().toISOString(),
    sitesCount: siteBreakdowns.length,
    floorsCount: sites.length,
    roomsCount: totalRooms,
    desksCount: totalDesks,
    totalElementsCount,
    racksCount: totalRacks,
    switchesCount: totalSwitches,
    wallJacksCount: totalWallJacks,
    keystoneJacksCount: totalKeystoneJacks,
    wifiApsCount: totalWifiAps,
    computersCount: totalComputers,
    printersCount: totalPrinters,
    fiberNodesCount: totalFiberNodes,
    totalCablesCount,
    sameFloorCablesCount,
    crossFloorCablesCount,
    crossBuildingCablesCount,
    totalHorizontalMeters: roundDecimal(totalHorizontalMeters, 1),
    totalVerticalMeters: roundDecimal(totalVerticalMeters, 1),
    totalInterBuildingMeters: roundDecimal(totalInterBuildingMeters, 1),
    totalCopperMeters: roundedCopper,
    totalFiberMeters: roundDecimal(totalFiberMeters, 1),
    totalCableMeters: roundDecimal(totalCableMeters, 1),
    cableRolls305m: roundedCopper > 0 ? Math.ceil(roundedCopper / CABLE_ROLL_METERS) : 0,
    overLimitCablesCount,
    overPoeSwitchesCount,
    siteBreakdowns,
    cablingByType,
    cablingByExtension,
    crossBuildingLinks,
    fiberExtensions,
    fiberDestinations,
    switchToSwitchLinks,
    roomNetworkBreakdowns,
    bomReport,
  };
}

export function comprehensiveReportToCsv(
  report: ComprehensiveEntityReport,
  systemEntities?: readonly SavedEntityReportRow[]
): string {
  const esc = (v: string | number | undefined | null) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines: string[] = [];
  lines.push('التقرير الهندسي الشامل للكيان والمواقع والتمديدات');
  lines.push(`الجهة,${esc(report.facility.organizationName)}`);
  lines.push(`اسم الكيان / المنشأة,${esc(report.facility.facilityName)}`);
  lines.push(`كود الكيان,${esc(report.facility.siteCode)}`);
  lines.push(`نوع المنشأة,${esc(report.facility.facilityType)}`);
  if (report.facility.city) lines.push(`المدينة,${esc(report.facility.city)}`);
  if (report.facility.address) lines.push(`العنوان,${esc(report.facility.address)}`);
  if (report.facility.contactEngineer) {
    lines.push(`المهندس المسؤول,${esc(report.facility.contactEngineer)}`);
  }
  if (report.facility.referenceNumber) {
    lines.push(`رقم المرجع,${esc(report.facility.referenceNumber)}`);
  }
  lines.push(`تاريخ الإصدار,${esc(report.generatedAtIso)}`);
  lines.push(`عدد المواقع / المباني,${report.sitesCount}`);
  lines.push(`إجمالي الأدوار,${report.floorsCount}`);
  lines.push(`إجمالي الغرف,${report.roomsCount}`);
  lines.push(`إجمالي المكونات والأجهزة,${report.totalElementsCount}`);
  lines.push(`إجمالي مسارات التمديد,${report.totalCablesCount}`);
  lines.push(`إجمالي أطوال التمديدات (+15% أمان بالمتر),${formatDecimal(report.totalCableMeters, 1)}`);
  lines.push(`التمديدات النحاسية (متر),${formatDecimal(report.totalCopperMeters, 1)}`);
  lines.push(`لفات الكيبل النحاسي (305م),${report.cableRolls305m}`);
  lines.push(`تمديدات الألياف البصرية (متر),${formatDecimal(report.totalFiberMeters, 1)}`);
  lines.push('');

  lines.push('1. تفصيل المواقع / المباني التابعة للكيان');
  lines.push(
    [
      'الموقع / المبنى',
      'الكود',
      'الأدوار',
      'الغرف',
      'الكبائن',
      'السويتشات',
      'نقاط الجدار',
      'نقاط Wi-Fi',
      'مسارات التمديد',
      'الربط بين المباني',
      'نحاسي (م)',
      'ألياف (م)',
      'إجمالي التمديدات (+15%)',
      'لفات 305م',
      'تجاوزات',
    ].join(',')
  );
  for (const s of report.siteBreakdowns) {
    lines.push(
      [
        esc(s.siteName),
        esc(s.siteCode),
        s.floorsCount,
        s.roomsCount,
        s.racksCount,
        s.switchesCount,
        s.wallJacksCount,
        s.wifiApsCount,
        s.cablesCount,
        s.crossBuildingCablesCount,
        formatDecimal(s.copperMeters, 1),
        formatDecimal(s.fiberMeters, 1),
        formatDecimal(s.totalCableMeters, 1),
        s.cableRolls305m,
        s.overLimitCablesCount + s.overPoeSwitchesCount,
      ].join(',')
    );
  }
  lines.push('');

  lines.push('2. إجمالي التمديدات حسب نوع الكيبل / الألياف');
  lines.push(
    [
      'نوع الكيبل / الألياف',
      'التصنيف',
      'عدد المسارات',
      'أفقي (م)',
      'صاعد رأسي (م)',
      'خارجي بين المباني (م)',
      'الإجمالي (+15%)',
      'تجاوز الحد',
    ].join(',')
  );
  for (const t of report.cablingByType) {
    lines.push(
      [
        esc(t.labelAr),
        esc(t.isFiber ? 'ألياف بصرية' : 'كيبل نحاسي'),
        t.count,
        formatDecimal(t.horizontalMeters, 1),
        formatDecimal(t.verticalMeters, 1),
        formatDecimal(t.interBuildingMeters, 1),
        formatDecimal(t.totalMeters, 1),
        t.overLimitCount,
      ].join(',')
    );
  }
  lines.push('');

  lines.push('3. إجمالي التمديدات حسب طريقة التمديد الهندسي');
  lines.push(['طريقة التمديد', 'عدد المسارات', 'المسار بين المباني (م)', 'الإجمالي (+15% بالمتر)'].join(','));
  for (const e of report.cablingByExtension) {
    lines.push(
      [
        esc(e.labelAr),
        e.count,
        formatDecimal(e.interBuildingMeters, 1),
        formatDecimal(e.totalMeters, 1),
      ].join(',')
    );
  }

  if (report.crossBuildingLinks.length > 0) {
    lines.push('');
    lines.push('4. روابط الربط بين المواقع والمباني');
    lines.push(
      ['المصدر', 'الموقع المصدر', 'الهدف', 'الموقع الهدف', 'نوع الكيبل', 'طريقة التمديد', 'الطول الإجمالي (م)'].join(',')
    );
    for (const l of report.crossBuildingLinks) {
      lines.push(
        [
          esc(l.sourceName),
          esc(l.sourceSiteName),
          esc(l.targetName),
          esc(l.targetSiteName),
          esc(l.cableTypeLabel),
          esc(l.extensionMethodLabel),
          formatDecimal(l.totalMeters, 1),
        ].join(',')
      );
    }
  }

  if (report.fiberDestinations.length > 0 || report.fiberExtensions.length > 0) {
    lines.push('');
    lines.push('4أ. الجهات والمباني التي تم توصيل الألياف البصرية إليها');
    lines.push(
      [
        'الجهة المالكة',
        'الجهة / المبنى الموصل إليه الألياف',
        'الكود',
        'المصدر / المواقع المرتبطة',
        'الغرف الموصلة',
        'عدد مسارات الألياف',
        'أنواع الألياف',
        'الألياف الخارجية (م)',
        'إجمالي أمتار الألياف (+15%)',
      ].join(',')
    );
    for (const fd of report.fiberDestinations) {
      lines.push(
        [
          esc(fd.organizationName),
          esc(fd.destinationEntityName),
          esc(fd.destinationSiteCode),
          esc(fd.connectedFromSites.join(' / ')),
          esc(fd.destinationRooms.join(' / ') || '—'),
          fd.fiberLinksCount,
          esc(fd.cableTypesUsed.join(' / ')),
          formatDecimal(fd.interBuildingFiberMeters, 1),
          formatDecimal(fd.totalFiberMeters, 1),
        ].join(',')
      );
    }

    lines.push('');
    lines.push('4ب. تفاصيل مسارات تمديدات الألياف البصرية');
    lines.push(
      [
        'المصدر (المبنى / الدور / الجهاز)',
        'الجهة / المبنى الموصل إليه',
        'الدور / الغرفة الموصل إليها',
        'النقطة الهدف',
        'نطاق الربط',
        'نوع الألياف',
        'طريقة التمديد',
        'أفقي (م)',
        'رأسي (م)',
        'خارجي (م)',
        'الإجمالي (+15% م)',
      ].join(',')
    );
    for (const fe of report.fiberExtensions) {
      lines.push(
        [
          esc(`${fe.sourceSiteName} / ${fe.sourceFloorName} / ${fe.sourceElementName}`),
          esc(`${fe.destinationEntityName} (${fe.destinationSiteCode})`),
          esc(`${fe.destinationFloorName} / ${fe.destinationRoomName}`),
          esc(fe.destinationElementName),
          esc(fe.connectionScopeLabelAr),
          esc(fe.cableTypeLabel),
          esc(fe.extensionMethodLabel),
          formatDecimal(fe.horizontalMeters, 1),
          formatDecimal(fe.verticalMeters, 1),
          formatDecimal(fe.interBuildingMeters, 1),
          formatDecimal(fe.totalMeters, 1),
        ].join(',')
      );
    }
  }

  if (report.switchToSwitchLinks.length > 0) {
    lines.push('');
    lines.push('5. تقرير اتصال سويتش بسويتش آخر (Switch-to-Switch Uplinks)');
    lines.push(
      [
        'السويتش المصدر',
        'المبنى / الدور / الغرفة (المصدر)',
        'السويتش الهدف',
        'المبنى / الدور / الغرفة (الهدف)',
        'نطاق الاتصال',
        'نوع الكيبل',
        'طريقة التمديد',
        'الطول الإجمالي (+15% م)',
        'الحالة',
      ].join(',')
    );
    for (const sw of report.switchToSwitchLinks) {
      lines.push(
        [
          esc(`${sw.sourceSwitchName} (${sw.sourceSwitchPorts}P)`),
          esc(`${sw.sourceSiteName} / ${sw.sourceFloorName} / ${sw.sourceRoomName}`),
          esc(`${sw.targetSwitchName} (${sw.targetSwitchPorts}P)`),
          esc(`${sw.targetSiteName} / ${sw.targetFloorName} / ${sw.targetRoomName}`),
          esc(sw.connectionScopeLabelAr),
          esc(sw.cableTypeLabel),
          esc(sw.extensionMethodLabel),
          formatDecimal(sw.totalMeters, 1),
          esc(sw.exceedsLimit ? 'يتجاوز الحد' : 'مطابق'),
        ].join(',')
      );
    }
  }

  if (report.roomNetworkBreakdowns.length > 0) {
    lines.push('');
    lines.push('6. جدول بيانات الجهات والغرف وعدد النقاط الشبكية والأمتار الممددة');
    lines.push(
      [
        'الجهة',
        'المبنى / الموقع',
        'الدور',
        'الغرفة / المساحة',
        'التصنيف',
        'المساحة (م²)',
        'إجمالي النقاط الشبكية',
        'مخارج جدارية',
        'منافذ RJ45',
        'Wi-Fi',
        'ألياف',
        'حاسب',
        'طابعة',
        'سيرفر',
        'سويتشات',
        'كبائن',
        'عدد المسارات',
        'نحاسي (م)',
        'ألياف (م)',
        'إجمالي الأمتار الممددة (+15%)',
        'تفصيل النقاط في الغرفة',
      ].join(',')
    );
    for (const rm of report.roomNetworkBreakdowns) {
      lines.push(
        [
          esc(rm.organizationName),
          esc(`${rm.siteName} (${rm.siteCode})`),
          esc(rm.floorName),
          esc(rm.roomName),
          esc(rm.roomZoneLabel),
          formatDecimal(rm.roomAreaSqM, 1),
          rm.totalNetworkPoints,
          rm.wallJacksCount,
          rm.keystonePortsCount,
          rm.wifiApsCount,
          rm.fiberNodesCount,
          rm.computersCount,
          rm.printersCount,
          rm.serversCount,
          rm.switchesCount,
          rm.racksCount,
          rm.cablesCount,
          formatDecimal(rm.copperMeters, 1),
          formatDecimal(rm.fiberMeters, 1),
          formatDecimal(rm.totalCableMeters, 1),
          esc(rm.pointsSummaryAr),
        ].join(',')
      );
    }
  }

  if (systemEntities && systemEntities.length > 0) {
    lines.push('');
    lines.push('7. ملخص كافة الكيانات المسجلة في النظام (SQLite)');
    lines.push(
      ['الجهة', 'الكيان', 'الكود', 'النوع', 'عدد المواقع', 'الأدوار', 'الأجهزة', 'المسارات', 'إجمالي التمديدات (م)'].join(',')
    );
    for (const ent of systemEntities) {
      lines.push(
        [
          esc(ent.organizationName),
          esc(ent.facilityName),
          esc(ent.siteCode),
          esc(ent.facilityType),
          ent.sitesCount,
          ent.floorsCount,
          ent.elementsCount,
          ent.cablesCount,
          formatDecimal(ent.totalCableMeters, 1),
        ].join(',')
      );
    }
  }

  lines.push('');
  lines.push('8. بنود جدول الكميات الموحد (Auto-BOM)');
  lines.push(['الفئة', 'البند', 'المواصفات', 'الكمية', 'الوحدة', 'ملاحظات'].join(','));
  for (const item of report.bomReport.lineItems) {
    lines.push(
      [
        esc(item.category),
        esc(item.itemName),
        esc(item.spec),
        item.unit === 'متر' ? formatDecimal(item.quantity, 1) : item.quantity,
        esc(item.unit),
        esc(item.notes ?? ''),
      ].join(',')
    );
  }

  return `\uFEFF${lines.join('\n')}`;
}

function escapeXml(value: string | number | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

type ExcelCellValue =
  | string
  | number
  | { value: string | number; style?: 'Title' | 'Header' | 'Cell' | 'Num' | 'Total' | 'Alert' };

function buildExcelWorksheetXml(
  sheetName: string,
  rows: ExcelCellValue[][],
  colWidths?: number[]
): string {
  // Excel sheet names max 31 chars, no []:*?/\
  const safeName = sheetName.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet';
  const colsXml = (colWidths ?? [])
    .map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`)
    .join('');

  const rowsXml = rows
    .map((row) => {
      const cellsXml = row
        .map((cell) => {
          const isObj = typeof cell === 'object' && cell !== null;
          const rawVal = isObj ? cell.value : cell;
          const styleId = isObj && cell.style ? cell.style : typeof rawVal === 'number' ? 'Num' : 'Cell';
          const isNumber = typeof rawVal === 'number' && Number.isFinite(rawVal);
          const dataType = isNumber ? 'Number' : 'String';
          return `<Cell ss:StyleID="${styleId}"><Data ss:Type="${dataType}">${escapeXml(
            isNumber ? rawVal : String(rawVal ?? '')
          )}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cellsXml}</Row>`;
    })
    .join('\n');

  return `<Worksheet ss:Name="${escapeXml(safeName)}" ss:RightToLeft="1">
  <Table>
    ${colsXml}
    ${rowsXml}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
    <DisplayRightToLeft/>
  </WorksheetOptions>
</Worksheet>`;
}

/**
 * Generates a native multi-sheet RTL Microsoft Excel Workbook (SpreadsheetML `.xls`)
 * containing dedicated sheets for:
 * 1. Entities & Buildings Summary (الجهات والمباني)
 * 2. Per-Room Network Points & Extended Meters (الغرف والنقاط والأمتار)
 * 3. Fiber Extensions & Connected Destinations (تمديدات الألياف والجهات)
 * 4. Switch-to-Switch Interconnections (اتصال سويتش بسويتش)
 * 5. Cabling by Type & Extension Method
 * 6. Consolidated Auto-BOM
 */
export function comprehensiveReportToExcelXml(
  report: ComprehensiveEntityReport,
  systemEntities?: readonly SavedEntityReportRow[]
): string {
  const h = (text: string): ExcelCellValue => ({ value: text, style: 'Header' });
  const t = (text: string): ExcelCellValue => ({ value: text, style: 'Title' });
  const tot = (value: string | number): ExcelCellValue => ({ value, style: 'Total' });

  // Sheet 1: Entities & Buildings Data Table
  const entityRows: ExcelCellValue[][] = [
    [t(`جدول بيانات الجهات والمباني — ${report.facility.organizationName} / ${report.facility.facilityName}`)],
    [
      `الجهة: ${report.facility.organizationName}`,
      `الكيان: ${report.facility.facilityName}`,
      `الكود: ${report.facility.siteCode}`,
      `المدينة: ${report.facility.city || '—'}`,
      `تاريخ الإصدار: ${report.generatedAtIso.slice(0, 10)}`,
    ],
    [],
    [
      h('الجهة'),
      h('الكيان / المنشأة'),
      h('المبنى / الموقع'),
      h('الكود'),
      h('عدد الأدوار'),
      h('عدد الغرف'),
      h('إجمالي نقاط الشبكة'),
      h('المخارج الجدارية'),
      h('منافذ RJ45'),
      h('نقاط Wi-Fi'),
      h('نقاط الألياف'),
      h('السويتشات'),
      h('الكبائن'),
      h('عدد المسارات'),
      h('النحاسي (م)'),
      h('الألياف (م)'),
      h('إجمالي الأمتار الممددة (+15%)'),
      h('لفات 305م'),
    ],
  ];

  let grandNetworkPoints = 0;
  for (const s of report.siteBreakdowns) {
    const siteNetworkPoints =
      s.keystoneJacksCount + s.wifiApsCount + s.fiberNodesCount + s.computersCount + s.printersCount;
    grandNetworkPoints += siteNetworkPoints;
    entityRows.push([
      report.facility.organizationName,
      report.facility.facilityName,
      s.siteName,
      s.siteCode,
      s.floorsCount,
      s.roomsCount,
      siteNetworkPoints,
      s.wallJacksCount,
      s.keystoneJacksCount,
      s.wifiApsCount,
      s.fiberNodesCount,
      s.switchesCount,
      s.racksCount,
      s.cablesCount,
      s.copperMeters,
      s.fiberMeters,
      s.totalCableMeters,
      s.cableRolls305m,
    ]);
  }

  entityRows.push([
    tot('الإجمالي العام'),
    tot(report.facility.facilityName),
    tot(`${report.sitesCount} مباني`),
    tot(report.facility.siteCode),
    tot(report.floorsCount),
    tot(report.roomsCount),
    tot(grandNetworkPoints),
    tot(report.wallJacksCount),
    tot(report.keystoneJacksCount),
    tot(report.wifiApsCount),
    tot(report.fiberNodesCount),
    tot(report.switchesCount),
    tot(report.racksCount),
    tot(report.totalCablesCount),
    tot(report.totalCopperMeters),
    tot(report.totalFiberMeters),
    tot(report.totalCableMeters),
    tot(report.cableRolls305m),
  ]);

  if (systemEntities && systemEntities.length > 0) {
    entityRows.push([]);
    entityRows.push([t(`ملخص كافة الجهات والكيانات المسجلة في النظام (${systemEntities.length})`)]);
    entityRows.push([
      h('الجهة'),
      h('الكيان / المنشأة'),
      h('الكود'),
      h('النوع'),
      h('عدد المواقع'),
      h('الأدوار'),
      h('المكونات'),
      h('عدد المسارات'),
      h('إجمالي التمديدات (+15% م)'),
    ]);
    for (const ent of systemEntities) {
      entityRows.push([
        ent.organizationName,
        ent.facilityName,
        ent.siteCode,
        ent.facilityType,
        ent.sitesCount,
        ent.floorsCount,
        ent.elementsCount,
        ent.cablesCount,
        ent.totalCableMeters,
      ]);
    }
  }

  // Sheet 2: Per-Room Network Points & Extended Meters Data Table
  const roomRows: ExcelCellValue[][] = [
    [t(`جدول الغرف وعدد كل نقطة شبكية والأمتار الممددة (${report.roomNetworkBreakdowns.length} غرفة/نطاق)`)],
    [],
    [
      h('الجهة'),
      h('المبنى / الموقع'),
      h('الدور'),
      h('اسم الغرفة / المساحة'),
      h('التصنيف'),
      h('المساحة (م²)'),
      h('إجمالي النقاط الشبكية'),
      h('مخارج جدارية'),
      h('منافذ RJ45'),
      h('نقاط Wi-Fi'),
      h('نقاط ألياف'),
      h('حاسبات'),
      h('طابعات'),
      h('سيرفرات'),
      h('سويتشات'),
      h('كبائن'),
      h('عدد الكابلات'),
      h('نحاسي (م)'),
      h('ألياف (م)'),
      h('إجمالي الأمتار الممددة (+15%)'),
      h('تفصيل النقاط في الغرفة'),
    ],
  ];

  let roomTotalPts = 0;
  let roomTotalJacks = 0;
  let roomTotalKeystones = 0;
  let roomTotalWifi = 0;
  let roomTotalFiberNodes = 0;
  let roomTotalCables = 0;
  let roomTotalCopper = 0;
  let roomTotalFiber = 0;
  let roomTotalMeters = 0;

  for (const rm of report.roomNetworkBreakdowns) {
    roomTotalPts += rm.totalNetworkPoints;
    roomTotalJacks += rm.wallJacksCount;
    roomTotalKeystones += rm.keystonePortsCount;
    roomTotalWifi += rm.wifiApsCount;
    roomTotalFiberNodes += rm.fiberNodesCount;
    roomTotalCables += rm.cablesCount;
    roomTotalCopper += rm.copperMeters;
    roomTotalFiber += rm.fiberMeters;
    roomTotalMeters += rm.totalCableMeters;

    roomRows.push([
      rm.organizationName,
      `${rm.siteName} (${rm.siteCode})`,
      rm.floorName,
      rm.roomName,
      rm.roomZoneLabel,
      rm.roomAreaSqM,
      rm.totalNetworkPoints,
      rm.wallJacksCount,
      rm.keystonePortsCount,
      rm.wifiApsCount,
      rm.fiberNodesCount,
      rm.computersCount,
      rm.printersCount,
      rm.serversCount,
      rm.switchesCount,
      rm.racksCount,
      rm.cablesCount,
      rm.copperMeters,
      rm.fiberMeters,
      rm.totalCableMeters,
      rm.pointsSummaryAr,
    ]);
  }

  roomRows.push([
    tot('الإجمالي'),
    tot(`${report.sitesCount} مباني`),
    tot(`${report.floorsCount} أدوار`),
    tot(`${report.roomsCount} غرفة`),
    tot('—'),
    tot('—'),
    tot(roomTotalPts),
    tot(roomTotalJacks),
    tot(roomTotalKeystones),
    tot(roomTotalWifi),
    tot(roomTotalFiberNodes),
    tot(report.computersCount),
    tot(report.printersCount),
    tot('—'),
    tot(report.switchesCount),
    tot(report.racksCount),
    tot(roomTotalCables),
    tot(roundDecimal(roomTotalCopper, 1)),
    tot(roundDecimal(roomTotalFiber, 1)),
    tot(roundDecimal(roomTotalMeters, 1)),
    tot('إجمالي كافة الغرف والمساحات'),
  ]);

  // Sheet 3: Fiber Extensions & Connected Entities
  const fiberRows: ExcelCellValue[][] = [
    [t(`تقرير تمديدات الألياف البصرية والجهات الموصلة إليها (${report.fiberExtensions.length} مسار)`)],
    [],
    [t('أولاً: الجهات والمباني التي تم توصيل الألياف البصرية إليها')],
    [
      h('الجهة المالكة'),
      h('الجهة / المبنى الموصل إليه الألياف'),
      h('الكود'),
      h('المباني / المصادر المرتبطة'),
      h('الغرف الموصل إليها'),
      h('عدد مسارات الألياف'),
      h('موزعات/نقاط ضوئية'),
      h('أنواع الألياف المستخدمة'),
      h('الأمتار الخارجية بين المباني (م)'),
      h('إجمالي أمتار الألياف (+15%)'),
    ],
  ];

  if (report.fiberDestinations.length === 0) {
    fiberRows.push(['لا توجد جهات موصلة بالألياف البصرية حتى الآن']);
  } else {
    for (const fd of report.fiberDestinations) {
      fiberRows.push([
        fd.organizationName,
        fd.destinationEntityName,
        fd.destinationSiteCode,
        fd.connectedFromSites.join(' / '),
        fd.destinationRooms.join(' / ') || '—',
        fd.fiberLinksCount,
        fd.fiberNodesCount,
        fd.cableTypesUsed.join(' / '),
        fd.interBuildingFiberMeters,
        fd.totalFiberMeters,
      ]);
    }
  }

  fiberRows.push([]);
  fiberRows.push([t('ثانياً: جدول تفاصيل مسارات تمديدات الألياف البصرية')]);
  fiberRows.push([
    h('المبنى المصدر'),
    h('الدور / الغرفة المصدر'),
    h('النقطة المصدر'),
    h('الجهة / المبنى الموصل إليه'),
    h('الدور / الغرفة الموصل إليها'),
    h('النقطة الهدف'),
    h('نطاق الربط'),
    h('نوع الألياف'),
    h('طريقة التمديد'),
    h('أفقي (م)'),
    h('رأسي (م)'),
    h('خارجي (م)'),
    h('الإجمالي (+15% م)'),
  ]);

  if (report.fiberExtensions.length === 0) {
    fiberRows.push(['لا توجد مسارات ألياف بصرية مرسومة حتى الآن']);
  } else {
    for (const fe of report.fiberExtensions) {
      fiberRows.push([
        `${fe.sourceSiteName} (${fe.sourceSiteCode})`,
        `${fe.sourceFloorName} — ${fe.sourceRoomName}`,
        fe.sourceElementName,
        `${fe.destinationEntityName} (${fe.destinationSiteCode})`,
        `${fe.destinationFloorName} — ${fe.destinationRoomName}`,
        fe.destinationElementName,
        fe.connectionScopeLabelAr,
        fe.cableTypeLabel,
        fe.extensionMethodLabel,
        fe.horizontalMeters,
        fe.verticalMeters,
        fe.interBuildingMeters,
        fe.totalMeters,
      ]);
    }
  }

  // Sheet 4: Switch-to-Switch Interconnection Report
  const switchRows: ExcelCellValue[][] = [
    [t(`تقرير اتصال سويتش بسويتش آخر (${report.switchToSwitchLinks.length} اتصال)`)],
    [],
    [
      h('السويتش المصدر'),
      h('منافذ المصدر'),
      h('المبنى / الدور / الغرفة (المصدر)'),
      h('السويتش الهدف'),
      h('منافذ الهدف'),
      h('المبنى / الدور / الغرفة (الهدف)'),
      h('نطاق الاتصال'),
      h('نوع الكيبل'),
      h('الوسط (ألياف/نحاسي)'),
      h('طريقة التمديد'),
      h('أفقي (م)'),
      h('رأسي (م)'),
      h('خارجي (م)'),
      h('الإجمالي (+15% م)'),
      h('الحالة الهندسية'),
    ],
  ];

  if (report.switchToSwitchLinks.length === 0) {
    switchRows.push(['لا توجد اتصالات مباشرة بين سويتش وسويتش آخر حالياً']);
  } else {
    for (const sw of report.switchToSwitchLinks) {
      switchRows.push([
        sw.sourceSwitchName,
        sw.sourceSwitchPorts,
        `${sw.sourceSiteName} / ${sw.sourceFloorName} / ${sw.sourceRoomName}`,
        sw.targetSwitchName,
        sw.targetSwitchPorts,
        `${sw.targetSiteName} / ${sw.targetFloorName} / ${sw.targetRoomName}`,
        sw.connectionScopeLabelAr,
        sw.cableTypeLabel,
        sw.isFiber ? 'ألياف بصرية' : 'كيبل نحاسي',
        sw.extensionMethodLabel,
        sw.horizontalMeters,
        sw.verticalMeters,
        sw.interBuildingMeters,
        sw.totalMeters,
        sw.exceedsLimit
          ? { value: 'يتجاوز الحد القياسي', style: 'Alert' }
          : 'مطابق للمواصفات',
      ]);
    }
  }

  // Sheet 5: Cabling by Type & Extension Method
  const cablingRows: ExcelCellValue[][] = [
    [t('إجمالي التمديدات حسب نوع الكيبل / الألياف البصرية')],
    [
      h('نوع الكيبل / الألياف'),
      h('التصنيف'),
      h('عدد المسارات'),
      h('أفقي (م)'),
      h('صاعد رأسي (م)'),
      h('خارجي بين المباني (م)'),
      h('الإجمالي (+15% م)'),
      h('تجاوزات'),
    ],
    ...report.cablingByType.map((c) => [
      c.labelAr,
      c.isFiber ? 'ألياف بصرية' : 'كيبل نحاسي',
      c.count,
      c.horizontalMeters,
      c.verticalMeters,
      c.interBuildingMeters,
      c.totalMeters,
      c.overLimitCount,
    ]),
    [],
    [t('إجمالي التمديدات حسب طريقة التمديد الهندسي')],
    [h('طريقة التمديد'), h('عدد المسارات'), h('بين المباني (م)'), h('الإجمالي (+15% م)')],
    ...report.cablingByExtension.map((ex) => [
      ex.labelAr,
      ex.count,
      ex.interBuildingMeters,
      ex.totalMeters,
    ]),
  ];

  // Sheet 6: Consolidated Auto-BOM
  const bomRows: ExcelCellValue[][] = [
    [t(`جدول الكميات والمواصفات الموحد (Auto-BOM) — ${report.bomReport.lineItems.length} بند`)],
    [h('الفئة'), h('البند الهندسي'), h('المواصفات الفنية'), h('الكمية'), h('الوحدة'), h('ملاحظات')],
    ...report.bomReport.lineItems.map((item) => [
      item.category,
      item.itemName,
      item.spec,
      item.quantity,
      item.unit,
      item.notes ?? '—',
    ]),
  ];

  const worksheets = [
    buildExcelWorksheetXml('بيانات الجهات والمباني', entityRows, [
      150, 160, 150, 70, 75, 75, 110, 95, 85, 85, 85, 80, 75, 85, 95, 95, 130, 80,
    ]),
    buildExcelWorksheetXml('الغرف والنقاط والأمتار', roomRows, [
      140, 150, 115, 145, 90, 80, 105, 85, 85, 75, 75, 70, 70, 70, 75, 70, 80, 85, 85, 125, 220,
    ]),
    buildExcelWorksheetXml('تمديدات الألياف والجهات', fiberRows, [
      150, 170, 130, 165, 170, 130, 115, 180, 170, 80, 80, 85, 110,
    ]),
    buildExcelWorksheetXml('اتصال سويتش بسويتش', switchRows, [
      130, 80, 185, 130, 80, 185, 115, 175, 100, 165, 75, 75, 80, 110, 110,
    ]),
    buildExcelWorksheetXml('التمديدات بالنوع والطريقة', cablingRows, [
      230, 110, 90, 90, 100, 120, 120, 80,
    ]),
    buildExcelWorksheetXml('جدول الكميات BOM', bomRows, [140, 190, 260, 85, 80, 200]),
  ].join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center" ss:WrapText="1"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Color="#0F172A"/>
    </Style>
    <Style ss:ID="Title">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Arial" ss:Size="12" ss:Bold="1" ss:Color="#0C4A6E"/>
      <Interior ss:Color="#E0F2FE" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Header">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#0F172A" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
      </Borders>
    </Style>
    <Style ss:ID="Cell">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center" ss:WrapText="1"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Color="#0F172A"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
      </Borders>
    </Style>
    <Style ss:ID="Num">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#0369A1"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
      </Borders>
    </Style>
    <Style ss:ID="Total">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#065F46"/>
      <Interior ss:Color="#ECFDF5" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#059669"/>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#059669"/>
      </Borders>
    </Style>
    <Style ss:ID="Alert">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#B91C1C"/>
      <Interior ss:Color="#FEF2F2" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  ${worksheets}
</Workbook>`;
}
