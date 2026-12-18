import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Circle as KonvaCircle,
  Group,
  Image as KonvaImage,
  Label,
  Layer,
  Line,
  Rect,
  Stage,
  Tag,
  Text,
} from 'react-konva';
import {
  Activity,
  AlertTriangle,
  Box,
  Building2,
  Cable,
  Camera,
  DoorOpen,
  ExternalLink,
  Fence,
  GitBranch,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Maximize2,
  MousePointer2,
  ParkingSquare,
  PenTool,
  Plus,
  Printer,
  Radar,
  Route,
  Trash2,
  Trees,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CABLE_CATEGORY_GROUPS,
  CABLE_EXTENSION_SPECS,
  CABLE_TYPE_SPECS,
  DEFAULT_INTER_BUILDING_METERS,
} from '../data/fiberCatalog';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  BuildingGraphicStyle,
  CableExtensionMethod,
  CableType,
  DiscoveredNetworkDevice,
  EntityMapDistributionMode,
  ExteriorSiteElementKind,
  Point,
} from '../types/network';
import { BUILDING_GRAPHIC_STYLE_OPTIONS } from '../utils/campusLayout';
import {
  buildEntityMap3DBuildingModel,
  EntityMap3DBuildingModel,
} from '../utils/entityMap3dBuilding';
import {
  computeBuildingExteriorRect,
  DEFAULT_EXTERIOR_SITE_PPM,
  EXTERIOR_ELEMENT_SPECS,
  normalizeExteriorDragBox,
  sortExteriorElementsForRender,
} from '../utils/exteriorSitePlan';
import {
  buildEntityMapGraph,
  ENTITY_MAP_DISTRIBUTION_OPTIONS,
  ENTITY_MAP_H,
  ENTITY_MAP_W,
  EntityMapBuildingNode,
} from '../utils/entityMapLayout';
import { formatDecimal, parseLocaleNumber } from '../utils/numberFormat';

function pointOnQuadraticBezier(from: Point, ctrl: Point, to: Point, t: number): Point {
  const inv = 1 - t;
  return {
    x: inv * inv * from.x + 2 * inv * t * ctrl.x + t * t * to.x,
    y: inv * inv * from.y + 2 * inv * t * ctrl.y + t * t * to.y,
  };
}

function sampleQuadraticBezier(from: Point, ctrl: Point, to: Point, steps = 20): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const p = pointOnQuadraticBezier(from, ctrl, to, i / steps);
    pts.push(p.x, p.y);
  }
  return pts;
}

