import { FIBER_ROLE_LABELS, getCableTypeSpec } from '../data/fiberCatalog';
import {
  BomLineItem,
  BomReport,
  CableType,
  FacilityProfile,
  NetworkElement,
  RackPatchPanelRecommendation,
  SiteFloorPlan,
  SwitchPowerAndPorts,
} from '../types/network';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  findBuildingSiblingSites,
  getCableFullPoints,
  resolveCableAnchor,
} from './geometry';
import { formatDecimal, roundDecimal } from './numberFormat';
import { RACK_MOUNT_TYPE_SPECS, resolveRackMountType } from './rackPower';

export const CABLE_ROLL_METERS = 305;

export function getSwitchPowerAndPorts(
  sw: NetworkElement,
  elements: NetworkElement[],
  cables: SiteFloorPlan['cables']
): SwitchPowerAndPorts {
  const totalPorts = sw.ports ?? 24;
  const budgetWatts = sw.isPoe ? (sw.poeBudgetWatts ?? 370) : 0;

  const linkedByCable = new Set<string>();
  const outgoingCountByTarget = new Map<string, number>();
  let incomingUplinkCablesCount = 0;
  const elById = new Map(elements.map((e) => [e.id, e]));

  for (const c of cables) {
    if (c.sourceSwitchId === sw.id && c.targetElementId !== sw.id) {
      linkedByCable.add(c.targetElementId);
      outgoingCountByTarget.set(
        c.targetElementId,
        (outgoingCountByTarget.get(c.targetElementId) ?? 0) + 1
      );
    } else if (c.targetElementId === sw.id && c.sourceSwitchId !== sw.id) {
      const srcEl = elById.get(c.sourceSwitchId);
      if (!srcEl || srcEl.type === 'switch' || srcEl.type === 'fiber') {
        incomingUplinkCablesCount += 1;
      }
    }
  }

  const connectedDevices = elements.filter(
    (el) =>
      el.id !== sw.id &&
      (el.connectedSwitchId === sw.id ||
        Boolean(el.connectedSwitchIds?.includes(sw.id)) ||
        linkedByCable.has(el.id))
  );

  let usedWatts = 0;
  let usedPorts = incomingUplinkCablesCount;

  for (const device of connectedDevices) {
    const linkCount = Math.max(1, outgoingCountByTarget.get(device.id) ?? 1);
    if (device.type === 'wifiAp') {
      usedWatts += device.powerWatts ?? 15;
      usedPorts += 1;
    } else if (device.type === 'wallJack') {
      usedPorts += device.jackVariant === 'dual' ? 2 : 1;
    } else if (device.type === 'switch' || device.type === 'fiber') {
      usedPorts += linkCount;
    } else {
      usedPorts += 1;
    }
  }

  return {
    switchId: sw.id,
    usedWatts,
    budgetWatts,
    isOverPoeBudget: sw.isPoe ? usedWatts > budgetWatts : usedWatts > 0,
    usedPorts,
    totalPorts,
    isOverPortCapacity: usedPorts > totalPorts,
    connectedDeviceIds: connectedDevices.map((d) => d.id),
  };
}

function suggestPatchPanels(portCount: number): { p24: number; p48: number } {
  if (portCount <= 0) return { p24: 0, p48: 0 };
  const p48 = Math.floor(portCount / 48);
  const remainder = portCount % 48;
  if (remainder === 0) return { p24: 0, p48 };
  if (remainder <= 24) return { p24: 1, p48 };
  return { p24: 0, p48: p48 + 1 };
}

