import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Box,
  Building,
  Building2,
  Cable,
  CheckSquare,
  ChevronsUp,
  ClipboardCheck,
  Compass,
  Eye,
  FileDown,
  GitBranch,
  GripHorizontal,
  Layers,
  ListOrdered,
  Map as MapIcon,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { usePlannerStore } from '../store/usePlannerStore';
import {
  BlueprintIsometricPrintConfig,
  BlueprintIsometricScope,
  BlueprintPrintJobConfig,
  BlueprintPrintProjection,
  BlueprintPrintScope,
  BlueprintSortMode,
  SiteFloorPlan,
} from '../types/network';
import { formatDecimal } from '../utils/numberFormat';
import {
  drawIsometricBlueprintIntoBox,
  resolveIsometricPrintConfig,
} from '../utils/isometricCanvasDraw';
import {
  BLUEPRINT_PRINT_SCOPE_OPTIONS,
  BLUEPRINT_SORT_MODE_OPTIONS,
  computeFloorPrintMetrics,
  exportProjectToPdf,
  hasFloorContent,
  sortAndFilterBlueprints,
} from '../utils/projectExport';
import {
  createDefaultSiteHandoverForm,
  createPerSiteHandoverForms,
  exportMultipleSiteHandoverPdf,
  exportSiteHandoverPdf,
  printMultipleSiteHandoverSheets,
  printSiteHandoverSheet,
} from '../utils/siteHandover';