export const EntityMapPage: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeCableType = usePlannerStore((s) => s.activeCableType);
  const layers = usePlannerStore((s) => s.layers);
  const toggleLayer = usePlannerStore((s) => s.toggleLayer);
  const networkMonitor = usePlannerStore((s) => s.networkMonitor);
  const latestNetworkScan = usePlannerStore((s) => s.latestNetworkScan);
  const networkScanLoading = usePlannerStore((s) => s.networkScanLoading);
  const triggerNetworkScan = usePlannerStore((s) => s.triggerNetworkScan);

  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const addSubFacility = usePlannerStore((s) => s.addSubFacility);
  const deleteSubFacility = usePlannerStore((s) => s.deleteSubFacility);
  const addBuildingFromExteriorPlan = usePlannerStore((s) => s.addBuildingFromExteriorPlan);
  const updateBuildingExteriorDimensions = usePlannerStore((s) => s.updateBuildingExteriorDimensions);
  const enterBuildingInteriorPlan = usePlannerStore((s) => s.enterBuildingInteriorPlan);
  const addExteriorSiteElement = usePlannerStore((s) => s.addExteriorSiteElement);
  const updateExteriorSiteElement = usePlannerStore((s) => s.updateExteriorSiteElement);
  const deleteExteriorSiteElement = usePlannerStore((s) => s.deleteExteriorSiteElement);
  const updateSubFacilityCampusLayout = usePlannerStore((s) => s.updateSubFacilityCampusLayout);
  const setEntityMapImage = usePlannerStore((s) => s.setEntityMapImage);
  const setEntityMapOpacity = usePlannerStore((s) => s.setEntityMapOpacity);
  const distributeEntityMapBuildings = usePlannerStore((s) => s.distributeEntityMapBuildings);
  const createInterBuildingLink = usePlannerStore((s) => s.createInterBuildingLink);
  const updateCableMeta = usePlannerStore((s) => s.updateCableMeta);
  const deleteCable = usePlannerStore((s) => s.deleteCable);

  const canDesign = !currentUser || userHasPermission(currentUser, 'workspace:design');
  const canCreateFacility = userHasPermission(currentUser, 'facility:create');
  const canScan = !currentUser || userHasPermission(currentUser, 'network:scan');

  type MapToolMode =
    | 'select'
    | 'connect'
    | 'drawBuilding'
    | 'drawPerimeter'
    | 'drawRoad'
    | 'drawParking'
    | 'drawGreen'
    | 'placeGate'
    | 'placeManhole';

  const [mapViewMode, setMapViewMode] = useState<'exteriorPlan' | 'interactive3d'>('interactive3d');
  const [toolMode, setToolMode] = useState<MapToolMode>('select');
  const [connectSrcSubId, setConnectSrcSubId] = useState<string | null>(null);
  const [pointerMapPos, setPointerMapPos] = useState<Point | null>(null);
  const [extDraftStart, setExtDraftStart] = useState<Point | null>(null);
  const [extDraftCurrent, setExtDraftCurrent] = useState<Point | null>(null);
  const [selectedExtElId, setSelectedExtElId] = useState<string | null>(null);
  const [justDrawnSubId, setJustDrawnSubId] = useState<string | null>(null);
  const [draftCableType, setDraftCableType] = useState<CableType>(() =>
    activeCableType === 'Cat6' ? 'SMF_OS2' : activeCableType
  );
  const [draftExtMethod, setDraftExtMethod] = useState<CableExtensionMethod>('underground_duct');
  const [draftMeters, setDraftMeters] = useState<number>(DEFAULT_INTER_BUILDING_METERS);

  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [selectedCableId, setSelectedCableId] = useState<string | null>(null);
  const [hoveredSubId, setHoveredSubId] = useState<string | null>(null);
  const [dragOverrides, setDragOverrides] = useState<Record<string, Point>>({});
  const [quickLinkTargetSubId, setQuickLinkTargetSubId] = useState<string>('');
  const [liveFlowEnabled, setLiveFlowEnabled] = useState<boolean>(true);
  const [scanPulsePhase, setScanPulsePhase] = useState<number>(0);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const exteriorPlanPpm = facility.exteriorSitePlan?.pixelsPerMeter ?? DEFAULT_EXTERIOR_SITE_PPM;
  const sortedExteriorElements = useMemo(
    () => sortExteriorElementsForRender(facility.exteriorSitePlan?.elements ?? []),
    [facility.exteriorSitePlan?.elements]
  );
  const selectedExtElement = useMemo(
    () => sortedExteriorElements.find((el) => el.id === selectedExtElId) ?? null,
    [selectedExtElId, sortedExteriorElements]
  );
  const isDrawingExteriorTool =
    toolMode === 'drawBuilding' ||
    toolMode === 'drawPerimeter' ||
    toolMode === 'drawRoad' ||
    toolMode === 'drawParking' ||
    toolMode === 'drawGreen' ||
    toolMode === 'placeGate' ||
    toolMode === 'placeManhole';

  // Add building modal
  const activeLocalModalId = usePlannerStore((s) => s.activeLocalModalId);
  const setActiveLocalModal = usePlannerStore((s) => s.setActiveLocalModal);
  const [showAddBldModal, setShowAddBldModal] = useState(false);

  useEffect(() => {
    if (activeLocalModalId !== 'entityMap:addBuilding' && showAddBldModal) {
      setShowAddBldModal(false);
    }
  }, [activeLocalModalId, showAddBldModal]);
  const [newBldName, setNewBldName] = useState('');
  const [newBldCode, setNewBldCode] = useState('');
  const [newBldFloors, setNewBldFloors] = useState(2);
  const [newBldStyle, setNewBldStyle] = useState<BuildingGraphicStyle>('auto');

  const mapFileInputRef = useRef<HTMLInputElement>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const url = facility.entityMapUrl;
    if (!url) {
      setBgImage(null);
      return;
    }
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setBgImage(img);
    img.onerror = () => setBgImage(null);
    img.src = url;
  }, [facility.entityMapUrl]);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const graph = useMemo(
    () =>
      buildEntityMapGraph({
        subFacilities,
        sites,
        overrides: dragOverrides,
      }),
    [dragOverrides, sites, subFacilities]
  );

  // Build true 3D Exterior Architectural Building Models directly from each building's real floorplans
  const model3DBySubId = useMemo(() => {
    const map = new Map<string, EntityMap3DBuildingModel>();
    for (const bld of graph.buildings) {
      const bFloors = sites.filter((s) => s.subFacilityId === bld.subFacility.id);
      map.set(
        bld.subFacility.id,
        buildEntityMap3DBuildingModel({
          subFacility: bld.subFacility,
          floors: bFloors,
          resolvedStyle: bld.resolvedStyle,
          preset: bld.preset,
          isHub: bld.isHub,
        })
      );
    }
    return map;
  }, [graph.buildings, sites]);

  // Map live network scan discovered devices to their respective buildings
  const scanTelemetryBySubId = useMemo(() => {
    const result = new Map<
      string,
      { devices: DiscoveredNetworkDevice[]; activeCount: number; offlineCount: number }
    >();
    const devices = latestNetworkScan?.devices ?? [];
    if (devices.length === 0) return result;

    const subByFloorId = new Map<string, string>();
    const subByElementId = new Map<string, string>();
    for (const fl of sites) {
      if (!fl.subFacilityId) continue;
      subByFloorId.set(fl.id, fl.subFacilityId);
      for (const el of fl.elements) {
        subByElementId.set(el.id, fl.subFacilityId);
      }
    }

    for (const dev of devices) {
      const targetSubId =
        (dev.assignedFloorId ? subByFloorId.get(dev.assignedFloorId) : undefined) ??
        (dev.matchedElementId ? subByElementId.get(dev.matchedElementId) : undefined) ??
        graph.hubSubId ??
        undefined;
      if (!targetSubId) continue;
      const bucket = result.get(targetSubId) ?? { devices: [], activeCount: 0, offlineCount: 0 };
      bucket.devices.push(dev);
      if (dev.deviceStatus === 'offline_dormant') bucket.offlineCount += 1;
      else bucket.activeCount += 1;
      result.set(targetSubId, bucket);
    }
    return result;
  }, [graph.hubSubId, latestNetworkScan, sites]);

  const isScanningNow = Boolean(networkScanLoading || networkMonitor?.scanningNow);
  const totalScannedActive = latestNetworkScan
    ? latestNetworkScan.devices.filter((d) => d.deviceStatus !== 'offline_dormant').length
    : 0;
  const isInteractiveFlowRunning =
    graph.edges.length > 0 && (isScanningNow || liveFlowEnabled || totalScannedActive > 0);

  // Smooth real-time animation loop for interactive scan signal pulses & cable flow
  useEffect(() => {
    if (!isInteractiveFlowRunning && !isScanningNow) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;
      const speed = isScanningNow ? 0.58 : 0.24;
      setScanPulsePhase((prev) => (prev + dt * speed) % 1);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isInteractiveFlowRunning, isScanningNow]);

  const handleInteractiveMapScan = async () => {
    if (!canScan || isScanningNow) return;
    setLiveFlowEnabled(true);
    try {
      await triggerNetworkScan({ scanMode: 'fast' });
      showToast('ok', 'اكتمل المسح الشبكي التفاعلي وتحديث حالة المباني والتمديدات على خريطة الكيان');
    } catch (err) {
      showToast('err', (err as Error).message || 'تعذر تنفيذ مسح الشبكة');
    }
  };

  const selectedBuilding = useMemo(
    () => graph.buildings.find((b) => b.subFacility.id === selectedSubId) ?? null,
    [graph.buildings, selectedSubId]
  );
  const selectedBuilding3D = selectedBuilding
    ? model3DBySubId.get(selectedBuilding.subFacility.id) ?? null
    : null;
  const selectedBuildingScan = selectedBuilding
    ? scanTelemetryBySubId.get(selectedBuilding.subFacility.id) ?? null
    : null;

  const selectedEdge = useMemo(
    () => graph.edges.find((e) => e.cable.id === selectedCableId) ?? null,
    [graph.edges, selectedCableId]
  );

  const [editEdgeMeters, setEditEdgeMeters] = useState('');
  useEffect(() => {
    if (selectedEdge) {
      setEditEdgeMeters(String(selectedEdge.interBuildingMeters));
    }
  }, [selectedEdge?.cable.id, selectedEdge?.interBuildingMeters]);

  // Viewport & Zoom
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [stageSize, setStageSize] = useState({ width: 920, height: 640 });
  const [viewScale, setViewScale] = useState(0.8);
  const [stagePos, setStagePos] = useState({ x: 30, y: 20 });

  const fitMapToViewport = useCallback(
    (boxW?: number, boxH?: number) => {
      const w = boxW ?? stageSize.width;
      const h = boxH ?? stageSize.height;
      const sx = (w - 40) / ENTITY_MAP_W;
      const sy = (h - 40) / ENTITY_MAP_H;
      const nextScale = Math.max(0.35, Math.min(1.35, Math.min(sx, sy)));
      setViewScale(nextScale);
      setStagePos({
        x: Math.round((w - ENTITY_MAP_W * nextScale) / 2),
        y: Math.round((h - ENTITY_MAP_H * nextScale) / 2),
      });
    },
    [stageSize.height, stageSize.width]
  );

  const focusBuildingOnMap = useCallback(
    (node: EntityMapBuildingNode) => {
      const targetScale = Math.max(viewScale, 1.15);
      setViewScale(targetScale);
      setStagePos({
        x: Math.round(stageSize.width / 2 - node.x * targetScale),
        y: Math.round(stageSize.height / 2 - node.y * targetScale),
      });
      setSelectedSubId(node.subFacility.id);
      setSelectedCableId(null);
    },
    [stageSize.height, stageSize.width, viewScale]
  );

  const prevSizeRef = useRef({ width: 0, height: 0 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 50 && rect.height > 50) {
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        setStageSize({ width: w, height: h });
        if (
          Math.abs(prevSizeRef.current.width - w) > 2 ||
          Math.abs(prevSizeRef.current.height - h) > 2
        ) {
          prevSizeRef.current = { width: w, height: h };
          fitMapToViewport(w, h);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitMapToViewport]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const oldScale = viewScale;
    const factor = e.evt.deltaY > 0 ? 0.91 : 1.1;
    const nextScale = Math.max(0.3, Math.min(2.8, oldScale * factor));
    const mousePt = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };
    setViewScale(nextScale);
    setStagePos({
      x: pointer.x - mousePt.x * nextScale,
      y: pointer.y - mousePt.y * nextScale,
    });
  };

  const getStageWorldPointer = (e: Konva.KonvaEventObject<MouseEvent>): Point | null => {
    const stage = e.target.getStage();
    const pos = stage?.getPointerPosition();
    if (!stage || !pos) return null;
    const x = Math.max(24, Math.min(ENTITY_MAP_W - 24, (pos.x - stage.x()) / (stage.scaleX() || 1)));
    const y = Math.max(24, Math.min(ENTITY_MAP_H - 24, (pos.y - stage.y()) / (stage.scaleY() || 1)));
    return { x, y };
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!isDrawingExteriorTool || !canDesign) return;
    const pt = getStageWorldPointer(e);
    if (!pt) return;

    if (toolMode === 'placeGate' || toolMode === 'placeManhole') {
      const kind: ExteriorSiteElementKind = toolMode === 'placeGate' ? 'gate' : 'manhole';
      const spec = EXTERIOR_ELEMENT_SPECS[kind];
      const existingCount = sortedExteriorElements.filter((el) => el.kind === kind).length + 1;
      const w = spec.defaultW ?? 32;
      const h = spec.defaultH ?? 24;
      const createdId = addExteriorSiteElement({
        kind,
        name:
          kind === 'manhole'
            ? `MH-${String(existingCount).padStart(2, '0')}`
            : existingCount === 1
            ? 'البوابة الرئيسية'
            : `بوابة ${existingCount}`,
        x: Math.round((pt.x - w / 2) / 5) * 5,
        y: Math.round((pt.y - h / 2) / 5) * 5,
        width: w,
        height: h,
      });
      setSelectedExtElId(createdId);
      setSelectedSubId(null);
      setSelectedCableId(null);
      showToast('ok', `تمت إضافة "${spec.labelAr}" وربطه تلقائياً بالخريطة التفاعلية`);
      return;
    }

    setExtDraftStart(pt);
    setExtDraftCurrent(pt);
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (extDraftStart && isDrawingExteriorTool) {
      const pt = getStageWorldPointer(e);
      if (pt) setExtDraftCurrent(pt);
      return;
    }
    if (toolMode !== 'connect' || !connectSrcSubId) return;
    const pt = getStageWorldPointer(e);
    if (pt) setPointerMapPos(pt);
  };

  const handleStageMouseUp = () => {
    if (!extDraftStart || !extDraftCurrent || !isDrawingExteriorTool) return;
    const box = normalizeExteriorDragBox(extDraftStart, extDraftCurrent, exteriorPlanPpm, 30);
    setExtDraftStart(null);
    setExtDraftCurrent(null);

    if (toolMode === 'drawBuilding') {
      const nextIdx = subFacilities.length + 1;
      const newSubId = addBuildingFromExteriorPlan({
        name: `مبنى ${nextIdx}`,
        code: `B${nextIdx}`,
        floorsCount: 2,
        mapX: box.centerX,
        mapY: box.centerY,
        exteriorWidthM: Math.max(8, box.widthM),
        exteriorDepthM: Math.max(8, box.depthM),
      });
      setSelectedSubId(newSubId);
      setSelectedExtElId(null);
      setSelectedCableId(null);
      setJustDrawnSubId(newSubId);
      setToolMode('select');
      showToast(
        'ok',
        `تم رسم المبنى الخارجي (${box.widthM}×${box.depthM}م) وتوليد مسطحه الداخلي تلقائياً`
      );
      return;
    }

    const kindMap: Partial<Record<MapToolMode, ExteriorSiteElementKind>> = {
      drawPerimeter: 'perimeter',
      drawRoad: 'road',
      drawParking: 'parking',
      drawGreen: 'green_zone',
    };
    const kind = kindMap[toolMode];
    if (!kind) return;
    const spec = EXTERIOR_ELEMENT_SPECS[kind];
    const count = sortedExteriorElements.filter((el) => el.kind === kind).length + 1;
    const createdId = addExteriorSiteElement({
      kind,
      name: count === 1 ? spec.defaultName : `${spec.shortLabelAr} ${count}`,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    });
    setSelectedExtElId(createdId);
    setSelectedSubId(null);
    setSelectedCableId(null);
    showToast('ok', `تم رسم "${spec.labelAr}" وربطه تلقائياً بالخريطة التفاعلية`);
  };

  const linkTwoBuildings = (srcSubId: string, dstSubId: string) => {
    const srcBld = graph.buildings.find((b) => b.subFacility.id === srcSubId);
    const dstBld = graph.buildings.find((b) => b.subFacility.id === dstSubId);
    if (!srcBld || !dstBld || srcSubId === dstSubId) return;

    if (!srcBld.primaryConnectableId || !dstBld.primaryConnectableId) {
      showToast(
        'err',
        `يجب وجود سويتش أو ألياف أو كابينة داخل كلٍ من "${srcBld.subFacility.name}" و"${dstBld.subFacility.name}" لإتمام الربط الشبكي.`
      );
      return;
    }

    const createdId = createInterBuildingLink({
      sourceSwitchId: srcBld.primaryConnectableId,
      targetElementId: dstBld.primaryConnectableId,
      cableType: draftCableType,
      extensionMethod: draftExtMethod,
      interBuildingMeters: draftMeters,
    });

    if (createdId) {
      setSelectedCableId(createdId);
      setSelectedSubId(null);
      showToast(
        'ok',
        `تم ربط "${srcBld.subFacility.name}" مع "${dstBld.subFacility.name}" عبر الشبكة بنجاح`
      );
    }
  };

  const handleBuildingClick = (node: EntityMapBuildingNode) => {
    if (toolMode === 'connect' && canDesign) {
      if (!connectSrcSubId) {
        setConnectSrcSubId(node.subFacility.id);
        setSelectedSubId(node.subFacility.id);
        setSelectedCableId(null);
        return;
      }
      if (connectSrcSubId === node.subFacility.id) {
        setConnectSrcSubId(null);
        setPointerMapPos(null);
        return;
      }
      linkTwoBuildings(connectSrcSubId, node.subFacility.id);
      setConnectSrcSubId(null);
      setPointerMapPos(null);
      return;
    }

    setSelectedSubId(node.subFacility.id);
    setSelectedCableId(null);
  };

  const handleUploadMapBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEntityMapImage(reader.result);
        showToast('ok', 'تم تحميل صورة خريطة الموقع العام للكيان');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportPng = () => {
    const stage = stageRef.current;
    if (!stage) return;
    const url = stage.toDataURL({ pixelRatio: 2 });
    const a = document.createElement('a');
    a.download = `entity-map-3d-${facility.siteCode || 'NP'}.png`;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('ok', 'تم حفظ صورة خريطة الكيان ثلاثية الأبعاد (PNG)');
  };

  const handleDistribute = (mode: EntityMapDistributionMode) => {
    distributeEntityMapBuildings(mode);
    setDragOverrides({});
    setTimeout(() => fitMapToViewport(), 30);
    const label = ENTITY_MAP_DISTRIBUTION_OPTIONS.find((o) => o.mode === mode)?.labelAr ?? '';
    showToast('ok', `تم تطبيق ${label}`);
  };

  const handleCreateBuilding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBldName.trim()) return;
    addSubFacility(
      newBldName,
      newBldCode || `B${subFacilities.length + 1}`,
      newBldFloors,
      newBldStyle
    );
    setNewBldName('');
    setNewBldCode('');
    setNewBldFloors(2);
    setNewBldStyle('auto');
    setShowAddBldModal(false);
    setActiveLocalModal(null, 'entityMap:addBuilding');
    showToast('ok', 'تمت إضافة المبنى بمسطح بناء افتراضي إلى خريطة الكيان');
  };

  const focusSubId = hoveredSubId ?? selectedSubId;
  const focusBuilding = focusSubId
    ? graph.buildings.find((b) => b.subFacility.id === focusSubId)
    : null;
  const focusNeighborSet = useMemo(() => {
    if (!focusBuilding) return null;
    return new Set([focusBuilding.subFacility.id, ...focusBuilding.connectedBuildingIds]);
  }, [focusBuilding]);

  const connectSrcNode = connectSrcSubId
    ? graph.buildings.find((b) => b.subFacility.id === connectSrcSubId) ?? null
    : null;

  const selectedBuildingEdges = useMemo(() => {
    if (!selectedBuilding) return [];
    return graph.edges.filter(
      (e) =>
        e.sourceSubId === selectedBuilding.subFacility.id ||
        e.targetSubId === selectedBuilding.subFacility.id
    );
  }, [graph.edges, selectedBuilding]);

  return (
    <div dir="rtl" className="flex min-h-0 flex-1 flex-col bg-slate-100 text-black">
      <input
        ref={mapFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadMapBg}
        className="hidden"
      />

      {/* Top Entity Map & Exterior Master Plan Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-white px-3 py-1.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Primary Mode Switch: Exterior Master Plan (2D Drawing) <-> Interactive 3D Map */}
          <div className="flex items-center gap-0.5 rounded-xl border border-indigo-300 bg-indigo-50/70 p-0.5">
            <button
              type="button"
              onClick={() => {
                setMapViewMode('exteriorPlan');
                setConnectSrcSubId(null);
                setPointerMapPos(null);
              }}
              title="رسم المخطط الخارجي للمباني والطرق والأسوار ثم الانتقال للمخطط الداخلي"
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                mapViewMode === 'exteriorPlan'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-indigo-950 hover:bg-indigo-100'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>رسم المخطط الخارجي</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMapViewMode('interactive3d');
                if (isDrawingExteriorTool) setToolMode('select');
              }}
              title="الخريطة التفاعلية ثلاثية الأبعاد المرتبطة تلقائياً بالمخطط الخارجي والتمديدات"
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                mapViewMode === 'interactive3d'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-sky-950 hover:bg-sky-100'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>الخريطة التفاعلية 3D</span>
            </button>
          </div>

          {/* Interaction Tool Mode */}
          <div className="flex items-center gap-0.5 rounded-xl border border-slate-300 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => {
                setToolMode('select');
                setConnectSrcSubId(null);
                setPointerMapPos(null);
                setExtDraftStart(null);
                setExtDraftCurrent(null);
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                toolMode === 'select'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-black hover:bg-slate-200'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              <span>تحديد وتحريك</span>
            </button>
            {canDesign && (
              <button
                type="button"
                onClick={() => setActivePage('exteriorPlan')}
                title="فتح صفحة المخطط الخارجي الجديد لرسم مبنى مفصل (مستطيل / حرف L / حرف U / مضلع) وإضافته تلقائياً للخريطة ومخطط 2.5D"
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>+ مخطط خارجي لمبنى جديد</span>
              </button>
            )}
            {canDesign && (
              <button
                type="button"
                onClick={() => {
                  setMapViewMode('exteriorPlan');
                  setToolMode('drawBuilding');
                  setSelectedCableId(null);
                  setSelectedExtElId(null);
                }}
                title="اسحب مستطيلاً على المخطط الخارجي لرسم مبنى جديد بمقاسات حقيقية وإنشاء مسطحه الداخلي تلقائياً"
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  toolMode === 'drawBuilding'
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-indigo-950 hover:bg-indigo-50'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>رسم مبنى</span>
              </button>
            )}
            {canDesign && (
              <button
                type="button"
                onClick={() => {
                  setToolMode('connect');
                  setSelectedCableId(null);
                  setSelectedExtElId(null);
                }}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  toolMode === 'connect'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-black hover:bg-emerald-50'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>ربط مبنى بمبنى</span>
              </button>
            )}
          </div>

          {/* Exterior Site Plan Architectural Drawing Tools (shown in Exterior Master Plan mode) */}
          {mapViewMode === 'exteriorPlan' && canDesign && (
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/70 px-1.5 py-0.5 text-[11px]">
              {(
                [
                  { mode: 'drawPerimeter', label: 'سور', icon: Fence, title: 'رسم سور وحدود الكيان' },
                  { mode: 'drawRoad', label: 'طريق', icon: Route, title: 'رسم طريق أو ممر بين المباني' },
                  { mode: 'drawParking', label: 'مواقف', icon: ParkingSquare, title: 'رسم منطقة مواقف سيارات' },
                  { mode: 'drawGreen', label: 'ساحة خضراء', icon: Trees, title: 'رسم مسطح أخضر أو فناء خارجي' },
                  { mode: 'placeGate', label: 'بوابة', icon: DoorOpen, title: 'إضافة بوابة دخول رئيسية' },
                  { mode: 'placeManhole', label: 'منهول ألياف', icon: Layers, title: 'إضافة غرفة تفتيش ألياف خارجية (MH)' },
                ] as const
              ).map((item) => {
                const IconComp = item.icon;
                const active = toolMode === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    title={item.title}
                    onClick={() => setToolMode(active ? 'select' : item.mode)}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 font-bold transition cursor-pointer ${
                      active
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'border border-amber-200 bg-white text-slate-900 hover:bg-amber-100'
                    }`}
                  >
                    <IconComp className="h-3 w-3" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Interactive Network Scan & Live Flow Controls */}
          {canScan && (
            <button
              type="button"
              disabled={isScanningNow}
              onClick={() => void handleInteractiveMapScan()}
              title="بدء مسح الشبكة التفاعلي مع إضاءة وتحريك مسارات التمديد بين المباني"
              className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                isScanningNow
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-xs'
              }`}
            >
              <Radar className={`h-3.5 w-3.5 ${isScanningNow ? 'animate-spin' : ''}`} />
              <span>{isScanningNow ? 'جارٍ مسح الشبكة...' : 'مسح الشبكة التفاعلي'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLiveFlowEnabled((v) => !v)}
            title="تشغيل أو إيقاف نبض البيانات التفاعلي على التمديدات بين المباني"
            className={`flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
              liveFlowEnabled
                ? 'border-cyan-400 bg-cyan-50 text-cyan-950'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-cyan-700" />
            <span>{liveFlowEnabled ? 'نبض التمديدات ✓' : 'نبض التمديدات'}</span>
          </button>

          {/* Smart Distribution Presets */}
          {canDesign && (
            <div className="flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/60 px-2 py-0.5 text-[11px]">
              <LayoutGrid className="h-3.5 w-3.5 text-indigo-700 shrink-0" />
              <span className="font-extrabold text-indigo-950">توزيع:</span>
              {ENTITY_MAP_DISTRIBUTION_OPTIONS.map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => handleDistribute(opt.mode)}
                  title={opt.labelAr}
                  className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 font-bold text-indigo-950 hover:bg-indigo-100 transition cursor-pointer"
                >
                  {opt.shortLabelAr}
                </button>
              ))}
            </div>
          )}

          {/* Quick Cable Options when Connecting Buildings */}
          {toolMode === 'connect' && canDesign && (
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/70 px-2 py-0.5 text-[11px]">
              <select
                aria-label="نوع كيبل الربط بين المباني"
                value={draftCableType}
                onChange={(e) => setDraftCableType(e.target.value as CableType)}
                className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold text-black"
              >
                {CABLE_CATEGORY_GROUPS.map((grp) => (
                  <optgroup key={grp.category} label={grp.label}>
                    {CABLE_TYPE_SPECS.filter((sp) => sp.category === grp.category).map((sp) => (
                      <option key={sp.type} value={sp.type}>
                        {sp.shortCode}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <select
                aria-label="طريقة التمديد"
                value={draftExtMethod}
                onChange={(e) => setDraftExtMethod(e.target.value as CableExtensionMethod)}
                className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold text-black"
              >
                {CABLE_EXTENSION_SPECS.map((ext) => (
                  <option key={ext.method} value={ext.method}>
                    {ext.shortLabelAr}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                step={5}
                value={draftMeters}
                onChange={(e) => setDraftMeters(Math.max(0, Number(e.target.value) || 0))}
                className="font-mono-tech w-14 rounded-md border border-slate-300 bg-white px-1 py-0.5 text-center font-bold"
              />
              <span className="font-bold text-emerald-950">م</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canDesign && (
            <>
              <button
                type="button"
                onClick={() => mapFileInputRef.current?.click()}
                className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-black hover:bg-sky-50 cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5 text-sky-700" />
                <span>{facility.entityMapUrl ? 'تغيير الخلفية' : 'رفع خريطة الموقع'}</span>
              </button>
              {facility.entityMapUrl && (
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10.5px] font-bold">
                  <span>شفافية:</span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={facility.entityMapOpacity ?? 0.9}
                    onChange={(e) => setEntityMapOpacity(Number(e.target.value))}
                    className="w-16 accent-sky-700"
                  />
                  <button
                    type="button"
                    onClick={() => setEntityMapImage(null)}
                    title="إزالة صورة الخلفية"
                    className="rounded p-0.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => toggleLayer('showCableLengths')}
            className={`flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-bold transition cursor-pointer ${
              layers.showCableLengths
                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                : 'border-slate-300 bg-white text-black hover:bg-slate-100'
            }`}
          >
            <Cable className="h-3.5 w-3.5 text-emerald-700" />
            <span>الأطوال</span>
          </button>

          {canCreateFacility && (
            <button
              type="button"
              onClick={() => {
                setActiveLocalModal('entityMap:addBuilding');
                setShowAddBldModal(true);
              }}
              className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" />
              <span>إضافة مبنى</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              usePlannerStore
                .getState()
                .setPrintModalOpen(true, { scope: 'entityMap', includeEntityMap: true })
            }
            title="طباعة خريطة الكيان أو تصديرها بصيغة PDF"
            className="flex items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-extrabold text-teal-950 hover:bg-teal-100 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-teal-700" />
            <span>طباعة خريطة الكيان</span>
          </button>

          <button
            type="button"
            onClick={handleExportPng}
            className="flex items-center gap-1 rounded-xl bg-sky-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Interactive 3D Entity Map Canvas + Inspector Sidebar */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div ref={containerRef} className="relative flex-1 overflow-hidden bg-slate-200/70">
          {/* Active Scanning Live Status Banner */}
          {isScanningNow && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-400 bg-amber-50/95 px-4 py-1.5 text-xs font-extrabold text-amber-950 shadow-lg backdrop-blur">
              <Radar className="h-4 w-4 animate-spin text-amber-700" />
              <span>جارٍ فحص التمديدات واكتشاف الأجهزة النشطة عبر مباني الكيان...</span>
            </div>
          )}

          {/* Exterior Drawing Active Guidance Banner */}
          {!isScanningNow && isDrawingExteriorTool && (
            <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-indigo-400 bg-indigo-50/95 px-4 py-1.5 text-xs font-bold text-indigo-950 shadow-lg backdrop-blur">
              <PenTool className="h-4 w-4 text-indigo-700 shrink-0" />
              <span>
                {toolMode === 'drawBuilding'
                  ? 'اسحب مستطيلاً على المخطط الخارجي لرسم حدود المبنى الجديد (سيُربط تلقائياً بالخريطة 3D والمخطط الداخلي)'
                  : toolMode === 'placeGate'
                  ? 'انقر على الموقع المطلوب لإضافة بوابة رئيسية على المخطط الخارجي'
                  : toolMode === 'placeManhole'
                  ? 'انقر على الموقع المطلوب لإضافة غرفة تفتيش ألياف خارجية (Manhole)'
                  : 'اسحب مستطيلاً على المخطط الخارجي لرسم العنصر وربطه تلقائياً بالخريطة التفاعلية'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setToolMode('select');
                  setExtDraftStart(null);
                  setExtDraftCurrent(null);
                }}
                className="rounded-lg border border-indigo-300 bg-white px-2 py-0.5 text-[11px] font-bold hover:bg-indigo-100 cursor-pointer"
              >
                إنهاء
              </button>
            </div>
          )}

          {/* Newly Drawn Building -> Direct 1-Click Transition to Interior Floorplan (mutually exclusive with connect banner) */}
          {!isScanningNow && !isDrawingExteriorTool && toolMode !== 'connect' && justDrawnSubId && (() => {
            const drawnBld = graph.buildings.find((b) => b.subFacility.id === justDrawnSubId);
            if (!drawnBld) return null;
            return (
              <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-emerald-400 bg-emerald-50/95 px-4 py-1.5 text-xs font-bold text-emerald-950 shadow-lg backdrop-blur">
                <Building2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>
                  تم رسم <strong>{drawnBld.subFacility.name}</strong> على المخطط الخارجي والخريطة التفاعلية
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setJustDrawnSubId(null);
                    enterBuildingInteriorPlan(drawnBld.subFacility.id, '2d');
                  }}
                  className="flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>الانتقال للمخطط الداخلي ←</span>
                </button>
                <button
                  type="button"
                  onClick={() => setJustDrawnSubId(null)}
                  className="rounded p-0.5 text-emerald-800 hover:bg-emerald-200/70 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })()}

          {/* Interactive Connect Banner */}
          {!isScanningNow && toolMode === 'connect' && (
            <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-emerald-400 bg-emerald-50/95 px-4 py-1.5 text-xs font-bold text-emerald-950 shadow-lg backdrop-blur">
              <Link2 className="h-4 w-4 text-emerald-700 shrink-0" />
              {!connectSrcNode ? (
                <span>انقر على مجسم المبنى الأول (المصدر) ثم انقر على مجسم المبنى الثاني للربط الشبكي</span>
              ) : (
                <>
                  <span>
                    المبنى المصدر: <strong>{connectSrcNode.subFacility.name}</strong> — انقر الآن على
                    المبنى الهدف لإتمام الربط
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConnectSrcSubId(null);
                      setPointerMapPos(null);
                    }}
                    className="rounded-lg border border-emerald-400 bg-white px-2 py-0.5 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer"
                  >
                    إلغاء
                  </button>
                </>
              )}
            </div>
          )}

          <Stage
            ref={stageRef}
            width={stageSize.width}
            height={stageSize.height}
            scaleX={viewScale}
            scaleY={viewScale}
            x={stagePos.x}
            y={stagePos.y}
            draggable={toolMode === 'select'}
            onDragEnd={(e) => {
              if (e.target === stageRef.current) {
                setStagePos({ x: e.target.x(), y: e.target.y() });
              }
            }}
            onWheel={handleWheel}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onMouseUp={handleStageMouseUp}
            onClick={(e) => {
              if (e.target === e.target.getStage() || e.target.name() === 'entity-map-bg') {
                setSelectedSubId(null);
                setSelectedCableId(null);
                setSelectedExtElId(null);
              }
            }}
          >
            <Layer>
              {/* Cartographic Map Sheet Frame */}
              <Rect
                name="entity-map-bg"
                x={0}
                y={0}
                width={ENTITY_MAP_W}
                height={ENTITY_MAP_H}
                fill="#f8fafc"
                stroke="#94a3b8"
                strokeWidth={2}
                cornerRadius={14}
                shadowColor="rgba(15,23,42,0.12)"
                shadowBlur={18}
              />

              {/* Optional Uploaded Master Site Map / Satellite Image */}
              {bgImage && (
                <KonvaImage
                  name="entity-map-bg"
                  image={bgImage}
                  x={12}
                  y={12}
                  width={ENTITY_MAP_W - 24}
                  height={ENTITY_MAP_H - 24}
                  opacity={facility.entityMapOpacity ?? 0.9}
                />
              )}

              {/* Subtle Cartographic Map Grid & Property Boundary */}
              {!bgImage && (
                <Group listening={false}>
                  {Array.from({ length: Math.floor(ENTITY_MAP_W / 70) }).map((_, i) => (
                    <Line
                      key={`mg-v-${i}`}
                      points={[(i + 1) * 70, 14, (i + 1) * 70, ENTITY_MAP_H - 14]}
                      stroke="#e2e8f0"
                      strokeWidth={1}
                    />
                  ))}
                  {Array.from({ length: Math.floor(ENTITY_MAP_H / 70) }).map((_, i) => (
                    <Line
                      key={`mg-h-${i}`}
                      points={[14, (i + 1) * 70, ENTITY_MAP_W - 14, (i + 1) * 70]}
                      stroke="#e2e8f0"
                      strokeWidth={1}
                    />
                  ))}
                  <Rect
                    x={22}
                    y={22}
                    width={ENTITY_MAP_W - 44}
                    height={ENTITY_MAP_H - 44}
                    stroke="#64748b"
                    strokeWidth={1.6}
                    dash={[12, 8]}
                    cornerRadius={10}
                    opacity={0.55}
                  />
                </Group>
              )}

              {/* Live-Linked Exterior Site Plan Layer (Roads, Fence, Parking, Courtyards, Gates, Fiber Manholes) */}
              {/* Rendered in BOTH Exterior 2D Drawing Mode AND Interactive 3D Map Mode */}
              {sortedExteriorElements.map((extEl) => {
                const spec = EXTERIOR_ELEMENT_SPECS[extEl.kind];
                const isSelExt = extEl.id === selectedExtElId;
                const isHorizontal = extEl.width >= extEl.height;
                const wM = Math.round((extEl.width / exteriorPlanPpm) * 10) / 10;
                const hM = Math.round((extEl.height / exteriorPlanPpm) * 10) / 10;

                return (
                  <Group
                    key={`ext-el-${extEl.id}`}
                    x={extEl.x}
                    y={extEl.y}
                    draggable={toolMode === 'select' && canDesign}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      if (toolMode !== 'select') return;
                      setSelectedExtElId(extEl.id);
                      setSelectedSubId(null);
                      setSelectedCableId(null);
                    }}
                    onDragEnd={(e) => {
                      e.cancelBubble = true;
                      updateExteriorSiteElement(extEl.id, {
                        x: Math.round(e.target.x() / 5) * 5,
                        y: Math.round(e.target.y() / 5) * 5,
                      });
                    }}
                  >
                    {extEl.kind === 'manhole' ? (
                      <>
                        <KonvaCircle
                          x={extEl.width / 2}
                          y={extEl.height / 2}
                          radius={Math.max(11, Math.min(extEl.width, extEl.height) / 2)}
                          fill={spec.fill}
                          stroke={isSelExt ? '#0284c7' : spec.stroke}
                          strokeWidth={isSelExt ? 2.8 : 2}
                        />
                        <Line
                          points={[4, extEl.height / 2, extEl.width - 4, extEl.height / 2]}
                          stroke={spec.stroke}
                          strokeWidth={1}
                          listening={false}
                        />
                        <Text
                          x={-16}
                          y={extEl.height + 2}
                          width={extEl.width + 32}
                          text={extEl.name}
                          fontSize={9}
                          fontStyle="bold"
                          fill="#0369a1"
                          align="center"
                          listening={false}
                        />
                      </>
                    ) : extEl.kind === 'gate' ? (
                      <>
                        <Rect
                          width={extEl.width}
                          height={extEl.height}
                          fill={spec.fill}
                          stroke={isSelExt ? '#0284c7' : spec.stroke}
                          strokeWidth={isSelExt ? 2.6 : 1.8}
                          cornerRadius={4}
                        />
                        <Line
                          points={[4, extEl.height / 2, extEl.width - 4, extEl.height / 2]}
                          stroke="#dc2626"
                          strokeWidth={2}
                          dash={[6, 4]}
                          listening={false}
                        />
                        <Text
                          x={-20}
                          y={-13}
                          width={extEl.width + 40}
                          text={`⛩ ${extEl.name}`}
                          fontSize={9.5}
                          fontStyle="bold"
                          fill="#78350f"
                          align="center"
                          listening={false}
                        />
                      </>
                    ) : (
                      <>
                        <Rect
                          width={extEl.width}
                          height={extEl.height}
                          fill={spec.fill}
                          stroke={isSelExt ? '#0284c7' : spec.stroke}
                          strokeWidth={
                            isSelExt ? 3 : extEl.kind === 'perimeter' ? 2.6 : 1.6
                          }
                          dash={spec.dash}
                          cornerRadius={extEl.kind === 'green_zone' ? 10 : 4}
                          opacity={
                            mapViewMode === 'interactive3d'
                              ? extEl.kind === 'perimeter'
                                ? 0.85
                                : 0.78
                              : 0.94
                          }
                        />
                        {/* Road Center Dashed Lane Line */}
                        {extEl.kind === 'road' && (
                          <Line
                            points={
                              isHorizontal
                                ? [8, extEl.height / 2, extEl.width - 8, extEl.height / 2]
                                : [extEl.width / 2, 8, extEl.width / 2, extEl.height - 8]
                            }
                            stroke="#ffffff"
                            strokeWidth={2}
                            dash={[10, 8]}
                            opacity={0.9}
                            listening={false}
                          />
                        )}
                        {/* Parking Bay Stripes */}
                        {extEl.kind === 'parking' &&
                          Array.from({
                            length: Math.min(18, Math.max(2, Math.floor(extEl.width / 18))),
                          }).map((_, pIdx) => (
                            <Line
                              key={`pk-${extEl.id}-${pIdx}`}
                              points={[
                                (pIdx + 1) * 18,
                                4,
                                (pIdx + 1) * 18,
                                Math.min(22, extEl.height * 0.45),
                              ]}
                              stroke="#ffffff"
                              strokeWidth={1.3}
                              opacity={0.85}
                              listening={false}
                            />
                          ))}
                        {/* Label for Exterior Zone */}
                        <Text
                          x={6}
                          y={extEl.kind === 'perimeter' ? 6 : Math.max(4, extEl.height / 2 - 7)}
                          width={Math.max(24, extEl.width - 12)}
                          text={
                            extEl.kind === 'perimeter'
                              ? `${extEl.name} (${wM}×${hM}م)`
                              : extEl.kind === 'parking'
                              ? `🅿 ${extEl.name}`
                              : extEl.name
                          }
                          fontSize={extEl.kind === 'perimeter' ? 10.5 : 10}
                          fontStyle="bold"
                          fill={extEl.kind === 'road' ? '#ffffff' : '#0f172a'}
                          align={extEl.kind === 'perimeter' ? 'right' : 'center'}
                          listening={false}
                        />
                      </>
                    )}
                  </Group>
                );
              })}

              {/* Map Title Cartouche & North Compass */}
              <Group listening={false}>
                <Rect
                  x={ENTITY_MAP_W - 375}
                  y={30}
                  width={342}
                  height={54}
                  fill="rgba(255,255,255,0.95)"
                  stroke={mapViewMode === 'exteriorPlan' ? '#4338ca' : '#0369a1'}
                  strokeWidth={1.6}
                  cornerRadius={10}
                />
                <Text
                  x={ENTITY_MAP_W - 363}
                  y={38}
                  width={318}
                  text={`${
                    mapViewMode === 'exteriorPlan' ? 'المخطط الخارجي للمباني' : 'خريطة الكيان التفاعلية 3D'
                  }: ${facility.facilityName} [${facility.siteCode}]`}
                  fontFamily="Arial, Tahoma, sans-serif"
                  fontSize={12.5}
                  fontStyle="bold"
                  fill="#0f172a"
                  align="right"
                  ellipsis
                />
                <Text
                  x={ENTITY_MAP_W - 363}
                  y={59}
                  width={318}
                  text={`${facility.organizationName} • ${graph.stats.totalBuildings} مبانٍ • ${graph.stats.totalLinks} تمديدات${
                    totalScannedActive > 0 ? ` • ${totalScannedActive} جهاز نشط` : ''
                  }`}
                  fontFamily="Arial, Tahoma, sans-serif"
                  fontSize={10}
                  fontStyle="bold"
                  fill="#475569"
                  align="right"
                  ellipsis
                />

                <Group x={64} y={62}>
                  <KonvaCircle
                    radius={22}
                    fill="rgba(255,255,255,0.92)"
                    stroke="#64748b"
                    strokeWidth={1.5}
                  />
                  <Line points={[0, -14, 5, 2, 0, -2, -5, 2]} closed fill="#dc2626" />
                  <Line points={[0, 14, 5, 2, 0, 5, -5, 2]} closed fill="#94a3b8" />
                  <Text
                    x={-10}
                    y={-22}
                    width={20}
                    text="N"
                    fontSize={9}
                    fontStyle="bold"
                    fill="#0f172a"
                    align="center"
                  />
                </Group>
              </Group>

              {/* Interactive Animated Building-to-Building Network Extensions */}
              {graph.edges.map((edge, edgeIdx) => {
                const isSelected = edge.cable.id === selectedCableId;
                const isHighlighted =
                  !focusSubId ||
                  edge.sourceSubId === focusSubId ||
                  edge.targetSubId === focusSubId;
                const flatCurve = sampleQuadraticBezier(edge.fromPt, edge.controlPt, edge.toPt);
                const srcTelemetry = scanTelemetryBySubId.get(edge.sourceSubId);
                const dstTelemetry = scanTelemetryBySubId.get(edge.targetSubId);
                const hasLiveScanTraffic =
                  isScanningNow ||
                  Boolean(srcTelemetry?.activeCount || dstTelemetry?.activeCount);

                const strokeClr = edge.exceedsLimit
                  ? '#dc2626'
                  : isScanningNow
                  ? '#0284c7'
                  : edge.routeColor;
                const opacity = isHighlighted ? 1 : 0.2;
                const dash =
                  edge.extensionSpec.method === 'aerial_messenger'
                    ? [10, 6]
                    : edge.cableSpec.isFiber
                    ? [14, 5]
                    : undefined;

                const pulseT1 = (scanPulsePhase + edgeIdx * 0.17) % 1;
                const pulseT2 = (pulseT1 + 0.5) % 1;
                const pulsePt1 = pointOnQuadraticBezier(edge.fromPt, edge.controlPt, edge.toPt, pulseT1);
                const pulsePt2 = pointOnQuadraticBezier(edge.fromPt, edge.controlPt, edge.toPt, pulseT2);

                return (
                  <Group key={`em-edge-${edge.cable.id}`} opacity={opacity}>
                    {/* Underground Duct / Live Scan Glow Sheath */}
                    {(edge.extensionSpec.method === 'underground_duct' || hasLiveScanTraffic) && (
                      <Line
                        points={flatCurve}
                        stroke={
                          isScanningNow
                            ? '#38bdf8'
                            : hasLiveScanTraffic
                            ? '#10b981'
                            : '#f59e0b'
                        }
                        opacity={isSelected || isScanningNow ? 0.42 : 0.22}
                        strokeWidth={isSelected || isScanningNow ? 15 : 11}
                        lineCap="round"
                        lineJoin="round"
                        listening={false}
                      />
                    )}
                    {isSelected && (
                      <Line
                        points={flatCurve}
                        stroke="#0ea5e9"
                        opacity={0.35}
                        strokeWidth={11}
                        lineCap="round"
                        listening={false}
                      />
                    )}
                    {/* Main Animated Network Cable */}
                    <Line
                      points={flatCurve}
                      stroke={strokeClr}
                      strokeWidth={isSelected ? 4.4 : 3.4}
                      hitStrokeWidth={18}
                      dash={dash}
                      dashOffset={isInteractiveFlowRunning ? -scanPulsePhase * 38 : 0}
                      lineCap="round"
                      lineJoin="round"
                      onClick={(e) => {
                        e.cancelBubble = true;
                        setSelectedCableId(edge.cable.id);
                        setSelectedSubId(null);
                      }}
                    />

                    {/* Interactive Flowing Signal Pulse Packets along the Cable */}
                    {isInteractiveFlowRunning && (
                      <Group listening={false}>
                        <KonvaCircle
                          x={pulsePt1.x}
                          y={pulsePt1.y}
                          radius={isScanningNow ? 6 : 4.6}
                          fill={isScanningNow ? '#38bdf8' : '#10b981'}
                          stroke="#ffffff"
                          strokeWidth={1.6}
                        />
                        <KonvaCircle
                          x={pulsePt2.x}
                          y={pulsePt2.y}
                          radius={isScanningNow ? 5 : 3.8}
                          fill={isScanningNow ? '#f59e0b' : strokeClr}
                          stroke="#ffffff"
                          strokeWidth={1.4}
                        />
                      </Group>
                    )}

                    {/* Midpoint Network Link Pill Badge */}
                    {layers.showCableLengths && (
                      <Label
                        x={edge.midPt.x}
                        y={edge.midPt.y}
                        onClick={(e) => {
                          e.cancelBubble = true;
                          setSelectedCableId(edge.cable.id);
                          setSelectedSubId(null);
                        }}
                      >
                        <Tag
                          fill={isSelected ? '#e0f2fe' : '#ffffff'}
                          stroke={strokeClr}
                          strokeWidth={isSelected ? 2 : 1.4}
                          cornerRadius={6}
                        />
                        <Text
                          text={`${edge.cableSpec.shortCode} • ${formatDecimal(edge.totalMeters, 0)}م`}
                          fontFamily="Arial, Tahoma, sans-serif"
                          fontSize={10.5}
                          fontStyle="bold"
                          fill={edge.exceedsLimit ? '#b91c1c' : '#0f172a'}
                          padding={4.5}
                        />
                      </Label>
                    )}
                  </Group>
                );
              })}

              {/* Draft Interactive Connection Line */}
              {toolMode === 'connect' && connectSrcNode && pointerMapPos && (
                <Line
                  points={[connectSrcNode.x, connectSrcNode.y, pointerMapPos.x, pointerMapPos.y]}
                  stroke="#059669"
                  strokeWidth={3.5}
                  dash={[10, 6]}
                  lineCap="round"
                  listening={false}
                />
              )}

              {/* Live Drag-to-Draw Exterior Blueprint Preview Box */}
              {extDraftStart && extDraftCurrent && isDrawingExteriorTool && (() => {
                const draftBox = normalizeExteriorDragBox(
                  extDraftStart,
                  extDraftCurrent,
                  exteriorPlanPpm,
                  20
                );
                const isBld = toolMode === 'drawBuilding';
                const areaM2 = Math.round(draftBox.widthM * draftBox.depthM);
                return (
                  <Group x={draftBox.x} y={draftBox.y} listening={false}>
                    <Rect
                      width={draftBox.width}
                      height={draftBox.height}
                      fill={isBld ? 'rgba(67, 56, 202, 0.16)' : 'rgba(217, 119, 6, 0.18)'}
                      stroke={isBld ? '#4338ca' : '#b45309'}
                      strokeWidth={2.4}
                      dash={[8, 4]}
                      cornerRadius={4}
                    />
                    <Rect
                      x={draftBox.width / 2 - 74}
                      y={draftBox.height / 2 - 11}
                      width={148}
                      height={22}
                      fill="#0f172a"
                      cornerRadius={5}
                    />
                    <Text
                      x={draftBox.width / 2 - 70}
                      y={draftBox.height / 2 - 6}
                      width={140}
                      text={`${draftBox.widthM}×${draftBox.depthM}م (${areaM2}م²)`}
                      fontSize={10.5}
                      fontStyle="bold"
                      fill="#ffffff"
                      align="center"
                    />
                  </Group>
                );
              })()}

              {/* Buildings: Top-Down 2D Exterior Plan Boxes OR True 3D Interactive Map Buildings */}
              {graph.buildings.map((bld) => {
                const model = model3DBySubId.get(bld.subFacility.id);
                if (!model) return null;
                const isSelected = bld.subFacility.id === selectedSubId;
                const isConnectSrc = bld.subFacility.id === connectSrcSubId;
                const isHighlighted = !focusNeighborSet || focusNeighborSet.has(bld.subFacility.id);
                const isConnected = bld.connectedLinksCount > 0;
                const scanInfo = scanTelemetryBySubId.get(bld.subFacility.id);
                const strokeClr = isConnectSrc
                  ? '#059669'
                  : isSelected
                  ? '#0284c7'
                  : bld.preset.borderStroke;

                if (mapViewMode === 'exteriorPlan') {
                  const extRect = computeBuildingExteriorRect({
                    centerX: bld.x,
                    centerY: bld.y,
                    subFacility: bld.subFacility,
                    model3D: model,
                    ppm: exteriorPlanPpm,
                  });
                  const halfW = extRect.width / 2;
                  const halfH = extRect.height / 2;
                  return (
                    <Group
                      key={`em-2d-bld-${bld.subFacility.id}`}
                      x={bld.x}
                      y={bld.y}
                      opacity={isHighlighted ? 1 : 0.3}
                      draggable={toolMode === 'select' && canDesign}
                      onClick={(e) => {
                        e.cancelBubble = true;
                        setSelectedExtElId(null);
                        handleBuildingClick(bld);
                      }}
                      onDblClick={(e) => {
                        e.cancelBubble = true;
                        enterBuildingInteriorPlan(bld.subFacility.id, '2d');
                      }}
                      onMouseEnter={(e) => {
                        setHoveredSubId(bld.subFacility.id);
                        const st = e.target.getStage();
                        if (st) st.container().style.cursor = 'pointer';
                      }}
                      onMouseLeave={(e) => {
                        setHoveredSubId(null);
                        const st = e.target.getStage();
                        if (st) st.container().style.cursor = '';
                      }}
                      onDragMove={(e) => {
                        const nx = Math.max(60, Math.min(ENTITY_MAP_W - 60, Math.round(e.target.x() / 5) * 5));
                        const ny = Math.max(70, Math.min(ENTITY_MAP_H - 90, Math.round(e.target.y() / 5) * 5));
                        e.target.x(nx);
                        e.target.y(ny);
                        setDragOverrides((prev) => ({
                          ...prev,
                          [bld.subFacility.id]: { x: nx, y: ny },
                        }));
                      }}
                      onDragEnd={(e) => {
                        const nx = Math.max(60, Math.min(ENTITY_MAP_W - 60, Math.round(e.target.x() / 5) * 5));
                        const ny = Math.max(70, Math.min(ENTITY_MAP_H - 90, Math.round(e.target.y() / 5) * 5));
                        setDragOverrides((prev) => {
                          const copy = { ...prev };
                          delete copy[bld.subFacility.id];
                          return copy;
                        });
                        updateSubFacilityCampusLayout(bld.subFacility.id, { mapX: nx, mapY: ny });
                      }}
                    >
                      {/* Architectural Ground Shadow */}
                      <Rect
                        x={-halfW + 5}
                        y={-halfH + 5}
                        width={extRect.width}
                        height={extRect.height}
                        fill="rgba(15, 23, 42, 0.14)"
                        cornerRadius={4}
                        listening={false}
                      />
                      {/* Double Exterior Structural Wall Frame */}
                      <Rect
                        x={-halfW}
                        y={-halfH}
                        width={extRect.width}
                        height={extRect.height}
                        fill={bld.preset.facadeFill}
                        stroke={strokeClr}
                        strokeWidth={isSelected ? 3.5 : 2.6}
                        cornerRadius={4}
                      />
                      <Rect
                        x={-halfW + 5}
                        y={-halfH + 5}
                        width={extRect.width - 10}
                        height={extRect.height - 10}
                        fill="rgba(255,255,255,0.6)"
                        stroke={bld.preset.roofTrimStroke}
                        strokeWidth={1.1}
                        dash={[6, 4]}
                        cornerRadius={2}
                        listening={false}
                      />
                      {/* Top Header Bar with Building Name & Code */}
                      <Rect
                        x={-halfW}
                        y={-halfH}
                        width={extRect.width}
                        height={20}
                        fill={bld.preset.headerFill}
                        cornerRadius={[4, 4, 0, 0]}
                        listening={false}
                      />
                      <Text
                        x={-halfW + 4}
                        y={-halfH + 4}
                        width={extRect.width - 8}
                        text={`${bld.subFacility.name} (${bld.subFacility.code})`}
                        fontSize={10}
                        fontStyle="bold"
                        fill="#ffffff"
                        align="center"
                        ellipsis
                        listening={false}
                      />
                      {/* Real-World Exterior Dimensions & Floors Count */}
                      <Text
                        x={-halfW + 4}
                        y={-6}
                        width={extRect.width - 8}
                        text={`${extRect.widthM}×${extRect.depthM}م • ${bld.floorsCount} أدوار`}
                        fontSize={9.5}
                        fontStyle="bold"
                        fill="#0f172a"
                        align="center"
                        listening={false}
                      />
                      <Text
                        x={-halfW + 4}
                        y={9}
                        width={extRect.width - 8}
                        text={
                          model.roomsCount > 0
                            ? `${model.roomsCount} غرفة • انقر مرتين للداخل`
                            : 'انقر مرتين للمخطط الداخلي ↵'
                        }
                        fontSize={8.5}
                        fontStyle="bold"
                        fill="#0369a1"
                        align="center"
                        listening={false}
                      />
                    </Group>
                  );
                }

                return (
                  <Group
                    key={`em-3d-bld-${bld.subFacility.id}`}
                    x={bld.x}
                    y={bld.y}
                    opacity={isHighlighted ? 1 : 0.3}
                    draggable={toolMode === 'select' && canDesign}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      setSelectedExtElId(null);
                      handleBuildingClick(bld);
                    }}
                    onDblClick={(e) => {
                      e.cancelBubble = true;
                      enterBuildingInteriorPlan(bld.subFacility.id, '2d');
                    }}
                    onMouseEnter={(e) => {
                      setHoveredSubId(bld.subFacility.id);
                      const st = e.target.getStage();
                      if (st) st.container().style.cursor = 'pointer';
                    }}
                    onMouseLeave={(e) => {
                      setHoveredSubId(null);
                      const st = e.target.getStage();
                      if (st) st.container().style.cursor = '';
                    }}
                    onDragMove={(e) => {
                      const nx = Math.max(60, Math.min(ENTITY_MAP_W - 60, Math.round(e.target.x() / 10) * 10));
                      const ny = Math.max(70, Math.min(ENTITY_MAP_H - 90, Math.round(e.target.y() / 10) * 10));
                      e.target.x(nx);
                      e.target.y(ny);
                      setDragOverrides((prev) => ({
                        ...prev,
                        [bld.subFacility.id]: { x: nx, y: ny },
                      }));
                    }}
                    onDragEnd={(e) => {
                      const nx = Math.max(60, Math.min(ENTITY_MAP_W - 60, Math.round(e.target.x() / 10) * 10));
                      const ny = Math.max(70, Math.min(ENTITY_MAP_H - 90, Math.round(e.target.y() / 10) * 10));
                      setDragOverrides((prev) => {
                        const copy = { ...prev };
                        delete copy[bld.subFacility.id];
                        return copy;
                      });
                      updateSubFacilityCampusLayout(bld.subFacility.id, {
                        mapX: nx,
                        mapY: ny,
                      });
                    }}
                  >
                    {/* Live Radar Sweep Ring around Hub / Active Buildings during Network Scan */}
                    {isScanningNow && (bld.isHub || isConnected) && (
                      <KonvaCircle
                        radius={36 + scanPulsePhase * 42}
                        stroke={bld.isHub ? '#f59e0b' : '#0ea5e9'}
                        strokeWidth={2.2}
                        opacity={Math.max(0.05, 0.75 * (1 - scanPulsePhase))}
                        listening={false}
                      />
                    )}

                    {/* Ground Isometric Shadow */}
                    <Line
                      points={model.shadowPolygon.flatMap((p) => [p.x, p.y])}
                      closed
                      fill="rgba(15, 23, 42, 0.16)"
                      listening={false}
                    />

                    {/* Base Concrete Plinth Slab */}
                    <Line
                      points={model.plinthLeft.flatMap((p) => [p.x, p.y])}
                      closed
                      fill="#94a3b8"
                      stroke={strokeClr}
                      strokeWidth={1.1}
                      lineJoin="round"
                    />
                    <Line
                      points={model.plinthRight.flatMap((p) => [p.x, p.y])}
                      closed
                      fill="#64748b"
                      stroke={strokeClr}
                      strokeWidth={1.1}
                      lineJoin="round"
                    />
                    <Line
                      points={model.plinthTop.flatMap((p) => [p.x, p.y])}
                      closed
                      fill={isSelected ? '#dbeafe' : '#e2e8f0'}
                      stroke={strokeClr}
                      strokeWidth={isSelected || isConnectSrc ? 2.2 : 1.2}
                      lineJoin="round"
                    />

                    {/* Stacked 3D Exterior Floor Stories (Exterior Shell + Real Doors/Exits & Windows only) */}
                    {model.stories.map((st, sIdx) => (
                      <Group key={`em-st-${st.floorId}`}>
                        {/* Front-Left Exterior Wall (+Y South Facade) */}
                        <Line
                          points={st.leftWall.flatMap((p) => [p.x, p.y])}
                          closed
                          fill={
                            model.hasBuiltDetails
                              ? bld.preset.facadeFill
                              : '#f1f5f9'
                          }
                          stroke={strokeClr}
                          strokeWidth={1.3}
                          dash={model.hasBuiltDetails ? undefined : [4, 3]}
                          lineJoin="round"
                        />
                        {/* Front-Right Shaded Exterior Wall (+X East Facade) */}
                        <Line
                          points={st.rightWall.flatMap((p) => [p.x, p.y])}
                          closed
                          fill={
                            model.hasBuiltDetails
                              ? bld.preset.sideWallFill
                              : '#cbd5e1'
                          }
                          stroke={strokeClr}
                          strokeWidth={1.3}
                          dash={model.hasBuiltDetails ? undefined : [4, 3]}
                          lineJoin="round"
                        />

                        {/* Real Exterior Architectural Features Added in the Floorplan (Doors/Exits & Windows) */}
                        {st.features.map((ft, fIdx) => {
                          const isDoor = ft.kind === 'door' || ft.kind === 'door_double';
                          const isWin = ft.kind === 'window';
                          return (
                            <Group key={`ft-${sIdx}-${fIdx}`} listening={false}>
                              <Line
                                points={ft.quad.flatMap((p) => [p.x, p.y])}
                                closed
                                fill={
                                  isDoor
                                    ? '#1e293b'
                                    : isWin
                                    ? '#38bdf8'
                                    : ft.face === 'left'
                                    ? bld.preset.windowFill
                                    : bld.preset.sideWindowFill
                                }
                                opacity={isDoor ? 0.92 : isWin ? 0.85 : 0.45}
                                stroke={
                                  isDoor
                                    ? '#f59e0b'
                                    : isWin
                                    ? '#0369a1'
                                    : bld.preset.windowStroke
                                }
                                strokeWidth={isDoor || isWin ? 1.1 : 0.7}
                                lineJoin="round"
                              />
                              {ft.canopy && (
                                <Line
                                  points={ft.canopy.flatMap((p) => [p.x, p.y])}
                                  closed
                                  fill={bld.preset.headerFill}
                                  stroke="#ffffff"
                                  strokeWidth={0.6}
                                />
                              )}
                            </Group>
                          );
                        })}
                      </Group>
                    ))}

                    {/* 3D Exterior Roof Face */}
                    <Line
                      points={model.roofFace.flatMap((p) => [p.x, p.y])}
                      closed
                      fill={model.hasBuiltDetails ? bld.preset.roofFill : '#e2e8f0'}
                      stroke={strokeClr}
                      strokeWidth={isSelected || isConnectSrc ? 2.2 : 1.5}
                      lineJoin="round"
                    />

                    {/* Real Rooftop Details & Stepped Partial Upper-Floor Rooms Derived from Floorplan */}
                    {model.roofBoxes.map((rb, rbIdx) => {
                      const isPartialStory = rb.kind === 'partial_story';
                      return (
                        <Group key={`rb-${rbIdx}`} listening={false}>
                          <Line
                            points={rb.leftFace.flatMap((p) => [p.x, p.y])}
                            closed
                            fill={
                              isPartialStory
                                ? bld.preset.facadeFill
                                : rb.kind === 'penthouse'
                                ? '#94a3b8'
                                : '#64748b'
                            }
                            stroke={isPartialStory ? strokeClr : '#334155'}
                            strokeWidth={isPartialStory ? 1.2 : 0.9}
                            lineJoin="round"
                          />
                          <Line
                            points={rb.rightFace.flatMap((p) => [p.x, p.y])}
                            closed
                            fill={
                              isPartialStory
                                ? bld.preset.sideWallFill
                                : rb.kind === 'penthouse'
                                ? '#64748b'
                                : '#475569'
                            }
                            stroke={isPartialStory ? strokeClr : '#1e293b'}
                            strokeWidth={isPartialStory ? 1.2 : 0.9}
                            lineJoin="round"
                          />
                          <Line
                            points={rb.topFace.flatMap((p) => [p.x, p.y])}
                            closed
                            fill={
                              isPartialStory
                                ? bld.preset.roofFill
                                : rb.kind === 'penthouse'
                                ? '#cbd5e1'
                                : '#94a3b8'
                            }
                            stroke={isPartialStory ? strokeClr : '#334155'}
                            strokeWidth={isPartialStory ? 1.3 : 0.9}
                            lineJoin="round"
                          />
                        </Group>
                      );
                    })}

                    {/* Rooftop Fiber / Core Telecom Mast */}
                    {model.fiberMast && (
                      <Group listening={false}>
                        <Line
                          points={[
                            model.fiberMast[0].x,
                            model.fiberMast[0].y,
                            model.fiberMast[1].x,
                            model.fiberMast[1].y,
                          ]}
                          stroke="#1e3a8a"
                          strokeWidth={2.2}
                          lineCap="round"
                        />
                        <KonvaCircle
                          x={model.fiberMast[1].x}
                          y={model.fiberMast[1].y}
                          radius={3.2}
                          fill={isScanningNow ? '#38bdf8' : '#f59e0b'}
                          stroke="#ffffff"
                          strokeWidth={1}
                        />
                      </Group>
                    )}

                    {/* Exterior Ground-Level Fiber / Network Demarcation Box (ER) */}
                    <KonvaCircle
                      x={model.entryDemarcPoint.x}
                      y={model.entryDemarcPoint.y}
                      radius={4.5}
                      fill={isConnected ? '#10b981' : '#94a3b8'}
                      stroke="#ffffff"
                      strokeWidth={1.6}
                      listening={false}
                    />

                    {/* Hub Badge OR Live Active Scan Count Badge above Roof */}
                    {(bld.isHub || (scanInfo && scanInfo.activeCount > 0)) && (
                      <Group x={0} y={model.topApexY - 12} listening={false}>
                        <Rect
                          x={-52}
                          y={-10}
                          width={104}
                          height={18}
                          fill={scanInfo && scanInfo.activeCount > 0 ? '#d1fae5' : '#fef3c7'}
                          stroke={scanInfo && scanInfo.activeCount > 0 ? '#059669' : '#d97706'}
                          strokeWidth={1.3}
                          cornerRadius={8}
                        />
                        <Text
                          x={-50}
                          y={-6}
                          width={100}
                          text={
                            scanInfo && scanInfo.activeCount > 0
                              ? `● ${scanInfo.activeCount} جهاز نشط`
                              : '★ المشغّل الرئيسي'
                          }
                          fontFamily="Arial, Tahoma, sans-serif"
                          fontSize={9}
                          fontStyle="bold"
                          fill={scanInfo && scanInfo.activeCount > 0 ? '#065f46' : '#92400e'}
                          align="center"
                        />
                      </Group>
                    )}

                    {/* Building Name & Live Blueprint Exterior Details Plate below 3D Model */}
                    <Group x={0} y={model.bottomApexY + 8} listening={false}>
                      <Rect
                        x={-88}
                        y={0}
                        width={176}
                        height={38}
                        fill="rgba(255,255,255,0.96)"
                        stroke={isSelected ? '#0284c7' : bld.preset.borderStroke}
                        strokeWidth={isSelected ? 2 : 1.3}
                        cornerRadius={8}
                        shadowColor="rgba(15,23,42,0.12)"
                        shadowBlur={6}
                        shadowOffsetY={2}
                      />
                      <Text
                        x={-82}
                        y={4}
                        width={164}
                        text={`${bld.subFacility.name} [${bld.subFacility.code}]`}
                        fontFamily="Arial, Tahoma, sans-serif"
                        fontSize={10.5}
                        fontStyle="bold"
                        fill="#0f172a"
                        align="center"
                        ellipsis
                      />
                      <Text
                        x={-82}
                        y={20}
                        width={164}
                        text={model.detailSummaryAr}
                        fontFamily="Arial, Tahoma, sans-serif"
                        fontSize={8.8}
                        fontStyle="bold"
                        fill="#475569"
                        align="center"
                        ellipsis
                      />
                    </Group>
                  </Group>
                );
              })}
            </Layer>
          </Stage>

          {/* Unified Non-Overlapping Bottom Overlay Stack (Toast above Zoom + Legend row) */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col gap-2">
            {notice && (
              <div className="flex justify-center">
                <div
                  className={`pointer-events-auto rounded-xl border px-4 py-2 text-xs font-bold shadow-lg ${
                    notice.kind === 'err'
                      ? 'border-rose-300 bg-rose-50 text-rose-900'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  }`}
                >
                  {notice.text}
                </div>
              </div>
            )}

            <div className="flex flex-wrap-reverse items-end justify-between gap-2">
              {/* Bottom-Right Map Legend (Start in RTL) */}
              <div className="pointer-events-auto hidden sm:flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-md backdrop-blur">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  <span>نقطة دخول / متصل</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-800 border border-amber-500" />
                  <span>مخرج / باب بالمخطط</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs bg-sky-400 border border-sky-700" />
                  <span>نافذة بالمخطط</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-cyan-500" />
                  <span>نبض مسح وتدفق حي</span>
                </span>
              </div>

              {/* Bottom-Left Zoom Controls (End in RTL) */}
              <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-300 bg-white/95 p-1 text-xs shadow-md backdrop-blur">
                <button
                  type="button"
                  title="تكبير"
                  onClick={() => setViewScale((s) => Math.min(2.8, s * 1.15))}
                  className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomIn className="h-4 w-4 text-slate-800" />
                </button>
                <span className="font-mono-tech min-w-[44px] text-center text-[11px] font-bold">
                  {Math.round(viewScale * 100)}%
                </span>
                <button
                  type="button"
                  title="تصغير"
                  onClick={() => setViewScale((s) => Math.max(0.3, s / 1.15))}
                  className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomOut className="h-4 w-4 text-slate-800" />
                </button>
                <button
                  type="button"
                  title="ملاءمة الخريطة للشاشة"
                  onClick={() => fitMapToViewport()}
                  className="flex items-center gap-1 rounded-lg border-r border-slate-200 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-50 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>ملاءمة</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Left Entity Map Inspector Sidebar */}
        <aside className="w-80 shrink-0 overflow-y-auto border-r border-slate-300 bg-white p-3 text-xs">
          {selectedBuilding && selectedBuilding3D ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1.5 font-extrabold text-sky-950">
                  <Building2 className="h-4 w-4 text-sky-700" />
                  <span className="truncate">{selectedBuilding.subFacility.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSubId(null)}
                  className="rounded p-1 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>

              {/* Live Exterior Details Reflected from Blueprint */}
              <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-2.5 space-y-1.5">
                <div className="font-extrabold text-sky-950">
                  تفاصيل المبنى المنعكسة من المخطط الهندسي
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
                  <div className="rounded-lg bg-white p-1 border border-slate-200">
                    <div className="text-slate-500">الأدوار</div>
                    <div className="font-mono-tech font-extrabold">{selectedBuilding.floorsCount}</div>
                  </div>
                  <div className="rounded-lg bg-white p-1 border border-slate-200">
                    <div className="text-slate-500">الغرف</div>
                    <div className="font-mono-tech font-extrabold">{selectedBuilding3D.roomsCount}</div>
                  </div>
                  <div className="rounded-lg bg-white p-1 border border-slate-200">
                    <div className="text-slate-500">المخارج</div>
                    <div className="font-mono-tech font-extrabold">{selectedBuilding3D.doorsCount}</div>
                  </div>
                  <div className="rounded-lg bg-white p-1 border border-slate-200">
                    <div className="text-slate-500">النوافذ</div>
                    <div className="font-mono-tech font-extrabold">{selectedBuilding3D.windowsCount}</div>
                  </div>
                  <div className="rounded-lg bg-white p-1 border border-slate-200">
                    <div className="text-slate-500">التكييف</div>
                    <div className="font-mono-tech font-extrabold">{selectedBuilding3D.hvacCount}</div>
                  </div>
                  <div className="rounded-lg bg-white p-1 border border-slate-200">
                    <div className="text-slate-500">الروابط</div>
                    <div className="font-mono-tech font-extrabold text-emerald-700">
                      {selectedBuilding.connectedLinksCount}
                    </div>
                  </div>
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  المسطح: {selectedBuilding3D.footprintWidthM}م × {selectedBuilding3D.footprintDepthM}م
                  {selectedBuilding3D.hasBulkhead ? ' • بيت درج/مصعد' : ''}
                </div>
              </div>

              {/* Live Scan Devices for this Building */}
              {selectedBuildingScan && selectedBuildingScan.devices.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between font-extrabold text-emerald-950">
                    <span className="flex items-center gap-1">
                      <Radar className="h-3.5 w-3.5 text-emerald-700" />
                      <span>أجهزة المسح النشطة</span>
                    </span>
                    <span className="font-mono-tech rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] text-white">
                      {selectedBuildingScan.activeCount} نشط
                    </span>
                  </div>
                  <div className="max-h-28 space-y-1 overflow-y-auto">
                    {selectedBuildingScan.devices.slice(0, 6).map((dev) => (
                      <div
                        key={dev.id}
                        className="flex items-center justify-between rounded bg-white px-2 py-1 text-[10px] border border-emerald-100"
                      >
                        <span className="font-mono-tech font-bold text-slate-900">
                          {dev.ipAddress}
                        </span>
                        <span className="truncate max-w-[115px] text-slate-600">
                          {dev.hostname || dev.vendor || dev.deviceCategory}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-slate-700">نمط الواجهة ولون المبنى</label>
                <select
                  disabled={!canDesign}
                  value={selectedBuilding.subFacility.buildingGraphicStyle ?? 'auto'}
                  onChange={(e) =>
                    updateSubFacilityCampusLayout(selectedBuilding.subFacility.id, {
                      buildingGraphicStyle: e.target.value as BuildingGraphicStyle,
                    })
                  }
                  className="w-full rounded-lg border border-indigo-300 bg-indigo-50/40 px-2.5 py-1.5 font-bold text-black focus:border-indigo-600 focus:outline-none"
                >
                  {BUILDING_GRAPHIC_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              {/* Connected Neighbor Buildings */}
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="font-extrabold text-slate-900">
                  المباني المتصلة عبر الشبكة ({selectedBuildingEdges.length})
                </div>
                {selectedBuildingEdges.length === 0 ? (
                  <div className="text-[11px] text-slate-500">
                    هذا المبنى غير مرتبط بشبكة مبنى آخر بعد.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedBuildingEdges.map((ed) => {
                      const isSource = ed.sourceSubId === selectedBuilding.subFacility.id;
                      const peerSubId = isSource ? ed.targetSubId : ed.sourceSubId;
                      const peerName = isSource ? ed.targetBuildingName : ed.sourceBuildingName;
                      return (
                        <div
                          key={ed.cable.id}
                          className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              const peerNode = graph.buildings.find(
                                (b) => b.subFacility.id === peerSubId
                              );
                              if (peerNode) focusBuildingOnMap(peerNode);
                            }}
                            className="min-w-0 flex-1 text-right cursor-pointer"
                          >
                            <div className="truncate font-extrabold text-slate-900 hover:text-sky-700">
                              ⇄ {peerName}
                            </div>
                            <div className="truncate text-[10px] font-semibold text-slate-600">
                              {ed.cableSpec.shortCode} • {formatDecimal(ed.totalMeters, 1)}م
                            </div>
                          </button>
                          {canDesign && (
                            <button
                              type="button"
                              onClick={() => deleteCable(ed.cable.id)}
                              title="فصل الارتباط"
                              className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              فصل ×
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {canDesign && graph.buildings.length > 1 && (
                  <div className="border-t border-slate-200 pt-2 space-y-1.5">
                    <label className="block text-[10.5px] font-bold text-emerald-900">
                      + ربط مباشر مع مبنى آخر:
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={quickLinkTargetSubId}
                        onChange={(e) => setQuickLinkTargetSubId(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      >
                        <option value="">-- اختر مبنى --</option>
                        {graph.buildings
                          .filter((b) => b.subFacility.id !== selectedBuilding.subFacility.id)
                          .map((b) => (
                            <option key={b.subFacility.id} value={b.subFacility.id}>
                              {b.subFacility.name} [{b.subFacility.code}]
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!quickLinkTargetSubId}
                        onClick={() => {
                          if (!quickLinkTargetSubId) return;
                          linkTwoBuildings(selectedBuilding.subFacility.id, quickLinkTargetSubId);
                          setQuickLinkTargetSubId('');
                        }}
                        className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
                      >
                        ربط
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Editable Exterior Building Dimensions (live-synced with 3D Map & Interior Building Footprint!) */}
              {canDesign && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2">
                  <div className="font-extrabold text-indigo-950">
                    أبعاد المخطط الخارجي للمبنى (مرتبط بالداخلي والخريطة)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-slate-700">
                        العرض الخارجي (متر)
                      </label>
                      <input
                        type="number"
                        min={6}
                        max={120}
                        step={1}
                        dir="ltr"
                        value={
                          selectedBuilding.subFacility.exteriorWidthM ??
                          selectedBuilding3D.footprintWidthM
                        }
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 6) {
                            updateBuildingExteriorDimensions(selectedBuilding.subFacility.id, {
                              exteriorWidthM: val,
                              syncInteriorFootprint: true,
                            });
                          }
                        }}
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-slate-700">
                        الطول الخارجي (متر)
                      </label>
                      <input
                        type="number"
                        min={6}
                        max={120}
                        step={1}
                        dir="ltr"
                        value={
                          selectedBuilding.subFacility.exteriorDepthM ??
                          selectedBuilding3D.footprintDepthM
                        }
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 6) {
                            updateBuildingExteriorDimensions(selectedBuilding.subFacility.id, {
                              exteriorDepthM: val,
                              syncInteriorFootprint: true,
                            });
                          }
                        }}
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Quick Navigation into Selected Building Interior Plan */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => enterBuildingInteriorPlan(selectedBuilding.subFacility.id, '2d')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2.5 font-extrabold text-white hover:bg-emerald-800 shadow-xs cursor-pointer"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>التحول لداخل المبنى (الغرف والمخارج والملحقات) ←</span>
                </button>
                <button
                  type="button"
                  onClick={() => enterBuildingInteriorPlan(selectedBuilding.subFacility.id, 'iso25d')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-3 py-2 font-bold text-white hover:bg-indigo-800 cursor-pointer"
                >
                  <Box className="h-4 w-4" />
                  <span>فتح المبنى بالمنظور الأيزومتري (2.5D)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActivePage('campus')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <GitBranch className="h-3.5 w-3.5 text-sky-700" />
                  <span>فتح في مخطط الربط التفصيلي</span>
                </button>

                {canDesign && subFacilities.length > 1 && (
                  confirmDeleteSubId === selectedBuilding.subFacility.id ? (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-2 space-y-1.5">
                      <div className="text-[11px] font-extrabold text-rose-900">
                        هل أنت متأكد من حذف المبنى «{selectedBuilding.subFacility.name}» وجميع أدواره؟
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const removedName = selectedBuilding.subFacility.name;
                            deleteSubFacility(selectedBuilding.subFacility.id);
                            setSelectedSubId(null);
                            setConfirmDeleteSubId(null);
                            if (justDrawnSubId === selectedBuilding.subFacility.id) {
                              setJustDrawnSubId(null);
                            }
                            showToast('ok', `تم حذف المبنى "${removedName}" من الكيان بنجاح`);
                          }}
                          className="rounded-lg bg-rose-700 py-1.5 text-[11px] font-extrabold text-white hover:bg-rose-800 cursor-pointer"
                        >
                          نعم، حذف المبنى
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSubId(null)}
                          className="rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSubId(selectedBuilding.subFacility.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف هذا المبنى (أُضيف بالخطأ)</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ) : selectedExtElement ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                  <PenTool className="h-4 w-4 text-amber-700" />
                  <span>{EXTERIOR_ELEMENT_SPECS[selectedExtElement.kind].labelAr}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedExtElId(null)}
                  className="rounded p-1 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>

              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-800">
                    اسم العنصر الخارجي
                  </label>
                  <input
                    type="text"
                    value={selectedExtElement.name}
                    onChange={(e) =>
                      updateExteriorSiteElement(selectedExtElement.id, { name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-amber-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-slate-700">
                      العرض (متر)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={300}
                      dir="ltr"
                      value={Math.round((selectedExtElement.width / exteriorPlanPpm) * 10) / 10}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        if (Number.isFinite(m) && m >= 2) {
                          updateExteriorSiteElement(selectedExtElement.id, {
                            width: Math.round(m * exteriorPlanPpm),
                          });
                        }
                      }}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-slate-700">
                      الطول (متر)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={200}
                      dir="ltr"
                      value={Math.round((selectedExtElement.height / exteriorPlanPpm) * 10) / 10}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        if (Number.isFinite(m) && m >= 2) {
                          updateExteriorSiteElement(selectedExtElement.id, {
                            height: Math.round(m * exteriorPlanPpm),
                          });
                        }
                      }}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    />
                  </div>
                </div>
                <div className="text-[10px] font-semibold text-amber-900">
                  يظهر هذا العنصر تلقائياً على الخريطة التفاعلية ثلاثية الأبعاد.
                </div>
              </div>

              {canDesign && (
                <button
                  type="button"
                  onClick={() => {
                    deleteExteriorSiteElement(selectedExtElement.id);
                    setSelectedExtElId(null);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>حذف العنصر الخارجي</span>
                </button>
              )}
            </div>
          ) : selectedEdge ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1.5 font-extrabold text-sky-950">
                  <Cable className="h-4 w-4 text-sky-700" />
                  <span>تفاصيل الربط الشبكي بين المبنيين</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCableId(null)}
                  className="rounded p-1 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>

              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div>
                  <span className="text-[10px] font-bold text-slate-500">المبنى المصدر:</span>
                  <div className="font-extrabold text-slate-900">
                    {selectedEdge.sourceBuildingName} • {selectedEdge.sourceElementName}
                  </div>
                  <div className="text-[10px] text-slate-600">{selectedEdge.sourceFloorName}</div>
                </div>
                <div className="h-px bg-slate-200" />
                <div>
                  <span className="text-[10px] font-bold text-slate-500">المبنى الهدف:</span>
                  <div className="font-extrabold text-slate-900">
                    {selectedEdge.targetBuildingName} • {selectedEdge.targetElementName}
                  </div>
                  <div className="text-[10px] text-slate-600">{selectedEdge.targetFloorName}</div>
                </div>
              </div>

              {selectedEdge.exceedsLimit && (
                <div className="flex items-start gap-1.5 rounded-xl border border-rose-300 bg-rose-50 p-2 text-[11px] font-bold text-rose-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    المسافة ({formatDecimal(selectedEdge.totalMeters, 1)}م) تتجاوز حد{' '}
                    {selectedEdge.cableSpec.shortCode}.
                  </span>
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-slate-700">نوع الكيبل / الألياف</label>
                <select
                  disabled={!canDesign}
                  value={selectedEdge.cableSpec.type}
                  onChange={(e) =>
                    updateCableMeta(selectedEdge.cable.id, {
                      cableType: e.target.value as CableType,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black"
                >
                  {CABLE_CATEGORY_GROUPS.map((grp) => (
                    <optgroup key={grp.category} label={grp.label}>
                      {CABLE_TYPE_SPECS.filter((sp) => sp.category === grp.category).map((sp) => (
                        <option key={sp.type} value={sp.type}>
                          {sp.labelAr}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">طريقة التمديد</label>
                <select
                  disabled={!canDesign}
                  value={selectedEdge.extensionSpec.method}
                  onChange={(e) =>
                    updateCableMeta(selectedEdge.cable.id, {
                      extensionMethod: e.target.value as CableExtensionMethod,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black"
                >
                  {CABLE_EXTENSION_SPECS.map((ext) => (
                    <option key={ext.method} value={ext.method}>
                      {ext.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  المسافة الخارجية بين المبنيين (متر)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={!canDesign}
                  value={editEdgeMeters}
                  onChange={(e) => {
                    setEditEdgeMeters(e.target.value);
                    const num = parseLocaleNumber(e.target.value);
                    if (num !== null && num >= 0) {
                      updateCableMeta(selectedEdge.cable.id, { interBuildingMeters: num });
                    }
                  }}
                  className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black"
                />
              </div>

              {canDesign && (
                <button
                  type="button"
                  onClick={() => {
                    deleteCable(selectedEdge.cable.id);
                    setSelectedCableId(null);
                    showToast('ok', 'تم حذف مسار الربط بين المبنيين');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>حذف مسار الربط</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 font-extrabold text-sky-950">
                <MapIcon className="h-4 w-4 text-sky-700" />
                <span>خريطة الكيان 3D والتمديدات التفاعلية</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-center">
                  <div className="text-[10px] font-bold text-slate-600">مباني الكيان</div>
                  <div className="font-mono-tech text-base font-extrabold text-black">
                    {graph.stats.totalBuildings}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2 text-center">
                  <div className="text-[10px] font-bold text-emerald-800">متصلة بالشبكة</div>
                  <div className="font-mono-tech text-base font-extrabold text-emerald-950">
                    {graph.stats.connectedBuildings} / {graph.stats.totalBuildings}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2 text-center">
                  <div className="text-[10px] font-bold text-amber-900">ألياف بين المباني</div>
                  <div className="font-mono-tech text-sm font-extrabold text-amber-950">
                    {formatDecimal(graph.stats.totalFiberMeters, 1)} م
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-200 bg-cyan-50/70 p-2 text-center">
                  <div className="text-[10px] font-bold text-cyan-900">أجهزة المسح النشطة</div>
                  <div className="font-mono-tech text-sm font-extrabold text-cyan-950">
                    {totalScannedActive} جهاز
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-bold text-slate-700">
                  مجسمات مباني الكيان ({graph.buildings.length})
                </div>
                <div className="space-y-1.5">
                  {graph.buildings.map((bld) => {
                    const m3d = model3DBySubId.get(bld.subFacility.id);
                    const sc = scanTelemetryBySubId.get(bld.subFacility.id);
                    return (
                      <button
                        key={bld.subFacility.id}
                        type="button"
                        onClick={() => focusBuildingOnMap(bld)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-right hover:border-sky-400 hover:bg-sky-50 cursor-pointer"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                sc && sc.activeCount > 0
                                  ? '#10b981'
                                  : bld.connectedLinksCount > 0
                                  ? '#0284c7'
                                  : '#94a3b8',
                            }}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-extrabold text-slate-900">
                              {bld.subFacility.name}
                            </div>
                            <div className="truncate text-[10px] font-semibold text-slate-600">
                              {m3d?.detailSummaryAr ?? `${bld.floorsCount} أدوار`}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-tech shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900 border border-slate-200">
                          {bld.connectedLinksCount} رابط
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-2.5 text-[11px] font-semibold text-sky-950">
                <div className="flex items-center gap-1.5 font-extrabold mb-1">
                  <Layers className="h-3.5 w-3.5 text-sky-700" />
                  <span>التفاصيل ثلاثية الأبعاد التلقائية</span>
                </div>
                تعكس كل بناية ثلاثية الأبعاد على الخريطة مسطح البناء والأدوار والمخارج والنوافذ
                والتكييف المضافة في مخططها الهندسي (من الخارج فقط)، وتتفاعل التمديدات بالنبض الحي
                عند تشغيل المسح الشبكي.
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Add Building Modal */}
      {showAddBldModal && activeLocalModalId === 'entityMap:addBuilding' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateBuilding}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-300 bg-white p-5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="text-sm font-extrabold text-sky-900">إضافة مبنى جديد لخريطة الكيان</h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddBldModal(false);
                  setActiveLocalModal(null, 'entityMap:addBuilding');
                }}
                className="rounded p-1 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block font-bold">اسم المبنى</label>
              <input
                type="text"
                required
                value={newBldName}
                onChange={(e) => setNewBldName(e.target.value)}
                placeholder="مثال: المبنى الإداري أو مبنى الاتصالات"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-bold">الرمز (Code)</label>
                <input
                  type="text"
                  value={newBldCode}
                  onChange={(e) => setNewBldCode(e.target.value)}
                  placeholder={`B${subFacilities.length + 1}`}
                  className="font-mono-tech w-full rounded-lg border border-slate-300 px-3 py-1.5 font-bold uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">عدد الأدوار</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={newBldFloors}
                  onChange={(e) => setNewBldFloors(Math.max(1, Number(e.target.value) || 1))}
                  className="font-mono-tech w-full rounded-lg border border-slate-300 px-3 py-1.5 font-bold"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold">نمط الواجهة واللون</label>
              <select
                value={newBldStyle}
                onChange={(e) => setNewBldStyle(e.target.value as BuildingGraphicStyle)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-black"
              >
                {BUILDING_GRAPHIC_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddBldModal(false);
                  setActiveLocalModal(null, 'entityMap:addBuilding');
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-bold hover:bg-slate-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-1.5 font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                إضافة بمسطح بناء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
