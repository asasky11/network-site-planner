import { matchDiscoveredDeviceToCatalog } from '../data/deviceCatalog';
import {
  DeviceCatalogEntry,
  DiscoveredDeviceCategory,
  DiscoveredDeviceStatus,
  DiscoveredNetworkDevice,
  DiscoveredOsFamily,
  FacilityProfile,
  IpRangeInput,
  NetworkScanSession,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  cidrToIntervalClient,
  intToIpClient,
  ipToIntClient,
  parseRangeEntryClient,
} from './networkRangeAnalysis';

const ARABIC_DIGITS_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function normalizeDigitsKeepSpaces(raw: string): string {
  let out = '';
  for (const ch of raw) {
    out += ARABIC_DIGITS_MAP[ch] ?? ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

export const NETWORK_DEVICE_CATEGORY_LABELS: Record<DiscoveredDeviceCategory, string> = {
  computer: 'كمبيوتر / محطة عمل',
  printer: 'طابعة شبكية',
  router: 'راوتر / بوابة رئيسية',
  switch: 'سويتش شبكة',
  wifiAp: 'نقطة وصول Wi-Fi',
  server: 'خادم شبكة (Server)',
  mobile: 'هاتف / جهاز لوحي',
  camera: 'كاميرا IP / مراقبة',
  unknown: 'جهاز شبكة آخر',
};

export const NETWORK_DEVICE_CATEGORY_ORDER: readonly DiscoveredDeviceCategory[] = [
  'computer',
  'printer',
  'switch',
  'router',
  'server',
  'wifiAp',
  'camera',
  'mobile',
  'unknown',
];

export const NETWORK_OS_FAMILY_LABELS: Record<DiscoveredOsFamily, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  ios: 'iOS / iPadOS',
  android: 'Android',
  network_os: 'نظام تشغيل شبكي',
  printer_fw: 'نظام طابعة شبكية',
  embedded: 'نظام مدمج / IoT',
  unknown: 'نظام غير محدد',
};

export const NETWORK_STATUS_LABELS: Record<DiscoveredDeviceStatus, string> = {
  active: 'نشط ومتجاوب',
  silent_idle: 'صامت / سكون متصل',
  offline_dormant: 'خامل من سجل سابق',
};

export interface ParsedRangeSearchFilter {
  rawQuery: string;
  normalizedQuery: string;
  mode: 'empty' | 'cidr' | 'interval' | 'exact_ip' | 'prefix_or_text';
  fromInt?: number;
  toInt?: number;
  displayLabel: string;
}

/**
 * Parses a user-entered IP range search query in any common networking syntax:
 * - CIDR (`192.168.10.0/24`, `10.1.0.0/16`)
 * - Interval (`192.168.10.1-192.168.10.50`, `192.168.10.1-50`, `192.168.10.1 -> 192.168.10.254`)
 * - Exact single IP (`192.168.10.42`)
 * - Partial IP prefix or saved range label (`192.168.10`, `177.12.`, `VLAN 10`, `نطاق الإدارة`)
 */
export function parseIpRangeSearchFilter(rawQuery: string): ParsedRangeSearchFilter {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) {
    return {
      rawQuery: '',
      normalizedQuery: '',
      mode: 'empty',
      displayLabel: '',
    };
  }

  const normalizedPreservingSpaces = normalizeDigitsKeepSpaces(trimmed);
  const ipCandidate = normalizedPreservingSpaces
    .replace(/[–—−→↔]/g, '-')
    .replace(/\s+to\s+/gi, '-')
    .replace(/\s*(?:إلى|الى|إلي|الي)\s*/g, '-')
    .replace(/\s*-\s*/g, '-')
    .trim();

  // 1. CIDR query (e.g. 192.168.10.0/24)
  if (ipCandidate.includes('/')) {
    const c = cidrToIntervalClient(ipCandidate);
    if (c) {
      return {
        rawQuery: trimmed,
        normalizedQuery: c.cidr,
        mode: 'cidr',
        fromInt: c.networkInt,
        toInt: c.broadcastInt,
        displayLabel: `${c.cidr} (${intToIpClient(c.hostFromInt)} - ${intToIpClient(c.hostToInt)})`,
      };
    }
  }

  // 2. Explicit IP interval (e.g. 192.168.10.1-192.168.10.50, 192.168.10.1-50, or 10.20.5.1 إلى 10.20.5.60)
  if (ipCandidate.includes('-')) {
    const parsed = parseRangeEntryClient({ fromIp: ipCandidate, toIp: '' }, 0);
    if (!('error' in parsed)) {
      return {
        rawQuery: trimmed,
        normalizedQuery: `${parsed.fromIp}-${parsed.toIp}`,
        mode: 'interval',
        fromInt: parsed.fromInt,
        toInt: parsed.toInt,
        displayLabel: `${parsed.fromIp} - ${parsed.toIp}`,
      };
    }
  }

  // 3. Exact single IPv4 address
  const singleInt = ipToIntClient(ipCandidate);
  if (singleInt !== null) {
    const ipStr = intToIpClient(singleInt);
    return {
      rawQuery: trimmed,
      normalizedQuery: ipStr,
      mode: 'exact_ip',
      fromInt: singleInt,
      toInt: singleInt,
      displayLabel: ipStr,
    };
  }

  // 4. Partial IP prefix, subnet text, or saved range label (spaces preserved!)
  return {
    rawQuery: trimmed,
    normalizedQuery: normalizedPreservingSpaces.toLowerCase(),
    mode: 'prefix_or_text',
    displayLabel: trimmed,
  };
}

