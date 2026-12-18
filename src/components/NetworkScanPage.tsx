import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Building2,
  Cable,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  GitCompareArrows,
  Globe,
  Layers,
  MapPin,
  Monitor,
  Network,
  PlugZap,
  Plus,
  Printer,
  Radar,
  RefreshCw,
  Router,
  Ruler,
  Search,
  Server,
  Smartphone,
  Terminal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import { matchDiscoveredDeviceToCatalog } from '../data/deviceCatalog';
import { networkApi } from '../services/api';
import {
  DiscoveredDeviceCategory,
  DiscoveredDeviceStatus,
  DiscoveredOsFamily,
  IpRangeInput,
  RemoteHostTestResult,
  ScanMode,
} from '../types/network';
import { computeDeviceLocationAndDistance } from '../utils/networkDistance';
import { sortFloorsArchitecturally } from '../utils/floorOrder';
import {
  analyzeClientRangeOverlaps,
  expandContiguousSubnetsFromFirstToLast,
  mergeOverlappingClientRanges,
  parseBulkRangesText,
  parseRangeEntryClient,
} from '../utils/networkRangeAnalysis';
import {
  buildNetworkRangeReports,
  matchesIpRangeSearchQuery,
  networkRangeReportToExcelHtml,
  parseIpRangeSearchFilter,
} from '../utils/networkRangeReport';
import { exportNetworkRangeReportPdf } from '../utils/projectExport';
import { formatDecimal } from '../utils/numberFormat';
import { NetworkRangeReportModal } from './NetworkRangeReportModal';

