import React, { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Box,
  BrickWall,
  Building,
  Building2,
  Cable,
  Check,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  Eye,
  Factory,
  FileBarChart2,
  FileDown,
  FilePlus2,
  FileText,
  FolderOpen,
  GitBranch,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  Lock,
  LogOut,
  Magnet,
  Map as MapIcon,
  MousePointer2,
  PanelLeft,
  PanelRight,
  PenTool,
  PlugZap,
  Plus,
  Printer,
  Radar,
  Radio,
  Redo2,
  RefreshCw,
  RotateCcw,
  Ruler,
  Settings2,
  ShieldCheck,
  Sparkles,
  SquareDashedBottom,
  Trash2,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  BuildingAngledFacadeConfig,
  BuildingFacadeCorner,
  BuildingFacadeShape,
  BuildingFacadeSide,
  LayerVisibility,
  SiteFloorPlan,
  ToolMode,
} from '../types/network';
import {
  analyzeAngledFacade,
  ANGLED_FACADE_SHAPES,
  BUILDING_FACADE_CORNER_LABELS,
  BUILDING_FACADE_SHAPE_META,
  BUILDING_FACADE_SIDE_LABELS,
} from '../utils/angledFacade';
import {
  getNextSiblingFloor,
  hasFloorDrawnContent,
  isSameBuildingFloor,
} from '../utils/floorClone';
import {
  FLOOR_QUICK_PRESETS,
  getFloorShortBadge,
  sortFloorsArchitecturally,
  suggestFloorCodeSuffix,
} from '../utils/floorOrder';
import {
  downloadProjectToComputer,
  exportCampusDiagramPdf,
  exportEntityMapPdf,
  exportIsometricBlueprintPdf,
  exportProjectToPdf,
  parseImportedProjectJson,
} from '../utils/projectExport';
import {
  createDefaultSiteHandoverForm,
  createPerSiteHandoverForms,
  exportMultipleSiteHandoverPdf,
  exportSiteHandoverPdf,
  printMultipleSiteHandoverSheets,
  printSiteHandoverSheet,
} from '../utils/siteHandover';
import { formatDecimal, parseLocaleNumber } from '../utils/numberFormat';
import { ViewportSafeDropdown } from './ViewportSafeDropdown';

type TopMenuKey =
  | 'file'
  | 'plans'
  | 'network'
  | 'reports'
  | 'export'
  | 'user'
  | 'floorOps'
  | 'floorOrder'
  | 'view'
  | null;

const PRIMARY_TOP_MENUS: ReadonlyArray<Exclude<TopMenuKey, null>> = [
  'file',
  'plans',
  'network',
  'reports',
  'export',
];

const TOOL_ITEMS: ReadonlyArray<{
  mode: ToolMode;
  label: string;
  icon: React.ReactNode;
  title: string;
}> = [
  {
    mode: 'select',
    label: 'تحديد',
    icon: <MousePointer2 className="h-3.5 w-3.5" />,
    title: 'تحديد العناصر والغرف وسحبها (Shift+نقر لتحديد أكثر من مربع ودمجها)',
  },
  {
    mode: 'drawRoom',
    label: 'غرفة',
    icon: <SquareDashedBottom className="h-3.5 w-3.5" />,
    title: 'رسم مربع غرفة أو مساحة على المخطط بالسحب',
  },
  {
    mode: 'drawCorridor',
    label: 'ممر',
    icon: <Layers className="h-3.5 w-3.5" />,
    title: 'رسم وإدراج ممر حركة أو موزع كابلات في البناء بالسحب أفقياً أو عمودياً',
  },
  {
    mode: 'drawWall',
    label: 'جدار',
    icon: <BrickWall className="h-3.5 w-3.5" />,
    title: 'رسم جدار أو قاطع معماري على المخطط',
  },
  {
    mode: 'drawCable',
    label: 'كيبل',
    icon: <Cable className="h-3.5 w-3.5" />,
    title: 'توصيل كيبل شبكة أو ألياف بصرية داخل المبنى أو بين المباني',
  },
  {
    mode: 'calibrate',
    label: 'معايرة',
    icon: <Ruler className="h-3.5 w-3.5" />,
    title: 'معايرة القياس: رسم خط بين نقطتين وتحديد الطول الفعلي بالأمتار',
  },
];

const LAYER_ITEMS: ReadonlyArray<{
  key: keyof LayerVisibility;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'showCableLengths',
    label: 'أطوال الكابلات والمسارات',
    icon: <Cable className="h-3.5 w-3.5 text-emerald-600" />,
  },
  {
    key: 'showRoomDimensions',
    label: 'أبعاد ومساحات الغرف والممرات',
    icon: <SquareDashedBottom className="h-3.5 w-3.5 text-indigo-600" />,
  },
  {
    key: 'showWallLengths',
    label: 'أطوال الجدران المعمارية',
    icon: <BrickWall className="h-3.5 w-3.5 text-rose-600" />,
  },
  {
    key: 'showScaleHud',
    label: 'شريط مقياس الرسم والإحداثيات',
    icon: <Ruler className="h-3.5 w-3.5 text-teal-600" />,
  },
  {
    key: 'showSiteLegend',
    label: 'لوحة مفاتيح الموقع (إحصائيات المخطط)',
    icon: <ClipboardList className="h-3.5 w-3.5 text-sky-700" />,
  },
  {
    key: 'showWifiCoverage',
    label: 'تغطية ومدى Wi-Fi',
    icon: <Radio className="h-3.5 w-3.5 text-sky-600" />,
  },
  {
    key: 'showGrid',
    label: 'شبكة الإحداثيات',
    icon: <Grid3x3 className="h-3.5 w-3.5 text-black" />,
  },
  {
    key: 'showFloorplan',
    label: 'صورة المخطط المعماري',
    icon: <ImageIcon className="h-3.5 w-3.5 text-blue-600" />,
  },
  {
    key: 'showElementLabels',
    label: 'إظهار مسميات باقي المكونات',
    icon: <Type className="h-3.5 w-3.5 text-amber-600" />,
  },
];