function computeBomReportFromSlices(
  slices: Array<{
    elements: NetworkElement[];
    cables: SiteFloorPlan['cables'];
    pixelsPerMeter: number;
    site?: SiteFloorPlan;
  }>,
  siteName: string,
  siteCode: string,
  facility?: FacilityProfile,
  subFacilityName?: string,
  buildingContextSites?: readonly SiteFloorPlan[],
  allProjectSites?: readonly SiteFloorPlan[]
): BomReport {
  const elements = slices.flatMap((s) => s.elements);
  const cables = slices.flatMap((s) => s.cables);
  const loadElements =
    buildingContextSites && buildingContextSites.length > 0
      ? buildingContextSites.flatMap((s) => s.elements)
      : elements;
  const loadCables =
    buildingContextSites && buildingContextSites.length > 0
      ? buildingContextSites.flatMap((s) => s.cables)
      : cables;
  const anchorSites =
    allProjectSites && allProjectSites.length > 0 ? allProjectSites : buildingContextSites;
  const portElements =
    anchorSites && anchorSites.length > 0 ? anchorSites.flatMap((s) => s.elements) : loadElements;
  const portCables =
    anchorSites && anchorSites.length > 0 ? anchorSites.flatMap((s) => s.cables) : loadCables;

  const racks = elements.filter((e) => e.type === 'rack');
  const switches = elements.filter((e) => e.type === 'switch');
  const wallJacks = elements.filter((e) => e.type === 'wallJack');
  const wifiAps = elements.filter((e) => e.type === 'wifiAp');
  const computers = elements.filter((e) => e.type === 'computer');
  const printers = elements.filter((e) => e.type === 'printer');
  const fiberNodes = elements.filter((e) => e.type === 'fiber');
  const servers = elements.filter((e) => e.type === 'server');

  // 1. Cable Metrics (Copper vs Single-Mode / Multi-Mode / Other Fiber)
  let totalCableMeters = 0;
  let totalCopperMeters = 0;
  let totalFiberMeters = 0;
  let singleModeFiberMeters = 0;
  let multiModeFiberMeters = 0;
  let otherFiberMeters = 0;
  let overLimitCablesCount = 0;
  const copperMetersByType = new Map<CableType, { meters: number; count: number; overCount: number }>();
  const fiberMetersByType = new Map<CableType, { meters: number; count: number; overCount: number }>();

  for (const slice of slices) {
    for (const cable of slice.cables) {
      const anchor = slice.site
        ? resolveCableAnchor(cable, slice.elements, slice.site, anchorSites)
        : resolveCableAnchor(cable, slice.elements);
      const pts = slice.site
        ? getCableFullPoints(cable, slice.elements, slice.site, anchorSites)
        : getCableFullPoints(cable, slice.elements);
      const metrics = calculateCableMetrics(
        pts,
        slice.pixelsPerMeter,
        CABLE_SLACK_MULTIPLIER,
        cable.cableType,
        anchor?.verticalMeters ?? 0,
        anchor?.interBuildingMeters ?? 0,
        Boolean(anchor?.isCrossBuilding),
        Boolean(anchor?.isSameRack)
      );
      const spec = getCableTypeSpec(cable.cableType);
      totalCableMeters += metrics.totalMeters;
      if (spec.isFiber) {
        totalFiberMeters += metrics.totalMeters;
        if (spec.category === 'fiber_sm') singleModeFiberMeters += metrics.totalMeters;
        else if (spec.category === 'fiber_mm') multiModeFiberMeters += metrics.totalMeters;
        else otherFiberMeters += metrics.totalMeters;

        const prev = fiberMetersByType.get(spec.type) ?? { meters: 0, count: 0, overCount: 0 };
        fiberMetersByType.set(spec.type, {
          meters: prev.meters + metrics.totalMeters,
          count: prev.count + 1,
          overCount: prev.overCount + (metrics.exceedsCat6Limit ? 1 : 0),
        });
      } else {
        totalCopperMeters += metrics.totalMeters;
        const prev = copperMetersByType.get(spec.type) ?? { meters: 0, count: 0, overCount: 0 };
        copperMetersByType.set(spec.type, {
          meters: prev.meters + metrics.totalMeters,
          count: prev.count + 1,
          overCount: prev.overCount + (metrics.exceedsCat6Limit ? 1 : 0),
        });
      }
      if (metrics.exceedsCat6Limit) {
        overLimitCablesCount += 1;
      }
    }
  }
  const roundedCableMeters = roundDecimal(totalCableMeters, 1);
  const roundedCopperMeters = roundDecimal(totalCopperMeters, 1);
  const roundedFiberMeters = roundDecimal(totalFiberMeters, 1);
  const cableRolls305m =
    roundedCopperMeters > 0 ? Math.ceil(roundedCopperMeters / CABLE_ROLL_METERS) : 0;

  // 2. Switches Breakdown + PoE validation (across sibling floors when available)
  let overPoeSwitchesCount = 0;
  const switchGroups = new Map<string, { count: number; label: string; spec: string }>();

  for (const sw of switches) {
    const status = getSwitchPowerAndPorts(sw, portElements, portCables);
    if (status.isOverPoeBudget) {
      overPoeSwitchesCount += 1;
    }
    const ports = sw.ports ?? 24;
    const isPoe = Boolean(sw.isPoe);
    const budget = isPoe ? (sw.poeBudgetWatts ?? 370) : 0;
    const swVendor = [sw.manufacturer, sw.modelName].filter(Boolean).join(' ');
    const key = `${ports}-${isPoe ? `poe-${budget}` : 'nonpoe'}-${swVendor}`;
    const existing = switchGroups.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      switchGroups.set(key, {
        count: 1,
        label: swVendor
          ? `سويتش ${ports} منفذ (${swVendor})`
          : isPoe
          ? `سويتش شبكة ${ports} منفذ (PoE+)`
          : `سويتش شبكة ${ports} منفذ (Non-PoE)`,
        spec: isPoe ? `${ports} Ports Gigabit PoE (${budget}W)` : `${ports} Ports Gigabit Standard`,
      });
    }
  }

  // 3. Wall Jacks (Faceplates & Keystone Jacks)
  const singleJacksCount = wallJacks.filter((j) => (j.jackVariant ?? 'single') === 'single').length;
  const dualJacksCount = wallJacks.filter((j) => j.jackVariant === 'dual').length;
  const faceplatesCount = singleJacksCount + dualJacksCount;
  const keystoneJacksCount = singleJacksCount + dualJacksCount * 2;

  // 4. Wi-Fi APs
  const wifiAp15wCount = wifiAps.filter((ap) => (ap.powerWatts ?? 15) <= 15).length;
  const wifiAp30wCount = wifiAps.filter((ap) => (ap.powerWatts ?? 15) > 15).length;

  // 5. Patch Panels per Rack
  const rackRecommendations: RackPatchPanelRecommendation[] = [];
  let patchPanels24Total = 0;
  let patchPanels48Total = 0;

  for (const rack of racks) {
    const rackSwitches = loadElements.filter((s) => s.type === 'switch' && s.rackId === rack.id);
    // Count terminated ports across all switches mounted inside this Rack (including cross-floor links)
    const terminatedPorts = rackSwitches.reduce((acc, sw) => {
      return acc + getSwitchPowerAndPorts(sw, portElements, portCables).usedPorts;
    }, 0);
    const effectivePorts =
      terminatedPorts > 0 ? terminatedPorts : rackSwitches.length > 0 ? 1 : 0;
    const suggestion = suggestPatchPanels(effectivePorts);
    patchPanels24Total += suggestion.p24;
    patchPanels48Total += suggestion.p48;
    rackRecommendations.push({
      rackId: rack.id,
      rackName: rack.name,
      terminatedPorts,
      patchPanels24: suggestion.p24,
      patchPanels48: suggestion.p48,
    });
  }

  const unassignedSwitches = switches.filter(
    (s) => !s.rackId || !loadElements.some((r) => r.type === 'rack' && r.id === s.rackId)
  );
  if (unassignedSwitches.length > 0) {
    const loosePorts = unassignedSwitches.reduce(
      (acc, sw) => acc + getSwitchPowerAndPorts(sw, loadElements, loadCables).usedPorts,
      0
    );
    if (loosePorts > 0) {
      const suggestion = suggestPatchPanels(loosePorts);
      patchPanels24Total += suggestion.p24;
      patchPanels48Total += suggestion.p48;
      rackRecommendations.push({
        rackId: 'unassigned',
        rackName: 'سويتشات غير مربوطة براك',
        terminatedPorts: loosePorts,
        patchPanels24: suggestion.p24,
        patchPanels48: suggestion.p48,
      });
    }
  }

  const lineItems: BomLineItem[] = [];

  if (racks.length > 0) {
    const floorRacks = racks.filter((r) => resolveRackMountType(r) === 'floor_standing');
    const wallRacks = racks.filter((r) => resolveRackMountType(r) === 'wall_mounted');
    const formatRackSpec = (list: NetworkElement[]) => {
      const models = Array.from(
        new Set(list.map((r) => [r.manufacturer, r.modelName].filter(Boolean).join(' ')).filter(Boolean))
      );
      const summary = list
        .map(
          (r) =>
            `${r.name} (${r.rackUnits ?? 24}U • ${RACK_MOUNT_TYPE_SPECS[resolveRackMountType(r)].shortLabelAr})`
        )
        .join('، ');
      return models.length > 0 ? `${summary} — [${models.join(' / ')}]` : summary;
    };

    if (floorRacks.length > 0) {
      lineItems.push({
        id: 'bom-racks-floor',
        category: 'الكبائن والتوزيع',
        itemName: 'كابينة شبكة أرضية / دولاب لاحتواء السيرفرات والسويتشات (Floor-Standing Rack)',
        spec: formatRackSpec(floorRacks),
        quantity: floorRacks.length,
        unit: 'كبينة',
      });
    }
    if (wallRacks.length > 0) {
      lineItems.push({
        id: 'bom-racks-wall',
        category: 'الكبائن والتوزيع',
        itemName: 'كابينة شبكة معلّقة بالجدار (Wall-Mounted Rack)',
        spec: formatRackSpec(wallRacks),
        quantity: wallRacks.length,
        unit: 'كبينة',
      });
    }
  }

  if (servers.length > 0) {
    const serverModels = Array.from(
      new Set(servers.map((s) => [s.manufacturer, s.modelName].filter(Boolean).join(' ')).filter(Boolean))
    );
    lineItems.push({
      id: 'bom-servers',
      category: 'الخوادم والسيرفرات',
      itemName: 'خادم شبكة مؤسسي (Enterprise Server)',
      spec:
        serverModels.length > 0
          ? `${servers.map((s) => `${s.name} (${s.serverUnits ?? 2}U)`).join('، ')} — [${serverModels.join(' / ')}]`
          : servers.map((s) => `${s.name} (${s.serverUnits ?? 2}U)`).join('، '),
      quantity: servers.length,
      unit: 'خادم',
    });
  }

  if (patchPanels24Total > 0) {
    lineItems.push({
      id: 'bom-pp24',
      category: 'الكبائن والتوزيع',
      itemName: 'لوحة توزيع (Patch Panel 24-Port Cat6)',
      spec: '24 Port RJ45 Unshielded/Shielded Cat6',
      quantity: patchPanels24Total,
      unit: 'لوحة',
      notes: 'محسوبة تلقائيًا وفق المنافذ المنتهية بالراك',
    });
  }

  if (patchPanels48Total > 0) {
    lineItems.push({
      id: 'bom-pp48',
      category: 'الكبائن والتوزيع',
      itemName: 'لوحة توزيع (Patch Panel 48-Port Cat6)',
      spec: '48 Port RJ45 Cat6 High-Density',
      quantity: patchPanels48Total,
      unit: 'لوحة',
      notes: 'محسوبة تلقائيًا وفق المنافذ المنتهية بالراك',
    });
  }

  for (const [key, grp] of switchGroups.entries()) {
    lineItems.push({
      id: `bom-sw-${key}`,
      category: 'أجهزة التبديل (Switches)',
      itemName: grp.label,
      spec: grp.spec,
      quantity: grp.count,
      unit: 'جهاز',
    });
  }

  for (const [cType, stat] of copperMetersByType.entries()) {
    const spec = getCableTypeSpec(cType);
    const metersRounded = roundDecimal(stat.meters, 1);
    lineItems.push({
      id: `bom-cable-${cType}`,
      category: 'الكابلات والربط',
      itemName: spec.labelAr,
      spec: `${spec.coreSpec} • ${spec.wavelength} • (${stat.count} مسار + 15% أمان)`,
      quantity: metersRounded,
      unit: 'متر',
      notes:
        stat.overCount > 0
          ? `تنبيه: ${stat.overCount} مسار يتجاوز ${spec.maxMeters}م`
          : `ضمن حد ${spec.maxMeters}م القياسي`,
    });
  }

  if (roundedCopperMeters > 0) {
    const surplusMeters = Math.max(0, roundDecimal(cableRolls305m * CABLE_ROLL_METERS - roundedCopperMeters, 1));
    lineItems.push({
      id: 'bom-cable-rolls',
      category: 'الكابلات والربط',
      itemName: 'لفات كابلات نحاسية قياسية (Box 305m)',
      spec: `إجمالي ${formatDecimal(roundedCopperMeters, 1)}م موزعة على لفات 305 متر`,
      quantity: cableRolls305m,
      unit: 'لفة',
      notes: `فائض متوقع: ${formatDecimal(surplusMeters, 1)} متر`,
    });
  }

  for (const [fType, stat] of fiberMetersByType.entries()) {
    const spec = getCableTypeSpec(fType);
    const metersRounded = roundDecimal(stat.meters, 1);
    lineItems.push({
      id: `bom-fiber-${fType}`,
      category: 'الألياف البصرية (Fiber Optics)',
      itemName: spec.labelAr,
      spec: `${spec.coreSpec} • ${spec.wavelength} • (${stat.count} مسار + 15% أمان)`,
      quantity: metersRounded,
      unit: 'متر',
      notes:
        stat.overCount > 0
          ? `تنبيه: ${stat.overCount} مسار يتجاوز ${spec.maxMeters}م`
          : `المدى المعياري حتى ${spec.maxMeters >= 1000 ? `${spec.maxMeters / 1000} كم` : `${spec.maxMeters}م`}`,
    });
  }

  if (fiberNodes.length > 0) {
    const fiberGroups = new Map<string, { count: number; label: string; spec: string }>();
    for (const fn of fiberNodes) {
      const spec = getCableTypeSpec(fn.cableType ?? 'SMF_OS2');
      const role = fn.fiberRole ?? 'termination';
      const cores = fn.fiberCoreCount ?? 4;
      const conn = fn.fiberConnector ?? 'LC';
      const key = `${spec.type}-${role}-${cores}-${conn}`;
      const existing = fiberGroups.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        fiberGroups.set(key, {
          count: 1,
          label: `${FIBER_ROLE_LABELS[role]} (${spec.shortCode})`,
          spec: `${cores} شعيرات • موصل ${conn} • ${spec.coreSpec}`,
        });
      }
    }
    for (const [key, grp] of fiberGroups.entries()) {
      lineItems.push({
        id: `bom-fn-${key}`,
        category: 'معدات ونقاط الألياف البصرية',
        itemName: grp.label,
        spec: grp.spec,
        quantity: grp.count,
        unit: 'وحدة',
      });
    }
  }

  if (faceplatesCount > 0) {
    lineItems.push({
      id: 'bom-wall-backboxes',
      category: 'نقاط الشبكة الجدارية',
      itemName: 'علبة تأسيس جدارية (Wall Back-Box 86×86mm)',
      spec: 'علبة جدارية قياسية لتثبيت الفيس بليت وتمرير المواسير',
      quantity: faceplatesCount,
      unit: 'علبة',
    });
    lineItems.push({
      id: 'bom-faceplates',
      category: 'نقاط الشبكة الجدارية',
      itemName: 'فيس بليت جداري (RJ45 Faceplate)',
      spec: `${singleJacksCount} مفردة + ${dualJacksCount} مزدوجة`,
      quantity: faceplatesCount,
      unit: 'وجه',
    });
  }

  if (keystoneJacksCount > 0) {
    lineItems.push({
      id: 'bom-keystones',
      category: 'نقاط الشبكة الجدارية',
      itemName: 'مأخذ شبكي (Cat6 Keystone Jack)',
      spec: '1 للمخرج المفرد، 2 للمخرج المزدوج',
      quantity: keystoneJacksCount,
      unit: 'قطعة',
    });
    lineItems.push({
      id: 'bom-patch-cords',
      category: 'نقاط الشبكة الجدارية',
      itemName: 'سلك باتش كورد لتركيب الفيس بليت (Cat6 Patch Cord 3m)',
      spec: 'سلك توصيل مصنعي جاهز RJ45 لكل منفذ شبكة',
      quantity: keystoneJacksCount,
      unit: 'سلك',
    });
  }

  if (wifiAp15wCount > 0) {
    lineItems.push({
      id: 'bom-ap15',
      category: 'التغطية اللاسلكية (Wi-Fi)',
      itemName: 'نقطة وصول لاسلكية (Wi-Fi AP - 15W PoE)',
      spec: 'IEEE 802.3af (15W)',
      quantity: wifiAp15wCount,
      unit: 'جهاز',
    });
  }

  if (wifiAp30wCount > 0) {
    lineItems.push({
      id: 'bom-ap30',
      category: 'التغطية اللاسلكية (Wi-Fi)',
      itemName: 'نقطة وصول عالية القدرة (Wi-Fi AP - 30W PoE+)',
      spec: 'IEEE 802.3at (30W)',
      quantity: wifiAp30wCount,
      unit: 'جهاز',
    });
  }

  if (computers.length > 0) {
    const pcModels = Array.from(
      new Set(computers.map((c) => [c.manufacturer, c.modelName].filter(Boolean).join(' ')).filter(Boolean))
    );
    lineItems.push({
      id: 'bom-computers',
      category: 'الأجهزة الطرفية (الكمبيوترات والطابعات)',
      itemName: 'أجهزة الكمبيوتر ومحطات العمل (PC / Workstation)',
      spec: pcModels.length > 0 ? pcModels.join(' / ') : 'محطة عمل متصلة بالشبكة',
      quantity: computers.length,
      unit: 'جهاز',
    });
  }

  if (printers.length > 0) {
    const prtModels = Array.from(
      new Set(printers.map((p) => [p.manufacturer, p.modelName].filter(Boolean).join(' ')).filter(Boolean))
    );
    lineItems.push({
      id: 'bom-printers',
      category: 'الأجهزة الطرفية (الكمبيوترات والطابعات)',
      itemName: 'طابعات شبكية (Network Printers / MFP)',
      spec: prtModels.length > 0 ? prtModels.join(' / ') : 'طابعة شبكية Ethernet',
      quantity: printers.length,
      unit: 'طابعة',
    });
  }

  return {
    siteName,
    siteCode,
    subFacilityName,
    facility,
    generatedAtIso: new Date().toISOString(),
    totalCableMeters: roundedCableMeters,
    cableRolls305m,
    totalCopperMeters: roundedCopperMeters,
    totalFiberMeters: roundedFiberMeters,
    singleModeFiberMeters: roundDecimal(singleModeFiberMeters, 1),
    multiModeFiberMeters: roundDecimal(multiModeFiberMeters, 1),
    otherFiberMeters: roundDecimal(otherFiberMeters, 1),
    fiberNodesCount: fiberNodes.length,
    overLimitCablesCount,
    overPoeSwitchesCount,
    totalSwitches: switches.length,
    totalWallJacks: wallJacks.length,
    faceplatesCount,
    keystoneJacksCount,
    wifiAp15wCount,
    wifiAp30wCount,
    racksCount: racks.length,
    patchPanels24Total,
    patchPanels48Total,
    rackRecommendations,
    lineItems,
  };
}

