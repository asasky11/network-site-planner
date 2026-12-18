import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Circle as KonvaCircle,
  Group,
  Label,
  Layer,
  Line,
  Rect,
  Shape,
  Stage,
  Tag,
  Text,
} from 'react-konva';
import {
  Box,
  Building2,
  Cable,
  Camera,
  Compass,
  Eye,
  FileDown,
  Hand,
  Layers,
  Lock,
  Map as MapIcon,
  Maximize2,
  Printer,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { SiteKeyLegendCard } from './SiteKeyLegendCard';
import { exportIsometricBlueprintPdf } from '../utils/projectExport';
import { isStairSymbolType } from '../utils/staircase';
import { ElementType, Point } from '../types/network';
import {
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  midpointOfPolyline,
  MIN_LABEL_FONT_SIZE,
} from '../utils/geometry';
import {
  buildIsometricBuildingScene,
  buildIsometricCampusScene,
  ISO_WALL_MATERIAL_THEMES,
  IsoCableGeometry,
  IsoCableRoutingMode,
  IsoFloorLayer,
  IsoWallMaterialTheme,
  normalizeRotationDeg,
} from '../utils/isometricProjection';

const ELEMENT_TYPE_AR: Record<ElementType, string> = {
  rack: 'كابينة شبكة / راك',
  switch: 'سويتش شبكة',
  server: 'خادم / سيرفر',
  fiber: 'موزّع ألياف بصرية',
  wallJack: 'نقطة شبكة جدارية (RJ45)',
  wifiAp: 'نقطة Wi-Fi',
  computer: 'جهاز كمبيوتر',
  printer: 'طابعة شبكية',
};

type IsoScopeMode = 'campus' | 'building' | 'activeFloor';

const MIN_ZOOM = 0.12;
const MAX_ZOOM = 8.0;

export const IsometricBuildingCanvas: React.FC = () => {
  const sites = usePlannerStore((s) => s.sites);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const activeSubFacilityId = usePlannerStore((s) => s.activeSubFacilityId);
  const selectedElementId = usePlannerStore((s) => s.selectedElementId);
  const selectedRoomId = usePlannerStore((s) => s.selectedRoomId);
  const selectedCableId = usePlannerStore((s) => s.selectedCableId);

  const switchSubFacility = usePlannerStore((s) => s.switchSubFacility);
  const switchSite = usePlannerStore((s) => s.switchSite);
  const setSelectedElement = usePlannerStore((s) => s.setSelectedElement);
  const setSelectedRoom = usePlannerStore((s) => s.setSelectedRoom);
  const setSelectedCable = usePlannerStore((s) => s.setSelectedCable);
  const selectedBuildingSymbolId = usePlannerStore((s) => s.selectedBuildingSymbolId);
  const setSelectedBuildingSymbol = usePlannerStore((s) => s.setSelectedBuildingSymbol);
  const setFloorplanViewMode = usePlannerStore((s) => s.setFloorplanViewMode);
  const facility = usePlannerStore((s) => s.facility);
  const setPrintJobConfig = usePlannerStore((s) => s.setPrintJobConfig);
  const setPrintModalOpen = usePlannerStore((s) => s.setPrintModalOpen);
  const isPlanLocked = usePlannerStore((s) => s.isPlanLocked);
  const togglePlanLocked = usePlannerStore((s) => s.togglePlanLocked);
  const showSiteLegend = usePlannerStore((s) => s.layers.showSiteLegend ?? true);
  const isAnyModalOpen = usePlannerStore(
    (s) =>
      s.isBomModalOpen ||
      s.isEntityReportModalOpen ||
      s.isPrintModalOpen ||
      s.isFacilityModalOpen ||
      s.isAdminPanelOpen ||
      Boolean(s.inspectedSpecTarget) ||
      Boolean(s.networkPointTestTarget) ||
      Boolean(s.activeLocalModalId)
  );
  const [isExportingIsoPdf, setIsExportingIsoPdf] = useState(false);

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];
  const activeSub =
    subFacilities.find((sf) => sf.id === (activeSite?.subFacilityId ?? activeSubFacilityId)) ??
    subFacilities[0];

  const buildingFloors = useMemo(() => {
    const subId = activeSite?.subFacilityId ?? activeSubFacilityId;
    const matched = sites
      .filter((s) => (subId ? s.subFacilityId === subId : true))
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    return matched.length > 0 ? matched : activeSite ? [activeSite] : [];
  }, [activeSite, activeSubFacilityId, sites]);

  const [scopeMode, setScopeMode] = useState<IsoScopeMode>(() =>
    buildingFloors.length > 1 ? 'building' : 'activeFloor'
  );
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [wallHeight, setWallHeight] = useState<number>(36);
  // Extra vertical air gap between stacked floors: 0 = flush real building (each floor directly on top of the floor below!)
  const [floorGap, setFloorGap] = useState<number>(0);
  const [wallOpacity, setWallOpacity] = useState<number>(0.72);
  const slabThickness = 8;
  const effectiveFloorSpacing = Math.max(20, wallHeight + slabThickness) + floorGap;
  const [cableRoutingMode, setCableRoutingMode] = useState<IsoCableRoutingMode>('wall');
  const [wallMaterial, setWallMaterial] = useState<IsoWallMaterialTheme>('modern_gypsum');
  const [interactionMode, setInteractionMode] = useState<'pan' | 'rotate'>('pan');
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [showCables, setShowCables] = useState<boolean>(true);
  const [hoveredTip, setHoveredTip] = useState<{ title: string; subtitle: string } | null>(null);

  // Orbit rotation drag state (works via Rotate mode, Shift+Drag, or Right-Click Drag)
  const orbitDragRef = useRef<{ active: boolean; startX: number; startAngle: number }>({
    active: false,
    startX: 0,
    startAngle: 0,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [stageSize, setStageSize] = useState({ width: 920, height: 640 });
  const [viewScale, setViewScale] = useState(0.85);
  const [stagePos, setStagePos] = useState({ x: 460, y: 320 });

  const targetFloors = useMemo(
    () =>
      scopeMode === 'building'
        ? buildingFloors
        : activeSite
        ? [activeSite]
        : [],
    [activeSite, buildingFloors, scopeMode]
  );

  const buildingScene = useMemo(
    () =>
      scopeMode !== 'campus'
        ? buildIsometricBuildingScene(targetFloors, {
            rotationDeg,
            wallHeight,
            floorSpacing: effectiveFloorSpacing,
            slabThickness,
            cableRoutingMode,
            wallMaterial,
            allSites: sites,
          })
        : null,
    [
      cableRoutingMode,
      effectiveFloorSpacing,
      rotationDeg,
      scopeMode,
      sites,
      targetFloors,
      wallHeight,
      wallMaterial,
    ]
  );

  const campusScene = useMemo(
    () =>
      scopeMode === 'campus'
        ? buildIsometricCampusScene({
            subFacilities,
            sites,
            options: {
              rotationDeg,
              wallHeight,
              floorSpacing: effectiveFloorSpacing,
              slabThickness,
              cableRoutingMode,
              wallMaterial,
            },
          })
        : null,
    [
      cableRoutingMode,
      effectiveFloorSpacing,
      rotationDeg,
      scopeMode,
      sites,
      subFacilities,
      wallHeight,
      wallMaterial,
    ]
  );

  const activeBounds = campusScene?.bounds ?? buildingScene?.bounds ?? {
    x: -400,
    y: -300,
    width: 800,
    height: 600,
  };

  const fitRectToViewport = useCallback(
    (
      bounds: { x: number; y: number; width: number; height: number },
      boxW?: number,
      boxH?: number,
      maxAutoScale = 2.6
    ) => {
      const w = boxW ?? stageSize.width;
      const h = boxH ?? stageSize.height;
      const padX = 52;
      const padY = 104;
      const sx = (w - padX * 2) / Math.max(180, bounds.width);
      const sy = (h - padY * 2) / Math.max(160, bounds.height);
      const nextScale = Math.max(MIN_ZOOM, Math.min(maxAutoScale, Math.min(sx, sy)));
      const drawW = bounds.width * nextScale;
      const drawH = bounds.height * nextScale;
      setViewScale(nextScale);
      setStagePos({
        x: Math.round((w - drawW) / 2 - bounds.x * nextScale),
        y: Math.round((h - drawH) / 2 - bounds.y * nextScale + 22),
      });
    },
    [stageSize.height, stageSize.width]
  );

  const fitSceneToViewport = useCallback(
    (boxW?: number, boxH?: number) => {
      fitRectToViewport(activeBounds, boxW, boxH, scopeMode === 'campus' ? 1.5 : 2.2);
    },
    [activeBounds, fitRectToViewport, scopeMode]
  );

  // Zoom cleanly around the viewport center (used by +/- buttons, zoom slider, and keyboard shortcuts)
  const zoomToScaleAroundCenter = useCallback(
    (targetScale: number) => {
      const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetScale));
      const cx = stageSize.width / 2;
      const cy = stageSize.height / 2;
      const worldCenter = {
        x: (cx - stagePos.x) / viewScale,
        y: (cy - stagePos.y) / viewScale,
      };
      setViewScale(clamped);
      setStagePos({
        x: Math.round(cx - worldCenter.x * clamped),
        y: Math.round(cy - worldCenter.y * clamped),
      });
    },
    [stagePos.x, stagePos.y, stageSize.height, stageSize.width, viewScale]
  );

  // Smoothly zoom straight inside a specific world-projected point (e.g., room or building interior)
  const zoomInsidePoint = useCallback(
    (pt: Point, desiredScale = 2.6) => {
      const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, desiredScale));
      setViewScale(nextScale);
      setStagePos({
        x: Math.round(stageSize.width / 2 - pt.x * nextScale),
        y: Math.round(stageSize.height / 2 - pt.y * nextScale + 18),
      });
    },
    [stageSize.height, stageSize.width]
  );

  const handleEnterInteriorZoom = useCallback(() => {
    if (scopeMode === 'campus' && campusScene) {
      const activeEntry =
        campusScene.buildings.find((b) => b.subFacility.id === activeSub?.id) ??
        campusScene.buildings[0];
      if (activeEntry) {
        fitRectToViewport(activeEntry.bounds, undefined, undefined, 3.2);
      }
      return;
    }
    if (buildingScene) {
      const activeFloorLayer =
        buildingScene.floors.find((f) => f.site.id === activeSiteId) ?? buildingScene.floors[0];
      const focusPt =
        activeFloorLayer?.equipment.find(
          (e) => e.element.type === 'switch' || e.element.type === 'rack' || e.element.type === 'fiber'
        )?.baseCenter ??
        activeFloorLayer?.rooms[0]?.labelPoint ?? { x: 0, y: 0 };
      zoomInsidePoint(focusPt, Math.max(2.4, viewScale * 1.45));
    }
  }, [
    activeSiteId,
    activeSub?.id,
    buildingScene,
    campusScene,
    fitRectToViewport,
    scopeMode,
    viewScale,
    zoomInsidePoint,
  ]);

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
          fitSceneToViewport(w, h);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitSceneToViewport]);

  // Refit smoothly when switching scope or active building
  useEffect(() => {
    if (stageSize.width > 120) {
      fitSceneToViewport(stageSize.width, stageSize.height);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeMode, activeSub?.id, buildingFloors.length]);

  // Keyboard shortcuts: + / - for zoom, Q / E for smooth rotation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomToScaleAroundCenter(viewScale * 1.25);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomToScaleAroundCenter(viewScale / 1.25);
      } else if (e.key === '0') {
        fitSceneToViewport();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fitSceneToViewport, viewScale, zoomToScaleAroundCenter]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const oldScale = viewScale;
    const factor = e.evt.deltaY > 0 ? 0.88 : 1.14;
    const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldScale * factor));
    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };
    setViewScale(nextScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * nextScale,
      y: pointer.y - mousePointTo.y * nextScale,
    });
  };

  const handleOrbitMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Allow mouse orbit rotation via Rotate tool, Shift+Drag, or Right-Click Drag
    if (interactionMode === 'rotate' || e.shiftKey || e.button === 2) {
      e.preventDefault();
      orbitDragRef.current = {
        active: true,
        startX: e.clientX,
        startAngle: rotationDeg,
      };
    }
  };

  const handleOrbitMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!orbitDragRef.current.active) return;
    const deltaX = e.clientX - orbitDragRef.current.startX;
    setRotationDeg(normalizeRotationDeg(orbitDragRef.current.startAngle + deltaX * 0.45));
  };

  const stopOrbitDrag = () => {
    orbitDragRef.current.active = false;
  };

  const buildCurrentIsoPrintConfig = () => ({
    scope: 'isometric' as const,
    targetBuildingId: activeSub?.id,
    sortMode: 'building_floor_asc' as const,
    includeBomTable: false,
    showFloorKpiBar: true,
    isometricConfig: {
      isoScope: scopeMode,
      rotationDeg,
      wallHeight,
      wallOpacity,
      floorGap,
      cableRoutingMode,
      wallMaterial,
      showLabels,
      showCables,
    },
  });

  const handlePrintIsometric = () => {
    const cfg = buildCurrentIsoPrintConfig();
    setPrintJobConfig(cfg);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('netplan:prepare-print', { detail: cfg }));
      window.print();
    }, 60);
  };

  const handleExportIsoPdf = async () => {
    if (isExportingIsoPdf) return;
    setIsExportingIsoPdf(true);
    try {
      const cfg = buildCurrentIsoPrintConfig();
      await exportIsometricBlueprintPdf({
        facility,
        subFacilities,
        sites,
        activeSiteId,
        targetBuildingId: activeSub?.id,
        isometricConfig: cfg.isometricConfig,
        includeBomTable: false,
        showFloorKpiBar: true,
      });
    } finally {
      setIsExportingIsoPdf(false);
    }
  };

  const handleExportPng = () => {
    const stage = stageRef.current;
    if (!stage) return;
    const dataUrl = stage.toDataURL({ pixelRatio: 2 });
    const link = document.createElement('a');
    link.download = `isometric-25d-${scopeMode === 'campus' ? 'campus' : activeSub?.code || 'building'}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  // Automatic semantic zoom cutaway: when zoomed deep inside (>= 1.65x), soften wall opacity so interior cables & outlets stand out clearly!
  const isInteriorZoom = viewScale >= 1.65;
  const effectiveWallOpacity = isInteriorZoom
    ? Math.min(wallOpacity, 0.34)
    : viewScale >= 1.15
    ? Math.min(wallOpacity, 0.56)
    : wallOpacity;

  // Screen-compensated label font size so zooming to 500% keeps labels razor-sharp and never oversized
  const invScaleClamped = 1 / Math.max(0.7, Math.min(3.5, viewScale));

  const renderFloorLayer = (
    floorLayer: IsoFloorLayer,
    opts?: {
      isCampusContext?: boolean;
      buildingSubId?: string;
      headerColor?: string;
    }
  ) => {
    const isActiveFloor = floorLayer.site.id === activeSiteId;
    const isCampusCtx = Boolean(opts?.isCampusContext);

    // Collect distinct partial-story elevation levels on this floor (0 = base floor, 1 = partial 2nd floor, etc.)
    const levelSet = new Set<number>([0]);
    floorLayer.rooms.forEach((rm) => levelSet.add(rm.elevationLevel));
    floorLayer.buildingSymbols.forEach((sym) => levelSet.add(sym.elevationLevel));
    floorLayer.equipment.forEach((eq) => levelSet.add(eq.elevationLevel));
    floorLayer.cables.forEach((cab) => levelSet.add(cab.elevationLevel ?? 0));
    floorLayer.walls.forEach((w) => levelSet.add(w.elevationLevel ?? 0));
    const elevationLevels = Array.from(levelSet).sort((a, b) => a - b);

    return (
      <Group key={`iso-floor-${floorLayer.site.id}`}>
        {/* 0. Ground-Level Outdoor Open Space / Parking Lot Apron (rendered beneath ground slab) */}
        {floorLayer.openSpace && (
          <Group listening={false}>
            <Line
              points={floorLayer.openSpace.polygon.flatMap((p) => [p.x, p.y])}
              closed
              fill={floorLayer.openSpace.fillColor}
              stroke={floorLayer.openSpace.borderColor}
              strokeWidth={1.8}
              dash={[8, 5]}
              lineJoin="round"
            />
            {floorLayer.openSpace.driveLaneLines.map((seg, idx) => (
              <Line
                key={`iso-os-lane-${idx}`}
                points={[seg[0].x, seg[0].y, seg[1].x, seg[1].y]}
                stroke="#f59e0b"
                strokeWidth={1.4}
                dash={[8, 6]}
                opacity={0.78}
              />
            ))}
            {floorLayer.openSpace.stallLines.map((seg, idx) => (
              <Line
                key={`iso-os-stall-${idx}`}
                points={[seg[0].x, seg[0].y, seg[1].x, seg[1].y]}
                stroke={floorLayer.openSpace!.stripeColor}
                strokeWidth={1.1}
                opacity={0.85}
              />
            ))}
            {(!isCampusCtx || viewScale >= 0.75) && (
              <Label
                x={floorLayer.openSpace.badgePoint.x}
                y={floorLayer.openSpace.badgePoint.y}
                scaleX={invScaleClamped}
                scaleY={invScaleClamped}
              >
                <Tag
                  fill={floorLayer.openSpace.badgeBg}
                  stroke={floorLayer.openSpace.badgeBorder}
                  strokeWidth={1}
                  cornerRadius={4}
                  opacity={0.92}
                />
                <Text
                  text={floorLayer.openSpace.badgeText}
                  fontFamily="Arial, Tahoma, sans-serif"
                  fontSize={9.5}
                  fontStyle="bold"
                  fill="#ffffff"
                  padding={3.5}
                />
              </Label>
            )}
          </Group>
        )}

        {/* 1. Concrete 3D Floor Slab (true rotated side quads + top surface + multi-island & courtyard holes) */}
        {floorLayer.slabSideQuads.map((sq, idx) => (
          <Line
            key={`slab-side-${floorLayer.site.id}-${idx}`}
            points={sq.points.flatMap((p) => [p.x, p.y])}
            closed
            fill={sq.fill}
            stroke={sq.stroke}
            strokeWidth={1.1}
            lineJoin="round"
            listening={false}
          />
        ))}
        {floorLayer.slabHoles && floorLayer.slabHoles.length > 0 ? (
          <Shape
            sceneFunc={(ctx, shape) => {
              const rawCtx = ctx._context as CanvasRenderingContext2D;
              rawCtx.save();
              rawCtx.beginPath();
              if (floorLayer.slabTop.length >= 3) {
                rawCtx.moveTo(floorLayer.slabTop[0].x, floorLayer.slabTop[0].y);
                for (let i = 1; i < floorLayer.slabTop.length; i += 1) {
                  rawCtx.lineTo(floorLayer.slabTop[i].x, floorLayer.slabTop[i].y);
                }
                rawCtx.closePath();
              }
              for (const hole of floorLayer.slabHoles ?? []) {
                if (hole.length < 3) continue;
                rawCtx.moveTo(hole[0].x, hole[0].y);
                for (let i = 1; i < hole.length; i += 1) {
                  rawCtx.lineTo(hole[i].x, hole[i].y);
                }
                rawCtx.closePath();
              }
              rawCtx.fillStyle = String(shape.fill() || '#ffffff');
              rawCtx.fill('evenodd');
              rawCtx.strokeStyle = String(shape.stroke() || '#64748b');
              rawCtx.lineWidth = shape.strokeWidth();
              rawCtx.lineJoin = 'round';
              rawCtx.stroke();
              rawCtx.restore();
            }}
            fill={isActiveFloor ? '#ffffff' : '#f8fafc'}
            stroke={isActiveFloor ? '#0284c7' : opts?.headerColor ?? '#64748b'}
            strokeWidth={isActiveFloor ? 2.1 : 1.3}
            onClick={(e) => {
              e.cancelBubble = true;
              if (floorLayer.site.id !== activeSiteId) {
                switchSite(floorLayer.site.id);
              }
            }}
          />
        ) : (
          <Line
            points={floorLayer.slabTop.flatMap((p) => [p.x, p.y])}
            closed
            fill={isActiveFloor ? '#ffffff' : '#f8fafc'}
            stroke={isActiveFloor ? '#0284c7' : opts?.headerColor ?? '#64748b'}
            strokeWidth={isActiveFloor ? 2.1 : 1.3}
            lineJoin="round"
            onClick={(e) => {
              e.cancelBubble = true;
              if (floorLayer.site.id !== activeSiteId) {
                switchSite(floorLayer.site.id);
              }
            }}
          />
        )}
        {(floorLayer.extraSlabs ?? []).map((exSlab, exIdx) => (
          <Group key={`extra-slab-${floorLayer.site.id}-${exIdx}`}>
            {exSlab.slabSideQuads.map((sq, idx) => (
              <Line
                key={`extra-slab-side-${floorLayer.site.id}-${exIdx}-${idx}`}
                points={sq.points.flatMap((p) => [p.x, p.y])}
                closed
                fill={sq.fill}
                stroke={sq.stroke}
                strokeWidth={1.1}
                lineJoin="round"
                listening={false}
              />
            ))}
            <Line
              points={exSlab.slabTop.flatMap((p) => [p.x, p.y])}
              closed
              fill={isActiveFloor ? '#ffffff' : '#f8fafc'}
              stroke={isActiveFloor ? '#0284c7' : opts?.headerColor ?? '#64748b'}
              strokeWidth={isActiveFloor ? 2.1 : 1.3}
              lineJoin="round"
              onClick={(e) => {
                e.cancelBubble = true;
                if (floorLayer.site.id !== activeSiteId) {
                  switchSite(floorLayer.site.id);
                }
              }}
            />
          </Group>
        ))}

        {/* 1.5. Attached Single-Story Extension / Annex Wing Slabs */}
        {(floorLayer.extensionSlabs ?? []).map((extSlab) => (
          <Group key={`iso-ext-slab-${floorLayer.site.id}-${extSlab.id}`} listening={false}>
            {extSlab.slabSideQuads.map((sq, idx) => (
              <Line
                key={`iso-ext-side-${extSlab.id}-${idx}`}
                points={sq.points.flatMap((p) => [p.x, p.y])}
                closed
                fill={sq.fill}
                stroke={sq.stroke}
                strokeWidth={1.1}
                lineJoin="round"
              />
            ))}
            <Line
              points={extSlab.slabTop.flatMap((p) => [p.x, p.y])}
              closed
              fill="#f0fdfa"
              stroke={extSlab.accentColor}
              strokeWidth={1.8}
              dash={[7, 4]}
              lineJoin="round"
            />
            {extSlab.roofRimPolygon && (
              <Line
                points={extSlab.roofRimPolygon.flatMap((p) => [p.x, p.y])}
                closed
                stroke="#0f766e"
                strokeWidth={1.2}
                dash={[5, 4]}
                opacity={0.52}
                lineJoin="round"
              />
            )}
            {(!isCampusCtx || viewScale >= 0.75) && (
              <Label
                x={extSlab.badgePoint.x}
                y={extSlab.badgePoint.y}
                scaleX={invScaleClamped}
                scaleY={invScaleClamped}
              >
                <Tag
                  fill="#134e4a"
                  stroke="#2dd4bf"
                  strokeWidth={1}
                  cornerRadius={4}
                  opacity={0.94}
                />
                <Text
                  text={extSlab.badgeText}
                  fontFamily="Arial, Tahoma, sans-serif"
                  fontSize={9}
                  fontStyle="bold"
                  fill="#ffffff"
                  padding={3.5}
                />
              </Label>
            )}
          </Group>
        ))}

        {/* Floor Level Floating Tag (hidden in distant campus overview to keep site clean; visible up close or in building mode) */}
        {(!isCampusCtx || viewScale >= 0.75) && (
          <Label
            x={floorLayer.floorBadgePoint.x}
            y={floorLayer.floorBadgePoint.y}
            scaleX={invScaleClamped}
            scaleY={invScaleClamped}
            onClick={(e) => {
              e.cancelBubble = true;
              if (floorLayer.site.id !== activeSiteId) {
                switchSite(floorLayer.site.id);
              }
            }}
          >
            <Tag
              fill={isActiveFloor ? '#0369a1' : '#ffffff'}
              stroke={isActiveFloor ? '#0284c7' : '#64748b'}
              strokeWidth={1.3}
              cornerRadius={5}
            />
            <Text
              text={`${floorLayer.site.name} (${floorLayer.site.elements.length})`}
              fontFamily="Arial, Tahoma, sans-serif"
              fontSize={10.5}
              fontStyle="bold"
              fill={isActiveFloor ? '#ffffff' : '#0f172a'}
              padding={4}
            />
          </Label>
        )}

        {/* Stacked Sub-Levels: Base Floor (0) first, then Partial Upper Floors (1 = 2nd floor, 2 = 3rd floor...) cleanly ON TOP */}
        {elevationLevels.map((lvl) => {
          const levelRooms = floorLayer.rooms.filter((rm) => rm.elevationLevel === lvl);
          const levelSymbols = floorLayer.buildingSymbols.filter(
            (sym) => sym.elevationLevel === lvl
          );
          const levelCables = floorLayer.cables.filter((cab) => (cab.elevationLevel ?? 0) === lvl);
          const levelEquipment = floorLayer.equipment.filter((eq) => eq.elevationLevel === lvl);
          const levelWalls = floorLayer.walls.filter((w) => (w.elevationLevel ?? 0) === lvl);

          return (
            <Group key={`iso-floor-${floorLayer.site.id}-lvl-${lvl}`}>
              {/* 2. Room Floor Surfaces (with 3D concrete mezzanine slab sides for partial upper floors) */}
              {levelRooms.map((rm) => {
                const isSelRoom = rm.room.id === selectedRoomId && isActiveFloor;
                return (
                  <Group key={`iso-rm-floor-${rm.room.id}`}>
                    {rm.upperSlabSideQuads &&
                      rm.upperSlabSideQuads.map((sq, sqIdx) => (
                        <Line
                          key={`iso-rm-slab-${rm.room.id}-${sqIdx}`}
                          points={sq.points.flatMap((p) => [p.x, p.y])}
                          closed
                          fill={sq.fill}
                          stroke={sq.stroke}
                          strokeWidth={sq.strokeWidth ?? 1.1}
                          opacity={sq.opacity ?? 0.96}
                          lineJoin="round"
                          listening={false}
                        />
                      ))}
                    <Line
                      points={rm.floorPolygon.flatMap((p) => [p.x, p.y])}
                      closed
                      fill={isSelRoom ? '#dbeafe' : rm.floorFill}
                      stroke={isSelRoom ? '#0284c7' : rm.floorStroke}
                      strokeWidth={
                        isSelRoom
                          ? 2.2
                          : rm.room.zoneKind === 'corridor'
                          ? 0.85
                          : rm.elevationLevel > 0
                          ? 1.6
                          : 1.1
                      }
                      dash={
                        rm.room.zoneKind === 'corridor' && !isSelRoom ? [5, 4] : undefined
                      }
                      onClick={(e) => {
                        e.cancelBubble = true;
                        if (floorLayer.site.id !== activeSiteId) {
                          switchSite(floorLayer.site.id);
                        }
                        setSelectedRoom(rm.room.id);
                      }}
                      onDblClick={(e) => {
                        e.cancelBubble = true;
                        if (floorLayer.site.id !== activeSiteId) {
                          switchSite(floorLayer.site.id);
                        }
                        setSelectedRoom(rm.room.id);
                        zoomInsidePoint(rm.labelPoint, Math.max(2.6, viewScale * 1.4));
                      }}
                      onMouseEnter={() =>
                        setHoveredTip({
                          title: rm.upperBadgeLabel
                            ? `${rm.room.name} (${rm.upperBadgeLabel})`
                            : rm.room.name,
                          subtitle: `${floorLayer.site.name} • انقر مرتين للدخول ومعاينة التوصيلات`,
                        })
                      }
                      onMouseLeave={() => setHoveredTip(null)}
                    />
                    {/* Realistic Perspective Floor Tile / Wood Parquet / Raised Floor / Ceramic Mosaic Lines */}
                    {rm.floorTileLines &&
                      rm.floorTileLines.length > 0 &&
                      (!isCampusCtx || viewScale >= 0.85) &&
                      rm.floorTileLines.map((tl, tlIdx) => (
                        <Line
                          key={`iso-rm-tile-${rm.room.id}-${tlIdx}`}
                          points={[tl.points[0].x, tl.points[0].y, tl.points[1].x, tl.points[1].y]}
                          stroke={tl.stroke}
                          strokeWidth={0.65 * invScaleClamped}
                          opacity={tl.opacity ?? 0.52}
                          listening={false}
                        />
                      ))}
                    {showLabels && (!isCampusCtx || viewScale >= 0.9) && (
                      <>
                        <Text
                          x={rm.labelPoint.x - 56 * invScaleClamped}
                          y={rm.labelPoint.y - (rm.upperBadgeLabel ? 11 : 6) * invScaleClamped}
                          width={112 * invScaleClamped}
                          text={rm.room.name}
                          fontFamily="Arial, Tahoma, sans-serif"
                          fontSize={9.5 * invScaleClamped}
                          fontStyle="bold"
                          fill="#0f172a"
                          align="center"
                          listening={false}
                        />
                        {rm.upperBadgeLabel && (
                          <Label
                            x={rm.labelPoint.x}
                            y={rm.labelPoint.y + 3 * invScaleClamped}
                            scaleX={invScaleClamped}
                            scaleY={invScaleClamped}
                            listening={false}
                          >
                            <Tag
                              fill="#4338ca"
                              stroke="#ffffff"
                              strokeWidth={0.8}
                              cornerRadius={4}
                              pointerDirection="none"
                            />
                            <Text
                              text={rm.upperBadgeLabel}
                              fontFamily="Arial, Tahoma, sans-serif"
                              fontSize={8}
                              fontStyle="bold"
                              fill="#ffffff"
                              padding={2.5}
                            />
                          </Label>
                        )}
                      </>
                    )}
                  </Group>
                );
              })}

              {/* 3. Extruded 3D Room Walls, Baseboards, Wet-Zone Ceramic Trim & Solid Coping Caps */}
              {wallHeight > 1 && (
                <Group listening={false}>
                  {[
                    ...levelRooms.flatMap((rm) => [
                      ...rm.wallQuads.map((q, idx) => ({
                        key: `rmw-${rm.room.id}-${idx}`,
                        quad: q,
                        orderBias: 0,
                      })),
                      ...(rm.wallDetailQuads ?? []).map((q, idx) => ({
                        key: `rmwd-${rm.room.id}-${idx}`,
                        quad: q,
                        orderBias: 0.05,
                      })),
                    ]),
                    ...levelWalls.flatMap((w) => [
                      {
                        key: `aw-${w.id}`,
                        quad: w.quad,
                        orderBias: 0,
                      },
                      ...(w.baseboardQuad
                        ? [
                            {
                              key: `awb-${w.id}`,
                              quad: w.baseboardQuad,
                              orderBias: 0.05,
                            },
                          ]
                        : []),
                    ]),
                  ]
                    .sort((a, b) => a.quad.depth - b.quad.depth || a.orderBias - b.orderBias)
                    .map(({ key, quad }) => (
                      <Line
                        key={key}
                        points={quad.points.flatMap((p) => [p.x, p.y])}
                        closed
                        fill={quad.fill}
                        stroke={quad.stroke}
                        strokeWidth={(quad.strokeWidth ?? 0.95) * invScaleClamped}
                        opacity={Math.min(quad.opacity ?? 0.84, effectiveWallOpacity)}
                        lineJoin="round"
                      />
                    ))}
                  {/* Solid Architectural Top Wall-Thickness Coping Caps */}
                  {[
                    ...levelRooms.flatMap((rm) =>
                      (rm.wallCapQuads ?? []).map((q, idx) => ({
                        key: `rmwc-${rm.room.id}-${idx}`,
                        quad: q,
                      }))
                    ),
                    ...levelWalls
                      .filter((w) => Boolean(w.capQuad))
                      .map((w) => ({
                        key: `awc-${w.id}`,
                        quad: w.capQuad!,
                      })),
                  ]
                    .sort((a, b) => a.quad.depth - b.quad.depth)
                    .map(({ key, quad }) => (
                      <Line
                        key={key}
                        points={quad.points.flatMap((p) => [p.x, p.y])}
                        closed
                        fill={quad.fill}
                        stroke={quad.stroke}
                        strokeWidth={(quad.strokeWidth ?? 0.7) * invScaleClamped}
                        opacity={Math.min(0.95, effectiveWallOpacity + 0.14)}
                        lineJoin="round"
                      />
                    ))}
                </Group>
              )}

              {/* 3.5. 3D Building Symbols (Staircases, Elevators, Doors, HVAC) strictly on their Floor Stratum */}
              {levelSymbols.map((bsym) => {
                const isSelSym = bsym.symbol.id === selectedBuildingSymbolId && isActiveFloor;
                return (
                  <Group
                    key={`iso-bsym-${bsym.symbol.id}`}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      if (floorLayer.site.id !== activeSiteId) {
                        switchSite(floorLayer.site.id);
                      }
                      setSelectedBuildingSymbol(bsym.symbol.id);
                    }}
                    onMouseEnter={() =>
                      setHoveredTip({
                        title: bsym.symbol.name,
                        subtitle: `${floorLayer.site.name}${
                          bsym.elevationLevel > 0 ? ` • طابق علوي (+${bsym.elevationLevel})` : ' • الدور الأرضي'
                        }`,
                      })
                    }
                    onMouseLeave={() => setHoveredTip(null)}
                  >
                    {/* Back-Layer Architectural Details (floor shadows, far-side balustrades/handrails occluded by stairs) */}
                    {bsym.detailPolygons
                      ?.filter((dp) => dp.layer === 'back')
                      .map((dp, dIdx) => (
                        <Line
                          key={`iso-bsym-dp-back-${bsym.symbol.id}-${dIdx}`}
                          points={dp.points.flatMap((p) => [p.x, p.y])}
                          closed
                          fill={dp.fill}
                          stroke={dp.stroke}
                          strokeWidth={dp.stroke ? (dp.strokeWidth ?? 0.7) * invScaleClamped : 0}
                          opacity={dp.opacity ?? 1}
                          lineJoin="round"
                          listening={false}
                        />
                      ))}
                    {bsym.detailLines
                      ?.filter((dl) => dl.layer === 'back')
                      .map((dl, lIdx) => (
                        <Line
                          key={`iso-bsym-dl-back-${bsym.symbol.id}-${lIdx}`}
                          points={dl.points.flatMap((p) => [p.x, p.y])}
                          stroke={dl.stroke}
                          strokeWidth={(dl.strokeWidth ?? 1.1) * invScaleClamped}
                          dash={dl.dash ? dl.dash.map((d) => d * invScaleClamped) : undefined}
                          opacity={dl.opacity ?? 1}
                          lineCap="round"
                          lineJoin="round"
                          listening={false}
                        />
                      ))}
                    {bsym.prisms.map((pr, pIdx) => (
                      <Group key={`iso-bsym-pr-${bsym.symbol.id}-${pIdx}`}>
                        {pr.sideFaces.map((sf, sfIdx) => (
                          <Line
                            key={`sf-${sfIdx}`}
                            points={sf.points.flatMap((p) => [p.x, p.y])}
                            closed
                            fill={sf.fill}
                            opacity={sf.opacity ?? pr.opacity ?? 1}
                            stroke={isSelSym ? '#0284c7' : pr.stroke}
                            strokeWidth={(isSelSym ? 1.6 : 0.85) * invScaleClamped}
                            lineJoin="round"
                          />
                        ))}
                        <Line
                          points={pr.topFace.flatMap((p) => [p.x, p.y])}
                          closed
                          fill={isSelSym ? '#dbeafe' : pr.topFill}
                          opacity={pr.opacity ?? 1}
                          stroke={isSelSym ? '#0284c7' : pr.stroke}
                          strokeWidth={(isSelSym ? 1.6 : 0.85) * invScaleClamped}
                          lineJoin="round"
                        />
                      </Group>
                    ))}
                    {/* Front-Layer Architectural 3D Details: Glass Panes, Balustrades, Door Leaves, Elevator Doors, Fan Grilles */}
                    {bsym.detailPolygons
                      ?.filter((dp) => dp.layer !== 'back')
                      .map((dp, dIdx) => (
                        <Line
                          key={`iso-bsym-dp-${bsym.symbol.id}-${dIdx}`}
                          points={dp.points.flatMap((p) => [p.x, p.y])}
                          closed
                          fill={dp.fill}
                          stroke={dp.stroke}
                          strokeWidth={dp.stroke ? (dp.strokeWidth ?? 0.7) * invScaleClamped : 0}
                          opacity={dp.opacity ?? 1}
                          lineJoin="round"
                          listening={false}
                        />
                      ))}
                    {/* Front-Layer Architectural 3D Lines: Near Stair Handrails, Nosing Strips, Window Transoms, Door Swing Arcs, Louvers */}
                    {bsym.detailLines
                      ?.filter((dl) => dl.layer !== 'back')
                      .map((dl, lIdx) => (
                        <Line
                          key={`iso-bsym-dl-${bsym.symbol.id}-${lIdx}`}
                          points={dl.points.flatMap((p) => [p.x, p.y])}
                          stroke={dl.stroke}
                          strokeWidth={(dl.strokeWidth ?? 1.1) * invScaleClamped}
                          dash={dl.dash ? dl.dash.map((d) => d * invScaleClamped) : undefined}
                          opacity={dl.opacity ?? 1}
                          lineCap="round"
                          lineJoin="round"
                          listening={false}
                        />
                      ))}
                    {/* Architectural 3D Accents: Brass Door Handles, Elevator LEDs, 3-Phase Indicators, Fire Reel */}
                    {bsym.detailDots?.map((dd, dotIdx) => (
                      <KonvaCircle
                        key={`iso-bsym-dot-${bsym.symbol.id}-${dotIdx}`}
                        x={dd.x}
                        y={dd.y}
                        radius={Math.max(0.8, dd.r * Math.min(1.25, invScaleClamped))}
                        fill={dd.fill}
                        stroke={dd.stroke}
                        strokeWidth={dd.stroke ? 0.55 * invScaleClamped : 0}
                        listening={false}
                      />
                    ))}
                    {showLabels &&
                      (isStairSymbolType(bsym.symbol.symbolType) ||
                        bsym.symbol.symbolType === 'elevator' ||
                        isSelSym) &&
                      (!isCampusCtx || viewScale >= 1.1) && (() => {
                        const symIsoFont = Math.max(
                          MIN_LABEL_FONT_SIZE,
                          bsym.symbol.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE
                        );
                        const symIsoPad = Math.max(1, Math.min(2.5, symIsoFont * 0.25));
                        return (
                        <Label
                          x={bsym.labelPoint.x}
                          y={bsym.labelPoint.y - 4 * invScaleClamped}
                          scaleX={invScaleClamped}
                          scaleY={invScaleClamped}
                          listening={false}
                        >
                          <Tag
                            fill={isSelSym ? '#dbeafe' : 'rgba(255,255,255,0.92)'}
                            stroke={isSelSym ? '#0284c7' : '#475569'}
                            strokeWidth={0.8}
                            cornerRadius={Math.max(2, Math.min(3.5, symIsoFont * 0.42))}
                          />
                          <Text
                            text={bsym.symbol.name}
                            fontFamily={bsym.symbol.labelStyle?.fontFamily ?? 'Arial, Tahoma, sans-serif'}
                            fontSize={symIsoFont}
                            fontStyle="bold"
                            fill={bsym.symbol.labelStyle?.textColor ?? '#0f172a'}
                            padding={symIsoPad}
                          />
                        </Label>
                        );
                      })()}
                  </Group>
                );
              })}

              {/* 4. Realistic Wall-Mounted Cables with PVC/Aluminum Trunking & Vertical Conduits */}
              {showCables &&
                levelCables.map((cab) => {
                  const isSelCable = cab.cable.id === selectedCableId && isActiveFloor;
                  const baseStrokeW = isSelCable
                    ? 3.1 * invScaleClamped
                    : (cab.isFiber ? 2.15 : 1.5) * invScaleClamped;
                  return (
                    <Group key={`iso-cab-${cab.cable.id}`}>
                      {/* Soft architectural contact shadow cast onto the room wall beneath the trunking */}
                      {cab.wallMounted && cab.wallShadowPoints && cab.wallShadowPoints.length >= 2 && (
                        <Line
                          points={cab.wallShadowPoints.flatMap((p) => [p.x, p.y])}
                          stroke="rgba(15, 23, 42, 0.24)"
                          strokeWidth={baseStrokeW + 2.8 * invScaleClamped}
                          lineCap="round"
                          lineJoin="round"
                          listening={false}
                        />
                      )}
                      {/* Realistic PVC / Aluminum Wall Raceway Trunking Channel along interior room walls */}
                      {cab.wallMounted &&
                        cab.trunkingSegments &&
                        cab.trunkingSegments.length > 0 &&
                        cab.trunkingSegments.map((seg, tIdx) => (
                          <Group key={`trunk-${cab.cable.id}-${tIdx}`} listening={false}>
                            <Line
                              points={[seg[0].x, seg[0].y, seg[1].x, seg[1].y]}
                              stroke="#64748b"
                              opacity={0.86}
                              strokeWidth={baseStrokeW + 3.4 * invScaleClamped}
                              lineCap="butt"
                              lineJoin="miter"
                            />
                            <Line
                              points={[seg[0].x, seg[0].y, seg[1].x, seg[1].y]}
                              stroke="#f1f5f9"
                              opacity={0.94}
                              strokeWidth={baseStrokeW + 1.85 * invScaleClamped}
                              lineCap="butt"
                              lineJoin="miter"
                            />
                          </Group>
                        ))}
                      {/* Fallback crisp backing halo when wall-mounted without trunking segments */}
                      {cab.wallMounted && (!cab.trunkingSegments || cab.trunkingSegments.length === 0) && (
                        <Line
                          points={cab.points.flatMap((p) => [p.x, p.y])}
                          stroke="#f8fafc"
                          opacity={0.84}
                          strokeWidth={baseStrokeW + 2.2 * invScaleClamped}
                          lineCap="round"
                          lineJoin="round"
                          listening={false}
                        />
                      )}
                      {/* Realistic Vertical Wall Conduit Sleeves dropping from wall trunking down to RJ45/Device */}
                      {cab.wallMounted &&
                        cab.dropSegments &&
                        cab.dropSegments.map((seg, dIdx) => (
                          <Group key={`conduit-drop-${cab.cable.id}-${dIdx}`} listening={false}>
                            <Line
                              points={[seg[0].x, seg[0].y, seg[1].x, seg[1].y]}
                              stroke="#475569"
                              opacity={0.88}
                              strokeWidth={baseStrokeW + 2.5 * invScaleClamped}
                              lineCap="round"
                            />
                            <Line
                              points={[seg[0].x, seg[0].y, seg[1].x, seg[1].y]}
                              stroke="#e2e8f0"
                              opacity={0.95}
                              strokeWidth={baseStrokeW + 1.2 * invScaleClamped}
                              lineCap="round"
                            />
                          </Group>
                        ))}
                      {/* Colored Structured Network / Fiber Cable Core */}
                      <Line
                        points={cab.points.flatMap((p) => [p.x, p.y])}
                        stroke={cab.color}
                        strokeWidth={baseStrokeW}
                        hitStrokeWidth={12 * invScaleClamped}
                        dash={cab.isFiber ? [8 * invScaleClamped, 3 * invScaleClamped] : undefined}
                        lineCap="round"
                        lineJoin="round"
                        onClick={(e) => {
                          e.cancelBubble = true;
                          if (floorLayer.site.id !== activeSiteId) {
                            switchSite(floorLayer.site.id);
                          }
                          setSelectedCable(cab.cable.id);
                        }}
                      />
                      {/* 90° Wall Corner Trunking Junction Boxes / Elbows */}
                      {cab.wallMounted &&
                        viewScale >= 0.85 &&
                        cab.junctionNodes?.map((pt, jIdx) => (
                          <KonvaCircle
                            key={`wall-junc-${cab.cable.id}-${jIdx}`}
                            x={pt.x}
                            y={pt.y}
                            radius={2.15 * invScaleClamped}
                            fill="#f8fafc"
                            stroke="#475569"
                            strokeWidth={0.85 * invScaleClamped}
                            listening={false}
                          />
                        ))}
                      {/* Vertical Wall Drop Tee Elbow & Wall Outlet Entry Cap */}
                      {cab.wallMounted &&
                        viewScale >= 1.0 &&
                        cab.dropSegments?.map((seg, sIdx) => (
                          <Group key={`drop-elbow-${cab.cable.id}-${sIdx}`} listening={false}>
                            <KonvaCircle
                              x={seg[0].x}
                              y={seg[0].y}
                              radius={2.1 * invScaleClamped}
                              fill={cab.color}
                              stroke="#ffffff"
                              strokeWidth={0.8 * invScaleClamped}
                            />
                            <KonvaCircle
                              x={seg[1].x}
                              y={seg[1].y}
                              radius={1.65 * invScaleClamped}
                              fill="#f8fafc"
                              stroke={cab.color}
                              strokeWidth={0.75 * invScaleClamped}
                            />
                          </Group>
                        ))}
                      {cab.isCrossBuilding && !isCampusCtx && cab.points[0] && (
                        <Label
                          x={cab.points[0].x}
                          y={cab.points[0].y - 14 * invScaleClamped}
                          scaleX={invScaleClamped}
                          scaleY={invScaleClamped}
                          listening={false}
                        >
                          <Tag fill="#f0fdfa" stroke="#0d9488" strokeWidth={1.2} cornerRadius={4} />
                          <Text
                            text={cab.remoteLabel ?? '⇄ ربط خارجي'}
                            fontFamily="Arial, Tahoma, sans-serif"
                            fontSize={9}
                            fontStyle="bold"
                            fill="#134e4a"
                            padding={3}
                          />
                        </Label>
                      )}
                    </Group>
                  );
                })}

              {/* 5. Realistic Compact 3D Network Equipment for this Level */}
              {levelEquipment.map((eq) => {
          const isSelEl = eq.element.id === selectedElementId && isActiveFloor;
          const strokeClr = isSelEl ? '#f59e0b' : eq.stroke;
          const strokeW = (isSelEl ? 2.1 : eq.isCompactOutlet ? 0.75 : 1.0) * invScaleClamped;
          const isMountedSwitch = Boolean(eq.mountedInRackId);
          const showThisLabel =
            showLabels &&
            (isSelEl ||
              (viewScale >= 2.0 && eq.isCompactOutlet) ||
              (isMountedSwitch && viewScale >= 1.75) ||
              (!isMountedSwitch &&
                !isCampusCtx &&
                (eq.element.type === 'rack' ||
                  eq.element.type === 'switch' ||
                  eq.element.type === 'server' ||
                  eq.element.type === 'fiber')) ||
              (!isMountedSwitch &&
                isCampusCtx &&
                viewScale >= 1.25 &&
                (eq.element.type === 'rack' ||
                  eq.element.type === 'switch' ||
                  eq.element.type === 'server' ||
                  eq.element.type === 'fiber')));

          return (
            <Group
              key={`iso-eq-${eq.element.id}`}
              onClick={(e) => {
                e.cancelBubble = true;
                if (floorLayer.site.id !== activeSiteId) {
                  switchSite(floorLayer.site.id);
                }
                setSelectedElement(eq.element.id);
              }}
              onDblClick={(e) => {
                e.cancelBubble = true;
                if (floorLayer.site.id !== activeSiteId) {
                  switchSite(floorLayer.site.id);
                }
                setSelectedElement(eq.element.id);
                zoomInsidePoint(eq.baseCenter, Math.max(3.4, viewScale * 1.4));
              }}
              onMouseEnter={() => {
                const insideParts: string[] = [];
                if (eq.mountedSwitchesCount) insideParts.push(`${eq.mountedSwitchesCount} سويتش`);
                if (eq.mountedServersCount) insideParts.push(`${eq.mountedServersCount} سيرفر`);
                const mountTag =
                  eq.element.type === 'rack'
                    ? eq.rackMountType === 'wall_mounted'
                      ? ' • معلّقة بالجدار'
                      : ' • دولاب أرضي'
                    : '';
                setHoveredTip({
                  title: eq.element.name,
                  subtitle: `${ELEMENT_TYPE_AR[eq.element.type]}${mountTag}${
                    eq.mountedRackName
                      ? ` • داخل الكابينة ${eq.mountedRackName}`
                      : insideParts.length > 0
                      ? ` • بالداخل: ${insideParts.join('، ')}`
                      : ''
                  } • ${floorLayer.site.name}${
                    eq.element.modelName ? ` • ${eq.element.modelName}` : ''
                  }`,
                });
              }}
              onMouseLeave={() => setHoveredTip(null)}
            >
              {/* Generous invisible hit target so realistic small RJ45 wall boxes are easy to click */}
              <KonvaCircle
                x={eq.baseCenter.x}
                y={eq.baseCenter.y}
                radius={Math.max(8, 11 * invScaleClamped)}
                fill="rgba(0,0,0,0.001)"
              />

              {/* Selection Ring */}
              {isSelEl && (
                <KonvaCircle
                  x={eq.baseCenter.x}
                  y={eq.baseCenter.y}
                  radius={(eq.isCompactOutlet ? 10 : 16) * invScaleClamped}
                  stroke="#0ea5e9"
                  strokeWidth={1.8 * invScaleClamped}
                  dash={[3 * invScaleClamped, 2 * invScaleClamped]}
                  listening={false}
                />
              )}

              {/* Front-Facing Side Faces (automatically visibility-culled for any 360° rotation) */}
              {eq.sideFaces.map((sf, sIdx) => (
                <Line
                  key={`eq-sf-${eq.element.id}-${sIdx}`}
                  points={sf.points.flatMap((p) => [p.x, p.y])}
                  closed
                  fill={sf.fill}
                  stroke={strokeClr}
                  strokeWidth={strokeW}
                  lineJoin="round"
                  listening={false}
                />
              ))}

              {/* Top Face */}
              <Line
                points={eq.topFace.flatMap((p) => [p.x, p.y])}
                closed
                fill={eq.topFill}
                stroke={strokeClr}
                strokeWidth={strokeW}
                lineJoin="round"
                listening={false}
              />

              {/* Realistic Projected Hardware Front/Top Panel Details (Rack U-Units, Switch Ports, Server Bays) */}
              {eq.detailPolygons &&
                eq.detailPolygons.map((dp, dIdx) => (
                  <Line
                    key={`eq-dp-${eq.element.id}-${dIdx}`}
                    points={dp.points.flatMap((p) => [p.x, p.y])}
                    closed
                    fill={dp.fill}
                    stroke={dp.stroke}
                    strokeWidth={dp.stroke ? 0.55 * invScaleClamped : 0}
                    opacity={dp.opacity ?? 1}
                    lineJoin="round"
                    listening={false}
                  />
                ))}

              {/* Realistic Glowing Hardware Status LEDs */}
              {eq.detailDots &&
                eq.detailDots.map((ld, lIdx) => (
                  <KonvaCircle
                    key={`eq-led-${eq.element.id}-${lIdx}`}
                    x={ld.x}
                    y={ld.y}
                    radius={Math.max(0.55, ld.r * Math.min(1.2, invScaleClamped))}
                    fill={ld.fill}
                    listening={false}
                  />
                ))}

              {/* Crisp RJ45 Port Detail Dot on Compact Wall Jack when zoomed inside */}
              {eq.isCompactOutlet && viewScale >= 1.5 && (
                <KonvaCircle
                  x={eq.topCenter.x}
                  y={eq.topCenter.y + 1.2}
                  radius={0.85}
                  fill="#065f46"
                  listening={false}
                />
              )}

              {/* Equipment Label */}
              {showThisLabel && (() => {
                const eqIsoFont = Math.max(
                  MIN_LABEL_FONT_SIZE,
                  eq.element.labelStyle?.fontSize ??
                    (eq.isCompactOutlet ? 6 : DEFAULT_ITEM_LABEL_FONT_SIZE)
                );
                const eqIsoPad = Math.max(1, Math.min(2.5, eqIsoFont * 0.25));
                return (
                <Label
                  x={eq.topCenter.x}
                  y={eq.topCenter.y - 8 * invScaleClamped}
                  scaleX={invScaleClamped}
                  scaleY={invScaleClamped}
                  listening={false}
                >
                  <Tag
                    fill={isSelEl ? '#fef3c7' : 'rgba(255,255,255,0.92)'}
                    stroke={isSelEl ? '#d97706' : eq.stroke}
                    strokeWidth={0.85}
                    cornerRadius={Math.max(2, Math.min(3.5, eqIsoFont * 0.42))}
                  />
                  <Text
                    text={(() => {
                      if (eq.element.type !== 'rack') return eq.element.name;
                      const mountShort = eq.rackMountType === 'wall_mounted' ? 'جدارية' : 'دولاب أرضي';
                      const inside: string[] = [];
                      if (eq.mountedSwitchesCount) inside.push(`${eq.mountedSwitchesCount} سويتش`);
                      if (eq.mountedServersCount) inside.push(`${eq.mountedServersCount} سيرفر`);
                      return inside.length > 0
                        ? `${eq.element.name} (${mountShort} • ${inside.join('، ')})`
                        : `${eq.element.name} (${mountShort})`;
                    })()}
                    fontFamily={eq.element.labelStyle?.fontFamily ?? 'Arial, Tahoma, sans-serif'}
                    fontSize={eqIsoFont}
                    fontStyle="bold"
                    fill={eq.element.labelStyle?.textColor ?? '#0f172a'}
                    padding={eqIsoPad}
                  />
                </Label>
                );
              })()}
            </Group>
          );
        })}
            </Group>
          );
        })}
      </Group>
    );
  };

  const renderCrossFloorRiserCables = (cables: IsoCableGeometry[]) =>
    showCables &&
    cables.map((cab) => {
      const isSelCable = cab.cable.id === selectedCableId;
      return (
        <Group key={`iso-riser-${cab.cable.id}`}>
          <Line
            points={cab.points.flatMap((p) => [p.x, p.y])}
            stroke="#6366f1"
            opacity={0.26}
            strokeWidth={(isSelCable ? 8 : 5.5) * invScaleClamped}
            lineCap="round"
            lineJoin="round"
            listening={false}
          />
          <Line
            points={cab.points.flatMap((p) => [p.x, p.y])}
            stroke={cab.color}
            strokeWidth={(isSelCable ? 3.5 : 2.5) * invScaleClamped}
            hitStrokeWidth={12 * invScaleClamped}
            dash={cab.isFiber ? [9 * invScaleClamped, 3.5 * invScaleClamped] : undefined}
            lineCap="round"
            lineJoin="round"
            onClick={(e) => {
              e.cancelBubble = true;
              if (cab.floorId !== activeSiteId) {
                switchSite(cab.floorId);
              }
              setSelectedCable(cab.cable.id);
            }}
          />
          {cab.verticalSegment?.map((pt, idx) => (
            <KonvaCircle
              key={`riser-ring-${cab.cable.id}-${idx}`}
              x={pt.x}
              y={pt.y}
              radius={5 * invScaleClamped}
              fill="#ffffff"
              stroke="#4f46e5"
              strokeWidth={1.8 * invScaleClamped}
              listening={false}
            />
          ))}
        </Group>
      );
    });

  const statsSummary = useMemo(() => {
    const scopeSites = scopeMode === 'campus' ? sites : targetFloors;
    return {
      buildings: scopeMode === 'campus' ? subFacilities.length : 1,
      floors: scopeSites.length,
      rooms: scopeSites.reduce((acc, f) => acc + f.rooms.length, 0),
      elements: scopeSites.reduce((acc, f) => acc + f.elements.length, 0),
      cables: scopeSites.reduce((acc, f) => acc + f.cables.length, 0),
    };
  }, [scopeMode, sites, subFacilities.length, targetFloors]);

  return (
    <main className="relative flex-1 overflow-hidden bg-gradient-to-b from-slate-100 via-sky-50/40 to-slate-200/70 text-black">
      {/* Unified Non-Overlapping Top 2.5D Isometric HUD Stack (Ribbon + Secondary Row below it) */}
      <div
        dir="rtl"
        className="pointer-events-none absolute inset-x-3 top-2.5 z-20 flex flex-col items-center gap-2"
      >
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-sky-300/90 bg-white/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur">
        {/* Scope: Master Campus Site Plan | Full Building | Active Floor */}
        <div className="flex items-center gap-0.5 rounded-xl border border-slate-300 bg-slate-50 p-0.5">
          {subFacilities.length > 0 && (
            <button
              type="button"
              onClick={() => setScopeMode('campus')}
              title="عرض المخطط العام لجميع المباني ومواقعها والتمديدات الخارجية بينها بالمنظور الأيزومتري 2.5D"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                scopeMode === 'campus'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-indigo-950 hover:bg-indigo-50'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>المخطط العام ({subFacilities.length} مباني)</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setScopeMode('building')}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
              scopeMode === 'building'
                ? 'bg-sky-700 text-white shadow-xs'
                : 'text-slate-800 hover:bg-slate-200'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>المبنى ({buildingFloors.length} أدوار)</span>
          </button>
          <button
            type="button"
            onClick={() => setScopeMode('activeFloor')}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
              scopeMode === 'activeFloor'
                ? 'bg-sky-700 text-white shadow-xs'
                : 'text-slate-800 hover:bg-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>الدور الحالي</span>
          </button>
        </div>

        {/* Continuous 360° Building Rotation Controls */}
        <div className="flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/60 px-2 py-0.5 text-[10.5px] font-bold text-indigo-950">
          <button
            type="button"
            title="تدوير المبنى عكس عقارب الساعة (-15°)"
            onClick={() => setRotationDeg((d) => normalizeRotationDeg(d - 15))}
            className="rounded p-1 hover:bg-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-indigo-700" />
          </button>
          <input
            type="range"
            aria-label="زاوية تدوير المبنى 360 درجة"
            min={0}
            max={360}
            step={5}
            value={Math.round(rotationDeg)}
            onChange={(e) => setRotationDeg(normalizeRotationDeg(Number(e.target.value)))}
            className="w-16 accent-indigo-700"
          />
          <button
            type="button"
            title="تدوير المبنى مع عقارب الساعة (+15°)"
            onClick={() => setRotationDeg((d) => normalizeRotationDeg(d + 15))}
            className="rounded p-1 hover:bg-white cursor-pointer"
          >
            <RotateCw className="h-3.5 w-3.5 text-indigo-700" />
          </button>
          <span className="font-mono-tech min-w-[30px] text-center text-[10px]">
            {Math.round(rotationDeg)}°
          </span>
          <button
            type="button"
            title={
              interactionMode === 'rotate'
                ? 'الوضع الحالي: سحب بالماوس لتدوير المبنى — انقر للتبديل للتحريك'
                : 'تفعيل التدوير الحر بالسحب بالماوس (أو استخدم الزر الأيمن / Shift+سحب)'
            }
            onClick={() => setInteractionMode((m) => (m === 'rotate' ? 'pan' : 'rotate'))}
            className={`flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-extrabold cursor-pointer ${
              interactionMode === 'rotate'
                ? 'border-indigo-700 bg-indigo-700 text-white'
                : 'border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-100'
            }`}
          >
            {interactionMode === 'rotate' ? (
              <Compass className="h-3 w-3" />
            ) : (
              <Hand className="h-3 w-3" />
            )}
            <span>{interactionMode === 'rotate' ? 'تدوير حر' : 'تحريك'}</span>
          </button>
        </div>

        {/* Wall Height, Floor Explode & Cable-on-Wall Toggle */}
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-bold text-slate-800">
          <SlidersHorizontal className="h-3.5 w-3.5 text-slate-600" />
          <label className="flex items-center gap-1">
            <span>الجدران:</span>
            <input
              type="range"
              min={0}
              max={64}
              step={4}
              value={wallHeight}
              onChange={(e) => setWallHeight(Number(e.target.value))}
              className="w-12 accent-sky-700"
            />
          </label>
          {scopeMode !== 'activeFloor' && (
            <div className="flex items-center gap-1 border-r border-slate-300 pr-1.5">
              <button
                type="button"
                title={
                  floorGap === 0
                    ? 'الأدوار متلاصقة فوق بعضها مباشرة — انقر لفصلها ومعاينة داخل الأدوار السفلية'
                    : 'إرجاع الأدوار متلاصقة فوق بعضها مباشرة كمبنى متكامل'
                }
                onClick={() => setFloorGap((g) => (g === 0 ? 70 : 0))}
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold cursor-pointer ${
                  floorGap === 0
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                    : 'border-amber-400 bg-amber-50 text-amber-950'
                }`}
              >
                {floorGap === 0 ? 'أدوار متلاصقة ✓' : 'أدوار مفصولة'}
              </button>
              <input
                type="range"
                aria-label="تباعد الأدوار"
                min={0}
                max={140}
                step={10}
                value={floorGap}
                onChange={(e) => setFloorGap(Number(e.target.value))}
                className="w-12 accent-indigo-700"
              />
            </div>
          )}
          <label
            className="flex items-center gap-1 border-r border-slate-300 pr-1.5"
            title="اختيار نوع وتشطيب الجدران المعمارية في المنظور ثلاثي الأبعاد 2.5D"
          >
            <span className="text-[10px] font-extrabold text-slate-700">نوع الجدران:</span>
            <select
              aria-label="نوع الجدران"
              value={wallMaterial}
              onChange={(e) => setWallMaterial(e.target.value as IsoWallMaterialTheme)}
              className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-slate-800 outline-none focus:border-sky-500 cursor-pointer"
            >
              {Object.values(ISO_WALL_MATERIAL_THEMES).map((theme) => (
                <option key={theme.id} value={theme.id}>
                  {theme.labelAr}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setWallOpacity((v) => (v > 0.5 ? 0.3 : 0.74))}
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold cursor-pointer ${
              wallOpacity <= 0.5
                ? 'border-amber-400 bg-amber-50 text-amber-900'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {wallOpacity <= 0.5 ? 'جدران شفافة' : 'مقطع جداري'}
          </button>
          <button
            type="button"
            title="تبديل مسار الكيابل بين التمديد الواقعي على الجدران مع النزول الرأسي للنقاط أو التمديد الأرضي"
            onClick={() => setCableRoutingMode((m) => (m === 'wall' ? 'floor' : 'wall'))}
            className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold cursor-pointer ${
              cableRoutingMode === 'wall'
                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Cable className="h-3 w-3 text-emerald-700" />
            <span>{cableRoutingMode === 'wall' ? 'كيابل على الجدران ✓' : 'كيابل أرضية'}</span>
          </button>
        </div>

        {/* Interior Zoom, Toggles & Back to 2D */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleEnterInteriorZoom}
            title="عمل زوم مباشر للداخل لمشاهدة السويتشات والكيابل على الجدران ونقاط الشبكة عن قرب"
            className="flex items-center gap-1 rounded-xl border border-emerald-400 bg-emerald-50 px-2 py-1 text-[10.5px] font-extrabold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5 text-emerald-700" />
            <span>دخول للداخل</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCables((v) => !v)}
            className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold cursor-pointer ${
              showCables
                ? 'border-sky-300 bg-sky-50 text-sky-950'
                : 'border-slate-300 bg-white text-slate-500'
            }`}
          >
            الكابلات
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold cursor-pointer ${
              showLabels
                ? 'border-sky-300 bg-sky-50 text-sky-950'
                : 'border-slate-300 bg-white text-slate-500'
            }`}
          >
            <Eye className="h-3 w-3" />
            <span>التسميات</span>
          </button>
          <button
            type="button"
            onClick={handlePrintIsometric}
            title="طباعة المنظور الأيزومتري 2.5D الحالي مباشرة بنفس زاوية التصوير والإعدادات"
            className="flex items-center gap-1 rounded-lg border border-indigo-400 bg-indigo-50 px-2 py-1 text-[10.5px] font-extrabold text-indigo-950 hover:bg-indigo-100 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-indigo-700" />
            <span>طباعة أيزومتري</span>
          </button>
          <button
            type="button"
            disabled={isExportingIsoPdf}
            onClick={() => void handleExportIsoPdf()}
            title="تصدير المنظور الأيزومتري 2.5D الحالي كملف PDF عالي الدقة"
            className="flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[10.5px] font-extrabold text-rose-900 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5 text-rose-700" />
            <span>{isExportingIsoPdf ? '...' : 'PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPrintModalOpen(true, buildCurrentIsoPrintConfig())}
            title="فتح خيارات الطباعة الأيزومترية المتقدمة (تضمين جدول الكميات / اختيار الأدوار)"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            خيارات
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            title="حفظ لقطة عالية الدقة للمشهد 2.5D (PNG)"
            className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 text-sky-700" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() => setFloorplanViewMode('2d')}
            className="rounded-xl bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            العودة 2D
          </button>
        </div>
        </div>

        {/* Row 2: Hover Info Pill (Right) & Interior Inspection Indicator (Left) — flows naturally below ribbon! */}
        {(isInteriorZoom || hoveredTip) && (
          <div className="flex w-full flex-wrap items-start justify-between gap-2">
            <div>
              {hoveredTip && (
                <div className="pointer-events-none rounded-xl border border-slate-300 bg-white/95 px-3 py-1.5 text-xs shadow-md backdrop-blur">
                  <div className="font-extrabold text-black">{hoveredTip.title}</div>
                  <div className="text-[10.5px] font-semibold text-slate-600">{hoveredTip.subtitle}</div>
                </div>
              )}
            </div>
            <div>
              {isInteriorZoom && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-emerald-400 bg-emerald-50/95 px-3 py-1 text-[11px] font-extrabold text-emerald-950 shadow-md backdrop-blur">
                  <Box className="h-3.5 w-3.5 text-emerald-700" />
                  <span>وضع المعاينة الداخلية ({Math.round(viewScale * 100)}%) — الجدران شفافة تلقائياً</span>
                  <button
                    type="button"
                    onClick={() => fitSceneToViewport()}
                    className="rounded-md border border-emerald-400 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    زوم للخارج
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Konva 2.5D Isometric Stage */}
      <div
        ref={containerRef}
        dir="ltr"
        onMouseDown={handleOrbitMouseDown}
        onMouseMove={handleOrbitMouseMove}
        onMouseUp={stopOrbitDrag}
        onMouseLeave={stopOrbitDrag}
        onContextMenu={(e) => e.preventDefault()}
        className={`h-full w-full ${
          interactionMode === 'rotate'
            ? 'cursor-ew-resize'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          scaleX={viewScale}
          scaleY={viewScale}
          x={stagePos.x}
          y={stagePos.y}
          draggable={interactionMode === 'pan'}
          onWheel={handleWheel}
          onDragEnd={(e) => {
            if (e.target === stageRef.current) {
              setStagePos({ x: e.target.x(), y: e.target.y() });
            }
          }}
          onClick={(e) => {
            if (e.target === e.target.getStage()) {
              setSelectedElement(null);
              setSelectedRoom(null);
              setSelectedCable(null);
            }
          }}
        >
          <Layer>
            {/* MODE A: MASTER CAMPUS SITE PLAN (ALL BUILDINGS + OUTDOOR CABLES IN 2.5D ISOMETRIC) */}
            {scopeMode === 'campus' && campusScene && (
              <>
                {/* Master Site Ground Plane */}
                <Line
                  points={campusScene.siteGroundPolygon.flatMap((p) => [p.x, p.y])}
                  closed
                  fill="#eef2f6"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  listening={false}
                />
                {/* Isometric Site Ground Grid */}
                {campusScene.siteGridLines.map(([a, b], idx) => (
                  <Line
                    key={`site-grid-${idx}`}
                    points={[a.x, a.y, b.x, b.y]}
                    stroke="#cbd5e1"
                    strokeWidth={1}
                    opacity={0.75}
                    listening={false}
                  />
                ))}

                {/* Outdoor Inter-Building Underground / Aerial Links across Site Ground */}
                {showCables &&
                  campusScene.outdoorLinks.map((lnk) => {
                    const isSel = lnk.cable.id === selectedCableId;
                    const flatPts = lnk.points.flatMap((p) => [p.x, p.y]);
                    const mid = midpointOfPolyline(lnk.points);
                    return (
                      <Group key={`iso-outdoor-${lnk.cable.id}`}>
                        {lnk.extensionMethod === 'underground_duct' && (
                          <Line
                            points={flatPts}
                            stroke="#f59e0b"
                            opacity={0.32}
                            strokeWidth={11 * invScaleClamped}
                            lineCap="round"
                            lineJoin="round"
                            listening={false}
                          />
                        )}
                        <Line
                          points={flatPts}
                          stroke={lnk.exceedsLimit ? '#dc2626' : lnk.color}
                          strokeWidth={(isSel ? 4.5 : 3.2) * invScaleClamped}
                          hitStrokeWidth={16 * invScaleClamped}
                          dash={
                            lnk.extensionMethod === 'aerial_messenger'
                              ? [12 * invScaleClamped, 6 * invScaleClamped]
                              : lnk.isFiber
                              ? [14 * invScaleClamped, 4 * invScaleClamped, 3 * invScaleClamped, 4 * invScaleClamped]
                              : undefined
                          }
                          lineCap="round"
                          lineJoin="round"
                          onClick={(e) => {
                            e.cancelBubble = true;
                            setSelectedCable(lnk.cable.id);
                          }}
                          onMouseEnter={() =>
                            setHoveredTip({
                              title: `${lnk.sourceBuildingName} ⇄ ${lnk.targetBuildingName}`,
                              subtitle: `${lnk.sourceElementName} ← ${lnk.targetElementName} • ${lnk.shortLabel}`,
                            })
                          }
                          onMouseLeave={() => setHoveredTip(null)}
                        />
                        {lnk.manholePoints.map((mp, mIdx) => (
                          <Rect
                            key={`iso-mh-${lnk.cable.id}-${mIdx}`}
                            x={mp.x}
                            y={mp.y}
                            width={10 * invScaleClamped}
                            height={10 * invScaleClamped}
                            offsetX={5 * invScaleClamped}
                            offsetY={5 * invScaleClamped}
                            rotation={45}
                            fill="#fef3c7"
                            stroke="#d97706"
                            strokeWidth={1.6 * invScaleClamped}
                            listening={false}
                          />
                        ))}
                        {showLabels && (
                          <Label
                            x={mid.x}
                            y={mid.y}
                            scaleX={invScaleClamped}
                            scaleY={invScaleClamped}
                            listening={false}
                          >
                            <Tag
                              fill="#ffffff"
                              stroke={lnk.exceedsLimit ? '#dc2626' : lnk.color}
                              strokeWidth={1.4}
                              cornerRadius={5}
                            />
                            <Text
                              text={lnk.shortLabel}
                              fontFamily="Arial, Tahoma, sans-serif"
                              fontSize={10}
                              fontStyle="bold"
                              fill={lnk.exceedsLimit ? '#b91c1c' : '#0f172a'}
                              padding={4}
                            />
                          </Label>
                        )}
                      </Group>
                    );
                  })}

                {/* Every Building on the Master Site Plan (converted from its real floorplans!) */}
                {campusScene.buildings.map((bld) => {
                  const isActiveBld = bld.subFacility.id === activeSub?.id;
                  return (
                    <Group key={`iso-campus-bld-${bld.subFacility.id}`}>
                      {/* Building Ground Plinth Pad */}
                      <Line
                        points={bld.plinthPolygon.flatMap((p) => [p.x, p.y])}
                        closed
                        fill={isActiveBld ? '#dbeafe' : '#e2e8f0'}
                        stroke={isActiveBld ? '#0284c7' : bld.headerColor}
                        strokeWidth={isActiveBld ? 2.8 : 1.6}
                        onClick={(e) => {
                          e.cancelBubble = true;
                          switchSubFacility(bld.subFacility.id);
                        }}
                        onDblClick={(e) => {
                          e.cancelBubble = true;
                          switchSubFacility(bld.subFacility.id);
                          fitRectToViewport(bld.bounds, undefined, undefined, 3.0);
                        }}
                        onMouseEnter={() =>
                          setHoveredTip({
                            title: bld.badgeLabel,
                            subtitle: `${bld.floors.length} أدوار • انقر مرتين للدخول ومعاينة التوصيلات الداخلية`,
                          })
                        }
                        onMouseLeave={() => setHoveredTip(null)}
                      />

                      {/* Building's Actual Multi-Story Floorplans in 2.5D Isometric */}
                      {bld.floors.map((fl) =>
                        renderFloorLayer(fl, {
                          isCampusContext: true,
                          buildingSubId: bld.subFacility.id,
                          headerColor: bld.headerColor,
                        })
                      )}
                      {renderCrossFloorRiserCables(bld.crossFloorCables)}

                      {/* Floating Building Nameplate above Roof */}
                      <Label
                        x={bld.titleAnchor.x}
                        y={bld.titleAnchor.y}
                        scaleX={invScaleClamped}
                        scaleY={invScaleClamped}
                        onClick={(e) => {
                          e.cancelBubble = true;
                          switchSubFacility(bld.subFacility.id);
                        }}
                        onDblClick={(e) => {
                          e.cancelBubble = true;
                          switchSubFacility(bld.subFacility.id);
                          fitRectToViewport(bld.bounds, undefined, undefined, 3.0);
                        }}
                      >
                        <Tag
                          fill={isActiveBld ? '#0284c7' : bld.headerColor}
                          stroke="#ffffff"
                          strokeWidth={1.6}
                          cornerRadius={7}
                          pointerDirection="down"
                          pointerWidth={10}
                          pointerHeight={7}
                        />
                        <Text
                          text={`${bld.badgeLabel} (${bld.floors.length} أدوار)`}
                          fontFamily="Arial, Tahoma, sans-serif"
                          fontSize={11.5}
                          fontStyle="bold"
                          fill="#ffffff"
                          padding={6}
                        />
                      </Label>
                    </Group>
                  );
                })}
              </>
            )}

            {/* MODE B: SINGLE BUILDING MULTI-STORY OR ACTIVE FLOOR VIEW */}
            {scopeMode !== 'campus' && buildingScene && (
              <>
                {buildingScene.floors[0] && (
                  <>
                    {buildingScene.floors[0].slabHoles &&
                    buildingScene.floors[0].slabHoles.length > 0 ? (
                      <Shape
                        sceneFunc={(ctx) => {
                          const rawCtx = ctx._context as CanvasRenderingContext2D;
                          const fl0 = buildingScene.floors[0];
                          rawCtx.save();
                          rawCtx.beginPath();
                          if (fl0.slabTop.length >= 3) {
                            rawCtx.moveTo(fl0.slabTop[0].x + 10, fl0.slabTop[0].y + 22);
                            for (let i = 1; i < fl0.slabTop.length; i += 1) {
                              rawCtx.lineTo(fl0.slabTop[i].x + 10, fl0.slabTop[i].y + 22);
                            }
                            rawCtx.closePath();
                          }
                          for (const h of fl0.slabHoles ?? []) {
                            if (h.length < 3) continue;
                            rawCtx.moveTo(h[0].x + 10, h[0].y + 22);
                            for (let i = 1; i < h.length; i += 1) {
                              rawCtx.lineTo(h[i].x + 10, h[i].y + 22);
                            }
                            rawCtx.closePath();
                          }
                          rawCtx.fillStyle = 'rgba(15, 23, 42, 0.12)';
                          rawCtx.fill('evenodd');
                          rawCtx.restore();
                        }}
                        listening={false}
                      />
                    ) : (
                      <Line
                        points={buildingScene.floors[0].slabTop.flatMap((p) => [p.x + 10, p.y + 22])}
                        closed
                        fill="rgba(15, 23, 42, 0.12)"
                        listening={false}
                      />
                    )}
                    {(buildingScene.floors[0].extraSlabs ?? []).map((ex, exIdx) => (
                      <Line
                        key={`iso-drop-shadow-extra-${exIdx}`}
                        points={ex.slabTop.flatMap((p) => [p.x + 10, p.y + 22])}
                        closed
                        fill="rgba(15, 23, 42, 0.12)"
                        listening={false}
                      />
                    ))}
                  </>
                )}
                {buildingScene.floors.map((fl) => renderFloorLayer(fl))}
                {renderCrossFloorRiserCables(buildingScene.crossFloorCables)}
              </>
            )}
          </Layer>
        </Stage>
      </div>

      {/* Unified Non-Overlapping Bottom 2.5D Dock (Legend on Right + Plan Lock & Zoom on Left) */}
      <div
        dir="rtl"
        className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-wrap-reverse items-end justify-between gap-2"
      >
        {/* Bottom-Right Site Key Legend + Compact Isometric Color Legend */}
        <div className="pointer-events-none flex flex-col items-start gap-2">
          {showSiteLegend && !isAnyModalOpen && activeSite && (
            <SiteKeyLegendCard
              activeSite={activeSite}
              allSites={sites}
              subFacilities={subFacilities}
              defaultScope={scopeMode === 'campus' ? 'entity' : scopeMode === 'activeFloor' ? 'floor' : 'site'}
              defaultCollapsed={stageSize.width > 0 && stageSize.width < 1020}
            />
          )}
          <div className="pointer-events-auto hidden sm:flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-300 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-800 shadow-md backdrop-blur">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-indigo-600" />
            <span>كابينة</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-sky-500" />
            <span>سويتش</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-500" />
            <span>ألياف</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-xs border border-emerald-800 bg-emerald-400" />
            <span>علبة نقطة RJ45</span>
          </span>
          <span className="border-r border-slate-300 pr-2 font-mono-tech text-[10.5px] text-sky-900">
            {statsSummary.buildings} مبنى • {statsSummary.floors} أدوار • {statsSummary.rooms} مساحة •{' '}
            {statsSummary.elements} عنصر • {statsSummary.cables} مسار
          </span>
        </div>
        </div>

        {/* Bottom-Left Plan Lock + Deep Zoom Slider & Controls (12% - 800%) */}
        <div className="pointer-events-auto flex flex-wrap-reverse items-center gap-2">
          <button
            type="button"
            onClick={() => togglePlanLocked()}
            aria-pressed={isPlanLocked}
            aria-label={
              isPlanLocked
                ? `إلغاء قفل مخطط ${activeSite?.name ?? ''}`
                : `قفل مخطط ${activeSite?.name ?? ''} لمنع التعديل بالخطأ`
            }
            title={
              isPlanLocked
                ? `مخطط «${activeSite?.name ?? 'الدور الحالي'}» مقفل لوحده — انقر لإلغاء القفل (يمكنك تعديل الأدوار الأخرى بحرية)`
                : `قفل مخطط «${activeSite?.name ?? 'الدور الحالي'}» فقط لمنع التغيير أو الإزالة أو النسخ أو النقل بالخطأ`
            }
            className={`flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold shadow-md backdrop-blur transition cursor-pointer ${
              isPlanLocked
                ? 'border-rose-700 bg-rose-600 text-white ring-2 ring-rose-300/80 hover:bg-rose-700'
                : 'border-slate-400 bg-white/95 text-slate-900 hover:border-amber-500 hover:bg-amber-50 hover:text-amber-950'
            }`}
          >
            {isPlanLocked ? (
              <>
                <Lock className="h-4 w-4 shrink-0" />
                <span>المخطط مقفل</span>
              </>
            ) : (
              <>
                <Unlock className="h-4 w-4 shrink-0 text-amber-700" />
                <span>قفل المخطط</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/95 px-2 py-1 text-xs shadow-md backdrop-blur">
            <button
              type="button"
              title="زوم للخارج (-)"
              onClick={() => zoomToScaleAroundCenter(viewScale / 1.25)}
              className="rounded-lg p-1 hover:bg-slate-100 cursor-pointer"
            >
              <ZoomOut className="h-4 w-4 text-slate-800" />
            </button>
            <input
              type="range"
              aria-label="مستوى التقريب للداخل والخارج"
              min={Math.round(MIN_ZOOM * 100)}
              max={600}
              step={10}
              value={Math.min(600, Math.round(viewScale * 100))}
              onChange={(e) => zoomToScaleAroundCenter(Number(e.target.value) / 100)}
              className="w-24 accent-sky-700"
            />
            <button
              type="button"
              title="زوم للداخل (+)"
              onClick={() => zoomToScaleAroundCenter(viewScale * 1.25)}
              className="rounded-lg p-1 hover:bg-slate-100 cursor-pointer"
            >
              <ZoomIn className="h-4 w-4 text-slate-800" />
            </button>
            <span className="font-mono-tech min-w-[44px] text-center text-[11px] font-extrabold text-sky-900">
              {Math.round(viewScale * 100)}%
            </span>
            <button
              type="button"
              title="ملاءمة المشهد للشاشة (0)"
              onClick={() => fitSceneToViewport()}
              className="flex items-center gap-1 rounded-lg border-r border-slate-200 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-50 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>ملاءمة</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
};
