import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { usePlannerStore } from '../store/usePlannerStore';
import { generateBomReport, generateMultiSiteBomReport } from '../utils/bomCalculator';
import { CABLE_TYPE_SPECS } from '../data/fiberCatalog';
import { formatDecimal } from '../utils/numberFormat';
import {
  computeFloorPrintMetrics,
  drawCampusDiagramIntoBox,
  drawEntityMapIntoBox,
  drawVectorBlueprintIntoBox,
  hasFloorContent,
  sortAndFilterBlueprints,
} from '../utils/projectExport';
import { buildCampusTopologyLayout } from '../utils/campusLayout';
import { buildEntityMapGraph } from '../utils/entityMapLayout';
import {
  drawIsometricBlueprintIntoBox,
  resolveIsometricPrintConfig,
  resolveIsometricPrintTarget,
} from '../utils/isometricCanvasDraw';
import { computeSiteKeyLegendStats } from '../utils/siteLegend';
import { SiteFloorPlan } from '../types/network';

const PRINT_CANVAS_W = 2100;
const PRINT_CANVAS_H = 1220;

/**
 * Renders an off-screen high-resolution A4 Landscape vector blueprint print document
 * supporting multi-page printing for:
 * - Current Floor ('floor')
 * - Specific Building ('building' — all sorted floors of a building)
 * - Entire Entity ('entity' — all buildings & sorted floors + optional campus schematic & BOM)
 * - Inter-Building Campus Schematic ('campus')
 */
/**
 * Lightweight always-mounted print listener shell: holds ZERO store subscriptions and ZERO
 * off-screen canvases during normal app usage, mounting and painting the print document
 * synchronously on demand ONLY when `netplan:prepare-print` or `beforeprint` fires.
 */