const CATEGORY_LABELS: Record<DiscoveredDeviceCategory, string> = {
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

const CATEGORY_BADGE_CLASSES: Record<DiscoveredDeviceCategory, string> = {
  computer: 'border-teal-300 bg-teal-50 text-teal-950',
  printer: 'border-amber-300 bg-amber-50 text-amber-950',
  router: 'border-sky-300 bg-sky-50 text-sky-950',
  switch: 'border-indigo-300 bg-indigo-50 text-indigo-950',
  wifiAp: 'border-blue-300 bg-blue-50 text-blue-950',
  server: 'border-purple-300 bg-purple-50 text-purple-950',
  mobile: 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-950',
  camera: 'border-rose-300 bg-rose-50 text-rose-950',
  unknown: 'border-slate-300 bg-slate-50 text-black',
};

const OS_FAMILY_LABELS: Record<DiscoveredOsFamily, string> = {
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

const OS_FAMILY_BADGE_CLASSES: Record<DiscoveredOsFamily, string> = {
  windows: 'border-sky-300 bg-sky-50 text-sky-950',
  macos: 'border-slate-400 bg-slate-100 text-slate-900',
  linux: 'border-orange-300 bg-orange-50 text-orange-950',
  ios: 'border-violet-300 bg-violet-50 text-violet-950',
  android: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  network_os: 'border-indigo-300 bg-indigo-50 text-indigo-950',
  printer_fw: 'border-amber-300 bg-amber-50 text-amber-950',
  embedded: 'border-rose-300 bg-rose-50 text-rose-950',
  unknown: 'border-slate-200 bg-slate-50 text-neutral-700',
};

export const NetworkScanPage: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const facility = usePlannerStore((s) => s.facility);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const deviceCatalog = usePlannerStore((s) => s.deviceCatalog);

  const networkMonitor = usePlannerStore((s) => s.networkMonitor);
  const latestScan = usePlannerStore((s) => s.latestNetworkScan);
  const recentScans = usePlannerStore((s) => s.recentNetworkScans);
  const savedIpRanges = usePlannerStore((s) => s.savedIpRanges);
  const scanLoading = usePlannerStore((s) => s.networkScanLoading);

  const loadNetworkStatus = usePlannerStore((s) => s.loadNetworkStatus);
  const triggerNetworkScan = usePlannerStore((s) => s.triggerNetworkScan);
  const saveIpRange = usePlannerStore((s) => s.saveIpRange);
  const removeIpRange = usePlannerStore((s) => s.removeIpRange);
  const deleteScannedIpRange = usePlannerStore((s) => s.deleteScannedIpRange);
  const setNetworkAutoWatch = usePlannerStore((s) => s.setNetworkAutoWatch);
  const updateDiscoveredDevice = usePlannerStore((s) => s.updateDiscoveredDevice);
  const placeDiscoveredDeviceOnFloor = usePlannerStore(
    (s) => s.placeDiscoveredDeviceOnFloor
  );
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const setInspectedSpecTarget = usePlannerStore((s) => s.setInspectedSpecTarget);
  const setNetworkPointTestTarget = usePlannerStore((s) => s.setNetworkPointTestTarget);

  const canScan = userHasPermission(currentUser, 'network:scan');
  const canDesign = userHasPermission(currentUser, 'workspace:design');

  const [selectedIface, setSelectedIface] = useState<string>('');
  const [scanMode, setScanMode] = useState<ScanMode>('fast');
  const [spanAllBetween, setSpanAllBetween] = useState<boolean>(true);
  const [includeOverlappingSubnets, setIncludeOverlappingSubnets] = useState<boolean>(true);
  const [showBulkPaste, setShowBulkPaste] = useState<boolean>(false);
  const [bulkPasteText, setBulkPasteText] = useState<string>('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [rangeStatusMsg, setRangeStatusMsg] = useState<string | null>(null);
  const [rangeFilter, setRangeFilter] = useState<string>('all');
  const [rangeSearchQuery, setRangeSearchQuery] = useState<string>('');
  const activeLocalModalId = usePlannerStore((s) => s.activeLocalModalId);
  const setActiveLocalModal = usePlannerStore((s) => s.setActiveLocalModal);
  const [reportModalState, setReportModalState] = useState<{
    open: boolean;
    rangeKey: string | null;
  }>({ open: false, rangeKey: null });

  useEffect(() => {
    if (activeLocalModalId !== 'network:rangeReport' && reportModalState.open) {
      setReportModalState({ open: false, rangeKey: null });
    }
  }, [activeLocalModalId, reportModalState.open]);
  const [quickPdfRangeKey, setQuickPdfRangeKey] = useState<string | null>(null);
  const [deletingRangeKey, setDeletingRangeKey] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [osFilter, setOsFilter] = useState<string>('all');
  const [buildingFilter, setBuildingFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [tablePage, setTablePage] = useState<number>(1);
  const [tablePageSize, setTablePageSize] = useState<number>(50);
  const [locationDrafts, setLocationDrafts] = useState<Record<string, string>>({});

  // Remote Host Connection Test (Test-NetConnection -InformationLevel Detailed)
  const remoteTestSectionRef = useRef<HTMLDivElement | null>(null);
  const [remoteHostInput, setRemoteHostInput] = useState<string>('www.contoso.com');
  const [remotePortInput, setRemotePortInput] = useState<string>('');
  const [remoteTraceRoute, setRemoteTraceRoute] = useState<boolean>(false);
  const [remoteTestLoading, setRemoteTestLoading] = useState<boolean>(false);
  const [remoteTestError, setRemoteTestError] = useState<string | null>(null);
  const [remoteTestResult, setRemoteTestResult] = useState<RemoteHostTestResult | null>(null);
  const [remoteTestDeviceId, setRemoteTestDeviceId] = useState<string | null>(null);
  const [autoOpenPointModalAfterTest, setAutoOpenPointModalAfterTest] = useState<boolean>(true);
  const [remoteTestHistory, setRemoteTestHistory] = useState<RemoteHostTestResult[]>([]);
  const [copiedDetailed, setCopiedDetailed] = useState<boolean>(false);

  // Manual Multi-Range Input Rows ("من IP" -> "إلى IP") — full .1 to .254 default
  const [manualRanges, setManualRanges] = useState<IpRangeInput[]>([
    { label: 'نطاق IP للشبكة 1', fromIp: '177.12.3.1', toIp: '177.12.3.254' },
    { label: 'نطاق IP للشبكة 2', fromIp: '11.1.100.1', toIp: '11.1.100.254' },
  ]);

  const liveOverlapPreview = useMemo(
    () => analyzeClientRangeOverlaps(manualRanges, savedIpRanges, networkMonitor?.interfaces ?? []),
    [manualRanges, networkMonitor?.interfaces, savedIpRanges]
  );

  useEffect(() => {
    void loadNetworkStatus();
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadNetworkStatus({ light: true });
    }, 8000);
    return () => clearInterval(id);
  }, [loadNetworkStatus]);

  const interfaces = networkMonitor?.interfaces ?? [];
  const connectedWired = interfaces.filter((i) => i.isWired && i.connected);
  const readyWired = interfaces.filter((i) => i.isWired && !i.connected);
  const devices = latestScan?.devices ?? [];

  // Collect all connected local IPv4 subnets/IPs across all NICs
  const allConnectedLocalSubnets = useMemo(() => {
    const out: Array<{ ifaceName: string; ipAddress: string; cidr: string; isWired: boolean }> = [];
    for (const iface of interfaces) {
      if (!iface.connected) continue;
      const list = iface.ipAddresses?.length
        ? iface.ipAddresses
        : iface.ipAddress
        ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
        : [];
      for (const item of list) {
        out.push({
          ifaceName: iface.name,
          ipAddress: item.ipAddress,
          cidr: item.cidr || `${item.ipAddress}/24`,
          isWired: iface.isWired,
        });
      }
    }
    return out;
  }, [interfaces]);

  const distinctRangesInScan = useMemo(() => {
    const set = new Set<string>();
    for (const d of devices) {
      const key = (d.subnetRange || '').trim();
      if (key) {
        set.add(key);
      } else {
        const parts = (d.ipAddress || '').split('.');
        if (parts.length === 4) set.add(`${parts[0]}.${parts[1]}.${parts[2]}.0/24`);
      }
    }
    return Array.from(set);
  }, [devices]);

  const categorySummary = useMemo(() => {
    let computers = 0;
    let printers = 0;
    let infra = 0;
    let mobiles = 0;
    let cameras = 0;
    let activeCount = 0;
    let silentCount = 0;
    let dormantCount = 0;
    const osCounts: Record<DiscoveredOsFamily, number> = {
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
    for (const d of devices) {
      const cat = d.isGateway ? 'router' : d.deviceCategory ?? 'unknown';
      if (cat === 'computer') computers += 1;
      else if (cat === 'printer') printers += 1;
      else if (cat === 'mobile') mobiles += 1;
      else if (cat === 'camera') cameras += 1;
      else if (cat === 'router' || cat === 'switch' || cat === 'wifiAp' || cat === 'server') {
        infra += 1;
      }
      const osFam: DiscoveredOsFamily = d.osFamily ?? 'unknown';
      osCounts[osFam] = (osCounts[osFam] ?? 0) + 1;
      const st = d.deviceStatus ?? 'active';
      if (st === 'silent_idle') silentCount += 1;
      else if (st === 'offline_dormant') dormantCount += 1;
      else activeCount += 1;
    }
    return {
      computers,
      printers,
      infra,
      mobiles,
      cameras,
      osCounts,
      activeCount,
      silentCount,
      dormantCount,
    };
  }, [devices]);

  const parsedRangeSearch = useMemo(
    () => parseIpRangeSearchFilter(rangeSearchQuery),
    [rangeSearchQuery]
  );

  const rangeMatchedDevices = useMemo(() => {
    return devices.filter((d) => {
      if (rangeFilter !== 'all') {
        const devRangeKey =
          (d.subnetRange || '').trim() ||
          (() => {
            const parts = (d.ipAddress || '').split('.');
            return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0/24` : 'نطاق غير محدد';
          })();
        if (devRangeKey !== rangeFilter) return false;
      }
      if (!matchesIpRangeSearchQuery(d, parsedRangeSearch, savedIpRanges)) return false;
      return true;
    });
  }, [devices, rangeFilter, parsedRangeSearch, savedIpRanges]);

  const filteredDevices = useMemo(() => {
    return rangeMatchedDevices.filter((d) => {
      if (statusFilter !== 'all') {
        const st: DiscoveredDeviceStatus = d.deviceStatus ?? 'active';
        if (st !== statusFilter) return false;
      }
      if (osFilter !== 'all') {
        const osFam: DiscoveredOsFamily = d.osFamily ?? 'unknown';
        if (osFam !== osFilter) return false;
      }
      if (buildingFilter !== 'all') {
        const devFloor = d.assignedFloorId ? sites.find((s) => s.id === d.assignedFloorId) : undefined;
        const devBuildingId = d.assignedBuildingId || devFloor?.subFacilityId || '';
        if (buildingFilter === 'unassigned') {
          if (devBuildingId) return false;
        } else if (devBuildingId !== buildingFilter) {
          return false;
        }
      }
      if (categoryFilter !== 'all') {
        const cat = d.isGateway ? 'router' : d.deviceCategory ?? 'unknown';
        if (categoryFilter === 'infra') {
          return cat === 'router' || cat === 'switch' || cat === 'wifiAp' || cat === 'server';
        }
        return cat === categoryFilter;
      }
      return true;
    });
  }, [rangeMatchedDevices, categoryFilter, osFilter, buildingFilter, statusFilter, sites]);

  const activeRangeSearchLabel = useMemo(() => {
    const parts: string[] = [];
    if (rangeFilter !== 'all') parts.push(rangeFilter);
    if (parsedRangeSearch.mode !== 'empty') parts.push(parsedRangeSearch.displayLabel);
    return parts.length > 0 ? parts.join(' • ') : null;
  }, [rangeFilter, parsedRangeSearch]);

  // Reset pagination to page 1 when filters or device list change
  useEffect(() => {
    setTablePage(1);
  }, [rangeFilter, rangeSearchQuery, categoryFilter, osFilter, buildingFilter, statusFilter, devices.length]);

  const totalTablePages = Math.max(1, Math.ceil(filteredDevices.length / tablePageSize));
  const safeTablePage = Math.min(tablePage, totalTablePages);
  const visibleDevices = useMemo(() => {
    const start = (safeTablePage - 1) * tablePageSize;
    return filteredDevices.slice(start, start + tablePageSize);
  }, [filteredDevices, safeTablePage, tablePageSize]);

  // Precomputed O(1) lookup maps to avoid O(N*M^2) work inside per-row rendering
  const siteByIdMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const sortedFloorsByBuildingId = useMemo(() => {
    const map = new Map<string, typeof sites>();
    const allSorted = sortFloorsArchitecturally(sites);
    map.set('', allSorted);
    for (const sf of subFacilities) {
      map.set(
        sf.id,
        sortFloorsArchitecturally(sites.filter((s) => s.subFacilityId === sf.id))
      );
    }
    return map;
  }, [sites, subFacilities]);

  const catalogGroupsByCategory = useMemo(() => {
    const cats: DiscoveredDeviceCategory[] = [
      'computer',
      'printer',
      'router',
      'switch',
      'wifiAp',
      'server',
      'mobile',
      'camera',
      'unknown',
    ];
    const map = new Map<
      DiscoveredDeviceCategory,
      { matching: typeof deviceCatalog; other: typeof deviceCatalog }
    >();
    for (const cat of cats) {
      const matching = deviceCatalog.filter(
        (c) => c.type === cat || c.baseElementType === cat
      );
      const matchIds = new Set(matching.map((m) => m.id));
      const other = deviceCatalog.filter((c) => !matchIds.has(c.id));
      map.set(cat, { matching, other });
    }
    return map;
  }, [deviceCatalog]);

  const linkedJackByDeviceOrElementId = useMemo(() => {
    const byDevice = new Map<
      string,
      { id: string; siteId: string; code: string; num?: string; status?: string }
    >();
    const byElement = new Map<
      string,
      { id: string; siteId: string; code: string; num?: string; status?: string }
    >();
    for (const s of sites) {
      for (const e of s.elements) {
        if (e.type !== 'wallJack') continue;
        const info = {
          id: e.id,
          siteId: s.id,
          code: e.pointCode || e.name,
          num: e.pointNumber,
          status: e.pointTest?.status,
        };
        byElement.set(e.id, info);
        if (e.linkedDiscoveredDeviceId) {
          byDevice.set(e.linkedDiscoveredDeviceId, info);
        }
      }
    }
    return { byDevice, byElement };
  }, [sites]);

  const rangeReportBundle = useMemo(
    () =>
      buildNetworkRangeReports({
        devices: filteredDevices,
        facility,
        scan: latestScan,
        deviceCatalog,
        subFacilities,
        sites,
        savedIpRanges,
        searchFilterLabel: activeRangeSearchLabel,
        selectedRangeKey: rangeFilter !== 'all' ? rangeFilter : null,
      }),
    [
      filteredDevices,
      facility,
      latestScan,
      deviceCatalog,
      subFacilities,
      sites,
      savedIpRanges,
      activeRangeSearchLabel,
      rangeFilter,
    ]
  );

  const handleQuickExportRangePdf = async (onlyRangeKey: string | null) => {
    setQuickPdfRangeKey(onlyRangeKey ?? '__ALL__');
    try {
      await exportNetworkRangeReportPdf({
        bundle: rangeReportBundle,
        onlyRangeKey,
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'تعذر تصدير تقرير النطاق بصيغة PDF');
    } finally {
      setQuickPdfRangeKey(null);
    }
  };

  const handleQuickExportRangeExcel = (onlyRangeKey: string | null) => {
    const html = networkRangeReportToExcelHtml(rangeReportBundle, onlyRangeKey);
    const blob = new Blob([`\uFEFF${html}`], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const tag = (onlyRangeKey || activeRangeSearchLabel || 'all-ranges').replace(
      /[^a-zA-Z0-9._-]+/g,
      '_'
    );
    a.href = url;
    a.download = `network-range-report-${tag}-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleManualAutoScan = async () => {
    setScanError(null);
    setRangeStatusMsg(null);
    try {
      await triggerNetworkScan({ interfaceName: selectedIface || undefined, scanMode });
      setRangeFilter('all');
      setRangeSearchQuery('');
      setCategoryFilter('all');
      setOsFilter('all');
      setBuildingFilter('all');
      setStatusFilter('all');
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'تعذر إجراء مسح الشبكة');
    }
  };

  const handleManualRangeScan = async (rangesToScan: IpRangeInput[], forceSpan = spanAllBetween) => {
    setScanError(null);
    setRangeStatusMsg(null);
    const nonEmpty = rangesToScan.filter((r) => r.fromIp.trim());
    if (nonEmpty.length === 0) {
      setScanError('يرجى إدخال عنوان IP البداية (من IP) أو CIDR على الأقل.');
      return;
    }
    const preview = analyzeClientRangeOverlaps(nonEmpty);
    if (preview.invalidErrors.length > 0) {
      setScanError(preview.invalidErrors[0]);
      return;
    }
    // Only request gap-spanning if gap between first & last range fits safely inside backend 8192 cap
    const shouldSpan =
      Boolean(forceSpan) &&
      nonEmpty.length > 1 &&
      preview.uniqueIpsCount + preview.spanGapIpsCount <= 8192;

    try {
      await triggerNetworkScan({
        ranges: nonEmpty,
        scanMode,
        spanAllBetween: shouldSpan,
        includeOverlappingSubnets,
      });
      setRangeFilter('all');
      setRangeSearchQuery('');
      setCategoryFilter('all');
      setOsFilter('all');
      setBuildingFilter('all');
      setStatusFilter('all');
      setRangeStatusMsg(
        `اكتمل المسح الشامل (${scanMode === 'deep' ? 'معمّق' : 'سريع'}) من أول نطاق إلى آخر نطاق (${nonEmpty.length} نطاق • ${formatDecimal(preview.uniqueIpsCount, 0)} عنوان فريد${includeOverlappingSubnets ? ' + فحص الشبكات المتداخلة والمجاورة' : ''}) وحُفظت النتائج في SQLite.`
      );
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'تعذر مسح نطاقات IP المدخلة');
    }
  };

  const handleApplyBulkPaste = () => {
    const parsed = parseBulkRangesText(bulkPasteText);
    if (parsed.length === 0) {
      setScanError('لم يتم العثور على نطاقات صالحة في النص الملصق (استخدم CIDR مثل 10.0.1.0/24 أو 10.0.1.1-10.0.1.254).');
      return;
    }
    setScanError(null);
    setManualRanges(parsed);
    setShowBulkPaste(false);
    setBulkPasteText('');
    setRangeStatusMsg(`تم تحليل وإضافة ${parsed.length} نطاقات بنجاح — اضغط «فحص جميع النطاقات المدخلة» لبدء المسح.`);
  };

  const handleExpandContiguousFromFirstToLast = () => {
    const nonEmpty = manualRanges.filter((r) => r.fromIp.trim());
    if (nonEmpty.length < 2) {
      setScanError('أدخل أول نطاق وآخر نطاق على الأقل لتوليد الشبكات المتسلسلة بينهما.');
      return;
    }
    const expanded = expandContiguousSubnetsFromFirstToLast(nonEmpty, 32);
    setManualRanges(expanded);
    setScanError(null);
    setRangeStatusMsg(
      `تم ترتيب وتوليد ${expanded.length} نطاق متسلسل من أول نطاق (${expanded[0]?.fromIp}) إلى آخر نطاق (${expanded[expanded.length - 1]?.toIp}).`
    );
  };

  const addManualRangeRow = () => {
    setManualRanges((prev) => [
      ...prev,
      { label: `نطاق IP للشبكة ${prev.length + 1}`, fromIp: '', toIp: '' },
    ]);
  };

  const updateManualRangeRow = (idx: number, patch: Partial<IpRangeInput>) => {
    setManualRanges((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeManualRangeRow = (idx: number) => {
    setManualRanges((prev) => {
      if (prev.length <= 1) {
        return [{ label: '', fromIp: '', toIp: '' }];
      }
      return prev.filter((_, i) => i !== idx);
    });
    setRangeStatusMsg(
      manualRanges.length <= 1
        ? 'تم مسح حقول النطاق اليدوي.'
        : 'تم حذف النطاق من قائمة المسح اليدوي.'
    );
  };

  const handleDeleteSavedRange = async (sr: IpRangeInput) => {
    if (!sr.id || !canScan) return;
    setScanError(null);
    try {
      await removeIpRange(sr.id);
      setRangeStatusMsg(`تم حذف النطاق المحفوظ «${sr.label || `${sr.fromIp} - ${sr.toIp}`}» بنجاح.`);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'تعذر حذف النطاق المحفوظ');
    }
  };

  const handleDeleteScannedRange = async (
    rangeKey: string,
    rangeLabel?: string,
    devicesCountInRange?: number
  ) => {
    if (!canScan || !latestScan || deletingRangeKey) return;
    const label = rangeLabel || rangeKey;
    const countText =
      typeof devicesCountInRange === 'number' ? ` (${devicesCountInRange} جهاز)` : '';
    const confirmed = window.confirm(
      `هل أنت متأكد من حذف نطاق IP «${label}»${countText} من نتائج المسح وقاعدة البيانات؟`
    );
    if (!confirmed) return;

    setScanError(null);
    setDeletingRangeKey(rangeKey);
    try {
      const deletedCount = await deleteScannedIpRange(rangeKey);
      if (rangeFilter === rangeKey) setRangeFilter('all');
      if (reportModalState.open && reportModalState.rangeKey === rangeKey) {
        setReportModalState({ open: false, rangeKey: null });
      }
      setRangeStatusMsg(
        `تم حذف نطاق IP «${label}» وإزالة ${deletedCount} جهازاً من نتائج المسح وقاعدة البيانات.`
      );
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'تعذر حذف نطاق IP المحدد');
    } finally {
      setDeletingRangeKey(null);
    }
  };

  const appendSubnetAsRange = (ipAddress: string, ifaceName: string) => {
    const octets = ipAddress.split('.');
    if (octets.length !== 4) return;
    const prefix = `${octets[0]}.${octets[1]}.${octets[2]}`;
    const fromIp = `${prefix}.1`;
    const toIp = `${prefix}.254`;
    setManualRanges((prev) => {
      if (prev.some((r) => r.fromIp === fromIp && r.toIp === toIp)) return prev;
      return [...prev, { label: `نطاق IP كامل ${ifaceName} (${prefix}.1–254)`, fromIp, toIp }];
    });
  };

  const handleRunRemoteHostTest = async (
    overrideHost?: string,
    overridePort?: string,
    linkedDeviceId?: string | null
  ) => {
    const targetHost = (overrideHost ?? remoteHostInput).trim();
    const targetPortStr = (overridePort ?? remotePortInput).trim();
    if (!targetHost) {
      setRemoteTestError('يرجى إدخال اسم المضيف (مثل www.contoso.com) أو عنوان IP البعيد.');
      return;
    }
    let parsedPort: number | null = null;
    if (targetPortStr) {
      const n = Number(targetPortStr);
      if (!Number.isInteger(n) || n < 1 || n > 65535) {
        setRemoteTestError('رقم المنفذ (Port) يجب أن يكون رقماً صحيحاً بين 1 و 65535.');
        return;
      }
      parsedPort = n;
    }
    if (overrideHost !== undefined) setRemoteHostInput(targetHost);
    if (overridePort !== undefined) setRemotePortInput(targetPortStr);
    const matchedDev =
      (linkedDeviceId ? devices.find((d) => d.id === linkedDeviceId) : undefined) ??
      devices.find(
        (d) =>
          d.ipAddress === targetHost ||
          (d.hostname && d.hostname.toLowerCase() === targetHost.toLowerCase())
      ) ??
      null;
    setRemoteTestDeviceId(matchedDev?.id ?? null);
    setRemoteTestError(null);
    setRemoteTestLoading(true);
    setCopiedDetailed(false);
    try {
      const { result } = await networkApi.testRemoteConnection({
        computerName: targetHost,
        port: parsedPort,
        traceRoute: remoteTraceRoute,
      });
      setRemoteTestResult(result);
      setRemoteTestHistory((prev) => [
        result,
        ...prev.filter(
          (h) =>
            !(
              h.computerName.toLowerCase() === result.computerName.toLowerCase() &&
              h.remotePort === result.remotePort
            )
        ),
      ].slice(0, 6));
      if (autoOpenPointModalAfterTest) {
        setNetworkPointTestTarget({
          source: 'network_test',
          siteId: matchedDev?.assignedFloorId ?? activeSiteId,
          buildingId: matchedDev?.assignedBuildingId ?? null,
          roomId: matchedDev?.assignedRoomId ?? null,
          discoveredDeviceId: matchedDev?.id ?? null,
          initialRemoteTest: result,
          initialTargetHost: result.remoteAddress || targetHost,
        });
      }
    } catch (err) {
      setRemoteTestError(
        err instanceof Error ? err.message : 'تعذر إجراء فحص الاتصال بالمضيف البعيد'
      );
    } finally {
      setRemoteTestLoading(false);
    }
  };

  const handleCopyDetailedOutput = async () => {
    if (!remoteTestResult?.detailedOutput) return;
    try {
      await navigator.clipboard.writeText(remoteTestResult.detailedOutput);
      setCopiedDetailed(true);
      setTimeout(() => setCopiedDetailed(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  return (
    <div dir="rtl" className="flex-1 overflow-y-auto bg-slate-100 p-6 text-black">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Top Wired Monitor & Auto-Scan Control Header */}
        <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-700 text-white">
                <Radar className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-base font-extrabold text-black">
                  المسح المتقدم والشامل للشبكات السلكية والنطاقات (النشطة والخاملة)
                </h1>
                <p className="mt-0.5 text-xs font-medium text-neutral-800">
                  يمسح النظام كامل الشبكة من أول IP إلى آخر IP (`.1 → .254`) بنمط المسح السريع المتوازي، ويكشف الأجهزة النشطة والصامتة (المغلقة للجدار الناري أو في وضع السكون عبر ARP/TCP-RST) والخاملة السابقة.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canScan}
                  checked={networkMonitor?.autoWatchEnabled ?? true}
                  onChange={(e) => void setNetworkAutoWatch(e.target.checked)}
                  className="accent-sky-700"
                />
                <span>مسح تلقائي عند الاتصال السلكي</span>
              </label>

              <select
                aria-label="نمط المسح المتقدم"
                value={scanMode}
                onChange={(e) => setScanMode(e.target.value as ScanMode)}
                className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-extrabold text-black focus:border-sky-600 focus:outline-none"
              >
                <option value="fast">⚡ مسح شامل سريع (كل العناوين • 72 مسار)</option>
                <option value="deep">🔎 مسح شامل معمّق (كشف L3 + 11 منفذ استيقاظ)</option>
              </select>

              <select
                aria-label="اختيار منفذ الشبكة"
                value={selectedIface}
                onChange={(e) => setSelectedIface(e.target.value)}
                className="font-mono-tech rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                <option value="">تلقائي (جميع المنافذ ونطاقات IP المتصلة)</option>
                {interfaces
                  .filter((i) => i.connected)
                  .map((iface) => (
                    <option key={iface.name} value={iface.name}>
                      {iface.name} — {iface.isWired ? 'سلكي Ethernet' : iface.hardwarePort} (
                      {iface.ipAddresses && iface.ipAddresses.length > 1
                        ? `${iface.ipAddresses.length} عناوين IP`
                        : iface.ipAddress}
                      )
                    </option>
                  ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  setNetworkPointTestTarget({
                    source: 'network_test',
                    siteId: activeSiteId,
                    initialRemoteTest: remoteTestResult,
                    initialTargetHost: remoteTestResult?.remoteAddress || remoteHostInput || null,
                  })
                }
                className="flex items-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 transition cursor-pointer"
              >
                <PlugZap className="h-4 w-4" />
                <span>اختبار وتعريف نقطة شبكية</span>
              </button>

              <button
                type="button"
                disabled={!canScan || scanLoading || networkMonitor?.scanningNow}
                onClick={() => void handleManualAutoScan()}
                className="flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-sky-800 disabled:opacity-50 transition cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${scanLoading || networkMonitor?.scanningNow ? 'animate-spin' : ''}`}
                />
                <span>
                  {scanLoading || networkMonitor?.scanningNow ? 'جارٍ المسح...' : 'مسح الشبكة المتصلة'}
                </span>
              </button>
            </div>
          </div>

          {scanError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900">
              {scanError}
            </div>
          )}

          {rangeStatusMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-black">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>{rangeStatusMsg}</span>
            </div>
          )}

          {networkMonitor?.lastEventMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-bold text-black">
              <CheckCircle2 className="h-4 w-4 text-sky-700 shrink-0" />
              <span>{networkMonitor.lastEventMessage}</span>
            </div>
          )}

          {/* Active & Ready Wired Interfaces Strip (with ALL multiple IPs per NIC!) */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {interfaces.map((iface) => {
              const addrList = iface.ipAddresses?.length
                ? iface.ipAddresses
                : iface.ipAddress
                ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
                : [];
              return (
                <div
                  key={iface.name}
                  className={`rounded-xl border p-3 text-xs ${
                    iface.connected && iface.isWired
                      ? 'border-emerald-400 bg-emerald-50/70'
                      : iface.connected
                      ? 'border-sky-300 bg-sky-50/60'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-extrabold text-black">
                      {iface.isWired ? (
                        <Cable className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Wifi className="h-3.5 w-3.5 text-sky-700" />
                      )}
                      <span>{iface.hardwarePort}</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        iface.connected
                          ? 'bg-emerald-700 text-white'
                          : 'border border-slate-300 bg-white text-neutral-700'
                      }`}
                    >
                      {iface.connected ? 'متصل' : 'غير موصول'}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    {addrList.length === 0 ? (
                      <div className="font-mono-tech text-[11px] font-bold text-black">
                        {iface.name} • بانتظار كيبل LAN
                      </div>
                    ) : (
                      addrList.map((addr) => (
                        <div
                          key={addr.ipAddress}
                          className="font-mono-tech flex items-center justify-between text-[11px] font-bold text-black"
                        >
                          <span>
                            {iface.name} • {addr.cidr || addr.ipAddress}
                          </span>
                          <button
                            type="button"
                            onClick={() => appendSubnetAsRange(addr.ipAddress, iface.name)}
                            title="إضافة نطاق IP لهذا العنوان إلى قائمة المسح اليدوي"
                            className="rounded border border-sky-300 bg-white px-1.5 py-0.5 text-[9px] text-sky-900 hover:bg-sky-100 cursor-pointer"
                          >
                            + نطاق IP
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  {iface.macAddress && (
                    <div className="font-mono-tech mt-1 text-[10px] text-neutral-700">
                      MAC: {iface.macAddress}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Remote Host Connectivity Test (Test-NetConnection -InformationLevel Detailed) */}
        <div
          ref={remoteTestSectionRef}
          className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                <Globe className="h-4 w-4 text-sky-700" />
                <span>فحص الاتصال بمضيف بعيد (Connection to a Remote Host)</span>
                <span className="font-mono-tech rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                  Test-NetConnection • Detailed
                </span>
              </h2>
              <p className="mt-0.5 text-xs font-medium text-neutral-800">
                فحص شامل للوصول إلى أي نطاق أو عنوان IP بعيد: حل أسماء DNS (`NameResolutionResults`)، واجهة الشبكة (`InterfaceAlias`)، عنوان المصدر (`SourceAddress`)، بوابة القفزة التالية (`NetRoute / NextHop`)، وزمن الاستجابة (`PingReplyDetails RTT`) مع خيار فحص منفذ TCP وتتبع المسار.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunRemoteHostTest();
            }}
            className="flex flex-wrap items-end gap-2.5"
          >
            <div className="flex-1 min-w-[230px]">
              <label className="mb-1 block text-[11px] font-bold text-black">
                المضيف البعيد — ComputerName (نطاق أو عنوان IP)
              </label>
              <input
                type="text"
                dir="ltr"
                value={remoteHostInput}
                onChange={(e) => setRemoteHostInput(e.target.value)}
                placeholder="www.contoso.com أو 8.8.8.8 أو 10.10.1.1"
                className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="w-36">
              <label className="mb-1 block text-[11px] font-bold text-black">
                منفذ TCP (اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                inputMode="numeric"
                value={remotePortInput}
                onChange={(e) => setRemotePortInput(e.target.value.replace(/[^\d]/g, '').slice(0, 5))}
                placeholder="443 / 80 / 3389"
                className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black cursor-pointer">
              <input
                type="checkbox"
                checked={remoteTraceRoute}
                onChange={(e) => setRemoteTraceRoute(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-700"
              />
              <span>TraceRoute</span>
            </label>

            <label
              title="فتح نافذة تعريف النقطة الشبكية (الرقم والترميز والموقع) تلقائياً فور انتهاء الاختبار"
              className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-950 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={autoOpenPointModalAfterTest}
                onChange={(e) => setAutoOpenPointModalAfterTest(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-700"
              />
              <span>تعريف النقطة تلقائياً بعد الاختبار</span>
            </label>

            <button
              type="submit"
              disabled={!canScan || remoteTestLoading}
              className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
            >
              <Terminal className={`h-3.5 w-3.5 ${remoteTestLoading ? 'animate-pulse' : ''}`} />
              <span>{remoteTestLoading ? 'جارٍ فحص الاتصال...' : 'فحص الاتصال (Detailed)'}</span>
            </button>
          </form>

          {/* Quick Targets & Common Ports */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-neutral-700">أهداف سريعة:</span>
            {[
              'www.contoso.com',
              '8.8.8.8',
              '1.1.1.1',
              ...(networkMonitor?.defaultGatewayIp ? [networkMonitor.defaultGatewayIp] : []),
            ].map((host) => (
              <button
                key={host}
                type="button"
                disabled={!canScan || remoteTestLoading}
                onClick={() => void handleRunRemoteHostTest(host)}
                className="font-mono-tech rounded-lg border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10.5px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 disabled:opacity-50 cursor-pointer"
              >
                {host}
              </button>
            ))}
            <span className="mr-2 font-bold text-neutral-700">منافذ شائعة:</span>
            {[
              { label: 'Ping فقط', port: '' },
              { label: 'HTTPS:443', port: '443' },
              { label: 'HTTP:80', port: '80' },
              { label: 'SSH:22', port: '22' },
              { label: 'RDP:3389', port: '3389' },
              { label: 'SMB:445', port: '445' },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setRemotePortInput(p.port)}
                className={`font-mono-tech rounded-lg border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                  remotePortInput === p.port
                    ? 'border-sky-600 bg-sky-100 text-sky-950'
                    : 'border-slate-200 bg-white text-neutral-800 hover:border-sky-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {remoteTestError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
              <span>{remoteTestError}</span>
            </div>
          )}

          {remoteTestResult && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              {/* Top Result Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                      remoteTestResult.pingSucceeded
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                        : 'border-rose-300 bg-rose-50 text-rose-950'
                    }`}
                  >
                    {remoteTestResult.pingSucceeded ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
                    )}
                    <span className="font-mono-tech">
                      PingSucceeded : {remoteTestResult.pingSucceeded ? 'True' : 'False'}
                    </span>
                  </span>
                  {remoteTestResult.rttMs != null && (
                    <span className="font-mono-tech rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-extrabold text-sky-950">
                      RTT : {Math.round(remoteTestResult.rttMs)} ms
                      {remoteTestResult.ttl != null ? ` • TTL=${remoteTestResult.ttl}` : ''}
                    </span>
                  )}
                  {remoteTestResult.remotePort != null && (
                    <span
                      className={`font-mono-tech rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                        remoteTestResult.tcpTestSucceeded
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                          : 'border-amber-300 bg-amber-50 text-amber-950'
                      }`}
                    >
                      TCP:{remoteTestResult.remotePort} →{' '}
                      {remoteTestResult.tcpTestSucceeded
                        ? `True${remoteTestResult.tcpConnectMs != null ? ` (${Math.round(remoteTestResult.tcpConnectMs)} ms)` : ''}`
                        : `False${remoteTestResult.tcpError ? ` (${remoteTestResult.tcpError})` : ''}`}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tech text-[10.5px] font-bold text-neutral-700">
                    {new Date(remoteTestResult.testedAt).toLocaleTimeString('ar-SA')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const matchedDev =
                        (remoteTestDeviceId
                          ? devices.find((d) => d.id === remoteTestDeviceId)
                          : undefined) ??
                        devices.find((d) => d.ipAddress === remoteTestResult.remoteAddress) ??
                        null;
                      setNetworkPointTestTarget({
                        source: 'network_test',
                        siteId: matchedDev?.assignedFloorId ?? activeSiteId,
                        buildingId: matchedDev?.assignedBuildingId ?? null,
                        roomId: matchedDev?.assignedRoomId ?? null,
                        discoveredDeviceId: matchedDev?.id ?? null,
                        initialRemoteTest: remoteTestResult,
                        initialTargetHost:
                          remoteTestResult.remoteAddress || remoteTestResult.computerName,
                      });
                    }}
                    className="flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800 transition cursor-pointer"
                  >
                    <PlugZap className="h-3.5 w-3.5" />
                    <span>تعريف النقطة الشبكية (الرقم والترميز والموقع)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyDetailedOutput()}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                  >
                    {copiedDetailed ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                        <span className="text-emerald-800">تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-sky-700" />
                        <span>نسخ التقرير التفصيلي</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {remoteTestResult.errorMessage && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                  {remoteTestResult.errorMessage}
                </div>
              )}

              {/* Split View: Structured Cards (RTL) + Detailed Console Output (LTR) */}
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="grid gap-2 sm:grid-cols-2 content-start text-xs">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      اسم المضيف (ComputerName)
                    </div>
                    <div className="font-mono-tech mt-0.5 font-extrabold text-black break-all">
                      {remoteTestResult.computerName}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      العنوان البعيد (RemoteAddress)
                    </div>
                    <div className="font-mono-tech mt-0.5 font-extrabold text-sky-900">
                      {remoteTestResult.remoteAddress || 'غير محلول'}
                    </div>
                    {remoteTestResult.reverseDnsHostname && (
                      <div className="font-mono-tech text-[10px] font-semibold text-neutral-700">
                        PTR: {remoteTestResult.reverseDnsHostname}
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      نتائج حل الأسماء (NameResolutionResults)
                    </div>
                    {remoteTestResult.nameResolutionResults.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {remoteTestResult.nameResolutionResults.map((ip) => (
                          <span
                            key={ip}
                            className="font-mono-tech rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-extrabold text-sky-950"
                          >
                            {ip}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-0.5 text-[11px] font-bold text-rose-800">
                        فشل حل الاسم عبر DNS
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      واجهة الخروج (InterfaceAlias)
                    </div>
                    <div className="font-mono-tech mt-0.5 font-extrabold text-black">
                      {remoteTestResult.interfaceAlias || '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      عنوان المصدر (SourceAddress)
                    </div>
                    <div className="font-mono-tech mt-0.5 font-extrabold text-black">
                      {remoteTestResult.sourceAddress || '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      المسار / القفزة التالية (NetRoute NextHop)
                    </div>
                    <div className="font-mono-tech mt-0.5 font-extrabold text-indigo-950">
                      {remoteTestResult.nextHop || '0.0.0.0'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-bold text-neutral-600">
                      زمن الاستجابة (PingReplyDetails RTT)
                    </div>
                    <div className="font-mono-tech mt-0.5 font-extrabold text-emerald-900">
                      {remoteTestResult.rttMs != null
                        ? `${Math.round(remoteTestResult.rttMs)} ms`
                        : 'لا يوجد رد ICMP'}
                    </div>
                  </div>
                </div>

                {/* Exact Test-NetConnection -InformationLevel "Detailed" Console Output */}
                <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-[10.5px] font-bold text-slate-300">
                    <span className="font-mono-tech flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 text-sky-400" />
                      <span>Test-NetConnection -InformationLevel &quot;Detailed&quot;</span>
                    </span>
                    <span className="font-mono-tech text-[10px] text-emerald-400">
                      {remoteTestResult.pingSucceeded ? 'ONLINE' : 'NO-ICMP'}
                    </span>
                  </div>
                  <pre
                    dir="ltr"
                    className="font-mono-tech flex-1 overflow-x-auto p-3 text-left text-[11px] leading-relaxed text-emerald-200 whitespace-pre"
                  >
                    {remoteTestResult.detailedOutput}
                  </pre>
                </div>
              </div>

              {/* Optional TraceRoute Hops */}
              {remoteTestResult.traceRoute.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
                  <div className="text-[11px] font-extrabold text-black">
                    مسار القفزات (TraceRoute — {remoteTestResult.traceRoute.length} قفزات)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {remoteTestResult.traceRoute.map((h) => (
                      <span
                        key={h.hop}
                        className="font-mono-tech rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-bold text-black"
                      >
                        #{h.hop} {h.address}
                        {h.rttMs != null ? ` (${Math.round(h.rttMs)} ms)` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {remoteTestHistory.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
              <span className="font-bold text-neutral-700">آخر الفحوصات البعيدة:</span>
              {remoteTestHistory.map((h) => (
                <button
                  key={`${h.computerName}-${h.remotePort ?? 'icmp'}-${h.testedAt}`}
                  type="button"
                  onClick={() => setRemoteTestResult(h)}
                  className={`font-mono-tech rounded-lg border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer ${
                    remoteTestResult?.testedAt === h.testedAt
                      ? 'border-sky-600 bg-sky-100 text-sky-950'
                      : 'border-slate-200 bg-slate-50 text-black hover:border-sky-400'
                  }`}
                >
                  {h.computerName}
                  {h.remotePort ? `:${h.remotePort}` : ''} •{' '}
                  {h.pingSucceeded ? `${Math.round(h.rttMs ?? 0)}ms` : 'No Ping'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Dedicated Manual Multi-Range Scanner Card (IP من - إلى & CIDR + Overlap Detection) */}
        <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                <Layers className="h-4 w-4 text-sky-700" />
                <span>إدخال نطاقات الشبكة والفحص الشامل من أول نطاق إلى آخر نطاق + كشف التداخل</span>
              </h2>
              <p className="mt-0.5 text-xs font-medium text-neutral-800">
                أدخل نطاقات IP (<span className="font-mono-tech font-bold">177.12.3.1 → 177.12.3.254</span>) أو صيغة <span className="font-mono-tech font-bold">CIDR</span> (مثل <span className="font-mono-tech font-bold">192.168.10.0/24</span>)، وسيقوم النظام بالمسح الشامل من الأول للأخير وفحص الشبكات المتداخلة والمرتبطة معها.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBulkPaste((v) => !v)}
                className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
              >
                <span>لصق قائمة نطاقات</span>
              </button>

              <button
                type="button"
                onClick={handleExpandContiguousFromFirstToLast}
                title="توليد كافة الشبكات الفرعية المتسلسلة بين أول نطاق وآخر نطاق"
                className="flex items-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-950 hover:bg-indigo-100 cursor-pointer"
              >
                <GitCompareArrows className="h-3.5 w-3.5 text-indigo-700" />
                <span>توسيع من الأول للأخير</span>
              </button>

              <button
                type="button"
                onClick={addManualRangeRow}
                className="flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-sky-700" />
                <span>إضافة نطاق IP آخر</span>
              </button>

              <button
                type="button"
                disabled={!canScan || scanLoading || networkMonitor?.scanningNow}
                onClick={() => void handleManualRangeScan(manualRanges)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <Radar className="h-3.5 w-3.5" />
                <span>فحص شامل للنطاقات + المتداخلة</span>
              </button>
            </div>
          </div>

          {/* Scan Strategy Toggles + Live IP Span Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-1.5 font-bold text-black cursor-pointer">
                <input
                  type="checkbox"
                  checked={spanAllBetween}
                  onChange={(e) => setSpanAllBetween(e.target.checked)}
                  className="accent-sky-700"
                />
                <span>فحص متسلسل شامل من أول نطاق إلى آخر نطاق (شامل الوسط)</span>
              </label>
              <label className="flex items-center gap-1.5 font-bold text-black cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeOverlappingSubnets}
                  onChange={(e) => setIncludeOverlappingSubnets(e.target.checked)}
                  className="accent-indigo-700"
                />
                <span>فحص الشبكات المتداخلة والمجاورة (NIC / ARP / جدول التوجيه)</span>
              </label>
            </div>

            {liveOverlapPreview.firstIp && liveOverlapPreview.lastIp && (
              <div className="font-mono-tech flex flex-wrap items-center gap-2 font-bold text-sky-950">
                <span>
                  المدى: {liveOverlapPreview.firstIp} ← {liveOverlapPreview.lastIp}
                </span>
                <span>•</span>
                <span>{formatDecimal(liveOverlapPreview.uniqueIpsCount, 0)} عنوان فريد</span>
                {liveOverlapPreview.overlappingIpsCount > 0 && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-950">
                    {formatDecimal(liveOverlapPreview.overlappingIpsCount, 0)} متداخل
                  </span>
                )}
              </div>
            )}
          </div>

          {showBulkPaste && (
            <div className="rounded-xl border border-sky-300 bg-sky-50/70 p-3 space-y-2 text-xs">
              <div className="font-bold text-black">
                ألصق عدة نطاقات دفعة واحدة (سطر لكل نطاق: CIDR مثل 192.168.1.0/24 أو 10.0.1.1-10.0.1.254):
              </div>
              <textarea
                dir="ltr"
                rows={4}
                value={bulkPasteText}
                onChange={(e) => setBulkPasteText(e.target.value)}
                placeholder={'192.168.1.0/24\n192.168.2.1-192.168.2.254\n177.12.3.1-50'}
                className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-black focus:border-sky-600 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkPaste(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-bold text-black cursor-pointer"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={handleApplyBulkPaste}
                  className="rounded-lg bg-sky-700 px-3 py-1 font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  إضافة النطاقات أعلاه
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {manualRanges.map((row, idx) => {
              const parsedRow = row.fromIp.trim() ? parseRangeEntryClient(row, idx) : null;
              return (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-white text-xs font-extrabold text-sky-800">
                  {idx + 1}
                </span>

                <input
                  type="text"
                  value={row.label ?? ''}
                  onChange={(e) => updateManualRangeRow(idx, { label: e.target.value })}
                  placeholder="اسم النطاق (مثلاً VLAN 10)"
                  className="min-w-[140px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:outline-none"
                />

                <div className="flex items-center gap-1.5">
                  <label className="text-[11px] font-bold text-black">من IP / CIDR:</label>
                  <input
                    dir="ltr"
                    type="text"
                    value={row.fromIp}
                    onChange={(e) => updateManualRangeRow(idx, { fromIp: e.target.value })}
                    placeholder="177.12.3.1 أو /24"
                    className="font-mono-tech w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black placeholder:text-neutral-500 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="text-[11px] font-bold text-black">إلى IP:</label>
                  <input
                    dir="ltr"
                    type="text"
                    value={row.toIp}
                    onChange={(e) => updateManualRangeRow(idx, { toIp: e.target.value })}
                    placeholder="اختياري مع CIDR"
                    className="font-mono-tech w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black placeholder:text-neutral-500 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                {parsedRow && !('error' in parsedRow) && (
                  <span className="font-mono-tech rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-extrabold text-slate-800">
                    {formatDecimal(parsedRow.count, 0)} IP
                  </span>
                )}
                {parsedRow && 'error' in parsedRow && (
                  <span className="rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-800">
                    {parsedRow.error}
                  </span>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canScan || scanLoading || !row.fromIp.trim()}
                    onClick={() => void handleManualRangeScan([row], false)}
                    className="rounded-lg border border-sky-600 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-sky-700 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    فحص هذا النطاق
                  </button>
                  <button
                    type="button"
                    disabled={!canScan || !row.fromIp.trim()}
                    onClick={() => {
                      const norm = parseRangeEntryClient(row, idx);
                      const finalFrom = norm && !('error' in norm) ? norm.fromIp : row.fromIp;
                      const finalTo = norm && !('error' in norm) ? norm.toIp : (row.toIp || row.fromIp);
                      void saveIpRange({
                        label: row.label,
                        fromIp: finalFrom,
                        toIp: finalTo,
                      }).then(() => setRangeStatusMsg('تم حفظ النطاق في SQLite وسيتم تذكره للفحص.'));
                    }}
                    title="حفظ النطاق في SQLite"
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-sky-700" />
                    <span>حفظ</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      manualRanges.length <= 1 &&
                      !row.fromIp.trim() &&
                      !row.toIp.trim() &&
                      !(row.label ?? '').trim()
                    }
                    onClick={() => removeManualRangeRow(idx)}
                    title={
                      manualRanges.length > 1
                        ? 'حذف هذا النطاق من قائمة الفحص'
                        : 'مسح وحذف بيانات هذا النطاق'
                    }
                    className="flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1.5 text-[11px] font-bold text-rose-800 hover:bg-rose-700 hover:text-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>حذف النطاق</span>
                  </button>
                </div>
              </div>
              );
            })}
          </div>

          {/* Live Pre-Scan Overlap & Collision Warning Box */}
          {liveOverlapPreview.overlaps.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>
                    تنبيه تداخل وتقاطع نطاقات الشبكة ({liveOverlapPreview.overlaps.length} حالة مكتشفة قبل الفحص)
                  </span>
                </div>
                {liveOverlapPreview.overlappingIpsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualRanges(mergeOverlappingClientRanges(manualRanges));
                      setRangeStatusMsg('تم دمج النطاقات المتداخلة وإزالة التكرار بنجاح.');
                    }}
                    className="rounded-lg border border-amber-600 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-amber-100 cursor-pointer"
                  >
                    دمج النطاقات المتداخلة
                  </button>
                )}
              </div>
              <ul className="space-y-1 text-[11px] font-semibold text-black pr-4 list-disc">
                {liveOverlapPreview.overlaps.map((ov, oIdx) => (
                  <li key={oIdx} className="leading-snug">
                    {ov.messageAr}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Saved IP Ranges in SQLite + Connected Local Subnets Quick Picks */}
          {(savedIpRanges.length > 0 || allConnectedLocalSubnets.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-black">نطاقات محفوظة في SQLite:</span>
                {savedIpRanges.length === 0 ? (
                  <span className="text-neutral-700">اضغط «حفظ» بجانب أي نطاق IP للاحتفاظ به.</span>
                ) : (
                  savedIpRanges.map((sr) => (
                    <span
                      key={sr.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 font-bold text-black"
                    >
                      <button
                        type="button"
                        onClick={() => void handleManualRangeScan([sr])}
                        className="font-mono-tech hover:underline cursor-pointer"
                      >
                        {sr.label} ({sr.fromIp} - {sr.toIp})
                      </button>
                      {sr.id && canScan && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedRange(sr)}
                          title="حذف النطاق المحفوظ من قاعدة البيانات"
                          aria-label={`حذف النطاق ${sr.label || sr.fromIp}`}
                          className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-800 hover:bg-rose-700 hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>حذف</span>
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>

              {savedIpRanges.length > 1 && (
                <button
                  type="button"
                  disabled={!canScan || scanLoading}
                  onClick={() => void handleManualRangeScan(savedIpRanges)}
                  className="rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-1 font-bold text-black hover:bg-emerald-700 hover:text-white cursor-pointer"
                >
                  فحص كل النطاقات المحفوظة ({savedIpRanges.length})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-300 bg-white p-4">
            <div className="text-[11px] font-bold text-neutral-800">حالة الاتصال السلكي</div>
            <div className="mt-1 text-sm font-extrabold text-black">
              {connectedWired.length > 0
                ? `متصل سلكياً (${connectedWired.map((c) => c.name).join(', ')})`
                : readyWired.length > 0
                ? `${readyWired.length} منافذ سلكية جاهزة للمراقبة`
                : 'الشبكة الحالية نشطة'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-300 bg-white p-4">
            <div className="text-[11px] font-bold text-neutral-800">الشبكة الرئيسية (Gateway)</div>
            <div className="font-mono-tech mt-1 text-sm font-extrabold text-sky-800">
              {latestScan?.gatewayIp ?? networkMonitor?.defaultGatewayIp ?? '—'}
            </div>
            <div className="truncate text-[10px] font-semibold text-neutral-700">
              {latestScan?.subnetCidr ?? 'انقر مسح الشبكة'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-300 bg-white p-4">
            <div className="text-[11px] font-bold text-neutral-800">الأجهزة المتعرف عليها</div>
            <div className="font-mono-tech mt-1 text-lg font-extrabold text-black">
              {devices.length} أجهزة ({devices.length === 0 ? 0 : Math.max(1, distinctRangesInScan.length)} نطاق IP)
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-neutral-800">
              كمبيوتر: <span className="font-mono-tech text-teal-800">{categorySummary.computers}</span>{' '}
              • طابعات:{' '}
              <span className="font-mono-tech text-amber-800">{categorySummary.printers}</span> •
              شبكة: <span className="font-mono-tech text-sky-800">{categorySummary.infra}</span>
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-neutral-800">
              نشط: <span className="font-mono-tech text-emerald-800">{categorySummary.activeCount}</span>{' '}
              • صامت/سكون: <span className="font-mono-tech text-amber-800">{categorySummary.silentCount}</span>{' '}
              • خامل سابقاً: <span className="font-mono-tech text-slate-700">{categorySummary.dormantCount}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-300 bg-white p-4">
            <div className="text-[11px] font-bold text-neutral-800">تغطية المسح وسرعته</div>
            <div className="font-mono-tech mt-1 text-lg font-extrabold text-emerald-800">
              {
                devices.filter(
                  (d) => computeDeviceLocationAndDistance(d, sites, subFacilities).isMapped
                ).length
              }{' '}
              / {devices.length} مثبتة
            </div>
            {latestScan && (
              <div className="font-mono-tech mt-0.5 text-[10px] font-bold text-neutral-800">
                فحص {latestScan.scannedIpsCount || devices.length} عنوان في{' '}
                {(
                  (new Date(latestScan.completedAt).getTime() -
                    new Date(latestScan.startedAt).getTime()) /
                  1000
                ).toFixed(1)}{' '}
                ثانية ({latestScan.scanMode === 'deep' ? 'معمّق' : 'سريع'})
              </div>
            )}
          </div>
        </div>

        {/* Post-Scan Overlapping & Interconnected Networks Diagnostic Panel */}
        {latestScan?.overlapAnalysis && (
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700">
                  <GitCompareArrows className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-black">
                    تقرير فحص الشبكات المتداخلة والمترابطة مع النطاقات
                  </h2>
                  <p className="text-[11px] font-semibold text-neutral-800">
                    {latestScan.overlapAnalysis.summaryText}
                    {latestScan.overlapAnalysis.firstIp && latestScan.overlapAnalysis.lastIp
                      ? ` • التغطية من ${latestScan.overlapAnalysis.firstIp} إلى ${latestScan.overlapAnalysis.lastIp}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-950">
                  تداخلات: {latestScan.overlapAnalysis.rangeOverlaps.length}
                </span>
                <span className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-sky-950">
                  شبكات مكتشفة/مجاورة: {latestScan.overlapAnalysis.discoveredAdjacentSubnets.length}
                </span>
                <span className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-rose-950">
                  تعارضات MAC متعددة IP: {latestScan.overlapAnalysis.macMultiIpConflicts.length}
                </span>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Detected Adjacent & Overlapping Subnets (NIC + OS Routes + Wire ARP) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="text-xs font-extrabold text-black">
                  الشبكات الفرعية المتصلة والمتداخلة المكتشفة (NIC / Routes / ARP)
                </div>
                {latestScan.overlapAnalysis.discoveredAdjacentSubnets.length === 0 ? (
                  <p className="text-[11px] text-neutral-700">
                    لم تُرصد شبكات مجاورة إضافية خارج نطاق الفحص.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {latestScan.overlapAnalysis.discoveredAdjacentSubnets.map((sub) => (
                      <div
                        key={sub.cidr}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-tech font-extrabold text-black">
                              {sub.cidr}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                sub.relation === 'overlaps_entered'
                                  ? 'bg-amber-100 text-amber-950'
                                  : sub.relation === 'local_connected'
                                  ? 'bg-emerald-100 text-emerald-950'
                                  : 'bg-sky-100 text-sky-950'
                              }`}
                            >
                              {sub.relation === 'overlaps_entered'
                                ? 'تتداخل مع النطاق المدخل'
                                : sub.relation === 'local_connected'
                                ? 'متصلة محلياً'
                                : 'مجاور / موجه (ARP/Route)'}
                            </span>
                            {sub.scannedAutomatically && (
                              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900">
                                تم مسحها
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[10px] text-neutral-700">
                            البوابة/المنفذ: {sub.gatewayOrIface} • الأجهزة الحية: {sub.activeHostsCount}
                            {sub.overlapWithRange ? ` • تتقاطع مع (${sub.overlapWithRange})` : ''}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!canScan || scanLoading}
                          onClick={() => {
                            const newRange: IpRangeInput = {
                              label: `شبكة ${sub.cidr}`,
                              fromIp: sub.cidr,
                              toIp: '',
                            };
                            setManualRanges((prev) =>
                              prev.some((p) => p.fromIp === sub.cidr) ? prev : [...prev, newRange]
                            );
                            void handleManualRangeScan([newRange], false);
                          }}
                          className="rounded-lg border border-sky-600 bg-sky-50 px-2.5 py-1 text-[10.5px] font-bold text-black hover:bg-sky-700 hover:text-white disabled:opacity-40 cursor-pointer"
                        >
                          فحص النطاق
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Range Overlaps & Multi-IP MAC Conflicts */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="text-xs font-extrabold text-black">
                  تداخلات العناوين والأجهزة المشتركة بين الشبكات (MAC / IP Conflicts)
                </div>
                {latestScan.overlapAnalysis.rangeOverlaps.length === 0 &&
                latestScan.overlapAnalysis.macMultiIpConflicts.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-950">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>لم يتم رصد تعارضات أو أجهزة متعددة العناوين بين النطاقات المفحوصة.</span>
                  </div>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto text-[11px]">
                    {latestScan.overlapAnalysis.rangeOverlaps.map((ov, oIdx) => (
                      <div
                        key={`ov-${oIdx}`}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 font-semibold text-black"
                      >
                        <div>{ov.messageAr}</div>
                        <div className="font-mono-tech text-[10px] text-neutral-800">
                          الجزء المشترك: {ov.overlapFromIp} → {ov.overlapToIp} ({ov.overlapCount} IP)
                        </div>
                      </div>
                    ))}
                    {latestScan.overlapAnalysis.macMultiIpConflicts.map((mc) => (
                      <div
                        key={mc.macAddress}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-black"
                      >
                        <div>{mc.warningAr}</div>
                        <div className="font-mono-tech text-[10px] text-rose-950">
                          {mc.vendor} • النطاقات: {mc.subnets.join(' / ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Discovered Devices Table */}
        <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
              <Network className="h-4 w-4 text-sky-700" />
              <span>
                الأجهزة المكتشفة (النشطة والخاملة) وعناوينها ومواقعها والمسافة عن الشبكة الرئيسية
              </span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="تصفية حسب الحالة"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black"
              >
                <option value="all">جميع الحالات ({devices.length})</option>
                <option value="active">نشطة ومتجاوبة ({categorySummary.activeCount})</option>
                <option value="silent_idle">صامتة / سكون متصل ({categorySummary.silentCount})</option>
                <option value="offline_dormant">خاملة من سجل سابق ({categorySummary.dormantCount})</option>
              </select>

              <select
                aria-label="تصفية حسب نوع الجهاز"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black"
              >
                <option value="all">جميع الأنواع ({devices.length})</option>
                <option value="computer">أجهزة الكمبيوتر ({categorySummary.computers})</option>
                <option value="printer">الطابعات الشبكية ({categorySummary.printers})</option>
                <option value="infra">أجهزة الشبكة والخوادم ({categorySummary.infra})</option>
                <option value="mobile">الهواتف والأجهزة اللوحية ({categorySummary.mobiles})</option>
                <option value="camera">كاميرات المراقبة IP ({categorySummary.cameras})</option>
              </select>

              <select
                aria-label="تصفية حسب نظام التشغيل"
                value={osFilter}
                onChange={(e) => setOsFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black"
              >
                <option value="all">جميع أنظمة التشغيل ({devices.length})</option>
                <option value="windows">Windows ({categorySummary.osCounts.windows})</option>
                <option value="macos">macOS ({categorySummary.osCounts.macos})</option>
                <option value="linux">Linux ({categorySummary.osCounts.linux})</option>
                <option value="ios">iOS / iPadOS ({categorySummary.osCounts.ios})</option>
                <option value="android">Android ({categorySummary.osCounts.android})</option>
                <option value="network_os">أنظمة الشبكات ({categorySummary.osCounts.network_os})</option>
                <option value="printer_fw">أنظمة الطابعات ({categorySummary.osCounts.printer_fw})</option>
                <option value="embedded">أنظمة مدمجة / IoT ({categorySummary.osCounts.embedded})</option>
              </select>

              {subFacilities.length > 0 && (
                <select
                  aria-label="تصفية حسب المبنى"
                  value={buildingFilter}
                  onChange={(e) => setBuildingFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black"
                >
                  <option value="all">جميع المباني ({devices.length})</option>
                  {subFacilities.map((sf) => {
                    const count = devices.filter((d) => {
                      const fl = d.assignedFloorId ? sites.find((s) => s.id === d.assignedFloorId) : undefined;
                      return (d.assignedBuildingId || fl?.subFacilityId || '') === sf.id;
                    }).length;
                    return (
                      <option key={sf.id} value={sf.id}>
                        {sf.name} ({sf.code}) • {count}
                      </option>
                    );
                  })}
                  <option value="unassigned">
                    غير محدد المبنى (
                    {
                      devices.filter((d) => {
                        const fl = d.assignedFloorId ? sites.find((s) => s.id === d.assignedFloorId) : undefined;
                        return !(d.assignedBuildingId || fl?.subFacilityId);
                      }).length
                    }
                    )
                  </option>
                </select>
              )}

              {distinctRangesInScan.length >= 1 && (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="تصفية حسب نطاق IP"
                    value={rangeFilter}
                    onChange={(e) => setRangeFilter(e.target.value)}
                    className="font-mono-tech rounded-lg border border-sky-400 bg-sky-50/70 px-2.5 py-1 text-[11px] font-bold text-black"
                  >
                    <option value="all">جميع نطاقات IP ({devices.length})</option>
                    {distinctRangesInScan.map((r) => (
                      <option key={r} value={r}>
                        {r} ({devices.filter((d) => d.subnetRange === r).length})
                      </option>
                    ))}
                  </select>
                  {rangeFilter !== 'all' && canScan && (
                    <button
                      type="button"
                      disabled={deletingRangeKey !== null}
                      onClick={() =>
                        void handleDeleteScannedRange(
                          rangeFilter,
                          rangeFilter,
                          devices.filter((d) => d.subnetRange === rangeFilter).length
                        )
                      }
                      title="حذف النطاق المحدد وجميع أجهزته من نتائج المسح وقاعدة البيانات"
                      className="flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-extrabold text-rose-800 hover:bg-rose-700 hover:text-white disabled:opacity-45 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>
                        {deletingRangeKey === rangeFilter ? 'جارٍ الحذف...' : 'حذف النطاق'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {latestScan && (
                <span className="font-mono-tech text-[11px] font-bold text-neutral-800">
                  آخر مسح ({
                    latestScan.triggerType === 'auto_wired'
                      ? 'تلقائي سلكي'
                      : latestScan.triggerType === 'manual_range'
                      ? 'يدوي (نطاق IP)'
                      : 'يدوي'
                  }): {new Date(latestScan.completedAt).toLocaleTimeString('ar-SA')}
                </span>
              )}
            </div>
          </div>

          {/* Dedicated IP Range Search Filter Bar + Report & Print Controls */}
          <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/55 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[260px] flex-1">
                <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-sky-700" />
                <input
                  type="text"
                  aria-label="فلتر بحث نطاق IP"
                  value={rangeSearchQuery}
                  onChange={(e) => setRangeSearchQuery(e.target.value)}
                  placeholder="فلتر بحث نطاق IP (مثال: 192.168.10.0/24 أو 10.10.1.1-50 أو 177.12.3 أو اسم النطاق المحفوظ)..."
                  className="font-mono-tech w-full rounded-xl border border-sky-300 bg-white py-2 pr-9 pl-8 text-xs font-bold text-black placeholder:font-sans placeholder:text-neutral-500 focus:border-sky-600 focus:outline-none"
                />
                {rangeSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setRangeSearchQuery('')}
                    title="مسح فلتر بحث النطاق"
                    aria-label="مسح فلتر بحث النطاق"
                    className="absolute left-2 top-2 rounded-md p-0.5 text-slate-500 hover:bg-slate-100 hover:text-black cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={rangeReportBundle.totalDevicesCount === 0}
                onClick={() => {
                  setActiveLocalModal('network:rangeReport');
                  setReportModalState({
                    open: true,
                    rangeKey: rangeFilter !== 'all' ? rangeFilter : null,
                  });
                }}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-extrabold text-white hover:bg-black disabled:opacity-45 transition cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>
                  {activeRangeSearchLabel
                    ? `عرض وطباعة تقرير النطاق (${rangeReportBundle.totalDevicesCount})`
                    : `عرض وطباعة تقارير النطاقات (${rangeReportBundle.totalRangesCount})`}
                </span>
              </button>

              <button
                type="button"
                disabled={
                  rangeReportBundle.totalDevicesCount === 0 || quickPdfRangeKey !== null
                }
                onClick={() =>
                  void handleQuickExportRangePdf(rangeFilter !== 'all' ? rangeFilter : null)
                }
                className="flex items-center gap-1 rounded-xl bg-rose-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-800 disabled:opacity-45 transition cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{quickPdfRangeKey === '__ALL__' ? 'جاري التصدير...' : 'PDF'}</span>
              </button>

              <button
                type="button"
                disabled={rangeReportBundle.totalDevicesCount === 0}
                onClick={() =>
                  handleQuickExportRangeExcel(rangeFilter !== 'all' ? rangeFilter : null)
                }
                className="flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-45 transition cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Excel</span>
              </button>
            </div>

            {/* Active Search Filter Status + Quick Saved/Scanned Range Chips */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-extrabold text-sky-950">
                  <Filter className="h-3.5 w-3.5 text-sky-700" />
                  <span>نتائج البحث:</span>
                </span>
                <span className="font-mono-tech rounded-md border border-sky-300 bg-white px-2 py-0.5 font-extrabold text-sky-900">
                  {rangeReportBundle.totalRangesCount} نطاق IP • {rangeReportBundle.totalDevicesCount}{' '}
                  جهاز
                </span>
                {parsedRangeSearch.mode !== 'empty' && (
                  <span className="font-mono-tech rounded-md border border-indigo-300 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-950">
                    {parsedRangeSearch.mode === 'cidr'
                      ? `CIDR: ${parsedRangeSearch.displayLabel}`
                      : parsedRangeSearch.mode === 'interval'
                      ? `نطاق IP: ${parsedRangeSearch.displayLabel}`
                      : parsedRangeSearch.mode === 'exact_ip'
                      ? `عنوان IP: ${parsedRangeSearch.displayLabel}`
                      : `بحث: ${parsedRangeSearch.displayLabel}`}
                  </span>
                )}
                {(rangeFilter !== 'all' || rangeSearchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setRangeFilter('all');
                      setRangeSearchQuery('');
                    }}
                    className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    إعادة تعيين فلتر النطاق
                  </button>
                )}
              </div>

              {rangeReportBundle.overallCategoryBreakdown.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {rangeReportBundle.overallCategoryBreakdown.map((cb) => (
                    <span
                      key={`overall-cat-${cb.category}`}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${CATEGORY_BADGE_CLASSES[cb.category]}`}
                    >
                      {cb.labelAr}: <span className="font-mono-tech">{cb.count}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Per-IP-Range Live Breakdown & Individual Print/PDF Report Cards */}
            {rangeReportBundle.rangeReports.length > 0 && (
              <div className="grid grid-cols-1 gap-2 pt-1 md:grid-cols-2 xl:grid-cols-3">
                {rangeReportBundle.rangeReports.map((rr) => {
                  const isFocused = rangeFilter === rr.rangeKey;
                  return (
                    <div
                      key={`range-card-${rr.rangeKey}`}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition ${
                        isFocused
                          ? 'border-sky-600 bg-white ring-1 ring-sky-500'
                          : 'border-slate-300 bg-white/95 hover:border-sky-400'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono-tech truncate text-xs font-extrabold text-black">
                              {rr.rangeLabel}
                            </div>
                            <div className="font-mono-tech text-[10px] font-semibold text-slate-600">
                              {rr.firstIp} ← {rr.lastIp} • نشط: {rr.activeCount}
                              {rr.silentCount > 0 ? ` | صامت: ${rr.silentCount}` : ''}
                              {rr.dormantCount > 0 ? ` | خامل: ${rr.dormantCount}` : ''}
                            </div>
                          </div>
                          <span className="font-mono-tech shrink-0 rounded-lg bg-sky-700 px-2 py-0.5 text-[11px] font-extrabold text-white">
                            {rr.totalDevices} جهاز
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {rr.categoryBreakdown.map((cb) => (
                            <span
                              key={`${rr.rangeKey}-${cb.category}`}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${CATEGORY_BADGE_CLASSES[cb.category]}`}
                            >
                              {cb.labelAr}: <span className="font-mono-tech">{cb.count}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 pt-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setRangeFilter((prev) => (prev === rr.rangeKey ? 'all' : rr.rangeKey))
                          }
                          className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold transition cursor-pointer ${
                            isFocused
                              ? 'border-sky-700 bg-sky-700 text-white'
                              : 'border-slate-300 bg-slate-50 text-black hover:border-sky-500 hover:bg-sky-50'
                          }`}
                        >
                          {isFocused ? '✓ معروض بالجدول' : 'تصفية الجدول'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveLocalModal('network:rangeReport');
                            setReportModalState({ open: true, rangeKey: rr.rangeKey });
                          }}
                          className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-extrabold text-white hover:bg-black transition cursor-pointer"
                        >
                          <Printer className="h-3 w-3" />
                          <span>تقرير وطباعة النطاق</span>
                        </button>
                        <button
                          type="button"
                          disabled={quickPdfRangeKey !== null}
                          onClick={() => void handleQuickExportRangePdf(rr.rangeKey)}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[10px] font-extrabold text-rose-900 hover:bg-rose-700 hover:text-white disabled:opacity-45 transition cursor-pointer"
                        >
                          {quickPdfRangeKey === rr.rangeKey ? '...' : 'PDF'}
                        </button>
                        {canScan && (
                          <button
                            type="button"
                            disabled={deletingRangeKey !== null}
                            onClick={() =>
                              void handleDeleteScannedRange(
                                rr.rangeKey,
                                rr.rangeLabel,
                                rr.totalDevices
                              )
                            }
                            title={`حذف نطاق IP «${rr.rangeLabel}» وجميع أجهزته من المسح وقاعدة البيانات`}
                            className="flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2 py-1 text-[10px] font-extrabold text-rose-800 hover:bg-rose-700 hover:text-white disabled:opacity-45 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>
                              {deletingRangeKey === rr.rangeKey ? 'حذف...' : 'حذف النطاق'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {filteredDevices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs font-bold text-neutral-800">
              أدخل نطاق IP (من - إلى) في القسم أعلاه أو اضغط «مسح الشبكة المتصلة» للتعرف على جميع الأجهزة المتصلة بكل نطاق IP.
            </div>
          ) : (
            <div className="space-y-2">
              {/* Pagination & Row Count Bar (keeps DOM ultra-fast even with 1,000+ scanned devices) */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                <div className="font-bold text-slate-800">
                  عرض{' '}
                  <span className="font-mono-tech font-extrabold text-sky-900">
                    {(safeTablePage - 1) * tablePageSize + 1}–
                    {Math.min(safeTablePage * tablePageSize, filteredDevices.length)}
                  </span>{' '}
                  من أصل{' '}
                  <span className="font-mono-tech font-extrabold text-black">
                    {filteredDevices.length}
                  </span>{' '}
                  جهاز (التقارير والطباعة تشمل جميع النتائج)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="عدد الأجهزة في الصفحة"
                    value={tablePageSize}
                    onChange={(e) => {
                      setTablePageSize(Number(e.target.value));
                      setTablePage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                  >
                    <option value={25}>25 جهاز / صفحة</option>
                    <option value={50}>50 جهاز / صفحة</option>
                    <option value={100}>100 جهاز / صفحة</option>
                    <option value={200}>200 جهاز / صفحة</option>
                  </select>
                  {totalTablePages > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={safeTablePage <= 1}
                        onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-black hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                      >
                        السابق
                      </button>
                      <span className="font-mono-tech px-2 font-extrabold text-black">
                        {safeTablePage} / {totalTablePages}
                      </span>
                      <button
                        type="button"
                        disabled={safeTablePage >= totalTablePages}
                        onClick={() => setTablePage((p) => Math.min(totalTablePages, p + 1))}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-black hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                      >
                        التالي
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-300">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 bg-slate-100 text-black">
                  <tr>
                    <th className="px-3 py-2.5 font-extrabold">الجهاز والنوع</th>
                    <th className="px-3 py-2.5 font-extrabold">العنوان ونطاق IP (IP / MAC)</th>
                    <th className="px-3 py-2.5 font-extrabold">التعرّف الشبكي ونظام التشغيل والموديل</th>
                    <th className="px-3 py-2.5 font-extrabold">المبنى والموقع داخل المبنى</th>
                    <th className="px-3 py-2.5 font-extrabold">المسافة عن الشبكة الرئيسية</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white text-black">
                  {visibleDevices.map((dev) => {
                    const loc = computeDeviceLocationAndDistance(dev, sites, subFacilities);
                    const explicitFloor = dev.assignedFloorId
                      ? siteByIdMap.get(dev.assignedFloorId)
                      : undefined;
                    const selectedBuildingId =
                      dev.assignedBuildingId ||
                      explicitFloor?.subFacilityId ||
                      (subFacilities.length === 1 ? subFacilities[0].id : '');
                    const buildingFloors =
                      sortedFloorsByBuildingId.get(selectedBuildingId) ??
                      sortedFloorsByBuildingId.get('') ??
                      sites;
                    const assignedFloor =
                      explicitFloor ??
                      (selectedBuildingId ? buildingFloors[0] : undefined) ??
                      sites[0];
                    const floorRooms = assignedFloor?.rooms ?? [];
                    const allFloorDesks = assignedFloor?.desks ?? [];
                    const roomDesks = dev.assignedRoomId
                      ? allFloorDesks.filter((dk) => dk.roomId === dev.assignedRoomId)
                      : allFloorDesks;
                    const locationDraftVal =
                      locationDrafts[dev.id] !== undefined
                        ? locationDrafts[dev.id]
                        : dev.assignedLocation ?? '';
                    const matchedCatalogResult = matchDiscoveredDeviceToCatalog(dev, deviceCatalog);
                    const linkedModel = matchedCatalogResult.entry ?? undefined;
                    const effectiveCategory: DiscoveredDeviceCategory = dev.isGateway
                      ? 'router'
                      : dev.deviceCategory === 'mobile' && !dev.catalogManualOverride
                      ? 'mobile'
                      : dev.deviceCategory === 'camera' && !dev.catalogManualOverride
                      ? 'camera'
                      : linkedModel?.baseElementType === 'computer' || linkedModel?.type === 'computer'
                      ? 'computer'
                      : linkedModel?.baseElementType === 'printer' || linkedModel?.type === 'printer'
                      ? 'printer'
                      : linkedModel?.baseElementType === 'switch' || linkedModel?.type === 'switch'
                      ? 'switch'
                      : dev.deviceCategory ?? 'unknown';
                    const osFamily: DiscoveredOsFamily = dev.osFamily ?? 'unknown';
                    const osDisplayLabel = dev.detectedOs || OS_FAMILY_LABELS[osFamily];

                    const catGroup = catalogGroupsByCategory.get(effectiveCategory);
                    const matchingCatalog = catGroup?.matching ?? [];
                    const otherCatalog = catGroup?.other ?? deviceCatalog;

                    const renderDevIcon = () => {
                      if (effectiveCategory === 'computer') {
                        return <Monitor className="h-4 w-4 text-teal-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'printer') {
                        return <Printer className="h-4 w-4 text-amber-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'mobile') {
                        return <Smartphone className="h-4 w-4 text-fuchsia-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'camera') {
                        return <Camera className="h-4 w-4 text-rose-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'router' || dev.isGateway) {
                        return <Router className="h-4 w-4 text-sky-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'wifiAp') {
                        return <Wifi className="h-4 w-4 text-blue-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'server') {
                        return <Server className="h-4 w-4 text-purple-700 shrink-0" />;
                      }
                      if (effectiveCategory === 'switch') {
                        return <Network className="h-4 w-4 text-indigo-700 shrink-0" />;
                      }
                      return <Activity className="h-4 w-4 text-emerald-700 shrink-0" />;
                    };

                    return (
                      <tr key={dev.id} className="hover:bg-slate-50 align-top">
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedSpecTarget({ kind: 'discovered', deviceId: dev.id })
                            }
                            className="flex items-center gap-1.5 font-extrabold text-black hover:text-sky-800 hover:underline cursor-pointer text-right"
                          >
                            {renderDevIcon()}
                            <span>{dev.hostname || dev.ipAddress}</span>
                          </button>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${CATEGORY_BADGE_CLASSES[effectiveCategory]}`}
                            >
                              {CATEGORY_LABELS[effectiveCategory]}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                (dev.deviceStatus ?? 'active') === 'active'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : dev.deviceStatus === 'silent_idle'
                                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                                  : 'border-slate-300 bg-slate-100 text-neutral-700'
                              }`}
                            >
                              {(dev.deviceStatus ?? 'active') === 'active'
                                ? 'نشط'
                                : dev.deviceStatus === 'silent_idle'
                                ? 'صامت / سكون متصل'
                                : 'خامل سابقاً'}
                            </span>
                            {dev.isLocalHost && (
                              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900">
                                الجهاز الحالي
                              </span>
                            )}
                            <span className="font-mono-tech rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold">
                              {dev.interfaceName} • {dev.isWired ? 'سلكي' : 'Wi-Fi'}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-3 space-y-1">
                          <div className="font-mono-tech text-xs font-extrabold text-black">
                            {dev.ipAddress}
                          </div>
                          {dev.subnetRange && (
                            <div className="font-mono-tech inline-block rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                              {dev.subnetRange}
                            </div>
                          )}
                          {(latestScan?.overlapAnalysis?.overlappingDeviceIps ?? []).includes(
                            dev.ipAddress
                          ) && (
                            <div className="inline-block rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-900">
                              تداخل نطاق / MAC مشترك
                            </div>
                          )}
                          <div className="font-mono-tech text-[10px] font-semibold text-neutral-800">
                            MAC: {dev.macAddress}
                          </div>
                        </td>

                        <td className="px-3 py-3 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${OS_FAMILY_BADGE_CLASSES[osFamily]}`}
                            >
                              <Cpu className="h-3 w-3 shrink-0" />
                              <span>{osDisplayLabel}</span>
                            </span>
                            {dev.ttl != null && (
                              <span className="font-mono-tech rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-bold text-neutral-700">
                                TTL={dev.ttl}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[11px] font-bold text-black">
                              {dev.vendor && !/غير معروف|غير مسجل/.test(dev.vendor)
                                ? dev.vendor
                                : linkedModel
                                ? linkedModel.manufacturer
                                : dev.vendor || 'مصنّع غير معروف'}
                            </span>
                            {linkedModel && (
                              <span className="inline-flex items-center gap-0.5 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-900">
                                <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                                <span>
                                  {dev.catalogManualOverride
                                    ? 'مختار يدوياً'
                                    : matchedCatalogResult.confidence === 'exact'
                                    ? 'تعرّف مطابق من المكتبة'
                                    : matchedCatalogResult.confidence === 'vendor_type'
                                    ? 'مطابق للمصنّع والنظام'
                                    : 'مطابق لنظام التشغيل'}
                                </span>
                              </span>
                            )}
                          </div>
                          {dev.hardwareModel &&
                            (!linkedModel ||
                              !linkedModel.modelName
                                .toLowerCase()
                                .includes(dev.hardwareModel.toLowerCase())) && (
                              <div className="font-mono-tech text-[10.5px] font-bold text-teal-900">
                                الطراز المكتشف: {dev.hardwareModel}
                              </div>
                            )}
                          {linkedModel && (
                            <div className="font-mono-tech text-[11px] font-extrabold text-indigo-950">
                              {linkedModel.manufacturer} — {linkedModel.modelName}
                            </div>
                          )}
                          {dev.detectedDetails && (
                            <div className="max-w-[240px] text-[10px] font-bold text-sky-950 leading-snug">
                              {dev.detectedDetails}
                            </div>
                          )}
                          {dev.detectedServices && dev.detectedServices.length > 0 && (
                            <div className="flex max-w-[240px] flex-wrap gap-1">
                              {dev.detectedServices.map((svc) => (
                                <span
                                  key={svc}
                                  className="font-mono-tech rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[9px] font-bold text-black"
                                >
                                  {svc}
                                </span>
                              ))}
                            </div>
                          )}
                          <select
                            disabled={!canDesign}
                            value={
                              dev.catalogManualOverride
                                ? dev.catalogEntryId ?? ''
                                : linkedModel?.id ?? ''
                            }
                            onChange={(e) =>
                              void updateDiscoveredDevice(dev.id, {
                                catalogEntryId: e.target.value || null,
                              })
                            }
                            className="w-48 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                          >
                            <option value="">تحديد الموديل من الكتالوج...</option>
                            {matchingCatalog.length > 0 ? (
                              <>
                                <optgroup label="موديلات مطابقة للتصنيف">
                                  {matchingCatalog.map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {item.manufacturer} — {item.modelName}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="باقي الأجهزة المسجلة">
                                  {otherCatalog.map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {item.manufacturer} — {item.modelName}
                                    </option>
                                  ))}
                                </optgroup>
                              </>
                            ) : (
                              deviceCatalog.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.manufacturer} — {item.modelName}
                                </option>
                              ))
                            )}
                          </select>
                          {linkedModel && (
                            <div className="max-w-[220px] text-[10px] font-medium leading-snug text-neutral-800">
                              <span className="font-mono-tech font-bold text-black">
                                {linkedModel.partNumber ? `[${linkedModel.partNumber}] ` : ''}
                              </span>
                              {linkedModel.specsSummary}
                            </div>
                          )}
                          {dev.isLocalHost && networkMonitor?.hostHardware && (
                            <div className="font-mono-tech text-[10px] font-semibold text-indigo-900">
                              {networkMonitor.hostHardware.hardwareModel
                                ? `${networkMonitor.hostHardware.hardwareModel} • `
                                : ''}
                              {networkMonitor.hostHardware.cpuCores} Cores •{' '}
                              {networkMonitor.hostHardware.totalMemoryGb}GB RAM •{' '}
                              {networkMonitor.hostHardware.platform}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 space-y-1.5 min-w-[235px]">
                          {loc.isMapped && (
                            <div className="flex items-start gap-1 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-1 text-[10.5px] font-extrabold text-emerald-900">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                              <span className="leading-snug">
                                {[
                                  loc.subFacilityName,
                                  loc.floorName,
                                  loc.roomName,
                                  loc.deskName,
                                  loc.locationNote,
                                ]
                                  .filter(Boolean)
                                  .join(' / ')}
                              </span>
                            </div>
                          )}

                          <div className="grid grid-cols-1 gap-1.5">
                            {/* 1. Building Selector (أي مبنى) */}
                            {subFacilities.length > 0 && (
                              <div className="flex items-center gap-1">
                                <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-700" />
                                <select
                                  aria-label="اختيار المبنى"
                                  disabled={!canDesign}
                                  value={selectedBuildingId}
                                  onChange={(e) => {
                                    const nextBuildingId = e.target.value || null;
                                    const nextFloors = nextBuildingId
                                      ? sortFloorsArchitecturally(
                                          sites.filter((s) => s.subFacilityId === nextBuildingId)
                                        )
                                      : [];
                                    void updateDiscoveredDevice(dev.id, {
                                      assignedBuildingId: nextBuildingId,
                                      assignedFloorId: nextFloors[0]?.id ?? null,
                                      assignedRoomId: null,
                                      assignedDeskId: null,
                                    });
                                  }}
                                  className="w-full rounded-lg border border-sky-300 bg-sky-50/40 px-2 py-1 text-[10.5px] font-extrabold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                                >
                                  <option value="">اختر المبنى...</option>
                                  {subFacilities.map((sf) => (
                                    <option key={sf.id} value={sf.id}>
                                      {sf.name} ({sf.code})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            {/* 2. Floor & Room Selectors (الدور والغرفة داخل المبنى) */}
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                aria-label="اختيار الدور"
                                disabled={!canDesign || buildingFloors.length === 0}
                                value={dev.assignedFloorId ?? (selectedBuildingId ? assignedFloor?.id ?? '' : '')}
                                onChange={(e) => {
                                  const nextFloorId = e.target.value || null;
                                  const nextFloor = nextFloorId
                                    ? sites.find((s) => s.id === nextFloorId)
                                    : undefined;
                                  void updateDiscoveredDevice(dev.id, {
                                    assignedBuildingId:
                                      nextFloor?.subFacilityId ?? (selectedBuildingId || null),
                                    assignedFloorId: nextFloorId,
                                    assignedRoomId: null,
                                    assignedDeskId: null,
                                  });
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                              >
                                <option value="">اختر الدور...</option>
                                {buildingFloors.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name} ({s.siteCode})
                                  </option>
                                ))}
                              </select>

                              <select
                                aria-label="اختيار الغرفة أو الممر"
                                disabled={!canDesign || floorRooms.length === 0}
                                value={dev.assignedRoomId ?? ''}
                                onChange={(e) =>
                                  void updateDiscoveredDevice(dev.id, {
                                    assignedBuildingId:
                                      assignedFloor?.subFacilityId ?? (selectedBuildingId || null),
                                    assignedFloorId: assignedFloor?.id ?? null,
                                    assignedRoomId: e.target.value || null,
                                    assignedDeskId: null,
                                  })
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                              >
                                <option value="">اختر الغرفة / القسم...</option>
                                {floorRooms.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.zoneKind === 'corridor' ? `${r.name} (ممر)` : r.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* 3. Desk / Workstation Selector (if desks exist on this room/floor) */}
                            {roomDesks.length > 0 && (
                              <select
                                aria-label="اختيار المكتب أو المحطة"
                                disabled={!canDesign}
                                value={dev.assignedDeskId ?? ''}
                                onChange={(e) => {
                                  const nextDeskId = e.target.value || null;
                                  const nextDesk = nextDeskId
                                    ? roomDesks.find((dk) => dk.id === nextDeskId)
                                    : undefined;
                                  void updateDiscoveredDevice(dev.id, {
                                    assignedBuildingId:
                                      assignedFloor?.subFacilityId ?? (selectedBuildingId || null),
                                    assignedFloorId: assignedFloor?.id ?? null,
                                    assignedRoomId: nextDesk?.roomId ?? dev.assignedRoomId ?? null,
                                    assignedDeskId: nextDeskId,
                                  });
                                }}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                              >
                                <option value="">اختر المكتب / المحطة (اختياري)...</option>
                                {roomDesks.map((dk) => (
                                  <option key={dk.id} value={dk.id}>
                                    {dk.name}
                                  </option>
                                ))}
                              </select>
                            )}

                            {/* 4. Exact In-Building Location Note (موقعه التفصيلي داخل المبنى) */}
                            <input
                              type="text"
                              aria-label="الموقع الدقيق داخل المبنى"
                              disabled={!canDesign}
                              value={locationDraftVal}
                              onChange={(e) =>
                                setLocationDrafts((prev) => ({
                                  ...prev,
                                  [dev.id]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                const trimmed = locationDraftVal.trim();
                                if (trimmed !== (dev.assignedLocation ?? '').trim()) {
                                  void updateDiscoveredDevice(dev.id, {
                                    assignedBuildingId:
                                      selectedBuildingId || assignedFloor?.subFacilityId || null,
                                    assignedFloorId:
                                      dev.assignedFloorId ??
                                      (selectedBuildingId ? assignedFloor?.id ?? null : null),
                                    assignedLocation: trimmed,
                                  });
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  (e.currentTarget as HTMLInputElement).blur();
                                }
                              }}
                              placeholder="موقعه داخل المبنى (مثال: مكتب 3 - زاوية الاستقبال)"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold text-black placeholder:text-neutral-400 focus:border-sky-600 focus:outline-none disabled:opacity-50"
                            />
                            {(() => {
                              const linkedJack =
                                linkedJackByDeviceOrElementId.byDevice.get(dev.id) ??
                                (dev.matchedElementId
                                  ? linkedJackByDeviceOrElementId.byElement.get(dev.matchedElementId)
                                  : undefined) ??
                                null;
                              if (!linkedJack) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNetworkPointTestTarget({
                                      source: 'network_test',
                                      elementId: linkedJack!.id,
                                      siteId: linkedJack!.siteId,
                                      discoveredDeviceId: dev.id,
                                      initialTargetHost: dev.ipAddress,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
                                >
                                  <PlugZap className="h-3 w-3 text-emerald-700" />
                                  <span className="font-mono-tech">
                                    نقطة معرّفة: {linkedJack.code}
                                    {linkedJack.num ? ` (#${linkedJack.num})` : ''}
                                  </span>
                                  {linkedJack.status === 'passed' && (
                                    <span className="text-emerald-700">✓</span>
                                  )}
                                  {linkedJack.status === 'warning' && (
                                    <span className="text-amber-700">⚠</span>
                                  )}
                                  {linkedJack.status === 'failed' && (
                                    <span className="text-rose-700">✗</span>
                                  )}
                                </button>
                              );
                            })()}
                          </div>
                        </td>

                        <td className="px-3 py-3">
                          {dev.isGateway ? (
                            <span className="text-[11px] font-bold text-sky-800">
                              نقطة المرجع الرئيسية (0m)
                            </span>
                          ) : (
                            <div className="space-y-1">
                              {loc.cableMeters !== null || loc.directMeters !== null ? (
                                <div className="flex items-center gap-1 text-xs font-extrabold text-black">
                                  <Ruler className="h-3.5 w-3.5 text-sky-700" />
                                  <span className="font-mono-tech">
                                    {loc.cableMeters !== null
                                      ? `${loc.cableMeters}m (مسار كيبل فعلي)`
                                      : `${loc.directMeters}m (${loc.floorDelta > 0 ? 'بين الأدوار' : 'على المخطط'})`}
                                  </span>
                                </div>
                              ) : (
                                <div className="text-[11px] font-semibold text-neutral-700">
                                  حدد الغرفة/ثبته بالمخطط لحساب الأمتار
                                </div>
                              )}
                              <div className="font-mono-tech text-[10px] font-bold text-neutral-800">
                                زمن الاستجابة (RTT):{' '}
                                {dev.rttMs !== null
                                  ? `${dev.rttMs} ms`
                                  : dev.deviceStatus === 'offline_dormant'
                                  ? 'غير متصل حالياً'
                                  : 'ARP / صامت'}
                                {dev.hops !== null ? ` • قفزات: ${dev.hops}` : ''}
                              </div>
                              {dev.discoveryMethod && (
                                <div className="font-mono-tech text-[10px] font-bold text-sky-900">
                                  الاكتشاف: {dev.discoveryMethod}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 text-center">
                          <div className="flex flex-col items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setInspectedSpecTarget({ kind: 'discovered', deviceId: dev.id })
                              }
                              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 transition cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 text-sky-700" />
                              <span>عرض المواصفات</span>
                            </button>
                            {canScan && (
                              <button
                                type="button"
                                disabled={remoteTestLoading}
                                onClick={() => {
                                  remoteTestSectionRef.current?.scrollIntoView({
                                    behavior: 'smooth',
                                    block: 'start',
                                  });
                                  void handleRunRemoteHostTest(dev.ipAddress, '', dev.id);
                                }}
                                title="فحص الاتصال المفصّل (Test-NetConnection Detailed) وفتح تعريف النقطة"
                                className="flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-950 hover:bg-indigo-700 hover:text-white transition disabled:opacity-50 cursor-pointer"
                              >
                                <Terminal className="h-3 w-3" />
                                <span>اختبار اتصال</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setNetworkPointTestTarget({
                                  source: 'network_test',
                                  siteId: dev.assignedFloorId ?? assignedFloor?.id ?? activeSiteId,
                                  buildingId:
                                    selectedBuildingId || assignedFloor?.subFacilityId || null,
                                  roomId: dev.assignedRoomId ?? null,
                                  discoveredDeviceId: dev.id,
                                  initialTargetHost: dev.ipAddress,
                                })
                              }
                              title="فتح نافذة تعريف النقطة الشبكية برقمها والترميز وموقعها وربطها بهذا الجهاز"
                              className="flex items-center gap-1 rounded-lg border border-emerald-500 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-700 hover:text-white transition cursor-pointer"
                            >
                              <PlugZap className="h-3 w-3" />
                              <span>تعريف نقطة شبكية</span>
                            </button>
                            {canDesign && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await placeDiscoveredDeviceOnFloor(dev, {
                                    catalogEntryId: dev.catalogManualOverride
                                      ? dev.catalogEntryId
                                      : undefined,
                                    buildingId: selectedBuildingId || assignedFloor?.subFacilityId || null,
                                    floorId: dev.assignedFloorId ?? assignedFloor?.id ?? sites[0].id,
                                    roomId: dev.assignedRoomId,
                                    deskId: dev.assignedDeskId,
                                    locationNote: locationDraftVal.trim() || undefined,
                                  });
                                  setActivePage('canvas');
                                }}
                                className="rounded-lg border border-sky-600 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-sky-700 hover:text-white transition cursor-pointer"
                              >
                                {dev.matchedElementId ? 'عرض بالمخطط' : 'تثبيت بالمخطط'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
              {totalTablePages > 1 && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                  <span className="font-bold text-slate-700">
                    صفحة {safeTablePage} من {totalTablePages} ({filteredDevices.length} جهاز)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeTablePage <= 1}
                      onClick={() => setTablePage(1)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-black hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                    >
                      الأولى
                    </button>
                    <button
                      type="button"
                      disabled={safeTablePage <= 1}
                      onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-black hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                    >
                      السابق
                    </button>
                    <button
                      type="button"
                      disabled={safeTablePage >= totalTablePages}
                      onClick={() => setTablePage((p) => Math.min(totalTablePages, p + 1))}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-black hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                    >
                      التالي
                    </button>
                    <button
                      type="button"
                      disabled={safeTablePage >= totalTablePages}
                      onClick={() => setTablePage(totalTablePages)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-black hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                    >
                      الأخيرة
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent Saved Scans History from SQLite */}
        {recentScans.length > 0 && (
          <div className="rounded-2xl border border-slate-300 bg-white p-4 shadow-xs space-y-2">
            <h3 className="text-xs font-extrabold text-black">
              سجل مسوحات الشبكة المحفوظة في SQLite ({recentScans.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {recentScans.map((sc) => (
                <div
                  key={sc.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-black"
                >
                  <span className="font-bold">
                    {sc.triggerType === 'auto_wired'
                      ? 'تلقائي سلكي'
                      : sc.triggerType === 'manual_range'
                      ? 'يدوي (نطاقات IP)'
                      : 'مسح يدوي'}
                  </span>{' '}
                  • <span className="font-mono-tech">{sc.interfaceName} ({sc.subnetCidr})</span> •{' '}
                  <span className="font-bold text-sky-800">{sc.devicesCount} أجهزة</span> •{' '}
                  <span className="font-mono-tech text-[10px] text-neutral-700">
                    {new Date(sc.completedAt).toLocaleTimeString('ar-SA')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* Printable & Exportable Per-Range Network Scan Report Modal */}
        {reportModalState.open && activeLocalModalId === 'network:rangeReport' && (
          <NetworkRangeReportModal
            bundle={rangeReportBundle}
            initialRangeKey={reportModalState.rangeKey}
            onClose={() => {
              setReportModalState({ open: false, rangeKey: null });
              setActiveLocalModal(null, 'network:rangeReport');
            }}
          />
        )}
      </div>
    </div>
  );
};