/**
 * Evaluates whether a discovered network device matches a parsed IP range search query
 * (also matching against saved IP range labels when searching by name).
 */
export function matchesIpRangeSearchQuery(
  device: Pick<DiscoveredNetworkDevice, 'ipAddress' | 'subnetRange'>,
  parsedFilter: ParsedRangeSearchFilter,
  savedRanges: readonly IpRangeInput[] = []
): boolean {
  if (parsedFilter.mode === 'empty') return true;

  const devIpInt = ipToIntClient(device.ipAddress);

  if (
    (parsedFilter.mode === 'cidr' ||
      parsedFilter.mode === 'interval' ||
      parsedFilter.mode === 'exact_ip') &&
    parsedFilter.fromInt !== undefined &&
    parsedFilter.toInt !== undefined
  ) {
    if (devIpInt !== null) {
      return devIpInt >= parsedFilter.fromInt && devIpInt <= parsedFilter.toInt;
    }
    return (device.subnetRange || '').toLowerCase().includes(parsedFilter.normalizedQuery.toLowerCase());
  }

  const q = parsedFilter.normalizedQuery;
  const ipLower = (device.ipAddress || '').toLowerCase();
  const rangeLower = (device.subnetRange || '').toLowerCase();
  if (ipLower.includes(q) || rangeLower.includes(q)) return true;

  // Match by saved IP range label (e.g. searching "نطاق الإدارة" matches all devices inside that saved range!)
  if (devIpInt !== null && savedRanges.length > 0) {
    for (const sr of savedRanges) {
      const lbl = (sr.label || '').toLowerCase();
      if (!lbl || !lbl.includes(q)) continue;
      const parsedSr = parseRangeEntryClient(sr, 0);
      if (!('error' in parsedSr) && devIpInt >= parsedSr.fromInt && devIpInt <= parsedSr.toInt) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Resolves the authoritative category for a discovered device, respecting manual catalog override
 * and gateway designation identically to NetworkScanPage.
 */
export function resolveEffectiveDeviceCategory(
  dev: DiscoveredNetworkDevice,
  deviceCatalog: readonly DeviceCatalogEntry[]
): DiscoveredDeviceCategory {
  if (dev.isGateway) return 'router';
  if (dev.deviceCategory === 'mobile' && !dev.catalogManualOverride) return 'mobile';
  if (dev.deviceCategory === 'camera' && !dev.catalogManualOverride) return 'camera';
  const matched = matchDiscoveredDeviceToCatalog(dev, deviceCatalog).entry;
  const linked =
    (dev.catalogEntryId ? deviceCatalog.find((c) => c.id === dev.catalogEntryId) : undefined) ??
    matched ??
    undefined;
  if (linked?.baseElementType === 'computer' || linked?.type === 'computer') return 'computer';
  if (linked?.baseElementType === 'printer' || linked?.type === 'printer') return 'printer';
  if (linked?.baseElementType === 'wifiAp' || linked?.type === 'wifiAp') return 'wifiAp';
  if (linked?.baseElementType === 'server' || linked?.type === 'server') return 'server';
  if (linked?.type === 'router') return 'router';
  if (linked?.baseElementType === 'switch' || linked?.type === 'switch') return 'switch';
  return dev.deviceCategory ?? 'unknown';
}

export interface NetworkRangeReportDeviceRow {
  device: DiscoveredNetworkDevice;
  rangeKey: string;
  ipAddress: string;
  ipInt: number;
  macAddress: string;
  hostname: string;
  effectiveCategory: DiscoveredDeviceCategory;
  categoryLabelAr: string;
  osFamily: DiscoveredOsFamily;
  osLabelAr: string;
  vendorDisplay: string;
  modelDisplay: string;
  status: DiscoveredDeviceStatus;
  statusLabelAr: string;
  rttDisplay: string;
  buildingName: string;
  floorName: string;
  roomName: string;
  locationDisplay: string;
}

export interface NetworkRangeCategoryBreakdownItem {
  category: DiscoveredDeviceCategory;
  labelAr: string;
  count: number;
  percent: number;
}

export interface NetworkRangeReportSummary {
  rangeKey: string;
  rangeLabel: string;
  firstIp: string;
  lastIp: string;
  totalDevices: number;
  activeCount: number;
  silentCount: number;
  dormantCount: number;
  categoryCounts: Record<DiscoveredDeviceCategory, number>;
  categoryBreakdown: NetworkRangeCategoryBreakdownItem[];
  osCounts: Record<DiscoveredOsFamily, number>;
  osBreakdown: Array<{ osFamily: DiscoveredOsFamily; labelAr: string; count: number }>;
  vendorBreakdown: Array<{ vendor: string; count: number }>;
  devices: NetworkRangeReportDeviceRow[];
}

export interface NetworkScanRangeReportBundle {
  generatedAtIso: string;
  facility: FacilityProfile;
  scan: NetworkScanSession | null;
  searchFilterLabel: string | null;
  selectedRangeKey: string | null;
  totalRangesCount: number;
  totalDevicesCount: number;
  totalActiveCount: number;
  totalSilentCount: number;
  totalDormantCount: number;
  overallCategoryCounts: Record<DiscoveredDeviceCategory, number>;
  overallCategoryBreakdown: NetworkRangeCategoryBreakdownItem[];
  rangeReports: NetworkRangeReportSummary[];
}

function createEmptyCategoryCounts(): Record<DiscoveredDeviceCategory, number> {
  return {
    computer: 0,
    printer: 0,
    router: 0,
    switch: 0,
    wifiAp: 0,
    server: 0,
    mobile: 0,
    camera: 0,
    unknown: 0,
  };
}

function createEmptyOsCounts(): Record<DiscoveredOsFamily, number> {
  return {
    windows: 0,
    macos: 0,
    linux: 0,
    ios: 0,
    android: 0,
    network_os: 0,
    printer_fw: 0,
    embedded: 0,
    unknown: 0,
  };
}

function resolveFriendlyRangeLabel(
  rangeKey: string,
  sampleIpInt: number | null,
  savedRanges: readonly IpRangeInput[]
): string {
  for (const sr of savedRanges) {
    const parsed = parseRangeEntryClient(sr, 0);
    if ('error' in parsed) continue;
    const canonDash = `${parsed.fromIp}-${parsed.toIp}`;
    const canonSpaced = `${parsed.fromIp} - ${parsed.toIp}`;
    if (
      rangeKey === canonDash ||
      rangeKey === canonSpaced ||
      rangeKey === sr.fromIp ||
      (sampleIpInt !== null && sampleIpInt >= parsed.fromInt && sampleIpInt <= parsed.toInt)
    ) {
      if (sr.label && sr.label.trim()) {
        return `${sr.label.trim()} (${rangeKey})`;
      }
    }
  }
  return rangeKey;
}

function deriveFallbackSubnetKey(ipAddress: string): string {
  const parts = (ipAddress || '').split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  return 'نطاق غير محدد';
}

/**
 * Builds complete structured per-IP-range device inventory & type breakdown reports
 * from a list of discovered devices (whether full scan or already filtered by IP range search).
 */
export function buildNetworkRangeReports(params: {
  devices: readonly DiscoveredNetworkDevice[];
  facility: FacilityProfile;
  scan: NetworkScanSession | null;
  deviceCatalog: readonly DeviceCatalogEntry[];
  subFacilities: readonly SubFacility[];
  sites: readonly SiteFloorPlan[];
  savedIpRanges?: readonly IpRangeInput[];
  searchFilterLabel?: string | null;
  selectedRangeKey?: string | null;
}): NetworkScanRangeReportBundle {
  const {
    devices,
    facility,
    scan,
    deviceCatalog,
    subFacilities,
    sites,
    savedIpRanges = [],
    searchFilterLabel = null,
    selectedRangeKey = null,
  } = params;

  const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
  const siteById = new Map(sites.map((s) => [s.id, s]));
  const catalogById = new Map(deviceCatalog.map((c) => [c.id, c]));

  const rowsByRange = new Map<string, NetworkRangeReportDeviceRow[]>();

  for (const dev of devices) {
    const rangeKey = (dev.subnetRange || '').trim() || deriveFallbackSubnetKey(dev.ipAddress);
    const linked =
      (dev.catalogEntryId ? catalogById.get(dev.catalogEntryId) : undefined) ??
      matchDiscoveredDeviceToCatalog(dev, deviceCatalog).entry ??
      undefined;
    const effectiveCategory: DiscoveredDeviceCategory = dev.isGateway
      ? 'router'
      : dev.deviceCategory === 'mobile' && !dev.catalogManualOverride
      ? 'mobile'
      : dev.deviceCategory === 'camera' && !dev.catalogManualOverride
      ? 'camera'
      : linked?.baseElementType === 'computer' || linked?.type === 'computer'
      ? 'computer'
      : linked?.baseElementType === 'printer' || linked?.type === 'printer'
      ? 'printer'
      : linked?.baseElementType === 'wifiAp' || linked?.type === 'wifiAp'
      ? 'wifiAp'
      : linked?.baseElementType === 'server' || linked?.type === 'server'
      ? 'server'
      : linked?.type === 'router'
      ? 'router'
      : linked?.baseElementType === 'switch' || linked?.type === 'switch'
      ? 'switch'
      : dev.deviceCategory ?? 'unknown';
    const osFamily: DiscoveredOsFamily = dev.osFamily ?? 'unknown';
    const status: DiscoveredDeviceStatus = dev.deviceStatus ?? 'active';

    const assignedFloor = dev.assignedFloorId ? siteById.get(dev.assignedFloorId) : undefined;
    const assignedSub =
      (dev.assignedBuildingId ? subById.get(dev.assignedBuildingId) : undefined) ??
      (assignedFloor?.subFacilityId ? subById.get(assignedFloor.subFacilityId) : undefined);
    const assignedRoom =
      assignedFloor && dev.assignedRoomId
        ? assignedFloor.rooms.find((r) => r.id === dev.assignedRoomId)
        : undefined;

    const locParts = [
      assignedSub ? `${assignedSub.name} (${assignedSub.code})` : '',
      assignedFloor ? assignedFloor.name : '',
      assignedRoom ? assignedRoom.name : '',
      (dev.assignedLocation || '').trim(),
    ].filter(Boolean);

    const vendorDisplay =
      (linked?.manufacturer || dev.vendor || 'غير محدد').trim() || 'غير محدد';
    const modelDisplay =
      linked?.modelName ||
      dev.hardwareModel ||
      dev.detectedDetails ||
      NETWORK_DEVICE_CATEGORY_LABELS[effectiveCategory];

    const osLabelAr = dev.detectedOs
      ? `${dev.detectedOs} (${NETWORK_OS_FAMILY_LABELS[osFamily]})`
      : NETWORK_OS_FAMILY_LABELS[osFamily];

    const rttDisplay =
      dev.rttMs !== null && dev.rttMs !== undefined
        ? `${dev.rttMs} ms`
        : status === 'offline_dormant'
        ? 'غير متصل'
        : 'ARP / صامت';

    const row: NetworkRangeReportDeviceRow = {
      device: dev,
      rangeKey,
      ipAddress: dev.ipAddress,
      ipInt: ipToIntClient(dev.ipAddress) ?? 0,
      macAddress: dev.macAddress || '—',
      hostname: dev.hostname || dev.ipAddress,
      effectiveCategory,
      categoryLabelAr: NETWORK_DEVICE_CATEGORY_LABELS[effectiveCategory],
      osFamily,
      osLabelAr,
      vendorDisplay,
      modelDisplay,
      status,
      statusLabelAr: NETWORK_STATUS_LABELS[status],
      rttDisplay,
      buildingName: assignedSub?.name ?? 'غير محدد',
      floorName: assignedFloor?.name ?? '—',
      roomName: assignedRoom?.name ?? '—',
      locationDisplay: locParts.length > 0 ? locParts.join(' • ') : 'غير محدد الموقع',
    };

    const bucket = rowsByRange.get(rangeKey) ?? [];
    bucket.push(row);
    rowsByRange.set(rangeKey, bucket);
  }

  const overallCategoryCounts = createEmptyCategoryCounts();
  let totalActiveCount = 0;
  let totalSilentCount = 0;
  let totalDormantCount = 0;
  const rangeReports: NetworkRangeReportSummary[] = [];

  for (const [rangeKey, bucketRows] of rowsByRange.entries()) {
    bucketRows.sort((a, b) => a.ipInt - b.ipInt || a.ipAddress.localeCompare(b.ipAddress));
    const categoryCounts = createEmptyCategoryCounts();
    const osCounts = createEmptyOsCounts();
    const vendorCounts = new Map<string, number>();

    let activeCount = 0;
    let silentCount = 0;
    let dormantCount = 0;

    for (const row of bucketRows) {
      categoryCounts[row.effectiveCategory] += 1;
      overallCategoryCounts[row.effectiveCategory] += 1;
      osCounts[row.osFamily] += 1;
      vendorCounts.set(row.vendorDisplay, (vendorCounts.get(row.vendorDisplay) ?? 0) + 1);
      if (row.status === 'silent_idle') {
        silentCount += 1;
        totalSilentCount += 1;
      } else if (row.status === 'offline_dormant') {
        dormantCount += 1;
        totalDormantCount += 1;
      } else {
        activeCount += 1;
        totalActiveCount += 1;
      }
    }

    const totalDevices = bucketRows.length;
    const categoryBreakdown: NetworkRangeCategoryBreakdownItem[] = NETWORK_DEVICE_CATEGORY_ORDER
      .filter((cat) => categoryCounts[cat] > 0)
      .map((cat) => ({
        category: cat,
        labelAr: NETWORK_DEVICE_CATEGORY_LABELS[cat],
        count: categoryCounts[cat],
        percent: totalDevices > 0 ? Math.round((categoryCounts[cat] / totalDevices) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const osBreakdown = (Object.keys(osCounts) as DiscoveredOsFamily[])
      .filter((osFam) => osCounts[osFam] > 0)
      .map((osFam) => ({
        osFamily: osFam,
        labelAr: NETWORK_OS_FAMILY_LABELS[osFam],
        count: osCounts[osFam],
      }))
      .sort((a, b) => b.count - a.count);

    const vendorBreakdown = Array.from(vendorCounts.entries())
      .map(([vendor, count]) => ({ vendor, count }))
      .sort((a, b) => b.count - a.count);

    const firstIp = bucketRows[0]?.ipAddress ?? '—';
    const lastIp = bucketRows[bucketRows.length - 1]?.ipAddress ?? '—';
    const rangeLabel = resolveFriendlyRangeLabel(
      rangeKey,
      bucketRows[0]?.ipInt ?? null,
      savedIpRanges
    );

    rangeReports.push({
      rangeKey,
      rangeLabel,
      firstIp,
      lastIp,
      totalDevices,
      activeCount,
      silentCount,
      dormantCount,
      categoryCounts,
      categoryBreakdown,
      osCounts,
      osBreakdown,
      vendorBreakdown,
      devices: bucketRows,
    });
  }

  // Sort range reports numerically by first IP so subnets appear in clean network order
  rangeReports.sort(
    (a, b) => (a.devices[0]?.ipInt ?? 0) - (b.devices[0]?.ipInt ?? 0) || a.rangeKey.localeCompare(b.rangeKey)
  );

  const totalDevicesCount = devices.length;
  const overallCategoryBreakdown: NetworkRangeCategoryBreakdownItem[] = NETWORK_DEVICE_CATEGORY_ORDER
    .filter((cat) => overallCategoryCounts[cat] > 0)
    .map((cat) => ({
      category: cat,
      labelAr: NETWORK_DEVICE_CATEGORY_LABELS[cat],
      count: overallCategoryCounts[cat],
      percent:
        totalDevicesCount > 0
          ? Math.round((overallCategoryCounts[cat] / totalDevicesCount) * 100)
          : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    generatedAtIso: new Date().toISOString(),
    facility,
    scan,
    searchFilterLabel,
    selectedRangeKey,
    totalRangesCount: rangeReports.length,
    totalDevicesCount,
    totalActiveCount,
    totalSilentCount,
    totalDormantCount,
    overallCategoryCounts,
    overallCategoryBreakdown,
    rangeReports,
  };
}

function csvEscape(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generates an Excel-compatible UTF-8 BOM CSV containing:
 * 1) Summary table per IP range (counts & device types)
 * 2) Full device inventory grouped by IP range
 */
export function networkRangeReportToCsv(
  bundle: NetworkScanRangeReportBundle,
  onlyRangeKey?: string | null
): string {
  const targetRanges = onlyRangeKey
    ? bundle.rangeReports.filter((r) => r.rangeKey === onlyRangeKey)
    : bundle.rangeReports;

  const lines: string[] = [];
  lines.push(
    [
      'تقرير فحص نطاقات IP والأجهزة المتصلة',
      bundle.facility.organizationName,
      bundle.facility.facilityName,
      new Date(bundle.generatedAtIso).toLocaleString('ar-SA'),
    ]
      .map(csvEscape)
      .join(',')
  );
  if (bundle.searchFilterLabel) {
    lines.push(['فلتر البحث المطبق', bundle.searchFilterLabel].map(csvEscape).join(','));
  }
  lines.push('');

  // Section 1: Summary per IP Range
  lines.push('ملخص النطاقات وعدد الأجهزة وتوزيع الأنواع');
  lines.push(
    [
      'نطاق IP',
      'التسمية',
      'إجمالي الأجهزة',
      'نشط',
      'صامت',
      'خامل',
      'كمبيوتر',
      'طابعة شبكية',
      'سويتش',
      'راوتر/بوابة',
      'خادم',
      'Wi-Fi AP',
      'كاميرا IP',
      'هاتف/لوحي',
      'أخرى',
    ]
      .map(csvEscape)
      .join(',')
  );

  for (const r of targetRanges) {
    lines.push(
      [
        r.rangeKey,
        r.rangeLabel,
        r.totalDevices,
        r.activeCount,
        r.silentCount,
        r.dormantCount,
        r.categoryCounts.computer,
        r.categoryCounts.printer,
        r.categoryCounts.switch,
        r.categoryCounts.router,
        r.categoryCounts.server,
        r.categoryCounts.wifiAp,
        r.categoryCounts.camera,
        r.categoryCounts.mobile,
        r.categoryCounts.unknown,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  lines.push('');
  lines.push('جرد الأجهزة التفصيلي لكل نطاق IP');
  lines.push(
    [
      'نطاق IP',
      'عنوان IP',
      'عنوان MAC',
      'اسم الجهاز',
      'نوع الجهاز',
      'الشركة المصنّعة',
      'الموديل / التفاصيل',
      'نظام التشغيل',
      'الحالة',
      'زمن الاستجابة',
      'المبنى والموقع',
    ]
      .map(csvEscape)
      .join(',')
  );

  for (const r of targetRanges) {
    for (const dev of r.devices) {
      lines.push(
        [
          r.rangeKey,
          dev.ipAddress,
          dev.macAddress,
          dev.hostname,
          dev.categoryLabelAr,
          dev.vendorDisplay,
          dev.modelDisplay,
          dev.osLabelAr,
          dev.statusLabelAr,
          dev.rttDisplay,
          dev.locationDisplay,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

function htmlEscape(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an RTL Arabic styled Excel (.xls) document for the searched/scanned IP range report.
 */
export function networkRangeReportToExcelHtml(
  bundle: NetworkScanRangeReportBundle,
  onlyRangeKey?: string | null
): string {
  const targetRanges = onlyRangeKey
    ? bundle.rangeReports.filter((r) => r.rangeKey === onlyRangeKey)
    : bundle.rangeReports;

  const summaryRowsHtml = targetRanges
    .map(
      (r) => `<tr>
        <td>${htmlEscape(r.rangeKey)}</td>
        <td>${htmlEscape(r.rangeLabel)}</td>
        <td><b>${r.totalDevices}</b></td>
        <td>${r.activeCount}</td>
        <td>${r.silentCount}</td>
        <td>${r.dormantCount}</td>
        <td>${r.categoryCounts.computer}</td>
        <td>${r.categoryCounts.printer}</td>
        <td>${r.categoryCounts.switch}</td>
        <td>${r.categoryCounts.router}</td>
        <td>${r.categoryCounts.server}</td>
        <td>${r.categoryCounts.wifiAp}</td>
        <td>${r.categoryCounts.camera}</td>
        <td>${r.categoryCounts.mobile}</td>
        <td>${r.categoryCounts.unknown}</td>
      </tr>`
    )
    .join('\n');

  const detailSectionsHtml = targetRanges
    .map(
      (r) => `
      <h3>نطاق IP: ${htmlEscape(r.rangeLabel)} — إجمالي الأجهزة: ${r.totalDevices}</h3>
      <table>
        <thead>
          <tr>
            <th>عنوان IP</th>
            <th>عنوان MAC</th>
            <th>اسم الجهاز</th>
            <th>نوع الجهاز</th>
            <th>الشركة المصنّعة</th>
            <th>الموديل</th>
            <th>نظام التشغيل</th>
            <th>الحالة</th>
            <th>زمن الاستجابة</th>
            <th>المبنى والموقع</th>
          </tr>
        </thead>
        <tbody>
          ${r.devices
            .map(
              (d) => `<tr>
                <td>${htmlEscape(d.ipAddress)}</td>
                <td>${htmlEscape(d.macAddress)}</td>
                <td>${htmlEscape(d.hostname)}</td>
                <td>${htmlEscape(d.categoryLabelAr)}</td>
                <td>${htmlEscape(d.vendorDisplay)}</td>
                <td>${htmlEscape(d.modelDisplay)}</td>
                <td>${htmlEscape(d.osLabelAr)}</td>
                <td>${htmlEscape(d.statusLabelAr)}</td>
                <td>${htmlEscape(d.rttDisplay)}</td>
                <td>${htmlEscape(d.locationDisplay)}</td>
              </tr>`
            )
            .join('\n')}
        </tbody>
      </table>`
    )
    .join('\n');

  return `<html dir="rtl" lang="ar"><head><meta charset="utf-8" /><style>
    body { font-family: Tahoma, Arial, sans-serif; direction: rtl; }
    h2, h3 { color: #0f172a; }
    table { border-collapse: collapse; width: 100%; margin-bottom: 18px; }
    th { background: #0f172a; color: #ffffff; padding: 6px 8px; border: 1px solid #334155; font-size: 12px; }
    td { padding: 5px 8px; border: 1px solid #cbd5e1; font-size: 11px; }
  </style></head><body>
    <h2>تقرير فحص نطاقات IP والأجهزة المتصلة — ${htmlEscape(bundle.facility.organizationName)} (${htmlEscape(bundle.facility.facilityName)})</h2>
    ${bundle.searchFilterLabel ? `<p><b>فلتر البحث:</b> ${htmlEscape(bundle.searchFilterLabel)}</p>` : ''}
    <h3>ملخص النطاقات وعدد الأجهزة حسب النوع</h3>
    <table>
      <thead>
        <tr>
          <th>نطاق IP</th><th>التسمية</th><th>الإجمالي</th><th>نشط</th><th>صامت</th><th>خامل</th>
          <th>كمبيوتر</th><th>طابعة</th><th>سويتش</th><th>راوتر</th><th>خادم</th><th>Wi-Fi</th><th>كاميرا</th><th>جوال</th><th>أخرى</th>
        </tr>
      </thead>
      <tbody>${summaryRowsHtml}</tbody>
    </table>
    ${detailSectionsHtml}
  </body></html>`;
}