export const BlueprintPrintSheet: React.FC = () => {
  const [isPrintActive, setIsPrintActive] = useState(false);
  const paintTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const activateAndPaint = () => {
      document.body.classList.add('printing-blueprint');
      flushSync(() => {
        setIsPrintActive(true);
      });
      paintTriggerRef.current?.();
    };

    const handleBeforePrint = () => {
      const st = usePlannerStore.getState();
      const modalPrintOpen = Boolean(
        st.isBomModalOpen || st.isEntityReportModalOpen || st.inspectedSpecTarget
      );
      if (!modalPrintOpen) {
        activateAndPaint();
      } else {
        document.body.classList.remove('printing-blueprint');
      }
    };

    const handlePrepareBlueprintPrint = () => {
      activateAndPaint();
    };

    const handleAfterPrint = () => {
      document.body.classList.remove('printing-blueprint');
      setIsPrintActive(false);
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('netplan:prepare-print', handlePrepareBlueprintPrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('netplan:prepare-print', handlePrepareBlueprintPrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  if (!isPrintActive) return null;
  return <BlueprintPrintSheetDocument paintTriggerRef={paintTriggerRef} />;
};

const BlueprintPrintSheetDocument: React.FC<{
  paintTriggerRef: React.MutableRefObject<(() => void) | null>;
}> = ({ paintTriggerRef }) => {
  const activePage = usePlannerStore((s) => s.activePage);
  const floorplanViewMode = usePlannerStore((s) => s.floorplanViewMode);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const activeSubFacilityId = usePlannerStore((s) => s.activeSubFacilityId);
  const layers = usePlannerStore((s) => s.layers);
  const printJobConfig = usePlannerStore((s) => s.printJobConfig);

  const floorCanvasRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const floorIsoCanvasRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const isometricCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const campusCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const entityMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedBgMapRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const loadedEntityMapImgRef = useRef<HTMLImageElement | null>(null);

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];

  // Preload uploaded floorplan backgrounds for all floors so synchronous `beforeprint` paints them immediately
  useEffect(() => {
    let cancelled = false;
    sites.forEach((site) => {
      const url = site.floorplanUrl;
      if (!url) {
        loadedBgMapRef.current.delete(site.id);
        return;
      }
      const existing = loadedBgMapRef.current.get(site.id);
      if (existing && existing.src === url) return;
      const img = new window.Image();
      img.onload = () => {
        if (!cancelled) {
          loadedBgMapRef.current.set(site.id, img);
        }
      };
      img.src = url;
    });
    return () => {
      cancelled = true;
    };
  }, [sites]);

  // Preload uploaded entity map background so synchronous `beforeprint` paints it immediately
  useEffect(() => {
    let cancelled = false;
    const url = facility.entityMapUrl;
    if (!url) {
      loadedEntityMapImgRef.current = null;
      return;
    }
    if (loadedEntityMapImgRef.current && loadedEntityMapImgRef.current.src === url) {
      return;
    }
    const img = new window.Image();
    img.onload = () => {
      if (!cancelled) {
        loadedEntityMapImgRef.current = img;
      }
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [facility.entityMapUrl]);

  const effectiveScope =
    activePage === 'campus' && printJobConfig.scope === 'floor'
      ? 'campus'
      : activePage === 'entityMap' && printJobConfig.scope === 'floor'
      ? 'entityMap'
      : activePage === 'canvas' &&
        floorplanViewMode === 'iso25d' &&
        printJobConfig.scope === 'floor' &&
        (printJobConfig.printProjection ?? '2d') === '2d'
      ? 'isometric'
      : printJobConfig.scope;

  const isStandaloneDiagramScope =
    effectiveScope === 'campus' ||
    effectiveScope === 'entityMap' ||
    effectiveScope === 'isometric';

  const printProjection = printJobConfig.printProjection ?? '2d';
  const isoCfg = useMemo(
    () => resolveIsometricPrintConfig(printJobConfig.isometricConfig),
    [printJobConfig.isometricConfig]
  );

  const selectedFloors: SiteFloorPlan[] = useMemo(() => {
    if (isStandaloneDiagramScope) return [];
    const skipEmpty = printJobConfig.skipEmptyFloors ?? true;
    if (printJobConfig.orderedSiteIds && printJobConfig.orderedSiteIds.length > 0) {
      const byId = new Map(sites.map((s) => [s.id, s]));
      const list = printJobConfig.orderedSiteIds
        .map((id) => byId.get(id))
        .filter((s): s is SiteFloorPlan => Boolean(s))
        .filter((s) => (skipEmpty ? hasFloorContent(s) : true));
      if (list.length > 0) return list;
    }
    const sorted = sortAndFilterBlueprints({
      sites,
      subFacilities,
      activeSiteId,
      activeSubFacilityId,
      scope: effectiveScope,
      targetBuildingId: printJobConfig.targetBuildingId,
      sortMode: printJobConfig.sortMode,
      skipEmptyFloors: skipEmpty,
    });
    // Fallback to activeSite if single floor is empty so print preview is never blank
    if (sorted.length === 0 && activeSite) {
      return [activeSite];
    }
    return sorted;
  }, [
    activeSite,
    activeSiteId,
    activeSubFacilityId,
    effectiveScope,
    isStandaloneDiagramScope,
    printJobConfig.orderedSiteIds,
    printJobConfig.skipEmptyFloors,
    printJobConfig.sortMode,
    printJobConfig.targetBuildingId,
    sites,
    subFacilities,
  ]);

  const showCampusPage = Boolean(
    effectiveScope === 'campus' ||
      (!isStandaloneDiagramScope &&
        printJobConfig.includeCampusDiagram &&
        subFacilities.length >= 1)
  );
  const showEntityMapPage = Boolean(
    effectiveScope === 'entityMap' ||
      (!isStandaloneDiagramScope &&
        printJobConfig.includeEntityMap &&
        subFacilities.length >= 1)
  );
  const showIsometricOverviewPage = Boolean(
    effectiveScope === 'isometric' ||
      (!isStandaloneDiagramScope && printJobConfig.includeIsometricView)
  );
  const campusPlacement = printJobConfig.campusPlacement ?? 'first';
  const showFloorKpiBar = printJobConfig.showFloorKpiBar ?? true;
  const includeEntitySummaryCover = Boolean(
    !isStandaloneDiagramScope && printJobConfig.includeEntitySummaryCover
  );
  const includeBomTable = Boolean(
    (effectiveScope === 'isometric' || !isStandaloneDiagramScope) &&
      printJobConfig.includeBomTable
  );

  const isometricResolvedTarget = useMemo(() => {
    if (!showIsometricOverviewPage) return null;
    const resolvedIsoScope =
      effectiveScope === 'isometric'
        ? isoCfg.isoScope
        : effectiveScope === 'entity'
        ? isoCfg.isoScope === 'activeFloor'
          ? 'campus'
          : isoCfg.isoScope
        : effectiveScope === 'floor'
        ? 'activeFloor'
        : 'building';
    return resolveIsometricPrintTarget({
      sites,
      subFacilities,
      activeSiteId,
      targetBuildingId: printJobConfig.targetBuildingId,
      config: { ...isoCfg, isoScope: resolvedIsoScope },
    });
  }, [
    activeSiteId,
    effectiveScope,
    isoCfg,
    printJobConfig.targetBuildingId,
    showIsometricOverviewPage,
    sites,
    subFacilities,
  ]);

  const targetBuilding = useMemo(() => {
    if (effectiveScope !== 'building') return undefined;
    const bId =
      printJobConfig.targetBuildingId ||
      activeSite?.subFacilityId ||
      activeSubFacilityId;
    return subFacilities.find((sf) => sf.id === bId) ?? subFacilities[0];
  }, [activeSite?.subFacilityId, activeSubFacilityId, effectiveScope, printJobConfig.targetBuildingId, subFacilities]);

  const scopeTitleAr =
    effectiveScope === 'floor' && selectedFloors[0]
      ? `الدور: ${selectedFloors[0].name} (${selectedFloors[0].siteCode})`
      : effectiveScope === 'building' && targetBuilding
      ? `مبنى: ${targetBuilding.name} (${targetBuilding.code}) — ${selectedFloors.length} مخططات`
      : effectiveScope === 'campus'
      ? `مخطط الربط بين المباني (${subFacilities.length} مبانٍ)`
      : effectiveScope === 'entityMap'
      ? `خريطة الكيان التفاعلية (${subFacilities.length} مبانٍ)`
      : effectiveScope === 'isometric' && isometricResolvedTarget
      ? isometricResolvedTarget.titleAr
      : `كامل الكيان: ${facility.facilityName} (${selectedFloors.length} مخططات)`;

  const multiBomReport = useMemo(() => {
    const scopeSites =
      effectiveScope === 'isometric' && isometricResolvedTarget
        ? isometricResolvedTarget.targetFloors
        : selectedFloors.length > 0
        ? selectedFloors
        : sites;
    return generateMultiSiteBomReport(
      scopeSites,
      scopeTitleAr,
      targetBuilding?.code || isometricResolvedTarget?.targetBuilding?.code || facility.siteCode,
      facility,
      targetBuilding?.name || isometricResolvedTarget?.targetBuilding?.name
    );
  }, [
    effectiveScope,
    facility,
    isometricResolvedTarget,
    scopeTitleAr,
    selectedFloors,
    sites,
    targetBuilding,
  ]);

  const campusViewMode = usePlannerStore((s) => s.campusViewMode);
  const paintAllPrintCanvases = useCallback(() => {
    if (showEntityMapPage && entityMapCanvasRef.current) {
      const ctx = entityMapCanvasRef.current.getContext('2d');
      if (ctx) {
        drawEntityMapIntoBox(
          ctx,
          {
            facility,
            subFacilities,
            sites,
            showCableLengths: layers.showCableLengths,
            entityMapImg: facility.entityMapUrl ? loadedEntityMapImgRef.current : null,
          },
          { x: 0, y: 0, w: PRINT_CANVAS_W, h: PRINT_CANVAS_H }
        );
      }
    }

    if (showCampusPage && campusCanvasRef.current) {
      const ctx = campusCanvasRef.current.getContext('2d');
      if (ctx) {
        drawCampusDiagramIntoBox(
          ctx,
          {
            subFacilities,
            sites,
            showCableLengths: layers.showCableLengths,
            viewMode: campusViewMode,
          },
          { x: 0, y: 0, w: PRINT_CANVAS_W, h: PRINT_CANVAS_H }
        );
      }
    }

    if (showIsometricOverviewPage && isometricCanvasRef.current && isometricResolvedTarget) {
      const ctx = isometricCanvasRef.current.getContext('2d');
      if (ctx) {
        drawIsometricBlueprintIntoBox(
          ctx,
          {
            sites,
            subFacilities,
            activeSiteId,
            targetBuildingId: printJobConfig.targetBuildingId,
            config: {
              ...isoCfg,
              isoScope: isometricResolvedTarget.isoScope,
            },
          },
          { x: 0, y: 0, w: PRINT_CANVAS_W, h: PRINT_CANVAS_H }
        );
      }
    }

    selectedFloors.forEach((floor) => {
      if (printProjection === '2d' || printProjection === 'both') {
        const canvas = floorCanvasRefs.current.get(floor.id);
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const bgImg = floor.floorplanUrl
              ? loadedBgMapRef.current.get(floor.id) ?? null
              : null;

            drawVectorBlueprintIntoBox(
              ctx,
              floor,
              { x: 0, y: 0, w: PRINT_CANVAS_W, h: PRINT_CANVAS_H },
              {
                allSites: sites,
                subFacilities,
                layers,
                floorplanImg: bgImg,
                showAllLabels: true,
                showSiteLegend: layers.showSiteLegend ?? true,
              }
            );
          }
        }
      }

      if (printProjection === 'iso25d' || printProjection === 'both') {
        const isoCanvas = floorIsoCanvasRefs.current.get(floor.id);
        if (isoCanvas) {
          const ctx = isoCanvas.getContext('2d');
          if (ctx) {
            drawIsometricBlueprintIntoBox(
              ctx,
              {
                sites,
                subFacilities,
                activeSiteId: floor.id,
                explicitFloors: [floor],
                config: { ...isoCfg, isoScope: 'activeFloor' },
                showSiteLegend: layers.showSiteLegend ?? true,
              },
              { x: 0, y: 0, w: PRINT_CANVAS_W, h: PRINT_CANVAS_H }
            );
          }
        }
      }
    });
  }, [
    activeSiteId,
    campusViewMode,
    facility,
    isoCfg,
    isometricResolvedTarget,
    layers,
    printJobConfig.targetBuildingId,
    printProjection,
    selectedFloors,
    showCampusPage,
    showEntityMapPage,
    showIsometricOverviewPage,
    sites,
    subFacilities,
  ]);

  useLayoutEffect(() => {
    paintTriggerRef.current = paintAllPrintCanvases;
    paintAllPrintCanvases();
    return () => {
      if (paintTriggerRef.current === paintAllPrintCanvases) {
        paintTriggerRef.current = null;
      }
    };
  }, [paintAllPrintCanvases, paintTriggerRef]);

  if (!activeSite && activePage !== 'campus' && activePage !== 'entityMap') return null;

  const entityMapGraph = showEntityMapPage
    ? buildEntityMapGraph({ subFacilities, sites })
    : null;
  const entityMapUsedCableSpecs = entityMapGraph
    ? CABLE_TYPE_SPECS.filter((sp) =>
        entityMapGraph.edges.some((e) => e.cableSpec.type === sp.type)
      )
    : [];
  const entityMapExteriorCount = facility.exteriorSitePlan?.elements?.length ?? 0;

  const campusLayout = showCampusPage
    ? buildCampusTopologyLayout({ subFacilities, sites })
    : null;
  const campusFiberMeters = campusLayout
    ? campusLayout.links
        .filter((l) => l.cableSpec.isFiber)
        .reduce((s, l) => s + l.totalMeters, 0)
    : 0;
  const campusCopperMeters = campusLayout
    ? campusLayout.links
        .filter((l) => !l.cableSpec.isFiber)
        .reduce((s, l) => s + l.totalMeters, 0)
    : 0;
  const campusTotalMeters = campusFiberMeters + campusCopperMeters;
  const campusUsedCableSpecs = campusLayout
    ? CABLE_TYPE_SPECS.filter((sp) =>
        campusLayout.links.some((l) => l.cableSpec.type === sp.type)
      )
    : [];

  const floorSheetsMultiplier = printProjection === 'both' ? 2 : 1;
  const totalPrintSheets =
    (includeEntitySummaryCover ? 1 : 0) +
    (showEntityMapPage ? 1 : 0) +
    (showCampusPage ? 1 : 0) +
    (showIsometricOverviewPage ? 1 : 0) +
    selectedFloors.length * floorSheetsMultiplier +
    (includeBomTable && multiBomReport.lineItems.length > 0 ? 1 : 0);

  let sheetCounter = 0;

  const renderIsometricOverviewSheet = () => {
    if (!showIsometricOverviewPage || !isometricResolvedTarget) return null;
    sheetCounter += 1;
    const sheetNo = sheetCounter;
    const isoSites = isometricResolvedTarget.targetFloors;
    const isoBom = generateMultiSiteBomReport(
      isoSites.length > 0 ? isoSites : sites,
      isometricResolvedTarget.titleAr,
      isometricResolvedTarget.targetBuilding?.code || facility.siteCode,
      facility,
      isometricResolvedTarget.targetBuilding?.name
    );
    const totalRooms = isoSites.reduce((acc, fl) => acc + fl.rooms.length, 0);
    const totalElements = isoSites.reduce((acc, fl) => acc + fl.elements.length, 0);
    return (
      <div key="print-sheet-isometric-overview" className="print-page-sheet py-1">
        <div className="mb-3 flex items-center justify-between rounded-xl border-2 border-slate-800 bg-indigo-900 px-5 py-3 text-white">
          <div>
            <div className="text-lg font-extrabold">
              {facility.organizationName} — {facility.facilityName}
            </div>
            <div className="text-xs font-bold text-indigo-100">
              {isometricResolvedTarget.titleAr} • {isometricResolvedTarget.subtitleAr}
            </div>
          </div>
          <div className="text-left text-xs">
            <div className="font-mono-tech font-bold">
              Isometric 2.5D • صفحة {sheetNo} من {totalPrintSheets}
            </div>
            <div>
              المهندس: {facility.contactEngineer || 'غير محدد'} •{' '}
              {new Date().toLocaleDateString('ar-SA')}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border-2 border-slate-300 bg-white">
          <canvas
            ref={(el) => {
              isometricCanvasRef.current = el;
            }}
            width={PRINT_CANVAS_W}
            height={PRINT_CANVAS_H}
            className="block h-auto w-full"
          />
        </div>

        {showFloorKpiBar && (
          <div className="mt-3 grid grid-cols-6 gap-2 text-center text-xs">
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
              <div className="text-[10px] font-bold text-slate-600">
                {isometricResolvedTarget.isoScope === 'campus' ? 'المباني / الأدوار' : 'الأدوار'}
              </div>
              <div className="font-mono-tech text-sm font-extrabold">
                {isometricResolvedTarget.isoScope === 'campus'
                  ? `${subFacilities.length} / ${isoSites.length}`
                  : isoSites.length}
              </div>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
              <div className="text-[10px] font-bold text-slate-600">الغرف والمساحات</div>
              <div className="font-mono-tech text-sm font-extrabold">{totalRooms}</div>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
              <div className="text-[10px] font-bold text-slate-600">الأجهزة والنقاط</div>
              <div className="font-mono-tech text-sm font-extrabold">{totalElements}</div>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
              <div className="text-[10px] font-bold text-slate-600">الكبائن والسويتشات</div>
              <div className="font-mono-tech text-sm font-extrabold">
                {isoBom.racksCount} / {isoBom.totalSwitches}
              </div>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
              <div className="text-[10px] font-bold text-slate-600">الكابلات (+15%)</div>
              <div className="font-mono-tech text-sm font-extrabold">
                {formatDecimal(isoBom.totalCableMeters, 1)}m
              </div>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
              <div className="text-[10px] font-bold text-slate-600">لفات 305m</div>
              <div className="font-mono-tech text-sm font-extrabold">{isoBom.cableRolls305m}</div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderEntityMapSheet = () => {
    if (!showEntityMapPage || !entityMapGraph) return null;
    sheetCounter += 1;
    const sheetNo = sheetCounter;
    return (
      <div key="print-sheet-entity-map" className="print-page-sheet py-1">
        <div className="mb-3 flex items-center justify-between rounded-xl border-2 border-slate-800 bg-teal-900 px-5 py-3 text-white">
          <div>
            <div className="text-lg font-extrabold">
              {facility.organizationName} — {facility.facilityName}
            </div>
            <div className="text-xs font-bold text-teal-100">
              خريطة الكيان التفاعلية والموقع العام ({entityMapGraph.stats.totalBuildings} مبانٍ •{' '}
              {entityMapGraph.stats.totalLinks} مسار ربط خارجي)
            </div>
          </div>
          <div className="text-left text-xs">
            <div className="font-mono-tech font-bold">
              Entity Site Map • صفحة {sheetNo} من {totalPrintSheets}
            </div>
            <div>
              المهندس: {facility.contactEngineer || 'غير محدد'} •{' '}
              {new Date().toLocaleDateString('ar-SA')}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border-2 border-slate-300 bg-white">
          <canvas
            ref={(el) => {
              entityMapCanvasRef.current = el;
            }}
            width={PRINT_CANVAS_W}
            height={PRINT_CANVAS_H}
            className="block h-auto w-full"
          />
        </div>

        <div className="mt-3 grid grid-cols-5 gap-2 text-center text-xs">
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">عدد المباني والمواقع</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {entityMapGraph.stats.totalBuildings}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">مسارات الربط الخارجية</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {entityMapGraph.stats.totalLinks}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">الألياف البصرية بين المباني</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {formatDecimal(entityMapGraph.stats.totalFiberMeters, 1)}m
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">الكابلات النحاسية الخارجية</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {formatDecimal(entityMapGraph.stats.totalCopperMeters, 1)}m
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">عناصر المخطط الخارجي</div>
            <div className="font-mono-tech text-sm font-extrabold">{entityMapExteriorCount}</div>
          </div>
        </div>

        {entityMapUsedCableSpecs.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
            <span className="font-bold text-slate-700">أنواع كابلات الربط الخارجي:</span>
            {entityMapUsedCableSpecs.map((sp) => (
              <span key={sp.type} className="inline-flex items-center gap-1.5 font-semibold">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: sp.defaultColor }}
                />
                <span>{sp.labelAr}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderCampusSheet = () => {
    if (!showCampusPage || !campusLayout) return null;
    sheetCounter += 1;
    const sheetNo = sheetCounter;
    return (
      <div key="print-sheet-campus" className="print-page-sheet py-1">
        <div className="mb-3 flex items-center justify-between rounded-xl border-2 border-slate-800 bg-sky-900 px-5 py-3 text-white">
          <div>
            <div className="text-lg font-extrabold">
              {facility.organizationName} — {facility.facilityName}
            </div>
            <div className="text-xs font-bold text-sky-100">
              المخطط الهندسي للربط بين المباني والمواقع ({subFacilities.length} مبنى •{' '}
              {campusLayout.links.length} مسار ربط)
            </div>
          </div>
          <div className="text-left text-xs">
            <div className="font-mono-tech font-bold">
              Campus Site Schematic • صفحة {sheetNo} من {totalPrintSheets}
            </div>
            <div>
              المهندس: {facility.contactEngineer || 'غير محدد'} •{' '}
              {new Date().toLocaleDateString('ar-SA')}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border-2 border-slate-300 bg-white">
          <canvas
            ref={(el) => {
              campusCanvasRef.current = el;
            }}
            width={PRINT_CANVAS_W}
            height={PRINT_CANVAS_H}
            className="block h-auto w-full"
          />
        </div>

        <div className="mt-3 grid grid-cols-5 gap-2 text-center text-xs">
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">عدد المباني / المواقع</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {campusLayout.blocks.length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">مسارات الربط الخارجية</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {campusLayout.links.length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">الألياف البصرية بين المباني</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {formatDecimal(campusFiberMeters, 1)}m
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">الكابلات النحاسية بين المباني</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {formatDecimal(campusCopperMeters, 1)}m
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5">
            <div className="text-[10px] font-bold text-slate-600">إجمالي أطوال الربط (+15%)</div>
            <div className="font-mono-tech text-sm font-extrabold">
              {formatDecimal(campusTotalMeters, 1)}m
            </div>
          </div>
        </div>

        {campusUsedCableSpecs.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
            <span className="font-bold text-slate-700">أنواع الكابلات المستخدمة:</span>
            {campusUsedCableSpecs.map((sp) => (
              <span key={sp.type} className="inline-flex items-center gap-1.5 font-semibold">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: sp.defaultColor }}
                />
                <span>{sp.labelAr}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section id="blueprint-print-area" dir="rtl" className="hidden bg-white text-black">
      {/* 1. Optional Executive Entity / Building Cover & Blueprint Sorting Index */}
      {includeEntitySummaryCover &&
        (() => {
          sheetCounter += 1;
          const sheetNo = sheetCounter;
          return (
            <div key="print-sheet-cover" className="print-page-sheet space-y-4 py-1">
              <div className="flex items-center justify-between rounded-xl border-2 border-slate-800 bg-sky-900 px-5 py-3 text-white">
                <div>
                  <div className="text-lg font-extrabold">
                    {facility.organizationName} — {facility.facilityName}
                  </div>
                  <div className="text-xs font-bold text-sky-100">
                    فهرس وملخص طباعة المخططات الهندسية — {scopeTitleAr}
                  </div>
                </div>
                <div className="text-left text-xs">
                  <div className="font-mono-tech font-bold">
                    كود المنشأة: {facility.siteCode} • صفحة {sheetNo} من {totalPrintSheets}
                  </div>
                  <div>
                    المهندس: {facility.contactEngineer || 'غير محدد'} •{' '}
                    {new Date().toLocaleDateString('ar-SA')}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[10.5px] font-bold text-slate-600">نطاق الطباعة</div>
                  <div className="mt-1 font-extrabold text-black">{scopeTitleAr}</div>
                </div>
                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[10.5px] font-bold text-slate-600">المخططات المضمنة</div>
                  <div className="font-mono-tech mt-1 text-base font-extrabold text-sky-900">
                    {selectedFloors.length} مخطط
                  </div>
                </div>
                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[10.5px] font-bold text-slate-600">
                    الكبائن / السويتشات / النقاط
                  </div>
                  <div className="font-mono-tech mt-1 font-extrabold text-black">
                    {multiBomReport.racksCount} كابينة • {multiBomReport.totalSwitches} سويتش •{' '}
                    {multiBomReport.totalWallJacks} نقطة
                  </div>
                </div>
                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[10.5px] font-bold text-slate-600">
                    إجمالي التمديدات (+15%)
                  </div>
                  <div className="font-mono-tech mt-1 text-base font-extrabold text-emerald-800">
                    {formatDecimal(multiBomReport.totalCableMeters, 1)}m (
                    {multiBomReport.cableRolls305m} لفة)
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-300">
                <div className="border-b border-slate-300 bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white">
                  جدول ترتيب وفرز المخططات المطبوعة ({selectedFloors.length} مخططات)
                </div>
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 text-black">
                    <tr>
                      <th className="px-3 py-2 font-extrabold">التسلسل</th>
                      <th className="px-3 py-2 font-extrabold">المبنى / المرفق</th>
                      <th className="px-3 py-2 font-extrabold">اسم المخطط / الدور</th>
                      <th className="px-3 py-2 text-center font-extrabold">الكود</th>
                      <th className="px-3 py-2 text-center font-extrabold">الغرف</th>
                      <th className="px-3 py-2 text-center font-extrabold">المكونات والأجهزة</th>
                      <th className="px-3 py-2 text-center font-extrabold">المسارات</th>
                      <th className="px-3 py-2 text-center font-extrabold">
                        إجمالي الكابلات (+15%)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {selectedFloors.map((fl, idx) => {
                      const sub = subFacilities.find((sf) => sf.id === fl.subFacilityId);
                      const m = computeFloorPrintMetrics(fl, sites, idx);
                      return (
                        <tr key={fl.id} className="even:bg-slate-50/70">
                          <td className="font-mono-tech px-3 py-2 font-extrabold text-sky-800">
                            #{idx + 1}
                          </td>
                          <td className="px-3 py-2 font-bold">
                            {sub ? `${sub.name} (${sub.code})` : facility.facilityName}
                          </td>
                          <td className="px-3 py-2 font-bold">{fl.name}</td>
                          <td className="font-mono-tech px-3 py-2 text-center font-bold">
                            {fl.siteCode}
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center">{m.roomsCount}</td>
                          <td className="font-mono-tech px-3 py-2 text-center">
                            {m.elementsCount}
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center">{m.cablesCount}</td>
                          <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-emerald-800">
                            {formatDecimal(m.totalCableMeters, 1)}m
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

      {/* 2. Entity Map, Campus Diagram & Isometric Perspective First (if enabled and placed first) */}
      {campusPlacement === 'first' && renderEntityMapSheet()}
      {campusPlacement === 'first' && renderCampusSheet()}
      {(effectiveScope === 'isometric' || campusPlacement === 'first') &&
        renderIsometricOverviewSheet()}

      {/* 3. Sorted Floor Blueprints (One A4 Landscape Sheet per Floor — 2D, Isometric 2.5D, or Both) */}
      {selectedFloors.map((floor, floorIdx) => {
        const sub = subFacilities.find((sf) => sf.id === floor.subFacilityId);
        const floorBom = generateBomReport(floor, facility, sub?.name, sites);
        const floorKeyStats = computeSiteKeyLegendStats(floor, sites, subFacilities, 'floor');
        const usedCableSpecs = CABLE_TYPE_SPECS.filter((sp) =>
          floor.cables.some((c) => c.cableType === sp.type)
        );

        const renderFloorSheetCard = (mode: '2d' | 'iso25d') => {
          sheetCounter += 1;
          const sheetNo = sheetCounter;
          const isIso = mode === 'iso25d';
          return (
            <div key={`print-floor-${floor.id}-${mode}`} className="print-page-sheet py-1">
              {/* Engineering Title Block Header */}
              <div
                className={`mb-3 flex items-center justify-between rounded-xl border-2 border-slate-800 px-5 py-3 text-white ${
                  isIso ? 'bg-indigo-900' : 'bg-sky-900'
                }`}
              >
                <div>
                  <div className="text-lg font-extrabold">
                    {facility.organizationName} — {facility.facilityName}
                  </div>
                  <div className={`text-xs font-bold ${isIso ? 'text-indigo-100' : 'text-sky-100'}`}>
                    {isIso ? 'منظور أيزومتري 2.5D' : 'مخطط الشبكة الهندسي 2D'} ({floorIdx + 1} من{' '}
                    {selectedFloors.length}): {sub ? `${sub.name} / ` : ''}
                    {floor.name} ({floor.siteCode})
                  </div>
                </div>
                <div className="text-left text-xs">
                  <div className="font-mono-tech font-bold">
                    {isIso
                      ? `Isometric 2.5D (${Math.round(isoCfg.rotationDeg)}°)`
                      : `Scale: 1m = ${formatDecimal(floor.pixelsPerMeter ?? 20, 1)}px`}{' '}
                    • صفحة {sheetNo} من {totalPrintSheets}
                  </div>
                  <div>
                    المهندس: {facility.contactEngineer || 'غير محدد'} •{' '}
                    {new Date().toLocaleDateString('ar-SA')}
                  </div>
                </div>
              </div>

              {/* High-Resolution Vector Canvas (2D or Isometric 2.5D) */}
              <div className="overflow-hidden rounded-xl border-2 border-slate-300 bg-white">
                <canvas
                  ref={(el) => {
                    const targetMap = isIso ? floorIsoCanvasRefs.current : floorCanvasRefs.current;
                    if (el) {
                      targetMap.set(floor.id, el);
                    } else {
                      targetMap.delete(floor.id);
                    }
                  }}
                  width={PRINT_CANVAS_W}
                  height={PRINT_CANVAS_H}
                  className="block h-auto w-full"
                />
              </div>

              {/* Compact Engineering Cabling & BOM Summary Bar below Blueprint (full Site Key Legend is printed inside the blueprint beside the drawing at the bottom!) */}
              {showFloorKpiBar && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-800">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      إجمالي الكابلات (+15%):{' '}
                      <b className="font-mono-tech text-emerald-900">
                        {formatDecimal(floorBom.totalCableMeters, 1)}m
                      </b>
                    </span>
                    <span>
                      لفات 305m: <b className="font-mono-tech">{floorBom.cableRolls305m}</b>
                    </span>
                    <span>
                      منافذ RJ45: <b className="font-mono-tech">{floorBom.keystoneJacksCount}</b>
                    </span>
                    <span>
                      نقاط Wi-Fi:{' '}
                      <b className="font-mono-tech">
                        {floorBom.wifiAp15wCount + floorBom.wifiAp30wCount}
                      </b>
                    </span>
                  </div>
                  <span className="text-sky-950">
                    التغذية الشبكية:{' '}
                    <span className="font-extrabold">{floorKeyStats.feedingSummaryAr}</span>
                  </span>
                </div>
              )}

              {usedCableSpecs.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
                  <span className="font-bold text-slate-700">أنواع الكابلات المستخدمة:</span>
                  {usedCableSpecs.map((sp) => (
                    <span key={sp.type} className="inline-flex items-center gap-1.5 font-semibold">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: sp.defaultColor }}
                      />
                      <span>{sp.labelAr}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        };

        return (
          <React.Fragment key={`print-floor-wrap-${floor.id}`}>
            {(printProjection === '2d' || printProjection === 'both') && renderFloorSheetCard('2d')}
            {(printProjection === 'iso25d' || printProjection === 'both') &&
              renderFloorSheetCard('iso25d')}
          </React.Fragment>
        );
      })}

      {/* 4. Entity Map, Campus Diagram & Isometric Perspective Last (if enabled and placed last) */}
      {effectiveScope !== 'isometric' &&
        campusPlacement === 'last' &&
        renderIsometricOverviewSheet()}
      {campusPlacement === 'last' && renderEntityMapSheet()}
      {campusPlacement === 'last' && renderCampusSheet()}

      {/* 5. Optional Consolidated BOM Schedule Sheet for the Selected Building / Entity */}
      {includeBomTable &&
        multiBomReport.lineItems.length > 0 &&
        (() => {
          sheetCounter += 1;
          const sheetNo = sheetCounter;
          return (
            <div key="print-sheet-bom" className="print-page-sheet space-y-3 py-1">
              <div className="flex items-center justify-between rounded-xl border-2 border-slate-800 bg-sky-900 px-5 py-3 text-white">
                <div>
                  <div className="text-lg font-extrabold">
                    {facility.organizationName} — {facility.facilityName}
                  </div>
                  <div className="text-xs font-bold text-sky-100">
                    جدول الكميات والمواصفات الهندسية الموحد (Auto-BOM) — {multiBomReport.siteName}
                  </div>
                </div>
                <div className="text-left text-xs">
                  <div className="font-mono-tech font-bold">
                    صفحة {sheetNo} من {totalPrintSheets}
                  </div>
                  <div>
                    المهندس: {facility.contactEngineer || 'غير محدد'} •{' '}
                    {new Date().toLocaleDateString('ar-SA')}
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-300">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 bg-slate-900 text-white">
                    <tr>
                      <th className="px-3 py-2.5 font-extrabold">التصنيف</th>
                      <th className="px-3 py-2.5 font-extrabold">البند الهندسي</th>
                      <th className="px-3 py-2.5 font-extrabold">المواصفات الفنية</th>
                      <th className="px-3 py-2.5 text-center font-extrabold">الكمية</th>
                      <th className="px-3 py-2.5 text-center font-extrabold">الوحدة</th>
                      <th className="px-3 py-2.5 font-extrabold">ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white text-black">
                    {multiBomReport.lineItems.map((item) => (
                      <tr key={item.id} className="even:bg-slate-50/70">
                        <td className="px-3 py-2 font-bold">{item.category}</td>
                        <td className="px-3 py-2 font-bold">{item.itemName}</td>
                        <td className="px-3 py-2 font-medium">{item.spec}</td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-sky-900">
                          {item.unit === 'متر'
                            ? formatDecimal(item.quantity, 1)
                            : formatDecimal(item.quantity, 0)}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold">{item.unit}</td>
                        <td className="px-3 py-2 font-medium text-neutral-700">
                          {item.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
    </section>
  );
};