export const PrintOptionsModal: React.FC = () => {
  const isOpen = usePlannerStore((s) => s.isPrintModalOpen);
  const setPrintModalOpen = usePlannerStore((s) => s.setPrintModalOpen);
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const activeEntityId = usePlannerStore((s) => s.activeEntityId);
  const currentUser = usePlannerStore((s) => s.currentUser);
  const printJobConfig = usePlannerStore((s) => s.printJobConfig);
  const setPrintJobConfig = usePlannerStore((s) => s.setPrintJobConfig);

  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const activeSubFacilityId = usePlannerStore((s) => s.activeSubFacilityId);
  const layers = usePlannerStore((s) => s.layers);

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];
  const defaultBuildingId =
    printJobConfig.targetBuildingId ||
    activeSite?.subFacilityId ||
    activeSubFacilityId ||
    subFacilities[0]?.id ||
    '';

  const [scope, setScope] = useState<BlueprintPrintScope>(printJobConfig.scope || 'building');
  const [targetBuildingId, setTargetBuildingId] = useState<string>(defaultBuildingId);
  const [entityBuildingFilterId, setEntityBuildingFilterId] = useState<string>('all');
  const [sortMode, setSortMode] = useState<BlueprintSortMode>(
    printJobConfig.sortMode || 'building_floor_asc'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [skipEmptyFloors, setSkipEmptyFloors] = useState<boolean>(
    printJobConfig.skipEmptyFloors ?? true
  );
  const [includeCampusDiagram, setIncludeCampusDiagram] = useState<boolean>(
    printJobConfig.includeCampusDiagram ?? false
  );
  const [includeEntityMap, setIncludeEntityMap] = useState<boolean>(
    printJobConfig.includeEntityMap ?? false
  );
  const [printProjection, setPrintProjection] = useState<BlueprintPrintProjection>(
    printJobConfig.printProjection ?? '2d'
  );
  const [includeIsometricView, setIncludeIsometricView] = useState<boolean>(
    printJobConfig.includeIsometricView ?? false
  );
  const [isoConfig, setIsoConfig] = useState<BlueprintIsometricPrintConfig>(() =>
    resolveIsometricPrintConfig(printJobConfig.isometricConfig)
  );
  const isoPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [campusPlacement, setCampusPlacement] = useState<'first' | 'last'>(
    printJobConfig.campusPlacement ?? 'first'
  );
  const [includeBomTable, setIncludeBomTable] = useState<boolean>(
    printJobConfig.includeBomTable ?? true
  );
  const [includeEntitySummaryCover, setIncludeEntitySummaryCover] = useState<boolean>(
    printJobConfig.includeEntitySummaryCover ?? false
  );
  const [showFloorKpiBar, setShowFloorKpiBar] = useState<boolean>(
    printJobConfig.showFloorKpiBar ?? true
  );
  const [customOrderedIds, setCustomOrderedIds] = useState<string[]>([]);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { windowRef, windowStyle, dragHandleProps, isMoved, resetPosition } = useDraggableWindow({
    padding: 12,
    storageKey: 'netplan-modal-pos-print-options',
    activeKey: isOpen,
  });

  // Sync local modal state when opened with a preset config from Toolbar or Report Modals
  useEffect(() => {
    if (!isOpen) return;
    const resolvedBld =
      printJobConfig.targetBuildingId ||
      activeSite?.subFacilityId ||
      activeSubFacilityId ||
      subFacilities[0]?.id ||
      '';
    setScope(printJobConfig.scope || 'building');
    setTargetBuildingId(resolvedBld);
    setEntityBuildingFilterId('all');
    setSortMode(printJobConfig.sortMode || 'building_floor_asc');
    setSkipEmptyFloors(printJobConfig.skipEmptyFloors ?? true);
    setIncludeCampusDiagram(
      printJobConfig.includeCampusDiagram ?? (printJobConfig.scope === 'entity' && subFacilities.length > 1)
    );
    setIncludeEntityMap(
      printJobConfig.includeEntityMap ??
        (printJobConfig.scope === 'entity' || printJobConfig.scope === 'entityMap')
    );
    setPrintProjection(printJobConfig.printProjection ?? '2d');
    setIncludeIsometricView(printJobConfig.includeIsometricView ?? false);
    setIsoConfig(resolveIsometricPrintConfig(printJobConfig.isometricConfig));
    setCampusPlacement(printJobConfig.campusPlacement ?? 'first');
    setIncludeBomTable(printJobConfig.includeBomTable ?? true);
    setIncludeEntitySummaryCover(
      printJobConfig.includeEntitySummaryCover ?? printJobConfig.scope === 'entity'
    );
    setShowFloorKpiBar(printJobConfig.showFloorKpiBar ?? true);
    setExcludedIds(new Set());
    setSearchQuery('');
    setStatusMessage(null);
  }, [
    activeSite?.subFacilityId,
    activeSubFacilityId,
    isOpen,
    printJobConfig,
    subFacilities,
  ]);

  // Compute candidate floors before checkbox exclusions so user can see and toggle any floor in the list
  const candidateFloors: SiteFloorPlan[] = useMemo(() => {
    return sortAndFilterBlueprints({
      sites,
      subFacilities,
      activeSiteId,
      activeSubFacilityId,
      scope,
      targetBuildingId,
      buildingFilterId: entityBuildingFilterId,
      searchQuery,
      sortMode,
      orderedSiteIds: sortMode === 'custom' ? customOrderedIds : undefined,
      skipEmptyFloors,
    });
  }, [
    activeSiteId,
    activeSubFacilityId,
    customOrderedIds,
    entityBuildingFilterId,
    scope,
    searchQuery,
    sites,
    skipEmptyFloors,
    sortMode,
    subFacilities,
    targetBuildingId,
  ]);

  // Keep customOrderedIds synchronized when non-custom sort changes
  useEffect(() => {
    if (sortMode !== 'custom') {
      setCustomOrderedIds(candidateFloors.map((f) => f.id));
    }
  }, [candidateFloors, sortMode]);

  const selectedOrderedFloors = useMemo(
    () => candidateFloors.filter((f) => !excludedIds.has(f.id)),
    [candidateFloors, excludedIds]
  );

  const metricsByFloorId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeFloorPrintMetrics>>();
    sites.forEach((s, idx) => {
      map.set(s.id, computeFloorPrintMetrics(s, sites, idx));
    });
    return map;
  }, [sites]);

  const showIsoSettingsPanel =
    scope === 'isometric' || printProjection !== '2d' || includeIsometricView;

  // Live miniature preview canvas inside PrintOptionsModal whenever Isometric settings change
  useEffect(() => {
    if (!isOpen || !showIsoSettingsPanel) return;
    const canvas = isoPreviewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previewIsoScope: BlueprintIsometricScope =
      scope === 'isometric'
        ? isoConfig.isoScope
        : scope === 'floor'
        ? 'activeFloor'
        : scope === 'entity' && includeIsometricView && printProjection === '2d'
        ? isoConfig.isoScope
        : printProjection !== '2d' && selectedOrderedFloors.length === 1
        ? 'activeFloor'
        : 'building';

    drawIsometricBlueprintIntoBox(
      ctx,
      {
        sites,
        subFacilities,
        activeSiteId:
          previewIsoScope === 'activeFloor'
            ? selectedOrderedFloors[0]?.id ?? activeSite?.id ?? activeSiteId
            : activeSite?.id ?? activeSiteId,
        targetBuildingId,
        config: { ...isoConfig, isoScope: previewIsoScope },
        compactPreview: true,
      },
      { x: 0, y: 0, w: canvas.width, h: canvas.height }
    );
  }, [
    activeSite?.id,
    activeSiteId,
    includeIsometricView,
    isOpen,
    isoConfig,
    printProjection,
    scope,
    selectedOrderedFloors,
    showIsoSettingsPanel,
    sites,
    subFacilities,
    targetBuildingId,
  ]);

  if (!isOpen) return null;

  const isSingleDiagramScope =
    scope === 'campus' || scope === 'entityMap' || scope === 'isometric';

  const handleScopeChange = (nextScope: BlueprintPrintScope) => {
    setScope(nextScope);
    setExcludedIds(new Set());
    if (nextScope === 'entity') {
      setIncludeCampusDiagram(subFacilities.length > 1);
      setIncludeEntityMap(true);
      setIncludeEntitySummaryCover(true);
    } else if (nextScope === 'isometric') {
      setIncludeEntityMap(false);
      setIncludeCampusDiagram(false);
      setIncludeEntitySummaryCover(false);
    } else if (nextScope === 'entityMap') {
      setIncludeEntityMap(true);
      setIncludeCampusDiagram(false);
      setIncludeEntitySummaryCover(false);
    } else if (nextScope === 'campus') {
      setIncludeCampusDiagram(true);
      setIncludeEntityMap(false);
      setIncludeEntitySummaryCover(false);
    } else if (nextScope === 'building') {
      setIncludeCampusDiagram(false);
      setIncludeEntityMap(false);
      setIncludeEntitySummaryCover(false);
    } else if (nextScope === 'floor') {
      setIncludeCampusDiagram(false);
      setIncludeEntityMap(false);
      setIncludeEntitySummaryCover(false);
    }
  };

  const handleMoveFloor = (siteId: string, direction: 'up' | 'down' | 'top') => {
    const currentOrder = candidateFloors.map((f) => f.id);
    const idx = currentOrder.indexOf(siteId);
    if (idx < 0) return;
    const nextOrder = [...currentOrder];
    if (direction === 'top') {
      if (idx === 0) return;
      nextOrder.splice(idx, 1);
      nextOrder.unshift(siteId);
    } else if (direction === 'up') {
      if (idx === 0) return;
      const tmp = nextOrder[idx - 1];
      nextOrder[idx - 1] = nextOrder[idx];
      nextOrder[idx] = tmp;
    } else {
      if (idx >= nextOrder.length - 1) return;
      const tmp = nextOrder[idx + 1];
      nextOrder[idx + 1] = nextOrder[idx];
      nextOrder[idx] = tmp;
    }
    setCustomOrderedIds(nextOrder);
    setSortMode('custom');
  };

  const handleReverseOrder = () => {
    const reversed = [...candidateFloors].reverse().map((f) => f.id);
    setCustomOrderedIds(reversed);
    setSortMode('custom');
  };

  const handleToggleFloorSelection = (siteId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(siteId)) {
        next.delete(siteId);
      } else {
        next.add(siteId);
      }
      return next;
    });
  };

  const handleSelectAllFloors = () => {
    setExcludedIds(new Set());
  };

  const handleSelectDrawnOnly = () => {
    const emptySet = new Set<string>();
    candidateFloors.forEach((f) => {
      if (!hasFloorContent(f)) {
        emptySet.add(f.id);
      }
    });
    setExcludedIds(emptySet);
  };

  const buildEffectiveConfig = (): BlueprintPrintJobConfig => ({
    scope,
    targetBuildingId,
    sortMode,
    orderedSiteIds: selectedOrderedFloors.map((f) => f.id),
    skipEmptyFloors,
    printProjection: isSingleDiagramScope ? '2d' : printProjection,
    includeIsometricView: isSingleDiagramScope ? false : includeIsometricView,
    isometricConfig: isoConfig,
    includeCampusDiagram:
      scope === 'campus'
        ? true
        : scope === 'entityMap' || scope === 'isometric'
        ? false
        : includeCampusDiagram,
    includeEntityMap:
      scope === 'entityMap'
        ? true
        : scope === 'campus' || scope === 'isometric'
        ? false
        : includeEntityMap,
    campusPlacement,
    includeBomTable:
      scope === 'campus' || scope === 'entityMap' ? false : includeBomTable,
    includeEntitySummaryCover: isSingleDiagramScope ? false : includeEntitySummaryCover,
    showFloorKpiBar,
  });

  const handleDirectPrint = () => {
    if (
      !isSingleDiagramScope &&
      selectedOrderedFloors.length === 0 &&
      !includeCampusDiagram &&
      !includeEntityMap &&
      !includeIsometricView
    ) {
      setStatusMessage('يرجى اختيار مخطط واحد على الأقل للطباعة أو تعطيل خيار تخطي الأدوار الفارغة.');
      return;
    }
    const cfg = buildEffectiveConfig();
    setPrintJobConfig(cfg);
    // Allow React to commit updated print sheets and paint canvases before browser print dialog opens
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('netplan:prepare-print', { detail: cfg }));
      window.print();
    }, 60);
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    if (
      !isSingleDiagramScope &&
      selectedOrderedFloors.length === 0 &&
      !includeCampusDiagram &&
      !includeEntityMap &&
      !includeIsometricView
    ) {
      setStatusMessage('يرجى اختيار مخطط واحد على الأقل للتصدير إلى PDF.');
      return;
    }
    const cfg = buildEffectiveConfig();
    setPrintJobConfig(cfg);
    setIsExportingPdf(true);
    setStatusMessage(null);
    try {
      const filename = await exportProjectToPdf({
        facility,
        subFacilities,
        sites,
        activeSiteId: activeSite?.id ?? activeSiteId,
        layers,
        printConfig: cfg,
      });
      setStatusMessage(`تم تصدير ملف PDF بنجاح: ${filename}`);
    } catch (err) {
      setStatusMessage((err as Error).message || 'تعذر تصدير ملف PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const floorSheetMultiplier = printProjection === 'both' ? 2 : 1;
  const estimatedPagesCount =
    scope === 'isometric'
      ? 1 + (includeBomTable ? 1 : 0)
      : isSingleDiagramScope
      ? 1
      : (includeEntitySummaryCover ? 1 : 0) +
        (includeEntityMap ? 1 : 0) +
        (includeCampusDiagram ? 1 : 0) +
        (includeIsometricView ? 1 : 0) +
        selectedOrderedFloors.length * floorSheetMultiplier +
        (includeBomTable ? 1 : 0);

  return (
    <div
      id="print-options-modal-backdrop"
      dir="rtl"
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs text-black print:hidden"
    >
      <div
        ref={windowRef}
        style={windowStyle}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Modal Header */}
        <div
          {...dragHandleProps}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <GripHorizontal className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-300 bg-rose-50 text-rose-700">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-black">
                خيارات الطباعة وإصدار PDF (مبنى / الكيان) مع ترتيب وفرز المخططات
              </h2>
              <p className="text-xs font-medium text-neutral-700">
                {facility.organizationName} —{' '}
                <span className="font-bold text-black">{facility.facilityName}</span> (
                <span className="font-mono-tech font-bold">{facility.siteCode}</span>) •{' '}
                {subFacilities.length} مبانٍ • {sites.length} أدوار
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {isMoved && (
              <button
                type="button"
                onClick={resetPosition}
                title="استعادة الموضع الافتراضي للنافذة"
                className="rounded-xl p-2 text-sky-700 hover:bg-sky-50 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintModalOpen(false)}
              className="rounded-xl p-2 text-black hover:bg-slate-200/70 transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Section 1: Print Scope Selector (Current Floor / Specific Building / Entire Entity / Campus) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold text-black">
                <Building2 className="h-4 w-4 text-sky-700" />
                <span>1. تحديد نطاق الطباعة والتصدير (الدور / المبنى / الكيان كاملاً)</span>
              </div>
              <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900">
                إجمالي الصفحات المجهزة: {estimatedPagesCount} صفحة
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {BLUEPRINT_PRINT_SCOPE_OPTIONS.map((opt) => {
                const isSelected = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleScopeChange(opt.id)}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-right transition cursor-pointer ${
                      isSelected
                        ? opt.id === 'isometric'
                          ? 'border-indigo-600 bg-indigo-50/90 shadow-xs ring-1 ring-indigo-600'
                          : 'border-sky-600 bg-sky-50/90 shadow-xs ring-1 ring-sky-600'
                        : 'border-slate-300 bg-white hover:border-sky-400 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-xs font-extrabold text-black">{opt.labelAr}</span>
                      {opt.id === 'floor' && <Layers className="h-4 w-4 text-sky-700" />}
                      {opt.id === 'building' && <Building className="h-4 w-4 text-indigo-700" />}
                      {opt.id === 'entity' && <Building2 className="h-4 w-4 text-emerald-700" />}
                      {opt.id === 'isometric' && <Box className="h-4 w-4 text-violet-700" />}
                      {opt.id === 'campus' && <GitBranch className="h-4 w-4 text-amber-700" />}
                      {opt.id === 'entityMap' && <MapIcon className="h-4 w-4 text-teal-700" />}
                    </div>
                    <p className="text-[11px] font-medium text-neutral-700 leading-relaxed">
                      {opt.descAr}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Print Projection Mode (2D / Isometric 2.5D / Both) for Floor / Building / Entity */}
            {!isSingleDiagramScope && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-extrabold text-indigo-950">
                  <Box className="h-4 w-4 text-indigo-700" />
                  <span>أسلوب طباعة المخططات الهندسية:</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-indigo-200 bg-white p-0.5 text-[11px] font-bold">
                  {(
                    [
                      { id: '2d', label: 'مخطط هندسي 2D' },
                      { id: 'iso25d', label: 'منظور أيزومتري 2.5D' },
                      { id: 'both', label: '2D + أيزومتري 2.5D معاً' },
                    ] as const
                  ).map((modeOpt) => (
                    <button
                      key={modeOpt.id}
                      type="button"
                      onClick={() => setPrintProjection(modeOpt.id)}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        printProjection === modeOpt.id
                          ? 'bg-indigo-700 text-white shadow-2xs'
                          : 'text-slate-800 hover:bg-indigo-50'
                      }`}
                    >
                      {modeOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Target Building Selector when scope === 'building' OR isometric building view */}
            {(scope === 'building' ||
              (scope === 'isometric' && isoConfig.isoScope === 'building')) &&
              subFacilities.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                  <Building className="h-4 w-4 text-indigo-700" />
                  <span>اختيار المبنى المراد طباعته:</span>
                </div>
                <select
                  aria-label="اختيار المبنى المراد طباعته"
                  value={targetBuildingId}
                  onChange={(e) => {
                    setTargetBuildingId(e.target.value);
                    setExcludedIds(new Set());
                  }}
                  className="rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none cursor-pointer"
                >
                  {subFacilities.map((sf) => {
                    const bFloors = sites.filter((s) => s.subFacilityId === sf.id);
                    const drawnCount = bFloors.filter((s) => hasFloorContent(s)).length;
                    return (
                      <option key={sf.id} value={sf.id}>
                        {sf.name} ({sf.code}) — {bFloors.length} أدوار ({drawnCount} مرسومة)
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Isometric 2.5D Print Studio Panel + Live Preview */}
            {showIsoSettingsPanel && (
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-violet-300 bg-violet-50/50 p-4 lg:grid-cols-12">
                <div className="space-y-2.5 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-violet-950">
                      <Box className="h-4 w-4 text-violet-700" />
                      <span>إعدادات طباعة المنظور الأيزومتري (Isometric 2.5D)</span>
                    </div>
                    <span className="font-mono-tech rounded-md bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-900">
                      زاوية {Math.round(isoConfig.rotationDeg)}°
                    </span>
                  </div>

                  {/* Isometric Scope Selector (Building / Active Floor / Campus) */}
                  {(scope === 'isometric' || includeIsometricView) && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold text-slate-700">نطاق المشهد الأيزومتري:</div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                        {(
                          [
                            { id: 'building', label: 'المبنى بالكامل (أدوار متراكبة)' },
                            { id: 'activeFloor', label: 'الدور الحالي فقط' },
                            ...(subFacilities.length > 0
                              ? [{ id: 'campus' as const, label: `المخطط العام (${subFacilities.length} مباني)` }]
                              : []),
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setIsoConfig((prev) => ({ ...prev, isoScope: opt.id }))
                            }
                            className={`rounded-lg border px-2.5 py-1 transition cursor-pointer ${
                              isoConfig.isoScope === opt.id
                                ? 'border-violet-700 bg-violet-700 text-white'
                                : 'border-slate-300 bg-white text-slate-800 hover:bg-violet-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Camera Rotation Angle Presets + Fine Slider */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span className="flex items-center gap-1">
                        <Compass className="h-3.5 w-3.5 text-violet-700" />
                        <span>زاوية التصوير (360°):</span>
                      </span>
                      <input
                        type="range"
                        aria-label="زاوية التصوير الأيزومتري"
                        min={0}
                        max={360}
                        step={5}
                        value={Math.round(isoConfig.rotationDeg)}
                        onChange={(e) =>
                          setIsoConfig((prev) => ({
                            ...prev,
                            rotationDeg: Number(e.target.value) % 360,
                          }))
                        }
                        className="w-32 accent-violet-700"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[0, 45, 90, 135, 180, 225, 270, 315].map((ang) => (
                        <button
                          key={ang}
                          type="button"
                          onClick={() =>
                            setIsoConfig((prev) => ({ ...prev, rotationDeg: ang }))
                          }
                          className={`font-mono-tech rounded-md border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                            Math.round(isoConfig.rotationDeg) === ang
                              ? 'border-violet-700 bg-violet-700 text-white'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-violet-50'
                          }`}
                        >
                          {ang}°
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Floor Vertical Spacing & Wall Cutaway Presets */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold text-slate-700">ارتفاع الجدران:</div>
                      <div className="flex flex-wrap gap-1">
                        {[
                          { val: 0, label: 'مسطح' },
                          { val: 20, label: 'منخفض' },
                          { val: 36, label: 'قياسي' },
                          { val: 56, label: 'كامل' },
                        ].map((w) => (
                          <button
                            key={w.val}
                            type="button"
                            onClick={() =>
                              setIsoConfig((prev) => ({ ...prev, wallHeight: w.val }))
                            }
                            className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                              isoConfig.wallHeight === w.val
                                ? 'border-sky-700 bg-sky-700 text-white'
                                : 'border-slate-300 bg-white text-slate-800 hover:bg-sky-50'
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {isoConfig.isoScope !== 'activeFloor' && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-slate-700">تباعد الأدوار الرأسي:</div>
                        <div className="flex flex-wrap gap-1">
                          {[
                            { val: 0, label: 'متلاصقة' },
                            { val: 55, label: 'متباعدة' },
                            { val: 110, label: 'مفككة' },
                          ].map((g) => (
                            <button
                              key={g.val}
                              type="button"
                              onClick={() =>
                                setIsoConfig((prev) => ({ ...prev, floorGap: g.val }))
                              }
                              className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                                isoConfig.floorGap === g.val
                                  ? 'border-indigo-700 bg-indigo-700 text-white'
                                  : 'border-slate-300 bg-white text-slate-800 hover:bg-indigo-50'
                              }`}
                            >
                              {g.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Routing, Wall Transparency, Cables & Labels Toggles */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        setIsoConfig((prev) => ({
                          ...prev,
                          cableRoutingMode: prev.cableRoutingMode === 'wall' ? 'floor' : 'wall',
                        }))
                      }
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 cursor-pointer ${
                        isoConfig.cableRoutingMode === 'wall'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                          : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      <Cable className="h-3.5 w-3.5 text-emerald-700" />
                      <span>
                        {isoConfig.cableRoutingMode === 'wall'
                          ? 'كيابل على الجدران ✓'
                          : 'كيابل أرضية'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setIsoConfig((prev) => ({
                          ...prev,
                          wallOpacity: prev.wallOpacity <= 0.5 ? 0.72 : 0.34,
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 cursor-pointer ${
                        isoConfig.wallOpacity <= 0.5
                          ? 'border-amber-500 bg-amber-50 text-amber-950'
                          : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      {isoConfig.wallOpacity <= 0.5 ? 'جدران شفافة ✓' : 'جدران قياسية'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setIsoConfig((prev) => ({ ...prev, showCables: !prev.showCables }))
                      }
                      className={`rounded-lg border px-2.5 py-1 cursor-pointer ${
                        isoConfig.showCables
                          ? 'border-sky-500 bg-sky-50 text-sky-950'
                          : 'border-slate-300 bg-white text-slate-500'
                      }`}
                    >
                      {isoConfig.showCables ? 'إظهار الكابلات ✓' : 'إخفاء الكابلات'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setIsoConfig((prev) => ({ ...prev, showLabels: !prev.showLabels }))
                      }
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 cursor-pointer ${
                        isoConfig.showLabels
                          ? 'border-sky-500 bg-sky-50 text-sky-950'
                          : 'border-slate-300 bg-white text-slate-500'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{isoConfig.showLabels ? 'التسميات ✓' : 'بدون تسميات'}</span>
                    </button>
                  </div>
                </div>

                {/* Live Real-Time Isometric Print Preview */}
                <div className="flex flex-col justify-between rounded-xl border border-violet-200 bg-white p-2 lg:col-span-5">
                  <div className="mb-1 flex items-center justify-between px-1 text-[10.5px] font-extrabold text-violet-950">
                    <span>معاينة حية للطباعة الأيزومترية</span>
                    <span className="font-mono-tech text-[10px] text-slate-500">A4 Landscape</span>
                  </div>
                  <canvas
                    ref={isoPreviewCanvasRef}
                    width={520}
                    height={270}
                    className="block h-auto w-full rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Blueprint Sorting, Filtering & Interactive Reordering */}
          {!isSingleDiagramScope && (
            <div className="space-y-3 rounded-2xl border border-slate-300 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-black">
                  <ListOrdered className="h-4 w-4 text-indigo-700" />
                  <span>
                    2. ترتيب وفرز المخططات ({selectedOrderedFloors.length} من{' '}
                    {candidateFloors.length} مخطط محدد للطباعة)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleReverseOrder}
                    disabled={candidateFloors.length <= 1}
                    title="عكس ترتيب قائمة المخططات الحالية"
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-sky-50 disabled:opacity-50 cursor-pointer"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5 text-sky-700" />
                    <span>عكس الترتيب</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectAllFloors}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectDrawnOnly}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    المرسومة فقط
                  </button>
                </div>
              </div>

              {/* Sort Mode + Building Filter + Search */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-neutral-700">
                    فرز وترتيب المخططات حسب:
                  </label>
                  <select
                    aria-label="فرز وترتيب المخططات حسب"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as BlueprintSortMode)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none cursor-pointer"
                  >
                    {BLUEPRINT_SORT_MODE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.labelAr}
                      </option>
                    ))}
                  </select>
                </div>

                {scope === 'entity' && subFacilities.length > 1 ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-neutral-700">
                      تصفية حسب المبنى داخل الكيان:
                    </label>
                    <select
                      aria-label="تصفية حسب المبنى داخل الكيان"
                      value={entityBuildingFilterId}
                      onChange={(e) => setEntityBuildingFilterId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none cursor-pointer"
                    >
                      <option value="all">جميع مباني الكيان ({subFacilities.length} مبانٍ)</option>
                      {subFacilities.map((sf) => (
                        <option key={sf.id} value={sf.id}>
                          {sf.name} ({sf.code})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end">
                    <div className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-neutral-700">
                      {
                        BLUEPRINT_SORT_MODE_OPTIONS.find((o) => o.id === sortMode)?.descAr
                      }
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-neutral-700">
                    بحث سريع في المخططات:
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-neutral-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="اسم الدور، الكود، أو المبنى..."
                      className="w-full rounded-xl border border-slate-300 bg-white py-1.5 pr-8 pl-3 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Ordered Blueprints Table / List */}
              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-300 bg-white divide-y divide-slate-200">
                {candidateFloors.length === 0 ? (
                  <div className="p-6 text-center text-xs font-bold text-neutral-600">
                    لا توجد مخططات مطابقة لمعايير الفرز الحالية — يمكنك إلغاء تفعيل &quot;تخطي الأدوار
                    الفارغة&quot; لإظهار كافة الأدوار.
                  </div>
                ) : (
                  candidateFloors.map((floor, idx) => {
                    const isIncluded = !excludedIds.has(floor.id);
                    const sub = subFacilities.find((sf) => sf.id === floor.subFacilityId);
                    const metrics = metricsByFloorId.get(floor.id);
                    const isActiveFloor = floor.id === activeSiteId;
                    const printSeqIndex = selectedOrderedFloors.findIndex((f) => f.id === floor.id);

                    return (
                      <div
                        key={floor.id}
                        className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs transition ${
                          isIncluded ? 'bg-white hover:bg-slate-50' : 'bg-slate-100/70 opacity-65'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleFloorSelection(floor.id)}
                            title={isIncluded ? 'إلغاء تضمين هذا المخطط' : 'تضمين هذا المخطط في الطباعة'}
                            className="text-sky-700 hover:text-sky-900 cursor-pointer shrink-0"
                          >
                            {isIncluded ? (
                              <CheckSquare className="h-4 w-4 text-sky-700" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-400" />
                            )}
                          </button>

                          <span
                            className={`font-mono-tech inline-flex h-6 min-w-[32px] items-center justify-center rounded-lg px-1.5 text-[11px] font-extrabold ${
                              isIncluded
                                ? 'bg-sky-700 text-white'
                                : 'bg-slate-200 text-neutral-600'
                            }`}
                          >
                            {isIncluded ? `#${printSeqIndex + 1}` : '—'}
                          </span>

                          {sub && (
                            <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-extrabold text-indigo-950 shrink-0">
                              {sub.name} ({sub.code})
                            </span>
                          )}

                          <div className="truncate font-extrabold text-black">
                            {floor.name}{' '}
                            <span className="font-mono-tech text-[11px] font-bold text-neutral-600">
                              ({floor.siteCode})
                            </span>
                          </div>

                          {isActiveFloor && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-900 shrink-0">
                              الدور النشط
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {/* Metrics pill */}
                          {metrics?.hasContent ? (
                            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-neutral-800">
                              <span>{metrics.roomsCount} غرف</span>
                              <span>•</span>
                              <span>{metrics.elementsCount} جهاز</span>
                              <span>•</span>
                              <span className="text-sky-900">
                                {metrics.cablesCount} مسار ({formatDecimal(metrics.totalCableMeters, 1)}م)
                              </span>
                            </div>
                          ) : (
                            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-900">
                              مخطط فارغ
                            </span>
                          )}

                          {/* Manual Reordering Buttons */}
                          {candidateFloors.length > 1 && (
                            <div className="flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white p-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveFloor(floor.id, 'top')}
                                title="نقل إلى الصفحة الأولى"
                                className="rounded p-1 text-black hover:bg-sky-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ChevronsUp className="h-3.5 w-3.5 text-sky-700" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveFloor(floor.id, 'up')}
                                title="تقديم المخطط للأعلى"
                                className="rounded p-1 text-black hover:bg-sky-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === candidateFloors.length - 1}
                                onClick={() => handleMoveFloor(floor.id, 'down')}
                                title="تأخير المخطط للأسفل"
                                className="rounded p-1 text-black hover:bg-sky-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Section 3: Additional Page & Attachment Checkboxes */}
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-black">
              3. خيارات الصفحات والمرفقات الهندسية في الطباعة وملف PDF
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {!isSingleDiagramScope && (
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-3 font-bold text-black hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipEmptyFloors}
                    onChange={(e) => setSkipEmptyFloors(e.target.checked)}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <div>
                    <div>تخطي الأدوار الفارغة تلقائياً</div>
                    <div className="text-[10.5px] font-medium text-neutral-600">
                      طباعة الأدوار التي تحتوي على غرف أو أجهزة فقط
                    </div>
                  </div>
                </label>
              )}

              {!isSingleDiagramScope && (
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-3 font-bold text-black hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeEntitySummaryCover}
                    onChange={(e) => setIncludeEntitySummaryCover(e.target.checked)}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <div>
                    <div>تضمين صفحة فهرس وملخص المخططات</div>
                    <div className="text-[10.5px] font-medium text-neutral-600">
                      غلاف يوضح ترتيب المخططات وإجمالي المبنى/الكيان
                    </div>
                  </div>
                </label>
              )}

              {(scope === 'isometric' || !isSingleDiagramScope) && (
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-3 font-bold text-black hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBomTable}
                    onChange={(e) => setIncludeBomTable(e.target.checked)}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <div>
                    <div>تضمين جدول الكميات الموحد (Auto-BOM)</div>
                    <div className="text-[10.5px] font-medium text-neutral-600">
                      إرفاق جدول الكابلات والأجهزة للمخططات المختارة
                    </div>
                  </div>
                </label>
              )}

              {(scope === 'isometric' || !isSingleDiagramScope) && (
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-3 font-bold text-black hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showFloorKpiBar}
                    onChange={(e) => setShowFloorKpiBar(e.target.checked)}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <div>
                    <div>إظهار شريط الإحصائيات أسفل كل مخطط</div>
                    <div className="text-[10.5px] font-medium text-neutral-600">
                      ملخص الغرف، السويتشات، النقاط، وأطوال الكابلات
                    </div>
                  </div>
                </label>
              )}

              {scope === 'entityMap' && (
                <div className="rounded-xl border border-teal-300 bg-teal-50/70 p-3 text-teal-950 sm:col-span-2">
                  <div className="flex items-center gap-2 font-extrabold">
                    <MapIcon className="h-4 w-4 text-teal-700" />
                    <span>محتويات طباعة خريطة الكيان الجاهزة</span>
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-teal-900 leading-relaxed">
                    تشمل خريطة الكيان جميع المباني ({subFacilities.length} مبانٍ) بمواقعها على الخريطة،
                    ومسارات الربط والتمديدات الخارجية بين المباني، وعناصر المخطط الخارجي (
                    {facility.exteriorSitePlan?.elements?.length ?? 0} عنصر)
                    {facility.entityMapUrl ? '، مع صورة خلفية الموقع المرفوعة.' : '.'} وعند التصدير
                    بصيغة PDF يتم إرفاق صفحة دليل المباني والروابط الخارجية تلقائياً.
                  </p>
                </div>
              )}

              {!isSingleDiagramScope && (
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-300 bg-white p-3 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2 font-bold text-black cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeIsometricView}
                          onChange={(e) => setIncludeIsometricView(e.target.checked)}
                          className="h-4 w-4 accent-violet-700"
                        />
                        <div>
                          <div>تضمين صفحة المنظور الأيزومتري 2.5D للمبنى</div>
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            إرفاق لوحة أيزومترية متراكبة للأدوار بزاوية التصوير المختارة
                          </div>
                        </div>
                      </label>

                      <label className="flex items-center gap-2 font-bold text-black cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeEntityMap}
                          onChange={(e) => setIncludeEntityMap(e.target.checked)}
                          className="h-4 w-4 accent-teal-700"
                        />
                        <div>
                          <div>تضمين خريطة الكيان التفاعلية والموقع العام</div>
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            إرفاق خريطة الكيان بالمباني ومواقعها والتمديدات والعناصر الخارجية
                          </div>
                        </div>
                      </label>

                      <label className="flex items-center gap-2 font-bold text-black cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeCampusDiagram}
                          onChange={(e) => setIncludeCampusDiagram(e.target.checked)}
                          className="h-4 w-4 accent-sky-700"
                        />
                        <div>
                          <div>تضمين مخطط الربط الهندسي بين المباني</div>
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            إرفاق مخطط مسارات الألياف والكابلات بين المباني
                          </div>
                        </div>
                      </label>
                    </div>

                    {(includeCampusDiagram || includeEntityMap || includeIsometricView) && (
                      <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setCampusPlacement('first')}
                          className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                            campusPlacement === 'first'
                              ? 'bg-sky-700 text-white'
                              : 'text-black hover:bg-slate-200'
                          }`}
                        >
                          في بداية المخططات
                        </button>
                        <button
                          type="button"
                          onClick={() => setCampusPlacement('last')}
                          className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                            campusPlacement === 'last'
                              ? 'bg-sky-700 text-white'
                              : 'text-black hover:bg-slate-200'
                          }`}
                        >
                          بعد مخططات الأدوار
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Field Survey & Site Handover Form Quick Print/Export Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
                <ClipboardCheck className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="text-xs font-black text-teal-950">
                  نموذج المسح الميداني وتسليم الموقع (تحت توقيع الجهة المستفيدة)
                </div>
                <div className="text-[11px] font-medium text-teal-800">
                  يسحب أعداد النقاط والسويتشات والكبائن والمكاتب والفايبر وشعار الكيان مباشرة من المخطط • A4 جاهز للطباعة أو التعبئة بالختم الرقمي
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const tech =
                      currentUser?.fullName ||
                      currentUser?.username ||
                      facility.contactEngineer ||
                      '';
                    if (scope === 'entity' && subFacilities.length > 1) {
                      const recs = createPerSiteHandoverForms(
                        { entityId: activeEntityId, facility, subFacilities, sites },
                        { fillMode: 'print_blank', technicianName: tech }
                      );
                      await printMultipleSiteHandoverSheets(recs);
                      setStatusMessage(
                        `تم تجهيز طباعة ${recs.length} نماذج مسح ميداني وتسليم (نموذج مستقل لكل موقع).`
                      );
                      return;
                    }
                    const rec = createDefaultSiteHandoverForm(
                      {
                        entityId: activeEntityId,
                        subFacilityId: targetBuildingId || activeSubFacilityId || null,
                        facility,
                        subFacilities,
                        sites,
                      },
                      { fillMode: 'print_blank', technicianName: tech }
                    );
                    await printSiteHandoverSheet(rec);
                    setStatusMessage(`تم تجهيز نموذج تسليم موقع (${rec.siteName}) للطباعة (A4).`);
                  } catch (err) {
                    setStatusMessage((err as Error).message || 'تعذر طباعة نموذج المسح الميداني');
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-teal-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>
                  {scope === 'entity' && subFacilities.length > 1
                    ? `طباعة لكل موقع (${subFacilities.length})`
                    : 'طباعة نموذج الموقع (A4)'}
                </span>
              </button>

              <button
                type="button"
                disabled={isExportingPdf}
                onClick={async () => {
                  setIsExportingPdf(true);
                  try {
                    const tech =
                      currentUser?.fullName ||
                      currentUser?.username ||
                      facility.contactEngineer ||
                      '';
                    if (scope === 'entity' && subFacilities.length > 1) {
                      const recs = createPerSiteHandoverForms(
                        { entityId: activeEntityId, facility, subFacilities, sites },
                        { fillMode: 'print_blank', technicianName: tech }
                      );
                      const res = await exportMultipleSiteHandoverPdf(recs, 'cmyk_fogra39');
                      setStatusMessage(
                        `تم تصدير ${res.pageCount} نماذج تسليم (صفحة لكل موقع): ${res.filename}`
                      );
                      return;
                    }
                    const rec = createDefaultSiteHandoverForm(
                      {
                        entityId: activeEntityId,
                        subFacilityId: targetBuildingId || activeSubFacilityId || null,
                        facility,
                        subFacilities,
                        sites,
                      },
                      { fillMode: 'print_blank', technicianName: tech }
                    );
                    const res = await exportSiteHandoverPdf(rec, 'cmyk_fogra39');
                    setStatusMessage(`تم تصدير نموذج تسليم (${rec.siteName}): ${res.filename}`);
                  } catch (err) {
                    setStatusMessage((err as Error).message || 'تعذر تصدير نموذج المسح الميداني PDF');
                  } finally {
                    setIsExportingPdf(false);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-[11px] font-extrabold text-teal-900 hover:bg-teal-100/70 disabled:opacity-60 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>
                  {scope === 'entity' && subFacilities.length > 1
                    ? `PDF لكل موقع (${subFacilities.length})`
                    : 'تصدير PDF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPrintModalOpen(false);
                  setActivePage('siteHandover');
                }}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                <span>تعبئة + ختم رقمي</span>
              </button>
            </div>
          </div>

          {statusMessage && (
            <div className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-950">
              {statusMessage}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="text-xs font-bold text-neutral-700">
            النطاق الحالي:{' '}
            <span className="font-extrabold text-black">
              {BLUEPRINT_PRINT_SCOPE_OPTIONS.find((o) => o.id === scope)?.labelAr}
            </span>{' '}
            • عدد الصفحات: <span className="font-mono-tech font-extrabold text-sky-900">{estimatedPagesCount}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPrintModalOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 transition cursor-pointer"
            >
              إغلاق
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void handleExportPdf()}
              className="flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60 transition cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              <span>
                {isExportingPdf
                  ? 'جارٍ التصدير...'
                  : 'تصدير PDF بالترتيب المحدد'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDirectPrint}
              className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 transition cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة مباشرة بالترتيب المحدد</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