export function generateBomReport(
  site: SiteFloorPlan,
  facility?: FacilityProfile,
  subFacilityName?: string,
  allSites?: readonly SiteFloorPlan[]
): BomReport {
  const buildingSites = allSites ? findBuildingSiblingSites(site, allSites) : undefined;
  return computeBomReportFromSlices(
    [{ elements: site.elements, cables: site.cables, pixelsPerMeter: site.pixelsPerMeter, site }],
    site.name,
    site.siteCode,
    facility,
    subFacilityName,
    buildingSites,
    allSites
  );
}

export function generateMultiSiteBomReport(
  sites: SiteFloorPlan[],
  scopeName: string,
  scopeCode: string,
  facility?: FacilityProfile,
  subFacilityName?: string
): BomReport {
  return computeBomReportFromSlices(
    sites.map((s) => ({
      elements: s.elements,
      cables: s.cables,
      pixelsPerMeter: s.pixelsPerMeter,
      site: s,
    })),
    scopeName,
    scopeCode,
    facility,
    subFacilityName,
    sites
  );
}

export function bomReportToCsv(report: BomReport): string {
  const headers = ['الفئة', 'البند', 'المواصفات', 'الكمية', 'الوحدة', 'ملاحظات'];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = report.lineItems.map((item) =>
    [
      escape(item.category),
      escape(item.itemName),
      escape(item.spec),
      escape(item.quantity),
      escape(item.unit),
      escape(item.notes ?? ''),
    ].join(',')
  );

  const meta: string[] = [];
  if (report.facility) {
    meta.push(`اسم الجهة,${escape(report.facility.organizationName)}`);
    meta.push(`اسم المنشأة / الكيان,${escape(report.facility.facilityName)}`);
    meta.push(`نوع المنشأة,${escape(report.facility.facilityType)}`);
    if (report.facility.facilitiesCount) {
      meta.push(`عدد المرافق التابعة,${report.facility.facilitiesCount}`);
    }
    meta.push(`إجمالي الأدوار,${report.facility.totalFloors}`);
    if (report.facility.city) meta.push(`المدينة,${escape(report.facility.city)}`);
    if (report.facility.contactEngineer) meta.push(`المهندس المسؤول,${escape(report.facility.contactEngineer)}`);
    if (report.facility.referenceNumber) meta.push(`رقم المرجع,${escape(report.facility.referenceNumber)}`);
  }
  if (report.subFacilityName) {
    meta.push(`المرفق / المبنى,${escape(report.subFacilityName)}`);
  }
  meta.push(`النطاق / الدور,${escape(report.siteName)}`);
  meta.push(`رمز المخطط,${escape(report.siteCode)}`);
  meta.push(`تاريخ التصدير,${escape(report.generatedAtIso)}`);
  meta.push('');

  return `\uFEFF${[...meta, headers.join(','), ...rows].join('\n')}`;
}