export const Toolbar: React.FC = React.memo(() => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const activePage = usePlannerStore((s) => s.activePage);
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const floorplanViewMode = usePlannerStore((s) => s.floorplanViewMode);
  const setFloorplanViewMode = usePlannerStore((s) => s.setFloorplanViewMode);
  const campusViewMode = usePlannerStore((s) => s.campusViewMode);
  const deviceCatalogCount = usePlannerStore((s) => s.deviceCatalog.length);
  const isNetworkScanning = usePlannerStore((s) => Boolean(s.networkMonitor?.scanningNow));
  const hasWiredConnected = usePlannerStore((s) =>
    Boolean(s.networkMonitor?.interfaces.some((i) => i.isWired && i.connected))
  );
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const activeSubFacilityId = usePlannerStore((s) => s.activeSubFacilityId);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const setNetworkPointTestTarget = usePlannerStore((s) => s.setNetworkPointTestTarget);
  const toolMode = usePlannerStore((s) => s.toolMode);
  const lockedSiteIds = usePlannerStore((s) => s.lockedSiteIds);
  const isPlanLocked = usePlannerStore((s) => s.isPlanLocked);
  const togglePlanLocked = usePlannerStore((s) => s.togglePlanLocked);
  const layers = usePlannerStore((s) => s.layers);
  const snapToGrid = usePlannerStore((s) => s.snapToGrid);
  const showPaletteSidebar = usePlannerStore((s) => s.showPaletteSidebar);
  const showPropertiesSidebar = usePlannerStore((s) => s.showPropertiesSidebar);
  const togglePaletteSidebar = usePlannerStore((s) => s.togglePaletteSidebar);
  const togglePropertiesSidebar = usePlannerStore((s) => s.togglePropertiesSidebar);
  const pastCount = usePlannerStore((s) => s.past.length);
  const futureCount = usePlannerStore((s) => s.future.length);

  const openFacilityModal = usePlannerStore((s) => s.openFacilityModal);
  const setAdminPanelOpen = usePlannerStore((s) => s.setAdminPanelOpen);
  const logoutUser = usePlannerStore((s) => s.logoutUser);
  const switchSubFacility = usePlannerStore((s) => s.switchSubFacility);
  const addSubFacility = usePlannerStore((s) => s.addSubFacility);
  const deleteSubFacility = usePlannerStore((s) => s.deleteSubFacility);
  const switchSite = usePlannerStore((s) => s.switchSite);
  const addSite = usePlannerStore((s) => s.addSite);
  const reorderFloor = usePlannerStore((s) => s.reorderFloor);
  const sortBuildingFloorsArchitecturally = usePlannerStore(
    (s) => s.sortBuildingFloorsArchitecturally
  );
  const deleteSite = usePlannerStore((s) => s.deleteSite);
  const copiedFloorSnapshot = usePlannerStore((s) => s.copiedFloorSnapshot);
  const copyActiveFloorPlan = usePlannerStore((s) => s.copyActiveFloorPlan);
  const pasteCopiedFloorPlanToActive = usePlannerStore((s) => s.pasteCopiedFloorPlanToActive);
  const cloneActiveFloorToTarget = usePlannerStore((s) => s.cloneActiveFloorToTarget);
  const alignBuildingFloorsCenter = usePlannerStore((s) => s.alignBuildingFloorsCenter);
  const setToolMode = usePlannerStore((s) => s.setToolMode);
  const toggleLayer = usePlannerStore((s) => s.toggleLayer);
  const setAllMeasurementsVisible = usePlannerStore((s) => s.setAllMeasurementsVisible);
  const toggleSnapToGrid = usePlannerStore((s) => s.toggleSnapToGrid);
  const setFloorplanImage = usePlannerStore((s) => s.setFloorplanImage);
  const setBomModalOpen = usePlannerStore((s) => s.setBomModalOpen);
  const setEntityReportModalOpen = usePlannerStore((s) => s.setEntityReportModalOpen);
  const setPrintModalOpen = usePlannerStore((s) => s.setPrintModalOpen);
  const setPrintJobConfig = usePlannerStore((s) => s.setPrintJobConfig);
  const activeLocalModalId = usePlannerStore((s) => s.activeLocalModalId);
  const setActiveLocalModal = usePlannerStore((s) => s.setActiveLocalModal);
  const hasAnyGlobalModalOpen = usePlannerStore(
    (s) =>
      s.isBomModalOpen ||
      s.isEntityReportModalOpen ||
      s.isPrintModalOpen ||
      s.isFacilityModalOpen ||
      s.isAdminPanelOpen ||
      Boolean(s.inspectedSpecTarget) ||
      Boolean(s.networkPointTestTarget)
  );
  const resetDemoWorkspace = usePlannerStore((s) => s.resetDemoWorkspace);
  const importProjectData = usePlannerStore((s) => s.importProjectData);
  const undo = usePlannerStore((s) => s.undo);
  const redo = usePlannerStore((s) => s.redo);
  const syncStatus = usePlannerStore((s) => s.syncStatus);
  const syncError = usePlannerStore((s) => s.syncError);
  const lastSavedAt = usePlannerStore((s) => s.lastSavedAt);
  const flushAutoSaveNow = usePlannerStore((s) => s.flushAutoSaveNow);

  const canCreateFacility = userHasPermission(currentUser, 'facility:create');
  const canEditFacility = userHasPermission(currentUser, 'facility:edit');
  const canDeleteFacility = userHasPermission(currentUser, 'facility:delete');
  const canViewBom = userHasPermission(currentUser, 'bom:view');
  const isAdmin = userHasPermission(currentUser, 'users:manage');
  const canDesignWorkspace = !currentUser || userHasPermission(currentUser, 'workspace:design');

  const lockedSiteIdSet = useMemo(() => new Set(lockedSiteIds), [lockedSiteIds]);
  const subFacilityById = useMemo(
    () => new Map(subFacilities.map((sf) => [sf.id, sf])),
    [subFacilities]
  );

  const activeSite = useMemo(
    () => sites.find((s) => s.id === activeSiteId) ?? sites[0],
    [activeSiteId, sites]
  );
  const activeSubFacility = useMemo(
    () =>
      subFacilityById.get(activeSite.subFacilityId || activeSubFacilityId) ??
      subFacilities[0],
    [activeSite.subFacilityId, activeSubFacilityId, subFacilityById, subFacilities]
  );
  const facilitySites = useMemo(
    () =>
      (activeSubFacility
        ? sites.filter((s) => !s.subFacilityId || s.subFacilityId === activeSubFacility.id)
        : sites
      )
        .slice()
        .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1)),
    [activeSubFacility, sites]
  );
  const hasMultipleFloorsInBuilding = facilitySites.length > 1;
  const hasMultipleFloorsOrBuildings = sites.length > 1 || subFacilities.length > 1;
  const nextSiblingFloor = useMemo(
    () => (hasMultipleFloorsInBuilding ? getNextSiblingFloor(activeSite.id, sites) : null),
    [activeSite.id, hasMultipleFloorsInBuilding, sites]
  );
  const otherBuildingFloors = useMemo(
    () => sites.filter((s) => s.id !== activeSite.id && !isSameBuildingFloor(s, activeSite)),
    [activeSite, sites]
  );
  const canPasteToActiveFloor = Boolean(
    hasMultipleFloorsOrBuildings &&
    copiedFloorSnapshot &&
    copiedFloorSnapshot.sourceSiteId !== activeSite.id
  );
  const isCrossBuildingPaste = Boolean(
    copiedFloorSnapshot &&
    !isSameBuildingFloor({ subFacilityId: copiedFloorSnapshot.subFacilityId }, activeSite)
  );
  const isActiveFloorCopied = Boolean(
    copiedFloorSnapshot && copiedFloorSnapshot.sourceSiteId === activeSite.id
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectFileInputRef = useRef<HTMLInputElement>(null);
  const [openMenu, setOpenMenu] = useState<TopMenuKey>(null);
  const [renameDefaultFloorNamesOnReorder, setRenameDefaultFloorNamesOnReorder] = useState(false);
  const [showNewSiteModal, setShowNewSiteModal] = useState(false);
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteCode, setNewSiteCode] = useState('F2');
  const [newSiteCodeManual, setNewSiteCodeManual] = useState(false);
  const [newSiteUseSample, setNewSiteUseSample] = useState(false);
  const [showNewSubModal, setShowNewSubModal] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('B3');
  const [newSubFloorsCount, setNewSubFloorsCount] = useState(2);
  const [newSubWidthM, setNewSubWidthM] = useState(30);
  const [newSubHeightM, setNewSubHeightM] = useState(18);
  const [newSubFacadeShape, setNewSubFacadeShape] = useState<BuildingFacadeShape>('rectangular');
  const [newSubFacadeSide, setNewSubFacadeSide] = useState<BuildingFacadeSide>('front');
  const [newSubFacadeCorner, setNewSubFacadeCorner] = useState<BuildingFacadeCorner>('right');
  const [newSubCutWidthM, setNewSubCutWidthM] = useState(6);
  const [newSubCutDepthM, setNewSubCutDepthM] = useState(6);
  const [pendingFloorCloneModal, setPendingFloorCloneModal] = useState<{
    mode: 'cloneNext' | 'pasteCopied' | 'cloneToBuildingFloor';
    sourceName: string;
    targetFloor: SiteFloorPlan;
  } | null>(null);
  const [pendingDeleteFloor, setPendingDeleteFloor] = useState<SiteFloorPlan | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [statusToast, setStatusToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openMenu]);

  // Dismiss any open top dropdown immediately whenever ANY modal window opens (prevents menu over modal!)
  useEffect(() => {
    if (hasAnyGlobalModalOpen || Boolean(activeLocalModalId)) {
      setOpenMenu(null);
    }
  }, [hasAnyGlobalModalOpen, activeLocalModalId]);

  // Auto-close Toolbar local modals whenever another global or local modal becomes active
  useEffect(() => {
    if (activeLocalModalId !== 'toolbar:newSite' && showNewSiteModal) setShowNewSiteModal(false);
    if (activeLocalModalId !== 'toolbar:newSub' && showNewSubModal) setShowNewSubModal(false);
    if (activeLocalModalId !== 'toolbar:cloneFloor' && pendingFloorCloneModal)
      setPendingFloorCloneModal(null);
    if (activeLocalModalId !== 'toolbar:deleteFloor' && pendingDeleteFloor)
      setPendingDeleteFloor(null);
  }, [
    activeLocalModalId,
    showNewSiteModal,
    showNewSubModal,
    pendingFloorCloneModal,
    pendingDeleteFloor,
  ]);

  const toggleMenu = (key: Exclude<TopMenuKey, null>) => {
    if (hasAnyGlobalModalOpen || Boolean(activeLocalModalId)) {
      usePlannerStore.getState().closeAllModals();
    }
    setOpenMenu((curr) => (curr === key ? null : key));
  };

  const handlePrimaryMenuHover = (key: Exclude<TopMenuKey, null>) => {
    if (hasAnyGlobalModalOpen || Boolean(activeLocalModalId)) return;
    if (openMenu && openMenu !== key && PRIMARY_TOP_MENUS.includes(openMenu)) {
      setOpenMenu(key);
    }
  };

  const runMenuAction = (fn: () => void) => {
    setOpenMenu(null);
    startTransition(() => {
      fn();
    });
  };

  const notifyStatus = (kind: 'ok' | 'err', text: string) => {
    setStatusToast({ kind, text });
    window.setTimeout(() => {
      setStatusToast((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  const handleUploadFloorplan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFloorplanImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProjectToDisk = () => {
    try {
      const storeSnap = usePlannerStore.getState();
      const filename = downloadProjectToComputer({
        facility,
        subFacilities,
        activeSubFacilityId: activeSubFacility?.id ?? activeSubFacilityId,
        sites,
        activeSiteId: activeSite.id,
        deviceCatalog: storeSnap.deviceCatalog,
        deviceTypes: storeSnap.deviceTypes,
        savedIpRanges: storeSnap.savedIpRanges,
      });
      notifyStatus('ok', `تم حفظ المشروع على جهازك: ${filename}`);
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر حفظ ملف المشروع');
    }
  };

  const handleOpenProjectFromDisk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const bundle = parseImportedProjectJson(rawText);
      importProjectData(bundle);
      notifyStatus('ok', `تم تحميل المشروع: ${bundle.facility.facilityName}`);
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'ملف المشروع غير صالح');
    }
  };

  const handleExportPdf = async (scopeOverride?: 'floor' | 'building' | 'entity') => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const filename = await exportProjectToPdf({
        facility,
        subFacilities,
        sites,
        activeSiteId: activeSite.id,
        layers,
        printConfig: scopeOverride
          ? {
              scope: scopeOverride,
              targetBuildingId: activeSubFacility?.id,
              sortMode: 'building_floor_asc',
              skipEmptyFloors: true,
              includeEntitySummaryCover: scopeOverride === 'entity',
              includeCampusDiagram: scopeOverride === 'entity' && subFacilities.length > 1,
              includeEntityMap: scopeOverride === 'entity',
              includeBomTable: true,
              showFloorKpiBar: true,
            }
          : undefined,
      });
      notifyStatus('ok', `تم تصدير ملف PDF بنجاح: ${filename}`);
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر تصدير ملف PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportCampusPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const filename = await exportCampusDiagramPdf({
        facility,
        subFacilities,
        sites,
        viewMode: campusViewMode,
      });
      notifyStatus('ok', `تم تصدير مخطط الربط بين المباني: ${filename}`);
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر تصدير مخطط الربط بين المباني');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportEntityMapPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const filename = await exportEntityMapPdf({
        facility,
        subFacilities,
        sites,
        showCableLengths: layers.showCableLengths,
      });
      notifyStatus('ok', `تم تصدير خريطة الكيان: ${filename}`);
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر تصدير خريطة الكيان');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportIsometricPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const filename = await exportIsometricBlueprintPdf({
        facility,
        subFacilities,
        sites,
        activeSiteId: activeSite.id,
        targetBuildingId: activeSubFacility?.id,
        includeBomTable: false,
        showFloorKpiBar: true,
      });
      notifyStatus('ok', `تم تصدير المخطط الأيزومتري 2.5D بنجاح: ${filename}`);
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر تصدير المخطط الأيزومتري');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintHandoverForm = async (scope: 'active' | 'all' = 'active') => {
    try {
      const tech = currentUser?.fullName || currentUser?.username || facility.contactEngineer || '';
      if (scope === 'all' && subFacilities.length > 1) {
        const records = createPerSiteHandoverForms(
          {
            entityId: usePlannerStore.getState().activeEntityId,
            facility,
            subFacilities,
            sites,
          },
          { fillMode: 'print_blank', technicianName: tech }
        );
        await printMultipleSiteHandoverSheets(records);
        notifyStatus(
          'ok',
          `تم تجهيز طباعة ${records.length} نماذج تسليم (نموذج A4 مستقل لكل موقع).`
        );
        return;
      }
      const formRecord = createDefaultSiteHandoverForm(
        {
          entityId: usePlannerStore.getState().activeEntityId,
          subFacilityId: activeSubFacility?.id ?? null,
          facility,
          subFacilities,
          sites,
        },
        { fillMode: 'print_blank', technicianName: tech }
      );
      await printSiteHandoverSheet(formRecord);
      notifyStatus(
        'ok',
        `تم تجهيز نموذج المسح الميداني وتسليم الموقع (${formRecord.siteName}) للطباعة (A4).`
      );
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر طباعة نموذج المسح الميداني');
    }
  };

  const handleExportHandoverFormPdf = async (scope: 'active' | 'all' = 'active') => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const tech = currentUser?.fullName || currentUser?.username || facility.contactEngineer || '';
      if (scope === 'all' && subFacilities.length > 1) {
        const records = createPerSiteHandoverForms(
          {
            entityId: usePlannerStore.getState().activeEntityId,
            facility,
            subFacilities,
            sites,
          },
          { fillMode: 'print_blank', technicianName: tech }
        );
        const res = await exportMultipleSiteHandoverPdf(records, 'cmyk_fogra39');
        notifyStatus(
          'ok',
          `تم تصدير ${res.pageCount} نماذج تسليم (صفحة لكل موقع): ${res.filename}`
        );
        return;
      }
      const formRecord = createDefaultSiteHandoverForm(
        {
          entityId: usePlannerStore.getState().activeEntityId,
          subFacilityId: activeSubFacility?.id ?? null,
          facility,
          subFacilities,
          sites,
        },
        { fillMode: 'print_blank', technicianName: tech }
      );
      const res = await exportSiteHandoverPdf(formRecord, 'cmyk_fogra39');
      notifyStatus(
        'ok',
        `تم تصدير نموذج تسليم موقع (${formRecord.siteName}): ${res.filename}`
      );
    } catch (err) {
      notifyStatus('err', (err as Error).message || 'تعذر تصدير نموذج المسح الميداني بصيغة PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintBlueprint = (
    scopeOverride:
      | 'floor'
      | 'building'
      | 'entity'
      | 'isometric'
      | 'campus'
      | 'entityMap' = activePage === 'campus'
      ? 'campus'
      : activePage === 'entityMap'
      ? 'entityMap'
      : activePage === 'canvas' && floorplanViewMode === 'iso25d'
      ? 'isometric'
      : 'floor'
  ) => {
    const nextConfig = {
      scope: scopeOverride,
      targetBuildingId: activeSubFacility?.id,
      sortMode: 'building_floor_asc' as const,
      orderedSiteIds: undefined,
      skipEmptyFloors: scopeOverride !== 'floor',
      printProjection: '2d' as const,
      includeIsometricView: false,
      includeCampusDiagram: scopeOverride === 'entity' && subFacilities.length > 1,
      includeEntityMap: scopeOverride === 'entityMap' || scopeOverride === 'entity',
      campusPlacement: 'first' as const,
      includeBomTable: scopeOverride === 'building' || scopeOverride === 'entity',
      includeEntitySummaryCover: scopeOverride === 'entity',
      showFloorKpiBar: true,
    };
    setPrintJobConfig(nextConfig);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('netplan:prepare-print', { detail: nextConfig }));
      window.print();
    }, 60);
  };

  const closeToolbarLocalModals = () => {
    setShowNewSiteModal(false);
    setShowNewSubModal(false);
    setPendingFloorCloneModal(null);
    setPendingDeleteFloor(null);
    if (activeLocalModalId?.startsWith('toolbar:')) {
      setActiveLocalModal(null, activeLocalModalId);
    }
  };

  const openNewFloorModal = () => {
    setOpenMenu(null);
    setShowNewSubModal(false);
    setPendingFloorCloneModal(null);
    setPendingDeleteFloor(null);
    setActiveLocalModal('toolbar:newSite');
    const bldPrefix = (activeSubFacility?.code || facility.siteCode || 'B1').toUpperCase();
    const defaultSuffix = suggestFloorCodeSuffix('', facilitySites.length);
    setNewSiteName('');
    setNewSiteCode(`${bldPrefix}-${defaultSuffix}`);
    setNewSiteCodeManual(false);
    setNewSiteUseSample(false);
    setShowNewSiteModal(true);
  };

  const openNewSubModal = () => {
    setOpenMenu(null);
    setShowNewSiteModal(false);
    setPendingFloorCloneModal(null);
    setPendingDeleteFloor(null);
    setActiveLocalModal('toolbar:newSub');
    setNewSubCode(`B${subFacilities.length + 1}`);
    setNewSubFacadeShape('rectangular');
    setNewSubFacadeSide('front');
    setNewSubFacadeCorner('right');
    setNewSubWidthM(30);
    setNewSubHeightM(18);
    setNewSubCutWidthM(6);
    setNewSubCutDepthM(6);
    setShowNewSubModal(true);
  };

  const openDeleteFloorModal = (targetFloor: SiteFloorPlan) => {
    setOpenMenu(null);
    setShowNewSiteModal(false);
    setShowNewSubModal(false);
    setPendingFloorCloneModal(null);
    setActiveLocalModal('toolbar:deleteFloor');
    setPendingDeleteFloor(targetFloor);
  };

  const handleCreateFloor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSiteName.trim()) return;
    addSite(newSiteName, newSiteCode, newSiteUseSample);
    setNewSiteName('');
    setNewSiteCodeManual(false);
    setShowNewSiteModal(false);
    setActiveLocalModal(null, 'toolbar:newSite');
    notifyStatus('ok', `تمت إضافة "${newSiteName.trim()}" وترتيب أدوار المبنى تلقائياً`);
  };

  const handleCreateSubFacility = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim()) return;
    const angledFacade: BuildingAngledFacadeConfig | null =
      newSubFacadeShape === 'rectangular'
        ? null
        : {
            shape: newSubFacadeShape,
            facadeSide: newSubFacadeSide,
            corner: newSubFacadeCorner,
            cutWidthMeters: newSubCutWidthM,
            cutDepthMeters: newSubCutDepthM,
            bayDirection: 'outward',
          };
    addSubFacility(newSubName, newSubCode, newSubFloorsCount, 'auto', {
      widthMeters: newSubWidthM,
      heightMeters: newSubHeightM,
      angledFacade,
    });
    setNewSubName('');
    setShowNewSubModal(false);
    setActiveLocalModal(null, 'toolbar:newSub');
  };

  const handleCopyFloorClick = () => {
    if (copyActiveFloorPlan()) {
      const bldLabel = activeSubFacility ? `${activeSubFacility.name} / ` : '';
      notifyStatus(
        'ok',
        `تم نسخ المخطط الهندسي (${bldLabel}${activeSite.name}) — انتقل لأي دور أو مبنى آخر واضغط "لصق المخطط"`
      );
    }
  };

  const executePasteCopiedFloor = (sourceName: string, targetName: string) => {
    if (pasteCopiedFloorPlanToActive()) {
      notifyStatus('ok', `تم لصق مخطط "${sourceName}" في "${targetName}" بنجاح`);
    }
  };

  const handlePasteFloorClick = () => {
    if (!canPasteToActiveFloor || !copiedFloorSnapshot) return;
    const srcLabel = copiedFloorSnapshot.sourceBuildingName
      ? `${copiedFloorSnapshot.sourceBuildingName} — ${copiedFloorSnapshot.sourceName}`
      : copiedFloorSnapshot.sourceName;
    const dstLabel = activeSubFacility
      ? `${activeSubFacility.name} — ${activeSite.name}`
      : activeSite.name;
    if (hasFloorDrawnContent(activeSite)) {
      setOpenMenu(null);
      setShowNewSiteModal(false);
      setShowNewSubModal(false);
      setPendingDeleteFloor(null);
      setActiveLocalModal('toolbar:cloneFloor');
      setPendingFloorCloneModal({
        mode: 'pasteCopied',
        sourceName: srcLabel,
        targetFloor: activeSite,
      });
      return;
    }
    executePasteCopiedFloor(srcLabel, dstLabel);
  };

  const executeCloneToTargetFloor = (sourceName: string, targetFloor: SiteFloorPlan) => {
    const updatedId = cloneActiveFloorToTarget(targetFloor.id);
    if (updatedId) {
      const targetSub = subFacilities.find((sf) => sf.id === targetFloor.subFacilityId);
      const targetLabel = targetSub ? `${targetSub.name} — ${targetFloor.name}` : targetFloor.name;
      notifyStatus(
        'ok',
        `تم نسخ ولصق مخطط "${sourceName}" إلى "${targetLabel}" بنجاح`
      );
    }
  };

  const handleCloneToNextClick = () => {
    if (!nextSiblingFloor) return;
    if (hasFloorDrawnContent(nextSiblingFloor)) {
      setOpenMenu(null);
      setShowNewSiteModal(false);
      setShowNewSubModal(false);
      setPendingDeleteFloor(null);
      setActiveLocalModal('toolbar:cloneFloor');
      setPendingFloorCloneModal({
        mode: 'cloneNext',
        sourceName: activeSite.name,
        targetFloor: nextSiblingFloor,
      });
      return;
    }
    executeCloneToTargetFloor(activeSite.name, nextSiblingFloor);
  };

  const handleCloneToBuildingFloorClick = (targetFloor: SiteFloorPlan) => {
    const srcLabel = activeSubFacility
      ? `${activeSubFacility.name} — ${activeSite.name}`
      : activeSite.name;
    if (hasFloorDrawnContent(targetFloor)) {
      setOpenMenu(null);
      setShowNewSiteModal(false);
      setShowNewSubModal(false);
      setPendingDeleteFloor(null);
      setActiveLocalModal('toolbar:cloneFloor');
      setPendingFloorCloneModal({
        mode: 'cloneToBuildingFloor',
        sourceName: srcLabel,
        targetFloor,
      });
      return;
    }
    executeCloneToTargetFloor(srcLabel, targetFloor);
  };

  const toolItems = TOOL_ITEMS;
  const layerItems = LAYER_ITEMS;
  const areAllMeasurementsVisible = Boolean(
    layers.showCableLengths &&
      (layers.showRoomDimensions ?? true) &&
      layers.showWallLengths &&
      (layers.showScaleHud ?? true)
  );
  const areAnyMeasurementsVisible = Boolean(
    layers.showCableLengths ||
      (layers.showRoomDimensions ?? true) ||
      layers.showWallLengths ||
      (layers.showScaleHud ?? true)
  );

  return (
    <header className="relative z-30 flex flex-col border-b border-slate-200 bg-white text-black shadow-xs select-none">
      {/* Shared backdrop to dismiss any open top dropdown menu cleanly */}
      {openMenu && (
        <div
          className="fixed inset-0 z-40"
          aria-hidden="true"
          onClick={() => setOpenMenu(null)}
        />
      )}

      {/* Hidden inputs triggered from clean menus */}
      <input
        ref={projectFileInputRef}
        type="file"
        accept=".json,.netplan.json,application/json"
        onChange={handleOpenProjectFromDisk}
        className="hidden"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadFloorplan}
        className="hidden"
      />

      {/* Row 1: Unified Single-Line Primary Header — Entity (Right) | 5 Main Menus with Submenus (Center) | Active View & Account (Left) */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/90 bg-slate-50/95 px-2.5 py-1.5">
        {/* Right Zone: Clean Active Entity Pill + Compact Auto-Save Indicator */}
        <div className="flex items-center gap-1.5 min-w-0 shrink">
          <button
            type="button"
            disabled={!canEditFacility}
            onClick={() => canEditFacility && openFacilityModal('edit')}
            title={
              canEditFacility
                ? `${facility.organizationName} — ${facility.facilityName} (انقر لتعديل بيانات الكيان)`
                : `${facility.organizationName} — ${facility.facilityName}`
            }
            className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-300/90 bg-white px-2 py-1 text-right enabled:hover:border-sky-500 enabled:hover:bg-sky-50/40 disabled:cursor-default transition cursor-pointer shadow-2xs"
          >
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-700 text-white">
              <Building2 className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 max-w-[105px] lg:max-w-[135px] xl:max-w-[175px] leading-tight">
              <div className="truncate text-[11px] font-extrabold text-black">
                {facility.facilityName}
              </div>
              <div className="truncate text-[9.5px] font-semibold text-neutral-600">
                {facility.organizationName} • {subFacilities.length} مباني
              </div>
            </div>
          </button>

          {currentUser && canDesignWorkspace && (
            <button
              type="button"
              onClick={() => void flushAutoSaveNow()}
              title={
                syncStatus === 'error'
                  ? `تعذر الحفظ التلقائي: ${syncError || 'خطأ اتصال'} — انقر لإعادة المحاولة الآن`
                  : syncStatus === 'saving'
                  ? 'جاري الحفظ التلقائي في قاعدة البيانات...'
                  : lastSavedAt
                  ? `تم الحفظ التلقائي (${new Date(lastSavedAt).toLocaleTimeString('ar-SA')}) — انقر للحفظ الفوري`
                  : 'الحفظ التلقائي مفعّل لكل إجراء'
              }
              className={`hidden lg:flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1 text-[10px] font-extrabold transition cursor-pointer ${
                syncStatus === 'error'
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : syncStatus === 'saving'
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-emerald-300/80 bg-emerald-50/90 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              {syncStatus === 'error' ? (
                <>
                  <AlertCircle className="h-3 w-3 shrink-0 text-rose-600" />
                  <span>إعادة الحفظ</span>
                </>
              ) : syncStatus === 'saving' ? (
                <>
                  <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-amber-700" />
                  <span>حفظ...</span>
                </>
              ) : (
                <>
                  <Check className="h-3 w-3 shrink-0 text-emerald-700" />
                  <span>محفوظ</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Center Zone: 5 Structured Main Menus with Clean Submenus (Zero Expansion / Zero Overlap) */}
        <nav
          aria-label="القوائم الرئيسية"
          className="flex items-center gap-0.5 rounded-xl border border-slate-300/90 bg-white p-0.5 shadow-2xs shrink-0"
        >
          {/* Main Menu 1: ملف (Project & Facility Files) */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'file'}
              onClick={() => toggleMenu('file')}
              onMouseEnter={() => handlePrimaryMenuHover('file')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-extrabold cursor-pointer ${
                openMenu === 'file'
                  ? 'bg-sky-700 text-white shadow-2xs'
                  : 'text-slate-900 hover:bg-slate-100'
              }`}
            >
              <FolderOpen
                className={`h-3.5 w-3.5 ${openMenu === 'file' ? 'text-white' : 'text-sky-700'}`}
              />
              <span>ملف</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {openMenu === 'file' && (
              <ViewportSafeDropdown preferredAlign="right" className="w-64 p-1.5">
                <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                  إدارة ملفات المشروع والكيان
                </div>
                <button
                  type="button"
                  onClick={() => runMenuAction(handleSaveProjectToDisk)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-sky-50 cursor-pointer"
                >
                  <Download className="h-4 w-4 text-sky-700" />
                  <span>حفظ المشروع (.netplan.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => runMenuAction(() => projectFileInputRef.current?.click())}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-slate-100 cursor-pointer"
                >
                  <FolderOpen className="h-4 w-4 text-amber-700" />
                  <span>فتح مشروع محفوظ...</span>
                </button>

                {canEditFacility && (
                  <button
                    type="button"
                    onClick={() => runMenuAction(() => openFacilityModal('edit'))}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    <Building2 className="h-4 w-4 text-indigo-700" />
                    <span>تعديل بيانات الكيان والمواقع</span>
                  </button>
                )}

                {canCreateFacility && (
                  <>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => openFacilityModal('create'))}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-slate-100 cursor-pointer"
                    >
                      <FilePlus2 className="h-4 w-4 text-sky-700" />
                      <span>تسجيل كيان / منشأة جديدة</span>
                    </button>
                    <div className="my-1 h-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => runMenuAction(resetDemoWorkspace)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-amber-900 hover:bg-amber-50 cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4 text-amber-700" />
                      <span>استعادة المخطط التجريبي الافتراضي</span>
                    </button>
                  </>
                )}
              </ViewportSafeDropdown>
            )}
          </div>

          <div className="h-4 w-px bg-slate-200" />

          {/* Main Menu 2: المخططات والتصميم (2D, Exterior, Entity Map, Inter-Building) */}
          {(() => {
            const isPlansActive =
              activePage === 'canvas' ||
              activePage === 'exteriorPlan' ||
              activePage === 'entityMap' ||
              activePage === 'campus';
            const activePlanShort =
              activePage === 'exteriorPlan'
                ? 'خارجي'
                : activePage === 'entityMap'
                ? 'خريطة الكيان'
                : activePage === 'campus'
                ? 'ربط المباني'
                : '';
            return (
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === 'plans'}
                  onClick={() => toggleMenu('plans')}
                  onMouseEnter={() => handlePrimaryMenuHover('plans')}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-extrabold cursor-pointer ${
                    openMenu === 'plans' || isPlansActive
                      ? 'bg-sky-700 text-white shadow-2xs'
                      : 'text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Layers
                    className={`h-3.5 w-3.5 ${
                      openMenu === 'plans' || isPlansActive ? 'text-white' : 'text-sky-700'
                    }`}
                  />
                  <span>المخططات</span>
                  {activePlanShort && (
                    <span className="hidden lg:inline-flex rounded bg-white/20 px-1.5 py-0.5 text-[9.5px] font-bold">
                      {activePlanShort}
                    </span>
                  )}
                  <ChevronDown className="h-3 w-3 opacity-75" />
                </button>

                {openMenu === 'plans' && (
                  <ViewportSafeDropdown preferredAlign="right" className="w-72 p-1.5">
                    <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                      بيئات الرسم والتصميم الهندسي
                    </div>

                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('canvas'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'canvas'
                          ? 'bg-sky-50 text-sky-950 font-extrabold'
                          : 'font-bold text-black hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Layers className="h-4 w-4 text-sky-700 shrink-0" />
                        <div>
                          <div>المخطط الهندسي للأدوار (2D / 2.5D)</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            رسم الغرف والممرات وتوزيع نقاط الشبكة والكوابل
                          </div>
                        </div>
                      </div>
                      {activePage === 'canvas' && <Check className="h-4 w-4 text-sky-700 shrink-0" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('exteriorPlan'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'exteriorPlan'
                          ? 'bg-emerald-50 text-emerald-950 font-extrabold'
                          : 'font-bold text-black hover:bg-emerald-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <PenTool className="h-4 w-4 text-emerald-700 shrink-0" />
                        <div>
                          <div>المخطط الخارجي للمباني</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            رسم حدود المبنى الخارجي والشوارع والموقع العام
                          </div>
                        </div>
                      </div>
                      {activePage === 'exteriorPlan' && (
                        <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      )}
                    </button>

                    <div className="my-1 h-px bg-slate-200" />
                    <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                      الخرائط والمناظير والربط بين المباني
                    </div>

                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('entityMap'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'entityMap'
                          ? 'bg-indigo-50 text-indigo-950 font-extrabold'
                          : 'font-bold text-black hover:bg-indigo-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <MapIcon className="h-4 w-4 text-indigo-700 shrink-0" />
                        <div>
                          <div>خريطة الكيان التفاعلية</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            توزيع مباني الكيان وخطوط التمديدات الخارجية
                          </div>
                        </div>
                      </div>
                      {activePage === 'entityMap' && (
                        <Check className="h-4 w-4 text-indigo-700 shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('campus'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'campus'
                          ? 'bg-amber-50 text-amber-950 font-extrabold'
                          : 'font-bold text-black hover:bg-amber-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <GitBranch className="h-4 w-4 text-amber-700 shrink-0" />
                        <div>
                          <div>مخطط ربط المباني ({subFacilities.length})</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            الربط التفصيلي بالألياف والسويتشات بين المباني
                          </div>
                        </div>
                      </div>
                      {activePage === 'campus' && (
                        <Check className="h-4 w-4 text-amber-700 shrink-0" />
                      )}
                    </button>
                  </ViewportSafeDropdown>
                )}
              </div>
            );
          })()}

          <div className="h-4 w-px bg-slate-200" />

          {/* Main Menu 3: الشبكة والمكتبة (Network Scan + Hardware Catalog) */}
          {(() => {
            const isNetActive = activePage === 'networkScan' || activePage === 'catalog';
            return (
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === 'network'}
                  onClick={() => toggleMenu('network')}
                  onMouseEnter={() => handlePrimaryMenuHover('network')}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-extrabold cursor-pointer ${
                    openMenu === 'network' || isNetActive
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'text-slate-900 hover:bg-teal-50/80'
                  }`}
                >
                  <Radar
                    className={`h-3.5 w-3.5 ${
                      openMenu === 'network' || isNetActive ? 'text-white' : 'text-teal-700'
                    }`}
                  />
                  <span>الشبكة والمكتبة</span>
                  {isNetActive && (
                    <span className="hidden lg:inline-flex rounded bg-white/20 px-1.5 py-0.5 text-[9.5px] font-bold">
                      {activePage === 'networkScan' ? 'مسح' : 'المكتبة'}
                    </span>
                  )}
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isNetworkScanning
                        ? 'animate-ping bg-amber-400'
                        : hasWiredConnected
                        ? 'bg-emerald-400'
                        : 'bg-sky-400'
                    }`}
                  />
                  <ChevronDown className="h-3 w-3 opacity-75" />
                </button>

                {openMenu === 'network' && (
                  <ViewportSafeDropdown preferredAlign="right" className="w-72 p-1.5">
                    <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                      أدوات الشبكة ومكتبة الأجهزة
                    </div>

                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('networkScan'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'networkScan'
                          ? 'bg-teal-50 text-teal-950 font-extrabold'
                          : 'font-bold text-black hover:bg-teal-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Radar className="h-4 w-4 text-teal-700 shrink-0" />
                        <div>
                          <div>مسح وفحص الشبكة (LAN & Remote Host)</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            كشف الأجهزة وأنظمة التشغيل وفحص Test-NetConnection
                          </div>
                        </div>
                      </div>
                      {activePage === 'networkScan' && (
                        <Check className="h-4 w-4 text-teal-700 shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        runMenuAction(() => {
                          const currSelectedId = usePlannerStore.getState().selectedElementId;
                          const currSite = sites.find((s) => s.id === activeSiteId);
                          const selJack = currSite?.elements.find(
                            (e) => e.id === currSelectedId && e.type === 'wallJack'
                          );
                          setNetworkPointTestTarget({
                            source: activePage === 'networkScan' ? 'network_test' : 'floorplan',
                            elementId: selJack?.id ?? null,
                            siteId: currSite?.id ?? activeSiteId,
                            buildingId: currSite?.subFacilityId ?? activeSubFacilityId ?? null,
                            roomId: selJack?.roomId ?? null,
                          });
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right font-bold text-black hover:bg-emerald-50/80 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <PlugZap className="h-4 w-4 text-emerald-700 shrink-0" />
                        <div>
                          <div>اختبار وتعريف نقطة شبكية</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            تعريف رقم النقطة والترميز الهندسي وموقعها وحالة الاختبار
                          </div>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('catalog'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'catalog'
                          ? 'bg-sky-50 text-sky-950 font-extrabold'
                          : 'font-bold text-black hover:bg-sky-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Factory className="h-4 w-4 text-sky-700 shrink-0" />
                        <div>
                          <div>مكتبة الأجهزة والموديلات ({deviceCatalogCount})</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            السويتشات والكمبيوترات والطابعات والمواصفات القياسية
                          </div>
                        </div>
                      </div>
                      {activePage === 'catalog' && (
                        <Check className="h-4 w-4 text-sky-700 shrink-0" />
                      )}
                    </button>
                  </ViewportSafeDropdown>
                )}
              </div>
            );
          })()}

          {/* Main Menu 4: التقارير والكميات (Report Studio Wizard + Comprehensive Report + Auto-BOM) */}
          {canViewBom && (
            <>
              <div className="h-4 w-px bg-slate-200" />
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === 'reports'}
                  onClick={() => toggleMenu('reports')}
                  onMouseEnter={() => handlePrimaryMenuHover('reports')}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-extrabold cursor-pointer ${
                    openMenu === 'reports' ||
                    activePage === 'reportWizard' ||
                    activePage === 'siteHandover'
                      ? 'bg-indigo-700 text-white shadow-2xs'
                      : 'text-slate-900 hover:bg-indigo-50/80'
                  }`}
                >
                  <FileBarChart2
                    className={`h-3.5 w-3.5 ${
                      openMenu === 'reports' ||
                      activePage === 'reportWizard' ||
                      activePage === 'siteHandover'
                        ? 'text-white'
                        : 'text-indigo-700'
                    }`}
                  />
                  <span>التقارير</span>
                  {activePage === 'reportWizard' && (
                    <span className="hidden lg:inline-flex rounded bg-white/20 px-1.5 py-0.5 text-[9.5px] font-bold">
                      استوديو
                    </span>
                  )}
                  {activePage === 'siteHandover' && (
                    <span className="hidden lg:inline-flex rounded bg-white/20 px-1.5 py-0.5 text-[9.5px] font-bold">
                      تسليم
                    </span>
                  )}
                  <ChevronDown className="h-3 w-3 opacity-75" />
                </button>

                {openMenu === 'reports' && (
                  <ViewportSafeDropdown preferredAlign="left" className="w-76 p-1.5">
                    <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                      إنشاء التقارير الاحترافية وحصر الكميات
                    </div>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('reportWizard'))}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'reportWizard'
                          ? 'bg-indigo-100 text-indigo-950 font-extrabold'
                          : 'bg-indigo-50/60 font-bold text-indigo-950 hover:bg-indigo-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <FileText className="h-4 w-4 text-indigo-700 shrink-0" />
                        <div>
                          <div>استوديو التقارير المهنية (Wizard + CMYK)</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            7 خطوات، الوكيل الداخلي للمراجعة، المخططات وPDF CMYK
                          </div>
                        </div>
                      </div>
                      {activePage === 'reportWizard' && (
                        <Check className="h-4 w-4 text-indigo-700 shrink-0" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setActivePage('siteHandover'))}
                      className={`mt-1 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition cursor-pointer ${
                        activePage === 'siteHandover'
                          ? 'bg-teal-100 text-teal-950 font-extrabold'
                          : 'bg-teal-50/70 font-bold text-teal-950 hover:bg-teal-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <ClipboardCheck className="h-4 w-4 text-teal-700 shrink-0" />
                        <div>
                          <div>نموذج المسح الميداني وتسليم الموقع</div>
                          <div className="text-[10px] font-medium text-neutral-600">
                            تحت توقيع الجهة المستفيدة • طباعة A4 وختم رقمي موثّق
                          </div>
                        </div>
                      </div>
                      {activePage === 'siteHandover' && (
                        <Check className="h-4 w-4 text-teal-700 shrink-0" />
                      )}
                    </button>
                    <div className="my-1 h-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setEntityReportModalOpen(true))}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 font-bold text-indigo-950 hover:bg-indigo-50 cursor-pointer"
                    >
                      <FileBarChart2 className="h-4 w-4 text-indigo-700 shrink-0" />
                      <div className="text-right">
                        <div>التقرير الشامل وجداول الألياف والغرف</div>
                        <div className="text-[10px] font-medium text-neutral-600">
                          الجهات والغرف والألياف واتصال السويتشات (Excel / PDF)
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setBomModalOpen(true))}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 font-bold text-emerald-950 hover:bg-emerald-50 cursor-pointer"
                    >
                      <ClipboardList className="h-4 w-4 text-emerald-700 shrink-0" />
                      <div className="text-right">
                        <div>جدول الكميات (Auto-BOM)</div>
                        <div className="text-[10px] font-medium text-neutral-600">
                          الكابلات، اللفات، النقاط، الباتش بانلز وتصدير CSV
                        </div>
                      </div>
                    </button>
                  </ViewportSafeDropdown>
                )}
              </div>
            </>
          )}

          <div className="h-4 w-px bg-slate-200" />

          {/* Main Menu 5: طباعة وPDF (Print Center & Quick PDF Exports) */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'export'}
              onClick={() => toggleMenu('export')}
              onMouseEnter={() => handlePrimaryMenuHover('export')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-extrabold cursor-pointer ${
                openMenu === 'export'
                  ? 'bg-rose-700 text-white shadow-2xs'
                  : 'text-slate-900 hover:bg-rose-50/80'
              }`}
            >
              <Printer
                className={`h-3.5 w-3.5 ${openMenu === 'export' ? 'text-white' : 'text-rose-700'}`}
              />
              <span>طباعة وPDF</span>
              <ChevronDown className="h-3 w-3 opacity-75" />
            </button>

            {openMenu === 'export' && (
              <ViewportSafeDropdown preferredAlign="left" className="w-72 p-1.5">
                <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                  مركز الطباعة وفرز وترتيب المخططات
                </div>
                <button
                  type="button"
                  onClick={() =>
                    runMenuAction(() =>
                      setPrintModalOpen(true, {
                        scope:
                          activePage === 'campus'
                            ? 'campus'
                            : activePage === 'entityMap'
                            ? 'entityMap'
                            : activePage === 'canvas' && floorplanViewMode === 'iso25d'
                            ? 'isometric'
                            : 'building',
                        targetBuildingId: activeSubFacility?.id,
                      })
                    )
                  }
                  className="flex w-full items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-2 font-extrabold text-sky-950 hover:bg-sky-100/80 cursor-pointer"
                >
                  <Settings2 className="h-4 w-4 text-sky-700 shrink-0" />
                  <div className="text-right">
                    <div>خيارات الطباعة وفرز المخططات...</div>
                    <div className="text-[10px] font-semibold text-neutral-600">
                      طباعة مبنى أو الكيان مع ترتيب وفرز المخططات
                    </div>
                  </div>
                </button>

                <div className="my-1 h-px bg-slate-200" />
                <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                  طباعة مباشرة سريعة
                </div>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => handlePrintBlueprint('floor'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-black hover:bg-sky-50 cursor-pointer"
                >
                  <Printer className="h-4 w-4 text-sky-700 shrink-0" />
                  <span className="truncate">طباعة الدور الحالي ({activeSite.name})</span>
                </button>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => handlePrintBlueprint('building'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-indigo-950 hover:bg-indigo-50 cursor-pointer"
                >
                  <Building className="h-4 w-4 text-indigo-700 shrink-0" />
                  <span className="truncate">
                    طباعة المبنى الحالي ({activeSubFacility?.name || 'المبنى'} •{' '}
                    {facilitySites.length} أدوار)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => handlePrintBlueprint('entity'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-emerald-950 hover:bg-emerald-50 cursor-pointer"
                >
                  <Building2 className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span className="truncate">
                    طباعة الكيان كاملاً ({subFacilities.length} مبانٍ • {sites.length} أدوار)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => handlePrintBlueprint('isometric'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-violet-950 hover:bg-violet-50 cursor-pointer"
                >
                  <Box className="h-4 w-4 text-violet-700 shrink-0" />
                  <span className="truncate">
                    طباعة منظور أيزومتري 2.5D ({activeSubFacility?.name || 'المبنى'})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => handlePrintBlueprint('campus'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-black hover:bg-sky-50 cursor-pointer"
                >
                  <GitBranch className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>طباعة مخطط الربط بين المباني</span>
                </button>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => handlePrintBlueprint('entityMap'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-teal-950 hover:bg-teal-50 cursor-pointer"
                >
                  <MapIcon className="h-4 w-4 text-teal-700 shrink-0" />
                  <span>طباعة خريطة الكيان</span>
                </button>

                <button
                  type="button"
                  onClick={() => runMenuAction(() => void handlePrintHandoverForm('active'))}
                  className="flex w-full items-center gap-2 rounded-lg bg-teal-50/70 px-2.5 py-1.5 font-extrabold text-teal-950 hover:bg-teal-100/80 cursor-pointer"
                >
                  <ClipboardCheck className="h-4 w-4 text-teal-700 shrink-0" />
                  <span className="truncate">
                    طباعة نموذج تسليم الموقع ({activeSubFacility?.name || 'الحالي'})
                  </span>
                </button>

                {subFacilities.length > 1 && (
                  <button
                    type="button"
                    onClick={() => runMenuAction(() => void handlePrintHandoverForm('all'))}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-teal-900 hover:bg-teal-50 cursor-pointer"
                  >
                    <Building2 className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>طباعة نموذج تسليم لكل موقع ({subFacilities.length} صفحات)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => runMenuAction(() => setActivePage('siteHandover'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-50 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span>تعبئة نموذج التسليم بالمنصة + ختم رقمي...</span>
                </button>

                <div className="my-1 h-px bg-slate-200" />
                <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                  تصدير ملفات PDF سريعة
                </div>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => runMenuAction(() => void handleExportPdf('building'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-indigo-900 hover:bg-indigo-50 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="h-4 w-4 text-indigo-700 shrink-0" />
                  <span className="truncate">
                    {isExportingPdf
                      ? 'جارٍ التصدير...'
                      : `تصدير PDF للمبنى الحالي (${activeSubFacility?.name || 'المبنى'})`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => runMenuAction(() => void handleExportPdf('entity'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-rose-900 hover:bg-rose-50 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="h-4 w-4 text-rose-700 shrink-0" />
                  <span>
                    {isExportingPdf ? 'جارٍ التصدير...' : 'تصدير PDF للكيان كاملاً والكميات'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => runMenuAction(() => void handleExportIsometricPdf())}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-violet-900 hover:bg-violet-50 disabled:opacity-60 cursor-pointer"
                >
                  <Box className="h-4 w-4 text-violet-700 shrink-0" />
                  <span>تصدير منظور أيزومتري 2.5D (PDF)</span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => runMenuAction(() => void handleExportCampusPdf())}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-sky-900 hover:bg-sky-50 disabled:opacity-60 cursor-pointer"
                >
                  <GitBranch className="h-4 w-4 text-sky-700 shrink-0" />
                  <span>تصدير مخطط الربط بين المباني (PDF)</span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => runMenuAction(() => void handleExportEntityMapPdf())}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-60 cursor-pointer"
                >
                  <MapIcon className="h-4 w-4 text-teal-700 shrink-0" />
                  <span>تصدير خريطة الكيان (PDF)</span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => runMenuAction(() => void handleExportHandoverFormPdf('active'))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-emerald-950 hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
                >
                  <ClipboardCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span className="truncate">
                    تصدير نموذج تسليم ({activeSubFacility?.name || 'الموقع'}) PDF
                  </span>
                </button>

                {subFacilities.length > 1 && (
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={() => runMenuAction(() => void handleExportHandoverFormPdf('all'))}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-60 cursor-pointer"
                  >
                    <Building2 className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>تصدير PDF لكل موقع ({subFacilities.length} صفحات)</span>
                  </button>
                )}
              </ViewportSafeDropdown>
            )}
          </div>
        </nav>

        {/* Left Zone: Quick Back-to-Canvas Pill (when on sub-pages) + Clean Account Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {activePage !== 'canvas' && (
            <button
              type="button"
              onClick={() => startTransition(() => setActivePage('canvas'))}
              title="العودة السريعة إلى المخطط الهندسي للأدوار"
              className="hidden lg:flex items-center gap-1 whitespace-nowrap rounded-xl border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-extrabold text-sky-950 hover:bg-sky-700 hover:text-white cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>العودة للمخطط</span>
            </button>
          )}

          {currentUser && (
            <div className="relative flex items-center rounded-xl border border-slate-300/90 bg-white p-0.5 shadow-2xs">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'user'}
                onClick={() => toggleMenu('user')}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-bold text-slate-900 hover:bg-sky-50 cursor-pointer"
              >
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${isAdmin ? 'text-sky-700' : 'text-emerald-700'}`}
                />
                <span className="max-w-[90px] truncate">{currentUser.fullName}</span>
                <ChevronDown className="h-3 w-3 opacity-65" />
              </button>

              {openMenu === 'user' && (
                <ViewportSafeDropdown preferredAlign="left" className="w-56 p-1.5">
                  <div className="mb-1 rounded-lg bg-slate-50 px-2.5 py-2">
                    <div className="font-extrabold text-black">{currentUser.fullName}</div>
                    <div className="font-mono-tech text-[10px] font-bold text-sky-800">
                      @{currentUser.username} • {currentUser.roleDisplayName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => runMenuAction(() => setAdminPanelOpen(true))}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-sky-50 cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4 text-sky-700" />
                    <span>{isAdmin ? 'الإدارة والصلاحيات والكيانات' : 'عرض الكيانات المحفوظة'}</span>
                  </button>
                  <div className="my-1 h-px bg-slate-200" />
                  <button
                    type="button"
                    onClick={() => runMenuAction(() => void logoutUser())}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-rose-800 hover:bg-rose-50 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>تسجيل الخروج</span>
                  </button>
                </ViewportSafeDropdown>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Clean Canvas Context Bar — Building/Floor Switcher & Floor Menu (Right) | Drawing Tools & View Menu (Center) | Metrics & Scale (Left) */}
      {activePage === 'canvas' && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-1">
          {/* Cluster A: Site/Building & Floor Selectors + Clean Floor Operations Menu */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50/90 px-2 py-0.5 shrink-0">
            {subFacilities.length > 0 && (
              <>
                <div className="flex items-center gap-1">
                  <Building className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                  <select
                    aria-label="اختيار المرفق التابع"
                    value={activeSubFacility?.id ?? activeSubFacilityId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      startTransition(() => switchSubFacility(nextId));
                    }}
                    className="bg-transparent text-[11px] font-bold text-black focus:outline-none max-w-[115px] xl:max-w-[140px] cursor-pointer"
                  >
                    {subFacilities.map((sub) => (
                      <option key={sub.id} value={sub.id} className="bg-white text-black">
                        {sub.name} ({sub.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mx-0.5 h-4 w-px bg-slate-300" />
              </>
            )}

            <div className="flex items-center gap-1">
              <Layers className="h-3.5 w-3.5 text-sky-700 shrink-0" />
              <select
                aria-label="اختيار الدور"
                value={activeSite.id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  startTransition(() => switchSite(nextId));
                }}
                className="bg-transparent text-[11px] font-bold text-black focus:outline-none max-w-[100px] xl:max-w-[125px] cursor-pointer"
              >
                {facilitySites.map((site, idx) => (
                  <option key={site.id} value={site.id} className="bg-white text-black">
                    {lockedSiteIdSet.has(site.id) ? '🔒 ' : ''}[{getFloorShortBadge(site, idx)}]{' '}
                    {site.name} ({site.siteCode})
                  </option>
                ))}
              </select>
              {canEditFacility && (
                <button
                  type="button"
                  onClick={openNewFloorModal}
                  title="إضافة دور جديد للمبنى الحالي"
                  aria-label="إضافة دور جديد للمبنى الحالي"
                  className="flex h-5 w-5 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              )}
              {hasMultipleFloorsInBuilding && canDesignWorkspace && (
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={openMenu === 'floorOrder'}
                    onClick={() => toggleMenu('floorOrder')}
                    title="إعادة ترتيب أدوار المبنى (بدروم ← الدور الأرضي GF ← باقي الأدوار)"
                    aria-label="إعادة ترتيب الأدوار"
                    className={`flex h-5 items-center gap-0.5 rounded-md border px-1.5 text-[10px] font-bold transition cursor-pointer ${
                      openMenu === 'floorOrder'
                        ? 'border-sky-500 bg-sky-100 text-sky-950'
                        : 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
                    }`}
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    <span className="hidden 2xl:inline">ترتيب الأدوار</span>
                  </button>

                  {openMenu === 'floorOrder' && (
                    <ViewportSafeDropdown preferredAlign="right" className="w-76 p-2">
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1 text-[11px] font-extrabold text-sky-950">
                          <ArrowUpDown className="h-3.5 w-3.5 text-sky-700" />
                          <span>ترتيب أدوار المبنى</span>
                        </span>
                        <span className="font-mono-tech rounded bg-sky-100 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-900">
                          {facilitySites.length} أدوار
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const changed = sortBuildingFloorsArchitecturally(activeSubFacility?.id);
                          notifyStatus(
                            'ok',
                            changed
                              ? 'تم ترتيب الأدوار معمارياً تلقائياً (البدروم ← الأرضي GF ← باقي الأدوار)'
                              : 'الأدوار مرتبة بالفعل وفق التسلسل المعماري الصحيح'
                          );
                        }}
                        className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-100 transition cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                        <span>ترتيب تلقائي (بدروم ← أرضي GF ← علوي)</span>
                      </button>

                      <div className="mb-1 text-[9.5px] font-bold text-slate-600">
                        من الأعلى للأسفل (الدور الأول في المخطط بالأسفل):
                      </div>
                      <div className="max-h-52 space-y-1 overflow-y-auto">
                        {[...facilitySites].reverse().map((fl) => {
                          const flIdx = facilitySites.findIndex((s) => s.id === fl.id);
                          const isTop = flIdx === facilitySites.length - 1;
                          const isBottom = flIdx === 0;
                          const isCurrent = fl.id === activeSite.id;
                          const badge = getFloorShortBadge(fl, flIdx);
                          return (
                            <div
                              key={`quick-reord-${fl.id}`}
                              className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-1 ${
                                isCurrent
                                  ? 'border-sky-400 bg-sky-50/70 shadow-2xs'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => switchSite(fl.id)}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-right cursor-pointer"
                              >
                                <span className="font-mono-tech shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                                  {badge}
                                </span>
                                <span className="truncate text-[11px] font-bold text-black">
                                  {fl.name}
                                </span>
                                <span className="font-mono-tech shrink-0 text-[9px] font-semibold text-slate-500">
                                  #{fl.floorNumber ?? flIdx + 1}
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5">
                                {(() => {
                                  const isFlLocked = lockedSiteIds.includes(fl.id);
                                  return (
                                    <button
                                      type="button"
                                      title={
                                        isFlLocked
                                          ? `إلغاء قفل مخطط (${fl.name})`
                                          : `قفل مخطط (${fl.name}) لوحده`
                                      }
                                      onClick={() => togglePlanLocked(fl.id)}
                                      className={`rounded border p-1 cursor-pointer ${
                                        isFlLocked
                                          ? 'border-rose-400 bg-rose-600 text-white hover:bg-rose-700'
                                          : 'border-slate-300 bg-white text-slate-600 hover:bg-amber-50'
                                      }`}
                                    >
                                      {isFlLocked ? (
                                        <Lock className="h-3 w-3" />
                                      ) : (
                                        <Unlock className="h-3 w-3" />
                                      )}
                                    </button>
                                  );
                                })()}
                                <button
                                  type="button"
                                  disabled={isTop}
                                  title="نقل هذا الدور لطابق أعلى"
                                  onClick={() => {
                                    const ok = reorderFloor(fl.id, 'up', {
                                      renameDefaultFloorNames: renameDefaultFloorNamesOnReorder,
                                    });
                                    if (ok) {
                                      notifyStatus('ok', 'تم تحديث ترتيب الأدوار للأعلى بنجاح');
                                    }
                                  }}
                                  className="rounded border border-slate-300 bg-white p-1 text-slate-800 hover:bg-sky-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBottom}
                                  title="نقل هذا الدور لطابق أسفل"
                                  onClick={() => {
                                    const ok = reorderFloor(fl.id, 'down', {
                                      renameDefaultFloorNames: renameDefaultFloorNamesOnReorder,
                                    });
                                    if (ok) {
                                      notifyStatus('ok', 'تم تحديث ترتيب الأدوار للأسفل بنجاح');
                                    }
                                  }}
                                  className="rounded border border-slate-300 bg-white p-1 text-slate-800 hover:bg-sky-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </ViewportSafeDropdown>
                  )}
                </div>
              )}
              {(canEditFacility || canDeleteFacility || canDesignWorkspace) &&
                facilitySites.length > 1 && (
                  <button
                    type="button"
                    disabled={isPlanLocked}
                    onClick={() => openDeleteFloorModal(activeSite)}
                    title={isPlanLocked ? 'المخطط مقفل — ألغِ القفل لحذف الدور' : `حذف الدور الحالي (${activeSite.name})`}
                    aria-label={`حذف الدور الحالي (${activeSite.name})`}
                    className="flex h-5 w-5 items-center justify-center rounded-md border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
            </div>

            {canPasteToActiveFloor && copiedFloorSnapshot && !isPlanLocked && (
              <button
                type="button"
                onClick={handlePasteFloorClick}
                title={`لصق المخطط المنسوخ من "${
                  copiedFloorSnapshot.sourceBuildingName
                    ? `${copiedFloorSnapshot.sourceBuildingName} — `
                    : ''
                }${copiedFloorSnapshot.sourceName}" إلى "${
                  activeSubFacility ? `${activeSubFacility.name} — ` : ''
                }${activeSite.name}"`}
                className="mr-1 flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-700 px-2 py-0.5 text-[10.5px] font-bold text-white shadow-xs hover:bg-emerald-800 transition cursor-pointer"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>
                  {isCrossBuildingPaste && copiedFloorSnapshot.sourceBuildingName
                    ? `لصق مخطط (${copiedFloorSnapshot.sourceBuildingName})`
                    : 'لصق المخطط'}
                </span>
              </button>
            )}

            {(canEditFacility || canDeleteFacility || (hasMultipleFloorsOrBuildings && canDesignWorkspace)) && (
              <div className="relative mr-0.5">
                <button
                  type="button"
                  aria-expanded={openMenu === 'floorOps'}
                  onClick={() => toggleMenu('floorOps')}
                  title="إدارة المباني والأدوار ونسخ المخططات"
                  className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                    openMenu === 'floorOps'
                      ? 'bg-sky-100 text-sky-900'
                      : 'text-black hover:bg-slate-200/70'
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5 text-sky-700" />
                  <span>خيارات الموقع</span>
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </button>

                {openMenu === 'floorOps' && (
                  <ViewportSafeDropdown preferredAlign="right" className="w-76 p-1.5">
                    {isPlanLocked && (
                      <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[10.5px] font-bold text-rose-900">
                        <Lock className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                        <span>
                          مخطط «{activeSite.name}» مقفل فقط — يمكنك إضافة مبانٍ أو أدوار جديدة بحرية
                        </span>
                      </div>
                    )}
                    {canEditFacility && (
                      <>
                        <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                          إضافة المواقع والأدوار
                        </div>
                        <button
                          type="button"
                          onClick={() => runMenuAction(openNewSubModal)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-sky-50 cursor-pointer"
                        >
                          <Plus className="h-4 w-4 text-sky-700" />
                          <span>إضافة موقع / مبنى جديد...</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => runMenuAction(openNewFloorModal)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-sky-50 cursor-pointer"
                        >
                          <Plus className="h-4 w-4 text-emerald-700" />
                          <span>إضافة دور جديد للموقع الحالي...</span>
                        </button>
                      </>
                    )}

                    {hasMultipleFloorsInBuilding && canDesignWorkspace && (
                      <>
                        <div className="my-1 h-px bg-slate-200" />
                        <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2">
                          <div className="mb-1.5 flex items-center justify-between gap-1">
                            <span className="flex items-center gap-1 text-[10.5px] font-extrabold text-sky-950">
                              <ArrowUpDown className="h-3.5 w-3.5 text-sky-700" />
                              <span>إعادة ترتيب الأدوار (أعلى ↔ أسفل)</span>
                            </span>
                            <span className="font-mono-tech rounded bg-sky-100 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-900">
                              {facilitySites.length} أدوار
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const changed = sortBuildingFloorsArchitecturally(
                                activeSubFacility?.id
                              );
                              notifyStatus(
                                'ok',
                                changed
                                  ? 'تم ترتيب الأدوار معمارياً (بدروم ← أرضي GF ← علوي)'
                                  : 'الأدوار مرتبة بالفعل وفق التسلسل المعماري الصحيح'
                              );
                            }}
                            className="mb-1.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-400 bg-emerald-50 px-2 py-1 text-[10.5px] font-extrabold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                            <span>ترتيب تلقائي (بدروم ← أرضي GF ← علوي)</span>
                          </button>
                          <div className="max-h-44 space-y-1 overflow-y-auto">
                            {[...facilitySites].reverse().map((fl) => {
                              const flIdx = facilitySites.findIndex((s) => s.id === fl.id);
                              const isTop = flIdx === facilitySites.length - 1;
                              const isBottom = flIdx === 0;
                              const isCurrent = fl.id === activeSite.id;
                              const isFlLocked = lockedSiteIds.includes(fl.id);
                              const badge = getFloorShortBadge(fl, flIdx);
                              return (
                                <div
                                  key={`reord-${fl.id}`}
                                  className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-1 ${
                                    isCurrent
                                      ? 'border-sky-400 bg-white shadow-2xs'
                                      : 'border-slate-200 bg-white/80'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => switchSite(fl.id)}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 text-right cursor-pointer"
                                  >
                                    <span className="font-mono-tech shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                                      {badge}
                                    </span>
                                    <span className="truncate text-[11px] font-bold text-black">
                                      {fl.name}
                                    </span>
                                  </button>
                                  <div className="flex shrink-0 items-center gap-0.5">
                                    <button
                                      type="button"
                                      title={
                                        isFlLocked
                                          ? `إلغاء قفل مخطط (${fl.name})`
                                          : `قفل مخطط (${fl.name}) لوحده`
                                      }
                                      onClick={() => togglePlanLocked(fl.id)}
                                      className={`rounded border p-1 cursor-pointer ${
                                        isFlLocked
                                          ? 'border-rose-400 bg-rose-600 text-white hover:bg-rose-700'
                                          : 'border-slate-300 bg-white text-slate-600 hover:bg-amber-50'
                                      }`}
                                    >
                                      {isFlLocked ? (
                                        <Lock className="h-3 w-3" />
                                      ) : (
                                        <Unlock className="h-3 w-3" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isTop}
                                      title="نقل هذا الدور لطابق أعلى"
                                      onClick={() => {
                                        const ok = reorderFloor(fl.id, 'up', {
                                          renameDefaultFloorNames: renameDefaultFloorNamesOnReorder,
                                        });
                                        if (ok) {
                                          notifyStatus('ok', 'تم تحديث ترتيب الأدوار للأعلى بنجاح');
                                        }
                                      }}
                                      className="rounded border border-slate-300 bg-white p-1 text-slate-800 hover:bg-sky-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBottom}
                                      title="نقل هذا الدور لطابق أسفل"
                                      onClick={() => {
                                        const ok = reorderFloor(fl.id, 'down', {
                                          renameDefaultFloorNames: renameDefaultFloorNamesOnReorder,
                                        });
                                        if (ok) {
                                          notifyStatus('ok', 'تم تحديث ترتيب الأدوار للأسفل بنجاح');
                                        }
                                      }}
                                      className="rounded border border-slate-300 bg-white p-1 text-slate-800 hover:bg-sky-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </button>
                                    {(canEditFacility || canDeleteFacility || canDesignWorkspace) &&
                                      facilitySites.length > 1 && (
                                        <button
                                          type="button"
                                          disabled={isFlLocked}
                                          title={
                                            isFlLocked
                                              ? `مخطط (${fl.name}) مقفل — ألغِ قفله للحذف`
                                              : `حذف الدور (${fl.name})`
                                          }
                                          aria-label={`حذف الدور ${fl.name}`}
                                          onClick={() =>
                                            runMenuAction(() => openDeleteFloorModal(fl))
                                          }
                                          className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <label className="mt-1.5 flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={renameDefaultFloorNamesOnReorder}
                              onChange={(e) => setRenameDefaultFloorNamesOnReorder(e.target.checked)}
                              className="h-3 w-3 accent-sky-700"
                            />
                            <span>تحديث مسميات الأدوار الافتراضية تلقائياً</span>
                          </label>
                        </div>
                      </>
                    )}

                    {hasMultipleFloorsOrBuildings && canDesignWorkspace && !isPlanLocked && (
                      <>
                        <div className="my-1 h-px bg-slate-200" />
                        <div className="px-2.5 py-1 text-[10px] font-extrabold text-neutral-500">
                          نسخ ولصق المخطط بين الأدوار والمباني
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            runMenuAction(() => {
                              alignBuildingFloorsCenter();
                              notifyStatus(
                                'ok',
                                'تم توحيد نقطة الوسط لجميع الطوابق وتحديث مسارات الربط الرأسي بين الأدوار'
                              );
                            })
                          }
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-indigo-950 hover:bg-indigo-50 cursor-pointer"
                        >
                          <Layers className="h-4 w-4 text-indigo-700" />
                          <span>توحيد نقطة الوسط لجميع الطوابق</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => runMenuAction(handleCopyFloorClick)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-sky-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Copy className="h-4 w-4 text-sky-700" />
                            <span>نسخ مخطط هذا الدور</span>
                          </span>
                          {isActiveFloorCopied && (
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[9.5px] text-sky-900">
                              منسوخ
                            </span>
                          )}
                        </button>
                        {canPasteToActiveFloor && copiedFloorSnapshot && (
                          <button
                            type="button"
                            onClick={() => runMenuAction(handlePasteFloorClick)}
                            className="flex w-full items-center gap-2 rounded-lg bg-emerald-50/80 px-2.5 py-2 font-bold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
                          >
                            <ClipboardPaste className="h-4 w-4 text-emerald-700 shrink-0" />
                            <span className="truncate">
                              لصق مخطط ({copiedFloorSnapshot.sourceBuildingName ? `${copiedFloorSnapshot.sourceBuildingName} / ` : ''}
                              {copiedFloorSnapshot.sourceName}) هنا
                            </span>
                          </button>
                        )}
                        {nextSiblingFloor && (() => {
                          const isNextLocked = lockedSiteIds.includes(nextSiblingFloor.id);
                          return (
                            <button
                              type="button"
                              disabled={isNextLocked}
                              title={
                                isNextLocked
                                  ? `الدور التالي (${nextSiblingFloor.name}) مقفل — ألغِ قفله للاستنساخ إليه`
                                  : `استنساخ للدور التالي (${nextSiblingFloor.name})`
                              }
                              onClick={() => runMenuAction(handleCloneToNextClick)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-black hover:bg-sky-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                            >
                              <CopyPlus className="h-4 w-4 text-indigo-700" />
                              <span>
                                {isNextLocked
                                  ? `🔒 الدور التالي (${nextSiblingFloor.name}) مقفل`
                                  : `استنساخ للدور التالي (${nextSiblingFloor.name})`}
                              </span>
                            </button>
                          );
                        })()}
                        {otherBuildingFloors.length > 0 && (
                          <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50/80 p-1.5">
                            <div className="mb-1 px-1 text-[10px] font-bold text-indigo-950">
                              نسخ ولصق مباشر إلى مبنى آخر:
                            </div>
                            <div className="max-h-36 space-y-0.5 overflow-y-auto">
                              {otherBuildingFloors.map((targetFlr) => {
                                const targetSub = targetFlr.subFacilityId
                                  ? subFacilityById.get(targetFlr.subFacilityId)
                                  : undefined;
                                const isTargetLocked = lockedSiteIdSet.has(targetFlr.id);
                                return (
                                  <button
                                    key={targetFlr.id}
                                    type="button"
                                    disabled={isTargetLocked}
                                    onClick={() =>
                                      runMenuAction(() => handleCloneToBuildingFloorClick(targetFlr))
                                    }
                                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[11px] font-bold text-black hover:bg-indigo-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                                  >
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      <Building className="h-3.5 w-3.5 text-indigo-700 shrink-0" />
                                      <span className="truncate">
                                        {isTargetLocked ? '🔒 ' : ''}
                                        {targetSub ? `${targetSub.name} — ` : ''}
                                        {targetFlr.name}
                                      </span>
                                    </span>
                                    <span className="font-mono-tech shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-900">
                                      {isTargetLocked ? 'مقفل' : 'لصق'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {(canDeleteFacility || canDesignWorkspace || canEditFacility) &&
                      (facilitySites.length > 1 || (subFacilities.length > 1 && activeSubFacility)) && (
                      <>
                        <div className="my-1 h-px bg-slate-200" />
                        {facilitySites.length > 1 && (
                          <button
                            type="button"
                            disabled={isPlanLocked}
                            onClick={() => runMenuAction(() => openDeleteFloorModal(activeSite))}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>
                              {isPlanLocked
                                ? `الدور الحالي (${activeSite.name}) مقفل`
                                : `حذف الدور الحالي (${activeSite.name})`}
                            </span>
                          </button>
                        )}
                        {subFacilities.length > 1 && activeSubFacility && (() => {
                          const hasLockedInBld = facilitySites.some((fl) =>
                            lockedSiteIds.includes(fl.id)
                          );
                          return (
                            <button
                              type="button"
                              disabled={hasLockedInBld}
                              title={
                                hasLockedInBld
                                  ? 'يحتوي هذا المبنى على مخطط مقفل — ألغِ قفله قبل حذف المبنى'
                                  : `حذف المبنى (${activeSubFacility.name})`
                              }
                              onClick={() =>
                                runMenuAction(() => {
                                  const ok = window.confirm(
                                    `هل أنت متأكد من حذف المبنى "${activeSubFacility.name}" وجميع أدواره؟`
                                  );
                                  if (ok) {
                                    deleteSubFacility(activeSubFacility.id);
                                    notifyStatus('ok', `تم حذف المبنى "${activeSubFacility.name}" بنجاح`);
                                  }
                                })
                              }
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span>
                                {hasLockedInBld
                                  ? `المبنى (${activeSubFacility.name}) به مخطط مقفل`
                                  : `حذف المبنى (${activeSubFacility.name})`}
                              </span>
                            </button>
                          );
                        })()}
                      </>
                    )}
                  </ViewportSafeDropdown>
                )}
              </div>
            )}
          </div>

          {/* Cluster B: Engineering Drawing Tools + Undo/Redo/Snap + Unified View/Layers Menu */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 rounded-xl border border-slate-300 bg-slate-100 p-0.5">
              {toolItems.map((tool) => {
                const active = floorplanViewMode === '2d' && toolMode === tool.mode;
                const lockedOut = isPlanLocked && tool.mode !== 'select';
                return (
                  <button
                    key={tool.mode}
                    type="button"
                    disabled={lockedOut}
                    title={
                      lockedOut
                        ? 'المخطط مقفل — ألغِ القفل لاستخدام أدوات الرسم والتعديل'
                        : tool.title
                    }
                    onClick={() => {
                      if (lockedOut) return;
                      if (floorplanViewMode !== '2d') setFloorplanViewMode('2d');
                      setToolMode(tool.mode);
                    }}
                    className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-bold transition disabled:opacity-35 disabled:pointer-events-none cursor-pointer ${
                      active ? 'bg-sky-700 text-white shadow-xs' : 'text-black hover:bg-white'
                    }`}
                  >
                    {tool.icon}
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                startTransition(() =>
                  setFloorplanViewMode(floorplanViewMode === 'iso25d' ? '2d' : 'iso25d')
                )
              }
              title="تحويل المخطط الهندسي للمبنى وطوابقه إلى مبنى ثلاثي الأبعاد أيزومتري (Isometric 2.5D)"
              className={`flex items-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1 text-[11px] font-extrabold cursor-pointer ${
                floorplanViewMode === 'iso25d'
                  ? 'border-indigo-700 bg-indigo-700 text-white shadow-xs'
                  : 'border-indigo-300 bg-indigo-50 text-indigo-950 hover:bg-indigo-100'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>{floorplanViewMode === 'iso25d' ? '2.5D ✓' : '2.5D'}</span>
            </button>

            <div className="flex items-center gap-0.5 rounded-xl border border-slate-300 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={undo}
                disabled={pastCount === 0 || isPlanLocked}
                title={isPlanLocked ? 'المخطط مقفل' : 'تراجع (Ctrl+Z)'}
                aria-label="تراجع"
                className="flex items-center justify-center rounded-lg p-1.5 text-black hover:bg-slate-200/70 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={futureCount === 0 || isPlanLocked}
                title={isPlanLocked ? 'المخطط مقفل' : 'إعادة (Ctrl+Shift+Z)'}
                aria-label="إعادة"
                className="flex items-center justify-center rounded-lg p-1.5 text-black hover:bg-slate-200/70 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>

              <div className="mx-0.5 h-4 w-px bg-slate-300" />
              <button
                type="button"
                onClick={toggleSnapToGrid}
                title={snapToGrid ? 'المحاذاة للشبكة مفعّلة' : 'المحاذاة للشبكة معطّلة'}
                className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  snapToGrid ? 'bg-sky-100 text-sky-900' : 'text-black hover:bg-slate-200/70'
                }`}
              >
                <Magnet className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">محاذاة</span>
              </button>

              <div className="mx-0.5 h-4 w-px bg-slate-300" />
              <button
                type="button"
                onClick={() => setAllMeasurementsVisible(!areAnyMeasurementsVisible)}
                title="إظهار أو إخفاء جميع الأطوال والمقاسات دفعة واحدة (أطوال الكابلات، أبعاد الغرف، أطوال الجدران، ومقياس الرسم)"
                className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  areAnyMeasurementsVisible
                    ? 'bg-emerald-100 text-emerald-950'
                    : 'text-black hover:bg-slate-200/70'
                }`}
              >
                <Ruler className="h-3.5 w-3.5 text-emerald-700" />
                <span className="hidden 2xl:inline">المقاسات</span>
              </button>

              <div className="mx-0.5 h-4 w-px bg-slate-300" />

              {/* Unified Layers, Background Plan & Panels Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={openMenu === 'view'}
                  onClick={() => toggleMenu('view')}
                  title="إعدادات العرض والطبقات والألواح الجانبية"
                  className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                    openMenu === 'view' ? 'bg-sky-100 text-sky-900' : 'text-black hover:bg-white'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5 text-sky-700" />
                  <span>الطبقات</span>
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </button>

                {openMenu === 'view' && (
                  <ViewportSafeDropdown preferredAlign="left" className="w-72 p-2">
                    <div className="mb-1 flex items-center justify-between px-2 py-0.5">
                      <span className="text-[10px] font-extrabold text-neutral-500">
                        إظهار / إخفاء الأطوال والمقاسات والطبقات
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setAllMeasurementsVisible(true)}
                          className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold transition cursor-pointer ${
                            areAllMeasurementsVisible
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-100 text-black hover:bg-emerald-50'
                          }`}
                        >
                          إظهار الكل
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllMeasurementsVisible(false)}
                          className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold transition cursor-pointer ${
                            !areAnyMeasurementsVisible
                              ? 'bg-rose-100 text-rose-900'
                              : 'bg-slate-100 text-black hover:bg-rose-50'
                          }`}
                        >
                          إخفاء الكل
                        </button>
                      </div>
                    </div>
                    {layerItems.map((item) => {
                      const rawVal = layers[item.key];
                      const enabled =
                        item.key === 'showRoomDimensions' ||
                        item.key === 'showScaleHud' ||
                        item.key === 'showSiteLegend'
                          ? (rawVal ?? true)
                          : Boolean(rawVal);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleLayer(item.key)}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-semibold text-black hover:bg-slate-100 transition cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            {item.icon}
                            {item.label}
                          </span>
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              enabled ? 'bg-emerald-600' : 'bg-slate-300'
                            }`}
                          />
                        </button>
                      );
                    })}

                    <div className="my-1.5 h-px bg-slate-200" />
                    <div className="mb-1 px-2 py-0.5 text-[10px] font-extrabold text-neutral-500">
                      خلفية المخطط والألواح الجانبية
                    </div>
                    <button
                      type="button"
                      disabled={isPlanLocked}
                      onClick={() => runMenuAction(() => fileInputRef.current?.click())}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-bold text-black hover:bg-sky-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      <ImageIcon className="h-4 w-4 text-sky-700" />
                      <span>رفع / تغيير صورة المخطط المعماري...</span>
                    </button>
                    <button
                      type="button"
                      onClick={togglePaletteSidebar}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-semibold text-black hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <PanelRight className="h-4 w-4 text-sky-700" />
                        <span>قائمة المكونات والمكتبات</span>
                      </span>
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          showPaletteSidebar ? 'bg-sky-600' : 'bg-slate-300'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={togglePropertiesSidebar}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-semibold text-black hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <PanelLeft className="h-4 w-4 text-sky-700" />
                        <span>لوحة الخصائص الجانبية</span>
                      </span>
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          showPropertiesSidebar ? 'bg-sky-600' : 'bg-slate-300'
                        }`}
                      />
                    </button>
                  </ViewportSafeDropdown>
                )}
              </div>
            </div>
          </div>

          {/* Cluster C: Compact Floor Metrics & Calibration Scale */}
          <div className="hidden xl:flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10.5px] font-bold text-neutral-800 shrink-0">
            <span className="whitespace-nowrap">{activeSite.rooms.length} مساحات</span>
            <span>•</span>
            <span className="whitespace-nowrap">{activeSite.elements.length} أجهزة</span>
            <span>•</span>
            <span className="whitespace-nowrap">{activeSite.cables.length} كابلات</span>
            {(layers.showScaleHud ?? true) && (
              <>
                <div className="mx-0.5 h-3.5 w-px bg-slate-300" />
                <button
                  type="button"
                  onClick={() => setToolMode('calibrate')}
                  title="اضغط لمعايرة مقياس الرسم"
                  className="flex items-center gap-1 whitespace-nowrap rounded px-1 py-0.5 text-black hover:bg-sky-50 hover:text-sky-800 transition cursor-pointer"
                >
                  <Ruler className="h-3.5 w-3.5 text-sky-700" />
                  <span className="font-mono-tech font-extrabold">
                    1m = {formatDecimal(activeSite.pixelsPerMeter, 1)}px
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Non-Blocking Save / Export Confirmation Toast */}
      {statusToast && (
        <div
          dir="rtl"
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl border px-4 py-2 text-xs font-bold shadow-lg ${
            statusToast.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {statusToast.text}
        </div>
      )}

      {/* Add Extra Floor Modal */}
      {pendingDeleteFloor && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-300 bg-white p-5 shadow-2xl text-black">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-extrabold text-black">
                  تأكيد حذف الدور «{pendingDeleteFloor.name}»
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-neutral-700">
                  {pendingDeleteFloor.rooms.length > 0 ||
                  pendingDeleteFloor.elements.length > 0 ||
                  pendingDeleteFloor.cables.length > 0 ? (
                    <>
                      يحتوي هذا الدور على{' '}
                      <span className="font-bold text-rose-800">
                        {pendingDeleteFloor.rooms.length} غرفة و{' '}
                        {pendingDeleteFloor.elements.length} عنصر شبكة و{' '}
                        {pendingDeleteFloor.cables.length} كيبل
                      </span>
                      . سيتم حذف الدور وتنظيف أي وصلات مرتبطة به وإعادة ترقيم بقية الأدوار تلقائياً.
                    </>
                  ) : (
                    'هذا الدور فارغ حالياً — يمكنك حذفه بأمان وإعادة ترقيم بقية الأدوار تلقائياً.'
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeToolbarLocalModals}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingDeleteFloor;
                  closeToolbarLocalModals();
                  const deleted = deleteSite(target.id);
                  if (deleted) {
                    notifyStatus('ok', `تم حذف الدور «${target.name}» بنجاح`);
                  } else {
                    notifyStatus('err', 'لا يمكن حذف الدور الوحيد في المبنى');
                  }
                }}
                className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>تأكيد حذف الدور</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewSiteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateFloor}
            className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl text-black"
          >
            <h3 className="text-base font-bold text-black">إضافة دور جديد للمرفق</h3>
            <p className="mt-1 text-xs text-neutral-800">
              {facility.organizationName} — {activeSubFacility?.name ?? facility.facilityName}
            </p>

            {/* Quick Architectural Floor Presets */}
            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-bold text-slate-700">
                اختيار سريع (يُرتَّب تلقائياً في المخطط: بدروم ← أرضي GF ← باقي الأدوار):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FLOOR_QUICK_PRESETS.map((preset) => {
                  const bldPrefix = (
                    activeSubFacility?.code ||
                    facility.siteCode ||
                    'B1'
                  ).toUpperCase();
                  const isPicked = newSiteName.trim() === preset.name;
                  return (
                    <button
                      key={preset.codeSuffix}
                      type="button"
                      onClick={() => {
                        setNewSiteName(preset.name);
                        setNewSiteCode(`${bldPrefix}-${preset.codeSuffix}`);
                        setNewSiteCodeManual(false);
                      }}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                        isPicked
                          ? 'border-sky-700 bg-sky-700 text-white'
                          : preset.category === 'basement'
                          ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                          : preset.category === 'ground'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                          : 'border-slate-300 bg-slate-50 text-black hover:bg-sky-50'
                      }`}
                    >
                      <span className="font-mono-tech ml-1 text-[10px] opacity-80">
                        {preset.badge}
                      </span>
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3.5 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-black">اسم الدور</label>
                <input
                  type="text"
                  required
                  value={newSiteName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewSiteName(val);
                    if (!newSiteCodeManual) {
                      const bldPrefix = (
                        activeSubFacility?.code ||
                        facility.siteCode ||
                        'B1'
                      ).toUpperCase();
                      const suffix = suggestFloorCodeSuffix(val, facilitySites.length);
                      setNewSiteCode(`${bldPrefix}-${suffix}`);
                    }
                  }}
                  placeholder="مثال: البدروم / الدور الأرضي / الدور الثالث"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-black placeholder:text-neutral-500 focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">
                  رمز الدور المختصر
                </label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  value={newSiteCode}
                  onChange={(e) => {
                    setNewSiteCodeManual(true);
                    setNewSiteCode(e.target.value.toUpperCase());
                  }}
                  placeholder={`${activeSubFacility?.code ?? facility.siteCode}-GF`}
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>

              {/* Live Architectural Ordering Preview */}
              {newSiteName.trim() && (() => {
                const previewFloors = sortFloorsArchitecturally([
                  ...facilitySites.map((fl) => ({
                    id: fl.id,
                    name: fl.name,
                    siteCode: fl.siteCode,
                    floorNumber: fl.floorNumber,
                    isNew: false,
                  })),
                  {
                    id: '__preview_new__',
                    name: newSiteName.trim(),
                    siteCode: newSiteCode.trim(),
                    floorNumber: facilitySites.length + 1,
                    isNew: true,
                  },
                ]);
                return (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-[11px]">
                    <div className="mb-1 font-extrabold text-sky-950">
                      الترتيب التلقائي في المخطط بعد الإضافة:
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {previewFloors.map((pf, pIdx) => (
                        <React.Fragment key={pf.id}>
                          {pIdx > 0 && <span className="text-slate-400">←</span>}
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-bold ${
                              pf.isNew
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'border border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            <span className="font-mono-tech ml-1 text-[9.5px] opacity-85">
                              {getFloorShortBadge(pf, pIdx)}
                            </span>
                            {pf.name}
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-black cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSiteUseSample}
                  onChange={(e) => setNewSiteUseSample(e.target.checked)}
                  className="accent-sky-700"
                />
                <span>إرفاق المخطط المعماري التوضيحي كخلفية مبدئية</span>
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeToolbarLocalModals}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
              >
                إضافة وترتيب الدور
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Extra Affiliated Sub-Facility Modal */}
      {showNewSubModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateSubFacility}
            className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl text-black"
          >
            <h3 className="text-base font-bold text-black">إضافة موقع / مرفق تابع للكيان</h3>
            <p className="mt-1 text-xs text-neutral-800">
              الكيان: {facility.organizationName} — {facility.facilityName}
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-black">
                  اسم الموقع / المبنى
                </label>
                <input
                  type="text"
                  required
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="مثال: مبنى المالية / مركز البيانات"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-500 focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">رمز الموقع</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={newSubCode}
                    onChange={(e) => setNewSubCode(e.target.value.toUpperCase())}
                    className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">عدد الأدوار</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={newSubFloorsCount}
                    onChange={(e) => {
                      const n = parseLocaleNumber(e.target.value);
                      setNewSubFloorsCount(Number.isFinite(n) ? Math.max(1, Math.round(n)) : 1);
                    }}
                    className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Building Facade Geometry Choice (مستقيم أو واجهة بها زاوية) */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-black">شكل واجهة المبنى عند البناء</span>
                  {newSubFacadeShape !== 'rectangular' && (
                    <span className="font-mono-tech rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                      {formatDecimal(
                        analyzeAngledFacade(newSubWidthM, newSubHeightM, {
                          shape: newSubFacadeShape,
                          facadeSide: newSubFacadeSide,
                          corner: newSubFacadeCorner,
                          cutWidthMeters: newSubCutWidthM,
                          cutDepthMeters: newSubCutDepthM,
                        }).netAreaM2,
                        1
                      )}{' '}
                      م²
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNewSubFacadeShape('rectangular')}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-extrabold cursor-pointer ${
                      newSubFacadeShape === 'rectangular'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                    }`}
                  >
                    واجهة مستقيمة (قياسي)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (newSubFacadeShape === 'rectangular') {
                        setNewSubFacadeShape('corner_chamfer');
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-extrabold cursor-pointer ${
                      newSubFacadeShape !== 'rectangular'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    }`}
                  >
                    ◿ مبنى بواجهة بها زاوية
                  </button>
                </div>

                {newSubFacadeShape !== 'rectangular' && (
                  <div className="space-y-2 border-t border-amber-200 pt-2">
                    <div className="grid grid-cols-2 gap-1">
                      {ANGLED_FACADE_SHAPES.map((sk) => (
                        <button
                          key={sk}
                          type="button"
                          onClick={() => setNewSubFacadeShape(sk)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                            newSubFacadeShape === sk
                              ? 'border-sky-700 bg-sky-700 text-white'
                              : 'border-slate-300 bg-white text-black hover:border-sky-500'
                          }`}
                        >
                          {BUILDING_FACADE_SHAPE_META[sk].shortLabelAr}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-[11px] font-bold text-slate-800">
                        <span>عرض المبنى (م)</span>
                        <input
                          type="number"
                          min={4}
                          max={300}
                          step={0.5}
                          value={newSubWidthM}
                          onChange={(e) =>
                            setNewSubWidthM(Math.max(4, Math.min(300, Number(e.target.value) || 30)))
                          }
                          className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                        />
                      </label>
                      <label className="block text-[11px] font-bold text-slate-800">
                        <span>طول المبنى (م)</span>
                        <input
                          type="number"
                          min={4}
                          max={300}
                          step={0.5}
                          value={newSubHeightM}
                          onChange={(e) =>
                            setNewSubHeightM(Math.max(4, Math.min(300, Number(e.target.value) || 18)))
                          }
                          className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                        />
                      </label>
                      <label className="block text-[11px] font-bold text-slate-800">
                        <span>جهة الواجهة</span>
                        <select
                          value={newSubFacadeSide}
                          onChange={(e) => setNewSubFacadeSide(e.target.value as BuildingFacadeSide)}
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold"
                        >
                          {(Object.keys(BUILDING_FACADE_SIDE_LABELS) as BuildingFacadeSide[]).map(
                            (side) => (
                              <option key={side} value={side}>
                                {BUILDING_FACADE_SIDE_LABELS[side]}
                              </option>
                            )
                          )}
                        </select>
                      </label>
                      {newSubFacadeShape === 'corner_chamfer' ||
                      newSubFacadeShape === 'slanted_facade' ? (
                        <label className="block text-[11px] font-bold text-slate-800">
                          <span>موقع الزاوية</span>
                          <select
                            value={newSubFacadeCorner}
                            onChange={(e) =>
                              setNewSubFacadeCorner(e.target.value as BuildingFacadeCorner)
                            }
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold"
                          >
                            {(
                              Object.keys(BUILDING_FACADE_CORNER_LABELS) as BuildingFacadeCorner[]
                            ).map((c) => (
                              <option key={c} value={c}>
                                {BUILDING_FACADE_CORNER_LABELS[c]}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <label className="block text-[11px] font-bold text-slate-800">
                          <span>عمق الزاوية (م)</span>
                          <input
                            type="number"
                            min={1}
                            max={150}
                            step={0.5}
                            value={newSubCutDepthM}
                            onChange={(e) =>
                              setNewSubCutDepthM(Math.max(1, Math.min(150, Number(e.target.value) || 6)))
                            }
                            className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                          />
                        </label>
                      )}
                      {(newSubFacadeShape === 'corner_chamfer' ||
                        newSubFacadeShape === 'double_chamfer') && (
                        <label className="block text-[11px] font-bold text-slate-800">
                          <span>عرض الزاوية (م)</span>
                          <input
                            type="number"
                            min={1}
                            max={150}
                            step={0.5}
                            value={newSubCutWidthM}
                            onChange={(e) =>
                              setNewSubCutWidthM(Math.max(1, Math.min(150, Number(e.target.value) || 6)))
                            }
                            className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                          />
                        </label>
                      )}
                      {(newSubFacadeShape === 'corner_chamfer' ||
                        newSubFacadeShape === 'slanted_facade') && (
                        <label className="block text-[11px] font-bold text-slate-800">
                          <span>عمق الزاوية (م)</span>
                          <input
                            type="number"
                            min={1}
                            max={150}
                            step={0.5}
                            value={newSubCutDepthM}
                            onChange={(e) =>
                              setNewSubCutDepthM(Math.max(1, Math.min(150, Number(e.target.value) || 6)))
                            }
                            className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeToolbarLocalModals}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
              >
                إضافة الموقع
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Overwrite Confirmation Modal when Target Floor Already Contains Engineering Elements */}
      {pendingFloorCloneModal && (() => {
        const targetBuildingName =
          subFacilities.find((sf) => sf.id === pendingFloorCloneModal.targetFloor.subFacilityId)?.name ??
          activeSubFacility?.name ??
          facility.facilityName;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl text-black">
              <h3 className="text-base font-bold text-black">تأكيد استبدال مخطط الدور</h3>
              <p className="mt-2 text-xs leading-relaxed text-neutral-800">
                يحتوي <span className="font-bold text-black">{pendingFloorCloneModal.targetFloor.name}</span>{' '}
                في <span className="font-bold text-black">{targetBuildingName}</span>{' '}
                على رسم هندسي حالي ({pendingFloorCloneModal.targetFloor.rooms.length} مساحات،{' '}
                {pendingFloorCloneModal.targetFloor.elements.length} أجهزة،{' '}
                {pendingFloorCloneModal.targetFloor.cables.length} كابلات).
              </p>
              <p className="mt-1.5 text-xs text-neutral-700">
                هل تريد استبداله بنسخة مطابقة من مخطط{' '}
                <span className="font-bold text-sky-800">{pendingFloorCloneModal.sourceName}</span>؟
                (يمكنك دائماً التراجع باستخدام زر تراجع أو Ctrl+Z).
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeToolbarLocalModals}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const modal = pendingFloorCloneModal;
                    closeToolbarLocalModals();
                    if (modal.mode === 'cloneNext' || modal.mode === 'cloneToBuildingFloor') {
                      executeCloneToTargetFloor(modal.sourceName, modal.targetFloor);
                    } else {
                      executePasteCopiedFloor(
                        modal.sourceName,
                        `${targetBuildingName} — ${modal.targetFloor.name}`
                      );
                    }
                  }}
                  className="rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  استنساخ ولصق المخطط
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </header>
  );
});
