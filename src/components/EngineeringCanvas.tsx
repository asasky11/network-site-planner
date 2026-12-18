import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Arc,
  Arrow,
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Shape,
  Stage,
  Text,
} from 'react-konva';
import {
  Layers,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minus,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
  Ruler,
  Unlock,
  X,
} from 'lucide-react';
import {
  resolveWallKindSpec,
  snapWallPointToArchitecture,
  WALL_KIND_SPECS,
  WallSnapResult,
} from '../utils/wallDrawing';
import {
  DEFAULT_ANNOTATION_LINE_HEIGHT,
  DEFAULT_CANVAS_FONT,
  DEFAULT_LABEL_LINE_HEIGHT,
  normalizeTextLineHeight,
  resolveLabelColorTheme,
} from '../data/deviceCatalog';
import { BUILDING_SYMBOL_PRESETS } from '../data/librariesCatalog';
import { renderBuildingSymbolVector } from './BuildingSymbolVector';
import { SelectionDetailsCard } from './SelectionDetailsCard';
import { SiteKeyLegendCard } from './SiteKeyLegendCard';
import { formatDecimal, parseLocaleNumber } from '../utils/numberFormat';
import {
  CABLE_CATEGORY_GROUPS,
  CABLE_EXTENSION_SPECS,
  CABLE_TYPE_SPECS,
  DEFAULT_INTER_BUILDING_METERS,
  getCableTypeSpec,
} from '../data/fiberCatalog';
import {
  getFloorContentBounds,
  registerCanvasSnapshotProvider,
} from '../utils/projectExport';
import {
  CanvasSelectableKind,
  usePlannerStore,
} from '../store/usePlannerStore';
import {
  AnnotationKind,
  ArchitecturalWallKind,
  BuildingSymbolType,
  CableExtensionMethod,
  CableType,
  CanvasAnnotation,
  ElementType,
  NetworkElement,
  Point,
  RoomDoorOpening,
  RoomZoneKind,
} from '../types/network';
import {
  buildRoomDoorsUpdate,
  computeRoomDoorGeometry,
  computeSingleRoomDoorGeometry,
  createDefaultRoomDoor,
  getRoomDoors,
  projectPointerToRoomWallDoor,
  resolveSmartRoomDoorSide,
  RoomDoorPlacementPreference,
} from '../utils/roomDoor';
import { isStairSymbolType } from '../utils/staircase';
import {
  BUILDING_FACADE_SHAPE_META,
  extractAngledFacadeSegments,
} from '../utils/angledFacade';
import { computeRoomBoundaryGeometry } from '../utils/roomBoundary';
import {
  getFootprintLocalHoles,
  getFootprintLocalOuterPolygons,
} from '../utils/footprintTrim';
import {
  isWallAlignedAccessoryType,
  isWallMountedSymbolType,
  snapAccessoryToNearestWall,
  snapDoorOrWindowToNearestWall,
} from '../utils/wallSnap';
import { getSwitchPowerAndPorts } from '../utils/bomCalculator';
import {
  canMountInsideRack,
  getRackMountedDevices,
  RACK_MOUNT_TYPE_SPECS,
  resolveRackMountType,
} from '../utils/rackPower';
import {
  collectRoomMoveMembership,
  computeFloorAreaSummary,
  detectStackedRoomElevationLevel,
  extractFloorDepartmentsLegend,
  ROOM_ZONE_LIST,
  RoomMoveMembership,
  getRoomAreaSqMeters,
  getRoomElevationLabelAr,
  getRoomElevationLevel,
  getRoomZoneSpec,
  resolveElementRoomElevationLevel,
  resolveRoomDepartmentTheme,
  scaleRoomOutlinePoints,
} from '../utils/roomLayout';
import { resolveSiteOpenSpaceGeometry } from '../utils/sitePlotSpace';
import {
  computeExtensionSharedPassageSegment,
  computeExtensionWingAreaUsage,
  DEFAULT_EXTENSION_ACCENT,
  isSingleStoryExtension,
  resolveRoomExtensionWingId,
} from '../utils/buildingExtensions';
import type { ViewportRect } from '../utils/floatingWindowLayout';
import {
  clampCenterCoord,
  computeElementScaleFromHandle,
  computePolygonEdgeDrag,
  computePolygonVertexDrag,
  computeResizedBox,
  computeResizedCenterBox,
  computeRoomLabelLayout,
  computeRotationDegFromPointer,
  getCenterBoxResizeHandles,
  getPolygonRoomHandles,
  getRectResizeHandles,
  getResizeHandleMetrics,
  getRotationHandlePoint,
  ResizeHandleDir,
  resolveElementDisplayMode,
} from '../utils/canvasResize';
import { resolveHardwareVisualKind } from '../utils/hardwareVisuals';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  canvasVectorFromBearing,
  computeBlueprintLabelLayout,
  computeCrossBuildingExteriorAnchor,
  computeTextPillSize,
  DEFAULT_FLOOR_HEIGHT_METERS,
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  distancePx,
  ensurePointOutsideBuildingBounds,
  EXTERIOR_ANCHOR_MIN_CLEARANCE_PX,
  findBuildingSiblingSites,
  findFloorRiserPoint,
  findReferenceBaseFloor,
  FLOORPLAN_SHEET_CENTER,
  formatCableLengthLabel,
  getBuildingConnectableSources,
  getBuildingSymbolLabelBaseY,
  getCableFullPoints,
  getCableRouteColor,
  getCrossBuildingConnectableSources,
  getElementLabelBaseY,
  isBuildingSymbolLabelVisible,
  isElementLabelVisible,
  metersToPixels,
  midpointOfPolyline,
  pickNextCableColor,
  pixelsToMeters,
  resolveBuildingElement,
  resolveCableAnchor,
  resolveFloorStructuralFootprint,
  snapToGrid,
} from '../utils/geometry';

const FLOORPLAN_WIDTH = 1200;
const FLOORPLAN_HEIGHT = 760;

const ELEMENT_HOVER_LABEL: Record<ElementType, string> = {
  rack: 'كبينة شبكة / راك',
  switch: 'سويتش شبكة',
  server: 'خادم / سيرفر',
  wallJack: 'نقطة جدارية',
  wifiAp: 'نقطة Wi-Fi',
  computer: 'جهاز كمبيوتر',
  printer: 'طابعة شبكية',
  fiber: 'ألياف بصرية',
};

const ELEMENT_DOT_THEME: Record<ElementType, { fill: string; stroke: string }> = {
  rack: { fill: '#1e293b', stroke: '#0f172a' },
  switch: { fill: '#0284c7', stroke: '#0c4a6e' },
  server: { fill: '#334155', stroke: '#0284c7' },
  wallJack: { fill: '#059669', stroke: '#064e3b' },
  wifiAp: { fill: '#2563eb', stroke: '#1e3a8a' },
  computer: { fill: '#0d9488', stroke: '#134e4a' },
  printer: { fill: '#d97706', stroke: '#78350f' },
  fiber: { fill: '#ca8a04', stroke: '#713f12' },
};

/**
 * Renders directional triangular callout speech-tail attached cleanly to any edge of a centered box.
 */
function renderCalloutTail(
  tailDir: NonNullable<CanvasAnnotation['calloutTailDir']>,
  annW: number,
  annH: number,
  fillColor: string,
  borderColor: string
): React.ReactNode {
  const halfW = annW / 2;
  const halfH = annH / 2;
  const spec: Record<
    NonNullable<CanvasAnnotation['calloutTailDir']>,
    { pts: number[]; mask: { x: number; y: number; w: number; h: number } }
  > = {
    bottom: {
      pts: [-9, halfH - 1, 0, halfH + 13, 9, halfH - 1],
      mask: { x: -8, y: halfH - 3, w: 16, h: 4 },
    },
    top: {
      pts: [-9, -halfH + 1, 0, -halfH - 13, 9, -halfH + 1],
      mask: { x: -8, y: -halfH - 1, w: 16, h: 4 },
    },
    left: {
      pts: [-halfW + 1, -8, -halfW - 13, 0, -halfW + 1, 8],
      mask: { x: -halfW - 1, y: -7, w: 4, h: 14 },
    },
    right: {
      pts: [halfW - 1, -8, halfW + 13, 0, halfW - 1, 8],
      mask: { x: halfW - 3, y: -7, w: 4, h: 14 },
    },
  };
  const cfg = spec[tailDir];
  return (
    <Group listening={false}>
      <Line
        points={cfg.pts}
        closed
        fill={fillColor}
        stroke={borderColor}
        strokeWidth={1.6}
      />
      <Rect x={cfg.mask.x} y={cfg.mask.y} width={cfg.mask.w} height={cfg.mask.h} fill={fillColor} />
    </Group>
  );
}

export const EngineeringCanvas: React.FC = React.memo(() => {
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const latestNetworkScan = usePlannerStore((s) => s.latestNetworkScan);
  const setInspectedSpecTarget = usePlannerStore((s) => s.setInspectedSpecTarget);
  const setNetworkPointTestTarget = usePlannerStore((s) => s.setNetworkPointTestTarget);
  const activeLocalModalId = usePlannerStore((s) => s.activeLocalModalId);
  const setActiveLocalModal = usePlannerStore((s) => s.setActiveLocalModal);
  const isAnyGlobalModalOpen = usePlannerStore(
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
  const topHudRef = useRef<HTMLDivElement>(null);
  const bottomDockRef = useRef<HTMLDivElement>(null);
  const siteLegendRef = useRef<HTMLDivElement>(null);
  const [hudSafeInsets, setHudSafeInsets] = useState<{
    top: number;
    bottom: number;
    bottomDockBox: ViewportRect | null;
    siteLegendBox: ViewportRect | null;
  }>({ top: 56, bottom: 68, bottomDockBox: null, siteLegendBox: null });
  const [detailsCardMinimized, setDetailsCardMinimized] = useState<boolean>(
    () => usePlannerStore.getState().showPropertiesSidebar
  );
  const toolMode = usePlannerStore((s) => s.toolMode);
  const isPlanLocked = usePlannerStore((s) => s.isPlanLocked);
  const togglePlanLocked = usePlannerStore((s) => s.togglePlanLocked);
  const layers = usePlannerStore((s) => s.layers);
  const snapEnabled = usePlannerStore((s) => s.snapToGrid);
  const showPaletteSidebar = usePlannerStore((s) => s.showPaletteSidebar);
  const showPropertiesSidebar = usePlannerStore((s) => s.showPropertiesSidebar);
  // When Properties sidebar toggles open, minimize floating details card so it never crowds or overlaps
  // the editing canvas; when hidden, auto-restore the smart non-overlapping details card.
  useEffect(() => {
    setDetailsCardMinimized(showPropertiesSidebar);
  }, [showPropertiesSidebar]);
  const togglePaletteSidebar = usePlannerStore((s) => s.togglePaletteSidebar);
  const togglePropertiesSidebar = usePlannerStore((s) => s.togglePropertiesSidebar);
  const toggleLayer = usePlannerStore((s) => s.toggleLayer);
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const syncFootprintFromBaseFloor = usePlannerStore((s) => s.syncFootprintFromBaseFloor);

  const selectedElementId = usePlannerStore((s) => s.selectedElementId);
  const selectedElementIds = usePlannerStore((s) => s.selectedElementIds);
  const selectedCableId = usePlannerStore((s) => s.selectedCableId);
  const selectedCableIds = usePlannerStore((s) => s.selectedCableIds);
  const selectedWallId = usePlannerStore((s) => s.selectedWallId);
  const selectedWallIds = usePlannerStore((s) => s.selectedWallIds);
  const selectedRoomId = usePlannerStore((s) => s.selectedRoomId);
  const selectedRoomIds = usePlannerStore((s) => s.selectedRoomIds);
  const selectedDeskIds = usePlannerStore((s) => s.selectedDeskIds);
  const selectedAnnotationId = usePlannerStore((s) => s.selectedAnnotationId);
  const selectedAnnotationIds = usePlannerStore((s) => s.selectedAnnotationIds);
  const selectedBuildingSymbolId = usePlannerStore((s) => s.selectedBuildingSymbolId);
  const selectedBuildingSymbolIds = usePlannerStore((s) => s.selectedBuildingSymbolIds);

  const cableDraft = usePlannerStore((s) => s.cableDraft);
  const activeCableType = usePlannerStore((s) => s.activeCableType);
  const setActiveCableType = usePlannerStore((s) => s.setActiveCableType);
  const calibrationPoints = usePlannerStore((s) => s.calibrationPoints);
  const wallStartPoint = usePlannerStore((s) => s.wallStartPoint);

  const setSelectedElement = usePlannerStore((s) => s.setSelectedElement);
  const setSelectedCable = usePlannerStore((s) => s.setSelectedCable);
  const setSelectedWall = usePlannerStore((s) => s.setSelectedWall);
  const setSelectedRoom = usePlannerStore((s) => s.setSelectedRoom);
  const toggleRoomSelection = usePlannerStore((s) => s.toggleRoomSelection);
  const setSelectedAnnotation = usePlannerStore((s) => s.setSelectedAnnotation);
  const setSelectedBuildingSymbol = usePlannerStore((s) => s.setSelectedBuildingSymbol);
  const toggleItemSelection = usePlannerStore((s) => s.toggleItemSelection);
  const clearSelection = usePlannerStore((s) => s.clearSelection);
  const moveSelectedItems = usePlannerStore((s) => s.moveSelectedItems);
  const commitMultiSelectionMove = usePlannerStore((s) => s.commitMultiSelectionMove);
  const duplicateSelectedItems = usePlannerStore((s) => s.duplicateSelectedItems);
  const alignSelectedItems = usePlannerStore((s) => s.alignSelectedItems);
  const deleteSelected = usePlannerStore((s) => s.deleteSelected);

  const totalSelectedCount =
    selectedElementIds.length +
    selectedCableIds.length +
    selectedWallIds.length +
    selectedRoomIds.length +
    selectedDeskIds.length +
    selectedAnnotationIds.length +
    selectedBuildingSymbolIds.length;
  const isMultiSelectActive = totalSelectedCount >= 2;
  const isCtrlOrCmdEvent = (evt?: MouseEvent | PointerEvent | TouchEvent | null): boolean =>
    Boolean(evt && (('ctrlKey' in evt && evt.ctrlKey) || ('metaKey' in evt && evt.metaKey)));
  const addAnnotation = usePlannerStore((s) => s.addAnnotation);
  const updateAnnotation = usePlannerStore((s) => s.updateAnnotation);
  const commitAnnotationGeometry = usePlannerStore((s) => s.commitAnnotationGeometry);
  const addBuildingSymbol = usePlannerStore((s) => s.addBuildingSymbol);
  const updateBuildingSymbol = usePlannerStore((s) => s.updateBuildingSymbol);
  const commitBuildingSymbolGeometry = usePlannerStore((s) => s.commitBuildingSymbolGeometry);
  const addElement = usePlannerStore((s) => s.addElement);
  const addElementFromCatalog = usePlannerStore((s) => s.addElementFromCatalog);
  const addFiberElement = usePlannerStore((s) => s.addFiberElement);
  const updateElement = usePlannerStore((s) => s.updateElement);
  const commitElementPosition = usePlannerStore((s) => s.commitElementPosition);
  const addRoom = usePlannerStore((s) => s.addRoom);
  const provisionRoomWithNetworkPoints = usePlannerStore((s) => s.provisionRoomWithNetworkPoints);
  const updateRoom = usePlannerStore((s) => s.updateRoom);
  const moveRoomWithContents = usePlannerStore((s) => s.moveRoomWithContents);
  const commitRoomMoveWithContents = usePlannerStore((s) => s.commitRoomMoveWithContents);
  const commitRoomGeometry = usePlannerStore((s) => s.commitRoomGeometry);
  const reorderRoom = usePlannerStore((s) => s.reorderRoom);
  const convertRoomToBuildingSymbol = usePlannerStore((s) => s.convertRoomToBuildingSymbol);
  const selectedExtensionWingId = usePlannerStore((s) => s.selectedExtensionWingId);
  const setSelectedExtensionWing = usePlannerStore((s) => s.setSelectedExtensionWing);
  const createExtensionFromRooms = usePlannerStore((s) => s.createExtensionFromRooms);
  const mergeRooms = usePlannerStore((s) => s.mergeRooms);
  const commitElementGeometry = usePlannerStore((s) => s.commitElementGeometry);
  const startCableFromSwitch = usePlannerStore((s) => s.startCableFromSwitch);
  const addCableWaypoint = usePlannerStore((s) => s.addCableWaypoint);
  const finishCableAtElement = usePlannerStore((s) => s.finishCableAtElement);
  const cancelActiveDraft = usePlannerStore((s) => s.cancelActiveDraft);
  const updateCableMeta = usePlannerStore((s) => s.updateCableMeta);
  const updateCableWaypoints = usePlannerStore((s) => s.updateCableWaypoints);
  const commitCableWaypoints = usePlannerStore((s) => s.commitCableWaypoints);
  const insertCableWaypoint = usePlannerStore((s) => s.insertCableWaypoint);
  const removeCableWaypoint = usePlannerStore((s) => s.removeCableWaypoint);
  const setCalibrationPoints = usePlannerStore((s) => s.setCalibrationPoints);
  const applyScaleCalibration = usePlannerStore((s) => s.applyScaleCalibration);
  const setWallStartPoint = usePlannerStore((s) => s.setWallStartPoint);
  const addWall = usePlannerStore((s) => s.addWall);
  const updateWallEndpoints = usePlannerStore((s) => s.updateWallEndpoints);
  const commitWallEndpoints = usePlannerStore((s) => s.commitWallEndpoints);

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];
  const activeSubFacility = subFacilities.find((sf) => sf.id === activeSite.subFacilityId);
  const referenceBaseFloor = useMemo(
    () => findReferenceBaseFloor(activeSite, sites),
    [activeSite, sites]
  );
  const baseUnderlayFootprint = useMemo(
    () => (referenceBaseFloor ? resolveFloorStructuralFootprint(referenceBaseFloor) : null),
    [referenceBaseFloor]
  );
  const showBaseFloorUnderlay = Boolean(
    referenceBaseFloor && (layers.showBaseFloorUnderlay ?? true)
  );
  const floorDepartmentsLegend = useMemo(
    () => extractFloorDepartmentsLegend(activeSite.rooms),
    [activeSite.rooms]
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const dragStartRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const buildingDragStartRef = useRef<{ id: string; x: number; y: number; rotationDeg: number } | null>(null);
  const annotationDragStartRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const multiDragRef = useRef<{
    anchorKind: CanvasSelectableKind;
    anchorId: string;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    roomMemberships: RoomMoveMembership[];
  } | null>(null);
  const roomDragStartRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    membership: RoomMoveMembership;
  } | null>(null);
  const collectSelectedRoomMemberships = useCallback((): RoomMoveMembership[] => {
    const freshState = usePlannerStore.getState();
    const freshSite =
      freshState.sites.find((s) => s.id === freshState.activeSiteId) ?? activeSite;
    const roomIds = Array.from(
      new Set([
        ...freshState.selectedRoomIds,
        ...(freshState.selectedRoomId ? [freshState.selectedRoomId] : []),
      ])
    );
    return roomIds
      .filter((rid) => {
        const r = freshSite.rooms.find((rm) => rm.id === rid);
        return Boolean(r && !r.positionLocked);
      })
      .map((rid) => collectRoomMoveMembership(freshSite, rid));
  }, [activeSite]);
  const resizeStartRef = useRef<{
    kind: 'room' | 'element' | 'annotation' | 'building';
    id: string;
    dir: ResizeHandleDir;
    x: number;
    y: number;
    width: number;
    height: number;
    rotationDeg: number;
    scale: number;
    outlinePoints?: Point[];
  } | null>(null);
  const [mergeZoneKind, setMergeZoneKind] = useState<RoomZoneKind>('space');
  const [mergeCustomName, setMergeCustomName] = useState('');
  const [drawRoomDoorPref, setDrawRoomDoorPref] = useState<RoomDoorPlacementPreference>('auto');
  const [activeWallKind, setActiveWallKind] = useState<ArchitecturalWallKind>('solid');
  const [wallOrthoSnap, setWallOrthoSnap] = useState<boolean>(true);
  const [wallArchSnap, setWallArchSnap] = useState<boolean>(true);
  const [wallHoverSnap, setWallHoverSnap] = useState<WallSnapResult | null>(null);
  const wallDragSessionRef = useRef<{ startPt: Point; dragged: boolean } | null>(null);
  const wallBodyDragRef = useRef<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [rackRuleNotice, setRackRuleNotice] = useState<string | null>(null);
  const [rackSwitchPicker, setRackSwitchPicker] = useState<{
    rackId: string;
    rackName: string;
    mode: 'start' | 'finish';
  } | null>(null);
  const rackNoticeTimerRef = useRef<number | null>(null);
  const showRackRuleNotice = useCallback((msg: string) => {
    setRackRuleNotice(msg);
    if (rackNoticeTimerRef.current) {
      window.clearTimeout(rackNoticeTimerRef.current);
    }
    rackNoticeTimerRef.current = window.setTimeout(() => {
      setRackRuleNotice(null);
    }, 4800);
  }, []);
  const [pendingNewRoomModal, setPendingNewRoomModal] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    name: string;
    doorSide: RoomDoorPlacementPreference;
    pointsCount: number;
    outletPresetId: string;
    sourceSwitchId: string;
    cableType: CableType;
    extensionMethod: CableExtensionMethod;
    autoRouteCables: boolean;
  } | null>(null);
  const [draggingRoomDoor, setDraggingRoomDoor] = useState<{
    roomId: string;
    doorIndex: number;
    door: RoomDoorOpening;
  } | null>(null);
  const rotateStartRef = useRef<{
    kind: 'element' | 'building' | 'annotation';
    id: string;
    startDeg: number;
  } | null>(null);
  const [activeRotateHud, setActiveRotateHud] = useState<{
    x: number;
    y: number;
    deg: number;
  } | null>(null);
  const labelDragStartRef = useRef<{
    kind: 'room' | 'element' | 'building';
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const cableWaypointsStartRef = useRef<{ id: string; waypoints: Point[] } | null>(null);
  const wallEndpointsStartRef = useRef<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const hasFittedOnceRef = useRef(false);

  const [size, setSize] = useState({ width: 900, height: 640 });
  const [stageScale, setStageScale] = useState(0.85);
  const [stagePos, setStagePos] = useState({ x: 30, y: 20 });
  const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
  const [floorplanImg, setFloorplanImg] = useState<HTMLImageElement | null>(null);
  const [hoveredBadge, setHoveredBadge] = useState<{
    title: string;
    subtitle?: string;
  } | null>(null);

  // Room drawing drag state
  const [roomDraftStart, setRoomDraftStart] = useState<Point | null>(null);
  const [roomDraftCurrent, setRoomDraftCurrent] = useState<Point | null>(null);

  // Calibration modal state
  const [calibrationInputMeters, setCalibrationInputMeters] = useState('10');

  const fitToFloorplan = useCallback(
    (w = size.width, h = size.height) => {
      if (w <= 0 || h <= 0) return;
      const padding = 36;
      const contentBounds = getFloorContentBounds(
        activeSite,
        40,
        sites,
        Boolean(layers.showElementLabels)
      );

      // Compute shared building union bounds across ALL sibling floors of the same building
      // (including buildingFootprint) so switching floors NEVER shifts the camera or makes
      // a newly dropped staircase/accessory appear to jump!
      const siblingFloors = findBuildingSiblingSites(activeSite, sites);
      let unionMinX = Infinity;
      let unionMinY = Infinity;
      let unionMaxX = -Infinity;
      let unionMaxY = -Infinity;
      const includeRectBounds = (x: number, y: number, rw: number, rh: number) => {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(rw) || !Number.isFinite(rh)) {
          return;
        }
        unionMinX = Math.min(unionMinX, x);
        unionMinY = Math.min(unionMinY, y);
        unionMaxX = Math.max(unionMaxX, x + rw);
        unionMaxY = Math.max(unionMaxY, y + rh);
      };

      if (contentBounds) {
        includeRectBounds(contentBounds.x, contentBounds.y, contentBounds.width, contentBounds.height);
      }
      if (activeSite.buildingFootprint) {
        const fp = activeSite.buildingFootprint;
        includeRectBounds(fp.x - 40, fp.y - 40, fp.width + 80, fp.height + 80);
      }
      (activeSite.buildingExtensions ?? []).forEach((ext) => {
        includeRectBounds(ext.x - 40, ext.y - 40, ext.width + 80, ext.height + 80);
      });
      siblingFloors.forEach((sf) => {
        const sb = getFloorContentBounds(sf, 40, sites, Boolean(layers.showElementLabels));
        if (sb) {
          includeRectBounds(sb.x, sb.y, sb.width, sb.height);
        }
        if (sf.buildingFootprint) {
          const fp = sf.buildingFootprint;
          includeRectBounds(fp.x - 40, fp.y - 40, fp.width + 80, fp.height + 80);
        }
        (sf.buildingExtensions ?? []).forEach((ext) => {
          includeRectBounds(ext.x - 40, ext.y - 40, ext.width + 80, ext.height + 80);
        });
      });

      const hasUnion =
        Number.isFinite(unionMinX) &&
        Number.isFinite(unionMinY) &&
        Number.isFinite(unionMaxX) &&
        Number.isFinite(unionMaxY) &&
        unionMaxX > unionMinX &&
        unionMaxY > unionMinY;

      const targetBounds = hasUnion
        ? {
            x: unionMinX,
            y: unionMinY,
            width: unionMaxX - unionMinX,
            height: unionMaxY - unionMinY,
          }
        : {
            x: FLOORPLAN_SHEET_CENTER.x - FLOORPLAN_WIDTH / 2,
            y: FLOORPLAN_SHEET_CENTER.y - FLOORPLAN_HEIGHT / 2,
            width: FLOORPLAN_WIDTH,
            height: FLOORPLAN_HEIGHT,
          };

      const safeW = Math.max(120, targetBounds.width);
      const safeH = Math.max(100, targetBounds.height);
      const scaleX = (w - padding * 2) / safeW;
      const scaleY = (h - padding * 2) / safeH;
      const bestScale = Math.max(0.35, Math.min(1.4, Math.min(scaleX, scaleY)));
      setStageScale(bestScale);
      setStagePos({
        x: Math.round((w - safeW * bestScale) / 2 - targetBounds.x * bestScale),
        y: Math.round((h - safeH * bestScale) / 2 - targetBounds.y * bestScale),
      });
    },
    [activeSite, layers.showElementLabels, sites, size.height, size.width]
  );

  const fitToFloorplanRef = useRef(fitToFloorplan);
  fitToFloorplanRef.current = fitToFloorplan;

  const prevSizeRef = useRef({ width: 0, height: 0 });
  const prevFittedSiteIdRef = useRef<string | null>(null);
  const prevAutoCenterSignatureRef = useRef<string>('');

  // NOTE: Never auto-run alignBuildingFloorsCenter() on mount or navigation!
  // Every room, staircase, building accessory, and component stays strictly pinned at its exact drop coordinates.

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 0 && h > 0) {
          setSize({ width: w, height: h });
          if (!hasFittedOnceRef.current) {
            hasFittedOnceRef.current = true;
            prevSizeRef.current = { width: w, height: h };
            fitToFloorplanRef.current(w, h);
          } else {
            prevSizeRef.current = { width: w, height: h };
          }
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Re-fit ONLY the camera viewport (never modifying element coordinates) when switching to another floor/building
  const autoCenterSignature = `${activeSite.id}:${activeSite.floorplanUrl ?? ''}`;
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    if (
      prevFittedSiteIdRef.current !== activeSite.id ||
      prevAutoCenterSignatureRef.current !== autoCenterSignature
    ) {
      prevFittedSiteIdRef.current = activeSite.id;
      prevAutoCenterSignatureRef.current = autoCenterSignature;
      fitToFloorplanRef.current(size.width, size.height);
    }
  }, [activeSite.id, autoCenterSignature, size.height, size.width]);

  useEffect(() => {
    registerCanvasSnapshotProvider((siteId) => {
      const stage = stageRef.current;
      if (!stage || siteId !== activeSiteId) return null;
      const bounds = getFloorContentBounds(
        activeSite,
        40,
        sites,
        Boolean(layers.showElementLabels)
      );
      if (!bounds) return null;

      const gizmoLayer = stage.findOne('.export-hide-layer');
      const prevPos = stage.position();
      const prevScale = stage.scale();
      const prevWidth = stage.width();
      const prevHeight = stage.height();

      try {
        gizmoLayer?.visible(false);
        const targetWidth = Math.min(2400, Math.max(1000, Math.round(bounds.width * 1.6)));
        const captureScale = targetWidth / bounds.width;
        const targetHeight = Math.max(320, Math.round(bounds.height * captureScale));

        stage.width(targetWidth);
        stage.height(targetHeight);
        stage.scale({ x: captureScale, y: captureScale });
        stage.position({
          x: -bounds.x * captureScale,
          y: -bounds.y * captureScale,
        });
        stage.batchDraw();

        return stage.toDataURL({
          x: 0,
          y: 0,
          width: targetWidth,
          height: targetHeight,
          pixelRatio: 2,
          mimeType: 'image/png',
        });
      } catch {
        return null;
      } finally {
        gizmoLayer?.visible(true);
        stage.width(prevWidth);
        stage.height(prevHeight);
        stage.scale(prevScale);
        stage.position(prevPos);
        stage.batchDraw();
      }
    });
      return () => registerCanvasSnapshotProvider(null);
  }, [activeSite, activeSiteId, layers.showElementLabels, sites]);

  useEffect(() => {
    if (!activeSite.floorplanUrl) {
      setFloorplanImg(null);
      return;
    }
    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      if (!cancelled) setFloorplanImg(img);
    };
    img.onerror = () => {
      if (!cancelled) setFloorplanImg(null);
    };
    img.src = activeSite.floorplanUrl;
    return () => {
      cancelled = true;
    };
  }, [activeSite.floorplanUrl]);

  const snapPoint = useCallback(
    (pt: Point): Point => {
      if (!snapEnabled) return pt;
      return { x: snapToGrid(pt.x, 10), y: snapToGrid(pt.y, 10) };
    },
    [snapEnabled]
  );

  const getWorldPointer = useCallback(
    (applySnap = true): Point | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const pointer = stage.getPointerPosition();
      if (!pointer) return null;
      const raw = {
        x: (pointer.x - stagePos.x) / stageScale,
        y: (pointer.y - stagePos.y) / stageScale,
      };
      return applySnap ? snapPoint(raw) : raw;
    },
    [snapPoint, stagePos.x, stagePos.y, stageScale]
  );

  const gridLines = useMemo(() => {
    if (!layers.showGrid) return { minor: [] as number[][], major: [] as number[][] };
    const minorStep = 25;
    const majorStep = 100;

    const minX = Math.floor(-stagePos.x / stageScale / minorStep) * minorStep - minorStep;
    const maxX = Math.ceil((size.width - stagePos.x) / stageScale / minorStep) * minorStep + minorStep;
    const minY = Math.floor(-stagePos.y / stageScale / minorStep) * minorStep - minorStep;
    const maxY = Math.ceil((size.height - stagePos.y) / stageScale / minorStep) * minorStep + minorStep;

    const minor: number[][] = [];
    const major: number[][] = [];

    for (let x = minX; x <= maxX; x += minorStep) {
      const target = Math.abs(x % majorStep) < 0.01 ? major : minor;
      target.push([x, minY, x, maxY]);
    }
    for (let y = minY; y <= maxY; y += minorStep) {
      const target = Math.abs(y % majorStep) < 0.01 ? major : minor;
      target.push([minX, y, maxX, y]);
    }
    return { minor, major };
  }, [layers.showGrid, size.height, size.width, stagePos.x, stagePos.y, stageScale]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const scaleBy = 1.09;
    const oldScale = stageScale;
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const newScale = Math.max(0.25, Math.min(3.5, direction > 0 ? oldScale * scaleBy : oldScale / scaleBy));

    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };

    setStageScale(newScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isPlanLocked) return;
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const stage = stageRef.current;
    const curStageX = stage ? stage.x() : stagePos.x;
    const curStageY = stage ? stage.y() : stagePos.y;
    const curStageScale = stage && stage.scaleX() > 0 ? stage.scaleX() : stageScale;
    const rawWorldPt = {
      x: Math.round((sx - curStageX) / curStageScale),
      y: Math.round((sy - curStageY) / curStageScale),
    };
    const worldPt = snapPoint(rawWorldPt);

    const annKind = e.dataTransfer.getData('application/netplan-annotation') as AnnotationKind;
    if (annKind) {
      addAnnotation(annKind, worldPt.x, worldPt.y);
      return;
    }

    const buildingType = e.dataTransfer.getData(
      'application/netplan-building'
    ) as BuildingSymbolType;
    if (buildingType) {
      addBuildingSymbol(buildingType, worldPt.x, worldPt.y);
      return;
    }

    const catalogPresetId = e.dataTransfer.getData('application/netplan-catalog');
    if (catalogPresetId) {
      addElementFromCatalog(catalogPresetId, worldPt.x, worldPt.y);
      return;
    }

    const fiberPresetId = e.dataTransfer.getData('application/netplan-fiber');
    if (fiberPresetId) {
      addFiberElement(fiberPresetId, worldPt.x, worldPt.y);
      return;
    }

    const elementType = e.dataTransfer.getData('application/netplan-element') as ElementType;
    if (!elementType) return;
    const rawPatch = e.dataTransfer.getData('application/netplan-element-patch');
    let parsedPatch: Partial<NetworkElement> | undefined;
    if (rawPatch) {
      try {
        parsedPatch = JSON.parse(rawPatch) as Partial<NetworkElement>;
      } catch {
        parsedPatch = undefined;
      }
    }
    addElement(elementType, worldPt.x, worldPt.y, parsedPatch);
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const targetName = e.target.name();
    const clickedOnEmpty =
      e.target === e.target.getStage() ||
      targetName === 'bg-floorplan' ||
      targetName === 'bg-footprint-surface' ||
      targetName === 'bg-room-surface';

    if (!isPlanLocked && (toolMode === 'drawRoom' || toolMode === 'drawCorridor')) {
      const pt = getWorldPointer(true);
      if (!pt) return;
      setRoomDraftStart(pt);
      setRoomDraftCurrent(pt);
      return;
    }

    if (!isPlanLocked && toolMode === 'calibrate') {
      const pt = getWorldPointer(false);
      if (!pt) return;
      if (calibrationPoints.length === 0) {
        setCalibrationPoints([pt]);
      } else if (calibrationPoints.length === 1) {
        setCalibrationPoints([calibrationPoints[0], pt]);
      } else {
        setCalibrationPoints([pt]);
      }
      return;
    }

    if (!isPlanLocked && toolMode === 'drawWall') {
      const rawPt = getWorldPointer(false);
      if (!rawPt) return;
      const snapRes = snapWallPointToArchitecture(rawPt, {
        rooms: activeSite.rooms,
        walls: activeSite.walls,
        buildingFootprint: activeSite.buildingFootprint,
        startPoint: wallStartPoint,
        orthoSnap: wallOrthoSnap,
        archSnap: wallArchSnap,
        shiftLock: Boolean(e.evt?.shiftKey),
        gridSize: snapEnabled ? 10 : null,
      });
      setWallHoverSnap(snapRes);
      if (!wallStartPoint) {
        setWallStartPoint(snapRes.point);
        wallDragSessionRef.current = { startPt: snapRes.point, dragged: false };
      } else {
        wallDragSessionRef.current = null;
        if (distancePx(wallStartPoint, snapRes.point) > 5) {
          addWall(wallStartPoint.x, wallStartPoint.y, snapRes.point.x, snapRes.point.y, {
            wallKind: activeWallKind,
          });
        } else {
          setWallStartPoint(null);
        }
      }
      return;
    }

    if (!isPlanLocked && toolMode === 'drawCable') {
      if (cableDraft && clickedOnEmpty) {
        const pt = getWorldPointer(true);
        if (pt) addCableWaypoint(pt);
      }
      return;
    }

    if (
      targetName === 'bg-floorplan' ||
      targetName === 'bg-footprint-surface' ||
      e.target === e.target.getStage()
    ) {
      if (!isCtrlOrCmdEvent(e.evt)) {
        clearSelection();
      }
    }
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (toolMode === 'drawWall') {
      const rawPt = getWorldPointer(false);
      if (rawPt) {
        const snapRes = snapWallPointToArchitecture(rawPt, {
          rooms: activeSite.rooms,
          walls: activeSite.walls,
          buildingFootprint: activeSite.buildingFootprint,
          startPoint: wallStartPoint,
          orthoSnap: wallOrthoSnap,
          archSnap: wallArchSnap,
          shiftLock: Boolean(e.evt?.shiftKey),
          gridSize: snapEnabled ? 10 : null,
        });
        setWallHoverSnap(snapRes);
        setCursorWorld(snapRes.point);
        if (
          wallDragSessionRef.current &&
          distancePx(wallDragSessionRef.current.startPt, snapRes.point) >= 8
        ) {
          wallDragSessionRef.current.dragged = true;
        }
      }
      return;
    }
    const pt = getWorldPointer(toolMode !== 'calibrate');
    if (pt) {
      setCursorWorld(pt);
      if ((toolMode === 'drawRoom' || toolMode === 'drawCorridor') && roomDraftStart) {
        setRoomDraftCurrent(pt);
      }
    }
  };

  const handleStageMouseUp = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (isPlanLocked) {
      if (roomDraftStart || roomDraftCurrent) {
        setRoomDraftStart(null);
        setRoomDraftCurrent(null);
      }
      wallDragSessionRef.current = null;
      return;
    }
    if (toolMode === 'drawWall') {
      const dragSess = wallDragSessionRef.current;
      wallDragSessionRef.current = null;
      // Click-and-Drag wall drawing: if user dragged >= 8px from Point A, complete wall immediately on release!
      // Simple single-click release (< 8px) keeps wallStartPoint active for classic Two-Click mode.
      if (dragSess?.dragged && wallStartPoint) {
        const rawPt = getWorldPointer(false);
        const endSnap = rawPt
          ? snapWallPointToArchitecture(rawPt, {
              rooms: activeSite.rooms,
              walls: activeSite.walls,
              buildingFootprint: activeSite.buildingFootprint,
              startPoint: wallStartPoint,
              orthoSnap: wallOrthoSnap,
              archSnap: wallArchSnap,
              shiftLock: Boolean(e.evt?.shiftKey),
              gridSize: snapEnabled ? 10 : null,
            })
          : wallHoverSnap;
        const endPt = endSnap?.point ?? cursorWorld;
        if (endPt && distancePx(wallStartPoint, endPt) > 5) {
          addWall(wallStartPoint.x, wallStartPoint.y, endPt.x, endPt.y, {
            wallKind: activeWallKind,
          });
        } else {
          setWallStartPoint(null);
        }
      }
      return;
    }
    if ((toolMode === 'drawRoom' || toolMode === 'drawCorridor') && roomDraftStart && roomDraftCurrent) {
      const dx = Math.abs(roomDraftCurrent.x - roomDraftStart.x);
      const dy = Math.abs(roomDraftCurrent.y - roomDraftStart.y);
      const minDimPx = Math.max(10, Math.round(activeSite.pixelsPerMeter * 1));
      const didDrag = dx >= 6 || dy >= 6;

      if (toolMode === 'drawCorridor') {
        const width = didDrag ? Math.max(minDimPx, Math.round(dx)) : Math.max(minDimPx, Math.round(activeSite.pixelsPerMeter * 6));
        const height = didDrag ? Math.max(minDimPx, Math.round(dy)) : Math.max(minDimPx, Math.round(activeSite.pixelsPerMeter * 1.5));
        const x = didDrag ? Math.min(roomDraftStart.x, roomDraftCurrent.x) : roomDraftStart.x;
        const y = didDrag ? Math.min(roomDraftStart.y, roomDraftCurrent.y) : roomDraftStart.y;
        const corridorNum = activeSite.rooms.filter((r) => r.zoneKind === 'corridor').length + 1;
        const name = corridorNum === 1 ? 'الممر الرئيسي' : `ممر حركة ${corridorNum}`;
        const isVerticalCorridor = height > width * 1.35;

        addRoom({
          name,
          x,
          y,
          width,
          height,
          zoneKind: 'corridor',
          labelStyle: {
            visible: true,
            orientation: isVerticalCorridor ? 'vertical' : 'horizontal',
          },
        });
      } else {
        const x = didDrag ? Math.min(roomDraftStart.x, roomDraftCurrent.x) : roomDraftStart.x;
        const y = didDrag ? Math.min(roomDraftStart.y, roomDraftCurrent.y) : roomDraftStart.y;
        const width = didDrag ? Math.max(minDimPx, Math.round(dx)) : 220;
        const height = didDrag ? Math.max(minDimPx, Math.round(dy)) : 175;

        const roomNum = activeSite.rooms.filter((r) => r.zoneKind !== 'corridor').length + 1;
        const name = roomNum === 1 ? 'غرفة السيرفرات (MDF)' : `غرفة ${roomNum}`;
        const doorSide = resolveSmartRoomDoorSide(
          { x, y, width, height },
          activeSite.rooms,
          drawRoomDoorPref
        );

        const roomCenter = { x: x + width / 2, y: y + height / 2 };
        const sameFloorSwitches = activeSite.elements
          .filter((el) => el.type === 'switch')
          .sort(
            (a, b) =>
              Math.hypot(a.x - roomCenter.x, a.y - roomCenter.y) -
              Math.hypot(b.x - roomCenter.x, b.y - roomCenter.y)
          );
        const crossFloorSwitches = crossFloorConnectables.filter(
          (o) => o.element.type === 'switch'
        );
        const defaultSwitchId =
          sameFloorSwitches[0]?.id ?? crossFloorSwitches[0]?.element.id ?? '';

        setActiveLocalModal('canvas:newRoom');
        setPendingNewRoomModal({
          x,
          y,
          width,
          height,
          name,
          doorSide: doorSide ?? 'none',
          pointsCount: roomNum === 1 ? 0 : 2,
          outletPresetId: 'wallbox-faceplate-single',
          sourceSwitchId: defaultSwitchId,
          cableType: activeCableType === 'Cat6' ? 'Cat6' : activeCableType,
          extensionMethod: 'conduit_wall',
          autoRouteCables: Boolean(defaultSwitchId),
        });
      }

      setRoomDraftStart(null);
      setRoomDraftCurrent(null);
    }
  };

  const handleElementClick = (el: NetworkElement, e: Konva.KonvaEventObject<MouseEvent>) => {
    e.cancelBubble = true;

    if (toolMode === 'drawCable') {
      if (el.type === 'rack') {
        const mountedSwitches = activeSite.elements.filter(
          (item) => item.type === 'switch' && item.rackId === el.id
        );
        if (mountedSwitches.length === 0) {
          setRackSwitchPicker(null);
          showRackRuleNotice(
            `الكابينة (${el.name}) حاوية تثبيت وتغذية كهربائية (PDU) فقط ولا تتصل بها نقاط الشبكة — أضف سويتش داخلها ثم وصّل به.`
          );
          return;
        }
        if (!cableDraft) {
          if (mountedSwitches.length === 1) {
            setRackSwitchPicker(null);
            startCableFromSwitch(mountedSwitches[0].id);
            showRackRuleNotice(
              `تم بدء التوصيل الشبكي من السويتش (${mountedSwitches[0].name}) داخل الكابينة (${el.name}).`
            );
          } else {
            setRackSwitchPicker({ rackId: el.id, rackName: el.name, mode: 'start' });
          }
          return;
        }
        const targetSwitches = mountedSwitches.filter(
          (sw) => sw.id !== cableDraft.sourceSwitchId
        );
        if (targetSwitches.length === 1) {
          setRackSwitchPicker(null);
          finishCableAtElement(targetSwitches[0].id);
          showRackRuleNotice(
            `تم ربط السويتش (${targetSwitches[0].name}) داخل الكابينة (${el.name}) بنجاح.`
          );
        } else if (targetSwitches.length > 1) {
          setRackSwitchPicker({ rackId: el.id, rackName: el.name, mode: 'finish' });
        } else {
          setRackSwitchPicker(null);
          showRackRuleNotice(
            `لا يوجد سويتش آخر داخل الكابينة (${el.name}) للتوصيل به — أضف سويتش ثاني داخل الكابينة أو اختر جهازاً آخر.`
          );
        }
        return;
      }
      setRackSwitchPicker(null);
      if (!cableDraft) {
        if (el.type === 'switch' || el.type === 'fiber' || el.type === 'wallJack') {
          startCableFromSwitch(el.id);
        }
      } else {
        if (el.id !== cableDraft.sourceSwitchId) {
          finishCableAtElement(el.id);
        }
      }
      return;
    }

    if (toolMode === 'select') {
      if (isCtrlOrCmdEvent(e.evt)) {
        toggleItemSelection('element', el.id);
      } else {
        setSelectedElement(el.id);
      }
    }
  };

  const selectedElement =
    toolMode === 'select'
      ? activeSite.elements.find((e) => e.id === selectedElementId)
      : undefined;

  const selectedCable =
    toolMode === 'select'
      ? activeSite.cables.find((c) => c.id === selectedCableId)
      : undefined;

  const selectedWall =
    toolMode === 'select'
      ? activeSite.walls.find((w) => w.id === selectedWallId)
      : undefined;

  const selectedRoom =
    toolMode === 'select'
      ? activeSite.rooms.find((r) => r.id === selectedRoomId)
      : undefined;

  const selectedBuildingSymbol =
    toolMode === 'select'
      ? (activeSite.buildingSymbols ?? []).find((b) => b.id === selectedBuildingSymbolId)
      : undefined;

  const selectedAnnotation =
    toolMode === 'select'
      ? (activeSite.annotations ?? []).find((a) => a.id === selectedAnnotationId)
      : undefined;

  useEffect(() => {
    const syncInsets = () => {
      const topH = topHudRef.current ? Math.ceil(topHudRef.current.getBoundingClientRect().height) : 0;
      const botRect = bottomDockRef.current?.getBoundingClientRect();
      const legRect = siteLegendRef.current?.getBoundingClientRect();
      const parentRect = containerRef.current?.getBoundingClientRect();
      const botH = botRect ? Math.ceil(botRect.height) : 0;
      const bottomDockBox: ViewportRect | null =
        botRect && parentRect && botRect.width > 0 && botRect.height > 0
          ? {
              x: Math.max(0, botRect.left - parentRect.left - 8),
              y: Math.max(0, botRect.top - parentRect.top - 8),
              width: botRect.width + 16,
              height: botRect.height + 16,
            }
          : null;
      const siteLegendBox: ViewportRect | null =
        legRect && parentRect && legRect.width > 0 && legRect.height > 0
          ? {
              x: Math.max(0, legRect.left - parentRect.left - 8),
              y: Math.max(0, legRect.top - parentRect.top - 8),
              width: legRect.width + 16,
              height: legRect.height + 16,
            }
          : null;
      setHudSafeInsets({
        top: Math.max(16, topH + 18),
        bottom: Math.max(16, botH + 20),
        bottomDockBox,
        siteLegendBox,
      });
    };
    syncInsets();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncInsets);
      if (topHudRef.current) ro.observe(topHudRef.current);
      if (bottomDockRef.current) ro.observe(bottomDockRef.current);
      if (siteLegendRef.current) ro.observe(siteLegendRef.current);
      if (containerRef.current) ro.observe(containerRef.current);
      return () => ro.disconnect();
    }
  }, [size.width, size.height, isPlanLocked, toolMode, isMultiSelectActive, floorDepartmentsLegend.length, referenceBaseFloor, rackRuleNotice, layers.showSiteLegend]);

  // Auto-close local New Room modal whenever another global or local modal becomes active
  useEffect(() => {
    if (activeLocalModalId !== 'canvas:newRoom' && pendingNewRoomModal) {
      setPendingNewRoomModal(null);
    }
  }, [activeLocalModalId, pendingNewRoomModal]);

  // Compute screen-space bounding boxes to keep SelectionDetailsCard clear of the selected work area & HUDs
  const detailsCardAvoidRects = useMemo<ViewportRect[]>(() => {
    const rects: ViewportRect[] = [];
    if (hudSafeInsets.bottomDockBox) {
      rects.push(hudSafeInsets.bottomDockBox);
    }
    if (hudSafeInsets.siteLegendBox) {
      rects.push(hudSafeInsets.siteLegendBox);
    }
    const worldToScreenRect = (wx: number, wy: number, ww: number, wh: number, pad = 26): ViewportRect => ({
      x: wx * stageScale + stagePos.x - pad,
      y: wy * stageScale + stagePos.y - pad,
      width: Math.max(32, ww * stageScale) + pad * 2,
      height: Math.max(32, wh * stageScale) + pad * 2,
    });
    if (selectedRoom) {
      rects.push(worldToScreenRect(selectedRoom.x, selectedRoom.y, selectedRoom.width, selectedRoom.height, 28));
    } else if (selectedElement) {
      rects.push(worldToScreenRect(selectedElement.x - 28, selectedElement.y - 28, 56, 56, 28));
    } else if (selectedBuildingSymbol) {
      rects.push(
        worldToScreenRect(
          selectedBuildingSymbol.x - selectedBuildingSymbol.width / 2,
          selectedBuildingSymbol.y - selectedBuildingSymbol.height / 2,
          selectedBuildingSymbol.width,
          selectedBuildingSymbol.height,
          28
        )
      );
    } else if (selectedAnnotation) {
      rects.push(
        worldToScreenRect(
          selectedAnnotation.x - selectedAnnotation.width / 2,
          selectedAnnotation.y - selectedAnnotation.height / 2,
          selectedAnnotation.width,
          selectedAnnotation.height,
          24
        )
      );
    } else if (selectedWall) {
      const minX = Math.min(selectedWall.x1, selectedWall.x2);
      const minY = Math.min(selectedWall.y1, selectedWall.y2);
      rects.push(
        worldToScreenRect(
          minX,
          minY,
          Math.abs(selectedWall.x2 - selectedWall.x1),
          Math.abs(selectedWall.y2 - selectedWall.y1),
          24
        )
      );
    } else if (selectedCable) {
      const pts = getCableFullPoints(selectedCable, activeSite.elements, activeSite, sites);
      if (pts.length > 0) {
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        rects.push(worldToScreenRect(minX, minY, Math.max(...xs) - minX, Math.max(...ys) - minY, 20));
      }
    }
    return rects;
  }, [
    activeSite,
    hudSafeInsets.bottomDockBox,
    selectedAnnotation,
    selectedBuildingSymbol,
    selectedCable,
    selectedElement,
    selectedRoom,
    selectedWall,
    sites,
    stagePos.x,
    stagePos.y,
    stageScale,
  ]);

  const crossFloorConnectables = useMemo(
    () =>
      getBuildingConnectableSources(activeSite, sites, ['switch', 'fiber']).filter(
        (opt) => opt.isCrossFloor
      ),
    [activeSite, sites]
  );
  const crossBuildingConnectables = useMemo(
    () =>
      getCrossBuildingConnectableSources(activeSite, sites, subFacilities, ['switch', 'fiber']),
    [activeSite, sites, subFacilities]
  );
  const projectElements = useMemo(() => sites.flatMap((s) => s.elements), [sites]);
  const projectCables = useMemo(() => sites.flatMap((s) => s.cables), [sites]);

  // Outgoing cross-floor (same building) & cross-building links fed FROM switches/fiber on activeSite
  const outgoingRemoteLinks = useMemo(() => {
    const localElById = new Map(activeSite.elements.map((e) => [e.id, e]));
    if (localElById.size === 0) return [];
    const siblingIds = new Set(findBuildingSiblingSites(activeSite, sites).map((s) => s.id));
    const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
    const out: Array<{
      cable: (typeof sites)[number]['cables'][number];
      sourceEl: NetworkElement;
      targetEl: NetworkElement;
      destFloor: (typeof sites)[number];
      destBuildingName?: string;
      isCrossBuilding: boolean;
      isCrossFloor: boolean;
      portalPoint: Point;
      directionDeg?: number;
      directionLabelAr?: string;
      directionArrow?: string;
      interBuildingMeters: number;
      elevationLevel: number;
    }> = [];

    for (const otherFloor of sites) {
      if (otherFloor.id === activeSite.id) continue;
      const isCrossBld = !siblingIds.has(otherFloor.id);
      const destBuildingName = isCrossBld
        ? (otherFloor.subFacilityId ? subById.get(otherFloor.subFacilityId)?.name : undefined) ??
          otherFloor.name
        : undefined;
      for (const cab of otherFloor.cables) {
        const srcEl = localElById.get(cab.sourceSwitchId);
        if (!srcEl) continue;
        const tgtEl = otherFloor.elements.find((e) => e.id === cab.targetElementId);
        if (!tgtEl) continue;
        const elevationLevel = resolveElementRoomElevationLevel(srcEl, activeSite.rooms);
        if (isCrossBld) {
          const departure = computeCrossBuildingExteriorAnchor({
            currentSite: activeSite,
            sourceFloor: otherFloor,
            targetPoint: { x: srcEl.x, y: srcEl.y },
            subFacilities,
          });
          out.push({
            cable: cab,
            sourceEl: srcEl,
            targetEl: tgtEl,
            destFloor: otherFloor,
            destBuildingName,
            isCrossBuilding: true,
            isCrossFloor: false,
            portalPoint: departure.point,
            directionDeg: departure.directionDeg,
            directionLabelAr: departure.directionLabelAr,
            directionArrow: departure.directionArrow,
            interBuildingMeters:
              cab.interBuildingMeters ??
              departure.autoDistanceMeters ??
              DEFAULT_INTER_BUILDING_METERS,
            elevationLevel,
          });
        } else {
          const riserPt = findFloorRiserPoint(
            activeSite,
            { x: tgtEl.x, y: tgtEl.y },
            otherFloor,
            { x: srcEl.x, y: srcEl.y }
          ).point;
          out.push({
            cable: cab,
            sourceEl: srcEl,
            targetEl: tgtEl,
            destFloor: otherFloor,
            isCrossBuilding: false,
            isCrossFloor: true,
            portalPoint: riserPt,
            interBuildingMeters: 0,
            elevationLevel,
          });
        }
      }
    }
    return out;
  }, [activeSite, sites, subFacilities]);

  const cableDraftResolution = useMemo(() => {
    if (!cableDraft) return null;
    const resolved = resolveBuildingElement(cableDraft.sourceSwitchId, activeSite, sites);
    if (!resolved) return null;
    const exteriorMeta = resolved.isCrossBuilding
      ? computeCrossBuildingExteriorAnchor({
          currentSite: activeSite,
          sourceFloor: resolved.floor,
          targetPoint: cursorWorld ?? undefined,
          subFacilities,
        })
      : null;
    const startPt =
      resolved.isCrossBuilding && exteriorMeta
        ? exteriorMeta.point
        : resolved.isCrossFloor
        ? findFloorRiserPoint(
            activeSite,
            { x: resolved.element.x, y: resolved.element.y },
            resolved.floor,
            cursorWorld ?? undefined
          ).point
        : { x: resolved.element.x, y: resolved.element.y };
    const floorDelta = resolved.isCrossBuilding
      ? Math.abs((activeSite.floorNumber ?? 1) - (resolved.floor.floorNumber ?? 1))
      : resolved.isCrossFloor
      ? Math.max(1, Math.abs((activeSite.floorNumber ?? 1) - (resolved.floor.floorNumber ?? 1)))
      : 0;
    const verticalMeters = floorDelta * DEFAULT_FLOOR_HEIGHT_METERS;
    const interBuildingMeters = resolved.isCrossBuilding
      ? exteriorMeta?.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS
      : 0;
    const sourceBuildingName = resolved.isCrossBuilding
      ? subFacilities.find((sf) => sf.id === resolved.floor.subFacilityId)?.name ??
        resolved.floor.name
      : undefined;
    const pts: Point[] = [startPt, ...cableDraft.waypoints];
    if (cursorWorld) pts.push(cursorWorld);
    return {
      resolved,
      pts,
      verticalMeters,
      interBuildingMeters,
      sourceBuildingName,
      directionDeg: exteriorMeta?.directionDeg,
      directionLabelAr: exteriorMeta?.directionLabelAr,
      directionArrow: exteriorMeta?.directionArrow,
    };
  }, [activeSite, cableDraft, cursorWorld, sites, subFacilities]);

  const cableDraftPoints = cableDraftResolution?.pts ?? [];

  const cableDraftMetrics = useMemo(() => {
    if (!cableDraftResolution || cableDraftResolution.pts.length < 2) return null;
    return calculateCableMetrics(
      cableDraftResolution.pts,
      activeSite.pixelsPerMeter,
      CABLE_SLACK_MULTIPLIER,
      activeCableType,
      cableDraftResolution.verticalMeters,
      cableDraftResolution.interBuildingMeters,
      cableDraftResolution.resolved.isCrossBuilding
    );
  }, [activeCableType, activeSite.pixelsPerMeter, cableDraftResolution]);

  const blueprintLabels = useMemo(
    () =>
      computeBlueprintLabelLayout({
        rooms: activeSite.rooms,
        elements: activeSite.elements,
        cables: activeSite.cables,
        walls: activeSite.walls,
        annotations: activeSite.annotations,
        buildingSymbols: activeSite.buildingSymbols,
        pixelsPerMeter: activeSite.pixelsPerMeter,
        showCableLengths: layers.showCableLengths,
        showWallLengths: Boolean(layers.showWallLengths),
        showWifiCoverage: layers.showWifiCoverage,
        showElementLabels: Boolean(layers.showElementLabels),
        site: activeSite,
        allSites: sites,
      }),
    [
      activeSite,
      layers.showCableLengths,
      layers.showElementLabels,
      layers.showWallLengths,
      layers.showWifiCoverage,
      sites,
    ]
  );

  const calibrationPixelDist =
    calibrationPoints.length === 2
      ? distancePx(calibrationPoints[0], calibrationPoints[1])
      : 0;

  const builtRooms = activeSite.rooms.length;
  const isBlankEmptySheet =
    !activeSite.floorplanUrl &&
    activeSite.rooms.length === 0 &&
    activeSite.elements.length === 0 &&
    activeSite.walls.length === 0;

  // Ordered vertical floor strata on this sheet (0 = Ground/Base Floor first, then 1, 2... for partial upper rooms)
  // Rendering stratum 0 completely (rooms -> stairs/building symbols -> elements -> annotations) BEFORE stratum 1+
  // guarantees Ground-Floor accessories like staircases (الدرج) always appear UNDERNEATH upper-floor rooms!
  const canvasFloorStrata = useMemo(() => {
    const levelSet = new Set<number>([0]);
    activeSite.rooms.forEach((r) => levelSet.add(getRoomElevationLevel(r)));
    (activeSite.buildingSymbols ?? []).forEach((s) =>
      levelSet.add(resolveElementRoomElevationLevel(s, activeSite.rooms))
    );
    activeSite.elements.forEach((el) =>
      levelSet.add(resolveElementRoomElevationLevel(el, activeSite.rooms))
    );
    (activeSite.annotations ?? []).forEach((ann) =>
      levelSet.add(resolveElementRoomElevationLevel(ann, activeSite.rooms))
    );
    return Array.from(levelSet).sort((a, b) => a - b);
  }, [activeSite.annotations, activeSite.buildingSymbols, activeSite.elements, activeSite.rooms]);

  return (
    <main className="relative flex-1 overflow-hidden bg-white text-black">
      {/* Canvas wrapper uses dir="ltr" so Konva pointer math stays pure */}
      <div
        ref={containerRef}
        dir="ltr"
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={handleDrop}
        className={`h-full w-full ${
          toolMode === 'select'
            ? 'cursor-grab active:cursor-grabbing'
            : 'cursor-crosshair'
        }`}
      >
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          scaleX={stageScale}
          scaleY={stageScale}
          x={stagePos.x}
          y={stagePos.y}
          draggable={toolMode === 'select'}
          onDragEnd={(e) => {
            if (e.target === e.target.getStage()) {
              setStagePos({ x: e.target.x(), y: e.target.y() });
            }
          }}
          onWheel={handleWheel}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
        >
          {/* LAYER 1: Clean White Drafting Grid & Optional Floorplan Overlay */}
          <Layer>
            {gridLines.minor.map((pts, i) => (
              <Line
                key={`g-min-${i}`}
                points={pts}
                stroke="#f1f5f9"
                strokeWidth={0.8 / stageScale}
                listening={false}
                perfectDrawEnabled={false}
              />
            ))}
            {gridLines.major.map((pts, i) => (
              <Line
                key={`g-maj-${i}`}
                points={pts}
                stroke="#e2e8f0"
                strokeWidth={1.1 / stageScale}
                listening={false}
                perfectDrawEnabled={false}
              />
            ))}

            {layers.showFloorplan && floorplanImg && (
              <KonvaImage
                name="bg-floorplan"
                image={floorplanImg}
                x={0}
                y={0}
                width={FLOORPLAN_WIDTH}
                height={FLOORPLAN_HEIGHT}
                opacity={activeSite.floorplanOpacity}
              />
            )}
          </Layer>

          {/* LAYER 2..5.5: Stacked Vertical Floor Strata (0 = Ground Floor & its stairs/symbols first, then 1+ = Upper-Floor Rooms & their items ON TOP) */}
          {canvasFloorStrata.map((stratumLevel) => (
          <Layer key={`floor-stratum-${stratumLevel}`}>
            {stratumLevel === 0 && (activeSite.buildingFootprint ? (() => {
              const fp = activeSite.buildingFootprint;
              const fpW = pixelsToMeters(fp.width, activeSite.pixelsPerMeter);
              const fpH = pixelsToMeters(fp.height, activeSite.pixelsPerMeter);
              const areaSummary = computeFloorAreaSummary(activeSite);
              const openSpaceGeom = resolveSiteOpenSpaceGeometry(fp, activeSite.pixelsPerMeter);
              const fpArea = areaSummary.footprintAreaM2;
              const isUpperStory = (activeSite.floorNumber ?? 1) > 1;
              const fpRoleLabel =
                fp.name && fp.name !== 'مسطح البناء'
                  ? fp.name
                  : openSpaceGeom
                  ? 'مساحة البناء (المسطح المبني)'
                  : isUpperStory
                  ? 'مسطح البناء مثبت (سقف الدور السفلي / الدور فوق الدور)'
                  : 'مسطح البناء مثبت (أرضية الغرف والممرات)';
              const usageSuffix =
                areaSummary.totalUsedAreaM2 > 0
                  ? ` | مستغل: ${formatDecimal(areaSummary.totalUsedAreaM2, 1)}م²${
                      areaSummary.accessoriesCount > 0
                        ? ` (غرف: ${formatDecimal(areaSummary.roomsAreaM2, 1)} + ملحقات: ${formatDecimal(areaSummary.accessoriesAreaM2, 1)}م²)`
                        : ''
                    } | ${
                      areaSummary.overFootprintAreaM2 > 0
                        ? `تجاوز +${formatDecimal(areaSummary.overFootprintAreaM2, 1)}م²`
                        : `متبقي: ${formatDecimal(areaSummary.remainingFootprintAreaM2, 1)}م²`
                    }`
                  : '';
              const fpOuterPolys = getFootprintLocalOuterPolygons(fp);
              const fpHoles = getFootprintLocalHoles(fp);
              const hasMultiOrHoledFootprint =
                fpOuterPolys.length > 1 || fpHoles.length > 0;
              const angledSegs =
                fp.outlinePoints && fp.outlinePoints.length >= 3
                  ? fpOuterPolys.flatMap((poly) =>
                      extractAngledFacadeSegments(
                        poly,
                        activeSite.pixelsPerMeter,
                        fp.angledFacade?.facadeSide
                      )
                    )
                  : [];
              const angledTag =
                fp.angledFacade && fp.angledFacade.shape !== 'rectangular'
                  ? ` | ${BUILDING_FACADE_SHAPE_META[fp.angledFacade.shape].shortLabelAr}${
                      angledSegs[0] ? ` ${formatDecimal(angledSegs[0].angleDeg, 1)}°` : ''
                    }`
                  : '';
              const fpLabel = `🔒 ${fpRoleLabel} • ${formatDecimal(fpW, 1)}×${formatDecimal(fpH, 1)}م (${formatDecimal(fpArea, 1)}م²)${angledTag}${usageSuffix}`;
              const fpBadgeW = Math.max(320, Math.min(820, Math.round(fpLabel.length * 6.1 + 32)));
              return (
                <Group key="building-site-plot-wrapper">
                  {/* Outdoor Open Space / Parking Lot Plot (مساحة الفضاء ومواقف السيارات) rendered underneath building slab */}
                  {openSpaceGeom && (() => {
                    const { totalPlotRect, kindMeta, stalls, driveLanes, primaryZone, badgeTitle, plotSummaryLabel } =
                      openSpaceGeom;
                    const badgeW = Math.max(240, Math.min(540, Math.round(badgeTitle.length * 6.2 + 28)));
                    const plotSummaryW = Math.max(260, Math.min(560, Math.round(plotSummaryLabel.length * 5.8 + 26)));
                    const primaryBadgeX = primaryZone
                      ? primaryZone.x + primaryZone.width / 2
                      : totalPlotRect.x + totalPlotRect.width / 2;
                    const primaryBadgeY = primaryZone
                      ? primaryZone.side === 'front'
                        ? primaryZone.y + Math.min(22, primaryZone.height / 2)
                        : primaryZone.side === 'back'
                        ? primaryZone.y + Math.max(16, primaryZone.height - 20)
                        : primaryZone.y + primaryZone.height / 2
                      : totalPlotRect.y + totalPlotRect.height - 18;
                    return (
                      <Group key="building-open-space-plot" listening={false}>
                        {/* Outer Site Land Plot Paved Surface */}
                        <Rect
                          x={totalPlotRect.x}
                          y={totalPlotRect.y}
                          width={totalPlotRect.width}
                          height={totalPlotRect.height}
                          fill={kindMeta.fillColor}
                          stroke={kindMeta.borderColor}
                          strokeWidth={2.6}
                          dash={[12, 6]}
                          cornerRadius={6}
                        />
                        {/* Subtle Inner Curb Line */}
                        <Rect
                          x={totalPlotRect.x + 4}
                          y={totalPlotRect.y + 4}
                          width={Math.max(10, totalPlotRect.width - 8)}
                          height={Math.max(10, totalPlotRect.height - 8)}
                          stroke={kindMeta.borderColor}
                          strokeWidth={0.9}
                          opacity={0.35}
                          cornerRadius={4}
                        />

                        {/* Garden landscape accents */}
                        {openSpaceGeom.config.kind === 'garden' &&
                          openSpaceGeom.zones.map((z, zIdx) => {
                            const treesCount = Math.min(
                              14,
                              Math.max(2, Math.floor(Math.max(z.width, z.height) / 90))
                            );
                            return Array.from({ length: treesCount }).map((_, tIdx) => {
                              const frac = (tIdx + 0.5) / treesCount;
                              const isHoriz = z.side === 'front' || z.side === 'back';
                              const cx = isHoriz
                                ? z.x + z.width * frac
                                : z.x + z.width / 2;
                              const cy = isHoriz
                                ? z.y + z.height / 2
                                : z.y + z.height * frac;
                              const rad = Math.min(18, Math.max(7, Math.min(z.width, z.height) * 0.2));
                              return (
                                <Circle
                                  key={`os-tree-${zIdx}-${tIdx}`}
                                  x={cx}
                                  y={cy}
                                  radius={rad}
                                  fill="rgba(22, 163, 74, 0.22)"
                                  stroke="#15803d"
                                  strokeWidth={1.2}
                                />
                              );
                            });
                          })}

                        {/* Loading / Service zone inner safety perimeter */}
                        {openSpaceGeom.config.kind === 'loading' &&
                          openSpaceGeom.zones.map((z, zIdx) => (
                            <Rect
                              key={`os-load-${zIdx}`}
                              x={z.x + 8}
                              y={z.y + 8}
                              width={Math.max(8, z.width - 16)}
                              height={Math.max(8, z.height - 16)}
                              stroke="#d97706"
                              strokeWidth={1.8}
                              dash={[10, 6]}
                              cornerRadius={3}
                            />
                          ))}

                        {/* Parking Lot Drive Aisles (Traffic Centerlines) */}
                        {driveLanes.map((lane, lIdx) => (
                          <Line
                            key={`os-lane-${lIdx}`}
                            points={[lane.x1, lane.y1, lane.x2, lane.y2]}
                            stroke="#f59e0b"
                            strokeWidth={2}
                            dash={[14, 10]}
                            opacity={0.8}
                          />
                        ))}

                        {/* Realistic Parking Bays / Stalls */}
                        {stalls.map((st) => {
                          const showP = st.width >= 24 && st.height >= 24;
                          const bumperPad = 4;
                          const isVert = st.orientation === 'vertical';
                          const bumperRect =
                            st.side === 'front'
                              ? { x: st.x + bumperPad, y: st.y + st.height - 6, w: Math.max(4, st.width - bumperPad * 2), h: 3.5 }
                              : st.side === 'back'
                              ? { x: st.x + bumperPad, y: st.y + 2.5, w: Math.max(4, st.width - bumperPad * 2), h: 3.5 }
                              : st.side === 'right'
                              ? { x: st.x + st.width - 6, y: st.y + bumperPad, w: 3.5, h: Math.max(4, st.height - bumperPad * 2) }
                              : { x: st.x + 2.5, y: st.y + bumperPad, w: 3.5, h: Math.max(4, st.height - bumperPad * 2) };
                          return (
                            <Group key={`os-stall-${st.bayIndex}`}>
                              <Rect
                                x={st.x}
                                y={st.y}
                                width={st.width}
                                height={st.height}
                                fill="rgba(15, 23, 42, 0.05)"
                                stroke="#ffffff"
                                strokeWidth={1.7}
                              />
                              {!st.parallel && (
                                <Rect
                                  x={bumperRect.x}
                                  y={bumperRect.y}
                                  width={bumperRect.w}
                                  height={bumperRect.h}
                                  fill="#64748b"
                                  cornerRadius={1.5}
                                />
                              )}
                              {showP && (
                                <Text
                                  x={st.x}
                                  y={st.y + st.height / 2 - (isVert ? 6 : 5)}
                                  width={st.width}
                                  text="P"
                                  fontSize={Math.min(11, Math.max(8, Math.min(st.width, st.height) * 0.24))}
                                  fontStyle="bold"
                                  fontFamily="Arial, sans-serif"
                                  fill="#334155"
                                  opacity={0.7}
                                  align="center"
                                />
                              )}
                            </Group>
                          );
                        })}

                        {/* Primary Open Space / Parking Zone Badge */}
                        <Group x={primaryBadgeX} y={primaryBadgeY}>
                          <Rect
                            x={-badgeW / 2}
                            y={-11}
                            width={badgeW}
                            height={22}
                            fill={kindMeta.badgeBg}
                            stroke={kindMeta.badgeBorder}
                            strokeWidth={1.1}
                            cornerRadius={6}
                            opacity={0.94}
                          />
                          <Text
                            x={-badgeW / 2 + 6}
                            y={-6}
                            width={badgeW - 12}
                            text={badgeTitle}
                            fontSize={10}
                            fontStyle="bold"
                            fontFamily={DEFAULT_CANVAS_FONT}
                            fill="#ffffff"
                            align="center"
                          />
                        </Group>

                        {/* Total Site Plot Outer Summary Pill on Bottom Edge */}
                        <Group
                          x={totalPlotRect.x + totalPlotRect.width / 2}
                          y={totalPlotRect.y + totalPlotRect.height + 14}
                        >
                          <Rect
                            x={-plotSummaryW / 2}
                            y={-9.5}
                            width={plotSummaryW}
                            height={19}
                            fill="#ffffff"
                            stroke={kindMeta.borderColor}
                            strokeWidth={1}
                            cornerRadius={5}
                          />
                          <Text
                            x={-plotSummaryW / 2 + 6}
                            y={-5}
                            width={plotSummaryW - 12}
                            text={plotSummaryLabel}
                            fontSize={9.2}
                            fontStyle="bold"
                            fontFamily={DEFAULT_CANVAS_FONT}
                            fill="#0f172a"
                            align="center"
                          />
                        </Group>
                      </Group>
                    );
                  })()}

                  <Group
                    key="building-footprint-slab"
                    x={fp.x}
                    y={fp.y}
                    draggable={false}
                  >
                    {hasMultiOrHoledFootprint ? (
                      <>
                        {/* Trimmed Built-Only Footprint (Multi-Wing Islands & Empty Courtyard Holes Cut Out — Zero Empty Slab) */}
                        <Shape
                          name="bg-footprint-surface"
                          sceneFunc={(ctx, shape) => {
                            const rawCtx = ctx._context as CanvasRenderingContext2D;
                            rawCtx.save();
                            rawCtx.beginPath();
                            for (const poly of fpOuterPolys) {
                              if (poly.length < 3) continue;
                              rawCtx.moveTo(poly[0].x, poly[0].y);
                              for (let i = 1; i < poly.length; i += 1) {
                                rawCtx.lineTo(poly[i].x, poly[i].y);
                              }
                              rawCtx.closePath();
                            }
                            for (const hole of fpHoles) {
                              if (hole.length < 3) continue;
                              rawCtx.moveTo(hole[0].x, hole[0].y);
                              for (let i = 1; i < hole.length; i += 1) {
                                rawCtx.lineTo(hole[i].x, hole[i].y);
                              }
                              rawCtx.closePath();
                            }
                            rawCtx.fillStyle = String(shape.fill() || '#f8fafc');
                            rawCtx.fill('evenodd');
                            rawCtx.strokeStyle = '#0f172a';
                            rawCtx.lineWidth = 4.0;
                            rawCtx.lineJoin = 'round';
                            rawCtx.stroke();
                            rawCtx.strokeStyle = '#475569';
                            rawCtx.lineWidth = 1.2;
                            rawCtx.setLineDash([8, 5]);
                            rawCtx.stroke();
                            rawCtx.restore();
                          }}
                          fill={
                            layers.showFloorplan && floorplanImg
                              ? 'rgba(248, 250, 252, 0.45)'
                              : showBaseFloorUnderlay
                              ? 'rgba(248, 250, 252, 0.65)'
                              : '#f8fafc'
                          }
                        />
                        {angledSegs.map((seg, segIdx) => (
                          <Group key={`fp-angled-seg-multi-${segIdx}`} listening={false}>
                            <Line
                              points={[seg.a.x, seg.a.y, seg.b.x, seg.b.y]}
                              stroke="#d97706"
                              strokeWidth={3.6}
                              lineCap="round"
                            />
                            {(layers.showRoomDimensions ?? true) && (
                              <Group x={seg.mid.x} y={seg.mid.y}>
                                <Rect
                                  x={-44}
                                  y={-9}
                                  width={88}
                                  height={18}
                                  fill="#78350f"
                                  stroke="#fbbf24"
                                  strokeWidth={1}
                                  cornerRadius={4}
                                  opacity={0.94}
                                />
                                <Text
                                  x={-42}
                                  y={-5}
                                  width={84}
                                  text={`${formatDecimal(seg.lengthMeters, 1)}م • ${formatDecimal(seg.angleDeg, 1)}°`}
                                  fontSize={8.8}
                                  fontStyle="bold"
                                  fontFamily={DEFAULT_CANVAS_FONT}
                                  fill="#ffffff"
                                  align="center"
                                />
                              </Group>
                            )}
                          </Group>
                        ))}
                      </>
                    ) : fp.outlinePoints && fp.outlinePoints.length >= 3 ? (
                      <>
                        {/* Outer Polygon Architectural Exterior Shell (L-shape / U-shape / Custom — pinned & non-draggable) */}
                        <Line
                          name="bg-footprint-surface"
                          points={fp.outlinePoints.flatMap((pt) => [pt.x, pt.y])}
                          closed
                          fill={
                            layers.showFloorplan && floorplanImg
                              ? 'rgba(248, 250, 252, 0.45)'
                              : showBaseFloorUnderlay
                              ? 'rgba(248, 250, 252, 0.65)'
                              : '#f8fafc'
                          }
                          stroke="#0f172a"
                          strokeWidth={4.2}
                          lineJoin="round"
                        />
                        <Line
                          name="bg-footprint-surface"
                          points={fp.outlinePoints.flatMap((pt) => [pt.x, pt.y])}
                          closed
                          stroke="#475569"
                          strokeWidth={1.3}
                          dash={[8, 5]}
                          listening={false}
                        />
                        {angledSegs.map((seg, segIdx) => (
                          <Group key={`fp-angled-seg-${segIdx}`} listening={false}>
                            <Line
                              points={[seg.a.x, seg.a.y, seg.b.x, seg.b.y]}
                              stroke="#d97706"
                              strokeWidth={3.6}
                              lineCap="round"
                            />
                            {(layers.showRoomDimensions ?? true) && (
                              <Group x={seg.mid.x} y={seg.mid.y}>
                                <Rect
                                  x={-44}
                                  y={-9}
                                  width={88}
                                  height={18}
                                  fill="#78350f"
                                  stroke="#fbbf24"
                                  strokeWidth={1}
                                  cornerRadius={4}
                                  opacity={0.94}
                                />
                                <Text
                                  x={-42}
                                  y={-5}
                                  width={84}
                                  text={`${formatDecimal(seg.lengthMeters, 1)}م • ${formatDecimal(seg.angleDeg, 1)}°`}
                                  fontSize={8.8}
                                  fontStyle="bold"
                                  fontFamily={DEFAULT_CANVAS_FONT}
                                  fill="#ffffff"
                                  align="center"
                                />
                              </Group>
                            )}
                          </Group>
                        ))}
                      </>
                    ) : (
                      <>
                        {/* Flush Building Floor / Ceiling Slab (pinned strictly floor-over-floor, locked against accidental drag) */}
                        <Rect
                          name="bg-footprint-surface"
                          x={0}
                          y={0}
                          width={fp.width}
                          height={fp.height}
                          fill={
                            layers.showFloorplan && floorplanImg
                              ? 'rgba(248, 250, 252, 0.45)'
                              : showBaseFloorUnderlay
                              ? 'rgba(248, 250, 252, 0.68)'
                              : '#f8fafc'
                          }
                          stroke="#0f172a"
                          strokeWidth={3.2}
                          cornerRadius={2}
                        />
                        {/* Subtle interior perimeter guide right inside the building wall boundary */}
                        <Rect
                          x={2.5}
                          y={2.5}
                          width={Math.max(10, fp.width - 5)}
                          height={Math.max(10, fp.height - 5)}
                          stroke="#64748b"
                          strokeWidth={1.1}
                          dash={[8, 5]}
                          listening={false}
                        />
                      </>
                    )}
                    {/* Pinned Exterior Slab Header Badge on Top Edge (auto-sized to prevent Arabic text clipping) */}
                    <Group x={fp.width / 2} y={-18} listening={false}>
                      <Rect
                        x={-fpBadgeW / 2}
                        y={-10}
                        width={fpBadgeW}
                        height={20}
                        fill="#0f172a"
                        stroke="#38bdf8"
                        strokeWidth={0.9}
                        cornerRadius={5}
                      />
                      <Text
                        x={-fpBadgeW / 2 + 6}
                        y={-5.5}
                        width={fpBadgeW - 12}
                        text={fpLabel}
                        fontSize={9.5}
                        fontStyle="bold"
                        fontFamily={DEFAULT_CANVAS_FONT}
                        fill="#ffffff"
                        align="center"
                        listening={false}
                      />
                    </Group>
                  </Group>
                </Group>
              );
            })() : (() => {
              // Pinned slab badge for legacy floors without an explicit buildingFootprint (locked against drag)
              const fallbackEnv = resolveFloorStructuralFootprint(activeSite, 0);
              if (!fallbackEnv) return null;
              return (
                <Group
                  key="building-whole-pinned-badge"
                  x={fallbackEnv.x}
                  y={fallbackEnv.y}
                  listening={false}
                >
                  <Group x={fallbackEnv.width / 2} y={-18}>
                    <Rect
                      x={-110}
                      y={-10}
                      width={220}
                      height={20}
                      fill="#0f172a"
                      stroke="#38bdf8"
                      strokeWidth={0.9}
                      cornerRadius={5}
                    />
                    <Text
                      x={-106}
                      y={-5.5}
                      width={212}
                      text="🔒 أرضية المبنى مثبتة لبناء الغرف والممرات"
                      fontSize={9.5}
                      fontStyle="bold"
                      fontFamily={DEFAULT_CANVAS_FONT}
                      fill="#ffffff"
                      align="center"
                      listening={false}
                    />
                  </Group>
                </Group>
              );
            })())}

            {/* Attached Single-Story Extension / Annex Wings (الأجزاء المستحدثة — دور واحد مرتبط بالمبنى) */}
            {stratumLevel === 0 && (activeSite.buildingExtensions ?? []).length > 0 && (
              <Group key="building-extension-wings-group">
                {(activeSite.buildingExtensions ?? []).map((ext) => {
                  const extW = pixelsToMeters(ext.width, activeSite.pixelsPerMeter);
                  const extH = pixelsToMeters(ext.height, activeSite.pixelsPerMeter);
                  const extUsage = computeExtensionWingAreaUsage(
                    ext,
                    activeSite.rooms,
                    activeSite.buildingSymbols,
                    activeSite.pixelsPerMeter,
                    activeSite.buildingFootprint
                  );
                  const accent = ext.accentColor || DEFAULT_EXTENSION_ACCENT;
                  const isExtSelected = selectedExtensionWingId === ext.id;
                  const isSingleStory = isSingleStoryExtension(ext);
                  const storyTag = isSingleStory ? 'دور واحد فقط' : `${ext.storiesCount} أدوار`;
                  const extUsageStr =
                    extUsage.usedAreaM2 > 0
                      ? ` | غرف وممرات: ${formatDecimal(extUsage.usedAreaM2, 1)}م²`
                      : '';
                  const extBadgeText = `🏗️ ${ext.name} (${storyTag}) • ${formatDecimal(extW, 1)}×${formatDecimal(extH, 1)}م (${formatDecimal(extUsage.totalAreaM2, 1)}م²)${extUsageStr}`;
                  const extBadgeW = Math.max(240, Math.min(620, Math.round(extBadgeText.length * 5.9 + 26)));
                  const passage = computeExtensionSharedPassageSegment(
                    ext,
                    activeSite.buildingFootprint ?? resolveFloorStructuralFootprint(activeSite, 0),
                    activeSite.pixelsPerMeter
                  );
                  const badgeY = ext.attachSide === 'front' ? ext.height + 16 : -18;

                  return (
                    <Group key={`ext-wing-${ext.id}`}>
                      <Group
                        x={ext.x}
                        y={ext.y}
                        onClick={(e) => {
                          if (toolMode !== 'select') return;
                          e.cancelBubble = true;
                          setSelectedExtensionWing(ext.id);
                        }}
                        onTap={(e) => {
                          if (toolMode !== 'select') return;
                          e.cancelBubble = true;
                          setSelectedExtensionWing(ext.id);
                        }}
                      >
                        {/* Outer architectural wing foundation border (distinct dashed teal/amber styling vs solid multi-story main slab) */}
                        <Rect
                          x={-5}
                          y={-5}
                          width={ext.width + 10}
                          height={ext.height + 10}
                          fill={isExtSelected ? 'rgba(13, 148, 136, 0.16)' : 'rgba(204, 251, 241, 0.55)'}
                          stroke={isExtSelected ? '#0f766e' : accent}
                          strokeWidth={isExtSelected ? 3.2 : 2.2}
                          dash={[11, 5]}
                          cornerRadius={4}
                        />
                        {/* Wing interior concrete floor slab */}
                        <Rect
                          x={0}
                          y={0}
                          width={ext.width}
                          height={ext.height}
                          fill={
                            layers.showFloorplan && floorplanImg
                              ? 'rgba(240, 253, 250, 0.52)'
                              : '#f0fdfa'
                          }
                          stroke={accent}
                          strokeWidth={2.4}
                          dash={[8, 4]}
                          cornerRadius={2}
                        />
                        {/* Subtle interior setback guide */}
                        <Rect
                          x={3}
                          y={3}
                          width={Math.max(8, ext.width - 6)}
                          height={Math.max(8, ext.height - 6)}
                          stroke={accent}
                          strokeWidth={0.9}
                          opacity={0.45}
                          dash={[5, 4]}
                          listening={false}
                        />
                        {/* Corner single-story roof watermark tag */}
                        {extUsage.roomsCount === 0 && (
                          <Text
                            x={8}
                            y={Math.max(8, ext.height / 2 - 14)}
                            width={Math.max(24, ext.width - 16)}
                            text={`${ext.name}\nمساحة إضافية (${storyTag}) — ارسم أو أضف الغرف والممرات هنا`}
                            fontSize={10.5}
                            fontStyle="bold"
                            fontFamily={DEFAULT_CANVAS_FONT}
                            fill="#115e59"
                            align="center"
                            opacity={0.78}
                            listening={false}
                          />
                        )}
                        {/* Header badge pill */}
                        <Group x={ext.width / 2} y={badgeY}>
                          <Rect
                            x={-extBadgeW / 2}
                            y={-10}
                            width={extBadgeW}
                            height={20}
                            fill={isExtSelected ? '#115e59' : '#134e4a'}
                            stroke={isExtSelected ? '#5eead4' : '#2dd4bf'}
                            strokeWidth={isExtSelected ? 1.5 : 1}
                            cornerRadius={5}
                          />
                          <Text
                            x={-extBadgeW / 2 + 6}
                            y={-5.5}
                            width={extBadgeW - 12}
                            text={extBadgeText}
                            fontSize={9.2}
                            fontStyle="bold"
                            fontFamily={DEFAULT_CANVAS_FONT}
                            fill="#ffffff"
                            align="center"
                            listening={false}
                          />
                        </Group>
                      </Group>

                      {/* Architectural shared-wall corridor / passage connection linking directly into the main building */}
                      {passage && (
                        <Group key={`ext-passage-${ext.id}`} listening={false}>
                          {/* Clean threshold mask opening across the shared exterior wall */}
                          <Line
                            points={[passage.x1, passage.y1, passage.x2, passage.y2]}
                            stroke="#f0fdfa"
                            strokeWidth={11}
                            lineCap="butt"
                          />
                          {/* Passage jamb guide rails */}
                          <Line
                            points={[passage.x1, passage.y1, passage.x2, passage.y2]}
                            stroke={accent}
                            strokeWidth={2.2}
                            dash={[5, 4]}
                          />
                          {/* Connecting corridor label pill right on the shared passage threshold */}
                          <Group x={passage.midX} y={passage.midY}>
                            <Rect
                              x={-36}
                              y={-9}
                              width={72}
                              height={18}
                              fill="#ffffff"
                              stroke={accent}
                              strokeWidth={1.2}
                              cornerRadius={4}
                              opacity={0.94}
                            />
                            <Text
                              x={-34}
                              y={-5}
                              width={68}
                              text="⇄ ممر ربط"
                              fontSize={8.5}
                              fontStyle="bold"
                              fontFamily={DEFAULT_CANVAS_FONT}
                              fill="#0f766e"
                              align="center"
                            />
                          </Group>
                        </Group>
                      )}
                    </Group>
                  );
                })}
              </Group>
            )}

            {/* Ghost Structural Underlay of Floor 1 (الدور الأول المرجعي) when editing an upper floor */}
            {stratumLevel === 0 && showBaseFloorUnderlay && referenceBaseFloor && (
              <Group key={`base-floor-underlay-${referenceBaseFloor.id}`} listening={false}>
                {/* 1. Reference Floor 1 Structural Footprint Boundary */}
                {baseUnderlayFootprint && (() => {
                  const bfp = baseUnderlayFootprint;
                  const bPpm = referenceBaseFloor.pixelsPerMeter || activeSite.pixelsPerMeter;
                  const bW = pixelsToMeters(bfp.width, bPpm);
                  const bH = pixelsToMeters(bfp.height, bPpm);
                  const underlayTag = `مرجع تطابق البنية: ${referenceBaseFloor.name} • ${formatDecimal(bW, 1)}×${formatDecimal(bH, 1)}م`;
                  return (
                    <Group x={bfp.x} y={bfp.y}>
                      {bfp.outlinePoints && bfp.outlinePoints.length >= 3 ? (
                        <Line
                          points={bfp.outlinePoints.flatMap((pt) => [pt.x, pt.y])}
                          closed
                          fill="rgba(14, 165, 233, 0.045)"
                          stroke="#0284c7"
                          strokeWidth={2.4}
                          dash={[12, 6]}
                          opacity={0.78}
                          lineJoin="round"
                        />
                      ) : (
                        <Rect
                          x={-6}
                          y={-6}
                          width={bfp.width + 12}
                          height={bfp.height + 12}
                          fill="rgba(14, 165, 233, 0.045)"
                          stroke="#0284c7"
                          strokeWidth={2.4}
                          dash={[12, 6]}
                          opacity={0.78}
                          cornerRadius={4}
                        />
                      )}
                      <Group x={bfp.width / 2} y={bfp.height + 16}>
                        <Rect
                          x={-122}
                          y={-9}
                          width={244}
                          height={18}
                          fill="#e0f2fe"
                          stroke="#0284c7"
                          strokeWidth={1}
                          cornerRadius={5}
                          opacity={0.94}
                        />
                        <Text
                          x={-118}
                          y={-5}
                          width={236}
                          text={underlayTag}
                          fontSize={9.5}
                          fontStyle="bold"
                          fontFamily={DEFAULT_CANVAS_FONT}
                          fill="#0369a1"
                          align="center"
                        />
                      </Group>
                    </Group>
                  );
                })()}

                {/* 1.5. Single-Story Extension Roof Underlay from Ground Floor (لا يُبنى فوقه في الأدوار العليا) */}
                {(referenceBaseFloor.buildingExtensions ?? [])
                  .filter((ext) => isSingleStoryExtension(ext))
                  .map((ext) => {
                    const bPpm = referenceBaseFloor.pixelsPerMeter || activeSite.pixelsPerMeter;
                    const eW = pixelsToMeters(ext.width, bPpm);
                    const eH = pixelsToMeters(ext.height, bPpm);
                    const roofLabel = `سطح ${ext.name} (دور واحد فقط — لا يمتد لهذا الدور) • ${formatDecimal(eW, 1)}×${formatDecimal(eH, 1)}م`;
                    return (
                      <Group key={`underlay-ext-roof-${ext.id}`} x={ext.x} y={ext.y} opacity={0.62}>
                        <Rect
                          x={0}
                          y={0}
                          width={ext.width}
                          height={ext.height}
                          fill="rgba(217, 119, 6, 0.08)"
                          stroke="#b45309"
                          strokeWidth={1.8}
                          dash={[8, 6]}
                          cornerRadius={3}
                        />
                        {/* Diagonal roof-slope X lines indicating flat single-story roof below */}
                        <Line
                          points={[0, 0, ext.width, ext.height]}
                          stroke="#d97706"
                          strokeWidth={1}
                          dash={[6, 6]}
                          opacity={0.55}
                        />
                        <Line
                          points={[ext.width, 0, 0, ext.height]}
                          stroke="#d97706"
                          strokeWidth={1}
                          dash={[6, 6]}
                          opacity={0.55}
                        />
                        <Text
                          x={6}
                          y={Math.max(6, ext.height / 2 - 12)}
                          width={Math.max(24, ext.width - 12)}
                          text={roofLabel}
                          fontSize={9}
                          fontStyle="bold"
                          fontFamily={DEFAULT_CANVAS_FONT}
                          fill="#92400e"
                          align="center"
                        />
                      </Group>
                    );
                  })}

                {/* 2. Ghost Structural Rooms & Corridors from Floor 1 (main building only — excluding single-story extension rooms) */}
                {referenceBaseFloor.rooms
                  .filter((rm) => {
                    const baseExts = (referenceBaseFloor.buildingExtensions ?? []).filter((e) =>
                      isSingleStoryExtension(e)
                    );
                    if (baseExts.length === 0) return true;
                    return (
                      resolveRoomExtensionWingId(
                        rm,
                        baseExts,
                        referenceBaseFloor.buildingFootprint
                      ) === null
                    );
                  })
                  .map((rm) => {
                  const isPoly = Boolean(rm.outlinePoints && rm.outlinePoints.length >= 3);
                  return (
                    <Group key={`underlay-rm-${rm.id}`} x={rm.x} y={rm.y} opacity={0.36}>
                      {isPoly && rm.outlinePoints ? (
                        <Line
                          points={rm.outlinePoints.flatMap((pt) => [pt.x, pt.y])}
                          closed
                          fill="rgba(14, 165, 233, 0.14)"
                          stroke="#0369a1"
                          strokeWidth={1.6}
                          dash={[6, 4]}
                        />
                      ) : (
                        <Rect
                          x={0}
                          y={0}
                          width={rm.width}
                          height={rm.height}
                          fill="rgba(14, 165, 233, 0.12)"
                          stroke="#0369a1"
                          strokeWidth={1.6}
                          dash={[6, 4]}
                          cornerRadius={2}
                        />
                      )}
                      <Text
                        x={6}
                        y={Math.max(4, rm.height / 2 - 7)}
                        width={Math.max(20, rm.width - 12)}
                        text={rm.name}
                        fontSize={10}
                        fontStyle="bold"
                        fontFamily={DEFAULT_CANVAS_FONT}
                        fill="#0c4a6e"
                        align="center"
                      />
                    </Group>
                  );
                })}

                {/* 3. Ghost Structural Walls from Floor 1 */}
                {referenceBaseFloor.walls.map((w) => (
                  <Line
                    key={`underlay-wl-${w.id}`}
                    points={[w.x1, w.y1, w.x2, w.y2]}
                    stroke="#0369a1"
                    strokeWidth={3}
                    dash={[8, 4]}
                    opacity={0.38}
                    lineCap="round"
                  />
                ))}

                {/* 4. Vertical Core & Ground-Floor Staircase/Accessories Underlay (appears UNDER upper-floor rooms) */}
                {(referenceBaseFloor.buildingSymbols ?? [])
                  .filter(
                    (sym) =>
                      sym.symbolType === 'riser_shaft' ||
                      sym.symbolType === 'elevator' ||
                      isStairSymbolType(sym.symbolType)
                  )
                  .map((sym) => (
                    <Group key={`underlay-sym-${sym.id}`} x={sym.x} y={sym.y} opacity={0.44}>
                      <Group rotation={sym.rotationDeg}>
                        {renderBuildingSymbolVector(sym, false)}
                      </Group>
                      <Circle radius={15} fill="rgba(99, 102, 241, 0.08)" stroke="#4f46e5" strokeWidth={1.1} dash={[4, 3]} />
                      <Text
                        x={-36}
                        y={Math.max(16, sym.height / 2 + 4)}
                        width={72}
                        text={`↕ ${sym.name}`}
                        fontSize={8.5}
                        fontStyle="bold"
                        fontFamily={DEFAULT_CANVAS_FONT}
                        fill="#3730a3"
                        align="center"
                      />
                    </Group>
                  ))}

                {referenceBaseFloor.elements
                  .filter((el) => el.type === 'rack')
                  .map((rk) => (
                    <Group key={`underlay-rk-${rk.id}`} x={rk.x} y={rk.y} opacity={0.58}>
                      <Rect
                        x={-16}
                        y={-22}
                        width={32}
                        height={44}
                        cornerRadius={3}
                        fill="rgba(79, 70, 229, 0.10)"
                        stroke="#4f46e5"
                        strokeWidth={1.4}
                        dash={[4, 3]}
                      />
                      <Text
                        x={-40}
                        y={24}
                        width={80}
                        text={`↕ ${rk.name}`}
                        fontSize={8.5}
                        fontStyle="bold"
                        fontFamily={DEFAULT_CANVAS_FONT}
                        fill="#3730a3"
                        align="center"
                      />
                    </Group>
                  ))}
              </Group>
            )}

            {activeSite.rooms
              .filter((r) => getRoomElevationLevel(r) === stratumLevel)
              .map((room) => {
              const isSelected =
                room.id === selectedRoomId || selectedRoomIds.includes(room.id);
              const isCorridor = room.zoneKind === 'corridor';
              const elevationLevel = getRoomElevationLevel(room);
              const isElevatedRoom = elevationLevel > 0 && !isCorridor;
              const zoneSpec = getRoomZoneSpec(room.zoneKind);
              const deptTheme = resolveRoomDepartmentTheme(room);
              const hasBgFloorplan = Boolean(layers.showFloorplan && floorplanImg);
              const roomSolidFill = deptTheme
                ? deptTheme.solidFill
                : isCorridor
                ? '#f1f5f9'
                : isElevatedRoom
                ? '#eef2ff'
                : zoneSpec.solidFill;
              const roomFill = hasBgFloorplan
                ? deptTheme
                  ? deptTheme.fillRgba
                  : isCorridor
                  ? 'rgba(241, 245, 249, 0.72)'
                  : isElevatedRoom
                  ? 'rgba(238, 242, 255, 0.85)'
                  : zoneSpec.fillRgba
                : isElevatedRoom && !deptTheme
                ? 'rgba(238, 242, 255, 0.92)'
                : roomSolidFill;
              const roomStroke = isSelected
                ? '#0369a1'
                : deptTheme
                ? deptTheme.strokeColor
                : isCorridor
                ? '#94a3b8'
                : isElevatedRoom
                ? '#4338ca'
                : zoneSpec.strokeColor;
              const widthM = pixelsToMeters(room.width, activeSite.pixelsPerMeter);
              const heightM = pixelsToMeters(room.height, activeSite.pixelsPerMeter);
              const areaM2 = getRoomAreaSqMeters(room, activeSite.pixelsPerMeter);
              const showRoomDims = layers.showRoomDimensions ?? true;
              const roomSubtitle = showRoomDims
                ? room.outlinePoints && room.outlinePoints.length >= 3
                  ? `${formatDecimal(areaM2, 1)}m² • ${zoneSpec.labelAr}`
                  : `${formatDecimal(widthM, 1)}×${formatDecimal(heightM, 1)}m (${formatDecimal(areaM2, 1)}m²)`
                : '';
              const labelFontFamily = room.labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT;
              const labelLayout = computeRoomLabelLayout({
                roomWidth: room.width,
                roomHeight: room.height,
                title: room.name,
                subtitle: roomSubtitle,
                offsetX: room.labelStyle?.offsetX ?? 0,
                offsetY: room.labelStyle?.offsetY ?? 0,
                fontSize: room.labelStyle?.fontSize ?? 13,
                lineHeight: room.labelStyle?.lineHeight,
                orientation: room.labelStyle?.orientation ?? 'horizontal',
              });
              const roomLabelTheme = resolveLabelColorTheme(room.labelStyle, '#000000', '#334155');

              return (
                <Group
                  key={room.id}
                  x={room.x}
                  y={room.y}
                  draggable={toolMode === 'select' && !room.positionLocked && !isPlanLocked}
                  dragDistance={6}
                  onDragStart={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (isSelected && isMultiSelectActive) {
                      multiDragRef.current = {
                        anchorKind: 'room',
                        anchorId: room.id,
                        startX: room.x,
                        startY: room.y,
                        lastX: room.x,
                        lastY: room.y,
                        roomMemberships: collectSelectedRoomMemberships(),
                      };
                      roomDragStartRef.current = null;
                      return;
                    }
                    // Capture all network points, devices, desks, building accessories (doors, windows,
                    // HVAC, stairs, columns, restrooms, panels), annotations, interior walls, and cable
                    // waypoints from the freshest store state so newly added accessories always drag together.
                    const freshState = usePlannerStore.getState();
                    const freshSite =
                      freshState.sites.find((s) => s.id === freshState.activeSiteId) ?? activeSite;
                    roomDragStartRef.current = {
                      id: room.id,
                      startX: room.x,
                      startY: room.y,
                      lastX: room.x,
                      lastY: room.y,
                      membership: collectRoomMoveMembership(freshSite, room.id),
                    };
                  }}
                  onDragMove={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                    e.target.x(snapped.x);
                    e.target.y(snapped.y);
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'room' && md.anchorId === room.id) {
                      const stepDx = snapped.x - md.lastX;
                      const stepDy = snapped.y - md.lastY;
                      if (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01) {
                        md.lastX = snapped.x;
                        md.lastY = snapped.y;
                        moveSelectedItems(stepDx, stepDy, false, md.roomMemberships);
                      }
                      return;
                    }
                    const drag = roomDragStartRef.current;
                    if (drag && drag.id === room.id) {
                      const stepDx = snapped.x - drag.lastX;
                      const stepDy = snapped.y - drag.lastY;
                      if (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01) {
                        drag.lastX = snapped.x;
                        drag.lastY = snapped.y;
                        moveRoomWithContents(room.id, stepDx, stepDy, drag.membership, false);
                      }
                    }
                  }}
                  onDragEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                    e.target.x(snapped.x);
                    e.target.y(snapped.y);
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'room' && md.anchorId === room.id) {
                      const finalStepDx = snapped.x - md.lastX;
                      const finalStepDy = snapped.y - md.lastY;
                      if (Math.abs(finalStepDx) > 0.01 || Math.abs(finalStepDy) > 0.01) {
                        moveSelectedItems(finalStepDx, finalStepDy, false, md.roomMemberships);
                      }
                      commitMultiSelectionMove(
                        snapped.x - md.startX,
                        snapped.y - md.startY,
                        md.roomMemberships
                      );
                      multiDragRef.current = null;
                      return;
                    }
                    const drag = roomDragStartRef.current;
                    if (drag && drag.id === room.id) {
                      const finalStepDx = snapped.x - drag.lastX;
                      const finalStepDy = snapped.y - drag.lastY;
                      if (Math.abs(finalStepDx) > 0.01 || Math.abs(finalStepDy) > 0.01) {
                        moveRoomWithContents(
                          room.id,
                          finalStepDx,
                          finalStepDy,
                          drag.membership,
                          false
                        );
                      }
                      commitRoomMoveWithContents(
                        room.id,
                        snapped.x - drag.startX,
                        snapped.y - drag.startY,
                        drag.membership
                      );
                    }
                    roomDragStartRef.current = null;
                  }}
                  onClick={(e) => {
                    if (toolMode === 'select') {
                      e.cancelBubble = true;
                      if (isCtrlOrCmdEvent(e.evt)) {
                        toggleItemSelection('room', room.id);
                      } else if (e.evt?.shiftKey) {
                        toggleRoomSelection(room.id);
                      } else {
                        setSelectedRoom(room.id);
                      }
                    }
                  }}
                >
                  {(() => {
                    const hasPolyOutline = Boolean(room.outlinePoints && room.outlinePoints.length >= 3);
                    const hasBoundaryCuts = Boolean(
                      (room.openWallEdges && room.openWallEdges.length > 0) ||
                        (room.wallOpenings && room.wallOpenings.length > 0)
                    );
                    const roomStrokeW = isCorridor
                      ? isSelected
                        ? 2.4
                        : 1.1
                      : isSelected
                      ? 3.5
                      : isElevatedRoom
                      ? 3.2
                      : deptTheme
                      ? 2.8
                      : 2.5;

                    if (hasPolyOutline || hasBoundaryCuts) {
                      const bGeom = computeRoomBoundaryGeometry(room, activeSite.pixelsPerMeter);
                      const flatVerts = bGeom.vertices.flatMap((p) => [p.x, p.y]);
                      const hasAngledFacade = Boolean(
                        room.angledFacade && room.angledFacade.shape !== 'rectangular'
                      );
                      return (
                        <>
                          {/* Solid floor interior fill ONLY — old closed border is NOT drawn when boundaries are edited/opened */}
                          <Line
                            points={flatVerts}
                            closed
                            fill={roomSolidFill}
                            opacity={isCorridor ? 0.92 : isElevatedRoom ? 0.86 : hasBgFloorplan ? 0.94 : 1}
                            shadowColor={!isCorridor && isElevatedRoom ? 'rgba(15, 23, 42, 0.30)' : undefined}
                            shadowBlur={!isCorridor && isElevatedRoom ? 14 : 0}
                            shadowOffsetX={!isCorridor && isElevatedRoom ? 4 : 0}
                            shadowOffsetY={!isCorridor && isElevatedRoom ? 7 : 0}
                            listening={false}
                          />
                          <Line
                            name="bg-room-surface"
                            points={flatVerts}
                            closed
                            fill={roomFill}
                            strokeEnabled={false}
                          />
                          {/* Exact remaining solid wall boundary segments (open walls & carved openings have ZERO border line!) */}
                          {bGeom.solidSegments.map((seg, sIdx) => {
                            const isAngledAccent = hasAngledFacade && seg.isDiagonal;
                            return (
                              <Line
                                key={`rm-wall-seg-${room.id}-${seg.edgeIndex}-${sIdx}`}
                                points={[seg.a.x, seg.a.y, seg.b.x, seg.b.y]}
                                stroke={isAngledAccent ? '#d97706' : roomStroke}
                                strokeWidth={isAngledAccent ? (isSelected ? 3.8 : 2.9) : roomStrokeW}
                                dash={isCorridor && !isSelected ? [6, 4] : undefined}
                                lineCap="round"
                                listening={false}
                              />
                            );
                          })}
                          {/* Subtle selection-only dotted guide for completely removed/open wall edges */}
                          {isSelected &&
                            bGeom.removedEdges.map((rem) => (
                              <Line
                                key={`rm-open-edge-${room.id}-${rem.edgeIndex}`}
                                points={[rem.a.x, rem.a.y, rem.b.x, rem.b.y]}
                                stroke="#94a3b8"
                                strokeWidth={1.2}
                                dash={[4, 5]}
                                opacity={0.65}
                                listening={false}
                              />
                            ))}
                          {/* Architectural wall opening jamb ticks & window glazing lines */}
                          {bGeom.openingGaps.map((gap) => (
                            <Group key={`rm-gap-${room.id}-${gap.opening.id}`} listening={false}>
                              <Line
                                points={[
                                  gap.jambA[0].x,
                                  gap.jambA[0].y,
                                  gap.jambA[1].x,
                                  gap.jambA[1].y,
                                ]}
                                stroke={gap.kind === 'window' ? '#0284c7' : roomStroke}
                                strokeWidth={2.2}
                                lineCap="round"
                              />
                              <Line
                                points={[
                                  gap.jambB[0].x,
                                  gap.jambB[0].y,
                                  gap.jambB[1].x,
                                  gap.jambB[1].y,
                                ]}
                                stroke={gap.kind === 'window' ? '#0284c7' : roomStroke}
                                strokeWidth={2.2}
                                lineCap="round"
                              />
                              {gap.kind === 'window' && (
                                <Line
                                  points={[gap.a.x, gap.a.y, gap.b.x, gap.b.y]}
                                  stroke="#0ea5e9"
                                  strokeWidth={2}
                                  dash={[6, 3]}
                                />
                              )}
                              {gap.kind === 'arch' && (
                                <Line
                                  points={[gap.a.x, gap.a.y, gap.b.x, gap.b.y]}
                                  stroke="#94a3b8"
                                  strokeWidth={1.1}
                                  dash={[3, 4]}
                                />
                              )}
                            </Group>
                          ))}
                          {/* Live angle + length dimension pill on angled facade walls */}
                          {hasAngledFacade &&
                            showRoomDims &&
                            bGeom.edges
                              .filter((ed) => ed.isDiagonal && !ed.isOpenEdge)
                              .map((ed) => (
                                <Group
                                  key={`rm-ang-pill-${room.id}-${ed.edgeIndex}`}
                                  x={ed.mid.x}
                                  y={ed.mid.y}
                                  listening={false}
                                >
                                  <Rect
                                    x={-36}
                                    y={-8}
                                    width={72}
                                    height={16}
                                    fill="#78350f"
                                    stroke="#fbbf24"
                                    strokeWidth={0.9}
                                    cornerRadius={3.5}
                                    opacity={0.94}
                                  />
                                  <Text
                                    x={-34}
                                    y={-4.5}
                                    width={68}
                                    text={`${formatDecimal(ed.lengthMeters, 1)}م • ${formatDecimal(ed.angleDeg, 0)}°`}
                                    fontSize={8}
                                    fontStyle="bold"
                                    fontFamily={DEFAULT_CANVAS_FONT}
                                    fill="#ffffff"
                                    align="center"
                                  />
                                </Group>
                              ))}
                        </>
                      );
                    }

                    return (
                      <>
                        {/* Solid occlusion base (corridors render strictly as flat architectural floor without protruding walls) */}
                        <Rect
                          width={room.width}
                          height={room.height}
                          fill={roomSolidFill}
                          opacity={isCorridor ? 0.92 : isElevatedRoom ? 0.86 : hasBgFloorplan ? 0.94 : 1}
                          cornerRadius={isCorridor ? 0 : isElevatedRoom ? 4 : 2}
                          shadowColor={!isCorridor && isElevatedRoom ? 'rgba(15, 23, 42, 0.30)' : undefined}
                          shadowBlur={!isCorridor && isElevatedRoom ? 14 : 0}
                          shadowOffsetX={!isCorridor && isElevatedRoom ? 4 : 0}
                          shadowOffsetY={!isCorridor && isElevatedRoom ? 7 : 0}
                          listening={false}
                        />
                        <Rect
                          name="bg-room-surface"
                          width={room.width}
                          height={room.height}
                          fill={roomFill}
                          stroke={roomStroke}
                          strokeWidth={roomStrokeW}
                          dash={isCorridor && !isSelected ? [6, 4] : undefined}
                          cornerRadius={isCorridor ? 0 : isElevatedRoom ? 4 : 2}
                        />
                        {isElevatedRoom && room.width >= 30 && room.height >= 26 && (
                          <Rect
                            x={4}
                            y={4}
                            width={room.width - 8}
                            height={room.height - 8}
                            stroke="#818cf8"
                            strokeWidth={1.1}
                            dash={[5, 4]}
                            cornerRadius={2}
                            listening={false}
                          />
                        )}
                      </>
                    );
                  })()}
                  {/* Partial Upper-Floor / Second-Floor Badge when room sits above another room */}
                  {isElevatedRoom && room.width >= 60 && room.height >= 36 && (() => {
                    const elevText = `⬆ ${getRoomElevationLabelAr(
                      elevationLevel,
                      activeSite.floorNumber ?? 1
                    )}`;
                    const badgeMaxW = Math.max(54, Math.min(room.width - 12, 138));
                    const badgeW = Math.min(
                      badgeMaxW,
                      Math.max(
                        62,
                        computeTextPillSize(elevText, 8.5, DEFAULT_CANVAS_FONT, 'bold', 58, 16).width
                      )
                    );
                    return (
                      <Group x={6} y={5} listening={false}>
                        <Rect
                          width={badgeW}
                          height={16}
                          fill="#4338ca"
                          stroke="#ffffff"
                          strokeWidth={0.9}
                          cornerRadius={4}
                        />
                        <Text
                          x={3}
                          y={3}
                          width={badgeW - 6}
                          text={elevText}
                          fontSize={8.5}
                          fontStyle="bold"
                          fontFamily={DEFAULT_CANVAS_FONT}
                          fill="#ffffff"
                          align="center"
                          ellipsis
                          wrap="none"
                        />
                      </Group>
                    );
                  })()}
                  {/* Department / Section Corner Pill Badge (2D Engineering Floorplan Only) */}
                  {deptTheme?.departmentName && room.width >= 68 && room.height >= 44 && (() => {
                    const badgeMaxW = Math.max(48, Math.min(room.width - 14, 150));
                    const badgeW = Math.min(
                      badgeMaxW,
                      Math.max(46, computeTextPillSize(deptTheme.departmentName, 8.5, DEFAULT_CANVAS_FONT, 'bold', 44, 15).width)
                    );
                    return (
                      <Group x={room.width - badgeW - 6} y={5} listening={false}>
                        <Rect
                          width={badgeW}
                          height={15}
                          fill={deptTheme.badgeBg}
                          cornerRadius={4}
                          opacity={0.94}
                        />
                        <Text
                          x={3}
                          y={2.5}
                          width={badgeW - 6}
                          text={deptTheme.departmentName}
                          fontSize={8.5}
                          fontStyle="bold"
                          fontFamily={DEFAULT_CANVAS_FONT}
                          fill={deptTheme.badgeText}
                          align="center"
                          ellipsis
                          wrap="none"
                        />
                      </Group>
                    );
                  })()}
                  {/* Room label kept inside frame with multi-line wrapping instead of clipping characters */}
                  {(room.labelStyle?.visible ?? true) && (
                    <Group>
                      <Group
                        x={labelLayout.cx}
                        y={labelLayout.cy}
                        rotation={labelLayout.rotationDeg}
                        draggable={toolMode === 'select' && !isPlanLocked}
                        onClick={(e) => {
                          if (toolMode === 'select') {
                            e.cancelBubble = true;
                            if (isCtrlOrCmdEvent(e.evt)) {
                              toggleItemSelection('room', room.id);
                            } else if (e.evt?.shiftKey) {
                              toggleRoomSelection(room.id);
                            } else {
                              setSelectedRoom(room.id);
                            }
                          }
                        }}
                        onMouseEnter={(e) => {
                          if (toolMode !== 'select') return;
                          const stage = e.target.getStage();
                          if (stage) stage.container().style.cursor = 'move';
                        }}
                        onMouseLeave={(e) => {
                          const stage = e.target.getStage();
                          if (stage) stage.container().style.cursor = '';
                        }}
                        onDragStart={(e) => {
                          e.cancelBubble = true;
                          setSelectedRoom(room.id);
                          labelDragStartRef.current = {
                            kind: 'room',
                            id: room.id,
                            offsetX: room.labelStyle?.offsetX ?? 0,
                            offsetY: room.labelStyle?.offsetY ?? 0,
                          };
                        }}
                        onDragMove={(e) => {
                          e.cancelBubble = true;
                          const clampedX = clampCenterCoord(
                            e.target.x(),
                            labelLayout.minCx,
                            labelLayout.maxCx,
                            room.width / 2
                          );
                          const clampedY = clampCenterCoord(
                            e.target.y(),
                            labelLayout.minCy,
                            labelLayout.maxCy,
                            room.height / 2
                          );
                          e.target.x(clampedX);
                          e.target.y(clampedY);
                        }}
                        onDragEnd={(e) => {
                          e.cancelBubble = true;
                          const clampedX = clampCenterCoord(
                            e.target.x(),
                            labelLayout.minCx,
                            labelLayout.maxCx,
                            room.width / 2
                          );
                          const clampedY = clampCenterCoord(
                            e.target.y(),
                            labelLayout.minCy,
                            labelLayout.maxCy,
                            room.height / 2
                          );
                          e.target.x(clampedX);
                          e.target.y(clampedY);
                          updateRoom(
                            room.id,
                            {
                              labelStyle: {
                                ...room.labelStyle,
                                offsetX: Math.round(clampedX - labelLayout.defaultCx),
                                offsetY: Math.round(clampedY - labelLayout.defaultCy),
                              },
                            },
                            true
                          );
                          labelDragStartRef.current = null;
                        }}
                      >
                        {(!roomLabelTheme.isTransparent || isSelected) && (
                          <Rect
                            x={-labelLayout.localW / 2 - 4}
                            y={-labelLayout.localH / 2 - 3}
                            width={labelLayout.localW + 8}
                            height={labelLayout.localH + 6}
                            cornerRadius={5}
                            fill={
                              roomLabelTheme.isTransparent
                                ? 'rgba(255,255,255,0.001)'
                                : roomLabelTheme.fillColor
                            }
                            stroke={isSelected ? '#0284c7' : roomLabelTheme.borderColor}
                            strokeWidth={isSelected ? 1.4 : 1}
                            dash={roomLabelTheme.isTransparent && isSelected ? [3, 3] : undefined}
                          />
                        )}
                        <Text
                          x={-labelLayout.localW / 2}
                          y={showRoomDims ? -labelLayout.localH / 2 + 4 : -labelLayout.localH / 2}
                          width={labelLayout.localW}
                          height={showRoomDims ? labelLayout.titleBlockH : labelLayout.localH}
                          verticalAlign="middle"
                          align="center"
                          wrap="word"
                          lineHeight={labelLayout.lineHeight}
                          text={room.name}
                          fontSize={labelLayout.fontSize}
                          fontFamily={labelFontFamily}
                          fontStyle="bold"
                          fill={roomLabelTheme.textColor}
                          stroke={roomLabelTheme.isTransparent ? '#ffffff' : undefined}
                          strokeWidth={roomLabelTheme.isTransparent ? 2.5 : 0}
                          lineJoin="round"
                          fillAfterStrokeEnabled={roomLabelTheme.isTransparent}
                        />
                        {showRoomDims && roomSubtitle && (
                          <Text
                            x={-labelLayout.localW / 2}
                            y={
                              -labelLayout.localH / 2 +
                              4 +
                              labelLayout.titleBlockH +
                              labelLayout.subtitleGap
                            }
                            width={labelLayout.localW}
                            align="center"
                            wrap="none"
                            lineHeight={1.35}
                            text={roomSubtitle}
                            fontSize={labelLayout.subFontSize}
                            fontFamily={labelFontFamily}
                            fill={roomLabelTheme.textColor}
                            stroke={roomLabelTheme.isTransparent ? '#ffffff' : undefined}
                            strokeWidth={roomLabelTheme.isTransparent ? 2 : 0}
                            lineJoin="round"
                            fillAfterStrokeEnabled={roomLabelTheme.isTransparent}
                          />
                        )}
                      </Group>
                    </Group>
                  )}
                </Group>
              );
            })}

            {/* Integrated Multi-Door Openings Pass (rendered AFTER all room borders so inter-room doors break BOTH touching shared walls cleanly!) */}
            {activeSite.rooms
              .filter((r) => getRoomElevationLevel(r) === stratumLevel)
              .map((room) => {
                const roomDoors = getRoomDoors(room);
                if (roomDoors.length === 0) return null;
                const isRoomSelected =
                  room.id === selectedRoomId || selectedRoomIds.includes(room.id);
                const zoneSpec = getRoomZoneSpec(room.zoneKind);
                const deptTheme = resolveRoomDepartmentTheme(room);
                const wallBreakColor = deptTheme
                  ? deptTheme.solidFill
                  : layers.showFloorplan && floorplanImg
                  ? '#ffffff'
                  : zoneSpec.solidFill;

                return (
                  <Group key={`room-doors-${room.id}`} x={room.x} y={room.y}>
                    {roomDoors.map((baseDoor, doorIdx) => {
                      const isDraggingThis =
                        draggingRoomDoor?.roomId === room.id &&
                        draggingRoomDoor.doorIndex === doorIdx;
                      const liveDoor = isDraggingThis ? draggingRoomDoor.door : baseDoor;
                      const doorGeom = computeSingleRoomDoorGeometry(
                        room,
                        liveDoor,
                        activeSite.pixelsPerMeter,
                        doorIdx
                      );
                      const isDoorSelected = isRoomSelected || isDraggingThis;
                      const isInterRoom = Boolean(liveDoor.connectedRoomId);
                      const doorStroke = isDoorSelected
                        ? '#0284c7'
                        : isInterRoom
                        ? '#0f766e'
                        : '#92400e';
                      const arcStroke = isDoorSelected
                        ? '#0ea5e9'
                        : isInterRoom
                        ? '#14b8a6'
                        : '#b45309';

                      return (
                        <Group key={baseDoor.id || `door-${doorIdx}`}>
                          {/* Clean wall break erasing BOTH touching walls on shared inter-room boundaries */}
                          <Line
                            points={[
                              doorGeom.openingStart.x,
                              doorGeom.openingStart.y,
                              doorGeom.openingEnd.x,
                              doorGeom.openingEnd.y,
                            ]}
                            stroke={wallBreakColor}
                            strokeWidth={9}
                            lineCap="butt"
                            listening={false}
                          />
                          {/* Subtle threshold line across the door opening */}
                          <Line
                            points={[
                              doorGeom.openingStart.x,
                              doorGeom.openingStart.y,
                              doorGeom.openingEnd.x,
                              doorGeom.openingEnd.y,
                            ]}
                            stroke={isInterRoom ? '#5eead4' : '#cbd5e1'}
                            strokeWidth={1.1}
                            dash={[3, 3]}
                            listening={false}
                          />
                          {/* Door frame jambs */}
                          <Line
                            points={[
                              doorGeom.jambStart[0].x,
                              doorGeom.jambStart[0].y,
                              doorGeom.jambStart[1].x,
                              doorGeom.jambStart[1].y,
                            ]}
                            stroke={doorStroke}
                            strokeWidth={2.4}
                            lineCap="round"
                            listening={false}
                          />
                          <Line
                            points={[
                              doorGeom.jambEnd[0].x,
                              doorGeom.jambEnd[0].y,
                              doorGeom.jambEnd[1].x,
                              doorGeom.jambEnd[1].y,
                            ]}
                            stroke={doorStroke}
                            strokeWidth={2.4}
                            lineCap="round"
                            listening={false}
                          />
                          {/* Door leaf(s) and 90° quarter-circle swing arc(s) */}
                          {doorGeom.arcs.map((arc, arcIdx) => (
                            <Group key={arcIdx} listening={false}>
                              <Arc
                                x={arc.cx}
                                y={arc.cy}
                                innerRadius={arc.radius}
                                outerRadius={arc.radius}
                                angle={arc.sweepAngleDeg}
                                rotation={arc.startAngleDeg}
                                stroke={arcStroke}
                                strokeWidth={1.35}
                                dash={[4, 3]}
                              />
                              <Line
                                points={[
                                  arc.leafStart.x,
                                  arc.leafStart.y,
                                  arc.leafEnd.x,
                                  arc.leafEnd.y,
                                ]}
                                stroke={doorStroke}
                                strokeWidth={2.6}
                                lineCap="round"
                              />
                            </Group>
                          ))}
                          {/* Independent Draggable Handle for THIS Door (slide along or across any of the 4 walls!) */}
                          {toolMode === 'select' && !isPlanLocked && (
                            <Group
                              x={doorGeom.center.x}
                              y={doorGeom.center.y}
                              draggable
                              onClick={(e) => {
                                e.cancelBubble = true;
                                setSelectedRoom(room.id);
                              }}
                              onMouseEnter={(e) => {
                                const stage = e.target.getStage();
                                if (stage) stage.container().style.cursor = 'grab';
                              }}
                              onMouseLeave={(e) => {
                                const stage = e.target.getStage();
                                if (stage) stage.container().style.cursor = '';
                              }}
                              onDragStart={(e) => {
                                e.cancelBubble = true;
                                setSelectedRoom(room.id);
                                setDraggingRoomDoor({
                                  roomId: room.id,
                                  doorIndex: doorIdx,
                                  door: liveDoor,
                                });
                              }}
                              onDragMove={(e) => {
                                e.cancelBubble = true;
                                const nextDoor = projectPointerToRoomWallDoor(
                                  room,
                                  { x: e.target.x(), y: e.target.y() },
                                  liveDoor,
                                  activeSite.pixelsPerMeter
                                );
                                const nextGeom = computeSingleRoomDoorGeometry(
                                  room,
                                  nextDoor,
                                  activeSite.pixelsPerMeter,
                                  doorIdx
                                );
                                e.target.position(nextGeom.center);
                                setDraggingRoomDoor({
                                  roomId: room.id,
                                  doorIndex: doorIdx,
                                  door: nextDoor,
                                });
                              }}
                              onDragEnd={(e) => {
                                e.cancelBubble = true;
                                const nextDoor = projectPointerToRoomWallDoor(
                                  room,
                                  { x: e.target.x(), y: e.target.y() },
                                  liveDoor,
                                  activeSite.pixelsPerMeter
                                );
                                const nextGeom = computeSingleRoomDoorGeometry(
                                  room,
                                  nextDoor,
                                  activeSite.pixelsPerMeter,
                                  doorIdx
                                );
                                e.target.position(nextGeom.center);
                                setDraggingRoomDoor(null);
                                const updatedList = roomDoors.map((d, idx) =>
                                  idx === doorIdx ? nextDoor : d
                                );
                                updateRoom(room.id, buildRoomDoorsUpdate(updatedList));
                              }}
                            >
                              <Circle
                                radius={isDoorSelected ? 7.5 : 5.5}
                                fill={isDoorSelected ? '#0284c7' : '#ffffff'}
                                stroke={doorStroke}
                                strokeWidth={2}
                                shadowColor="rgba(15, 23, 42, 0.22)"
                                shadowBlur={3}
                              />
                              {roomDoors.length > 1 && isDoorSelected ? (
                                <Text
                                  x={-6}
                                  y={-4.5}
                                  width={12}
                                  align="center"
                                  text={String(doorIdx + 1)}
                                  fontSize={8.5}
                                  fontStyle="bold"
                                  fill="#ffffff"
                                  listening={false}
                                />
                              ) : (
                                <Circle
                                  radius={isDoorSelected ? 2.8 : 2}
                                  fill={isDoorSelected ? '#ffffff' : doorStroke}
                                />
                              )}
                            </Group>
                          )}
                        </Group>
                      );
                    })}
                  </Group>
                );
              })}

            {/* Wi-Fi Coverage Circles on this Stratum */}
            <Group listening={false}>
            {layers.showWifiCoverage &&
              activeSite.elements
                .filter(
                  (el) =>
                    el.type === 'wifiAp' &&
                    resolveElementRoomElevationLevel(el, activeSite.rooms) === stratumLevel
                )
                .map((ap) => {
                  const radiusMeters = ap.coverageRadiusMeters ?? 12;
                  const radiusPx = metersToPixels(radiusMeters, activeSite.pixelsPerMeter);
                  const isSelected = ap.id === selectedElementId;
                  return (
                    <Group key={`cov-${ap.id}`} x={ap.x} y={ap.y}>
                      <Circle
                        radius={radiusPx}
                        fill="rgba(2, 132, 199, 0.10)"
                        stroke={isSelected ? '#0369a1' : 'rgba(2, 132, 199, 0.55)'}
                        strokeWidth={isSelected ? 2 : 1.4}
                        dash={[8, 6]}
                      />
                      <Circle
                        radius={radiusPx * 0.52}
                        fill="rgba(2, 132, 199, 0.08)"
                        stroke="rgba(2, 132, 199, 0.30)"
                        strokeWidth={1}
                      />
                      <Text
                        x={(blueprintLabels.wifiLabels.get(ap.id)?.x ?? 0) - 35}
                        y={blueprintLabels.wifiLabels.get(ap.id)?.y ?? radiusPx - 20}
                        width={70}
                        align="center"
                        text={`${radiusMeters}m Wi-Fi`}
                        fontSize={11}
                        fontStyle="bold"
                        fill="#0369a1"
                        stroke="#ffffff"
                        strokeWidth={3}
                        lineJoin="round"
                        fillAfterStrokeEnabled
                      />
                    </Group>
                  );
                })}
            </Group>

            {/* Architectural Walls (stratum-aware: base floor & partial upper floors) */}
            {activeSite.walls
              .filter((wall) => (wall.elevationLevel ?? 0) === stratumLevel)
              .map((wall) => {
              const isSelected = wall.id === selectedWallId || selectedWallIds.includes(wall.id);
              const kindSpec = resolveWallKindSpec(wall);
              const wallLenPx = distancePx(
                { x: wall.x1, y: wall.y1 },
                { x: wall.x2, y: wall.y2 }
              );
              const wallLenMeters = pixelsToMeters(wallLenPx, activeSite.pixelsPerMeter);
              const showWallLen =
                wall.labelStyle?.visible !== undefined
                  ? wall.labelStyle.visible
                  : Boolean(layers.showWallLengths);
              const wallLabelPt = blueprintLabels.wallLabels.get(wall.id) ?? {
                x: (wall.x1 + wall.x2) / 2,
                y: (wall.y1 + wall.y2) / 2,
              };
              const wallText = `${formatDecimal(wallLenMeters, 1)}m`;
              const { width: wallPillW, height: wallPillH } = computeTextPillSize(
                wallText,
                10,
                DEFAULT_CANVAS_FONT,
                'bold',
                42,
                12
              );
              const wallLabelTheme = resolveLabelColorTheme(
                wall.labelStyle,
                '#0f172a',
                '#475569'
              );
              const baseStroke = isSelected ? kindSpec.selectedStroke2d : kindSpec.stroke2d;
              const baseWidth = isSelected ? kindSpec.strokeWidth2d + 1.8 : kindSpec.strokeWidth2d;
              return (
                <Group
                  key={wall.id}
                  draggable={toolMode === 'select' && !isPlanLocked && !isMultiSelectActive}
                  dragDistance={5}
                  onDragStart={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    wallBodyDragRef.current = {
                      id: wall.id,
                      x1: wall.x1,
                      y1: wall.y1,
                      x2: wall.x2,
                      y2: wall.y2,
                    };
                  }}
                  onDragEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    const dx = e.target.x();
                    const dy = e.target.y();
                    e.target.position({ x: 0, y: 0 });
                    const start = wallBodyDragRef.current;
                    wallBodyDragRef.current = null;
                    if (!start || start.id !== wall.id) return;
                    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
                    const p1Snap = snapWallPointToArchitecture(
                      { x: start.x1 + dx, y: start.y1 + dy },
                      {
                        rooms: activeSite.rooms,
                        walls: activeSite.walls,
                        buildingFootprint: activeSite.buildingFootprint,
                        archSnap: true,
                        orthoSnap: false,
                        gridSize: snapEnabled ? 10 : null,
                        excludeWallId: wall.id,
                      }
                    );
                    const effDx = p1Snap.point.x - start.x1;
                    const effDy = p1Snap.point.y - start.y1;
                    commitWallEndpoints(
                      wall.id,
                      { x1: start.x1, y1: start.y1, x2: start.x2, y2: start.y2 },
                      {
                        x1: start.x1 + effDx,
                        y1: start.y1 + effDy,
                        x2: start.x2 + effDx,
                        y2: start.y2 + effDy,
                      }
                    );
                  }}
                  onClick={(e) => {
                    if (toolMode === 'select') {
                      e.cancelBubble = true;
                      if (isCtrlOrCmdEvent(e.evt)) {
                        toggleItemSelection('wall', wall.id);
                      } else {
                        setSelectedWall(wall.id);
                      }
                    }
                  }}
                >
                  {wall.wallKind === 'glass' ? (
                    <>
                      <Line
                        points={[wall.x1, wall.y1, wall.x2, wall.y2]}
                        stroke={isSelected ? '#0369a1' : '#0284c7'}
                        strokeWidth={baseWidth + 3.2}
                        opacity={0.28}
                        lineCap="butt"
                        hitStrokeWidth={16}
                      />
                      <Line
                        points={[wall.x1, wall.y1, wall.x2, wall.y2]}
                        stroke={baseStroke}
                        strokeWidth={2.2}
                        dash={[10, 4]}
                        lineCap="round"
                        hitStrokeWidth={16}
                      />
                    </>
                  ) : wall.wallKind === 'partition' ? (
                    <>
                      <Line
                        points={[wall.x1, wall.y1, wall.x2, wall.y2]}
                        stroke={baseStroke}
                        strokeWidth={baseWidth + 1.4}
                        lineCap="butt"
                        hitStrokeWidth={16}
                      />
                      <Line
                        points={[wall.x1, wall.y1, wall.x2, wall.y2]}
                        stroke="#e2e8f0"
                        strokeWidth={1.6}
                        lineCap="butt"
                        listening={false}
                      />
                    </>
                  ) : (
                    <>
                      <Line
                        points={[wall.x1, wall.y1, wall.x2, wall.y2]}
                        stroke={baseStroke}
                        strokeWidth={baseWidth}
                        lineCap="round"
                        hitStrokeWidth={16}
                      />
                      {isSelected && (
                        <Line
                          points={[wall.x1, wall.y1, wall.x2, wall.y2]}
                          stroke="#38bdf8"
                          strokeWidth={1.6}
                          lineCap="round"
                          listening={false}
                        />
                      )}
                    </>
                  )}
                  {showWallLen && (
                    <Group
                      x={wallLabelPt.x}
                      y={wallLabelPt.y}
                      listening={toolMode === 'select'}
                      draggable={toolMode === 'select' && !isPlanLocked}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        const midX = (wall.x1 + wall.x2) / 2;
                        const midY = (wall.y1 + wall.y2) / 2;
                        updateWallEndpoints(
                          wall.id,
                          {
                            labelStyle: {
                              ...wall.labelStyle,
                              offsetX: Math.round(e.target.x() - midX),
                              offsetY: Math.round(e.target.y() - midY),
                            },
                          },
                          true
                        );
                      }}
                    >
                      {!wallLabelTheme.isTransparent && (
                        <Rect
                          x={-wallPillW / 2}
                          y={-wallPillH / 2}
                          width={wallPillW}
                          height={wallPillH}
                          cornerRadius={4}
                          fill={wallLabelTheme.fillColor}
                          stroke={wallLabelTheme.borderColor}
                          strokeWidth={1}
                        />
                      )}
                      <Text
                        x={-wallPillW / 2}
                        y={-wallPillH / 2}
                        width={wallPillW}
                        height={wallPillH}
                        align="center"
                        verticalAlign="middle"
                        text={wallText}
                        fontSize={10}
                        fontStyle="bold"
                        fill={wallLabelTheme.textColor}
                        stroke={wallLabelTheme.isTransparent ? '#ffffff' : undefined}
                        strokeWidth={wallLabelTheme.isTransparent ? 3 : 0}
                        lineJoin="round"
                        fillAfterStrokeEnabled={wallLabelTheme.isTransparent}
                      />
                    </Group>
                  )}
                </Group>
              );
            })}

            {activeSite.cables
              .filter((cable) => {
                const srcEl = activeSite.elements.find((e) => e.id === cable.sourceSwitchId);
                const dstEl = activeSite.elements.find((e) => e.id === cable.targetElementId);
                const srcLvl = srcEl ? resolveElementRoomElevationLevel(srcEl, activeSite.rooms) : 0;
                const dstLvl = dstEl ? resolveElementRoomElevationLevel(dstEl, activeSite.rooms) : 0;
                return Math.max(srcLvl, dstLvl) === stratumLevel;
              })
              .map((cable, cableIdx) => {
              const anchor = resolveCableAnchor(
                cable,
                activeSite.elements,
                activeSite,
                sites,
                subFacilities
              );
              const pts = getCableFullPoints(
                cable,
                activeSite.elements,
                activeSite,
                sites,
                subFacilities
              );
              if (pts.length < 2) return null;
              const flatPts = pts.flatMap((p) => [p.x, p.y]);
              const metrics = calculateCableMetrics(
                pts,
                activeSite.pixelsPerMeter,
                CABLE_SLACK_MULTIPLIER,
                cable.cableType,
                anchor?.verticalMeters ?? 0,
                anchor?.interBuildingMeters ?? 0,
                Boolean(anchor?.isCrossBuilding),
                Boolean(anchor?.isSameRack)
              );
              const isSelected = cable.id === selectedCableId || selectedCableIds.includes(cable.id);
              const mid = midpointOfPolyline(pts);
              const routeColor = getCableRouteColor(cable, cableIdx, activeSite.cables);
              const isSwitchToSwitchFeed =
                anchor?.sourceElement.type === 'switch' &&
                anchor?.targetElement.type === 'switch';
              const feedArrow = (() => {
                if (!isSwitchToSwitchFeed || pts.length < 2) return null;
                // Find longest segment near polyline middle for a crisp directional feeder arrow (Feeder -> Fed)
                const segIdx = Math.min(pts.length - 2, Math.floor((pts.length - 1) / 2));
                const a = pts[segIdx];
                const b = pts[segIdx + 1];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy);
                if (len < 10) return null;
                const ux = dx / len;
                const uy = dy / len;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                return {
                  x1: mx - ux * 8,
                  y1: my - uy * 8,
                  x2: mx + ux * 8,
                  y2: my + uy * 8,
                };
              })();

              return (
                <Group
                  key={cable.id}
                  onClick={(e) => {
                    if (toolMode === 'select') {
                      e.cancelBubble = true;
                      if (isCtrlOrCmdEvent(e.evt)) {
                        toggleItemSelection('cable', cable.id);
                      } else {
                        setSelectedCable(cable.id);
                      }
                    }
                  }}
                  onDblClick={(e) => {
                    if (toolMode === 'select') {
                      e.cancelBubble = true;
                      setSelectedCable(cable.id);
                      const pt = getWorldPointer(true);
                      if (!pt) return;
                      // Insert waypoint on the nearest segment
                      let bestIdx = cable.waypoints.length;
                      let bestDist = Infinity;
                      for (let i = 0; i < pts.length - 1; i += 1) {
                        const segMid = {
                          x: (pts[i].x + pts[i + 1].x) / 2,
                          y: (pts[i].y + pts[i + 1].y) / 2,
                        };
                        const d = distancePx(pt, segMid);
                        if (d < bestDist) {
                          bestDist = d;
                          bestIdx = i;
                        }
                      }
                      insertCableWaypoint(cable.id, bestIdx, pt);
                    }
                  }}
                >
                  {isSelected && (
                    <Line
                      points={flatPts}
                      stroke={routeColor}
                      opacity={0.28}
                      strokeWidth={9}
                      lineJoin="round"
                      lineCap="round"
                    />
                  )}
                  {metrics.exceedsCat6Limit && (
                    <Line
                      points={flatPts}
                      stroke="rgba(220, 38, 38, 0.32)"
                      strokeWidth={7}
                      lineJoin="round"
                      lineCap="round"
                      listening={false}
                    />
                  )}
                  <Line
                    points={flatPts}
                    stroke={routeColor}
                    strokeWidth={isSelected ? 3.6 : 2.8}
                    dash={
                      metrics.exceedsCat6Limit
                        ? [10, 6]
                        : metrics.isFiber
                        ? [12, 4, 2, 4]
                        : anchor?.isSameRack
                        ? [6, 3]
                        : undefined
                    }
                    lineJoin="round"
                    lineCap="round"
                    hitStrokeWidth={16}
                  />
                  {feedArrow && (
                    <Arrow
                      points={[feedArrow.x1, feedArrow.y1, feedArrow.x2, feedArrow.y2]}
                      stroke={routeColor}
                      fill={routeColor}
                      strokeWidth={2.2}
                      pointerLength={7}
                      pointerWidth={6.5}
                      listening={false}
                    />
                  )}
                  {(anchor?.isCrossFloor || anchor?.isCrossBuilding) && (() => {
                    const isCrossBld = Boolean(anchor.isCrossBuilding);
                    const bldName = isCrossBld && anchor.sourceFloor?.subFacilityId
                      ? subFacilities.find((sf) => sf.id === anchor.sourceFloor?.subFacilityId)?.name ??
                        anchor.sourceFloor.name
                      : anchor.sourceFloor?.name;
                    const dirDeg = anchor.interBuildingDirectionDeg ?? 90;
                    const dirLabel = anchor.interBuildingDirectionLabelAr ?? 'شرق';
                    const dirArrow = anchor.interBuildingDirectionArrow ?? '→';
                    const { ux, uy } = canvasVectorFromBearing(dirDeg);
                    const arrowLen = 38;
                    const badgeLine1 = isCrossBld
                      ? `⇄ ${bldName ? `${bldName}: ` : ''}${anchor.sourceElement.name}`
                      : `⇅ ${anchor.sourceElement.name}`;
                    const badgeLine2 = isCrossBld
                      ? `${formatDecimal(anchor.interBuildingMeters, 1)} م • ${dirArrow} ${dirLabel} (${dirDeg}°)`
                      : '';
                    const line1W = computeTextPillSize(
                      badgeLine1,
                      8.5,
                      DEFAULT_CANVAS_FONT,
                      'bold',
                      80,
                      14
                    ).width;
                    const line2W = badgeLine2
                      ? computeTextPillSize(badgeLine2, 8.5, DEFAULT_CANVAS_FONT, 'bold', 80, 14)
                          .width
                      : 0;
                    const badgeW = Math.max(isCrossBld ? 124 : 96, line1W, line2W);
                    const badgeH = isCrossBld ? 28 : 15;
                    const strokeColor = isCrossBld ? '#0f766e' : '#4f46e5';
                    const fillColor = isCrossBld ? '#f0fdfa' : '#eef2ff';
                    const borderColor = isCrossBld ? '#0d9488' : '#6366f1';
                    const textColor = isCrossBld ? '#134e4a' : '#312e81';
                    // Position the exterior badge away from the building along the compass vector
                    const badgeOffsetX = isCrossBld ? Math.round(ux * 22) : 0;
                    const badgeOffsetY = isCrossBld
                      ? uy > 0.35
                        ? 34
                        : -30
                      : -16;

                    return (
                      <Group
                        x={pts[0].x}
                        y={pts[0].y}
                        listening={isCrossBld && toolMode === 'select'}
                        draggable={isCrossBld && toolMode === 'select' && !isPlanLocked}
                        onClick={(e) => {
                          if (isCrossBld && toolMode === 'select') {
                            e.cancelBubble = true;
                            if (isCtrlOrCmdEvent(e.evt)) {
                              toggleItemSelection('cable', cable.id);
                            } else {
                              setSelectedCable(cable.id);
                            }
                          }
                        }}
                        onDragEnd={(e) => {
                          if (!isCrossBld) return;
                          e.cancelBubble = true;
                          const rawPt = { x: e.target.x(), y: e.target.y() };
                          const clamped = anchor.buildingBounds
                            ? ensurePointOutsideBuildingBounds(
                                rawPt,
                                anchor.buildingBounds,
                                EXTERIOR_ANCHOR_MIN_CLEARANCE_PX
                              )
                            : rawPt;
                          e.target.position(clamped);
                          updateCableMeta(cable.id, { exteriorEntryPoint: clamped });
                        }}
                      >
                        {isCrossBld && (
                          <>
                            {/* Exterior directional compass arrow pointing toward the remote building */}
                            <Arrow
                              points={[
                                Math.round(ux * 10),
                                Math.round(uy * 10),
                                Math.round(ux * arrowLen),
                                Math.round(uy * arrowLen),
                              ]}
                              stroke="#0f766e"
                              fill="#0f766e"
                              strokeWidth={2.4}
                              pointerLength={8}
                              pointerWidth={7}
                              listening={false}
                            />
                            {/* Outer dashed exterior demarcation halo */}
                            <Circle
                              radius={12}
                              fill="rgba(13, 148, 136, 0.10)"
                              stroke="#0d9488"
                              strokeWidth={1.3}
                              dash={[4, 3]}
                            />
                          </>
                        )}
                        <Circle
                          radius={isCrossBld ? 7 : 6}
                          fill="#ffffff"
                          stroke={strokeColor}
                          strokeWidth={2.2}
                        />
                        <Circle radius={isCrossBld ? 3 : 2.4} fill={strokeColor} />
                        {anchor.sourceFloor && (
                          <Group x={badgeOffsetX} y={badgeOffsetY} listening={false}>
                            <Rect
                              x={-badgeW / 2}
                              y={-badgeH / 2}
                              width={badgeW}
                              height={badgeH}
                              cornerRadius={5}
                              fill={fillColor}
                              stroke={borderColor}
                              strokeWidth={1.2}
                              shadowColor="rgba(15, 23, 42, 0.14)"
                              shadowBlur={4}
                              shadowOffsetY={1}
                            />
                            <Text
                              x={-badgeW / 2}
                              y={isCrossBld ? -badgeH / 2 + 3 : -5}
                              width={badgeW}
                              align="center"
                              text={badgeLine1}
                              fontSize={8.5}
                              fontStyle="bold"
                              fill={textColor}
                            />
                            {isCrossBld && (
                              <Text
                                x={-badgeW / 2}
                                y={-badgeH / 2 + 15}
                                width={badgeW}
                                align="center"
                                text={badgeLine2}
                                fontSize={8.5}
                                fontStyle="bold"
                                fill="#0f766e"
                              />
                            )}
                          </Group>
                        )}
                      </Group>
                    );
                  })()}

                  {(cable.labelStyle?.visible ?? layers.showCableLengths) && (() => {
                    const labelPt = blueprintLabels.cableLabels.get(cable.id) ?? mid;
                    const labelText = formatCableLengthLabel(
                      metrics,
                      cable.cableType,
                      cable.extensionMethod
                    );
                    const { width: labelW, height: labelH } = computeTextPillSize(
                      labelText,
                      11,
                      DEFAULT_CANVAS_FONT,
                      'bold',
                      56,
                      16
                    );
                    const defaultCableTextColor = metrics.exceedsCat6Limit ? '#b91c1c' : routeColor;
                    const cableLabelTheme = resolveLabelColorTheme(
                      cable.labelStyle,
                      defaultCableTextColor,
                      defaultCableTextColor
                    );
                    return (
                      <Group
                        x={labelPt.x}
                        y={labelPt.y}
                        listening={toolMode === 'select'}
                        draggable={toolMode === 'select' && !isPlanLocked}
                        onMouseEnter={(e) => {
                          if (toolMode !== 'select') return;
                          const stage = e.target.getStage();
                          if (stage) stage.container().style.cursor = 'move';
                        }}
                        onMouseLeave={(e) => {
                          const stage = e.target.getStage();
                          if (stage) stage.container().style.cursor = '';
                        }}
                        onDragStart={(e) => {
                          e.cancelBubble = true;
                          setSelectedCable(cable.id);
                        }}
                        onDragMove={(e) => {
                          e.cancelBubble = true;
                        }}
                        onDragEnd={(e) => {
                          e.cancelBubble = true;
                          updateCableMeta(cable.id, {
                            labelStyle: {
                              ...cable.labelStyle,
                              offsetX: Math.round(e.target.x() - mid.x),
                              offsetY: Math.round(e.target.y() - mid.y),
                            },
                          });
                        }}
                      >
                        {!cableLabelTheme.isTransparent && (
                          <Rect
                            x={-labelW / 2}
                            y={-labelH / 2}
                            width={labelW}
                            height={labelH}
                            cornerRadius={4.5}
                            fill={cableLabelTheme.fillColor}
                            stroke={cableLabelTheme.borderColor}
                            strokeWidth={1}
                          />
                        )}
                        <Text
                          x={-labelW / 2}
                          y={-labelH / 2}
                          width={labelW}
                          height={labelH}
                          align="center"
                          verticalAlign="middle"
                          text={labelText}
                          fontSize={11}
                          fontStyle="bold"
                          fill={cableLabelTheme.textColor}
                          stroke={cableLabelTheme.isTransparent ? '#ffffff' : undefined}
                          strokeWidth={cableLabelTheme.isTransparent ? 3.5 : 0}
                          lineJoin="round"
                          fillAfterStrokeEnabled={cableLabelTheme.isTransparent}
                        />
                      </Group>
                    );
                  })()}
                </Group>
              );
            })}

            {/* Outgoing Cross-Floor (Same Building) & Cross-Building Links fed FROM this floor's switches/fiber */}
            {outgoingRemoteLinks
              .filter((lnk) => lnk.elevationLevel === stratumLevel)
              .map((lnk, outIdx) => {
                const isCrossBld = lnk.isCrossBuilding;
                const strokeColor = isCrossBld ? '#0f766e' : '#4f46e5';
                const fillColor = isCrossBld ? '#f0fdfa' : '#eef2ff';
                const borderColor = isCrossBld ? '#0d9488' : '#6366f1';
                const textColor = isCrossBld ? '#134e4a' : '#312e81';
                // Slight orthogonal stagger when multiple outgoing trunks leave the same switch
                const stagger = (outIdx % 3 - 1) * 14;
                const endPt = {
                  x: lnk.portalPoint.x + (isCrossBld ? 0 : stagger),
                  y: lnk.portalPoint.y + (isCrossBld ? stagger : 0),
                };
                const elbowPt = { x: endPt.x, y: lnk.sourceEl.y };
                const pts = [
                  { x: lnk.sourceEl.x, y: lnk.sourceEl.y },
                  elbowPt,
                  endPt,
                ];
                const flatPts = pts.flatMap((p) => [p.x, p.y]);
                const dirDeg = lnk.directionDeg ?? 90;
                const dirLabel = lnk.directionLabelAr ?? 'شرق';
                const dirArrow = lnk.directionArrow ?? '→';
                const { ux, uy } = canvasVectorFromBearing(dirDeg);
                const line1 = isCrossBld
                  ? `➡ يغذّي ${lnk.destBuildingName}: ${lnk.targetEl.name}`
                  : `⇅ يغذّي ${lnk.targetEl.name} (${lnk.destFloor.name})`;
                const line2 = isCrossBld
                  ? `${formatDecimal(lnk.interBuildingMeters, 1)} م • ${dirArrow} ${dirLabel}`
                  : '';
                const line1W = computeTextPillSize(line1, 8.5, DEFAULT_CANVAS_FONT, 'bold', 88, 14).width;
                const line2W = line2
                  ? computeTextPillSize(line2, 8.5, DEFAULT_CANVAS_FONT, 'bold', 88, 14).width
                  : 0;
                const badgeW = Math.max(isCrossBld ? 128 : 108, line1W, line2W);
                const badgeH = isCrossBld ? 28 : 16;
                const badgeOffsetX = isCrossBld ? Math.round(ux * 22) : 0;
                const badgeOffsetY = isCrossBld ? (uy > 0.35 ? 34 : -30) : -18;
                const cableColor = lnk.cable.color || strokeColor;

                const jumpToRemoteCable = (e: Konva.KonvaEventObject<MouseEvent>) => {
                  if (toolMode !== 'select') return;
                  e.cancelBubble = true;
                  const store = usePlannerStore.getState();
                  store.switchSite(lnk.destFloor.id);
                  store.setSelectedCable(lnk.cable.id);
                };

                return (
                  <Group key={`out-remote-${lnk.cable.id}`} onClick={jumpToRemoteCable}>
                    <Line
                      points={flatPts}
                      stroke={cableColor}
                      strokeWidth={2.5}
                      dash={isCrossBld ? [10, 5] : [6, 4]}
                      lineJoin="round"
                      lineCap="round"
                      opacity={0.9}
                      hitStrokeWidth={14}
                    />
                    <Group x={endPt.x} y={endPt.y} listening={toolMode === 'select'}>
                      {isCrossBld && (
                        <>
                          <Arrow
                            points={[
                              Math.round(ux * 10),
                              Math.round(uy * 10),
                              Math.round(ux * 36),
                              Math.round(uy * 36),
                            ]}
                            stroke={strokeColor}
                            fill={strokeColor}
                            strokeWidth={2.2}
                            pointerLength={7}
                            pointerWidth={6.5}
                            listening={false}
                          />
                          <Circle
                            radius={11}
                            fill="rgba(13, 148, 136, 0.12)"
                            stroke={borderColor}
                            strokeWidth={1.3}
                            dash={[4, 3]}
                          />
                        </>
                      )}
                      <Circle
                        radius={isCrossBld ? 6.5 : 5.5}
                        fill="#ffffff"
                        stroke={strokeColor}
                        strokeWidth={2.2}
                      />
                      <Circle radius={2.6} fill={strokeColor} />
                      <Group x={badgeOffsetX} y={badgeOffsetY} listening={false}>
                        <Rect
                          x={-badgeW / 2}
                          y={-badgeH / 2}
                          width={badgeW}
                          height={badgeH}
                          cornerRadius={5}
                          fill={fillColor}
                          stroke={borderColor}
                          strokeWidth={1.2}
                          shadowColor="rgba(15, 23, 42, 0.14)"
                          shadowBlur={4}
                          shadowOffsetY={1}
                        />
                        <Text
                          x={-badgeW / 2}
                          y={isCrossBld ? -badgeH / 2 + 3 : -5}
                          width={badgeW}
                          align="center"
                          text={line1}
                          fontSize={8.5}
                          fontStyle="bold"
                          fill={textColor}
                        />
                        {isCrossBld && (
                          <Text
                            x={-badgeW / 2}
                            y={-badgeH / 2 + 15}
                            width={badgeW}
                            align="center"
                            text={line2}
                            fontSize={8.5}
                            fontStyle="bold"
                            fill="#0f766e"
                          />
                        )}
                      </Group>
                    </Group>
                  </Group>
                );
              })}

            {/* Architectural & MEP Building Symbols (stairs, doors, elevators, HVAC) on this Stratum */}
            {(activeSite.buildingSymbols ?? [])
              .filter((sym) => resolveElementRoomElevationLevel(sym, activeSite.rooms) === stratumLevel)
              .map((sym) => {
              const isSelected =
                sym.id === selectedBuildingSymbolId || selectedBuildingSymbolIds.includes(sym.id);
              const symW = Math.max(18, sym.width);
              const symH = Math.max(14, sym.height);
              const showSymLabel = isBuildingSymbolLabelVisible(
                sym,
                Boolean(layers.showElementLabels)
              );
              const symFontSize = sym.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
              const symFontFamily = sym.labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT;
              const symLineHeight = normalizeTextLineHeight(
                sym.labelStyle?.lineHeight,
                DEFAULT_LABEL_LINE_HEIGHT
              );
              const symLabelOffsetX = sym.labelStyle?.offsetX ?? 0;
              const symLabelOffsetY = sym.labelStyle?.offsetY ?? 0;
              const symIsVertical = sym.labelStyle?.orientation === 'vertical';
              const { width: symLabelW, height: symLabelH } = computeTextPillSize(
                sym.name,
                symFontSize,
                symFontFamily,
                'bold',
                40,
                16,
                symLineHeight
              );
              const symTextInsetX = Math.max(1.5, Math.min(4, symFontSize * 0.42));
              const symCornerR = Math.max(2, Math.min(4, symFontSize * 0.45));
              const symHaloW = Math.max(1.2, Math.min(3, symFontSize * 0.34));
              const symLabelDefaultY = getBuildingSymbolLabelBaseY(symH, symFontSize);
              const symAutoOffset = blueprintLabels.buildingLabelOffsets.get(sym.id);
              const symEffectiveX =
                sym.labelStyle?.offsetX !== undefined
                  ? symLabelOffsetX
                  : symAutoOffset?.x ?? symLabelOffsetX;
              const symEffectiveY =
                sym.labelStyle?.offsetY !== undefined
                  ? symLabelDefaultY + symLabelOffsetY
                  : symAutoOffset?.y ?? symLabelDefaultY + symLabelOffsetY;
              const symPresetTitle =
                BUILDING_SYMBOL_PRESETS.find((p) => p.symbolType === sym.symbolType)?.title ??
                'رمز معماري';

              return (
                <Group
                  key={sym.id}
                  x={sym.x}
                  y={sym.y}
                  draggable={toolMode === 'select' && !sym.positionLocked && !isPlanLocked}
                  dragDistance={5}
                  onClick={(e) => {
                    if (toolMode === 'select') {
                      e.cancelBubble = true;
                      if (isCtrlOrCmdEvent(e.evt)) {
                        toggleItemSelection('buildingSymbol', sym.id);
                      } else {
                        setSelectedBuildingSymbol(sym.id);
                      }
                    }
                  }}
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) {
                      stage.container().style.cursor =
                        toolMode === 'select'
                          ? sym.positionLocked
                            ? 'default'
                            : 'pointer'
                          : 'crosshair';
                    }
                    setHoveredBadge({
                      title: sym.positionLocked ? `${sym.name} (📌 مثبت)` : sym.name,
                      subtitle: symPresetTitle,
                    });
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = '';
                    setHoveredBadge(null);
                  }}
                  onDragStart={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (sym.positionLocked) return;
                    if (isSelected && isMultiSelectActive) {
                      multiDragRef.current = {
                        anchorKind: 'buildingSymbol',
                        anchorId: sym.id,
                        startX: sym.x,
                        startY: sym.y,
                        lastX: sym.x,
                        lastY: sym.y,
                        roomMemberships: collectSelectedRoomMemberships(),
                      };
                      buildingDragStartRef.current = null;
                      return;
                    }
                    buildingDragStartRef.current = {
                      id: sym.id,
                      x: sym.x,
                      y: sym.y,
                      rotationDeg: sym.rotationDeg ?? 0,
                    };
                  }}
                  onDragMove={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (sym.positionLocked) {
                      e.target.x(sym.x);
                      e.target.y(sym.y);
                      return;
                    }
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'buildingSymbol' && md.anchorId === sym.id) {
                      const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                      e.target.x(snapped.x);
                      e.target.y(snapped.y);
                      const stepDx = snapped.x - md.lastX;
                      const stepDy = snapped.y - md.lastY;
                      if (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01) {
                        md.lastX = snapped.x;
                        md.lastY = snapped.y;
                        moveSelectedItems(stepDx, stepDy, false, md.roomMemberships);
                      }
                      return;
                    }
                    const rawPt = { x: e.target.x(), y: e.target.y() };
                    const wallSnap = isWallMountedSymbolType(sym.symbolType)
                      ? snapDoorOrWindowToNearestWall(activeSite, rawPt, sym.width, 32)
                      : isWallAlignedAccessoryType(sym.symbolType)
                      ? snapAccessoryToNearestWall(
                          activeSite,
                          rawPt,
                          sym.width,
                          sym.height,
                          sym.symbolType,
                          24,
                          { onlyDiagonalWalls: true }
                        )
                      : null;
                    if (wallSnap?.snapped) {
                      e.target.x(wallSnap.x);
                      e.target.y(wallSnap.y);
                      updateBuildingSymbol(
                        sym.id,
                        {
                          x: wallSnap.x,
                          y: wallSnap.y,
                          rotationDeg: wallSnap.rotationDeg,
                          ...(wallSnap.roomId ? { roomId: wallSnap.roomId } : {}),
                        },
                        false
                      );
                    } else {
                      const snapped = snapPoint(rawPt);
                      e.target.x(snapped.x);
                      e.target.y(snapped.y);
                      updateBuildingSymbol(sym.id, { x: snapped.x, y: snapped.y }, false);
                    }
                  }}
                  onDragEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (sym.positionLocked) {
                      e.target.x(sym.x);
                      e.target.y(sym.y);
                      buildingDragStartRef.current = null;
                      return;
                    }
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'buildingSymbol' && md.anchorId === sym.id) {
                      const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                      e.target.x(snapped.x);
                      e.target.y(snapped.y);
                      const finalStepDx = snapped.x - md.lastX;
                      const finalStepDy = snapped.y - md.lastY;
                      if (Math.abs(finalStepDx) > 0.01 || Math.abs(finalStepDy) > 0.01) {
                        moveSelectedItems(finalStepDx, finalStepDy, false, md.roomMemberships);
                      }
                      commitMultiSelectionMove(
                        snapped.x - md.startX,
                        snapped.y - md.startY,
                        md.roomMemberships
                      );
                      multiDragRef.current = null;
                      return;
                    }
                    const rawPt = { x: e.target.x(), y: e.target.y() };
                    const wallSnap = isWallMountedSymbolType(sym.symbolType)
                      ? snapDoorOrWindowToNearestWall(activeSite, rawPt, sym.width, 32)
                      : isWallAlignedAccessoryType(sym.symbolType)
                      ? snapAccessoryToNearestWall(
                          activeSite,
                          rawPt,
                          sym.width,
                          sym.height,
                          sym.symbolType,
                          24,
                          { onlyDiagonalWalls: true }
                        )
                      : null;
                    const finalX = wallSnap?.snapped ? wallSnap.x : snapPoint(rawPt).x;
                    const finalY = wallSnap?.snapped ? wallSnap.y : snapPoint(rawPt).y;
                    const finalRot = wallSnap?.snapped
                      ? wallSnap.rotationDeg
                      : sym.rotationDeg ?? 0;
                    e.target.x(finalX);
                    e.target.y(finalY);
                    const start = buildingDragStartRef.current;
                    if (start && start.id === sym.id) {
                      commitBuildingSymbolGeometry(
                        sym.id,
                        {
                          x: start.x,
                          y: start.y,
                          width: sym.width,
                          height: sym.height,
                          rotationDeg: start.rotationDeg,
                        },
                        {
                          x: finalX,
                          y: finalY,
                          width: sym.width,
                          height: sym.height,
                          rotationDeg: finalRot,
                          ...(wallSnap?.snapped && wallSnap.roomId
                            ? { roomId: wallSnap.roomId }
                            : {}),
                        }
                      );
                    }
                    buildingDragStartRef.current = null;
                  }}
                >
                  <Group rotation={sym.rotationDeg}>
                    {isSelected && (
                      <Rect
                        x={-symW / 2 - 3 / stageScale}
                        y={-symH / 2 - 3 / stageScale}
                        width={symW + 6 / stageScale}
                        height={symH + 6 / stageScale}
                        cornerRadius={3}
                        stroke={sym.positionLocked ? '#d97706' : '#0284c7'}
                        strokeWidth={1 / stageScale}
                        dash={[4 / stageScale, 3 / stageScale]}
                        listening={false}
                      />
                    )}
                    {renderBuildingSymbolVector(sym, isSelected)}
                  </Group>
                  {sym.positionLocked && (
                    <Group
                      x={symW / 2 + 2}
                      y={-symH / 2 - 2}
                      listening={false}
                    >
                      <Circle
                        radius={7 / Math.max(0.65, stageScale)}
                        fill="#fef3c7"
                        stroke="#d97706"
                        strokeWidth={1.1 / Math.max(0.65, stageScale)}
                      />
                      <Text
                        x={-6 / Math.max(0.65, stageScale)}
                        y={-5 / Math.max(0.65, stageScale)}
                        width={12 / Math.max(0.65, stageScale)}
                        align="center"
                        text="📌"
                        fontSize={8 / Math.max(0.65, stageScale)}
                      />
                    </Group>
                  )}

                  {/* Draggable & Orientable Building Symbol Pill Label (shown when toggled ON) */}
                  {showSymLabel && (() => {
                    const symLabelTheme = resolveLabelColorTheme(sym.labelStyle, '#000000', '#475569');
                    return (
                    <Group
                      x={symEffectiveX}
                      y={symEffectiveY}
                      rotation={symIsVertical ? -90 : 0}
                      draggable={toolMode === 'select' && !isPlanLocked}
                      onClick={(e) => {
                        if (toolMode === 'select') {
                          e.cancelBubble = true;
                          if (isCtrlOrCmdEvent(e.evt)) {
                            toggleItemSelection('buildingSymbol', sym.id);
                          } else {
                            setSelectedBuildingSymbol(sym.id);
                          }
                        }
                      }}
                      onMouseEnter={(e) => {
                        if (toolMode !== 'select') return;
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = 'move';
                      }}
                      onMouseLeave={(e) => {
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = '';
                      }}
                      onDragStart={(e) => {
                        e.cancelBubble = true;
                        setSelectedBuildingSymbol(sym.id);
                        labelDragStartRef.current = {
                          kind: 'building',
                          id: sym.id,
                          offsetX: symLabelOffsetX,
                          offsetY: symLabelOffsetY,
                        };
                      }}
                      onDragMove={(e) => {
                        e.cancelBubble = true;
                      }}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        updateBuildingSymbol(
                          sym.id,
                          {
                            labelStyle: {
                              ...sym.labelStyle,
                              offsetX: Math.round(e.target.x()),
                              offsetY: Math.round(e.target.y() - symLabelDefaultY),
                            },
                          },
                          true
                        );
                        labelDragStartRef.current = null;
                      }}
                    >
                      <Rect
                        x={-symLabelW / 2}
                        y={-symLabelH / 2}
                        width={symLabelW}
                        height={symLabelH}
                        cornerRadius={symCornerR}
                        fill={
                          symLabelTheme.isTransparent
                            ? 'rgba(255,255,255,0.001)'
                            : symLabelTheme.fillColor
                        }
                        stroke={
                          isSelected
                            ? '#0284c7'
                            : symLabelTheme.isTransparent
                            ? undefined
                            : symLabelTheme.borderColor
                        }
                        strokeWidth={isSelected ? 1.2 : 0.8}
                        dash={symLabelTheme.isTransparent && isSelected ? [3, 3] : undefined}
                      />
                      <Text
                        x={-symLabelW / 2 + symTextInsetX}
                        y={-symLabelH / 2}
                        width={Math.max(6, symLabelW - symTextInsetX * 2)}
                        height={symLabelH}
                        align="center"
                        verticalAlign="middle"
                        lineHeight={symLineHeight}
                        text={sym.name}
                        fontSize={symFontSize}
                        fontFamily={symFontFamily}
                        fontStyle="bold"
                        fill={symLabelTheme.textColor}
                        stroke={symLabelTheme.isTransparent ? '#ffffff' : undefined}
                        strokeWidth={symLabelTheme.isTransparent ? symHaloW : 0}
                        lineJoin="round"
                        fillAfterStrokeEnabled={symLabelTheme.isTransparent}
                      />
                    </Group>
                    );
                  })()}
                </Group>
              );
            })}

            {/* Electrical PDU Power-Only Links between Host Rack and Mounted Switches/Servers (كهرباء فقط — ليس كيبل شبكة) */}
            {activeSite.elements
              .filter(
                (el) =>
                  canMountInsideRack(el) &&
                  Boolean(el.rackId) &&
                  resolveElementRoomElevationLevel(el, activeSite.rooms) === stratumLevel
              )
              .map((el) => {
                const hostRack = activeSite.elements.find(
                  (r) => r.type === 'rack' && r.id === el.rackId
                );
                if (!hostRack) return null;
                const dist = Math.hypot(hostRack.x - el.x, hostRack.y - el.y);
                if (dist < 22) return null;
                const mx = (hostRack.x + el.x) / 2;
                const my = (hostRack.y + el.y) / 2;
                return (
                  <Group key={`rack-pwr-${hostRack.id}-${el.id}`} listening={false}>
                    <Line
                      points={[hostRack.x, hostRack.y, el.x, el.y]}
                      stroke="#d97706"
                      strokeWidth={1.8}
                      dash={[4, 4]}
                      opacity={0.85}
                    />
                    <Rect
                      x={mx - 22}
                      y={my - 8}
                      width={44}
                      height={15}
                      cornerRadius={7}
                      fill="#fffbeb"
                      stroke="#d97706"
                      strokeWidth={1}
                    />
                    <Text
                      x={mx - 22}
                      y={my - 5.5}
                      width={44}
                      align="center"
                      text="⚡ كهرباء"
                      fontSize={8}
                      fontStyle="bold"
                      fontFamily={DEFAULT_CANVAS_FONT}
                      fill="#92400e"
                    />
                  </Group>
                );
              })}

            {/* Network Elements on this Stratum (render Racks underneath Switches/Servers so mounted switches are always clickable!) */}
            {activeSite.elements
              .filter((el) => resolveElementRoomElevationLevel(el, activeSite.rooms) === stratumLevel)
              .sort((a, b) => (a.type === 'rack' ? 0 : 1) - (b.type === 'rack' ? 0 : 1))
              .map((el) => {
              const isSelected = el.id === selectedElementId || selectedElementIds.includes(el.id);
              const isSwitchCandidate =
                toolMode === 'drawCable' &&
                !cableDraft &&
                (el.type === 'switch' || el.type === 'fiber' || el.type === 'wallJack');
              const isTargetCandidate =
                toolMode === 'drawCable' &&
                Boolean(cableDraft) &&
                el.id !== cableDraft?.sourceSwitchId &&
                el.type !== 'rack';

              const switchStats =
                el.type === 'switch'
                  ? getSwitchPowerAndPorts(el, projectElements, projectCables)
                  : null;
              const rackMountedCount =
                el.type === 'rack'
                  ? getRackMountedDevices(el.id, projectElements).length
                  : 0;
              const hasPoeAlert = Boolean(switchStats?.isOverPoeBudget || switchStats?.isOverPortCapacity);
              const displayMode = resolveElementDisplayMode({
                scale: el.scale,
                stageScale,
                isSelected,
                isHighlighted: Boolean(isSwitchCandidate || isTargetCandidate),
                elementType: el.type,
              });
              const elScale = displayMode.visualScale;
              const fiberSpec = el.type === 'fiber' ? getCableTypeSpec(el.cableType) : null;
              const dotTheme = fiberSpec
                ? { fill: fiberSpec.defaultColor, stroke: '#1e293b' }
                : ELEMENT_DOT_THEME[el.type];
              const showElLabel = isElementLabelVisible(el, Boolean(layers.showElementLabels));
              const elFontSize = el.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
              const elFontFamily = el.labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT;
              const elLineHeight = normalizeTextLineHeight(
                el.labelStyle?.lineHeight,
                DEFAULT_LABEL_LINE_HEIGHT
              );
              const elLabelOffsetX = el.labelStyle?.offsetX ?? 0;
              const elLabelOffsetY = el.labelStyle?.offsetY ?? 0;
              const elIsVertical = el.labelStyle?.orientation === 'vertical';
              const { width: pillWidth, height: pillHeight } = computeTextPillSize(
                el.name,
                elFontSize,
                elFontFamily,
                'bold',
                42,
                16,
                elLineHeight
              );
              const elTextInsetX = Math.max(1.5, Math.min(4, elFontSize * 0.42));
              const elCornerR = Math.max(2, Math.min(4.5, elFontSize * 0.45));
              const elHaloW = Math.max(1.2, Math.min(3, elFontSize * 0.34));
              const pillBaseCenterY = getElementLabelBaseY(el.scale, pillHeight);
              const elAutoOffset = blueprintLabels.elementLabelOffsets.get(el.id);
              const elEffectiveX =
                el.labelStyle?.offsetX !== undefined
                  ? elLabelOffsetX
                  : elAutoOffset?.x ?? elLabelOffsetX;
              const elEffectiveY =
                el.labelStyle?.offsetY !== undefined
                  ? pillBaseCenterY + elLabelOffsetY
                  : elAutoOffset?.y ?? pillBaseCenterY + elLabelOffsetY;

              return (
                <Group
                  key={el.id}
                  x={el.x}
                  y={el.y}
                  draggable={toolMode === 'select' && !el.positionLocked && !isPlanLocked}
                  dragDistance={5}
                  onDragStart={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (el.positionLocked) return;
                    if (isSelected && isMultiSelectActive) {
                      multiDragRef.current = {
                        anchorKind: 'element',
                        anchorId: el.id,
                        startX: el.x,
                        startY: el.y,
                        lastX: el.x,
                        lastY: el.y,
                        roomMemberships: collectSelectedRoomMemberships(),
                      };
                      dragStartRef.current = null;
                      return;
                    }
                    dragStartRef.current = { id: el.id, x: el.x, y: el.y };
                  }}
                  onDragMove={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (el.positionLocked) {
                      e.target.x(el.x);
                      e.target.y(el.y);
                      return;
                    }
                    const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                    e.target.x(snapped.x);
                    e.target.y(snapped.y);
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'element' && md.anchorId === el.id) {
                      const stepDx = snapped.x - md.lastX;
                      const stepDy = snapped.y - md.lastY;
                      if (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01) {
                        md.lastX = snapped.x;
                        md.lastY = snapped.y;
                        moveSelectedItems(stepDx, stepDy, false, md.roomMemberships);
                      }
                      return;
                    }
                    updateElement(el.id, { x: snapped.x, y: snapped.y }, false);
                  }}
                  onDragEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (el.positionLocked) {
                      e.target.x(el.x);
                      e.target.y(el.y);
                      dragStartRef.current = null;
                      return;
                    }
                    const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                    e.target.x(snapped.x);
                    e.target.y(snapped.y);
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'element' && md.anchorId === el.id) {
                      const finalStepDx = snapped.x - md.lastX;
                      const finalStepDy = snapped.y - md.lastY;
                      if (Math.abs(finalStepDx) > 0.01 || Math.abs(finalStepDy) > 0.01) {
                        moveSelectedItems(finalStepDx, finalStepDy, false, md.roomMemberships);
                      }
                      commitMultiSelectionMove(
                        snapped.x - md.startX,
                        snapped.y - md.startY,
                        md.roomMemberships
                      );
                      multiDragRef.current = null;
                      return;
                    }
                    const start = dragStartRef.current;
                    if (start && start.id === el.id) {
                      commitElementPosition(el.id, start.x, start.y, snapped.x, snapped.y);
                    }
                    dragStartRef.current = null;
                  }}
                  onClick={(e) => handleElementClick(el, e)}
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) {
                      stage.container().style.cursor =
                        toolMode === 'select'
                          ? el.positionLocked
                            ? 'default'
                            : 'pointer'
                          : 'crosshair';
                    }
                    setHoveredBadge({
                      title: el.positionLocked ? `${el.name} (📌 مثبت)` : el.name,
                      subtitle:
                        el.type === 'rack'
                          ? `${RACK_MOUNT_TYPE_SPECS[resolveRackMountType(el)].shortLabelAr} (${el.rackUnits ?? 24}U) • ${rackMountedCount} جهاز بالداخل (⚡ كهرباء PDU فقط)`
                          : `${
                              fiberSpec
                                ? `ألياف بصرية (${fiberSpec.shortCode})`
                                : ELEMENT_HOVER_LABEL[el.type]
                            }${el.modelName ? ` • ${el.modelName}` : ''}`,
                    });
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = '';
                    setHoveredBadge(null);
                  }}
                >
                  {isSelected && isMultiSelectActive && (
                    <Circle
                      radius={Math.max(14, 24 * elScale)}
                      fill="rgba(79, 70, 229, 0.12)"
                      stroke="#4f46e5"
                      strokeWidth={2 / stageScale}
                      dash={[4 / stageScale, 3 / stageScale]}
                      listening={false}
                    />
                  )}
                  {(isSwitchCandidate || isTargetCandidate) && (
                    <Circle
                      radius={Math.max(12, 24 * elScale)}
                      stroke={isTargetCandidate ? '#059669' : '#0284c7'}
                      strokeWidth={1.6 / stageScale}
                      dash={[4 / stageScale, 3 / stageScale]}
                    />
                  )}

                  {displayMode.renderAsDot ? (
                    <Group>
                      <Circle radius={displayMode.hitRadius} fill="rgba(0,0,0,0.001)" />
                      <Circle
                        radius={displayMode.dotRadius + 1.8}
                        fill="#ffffff"
                        opacity={0.95}
                        listening={false}
                      />
                      <Circle
                        radius={displayMode.dotRadius}
                        fill={hasPoeAlert ? '#dc2626' : dotTheme.fill}
                        stroke={hasPoeAlert ? '#7f1d1d' : dotTheme.stroke}
                        strokeWidth={1.6}
                        listening={false}
                      />
                      <Circle radius={1.6} fill="#ffffff" listening={false} />
                    </Group>
                  ) : (
                    <Group rotation={el.rotationDeg ?? 0} scaleX={elScale} scaleY={elScale}>
                      {renderNodeVectorSymbol(el, hasPoeAlert)}
                      {el.type === 'rack' && rackMountedCount > 0 && (
                        <Group x={14} y={-22} listening={false}>
                          <Rect
                            x={-11}
                            y={-7}
                            width={22}
                            height={14}
                            cornerRadius={7}
                            fill="#f59e0b"
                            stroke="#78350f"
                            strokeWidth={1.1}
                          />
                          <Text
                            x={-11}
                            y={-4.5}
                            width={22}
                            align="center"
                            text={`⚡${rackMountedCount}`}
                            fontSize={7.5}
                            fontStyle="bold"
                            fill="#ffffff"
                          />
                        </Group>
                      )}
                    </Group>
                  )}

                  {el.positionLocked && (
                    <Group
                      x={Math.max(10, 18 * elScale)}
                      y={-Math.max(10, 18 * elScale)}
                      listening={false}
                    >
                      <Circle
                        radius={6 / Math.max(0.65, stageScale)}
                        fill="#fef3c7"
                        stroke="#d97706"
                        strokeWidth={1.1 / Math.max(0.65, stageScale)}
                      />
                      <Text
                        x={-5.5 / Math.max(0.65, stageScale)}
                        y={-4.5 / Math.max(0.65, stageScale)}
                        width={11 / Math.max(0.65, stageScale)}
                        align="center"
                        text="📌"
                        fontSize={7.5 / Math.max(0.65, stageScale)}
                      />
                    </Group>
                  )}

                  {/* Draggable/Customizable Label (transparent by default with crisp halo, or colored pill option) */}
                  {showElLabel && (() => {
                    const elLabelTheme = resolveLabelColorTheme(
                      el.labelStyle,
                      hasPoeAlert ? '#b91c1c' : '#000000',
                      hasPoeAlert ? '#dc2626' : '#334155'
                    );
                    return (
                    <Group
                      x={elEffectiveX}
                      y={elEffectiveY}
                      rotation={elIsVertical ? -90 : 0}
                      draggable={toolMode === 'select' && !isPlanLocked}
                      onClick={(e) => {
                        if (toolMode === 'select') {
                          e.cancelBubble = true;
                          if (isCtrlOrCmdEvent(e.evt)) {
                            toggleItemSelection('element', el.id);
                          } else {
                            setSelectedElement(el.id);
                          }
                        }
                      }}
                      onMouseEnter={(e) => {
                        if (toolMode !== 'select') return;
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = 'move';
                      }}
                      onMouseLeave={(e) => {
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = '';
                      }}
                      onDragStart={(e) => {
                        e.cancelBubble = true;
                        setSelectedElement(el.id);
                        labelDragStartRef.current = {
                          kind: 'element',
                          id: el.id,
                          offsetX: elLabelOffsetX,
                          offsetY: elLabelOffsetY,
                        };
                      }}
                      onDragMove={(e) => {
                        e.cancelBubble = true;
                      }}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        updateElement(
                          el.id,
                          {
                            labelStyle: {
                              ...el.labelStyle,
                              offsetX: Math.round(e.target.x()),
                              offsetY: Math.round(e.target.y() - pillBaseCenterY),
                            },
                          },
                          true
                        );
                        labelDragStartRef.current = null;
                      }}
                    >
                      <Rect
                        x={-pillWidth / 2}
                        y={-pillHeight / 2}
                        width={pillWidth}
                        height={pillHeight}
                        cornerRadius={elCornerR}
                        fill={
                          elLabelTheme.isTransparent
                            ? 'rgba(255,255,255,0.001)'
                            : elLabelTheme.fillColor
                        }
                        stroke={
                          hasPoeAlert
                            ? '#dc2626'
                            : isSelected
                            ? '#0284c7'
                            : elLabelTheme.isTransparent
                            ? undefined
                            : elLabelTheme.borderColor
                        }
                        strokeWidth={isSelected ? 1.2 : 0.85}
                        dash={elLabelTheme.isTransparent && (isSelected || hasPoeAlert) ? [3, 3] : undefined}
                      />
                      <Text
                        x={-pillWidth / 2 + elTextInsetX}
                        y={-pillHeight / 2}
                        width={Math.max(6, pillWidth - elTextInsetX * 2)}
                        height={pillHeight}
                        align="center"
                        verticalAlign="middle"
                        lineHeight={elLineHeight}
                        text={el.name}
                        fontSize={elFontSize}
                        fontFamily={elFontFamily}
                        fontStyle="bold"
                        fill={hasPoeAlert && !el.labelStyle?.textColor ? '#b91c1c' : elLabelTheme.textColor}
                        stroke={elLabelTheme.isTransparent ? '#ffffff' : undefined}
                        strokeWidth={elLabelTheme.isTransparent ? elHaloW : 0}
                        lineJoin="round"
                        fillAfterStrokeEnabled={elLabelTheme.isTransparent}
                      />
                    </Group>
                    );
                  })()}
                </Group>
              );
            })}

            {/* Free Engineering Texts, Callouts & Notes on this Stratum */}
            {(activeSite.annotations ?? [])
              .filter((ann) => resolveElementRoomElevationLevel(ann, activeSite.rooms) === stratumLevel)
              .map((ann) => {
              const isSelected =
                ann.id === selectedAnnotationId || selectedAnnotationIds.includes(ann.id);
              const annW = Math.max(40, ann.width);
              const annH = Math.max(24, ann.height);
              const fontFamily = ann.fontFamily ?? DEFAULT_CANVAS_FONT;
              const fontSize = ann.fontSize ?? (ann.kind === 'text' ? 14 : 11);
              const annLineHeight = normalizeTextLineHeight(
                ann.lineHeight,
                DEFAULT_ANNOTATION_LINE_HEIGHT
              );
              const isVertical = ann.orientation === 'vertical';
              const textColor = ann.textColor ?? '#000000';
              const fillColor =
                ann.fillColor ??
                (ann.kind === 'note' ? '#fffbeb' : ann.kind === 'callout' ? '#f0f9ff' : 'transparent');
              const borderColor =
                ann.borderColor ??
                (ann.kind === 'note' ? '#d97706' : ann.kind === 'callout' ? '#0369a1' : '#0284c7');
              const headerH =
                ann.kind === 'note' ? 26 : ann.kind === 'callout' && ann.title ? 22 : 0;
              const bodyPadTop = headerH > 0 ? 6 : 4;
              const bodyPadBottom = 6;
              const bodyW = Math.max(24, annW - 16);
              const bodyH = Math.max(16, annH - headerH - bodyPadTop - bodyPadBottom);
              const bodyTopY = -annH / 2 + headerH + bodyPadTop;
              const bodyCenterY = bodyTopY + bodyH / 2;

              return (
                <Group
                  key={ann.id}
                  x={ann.x}
                  y={ann.y}
                  rotation={ann.rotationDeg ?? 0}
                  draggable={toolMode === 'select' && !ann.positionLocked && !isPlanLocked}
                  dragDistance={5}
                  onClick={(e) => {
                    if (toolMode === 'select') {
                      e.cancelBubble = true;
                      if (isCtrlOrCmdEvent(e.evt)) {
                        toggleItemSelection('annotation', ann.id);
                      } else {
                        setSelectedAnnotation(ann.id);
                      }
                    }
                  }}
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) {
                      stage.container().style.cursor =
                        toolMode === 'select'
                          ? ann.positionLocked
                            ? 'default'
                            : 'move'
                          : 'crosshair';
                    }
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = '';
                  }}
                  onDragStart={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (ann.positionLocked) return;
                    if (isSelected && isMultiSelectActive) {
                      multiDragRef.current = {
                        anchorKind: 'annotation',
                        anchorId: ann.id,
                        startX: ann.x,
                        startY: ann.y,
                        lastX: ann.x,
                        lastY: ann.y,
                        roomMemberships: collectSelectedRoomMemberships(),
                      };
                      annotationDragStartRef.current = null;
                      return;
                    }
                    annotationDragStartRef.current = { id: ann.id, x: ann.x, y: ann.y };
                  }}
                  onDragMove={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (ann.positionLocked) {
                      e.target.x(ann.x);
                      e.target.y(ann.y);
                      return;
                    }
                    const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                    e.target.x(snapped.x);
                    e.target.y(snapped.y);
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'annotation' && md.anchorId === ann.id) {
                      const stepDx = snapped.x - md.lastX;
                      const stepDy = snapped.y - md.lastY;
                      if (Math.abs(stepDx) > 0.01 || Math.abs(stepDy) > 0.01) {
                        md.lastX = snapped.x;
                        md.lastY = snapped.y;
                        moveSelectedItems(stepDx, stepDy, false, md.roomMemberships);
                      }
                      return;
                    }
                    updateAnnotation(ann.id, { x: snapped.x, y: snapped.y }, false);
                  }}
                  onDragEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    e.cancelBubble = true;
                    if (ann.positionLocked) {
                      e.target.x(ann.x);
                      e.target.y(ann.y);
                      annotationDragStartRef.current = null;
                      return;
                    }
                    const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                    e.target.x(snapped.x);
                    e.target.y(snapped.y);
                    const md = multiDragRef.current;
                    if (md && md.anchorKind === 'annotation' && md.anchorId === ann.id) {
                      const finalStepDx = snapped.x - md.lastX;
                      const finalStepDy = snapped.y - md.lastY;
                      if (Math.abs(finalStepDx) > 0.01 || Math.abs(finalStepDy) > 0.01) {
                        moveSelectedItems(finalStepDx, finalStepDy, false, md.roomMemberships);
                      }
                      commitMultiSelectionMove(
                        snapped.x - md.startX,
                        snapped.y - md.startY,
                        md.roomMemberships
                      );
                      multiDragRef.current = null;
                      return;
                    }
                    const start = annotationDragStartRef.current;
                    if (start && start.id === ann.id) {
                      commitAnnotationGeometry(
                        ann.id,
                        { x: start.x, y: start.y, width: ann.width, height: ann.height },
                        { x: snapped.x, y: snapped.y, width: ann.width, height: ann.height }
                      );
                    }
                    annotationDragStartRef.current = null;
                  }}
                >
                  {ann.kind === 'text' ? (
                    <Rect
                      x={-annW / 2}
                      y={-annH / 2}
                      width={annW}
                      height={annH}
                      cornerRadius={6}
                      fill={fillColor === 'transparent' ? 'rgba(255,255,255,0.01)' : fillColor}
                      stroke={
                        isSelected
                          ? '#0284c7'
                          : fillColor !== 'transparent'
                          ? borderColor
                          : undefined
                      }
                      strokeWidth={isSelected ? 1.8 : 1}
                      dash={isSelected ? [5, 3] : undefined}
                    />
                  ) : (
                    <Rect
                      x={-annW / 2}
                      y={-annH / 2}
                      width={annW}
                      height={annH}
                      cornerRadius={ann.kind === 'callout' ? 8 : 6}
                      fill={fillColor === 'transparent' ? '#ffffff' : fillColor}
                      stroke={isSelected ? '#0284c7' : borderColor}
                      strokeWidth={isSelected ? 2.2 : 1.6}
                      shadowColor="rgba(15,23,42,0.12)"
                      shadowBlur={ann.kind === 'note' ? 8 : 5}
                      shadowOffsetY={2}
                    />
                  )}

                  {ann.kind === 'callout' &&
                    renderCalloutTail(
                      ann.calloutTailDir ?? 'bottom',
                      annW,
                      annH,
                      fillColor === 'transparent' ? '#ffffff' : fillColor,
                      isSelected ? '#0284c7' : borderColor
                    )}

                  {ann.kind === 'note' && (
                    <Rect
                      x={-annW / 2}
                      y={-annH / 2}
                      width={annW}
                      height={headerH}
                      cornerRadius={[6, 6, 0, 0]}
                      fill={borderColor}
                      opacity={0.18}
                      listening={false}
                    />
                  )}

                  {headerH > 0 && (ann.title || ann.kind === 'note') && (
                    <Text
                      x={-annW / 2 + 8}
                      y={-annH / 2 + 2}
                      width={annW - 16}
                      height={headerH - 4}
                      verticalAlign="middle"
                      lineHeight={1.35}
                      text={ann.title || 'ملاحظة'}
                      fontSize={10.5}
                      fontFamily={fontFamily}
                      fontStyle="bold"
                      fill={borderColor}
                      align="right"
                      wrap="none"
                      ellipsis
                      listening={false}
                    />
                  )}

                  {isVertical ? (
                    <Text
                      x={0}
                      y={bodyCenterY}
                      offsetX={bodyH / 2}
                      offsetY={bodyW / 2}
                      width={bodyH}
                      height={bodyW}
                      rotation={-90}
                      align="center"
                      verticalAlign="middle"
                      wrap="word"
                      lineHeight={annLineHeight}
                      padding={2}
                      text={ann.text}
                      fontSize={fontSize}
                      fontFamily={fontFamily}
                      fontStyle={ann.kind === 'text' ? 'bold' : 'normal'}
                      fill={textColor}
                      listening={false}
                    />
                  ) : (
                    <Text
                      x={-bodyW / 2}
                      y={bodyTopY}
                      width={bodyW}
                      height={bodyH}
                      align="center"
                      verticalAlign="middle"
                      wrap="word"
                      lineHeight={annLineHeight}
                      padding={2}
                      text={ann.text}
                      fontSize={fontSize}
                      fontFamily={fontFamily}
                      fontStyle={ann.kind === 'text' ? 'bold' : 'normal'}
                      fill={textColor}
                      listening={false}
                    />
                  )}
                </Group>
              );
            })}
          </Layer>
          ))}

          {/* LAYER 6: Interactive Gizmos & Active Drawing Previews */}
          <Layer name="export-hide-layer">
            {/* Selected Cable Interactive Path Editor (Drag Waypoints + Insert Midpoint Handles) */}
            {!isPlanLocked && selectedCable && (() => {
              const fullPts = getCableFullPoints(
                selectedCable,
                activeSite.elements,
                activeSite,
                sites,
                subFacilities
              );
              if (fullPts.length < 2) return null;

              const segmentMidpoints: { insertIndex: number; x: number; y: number }[] = [];
              for (let i = 0; i < fullPts.length - 1; i += 1) {
                segmentMidpoints.push({
                  insertIndex: i,
                  x: (fullPts[i].x + fullPts[i + 1].x) / 2,
                  y: (fullPts[i].y + fullPts[i + 1].y) / 2,
                });
              }

              return (
                <Group>
                  {/* Midpoint (+) handles to bend any segment into a new corner */}
                  {segmentMidpoints.map((mid) => (
                    <Group
                      key={`mid-${selectedCable.id}-${mid.insertIndex}`}
                      x={mid.x}
                      y={mid.y}
                      onClick={(e) => {
                        e.cancelBubble = true;
                        insertCableWaypoint(
                          selectedCable.id,
                          mid.insertIndex,
                          snapPoint({ x: mid.x, y: mid.y })
                        );
                      }}
                    >
                      <Circle
                        radius={6}
                        fill="#ffffff"
                        stroke="#0284c7"
                        strokeWidth={1.5}
                      />
                      <Text
                        x={-6}
                        y={-5.5}
                        width={12}
                        align="center"
                        text="+"
                        fontSize={11}
                        fontStyle="bold"
                        fill="#0284c7"
                      />
                    </Group>
                  ))}

                  {/* Draggable Waypoint Handles (drag to reroute, double-click to remove) */}
                  {selectedCable.waypoints.map((wp, idx) => (
                    <Circle
                      key={`edit-wp-${selectedCable.id}-${idx}`}
                      x={wp.x}
                      y={wp.y}
                      radius={7.5}
                      fill="#0284c7"
                      stroke="#ffffff"
                      strokeWidth={2}
                      draggable
                      onDragStart={() => {
                        cableWaypointsStartRef.current = {
                          id: selectedCable.id,
                          waypoints: structuredClone(selectedCable.waypoints),
                        };
                      }}
                      onDragMove={(e) => {
                        const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                        e.target.x(snapped.x);
                        e.target.y(snapped.y);
                        const next = selectedCable.waypoints.map((p, i) =>
                          i === idx ? snapped : p
                        );
                        updateCableWaypoints(selectedCable.id, next, false);
                      }}
                      onDragEnd={(e) => {
                        const snapped = snapPoint({ x: e.target.x(), y: e.target.y() });
                        e.target.x(snapped.x);
                        e.target.y(snapped.y);
                        const start = cableWaypointsStartRef.current;
                        if (start && start.id === selectedCable.id) {
                          const next = start.waypoints.map((p, i) =>
                            i === idx ? snapped : p
                          );
                          commitCableWaypoints(selectedCable.id, start.waypoints, next);
                        }
                        cableWaypointsStartRef.current = null;
                      }}
                      onDblClick={(e) => {
                        e.cancelBubble = true;
                        removeCableWaypoint(selectedCable.id, idx);
                      }}
                    />
                  ))}
                </Group>
              );
            })()}

            {/* Selected Wall Draggable Endpoint Handles */}
            {!isPlanLocked && selectedWall && (
              <Group>
                {([
                  { key: 'start', x: selectedWall.x1, y: selectedWall.y1 },
                  { key: 'end', x: selectedWall.x2, y: selectedWall.y2 },
                ] as const).map((end) => (
                  <Circle
                    key={`wall-end-${selectedWall.id}-${end.key}`}
                    x={end.x}
                    y={end.y}
                    radius={7.5}
                    fill="#0369a1"
                    stroke="#ffffff"
                    strokeWidth={2}
                    draggable
                    onDragStart={() => {
                      wallEndpointsStartRef.current = {
                        id: selectedWall.id,
                        x1: selectedWall.x1,
                        y1: selectedWall.y1,
                        x2: selectedWall.x2,
                        y2: selectedWall.y2,
                      };
                    }}
                    onDragMove={(e) => {
                      const anchorPt =
                        end.key === 'start'
                          ? { x: selectedWall.x2, y: selectedWall.y2 }
                          : { x: selectedWall.x1, y: selectedWall.y1 };
                      const snapRes = snapWallPointToArchitecture(
                        { x: e.target.x(), y: e.target.y() },
                        {
                          rooms: activeSite.rooms,
                          walls: activeSite.walls,
                          buildingFootprint: activeSite.buildingFootprint,
                          startPoint: anchorPt,
                          orthoSnap: true,
                          archSnap: true,
                          shiftLock: Boolean(e.evt?.shiftKey),
                          gridSize: snapEnabled ? 10 : null,
                          excludeWallId: selectedWall.id,
                        }
                      );
                      const snapped = snapRes.point;
                      e.target.x(snapped.x);
                      e.target.y(snapped.y);
                      updateWallEndpoints(
                        selectedWall.id,
                        end.key === 'start'
                          ? { x1: snapped.x, y1: snapped.y }
                          : { x2: snapped.x, y2: snapped.y },
                        false
                      );
                    }}
                    onDragEnd={(e) => {
                      const anchorPt =
                        end.key === 'start'
                          ? { x: selectedWall.x2, y: selectedWall.y2 }
                          : { x: selectedWall.x1, y: selectedWall.y1 };
                      const snapRes = snapWallPointToArchitecture(
                        { x: e.target.x(), y: e.target.y() },
                        {
                          rooms: activeSite.rooms,
                          walls: activeSite.walls,
                          buildingFootprint: activeSite.buildingFootprint,
                          startPoint: anchorPt,
                          orthoSnap: true,
                          archSnap: true,
                          shiftLock: Boolean(e.evt?.shiftKey),
                          gridSize: snapEnabled ? 10 : null,
                          excludeWallId: selectedWall.id,
                        }
                      );
                      const snapped = snapRes.point;
                      e.target.x(snapped.x);
                      e.target.y(snapped.y);
                      const start = wallEndpointsStartRef.current;
                      if (start && start.id === selectedWall.id) {
                        const next =
                          end.key === 'start'
                            ? { x1: snapped.x, y1: snapped.y, x2: start.x2, y2: start.y2 }
                            : { x1: start.x1, y1: start.y1, x2: snapped.x, y2: snapped.y };
                        commitWallEndpoints(
                          selectedWall.id,
                          { x1: start.x1, y1: start.y1, x2: start.x2, y2: start.y2 },
                          next
                        );
                      }
                      wallEndpointsStartRef.current = null;
                    }}
                  />
                ))}
              </Group>
            )}

            {/* 8-Way Resize Handles (All Directions: N, S, E, W, NW, NE, SE, SW) for Room, Element, Symbol, or Annotation */}
            {!isPlanLocked && toolMode === 'select' && (() => {
              const selRoom = selectedRoomId
                ? activeSite.rooms.find((r) => r.id === selectedRoomId)
                : undefined;
              const selElement =
                !selRoom && selectedElementId
                  ? activeSite.elements.find((el) => el.id === selectedElementId)
                  : undefined;
              const selBuildingSymbol =
                !selRoom && !selElement && selectedBuildingSymbolId
                  ? (activeSite.buildingSymbols ?? []).find(
                      (b) => b.id === selectedBuildingSymbolId
                    )
                  : undefined;
              const selAnnotation =
                !selRoom &&
                !selElement &&
                !selBuildingSymbol &&
                selectedAnnotationId
                  ? (activeSite.annotations ?? []).find((a) => a.id === selectedAnnotationId)
                  : undefined;

              const renderHandle = (
                key: string,
                hx: number,
                hy: number,
                dir: ResizeHandleDir,
                cursor: string,
                handleSize: number,
                handleStrokeWidth: number,
                onStart: () => void,
                onMove: (pt: Point) => void,
                onEnd: (pt: Point) => void
              ) => {
                const isCorner = dir.length === 2;
                const halfGrip = handleSize / 2;
                return (
                  <Rect
                    key={key}
                    x={hx - halfGrip}
                    y={hy - halfGrip}
                    width={handleSize}
                    height={handleSize}
                    cornerRadius={isCorner ? handleSize * 0.22 : halfGrip}
                    fill="#ffffff"
                    stroke="#0284c7"
                    strokeWidth={handleStrokeWidth}
                    hitStrokeWidth={10 / Math.max(0.4, stageScale)}
                    draggable
                    onMouseEnter={(e) => {
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = cursor;
                    }}
                    onMouseLeave={(e) => {
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = '';
                    }}
                    onDragStart={(e) => {
                      e.cancelBubble = true;
                      onStart();
                    }}
                    onDragMove={(e) => {
                      e.cancelBubble = true;
                      const stage = e.target.getStage();
                      const rawPt = stage?.getRelativePointerPosition() ?? { x: hx, y: hy };
                      const snapped = snapPoint(rawPt);
                      onMove(snapped);
                    }}
                    onDragEnd={(e) => {
                      e.cancelBubble = true;
                      const stage = e.target.getStage();
                      const rawPt = stage?.getRelativePointerPosition() ?? { x: hx, y: hy };
                      const snapped = snapPoint(rawPt);
                      onEnd(snapped);
                      resizeStartRef.current = null;
                    }}
                  />
                );
              };

              const renderRotationHandle = (
                key: string,
                center: Point,
                boxHeight: number,
                currentDeg: number,
                handleSize: number,
                handleStrokeWidth: number,
                frameStrokeWidth: number,
                onRotateStart: () => void,
                onRotateMove: (nextDeg: number) => void,
                onRotateEnd: (nextDeg: number) => void
              ) => {
                const safeZoom = Math.max(0.4, stageScale);
                const stemGap = Math.max(15 / safeZoom, handleSize * 2.5);
                const rotGeom = getRotationHandlePoint(center, boxHeight, currentDeg, stemGap);
                const knobRadius = Math.max(handleSize * 0.72, 4.2 / safeZoom);
                return (
                  <Group key={key}>
                    <Line
                      points={[rotGeom.topX, rotGeom.topY, rotGeom.knobX, rotGeom.knobY]}
                      stroke="#0284c7"
                      strokeWidth={frameStrokeWidth}
                      listening={false}
                    />
                    <Group
                      x={rotGeom.knobX}
                      y={rotGeom.knobY}
                      draggable
                      onMouseEnter={(e) => {
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = 'grab';
                      }}
                      onMouseLeave={(e) => {
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = '';
                      }}
                      onDragStart={(e) => {
                        e.cancelBubble = true;
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = 'grabbing';
                        onRotateStart();
                        setActiveRotateHud({
                          x: rotGeom.knobX,
                          y: rotGeom.knobY,
                          deg: Math.round(((currentDeg % 360) + 360) % 360),
                        });
                      }}
                      onDragMove={(e) => {
                        e.cancelBubble = true;
                        const stage = e.target.getStage();
                        const rawPt = stage?.getRelativePointerPosition() ?? {
                          x: rotGeom.knobX,
                          y: rotGeom.knobY,
                        };
                        const snapStep = e.evt?.shiftKey ? 15 : 0;
                        const nextDeg = computeRotationDegFromPointer(center, rawPt, snapStep);
                        const nextGeom = getRotationHandlePoint(center, boxHeight, nextDeg, stemGap);
                        e.target.x(nextGeom.knobX);
                        e.target.y(nextGeom.knobY);
                        setActiveRotateHud({ x: nextGeom.knobX, y: nextGeom.knobY, deg: nextDeg });
                        onRotateMove(nextDeg);
                      }}
                      onDragEnd={(e) => {
                        e.cancelBubble = true;
                        const stage = e.target.getStage();
                        if (stage) stage.container().style.cursor = '';
                        const rawPt = stage?.getRelativePointerPosition() ?? {
                          x: rotGeom.knobX,
                          y: rotGeom.knobY,
                        };
                        const snapStep = e.evt?.shiftKey ? 15 : 0;
                        const finalDeg = computeRotationDegFromPointer(center, rawPt, snapStep);
                        const finalGeom = getRotationHandlePoint(center, boxHeight, finalDeg, stemGap);
                        e.target.x(finalGeom.knobX);
                        e.target.y(finalGeom.knobY);
                        setActiveRotateHud(null);
                        onRotateEnd(finalDeg);
                        rotateStartRef.current = null;
                      }}
                    >
                      <Circle
                        radius={knobRadius}
                        fill="#ffffff"
                        stroke="#0284c7"
                        strokeWidth={handleStrokeWidth * 1.25}
                        hitStrokeWidth={12 / safeZoom}
                      />
                      <Arc
                        innerRadius={knobRadius * 0.42}
                        outerRadius={knobRadius * 0.65}
                        angle={250}
                        rotation={-35}
                        fill="#0284c7"
                        listening={false}
                      />
                    </Group>
                  </Group>
                );
              };

              if (selRoom) {
                const metrics = getResizeHandleMetrics(stageScale, selRoom.width, selRoom.height);
                const minRoomDimPx = Math.max(10, Math.round(activeSite.pixelsPerMeter * 1));
                const safeZoom = Math.max(0.4, stageScale);
                const hasMergedPolygon = Boolean(
                  selRoom.outlinePoints && selRoom.outlinePoints.length >= 3
                );

                // When manually entered dimensions are pinned/locked, hide resize handles so accidental drags never alter the area!
                if (selRoom.dimensionsLocked) {
                  return (
                    <Group listening={false}>
                      {hasMergedPolygon && selRoom.outlinePoints ? (
                        <Line
                          points={selRoom.outlinePoints.flatMap((pt) => [
                            selRoom.x + pt.x,
                            selRoom.y + pt.y,
                          ])}
                          closed
                          stroke="#d97706"
                          strokeWidth={2 / safeZoom}
                          dash={[6 / safeZoom, 3 / safeZoom]}
                        />
                      ) : (
                        <Rect
                          x={selRoom.x}
                          y={selRoom.y}
                          width={selRoom.width}
                          height={selRoom.height}
                          stroke="#d97706"
                          strokeWidth={2 / safeZoom}
                          dash={[6 / safeZoom, 3 / safeZoom]}
                        />
                      )}
                    </Group>
                  );
                }

                // For merged L/U/T/custom polygon rooms, render handles strictly ON the actual polygon
                // edges & vertices (never floating in empty bounding-box corners!)
                if (hasMergedPolygon && selRoom.outlinePoints) {
                  const polyHandles = getPolygonRoomHandles({
                    x: selRoom.x,
                    y: selRoom.y,
                    width: selRoom.width,
                    height: selRoom.height,
                    outlinePoints: selRoom.outlinePoints,
                  });
                  const vertexRadius = Math.max(4, metrics.size * 0.52);
                  return (
                    <Group>
                      {/* Exact merged-shape dashed selection perimeter */}
                      <Line
                        points={selRoom.outlinePoints.flatMap((pt) => [
                          selRoom.x + pt.x,
                          selRoom.y + pt.y,
                        ])}
                        closed
                        stroke="#0284c7"
                        strokeWidth={1.4 / safeZoom}
                        dash={[5 / safeZoom, 3 / safeZoom]}
                        listening={false}
                      />
                      {polyHandles.map((ph) => {
                        const startCapture = () => {
                          resizeStartRef.current = {
                            kind: 'room',
                            id: selRoom.id,
                            dir: 'se',
                            x: selRoom.x,
                            y: selRoom.y,
                            width: selRoom.width,
                            height: selRoom.height,
                            rotationDeg: 0,
                            scale: 1,
                            outlinePoints: selRoom.outlinePoints
                              ? selRoom.outlinePoints.map((p) => ({ ...p }))
                              : undefined,
                          };
                        };
                        const applyDrag = (pt: Point, commit: boolean) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selRoom.id || !s.outlinePoints) return;
                          const next =
                            ph.kind === 'edge'
                              ? computePolygonEdgeDrag(
                                  {
                                    x: s.x,
                                    y: s.y,
                                    width: s.width,
                                    height: s.height,
                                    outlinePoints: s.outlinePoints,
                                  },
                                  ph.index,
                                  pt,
                                  minRoomDimPx
                                )
                              : computePolygonVertexDrag(
                                  {
                                    x: s.x,
                                    y: s.y,
                                    width: s.width,
                                    height: s.height,
                                    outlinePoints: s.outlinePoints,
                                  },
                                  ph.index,
                                  pt,
                                  minRoomDimPx
                                );
                          if (commit) {
                            commitRoomGeometry(
                              selRoom.id,
                              {
                                x: s.x,
                                y: s.y,
                                width: s.width,
                                height: s.height,
                                outlinePoints: s.outlinePoints,
                              },
                              next
                            );
                          } else {
                            updateRoom(selRoom.id, next, false);
                          }
                        };

                        if (ph.kind === 'vertex') {
                          return (
                            <Circle
                              key={`room-poly-${selRoom.id}-${ph.id}`}
                              x={ph.x}
                              y={ph.y}
                              radius={vertexRadius}
                              fill="#ffffff"
                              stroke="#4f46e5"
                              strokeWidth={metrics.strokeWidth * 1.15}
                              hitStrokeWidth={12 / safeZoom}
                              draggable
                              onMouseEnter={(e) => {
                                const stage = e.target.getStage();
                                if (stage) stage.container().style.cursor = ph.cursor;
                              }}
                              onMouseLeave={(e) => {
                                const stage = e.target.getStage();
                                if (stage) stage.container().style.cursor = '';
                              }}
                              onDragStart={(e) => {
                                e.cancelBubble = true;
                                startCapture();
                              }}
                              onDragMove={(e) => {
                                e.cancelBubble = true;
                                const pt = snapPoint({ x: e.target.x(), y: e.target.y() });
                                e.target.x(pt.x);
                                e.target.y(pt.y);
                                applyDrag(pt, false);
                              }}
                              onDragEnd={(e) => {
                                e.cancelBubble = true;
                                const pt = snapPoint({ x: e.target.x(), y: e.target.y() });
                                e.target.x(pt.x);
                                e.target.y(pt.y);
                                applyDrag(pt, true);
                                resizeStartRef.current = null;
                              }}
                            />
                          );
                        }

                        return renderHandle(
                          `room-poly-${selRoom.id}-${ph.id}`,
                          ph.x,
                          ph.y,
                          ph.orientation === 'horizontal' ? 'n' : 'e',
                          ph.cursor,
                          metrics.size,
                          metrics.strokeWidth,
                          startCapture,
                          (pt) => applyDrag(pt, false),
                          (pt) => applyDrag(pt, true)
                        );
                      })}
                    </Group>
                  );
                }

                const handles = getRectResizeHandles({
                  x: selRoom.x,
                  y: selRoom.y,
                  width: selRoom.width,
                  height: selRoom.height,
                });
                return (
                  <Group>
                    {handles.map((h) =>
                      renderHandle(
                        `room-h-${selRoom.id}-${h.dir}`,
                        h.x,
                        h.y,
                        h.dir,
                        h.cursor,
                        metrics.size,
                        metrics.strokeWidth,
                        () => {
                          resizeStartRef.current = {
                            kind: 'room',
                            id: selRoom.id,
                            dir: h.dir,
                            x: selRoom.x,
                            y: selRoom.y,
                            width: selRoom.width,
                            height: selRoom.height,
                            rotationDeg: 0,
                            scale: 1,
                            outlinePoints: selRoom.outlinePoints,
                          };
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selRoom.id) return;
                          const next = computeResizedBox(
                            { x: s.x, y: s.y, width: s.width, height: s.height },
                            h.dir,
                            pt,
                            minRoomDimPx,
                            minRoomDimPx
                          );
                          const scaledOutline = scaleRoomOutlinePoints(
                            s.outlinePoints,
                            s.width,
                            s.height,
                            next.width,
                            next.height
                          );
                          updateRoom(
                            selRoom.id,
                            scaledOutline ? { ...next, outlinePoints: scaledOutline } : next,
                            false
                          );
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selRoom.id) return;
                          const next = computeResizedBox(
                            { x: s.x, y: s.y, width: s.width, height: s.height },
                            h.dir,
                            pt,
                            minRoomDimPx,
                            minRoomDimPx
                          );
                          const scaledOutline = scaleRoomOutlinePoints(
                            s.outlinePoints,
                            s.width,
                            s.height,
                            next.width,
                            next.height
                          );
                          commitRoomGeometry(
                            selRoom.id,
                            {
                              x: s.x,
                              y: s.y,
                              width: s.width,
                              height: s.height,
                              ...(s.outlinePoints ? { outlinePoints: s.outlinePoints } : {}),
                            },
                            {
                              ...next,
                              ...(scaledOutline ? { outlinePoints: scaledOutline } : {}),
                            }
                          );
                        }
                      )
                    )}
                  </Group>
                );
              }

              if (selElement) {
                const displayMode = resolveElementDisplayMode({
                  scale: selElement.scale,
                  stageScale,
                  isSelected: true,
                  elementType: selElement.type,
                });
                const elScale = displayMode.scale;
                const elRotDeg = selElement.rotationDeg ?? 0;
                const pad = 4 / Math.max(0.4, stageScale);
                const boxHalfW = Math.max(24 * displayMode.visualScale, 11) + pad;
                const boxHalfH = Math.max(24 * displayMode.visualScale, 11) + pad;
                const metrics = getResizeHandleMetrics(stageScale, boxHalfW * 2, boxHalfH * 2);
                const allHandles = getCenterBoxResizeHandles({
                  x: selElement.x,
                  y: selElement.y,
                  width: boxHalfW * 2,
                  height: boxHalfH * 2,
                  rotationDeg: elRotDeg,
                });
                const handles = metrics.filterCornersOnly
                  ? allHandles.filter((h) => h.dir.length === 2)
                  : allHandles;
                return (
                  <Group>
                    <Rect
                      x={selElement.x}
                      y={selElement.y}
                      offsetX={boxHalfW}
                      offsetY={boxHalfH}
                      width={boxHalfW * 2}
                      height={boxHalfH * 2}
                      rotation={elRotDeg}
                      stroke="#0284c7"
                      strokeWidth={metrics.frameStrokeWidth}
                      dash={metrics.dash}
                      listening={false}
                    />
                    {handles.map((h) =>
                      renderHandle(
                        `el-h-${selElement.id}-${h.dir}`,
                        h.x,
                        h.y,
                        h.dir,
                        h.cursor,
                        metrics.size,
                        metrics.strokeWidth,
                        () => {
                          resizeStartRef.current = {
                            kind: 'element',
                            id: selElement.id,
                            dir: h.dir,
                            x: selElement.x,
                            y: selElement.y,
                            width: boxHalfW * 2,
                            height: boxHalfH * 2,
                            rotationDeg: elRotDeg,
                            scale: elScale,
                          };
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selElement.id) return;
                          const nextScale = computeElementScaleFromHandle(
                            { x: s.x, y: s.y },
                            h.dir,
                            pt,
                            24,
                            s.rotationDeg
                          );
                          updateElement(selElement.id, { scale: nextScale }, false);
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selElement.id) return;
                          const nextScale = computeElementScaleFromHandle(
                            { x: s.x, y: s.y },
                            h.dir,
                            pt,
                            24,
                            s.rotationDeg
                          );
                          commitElementGeometry(
                            selElement.id,
                            { x: s.x, y: s.y, scale: s.scale, rotationDeg: s.rotationDeg },
                            { x: s.x, y: s.y, scale: nextScale, rotationDeg: s.rotationDeg }
                          );
                        }
                      )
                    )}
                    {renderRotationHandle(
                      `el-rot-${selElement.id}`,
                      { x: selElement.x, y: selElement.y },
                      boxHalfH * 2,
                      elRotDeg,
                      metrics.size,
                      metrics.strokeWidth,
                      metrics.frameStrokeWidth,
                      () => {
                        rotateStartRef.current = {
                          kind: 'element',
                          id: selElement.id,
                          startDeg: elRotDeg,
                        };
                      },
                      (nextDeg) => updateElement(selElement.id, { rotationDeg: nextDeg }, false),
                      (finalDeg) => {
                        const s = rotateStartRef.current;
                        const prevDeg = s && s.id === selElement.id ? s.startDeg : elRotDeg;
                        commitElementGeometry(
                          selElement.id,
                          { x: selElement.x, y: selElement.y, scale: elScale, rotationDeg: prevDeg },
                          { x: selElement.x, y: selElement.y, scale: elScale, rotationDeg: finalDeg }
                        );
                      }
                    )}
                  </Group>
                );
              }

              if (selBuildingSymbol) {
                const symW = Math.max(18, selBuildingSymbol.width);
                const symH = Math.max(14, selBuildingSymbol.height);
                const pad = 4 / Math.max(0.4, stageScale);
                const metrics = getResizeHandleMetrics(stageScale, symW + pad * 2, symH + pad * 2);
                const allHandles = getCenterBoxResizeHandles({
                  x: selBuildingSymbol.x,
                  y: selBuildingSymbol.y,
                  width: symW + pad * 2,
                  height: symH + pad * 2,
                  rotationDeg: selBuildingSymbol.rotationDeg,
                });
                const handles = metrics.filterCornersOnly
                  ? allHandles.filter((h) => h.dir.length === 2)
                  : allHandles;
                return (
                  <Group>
                    {!selBuildingSymbol.positionLocked &&
                      handles.map((h) =>
                      renderHandle(
                        `bsym-h-${selBuildingSymbol.id}-${h.dir}`,
                        h.x,
                        h.y,
                        h.dir,
                        h.cursor,
                        metrics.size,
                        metrics.strokeWidth,
                        () => {
                          resizeStartRef.current = {
                            kind: 'building',
                            id: selBuildingSymbol.id,
                            dir: h.dir,
                            x: selBuildingSymbol.x,
                            y: selBuildingSymbol.y,
                            width: symW,
                            height: symH,
                            rotationDeg: selBuildingSymbol.rotationDeg,
                            scale: 1,
                          };
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selBuildingSymbol.id) return;
                          const next = computeResizedCenterBox(
                            {
                              x: s.x,
                              y: s.y,
                              width: s.width,
                              height: s.height,
                              rotationDeg: s.rotationDeg,
                            },
                            h.dir,
                            pt,
                            18,
                            14
                          );
                          updateBuildingSymbol(selBuildingSymbol.id, next, false);
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selBuildingSymbol.id) return;
                          const next = computeResizedCenterBox(
                            {
                              x: s.x,
                              y: s.y,
                              width: s.width,
                              height: s.height,
                              rotationDeg: s.rotationDeg,
                            },
                            h.dir,
                            pt,
                            18,
                            14
                          );
                          commitBuildingSymbolGeometry(
                            selBuildingSymbol.id,
                            { x: s.x, y: s.y, width: s.width, height: s.height },
                            next
                          );
                        }
                      )
                    )}
                    {renderRotationHandle(
                      `bsym-rot-${selBuildingSymbol.id}`,
                      { x: selBuildingSymbol.x, y: selBuildingSymbol.y },
                      symH + pad * 2,
                      selBuildingSymbol.rotationDeg ?? 0,
                      metrics.size,
                      metrics.strokeWidth,
                      metrics.frameStrokeWidth,
                      () => {
                        rotateStartRef.current = {
                          kind: 'building',
                          id: selBuildingSymbol.id,
                          startDeg: selBuildingSymbol.rotationDeg ?? 0,
                        };
                      },
                      (nextDeg) =>
                        updateBuildingSymbol(selBuildingSymbol.id, { rotationDeg: nextDeg }, false),
                      (finalDeg) => {
                        const s = rotateStartRef.current;
                        const prevDeg =
                          s && s.id === selBuildingSymbol.id
                            ? s.startDeg
                            : selBuildingSymbol.rotationDeg ?? 0;
                        commitBuildingSymbolGeometry(
                          selBuildingSymbol.id,
                          {
                            x: selBuildingSymbol.x,
                            y: selBuildingSymbol.y,
                            width: selBuildingSymbol.width,
                            height: selBuildingSymbol.height,
                            rotationDeg: prevDeg,
                          },
                          {
                            x: selBuildingSymbol.x,
                            y: selBuildingSymbol.y,
                            width: selBuildingSymbol.width,
                            height: selBuildingSymbol.height,
                            rotationDeg: finalDeg,
                          }
                        );
                      }
                    )}
                  </Group>
                );
              }

              if (selAnnotation) {
                const annW = Math.max(40, selAnnotation.width);
                const annH = Math.max(24, selAnnotation.height);
                const annRotDeg = selAnnotation.rotationDeg ?? 0;
                const metrics = getResizeHandleMetrics(stageScale, annW, annH);
                const allHandles = getCenterBoxResizeHandles({
                  x: selAnnotation.x,
                  y: selAnnotation.y,
                  width: annW,
                  height: annH,
                  rotationDeg: annRotDeg,
                });
                const handles = metrics.filterCornersOnly
                  ? allHandles.filter((h) => h.dir.length === 2)
                  : allHandles;
                return (
                  <Group>
                    {!selAnnotation.positionLocked &&
                      handles.map((h) =>
                      renderHandle(
                        `ann-h-${selAnnotation.id}-${h.dir}`,
                        h.x,
                        h.y,
                        h.dir,
                        h.cursor,
                        metrics.size,
                        metrics.strokeWidth,
                        () => {
                          resizeStartRef.current = {
                            kind: 'annotation',
                            id: selAnnotation.id,
                            dir: h.dir,
                            x: selAnnotation.x,
                            y: selAnnotation.y,
                            width: annW,
                            height: annH,
                            rotationDeg: annRotDeg,
                            scale: 1,
                          };
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selAnnotation.id) return;
                          const next = computeResizedCenterBox(
                            {
                              x: s.x,
                              y: s.y,
                              width: s.width,
                              height: s.height,
                              rotationDeg: s.rotationDeg,
                            },
                            h.dir,
                            pt,
                            40,
                            24
                          );
                          updateAnnotation(selAnnotation.id, next, false);
                        },
                        (pt) => {
                          const s = resizeStartRef.current;
                          if (!s || s.id !== selAnnotation.id) return;
                          const next = computeResizedCenterBox(
                            {
                              x: s.x,
                              y: s.y,
                              width: s.width,
                              height: s.height,
                              rotationDeg: s.rotationDeg,
                            },
                            h.dir,
                            pt,
                            40,
                            24
                          );
                          commitAnnotationGeometry(
                            selAnnotation.id,
                            { x: s.x, y: s.y, width: s.width, height: s.height },
                            next
                          );
                        }
                      )
                    )}
                    {renderRotationHandle(
                      `ann-rot-${selAnnotation.id}`,
                      { x: selAnnotation.x, y: selAnnotation.y },
                      annH,
                      annRotDeg,
                      metrics.size,
                      metrics.strokeWidth,
                      metrics.frameStrokeWidth,
                      () => {
                        rotateStartRef.current = {
                          kind: 'annotation',
                          id: selAnnotation.id,
                          startDeg: annRotDeg,
                        };
                      },
                      (nextDeg) =>
                        updateAnnotation(selAnnotation.id, { rotationDeg: nextDeg }, false),
                      (finalDeg) => {
                        const s = rotateStartRef.current;
                        const prevDeg =
                          s && s.id === selAnnotation.id
                            ? s.startDeg
                            : selAnnotation.rotationDeg ?? 0;
                        commitAnnotationGeometry(
                          selAnnotation.id,
                          {
                            x: selAnnotation.x,
                            y: selAnnotation.y,
                            width: selAnnotation.width,
                            height: selAnnotation.height,
                            rotationDeg: prevDeg,
                          },
                          {
                            x: selAnnotation.x,
                            y: selAnnotation.y,
                            width: selAnnotation.width,
                            height: selAnnotation.height,
                            rotationDeg: finalDeg,
                          }
                        );
                      }
                    )}
                  </Group>
                );
              }

              return null;
            })()}

            {activeRotateHud && (
              <Group x={activeRotateHud.x + 16 / Math.max(0.4, stageScale)} y={activeRotateHud.y - 22 / Math.max(0.4, stageScale)} listening={false}>
                <Rect
                  width={42 / Math.max(0.4, stageScale)}
                  height={18 / Math.max(0.4, stageScale)}
                  cornerRadius={4 / Math.max(0.4, stageScale)}
                  fill="#0f172a"
                  opacity={0.92}
                />
                <Text
                  width={42 / Math.max(0.4, stageScale)}
                  height={18 / Math.max(0.4, stageScale)}
                  align="center"
                  verticalAlign="middle"
                  text={`${activeRotateHud.deg}°`}
                  fontSize={10 / Math.max(0.4, stageScale)}
                  fontStyle="bold"
                  fill="#ffffff"
                />
              </Group>
            )}

            {/* Live Room / Corridor Drafting Preview */}
            {(toolMode === 'drawRoom' || toolMode === 'drawCorridor') &&
              roomDraftStart &&
              roomDraftCurrent &&
              (() => {
                const isCorridor = toolMode === 'drawCorridor';
                const minPreviewPx = Math.max(10, Math.round(activeSite.pixelsPerMeter * 1));
                const rx = Math.min(roomDraftStart.x, roomDraftCurrent.x);
                const ry = Math.min(roomDraftStart.y, roomDraftCurrent.y);
                const rw = Math.max(minPreviewPx, Math.round(Math.abs(roomDraftCurrent.x - roomDraftStart.x)));
                const rh = Math.max(minPreviewPx, Math.round(Math.abs(roomDraftCurrent.y - roomDraftStart.y)));
                const wM = pixelsToMeters(rw, activeSite.pixelsPerMeter);
                const hM = pixelsToMeters(rh, activeSite.pixelsPerMeter);
                const previewElevation = isCorridor
                  ? 0
                  : detectStackedRoomElevationLevel(
                      { x: rx, y: ry, width: rw, height: rh, zoneKind: 'room' },
                      activeSite.rooms
                    );
                const isStackedDraft = previewElevation > 0;
                const previewDoorSide = isCorridor
                  ? null
                  : resolveSmartRoomDoorSide(
                      { x: rx, y: ry, width: rw, height: rh },
                      activeSite.rooms,
                      drawRoomDoorPref
                    );
                const previewDoorGeom = previewDoorSide
                  ? computeRoomDoorGeometry(
                      {
                        width: rw,
                        height: rh,
                        door: createDefaultRoomDoor(previewDoorSide, 0.5, 'single'),
                      },
                      activeSite.pixelsPerMeter
                    )
                  : null;
                return (
                  <Group listening={false}>
                    <Rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      fill={
                        isCorridor
                          ? 'rgba(254, 243, 199, 0.45)'
                          : isStackedDraft
                          ? 'rgba(79, 70, 229, 0.16)'
                          : 'rgba(3, 105, 161, 0.08)'
                      }
                      stroke={isCorridor ? '#92400e' : isStackedDraft ? '#4338ca' : '#0369a1'}
                      strokeWidth={isStackedDraft ? 3 : 2.5}
                      dash={[8, 4]}
                    />
                    {previewDoorGeom && (
                      <Group x={rx} y={ry}>
                        <Line
                          points={[
                            previewDoorGeom.openingStart.x,
                            previewDoorGeom.openingStart.y,
                            previewDoorGeom.openingEnd.x,
                            previewDoorGeom.openingEnd.y,
                          ]}
                          stroke="#ffffff"
                          strokeWidth={6}
                        />
                        {previewDoorGeom.arcs.map((arc, aIdx) => (
                          <Group key={aIdx}>
                            <Arc
                              x={arc.cx}
                              y={arc.cy}
                              innerRadius={arc.radius}
                              outerRadius={arc.radius}
                              angle={arc.sweepAngleDeg}
                              rotation={arc.startAngleDeg}
                              stroke="#b45309"
                              strokeWidth={1.5}
                              dash={[4, 3]}
                            />
                            <Line
                              points={[
                                arc.leafStart.x,
                                arc.leafStart.y,
                                arc.leafEnd.x,
                                arc.leafEnd.y,
                              ]}
                              stroke="#92400e"
                              strokeWidth={2.5}
                              lineCap="round"
                            />
                          </Group>
                        ))}
                      </Group>
                    )}
                    <Rect
                      x={rx + rw / 2 - 58}
                      y={ry + rh / 2 - (isStackedDraft ? 20 : 12)}
                      width={116}
                      height={22}
                      cornerRadius={6}
                      fill="#ffffff"
                      stroke={isCorridor ? '#92400e' : isStackedDraft ? '#4338ca' : '#0369a1'}
                      strokeWidth={1}
                    />
                    <Text
                      x={rx + rw / 2 - 58}
                      y={ry + rh / 2 - (isStackedDraft ? 15 : 7)}
                      width={116}
                      align="center"
                      text={`${isCorridor ? 'ممر ' : ''}${formatDecimal(wM, 1)}m × ${formatDecimal(hM, 1)}m`}
                      fontSize={11}
                      fontStyle="bold"
                      fill="#000000"
                    />
                    {isStackedDraft && (
                      <Group x={rx + rw / 2 - 84} y={ry + rh / 2 + 5}>
                        <Rect
                          width={168}
                          height={20}
                          cornerRadius={6}
                          fill="#4338ca"
                        />
                        <Text
                          x={4}
                          y={4.5}
                          width={160}
                          align="center"
                          text={`⬆ ستظهر كـ ${getRoomElevationLabelAr(
                            previewElevation,
                            activeSite.floorNumber ?? 1
                          )}`}
                          fontSize={9.5}
                          fontStyle="bold"
                          fontFamily={DEFAULT_CANVAS_FONT}
                          fill="#ffffff"
                        />
                      </Group>
                    )}
                  </Group>
                );
              })()}

            {/* Live Cable Draft */}
            {cableDraft && cableDraftPoints.length >= 2 && (() => {
              const activeSpec = getCableTypeSpec(activeCableType);
              const draftColor = cableDraftMetrics?.exceedsCat6Limit
                ? '#dc2626'
                : activeSpec.isFiber
                ? activeSpec.defaultColor
                : pickNextCableColor(activeSite.cables);
              return (
                <Group listening={false}>
                  <Line
                    points={cableDraftPoints.flatMap((p) => [p.x, p.y])}
                    stroke={draftColor}
                    strokeWidth={2.6}
                    dash={[8, 5]}
                  />
                  {cableDraftMetrics && cursorWorld && (
                    <Text
                      x={cursorWorld.x - 16}
                      y={cursorWorld.y - 22}
                      width={96}
                      align="center"
                      text={formatCableLengthLabel(cableDraftMetrics, activeCableType)}
                      fontSize={11}
                      fontStyle="bold"
                      fill={cableDraftMetrics.exceedsCat6Limit ? '#b91c1c' : draftColor}
                      stroke="#ffffff"
                      strokeWidth={3.5}
                      lineJoin="round"
                      fillAfterStrokeEnabled
                    />
                  )}
                </Group>
              );
            })()}

            {/* Live Wall Draft + Magnetic Snap Target Indicator (Corridor Edges, Room Walls & Corners) */}
            {toolMode === 'drawWall' && (() => {
              const snapPt = wallHoverSnap?.point ?? cursorWorld;
              const isArchSnapped = Boolean(
                wallHoverSnap &&
                  (wallHoverSnap.snapKind === 'corner' ||
                    wallHoverSnap.snapKind === 'edge' ||
                    wallHoverSnap.snapKind === 'ortho_edge' ||
                    wallHoverSnap.snapKind === 'wall_endpoint')
              );
              const kindSpec = WALL_KIND_SPECS[activeWallKind];
              const liveLenPx =
                wallStartPoint && snapPt ? distancePx(wallStartPoint, snapPt) : 0;
              const liveLenM = pixelsToMeters(liveLenPx, activeSite.pixelsPerMeter);
              const badgeText =
                wallStartPoint && snapPt
                  ? `${formatDecimal(liveLenM, 2)} م${
                      wallHoverSnap?.snapLabelAr ? ` • ${wallHoverSnap.snapLabelAr}` : ''
                    }`
                  : wallHoverSnap?.snapLabelAr || '';
              const badgeSize = badgeText
                ? computeTextPillSize(badgeText, 10, DEFAULT_CANVAS_FONT, 'bold', 58, 16)
                : null;
              return (
                <Group listening={false}>
                  {wallStartPoint && snapPt && (
                    <>
                      <Line
                        points={[wallStartPoint.x, wallStartPoint.y, snapPt.x, snapPt.y]}
                        stroke={activeWallKind === 'glass' ? '#0284c7' : '#0369a1'}
                        strokeWidth={kindSpec.strokeWidth2d + 1}
                        dash={[8, 4]}
                        lineCap="round"
                      />
                      <Circle
                        x={wallStartPoint.x}
                        y={wallStartPoint.y}
                        radius={5.5}
                        fill="#0284c7"
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      {badgeSize && liveLenPx >= 8 && (
                        <Group
                          x={(wallStartPoint.x + snapPt.x) / 2}
                          y={(wallStartPoint.y + snapPt.y) / 2 - 18}
                        >
                          <Rect
                            x={-badgeSize.width / 2}
                            y={-10}
                            width={badgeSize.width}
                            height={20}
                            cornerRadius={5}
                            fill="#0f172a"
                            stroke="#38bdf8"
                            strokeWidth={1.1}
                            opacity={0.94}
                          />
                          <Text
                            x={-badgeSize.width / 2}
                            y={-6}
                            width={badgeSize.width}
                            align="center"
                            text={badgeText}
                            fontSize={10}
                            fontStyle="bold"
                            fontFamily={DEFAULT_CANVAS_FONT}
                            fill="#ffffff"
                          />
                        </Group>
                      )}
                    </>
                  )}
                  {snapPt && (
                    <>
                      <Circle
                        x={snapPt.x}
                        y={snapPt.y}
                        radius={isArchSnapped ? 8.5 : 5}
                        fill={isArchSnapped ? 'rgba(16, 185, 129, 0.22)' : 'rgba(2, 132, 199, 0.16)'}
                        stroke={isArchSnapped ? '#059669' : '#0284c7'}
                        strokeWidth={2}
                      />
                      {!wallStartPoint && isArchSnapped && badgeSize && (
                        <Group x={snapPt.x} y={snapPt.y - 20}>
                          <Rect
                            x={-badgeSize.width / 2}
                            y={-9}
                            width={badgeSize.width}
                            height={18}
                            cornerRadius={4}
                            fill="#065f46"
                            opacity={0.92}
                          />
                          <Text
                            x={-badgeSize.width / 2}
                            y={-5}
                            width={badgeSize.width}
                            align="center"
                            text={badgeText}
                            fontSize={9.5}
                            fontStyle="bold"
                            fontFamily={DEFAULT_CANVAS_FONT}
                            fill="#ffffff"
                          />
                        </Group>
                      )}
                    </>
                  )}
                </Group>
              );
            })()}

            {/* Scale Calibration Line */}
            {toolMode === 'calibrate' && calibrationPoints.length >= 1 && (
              <Group listening={false}>
                <Circle
                  x={calibrationPoints[0].x}
                  y={calibrationPoints[0].y}
                  radius={6}
                  fill="#0284c7"
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                {(() => {
                  const endPt =
                    calibrationPoints.length === 2 ? calibrationPoints[1] : cursorWorld;
                  if (!endPt) return null;
                  const px = distancePx(calibrationPoints[0], endPt);
                  return (
                    <>
                      <Line
                        points={[
                          calibrationPoints[0].x,
                          calibrationPoints[0].y,
                          endPt.x,
                          endPt.y,
                        ]}
                        stroke="#0284c7"
                        strokeWidth={2.5}
                        dash={[6, 4]}
                      />
                      <Circle
                        x={endPt.x}
                        y={endPt.y}
                        radius={6}
                        fill="#0284c7"
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      <Group
                        x={(calibrationPoints[0].x + endPt.x) / 2 - 42}
                        y={(calibrationPoints[0].y + endPt.y) / 2 - 26}
                      >
                        <Rect
                          width={84}
                          height={22}
                          cornerRadius={6}
                          fill="#ffffff"
                          stroke="#0284c7"
                          strokeWidth={1.2}
                        />
                        <Text
                          y={5}
                          width={84}
                          align="center"
                          text={`${Math.round(px)} px`}
                          fontSize={11}
                          fontStyle="bold"
                          fill="#000000"
                        />
                      </Group>
                    </>
                  );
                })()}
              </Group>
            )}
          </Layer>
        </Stage>
      </div>

      {/* Helpful Blank Sheet Watermark when empty */}
      {isBlankEmptySheet && (
        <div
          dir="rtl"
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
        >
          <div className="max-w-md rounded-2xl border border-dashed border-slate-300 bg-white/90 px-6 py-5 text-center shadow-sm">
            <div className="text-sm font-extrabold text-black">
              صفحة فارغة جاهزة لرسم المخطط وبناء الغرف
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-800">
              المطلوب ({activeSubFacility ? `${activeSubFacility.name} — ` : ''}
              {activeSite.name}): عدد غرف المبنى{' '}
              <span className="font-bold">{activeSite.plannedRoomsCount} غرف</span>.
              اسحب بالماوس على الصفحة لبناء أي غرفة ثم أضف أجهزة الشبكة والملحقات داخلها.
            </p>
          </div>
        </div>
      )}

      {/* Unified Non-Overlapping Top Canvas HUD Stack (Flex Flow prevents any banner/toast/popover collisions) */}
      <div
        ref={topHudRef}
        dir="rtl"
        className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col gap-2"
      >
        {/* Row 1: Right Hover Pill • Center Single Active Mode Banner • Left Upper-Floor Underlay Bar */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          {/* Right Slot (Start in RTL): Compact Non-Blocking Hover Identification Pill */}
          <div className="flex min-w-0 items-start justify-start">
            {hoveredBadge && !pendingNewRoomModal && !isAnyGlobalModalOpen && (
              <div className="pointer-events-none rounded-xl border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-black shadow-md">
                <div className="font-mono-tech font-extrabold text-black">{hoveredBadge.title}</div>
                {hoveredBadge.subtitle && (
                  <div className="text-[10.5px] font-semibold text-sky-800">{hoveredBadge.subtitle}</div>
                )}
              </div>
            )}
          </div>

          {/* Center Slot: Strictly ONE Mutually Exclusive Status / Mode / Multi-Select Banner */}
          <div className="flex flex-1 flex-wrap items-start justify-center">
            {isPlanLocked ? (
              <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-rose-300 bg-rose-50/95 px-3.5 py-1.5 text-xs font-bold text-rose-950 shadow-lg">
                <Lock className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                <span>
                  مخطط «{activeSite.name}» مقفل — الحذف والتعديل والنسخ معطّل لهذا الدور فقط (يمكنك إنشاء أو تعديل الأدوار الأخرى)
                </span>
                <button
                  type="button"
                  onClick={() => togglePlanLocked()}
                  className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white hover:bg-rose-700 transition cursor-pointer"
                >
                  إلغاء القفل
                </button>
              </div>
            ) : toolMode !== 'select' ? (
              <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-slate-300 bg-white/95 px-4 py-2 text-xs text-black shadow-lg">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sky-700" />
                {toolMode === 'drawRoom' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">
                      بناء غرف المبنى: اسحب على اللوحة لرسم غرفة ({builtRooms}/
                      {activeSite.plannedRoomsCount} غرف)
                    </span>
                    <span className="h-4 w-px bg-slate-300" />
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-extrabold text-amber-900">مكان الباب:</span>
                      {(
                        [
                          { id: 'auto', label: 'تلقائي' },
                          { id: 'bottom', label: 'أسفل ↓' },
                          { id: 'top', label: 'أعلى ↑' },
                          { id: 'right', label: 'يمين →' },
                          { id: 'left', label: 'يسار ←' },
                          { id: 'none', label: 'بدون' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDrawRoomDoorPref(opt.id)}
                          className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                            drawRoomDoorPref === opt.id
                              ? 'border-amber-700 bg-amber-700 text-white shadow-2xs'
                              : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : toolMode === 'drawCorridor' ? (
                  <span className="font-bold text-amber-950">
                    رسم ممر في البناء: اسحب على اللوحة أفقياً أو عمودياً لرسم ممر الحركة والتوزيع
                  </span>
                ) : (
                  <>
                    <span className="font-bold">
                      {toolMode === 'drawCable' &&
                        (!cableDraft
                          ? 'توصيل كيبل/ألياف: انقر على السويتش أو نقطة الألياف أو المخرج لبدء المسار (الكابينة للكهرباء فقط)'
                          : 'انقر لإضافة نقاط انحناء، ثم انقر على الجهاز أو نقطة الشبكة لإنهاء التوصيل (لا يُوصّل بالكابينة)')}
                      {toolMode === 'calibrate' &&
                        'معايرة القياس: انقر على نقطتين تمثلان مسافة معروفة على المخطط (مثلاً جدار 10م)'}
                      {toolMode === 'drawWall' &&
                        (!wallStartPoint
                          ? 'رسم جدار: اسحب بين نقطتين أو انقر البداية والنهاية (يلتصق بحواف الممرات والغرف)'
                          : 'انقر لتحديد نهاية الجدار (أو اضغط Shift للزوايا 45°/90°)')}
                    </span>
                    {toolMode === 'drawWall' && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="flex items-center gap-0.5 rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                          {(['solid', 'partition', 'glass'] as const).map((kind) => (
                            <button
                              key={kind}
                              type="button"
                              onClick={() => setActiveWallKind(kind)}
                              className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                                activeWallKind === kind
                                  ? 'bg-sky-700 text-white shadow-2xs'
                                  : 'text-black hover:bg-white'
                              }`}
                            >
                              {WALL_KIND_SPECS[kind].shortLabelAr}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setWallOrthoSnap((v) => !v)}
                          title="تثبيت الجدار أفقياً أو عمودياً تلقائياً"
                          className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                            wallOrthoSnap
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          {wallOrthoSnap ? '✓ مستقيم (Ortho)' : 'زاوية حرة'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setWallArchSnap((v) => !v)}
                          title="التصاق مغناطيسي بحواف وزوايا الغرف والممرات"
                          className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                            wallArchSnap
                              ? 'border-sky-500 bg-sky-50 text-sky-950'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          {wallArchSnap ? '✓ التصاق بالممرات والغرف' : 'بدون التصاق'}
                        </button>
                      </div>
                    )}
                    {toolMode === 'drawCable' && (
                      <>
                        <select
                          aria-label="نوع الكيبل أو الألياف عند الرسم"
                          value={activeCableType}
                          onChange={(e) => setActiveCableType(e.target.value as CableType)}
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none cursor-pointer"
                        >
                          {CABLE_CATEGORY_GROUPS.map((grp) => (
                            <optgroup key={grp.category} label={grp.label}>
                              {CABLE_TYPE_SPECS.filter((s) => s.category === grp.category).map((spec) => (
                                <option key={spec.type} value={spec.type}>
                                  {spec.labelAr}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                        {!cableDraft && (crossFloorConnectables.length > 0 || crossBuildingConnectables.length > 0) && (
                          <select
                            aria-label="بدء التوصيل من سويتش أو نقطة ألياف في دور أو مبنى آخر"
                            value=""
                            onChange={(e) => {
                              if (e.target.value) startCableFromSwitch(e.target.value);
                            }}
                            className="rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-950 focus:border-indigo-600 focus:outline-none cursor-pointer"
                          >
                            <option value="">⇅ ابدأ من دور / مبنى آخر...</option>
                            {crossFloorConnectables.length > 0 && (
                              <optgroup label="أدوار أخرى في نفس المبنى">
                                {crossFloorConnectables.map((opt) => (
                                  <option key={opt.element.id} value={opt.element.id}>
                                    {opt.element.name} ({opt.floor.name} • +
                                    {formatDecimal(opt.verticalMeters, 1)}m)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {crossBuildingConnectables.length > 0 && (
                              <optgroup label="مباني أخرى في الكيان (ربط بين المباني)">
                                {crossBuildingConnectables.map((opt) => (
                                  <option key={opt.element.id} value={opt.element.id}>
                                    {opt.buildingName} / {opt.floor.name} — {opt.element.name}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        )}
                        {cableDraft && cableDraftResolution?.resolved.isCrossBuilding && (
                          <span className="rounded-md bg-teal-100 px-2 py-0.5 text-[10.5px] font-extrabold text-teal-950">
                            ⇄ نقطة اتصال خارج المبنى نحو {cableDraftResolution.sourceBuildingName} (
                            {cableDraftResolution.resolved.element.name}) •{' '}
                            {formatDecimal(cableDraftResolution.interBuildingMeters, 1)} م •{' '}
                            {cableDraftResolution.directionArrow ?? '→'}{' '}
                            {cableDraftResolution.directionLabelAr ?? 'شرق'} (
                            {cableDraftResolution.directionDeg ?? 90}°)
                          </span>
                        )}
                        {cableDraft && cableDraftResolution?.resolved.isCrossFloor && (
                          <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10.5px] font-extrabold text-indigo-900">
                            ⇅ صاعد من {cableDraftResolution.resolved.element.name} (
                            {cableDraftResolution.resolved.floor.name}) +
                            {formatDecimal(cableDraftResolution.verticalMeters, 1)}m
                          </span>
                        )}
                      </>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    cancelActiveDraft();
                    setRoomDraftStart(null);
                    setRoomDraftCurrent(null);
                    usePlannerStore.getState().setToolMode('select');
                  }}
                  className="flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-slate-200 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  <span>إنهاء</span>
                </button>
              </div>
            ) : isMultiSelectActive ? (
              <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-indigo-300 bg-white/98 px-3.5 py-2 text-xs text-black shadow-xl">
                <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-[11px] font-extrabold text-indigo-950">
                  تحديد متعدد: {totalSelectedCount} عنصر
                </span>

                {selectedRoomIds.length >= 2 && totalSelectedCount === selectedRoomIds.length ? (
                  <>
                    <select
                      aria-label="نوع المساحة المدمجة"
                      value={mergeZoneKind}
                      onChange={(e) => setMergeZoneKind(e.target.value as RoomZoneKind)}
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-black focus:border-indigo-600 focus:outline-none"
                    >
                      {ROOM_ZONE_LIST.map((z) => (
                        <option key={z.kind} value={z.kind}>
                          {z.labelAr}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={mergeCustomName}
                      onChange={(e) => setMergeCustomName(e.target.value)}
                      placeholder={getRoomZoneSpec(mergeZoneKind).defaultTitle}
                      className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black focus:border-indigo-600 focus:outline-none"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        mergeRooms(selectedRoomIds, {
                          mode: 'exact',
                          zoneKind: mergeZoneKind,
                          name: mergeCustomName.trim() || undefined,
                        });
                        setMergeCustomName('');
                      }}
                      className="rounded-lg bg-indigo-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-800 transition cursor-pointer"
                    >
                      دمج هندسي (إزالة الفواصل)
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        mergeRooms(selectedRoomIds, {
                          mode: 'bounding',
                          zoneKind: mergeZoneKind,
                          name: mergeCustomName.trim() || undefined,
                        });
                        setMergeCustomName('');
                      }}
                      className="rounded-lg border border-sky-400 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-950 hover:bg-sky-100 transition cursor-pointer"
                    >
                      دمج مستطيل شامل
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => alignSelectedItems('centerY')}
                      title="محاذاة جميع العناصر المحددة على صف أفقي واحد"
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-sky-50 hover:border-sky-400 transition cursor-pointer"
                    >
                      محاذاة أفقية
                    </button>
                    <button
                      type="button"
                      onClick={() => alignSelectedItems('centerX')}
                      title="محاذاة جميع العناصر المحددة على عمود واحد"
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-sky-50 hover:border-sky-400 transition cursor-pointer"
                    >
                      محاذاة عمودية
                    </button>
                    {totalSelectedCount >= 3 && (
                      <button
                        type="button"
                        onClick={() => alignSelectedItems('distributeX')}
                        title="توزيع المسافات الأفقية بالتساوي"
                        className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-sky-50 hover:border-sky-400 transition cursor-pointer"
                      >
                        توزيع متساوٍ
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={duplicateSelectedItems}
                  title="تكرار جميع العناصر المحددة"
                  className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 transition cursor-pointer"
                >
                  تكرار الكل
                </button>

                <button
                  type="button"
                  onClick={deleteSelected}
                  title="حذف جميع العناصر المحددة (Delete)"
                  className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition cursor-pointer"
                >
                  حذف ({totalSelectedCount})
                </button>

                <button
                  type="button"
                  onClick={clearSelection}
                  className="rounded-lg border border-slate-300 bg-slate-100 px-2 py-1 text-[11px] font-bold text-black hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            ) : null}
          </div>

          {/* Left Slot (End in RTL): Upper-Floor Structural Alignment Underlay Controls */}
          <div className="flex shrink-0 items-start justify-end">
            {referenceBaseFloor && (
              <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-300 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-md">
                <button
                  type="button"
                  onClick={() => toggleLayer('showBaseFloorUnderlay')}
                  title="إظهار أو إخفاء مسطح وبنية الدور الأول كمرجع شفاف لتطابق الأدوار فوق بعضها"
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-bold transition cursor-pointer ${
                    showBaseFloorUnderlay
                      ? 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700'
                      : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>
                    {showBaseFloorUnderlay
                      ? `مرجع بنية ${referenceBaseFloor.name}: مفعّل`
                      : `إظهار بنية ${referenceBaseFloor.name}`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isPlanLocked}
                  onClick={() => syncFootprintFromBaseFloor()}
                  title="مطابقة حدود ومقاسات مسطح هذا الدور تماماً مع مسطح الدور الأول"
                  className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                >
                  مطابقة المسطح
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Secondary Popovers / Notices (flows naturally BELOW Row 1 with zero fixed top-16 collisions!) */}
        {toolMode === 'calibrate' && calibrationPoints.length === 2 ? (
          <div className="flex justify-center">
            <div className="pointer-events-auto w-80 max-w-full rounded-2xl border border-slate-300 bg-white/98 p-4 shadow-2xl text-black">
              <div className="flex items-center gap-2 text-sm font-bold text-black">
                <Ruler className="h-4 w-4 text-sky-700" />
                <span>تحديد الطول الحقيقي للمسافة</span>
              </div>
              <p className="mt-1 text-xs text-neutral-800">
                المسافة المرسومة بالبكسل:{' '}
                <span className="font-mono-tech font-bold text-black">
                  {Math.round(calibrationPixelDist)} px
                </span>
              </p>
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={calibrationInputMeters}
                  onChange={(e) => setCalibrationInputMeters(e.target.value)}
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                />
                <span className="text-xs font-bold text-black">متر</span>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCalibrationPoints([])}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
                >
                  إعادة الرسم
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const meters = parseLocaleNumber(calibrationInputMeters);
                    if (meters > 0 && calibrationPixelDist > 0) {
                      applyScaleCalibration(meters, calibrationPixelDist);
                    }
                  }}
                  className="rounded-xl bg-sky-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  تطبيق المقياس
                </button>
              </div>
            </div>
          </div>
        ) : rackSwitchPicker && toolMode === 'drawCable' ? (() => {
          const pickerSwitches = activeSite.elements.filter(
            (item) =>
              item.type === 'switch' &&
              item.rackId === rackSwitchPicker.rackId &&
              (rackSwitchPicker.mode === 'start' || item.id !== cableDraft?.sourceSwitchId)
          );
          return (
            <div className="flex justify-center">
              <div className="pointer-events-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-xl border border-sky-400 bg-sky-50/95 px-4 py-2 text-xs font-extrabold text-sky-950 shadow-lg">
                <span>
                  {rackSwitchPicker.mode === 'start'
                    ? `🔌 اختر السويتش المُغذّي داخل «${rackSwitchPicker.rackName}»:`
                    : `🔌 اختر السويتش المُغذّى داخل «${rackSwitchPicker.rackName}»:`}
                </span>
                {pickerSwitches.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => {
                      if (rackSwitchPicker.mode === 'start') {
                        startCableFromSwitch(sw.id);
                      } else {
                        finishCableAtElement(sw.id);
                      }
                      setRackSwitchPicker(null);
                    }}
                    className="font-mono-tech rounded-lg bg-sky-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-800 cursor-pointer"
                  >
                    {sw.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setRackSwitchPicker(null)}
                  className="rounded p-0.5 text-sky-800 hover:bg-sky-200/70 cursor-pointer"
                  aria-label="إغلاق اختيار السويتش"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })() : rackRuleNotice ? (
          <div className="flex justify-center">
            <div className="pointer-events-auto flex max-w-xl items-center gap-2 rounded-xl border border-amber-400 bg-amber-50/95 px-4 py-2 text-xs font-extrabold text-amber-950 shadow-lg">
              <span>⚡</span>
              <span>{rackRuleNotice}</span>
              <button
                type="button"
                onClick={() => setRackRuleNotice(null)}
                className="mr-1 rounded p-0.5 text-amber-800 hover:bg-amber-200/70 cursor-pointer"
                aria-label="إغلاق التنبيه"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Room Creation & Network Points Provisioning Modal (بناء غرفة + عدد نقاط الشبكة + مسار التمديدات) */}
      {pendingNewRoomModal && (() => {
        const wM = pixelsToMeters(pendingNewRoomModal.width, activeSite.pixelsPerMeter);
        const hM = pixelsToMeters(pendingNewRoomModal.height, activeSite.pixelsPerMeter);
        const areaM2 = wM * hM;
        const sameFloorSources = activeSite.elements.filter((el) => el.type === 'switch');
        const crossFloorSwitches = crossFloorConnectables.filter(
          (opt) => opt.element.type === 'switch'
        );

        const handleConfirmRoomCreation = (pointsOverride?: number) => {
          const ptsCount =
            pointsOverride !== undefined ? pointsOverride : pendingNewRoomModal.pointsCount;
          const resolvedDoorSide = resolveSmartRoomDoorSide(
            pendingNewRoomModal,
            activeSite.rooms,
            pendingNewRoomModal.doorSide
          );
          provisionRoomWithNetworkPoints({
            room: {
              name: pendingNewRoomModal.name.trim() || 'غرفة جديدة',
              x: pendingNewRoomModal.x,
              y: pendingNewRoomModal.y,
              width: pendingNewRoomModal.width,
              height: pendingNewRoomModal.height,
              ...(resolvedDoorSide
                ? { door: createDefaultRoomDoor(resolvedDoorSide, 0.5, 'single') }
                : {}),
            },
            networkPointsCount: ptsCount,
            outletPresetId: pendingNewRoomModal.outletPresetId,
            sourceSwitchId: pendingNewRoomModal.sourceSwitchId || null,
            cableType: pendingNewRoomModal.cableType,
            extensionMethod: pendingNewRoomModal.extensionMethod,
            autoRouteCables: pendingNewRoomModal.autoRouteCables,
          });
          setPendingNewRoomModal(null);
          setActiveLocalModal(null, 'canvas:newRoom');
        };

        return (
          <div
            dir="rtl"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setPendingNewRoomModal(null);
                setActiveLocalModal(null, 'canvas:newRoom');
              }
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleConfirmRoomCreation();
              }}
              className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl text-black space-y-4"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-black">
                    تأسيس الغرفة ونقاط الشبكة ومسار التمديدات
                  </h3>
                  <p className="mt-0.5 text-[11px] font-semibold text-neutral-700">
                    الأبعاد: <span className="font-mono-tech font-bold">{formatDecimal(wM, 1)}م × {formatDecimal(hM, 1)}م</span> ({formatDecimal(areaM2, 1)} م²)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingNewRoomModal(null);
                    setActiveLocalModal(null, 'canvas:newRoom');
                  }}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-black cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">اسم الغرفة</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={pendingNewRoomModal.name}
                    onChange={(e) =>
                      setPendingNewRoomModal((prev) =>
                        prev ? { ...prev, name: e.target.value } : prev
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    مكان باب الغرفة
                  </label>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { id: 'bottom', label: 'أسفل ↓' },
                        { id: 'top', label: 'أعلى ↑' },
                        { id: 'right', label: 'يمين →' },
                        { id: 'left', label: 'يسار ←' },
                        { id: 'none', label: 'بدون' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setPendingNewRoomModal((prev) =>
                            prev ? { ...prev, doorSide: opt.id } : prev
                          )
                        }
                        className={`rounded-lg border py-1.5 text-[10px] font-bold cursor-pointer ${
                          pendingNewRoomModal.doorSide === opt.id
                            ? 'border-amber-700 bg-amber-700 text-white'
                            : 'border-slate-300 bg-white text-black hover:bg-amber-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Network Points Count */}
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/55 p-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-emerald-950">
                    عدد نقاط الشبكة المطلوب تأسيسها في الغرفة:
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={32}
                    value={pendingNewRoomModal.pointsCount}
                    onChange={(e) =>
                      setPendingNewRoomModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              pointsCount: Math.max(
                                0,
                                Math.min(32, Math.round(Number(e.target.value) || 0))
                              ),
                            }
                          : prev
                      )
                    }
                    className="font-mono-tech w-16 rounded-lg border border-emerald-400 bg-white px-2 py-1 text-center text-sm font-extrabold text-emerald-950 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {[0, 1, 2, 4, 6, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setPendingNewRoomModal((prev) =>
                          prev ? { ...prev, pointsCount: n } : prev
                        )
                      }
                      className={`rounded-lg border py-1 text-[11px] font-bold cursor-pointer ${
                        pendingNewRoomModal.pointsCount === n
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-emerald-200 bg-white text-emerald-950 hover:bg-emerald-100'
                      }`}
                    >
                      {n === 0 ? 'بدون' : `${n} نقاط`}
                    </button>
                  ))}
                </div>

                {pendingNewRoomModal.pointsCount > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-emerald-950">
                        نوع العلبة الجدارية والفيس بليت (لتركيب الباتش كورد):
                      </label>
                      <select
                        value={pendingNewRoomModal.outletPresetId}
                        onChange={(e) =>
                          setPendingNewRoomModal((prev) =>
                            prev ? { ...prev, outletPresetId: e.target.value } : prev
                          )
                        }
                        className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                      >
                        <option value="wallbox-faceplate-single">
                          علبة جدارية + فيس بليت مفرد (1× RJ45 لتركيب باتش كورد)
                        </option>
                        <option value="wallbox-faceplate-dual">
                          علبة جدارية + فيس بليت مزدوج (2× RJ45 لتركيب 2 باتش كورد)
                        </option>
                        <option value="faceplate-patchcord-3m">
                          فيس بليت + باتش كورد Cat6A (طول 3م جاهز)
                        </option>
                        <option value="wallbox-conduit-prep">
                          علبة تأسيس جدارية بمسار مواسير (Wall Back-Box 86×86)
                        </option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-emerald-950">
                          مسار التمديدات:
                        </label>
                        <select
                          value={pendingNewRoomModal.extensionMethod}
                          onChange={(e) =>
                            setPendingNewRoomModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    extensionMethod: e.target.value as CableExtensionMethod,
                                  }
                                : prev
                            )
                          }
                          className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                        >
                          {CABLE_EXTENSION_SPECS.map((ext) => (
                            <option key={ext.method} value={ext.method}>
                              {ext.labelAr}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-emerald-950">
                          نوع الكيبل الممدد:
                        </label>
                        <select
                          value={pendingNewRoomModal.cableType}
                          onChange={(e) =>
                            setPendingNewRoomModal((prev) =>
                              prev ? { ...prev, cableType: e.target.value as CableType } : prev
                            )
                          }
                          className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                        >
                          {CABLE_CATEGORY_GROUPS.map((grp) => (
                            <optgroup key={grp.category} label={grp.label}>
                              {CABLE_TYPE_SPECS.filter((s) => s.category === grp.category).map(
                                (spec) => (
                                  <option key={spec.type} value={spec.type}>
                                    {spec.labelAr}
                                  </option>
                                )
                              )}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-emerald-950">
                        مصدر التمديد (السويتش المثبّت داخل الكابينة):
                      </label>
                      <select
                        value={pendingNewRoomModal.sourceSwitchId}
                        onChange={(e) =>
                          setPendingNewRoomModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  sourceSwitchId: e.target.value,
                                  autoRouteCables: Boolean(e.target.value),
                                }
                              : prev
                          )
                        }
                        className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                      >
                        <option value="">تأسيس العلب الجدارية بدون ربط سويتش حالياً</option>
                        {sameFloorSources.length > 0 && (
                          <optgroup label={`سويتشات نفس الدور (${activeSite.name})`}>
                            {sameFloorSources.map((src) => {
                              const hostRk = src.rackId
                                ? projectElements.find(
                                    (r) => r.type === 'rack' && r.id === src.rackId
                                  )
                                : undefined;
                              return (
                                <option key={src.id} value={src.id}>
                                  {src.name} (سويتش{hostRk ? ` • داخل ${hostRk.name}` : ''})
                                </option>
                              );
                            })}
                          </optgroup>
                        )}
                        {crossFloorSwitches.length > 0 && (
                          <optgroup label="سويتشات أدوار أخرى في نفس المبنى">
                            {crossFloorSwitches.map((opt) => (
                              <option key={opt.element.id} value={opt.element.id}>
                                {opt.element.name} — {opt.floor.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {crossBuildingConnectables.filter((o) => o.element.type === 'switch').length > 0 && (
                          <optgroup label="🏢 سويتشات مباني أخرى (ربط بين المباني)">
                            {crossBuildingConnectables
                              .filter((o) => o.element.type === 'switch')
                              .map((opt) => (
                                <option key={opt.element.id} value={opt.element.id}>
                                  {opt.buildingName} ({opt.floor.name}) — {opt.element.name}
                                </option>
                              ))}
                          </optgroup>
                        )}
                      </select>
                      {sameFloorSources.length === 0 &&
                        crossFloorSwitches.length === 0 &&
                        crossBuildingConnectables.filter((o) => o.element.type === 'switch').length === 0 && (
                        <p className="mt-1 text-[10px] font-bold text-amber-800">
                          ملاحظة: نقاط الشبكة تتصل بالسويتش (المثبّت داخل الكابينة) وليس بالكابينة مباشرة — أضف سويتش لربطها.
                        </p>
                      )}
                    </div>

                    {pendingNewRoomModal.sourceSwitchId && (
                      <label className="flex items-center gap-2 text-[11px] font-bold text-emerald-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pendingNewRoomModal.autoRouteCables}
                          onChange={(e) =>
                            setPendingNewRoomModal((prev) =>
                              prev ? { ...prev, autoRouteCables: e.target.checked } : prev
                            )
                          }
                          className="accent-emerald-700"
                        />
                        <span>رسم مسار التمديدات تلقائياً على الجدران من السويتش إلى نقاط الغرفة</span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => handleConfirmRoomCreation(0)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  غرفة بدون نقاط
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingNewRoomModal(null);
                      setActiveLocalModal(null, 'canvas:newRoom');
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-800 transition cursor-pointer"
                  >
                    {pendingNewRoomModal.pointsCount > 0
                      ? `بناء الغرفة وتأسيس ${pendingNewRoomModal.pointsCount} نقاط`
                      : 'بناء الغرفة'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Floating Compact Restore Tabs when Right Library or Left Properties Sidebar is Hidden */}
      {!showPaletteSidebar && (
        <button
          type="button"
          onClick={togglePaletteSidebar}
          title="إظهار القائمة الجانبية للمكتبات والأدوات"
          className="absolute right-0 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-l-xl border border-r-0 border-slate-300 bg-white/95 px-1.5 py-2.5 text-[10px] font-bold text-sky-900 shadow-md hover:bg-sky-50 transition cursor-pointer"
        >
          <PanelRightOpen className="h-4 w-4 text-sky-700" />
          <span className="[writing-mode:vertical-rl]">المكتبة</span>
        </button>
      )}

      {!showPropertiesSidebar && (
        <button
          type="button"
          onClick={togglePropertiesSidebar}
          title="إظهار لوحة الخصائص"
          className="absolute left-0 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-r-xl border border-l-0 border-slate-300 bg-white/95 px-1.5 py-2.5 text-[10px] font-bold text-sky-900 shadow-md hover:bg-sky-50 transition cursor-pointer"
        >
          <PanelLeftOpen className="h-4 w-4 text-sky-700" />
          <span className="[writing-mode:vertical-rl]">الخصائص</span>
        </button>
      )}

      {/* Smart Non-Overlapping Floating Details Card (avoids Top HUD, Bottom Dock, Legend & the Selected Work Area!) */}
      <SelectionDetailsCard
        activeSite={activeSite}
        sites={sites}
        subFacilities={subFacilities}
        latestNetworkScan={latestNetworkScan}
        selectedElement={selectedElement}
        selectedBuildingSymbol={selectedBuildingSymbol}
        selectedRoom={selectedRoom}
        selectedCable={selectedCable}
        selectedWall={selectedWall}
        selectedAnnotation={selectedAnnotation}
        onClose={() => setDetailsCardMinimized(true)}
        onInspectElement={(elementId) =>
          setInspectedSpecTarget({ kind: 'element', elementId })
        }
        onTestAndDefinePoint={(elementId) => {
          const targetEl = activeSite.elements.find((e) => e.id === elementId);
          setNetworkPointTestTarget({
            source: 'floorplan',
            elementId,
            siteId: activeSite.id,
            buildingId: activeSite.subFacilityId ?? null,
            roomId: targetEl?.roomId ?? null,
          });
        }}
        onReorderRoom={isPlanLocked ? undefined : reorderRoom}
        onConvertRoomToBuildingSymbol={
          isPlanLocked ? undefined : convertRoomToBuildingSymbol
        }
        onConvertRoomToExtension={isPlanLocked ? undefined : createExtensionFromRooms}
        containerWidth={size.width}
        containerHeight={size.height}
        topSafeInset={hudSafeInsets.top}
        bottomSafeInset={hudSafeInsets.bottom}
        avoidRects={detailsCardAvoidRects}
        hidden={
          isAnyGlobalModalOpen ||
          Boolean(pendingNewRoomModal) ||
          toolMode !== 'select' ||
          isMultiSelectActive
        }
        isMinimized={detailsCardMinimized}
        onToggleMinimized={setDetailsCardMinimized}
      />

      {/* Unified Non-Overlapping Bottom Bar: Site Key Legend (Right) + Department Legend & Plan Lock/Zoom (Left) */}
      <div
        dir="rtl"
        className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-wrap-reverse items-end justify-between gap-2"
      >
        {/* Bottom-Right Site Key Legend Card (hidden while any modal is open; wraps cleanly without overlapping left dock) */}
        <div>
          {(layers.showSiteLegend ?? true) &&
            !isAnyGlobalModalOpen &&
            !pendingNewRoomModal && (
              <SiteKeyLegendCard
                ref={siteLegendRef}
                activeSite={activeSite}
                allSites={sites}
                subFacilities={subFacilities}
                defaultScope="site"
                defaultCollapsed={size.width > 0 && size.width < 1020}
              />
            )}
        </div>

        {/* Bottom-Left Dock Column: Department Legend stacks naturally ABOVE Plan Lock + Zoom & Coords (Zero Overlap!) */}
        <div
          ref={bottomDockRef}
          className="pointer-events-none flex max-w-full flex-col items-end gap-2"
        >
        {floorDepartmentsLegend.length > 0 && (
          <div className="pointer-events-none max-w-sm rounded-xl border border-slate-300 bg-white/95 px-3 py-2 shadow-md">
            <div className="mb-1 text-[10px] font-extrabold text-slate-600">
              دليل ألوان الإدارات والأقسام
            </div>
            <div className="flex flex-wrap gap-1.5">
              {floorDepartmentsLegend.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-bold text-black"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: entry.departmentColor }}
                  />
                  <span>{entry.departmentName}</span>
                  <span className="font-mono-tech text-[9.5px] text-slate-500">
                    ({entry.roomsCount})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap-reverse items-center gap-2">
        {/* Prominent Plan Lock / Unlock Toggle Button next to Coordinates HUD (Per-Floor Lock) */}
        <button
          type="button"
          onClick={() => togglePlanLocked()}
          aria-pressed={isPlanLocked}
          aria-label={
            isPlanLocked
              ? `إلغاء قفل مخطط ${activeSite.name}`
              : `قفل مخطط ${activeSite.name} لمنع التعديل بالخطأ`
          }
          title={
            isPlanLocked
              ? `مخطط «${activeSite.name}» مقفل لوحده — انقر لإلغاء القفل (يمكنك إنشاء أو تعديل المخططات الأخرى بحرية)`
              : `قفل مخطط «${activeSite.name}» فقط لمنع التغيير أو الإزالة أو النسخ أو النقل بالخطأ`
          }
          className={`flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold shadow-md transition cursor-pointer ${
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

        {/* Bottom Zoom & Coordinates HUD */}
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/95 px-2.5 py-1.5 text-xs text-black shadow-md">
          <button
            type="button"
            onClick={() => setStageScale((s) => Math.max(0.25, s / 1.15))}
            title="تصغير"
            className="rounded-lg p-1 text-black hover:bg-slate-100 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-tech min-w-[44px] text-center text-[11px] font-bold text-black">
            {Math.round(stageScale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setStageScale((s) => Math.min(3.5, s * 1.15))}
            title="تكبير"
            className="rounded-lg p-1 text-black hover:bg-slate-100 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 w-px bg-slate-300" />
          <button
            type="button"
            onClick={() => fitToFloorplan()}
            title="ملاءمة عرض المخطط للشاشة بدون تغيير مواقع العناصر والملحقات"
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-black hover:bg-slate-100 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5 text-sky-700" />
            <span>ملاءمة الشاشة</span>
          </button>

          {(layers.showScaleHud ?? true) && (
            <>
              <div className="mx-1 h-4 w-px bg-slate-300" />
              <span className="font-mono-tech text-[10px] font-bold text-sky-900">
                1m = {formatDecimal(activeSite.pixelsPerMeter, 1)}px
              </span>
              {cursorWorld && (
                <>
                  <div className="mx-1 h-4 w-px bg-slate-300" />
                  <span className="font-mono-tech text-[10px] font-semibold text-black">
                    {formatDecimal(pixelsToMeters(cursorWorld.x, activeSite.pixelsPerMeter), 1)}m,{' '}
                    {formatDecimal(pixelsToMeters(cursorWorld.y, activeSite.pixelsPerMeter), 1)}m
                  </span>
                </>
              )}
            </>
          )}
        </div>

        {/* Quick Return Pill from Building Interior Plan -> Exterior Master Plan & Interactive 3D Map */}
        <button
          type="button"
          onClick={() => setActivePage('entityMap')}
          title="العودة إلى المخطط الخارجي للمباني والخريطة التفاعلية"
          className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white/95 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-950 shadow-md hover:bg-emerald-50 transition cursor-pointer"
        >
          <MapIcon className="h-3.5 w-3.5 text-emerald-700" />
          <span>↩ المخطط الخارجي</span>
        </button>
        </div>
        </div>
      </div>
    </main>
  );
});

// Formal High-Contrast Light CAD Vector Symbols (2D Engineering Blueprint)
// Realistic 3D hardware graphics are shown exclusively in 2.5D Isometric view.
function renderNodeVectorSymbol(el: NetworkElement, hasPoeAlert: boolean) {
  const renderKind = resolveHardwareVisualKind(el) ?? el.type;

  switch (renderKind) {
    case 'rack': {
      const mountType = resolveRackMountType(el);
      const isWallMount = mountType === 'wall_mounted';
      if (isWallMount) {
        // Wall-Mounted Cabinet (كابينة معلّقة بالجدار): compact enclosure + rear steel wall-mounting brackets
        return (
          <Group>
            {/* Top/Rear steel wall-mount flange brackets + screw anchors */}
            <Rect x={-21} y={-16} width={42} height={4.5} cornerRadius={1.5} fill="#64748b" stroke="#334155" strokeWidth={1} />
            <Circle x={-18} y={-13.8} radius={1.2} fill="#e2e8f0" />
            <Circle x={18} y={-13.8} radius={1.2} fill="#e2e8f0" />
            {/* Compact wall-mount box */}
            <Rect
              x={-17}
              y={-12}
              width={34}
              height={28}
              cornerRadius={5}
              fill="#f1f5f9"
              stroke="#0f766e"
              strokeWidth={2}
            />
            <Rect x={-12} y={-8} width={24} height={5} cornerRadius={1.5} fill="#0f766e" />
            <Rect x={-12} y={-1} width={24} height={5} cornerRadius={1.5} fill="#14b8a6" />
            <Rect x={-12} y={6} width={24} height={3} cornerRadius={1} fill="#d97706" />
            <Circle x={9} y={-5.5} radius={1.3} fill="#34d399" />
            <Circle x={9} y={1.5} radius={1.3} fill="#fef08a" />
            <Text
              x={-18}
              y={10}
              width={36}
              align="center"
              text={`جداري ${el.rackUnits ?? 12}U`}
              fontSize={5.8}
              fontStyle="bold"
              fill="#115e59"
            />
          </Group>
        );
      }
      // Floor-Standing Cabinet Enclosure (دولاب أرضي لاحتواء السيرفرات والسويتشات)
      return (
        <Group>
          {/* Base leveling feet / plinth */}
          <Rect x={-17} y={20} width={8} height={4} cornerRadius={1} fill="#1e293b" />
          <Rect x={9} y={20} width={8} height={4} cornerRadius={1} fill="#1e293b" />
          {/* Tall floor cabinet body */}
          <Rect
            x={-20}
            y={-23}
            width={40}
            height={44}
            cornerRadius={5}
            fill="#eef2ff"
            stroke="#3730a3"
            strokeWidth={2.2}
          />
          {/* Smoked glass inner cabinet bay */}
          <Rect
            x={-15}
            y={-18}
            width={30}
            height={30}
            cornerRadius={2.5}
            fill="#e0e7ff"
            stroke="#6366f1"
            strokeWidth={1}
          />
          <Rect x={-12} y={-15} width={24} height={5} cornerRadius={1.5} fill="#4338ca" />
          <Rect x={-12} y={-8} width={24} height={5} cornerRadius={1.5} fill="#4f46e5" />
          <Rect x={-12} y={-1} width={24} height={7} cornerRadius={1.5} fill="#0e7490" />
          <Rect x={-12} y={8} width={24} height={3} cornerRadius={1} fill="#d97706" />
          <Circle x={9} y={-12.5} radius={1.4} fill="#34d399" />
          <Circle x={9} y={-5.5} radius={1.4} fill="#38bdf8" />
          <Circle x={9} y={2.5} radius={1.5} fill="#22d3ee" />
          <Text
            x={-19}
            y={13}
            width={38}
            align="center"
            text={`دولاب ${el.rackUnits ?? 42}U`}
            fontSize={6.2}
            fontStyle="bold"
            fill="#1e1b4b"
          />
        </Group>
      );
    }

    case 'switch':
      return (
        <Group>
          <Rect
            x={-22}
            y={-15}
            width={44}
            height={30}
            cornerRadius={6}
            fill={hasPoeAlert ? '#fef2f2' : '#f0f9ff'}
            stroke={hasPoeAlert ? '#dc2626' : '#0369a1'}
            strokeWidth={2}
          />
          {[-14, -7, 0, 7, 14].map((px, idx) => (
            <Rect
              key={idx}
              x={px - 2}
              y={-5}
              width={4}
              height={10}
              cornerRadius={1}
              fill={hasPoeAlert ? '#dc2626' : '#0284c7'}
            />
          ))}
          <Text
            x={-20}
            y={-14}
            width={40}
            align="center"
            text={el.isPoe ? `${el.ports ?? 24}P PoE` : `${el.ports ?? 24}P`}
            fontSize={7.5}
            fontStyle="bold"
            fill={hasPoeAlert ? '#991b1b' : '#000000'}
          />
        </Group>
      );

    case 'server':
      return (
        <Group>
          <Rect
            x={-20}
            y={-16}
            width={40}
            height={32}
            cornerRadius={6}
            fill="#ecfeff"
            stroke="#0e7490"
            strokeWidth={2}
          />
          <Rect x={-14} y={-9} width={28} height={6} cornerRadius={1.5} fill="#0891b2" />
          <Rect x={-14} y={1} width={28} height={6} cornerRadius={1.5} fill="#06b6d4" />
          <Circle x={10} y={-6} radius={1.6} fill="#34d399" />
          <Circle x={10} y={4} radius={1.6} fill="#e0f2fe" />
          <Text
            x={-18}
            y={8}
            width={36}
            align="center"
            text={`${el.serverUnits ?? 2}U`}
            fontSize={7}
            fontStyle="bold"
            fill="#0e7490"
          />
        </Group>
      );

    case 'wallJack':
      return (
        <Group>
          <Rect
            x={-16}
            y={-16}
            width={32}
            height={32}
            cornerRadius={6}
            fill="#ecfdf5"
            stroke="#047857"
            strokeWidth={2}
          />
          {el.jackVariant === 'dual' ? (
            <>
              <Rect x={-10} y={-7} width={8} height={12} cornerRadius={1.5} fill="#059669" />
              <Rect x={2} y={-7} width={8} height={12} cornerRadius={1.5} fill="#059669" />
            </>
          ) : (
            <Rect x={-5} y={-7} width={10} height={12} cornerRadius={1.5} fill="#059669" />
          )}
          <Text
            x={-14}
            y={7}
            width={28}
            align="center"
            text={el.jackVariant === 'dual' ? '2x' : '1x'}
            fontSize={8}
            fontStyle="bold"
            fill="#000000"
          />
          {el.pointTest && el.pointTest.status !== 'untested' && (
            <Circle
              x={13}
              y={-13}
              radius={5}
              fill={
                el.pointTest.status === 'passed'
                  ? '#10b981'
                  : el.pointTest.status === 'warning'
                  ? '#f59e0b'
                  : '#ef4444'
              }
              stroke="#ffffff"
              strokeWidth={1.5}
            />
          )}
        </Group>
      );

    case 'wifiAp':
      return (
        <Group>
          <Circle
            radius={18}
            fill="#f0f9ff"
            stroke="#0284c7"
            strokeWidth={2}
          />
          <Arc
            innerRadius={7}
            outerRadius={9}
            angle={120}
            rotation={210}
            fill="#0369a1"
          />
          <Arc
            innerRadius={12}
            outerRadius={14}
            angle={120}
            rotation={210}
            fill="#0284c7"
          />
          <Circle radius={3} fill="#000000" />
        </Group>
      );

    case 'computer':
      return (
        <Group>
          <Rect
            x={-16}
            y={-15}
            width={32}
            height={22}
            cornerRadius={4}
            fill="#f0fdfa"
            stroke="#0f766e"
            strokeWidth={2}
          />
          <Rect x={-12} y={-11} width={24} height={14} cornerRadius={2} fill="#14b8a6" opacity={0.25} />
          <Rect x={-4} y={7} width={8} height={5} fill="#0f766e" />
          <Rect x={-10} y={12} width={20} height={3} cornerRadius={1.5} fill="#0f766e" />
        </Group>
      );

    case 'printer':
      return (
        <Group>
          <Rect x={-10} y={-16} width={20} height={6} cornerRadius={1.5} fill="#ffffff" stroke="#b45309" strokeWidth={1.6} />
          <Rect
            x={-17}
            y={-10}
            width={34}
            height={20}
            cornerRadius={5}
            fill="#fffbeb"
            stroke="#b45309"
            strokeWidth={2}
          />
          <Circle x={10} y={-4} radius={2} fill="#16a34a" />
          <Rect x={-10} y={4} width={20} height={11} cornerRadius={1.5} fill="#ffffff" stroke="#b45309" strokeWidth={1.5} />
          <Rect x={-6} y={8} width={12} height={1.8} fill="#92400e" />
        </Group>
      );

    case 'fiber': {
      const spec = getCableTypeSpec(el.cableType ?? 'SMF_OS2');
      const role = el.fiberRole ?? 'termination';
      const accent = spec.defaultColor;
      const roleBadge =
        role === 'odf'
          ? 'ODF'
          : role === 'splice_box'
          ? 'FOSC'
          : role === 'ont_converter'
          ? 'ONT'
          : role === 'armored_drop'
          ? 'ARM-FO'
          : role === 'trunk_mpo'
          ? 'MPO'
          : role === 'aerial_adss'
          ? 'ADSS'
          : spec.shortCode;
      const badgeFontSize = roleBadge.length > 5 ? 6.1 : 7;

      if (role === 'odf') {
        return (
          <Group>
            <Rect
              x={-20}
              y={-15}
              width={40}
              height={30}
              cornerRadius={5}
              fill="#fffbeb"
              stroke={accent}
              strokeWidth={2.2}
            />
            {[-12, -4, 4, 12].map((px, i) => (
              <Circle key={i} x={px} y={-4} radius={2.4} fill={accent} />
            ))}
            <Line points={[-15, 2, 15, 2]} stroke={accent} strokeWidth={1.4} />
            <Text
              x={-18}
              y={5}
              width={36}
              align="center"
              text={roleBadge}
              fontSize={7.5}
              fontStyle="bold"
              fill="#000000"
            />
          </Group>
        );
      }

      if (role === 'splice_box') {
        return (
          <Group>
            <Rect
              x={-18}
              y={-16}
              width={36}
              height={32}
              cornerRadius={9}
              fill="#eff6ff"
              stroke={accent}
              strokeWidth={2.2}
            />
            <Line points={[-12, -4, 0, -9, 12, -4]} stroke={accent} strokeWidth={1.6} />
            <Line points={[-12, 0, 0, -4, 12, 0]} stroke={accent} strokeWidth={1.6} />
            <Text
              x={-18}
              y={5}
              width={36}
              align="center"
              text={roleBadge}
              fontSize={7.5}
              fontStyle="bold"
              fill="#000000"
            />
          </Group>
        );
      }

      return (
        <Group>
          <Circle
            radius={17}
            fill="#ffffff"
            stroke={accent}
            strokeWidth={2.4}
            dash={role === 'armored_drop' || role === 'aerial_adss' ? [5, 2] : undefined}
          />
          <Circle
            radius={12.5}
            fill={accent}
            opacity={0.14}
          />
          {/* Crossed optical light wave */}
          <Arc
            x={0}
            y={-2}
            innerRadius={6}
            outerRadius={8}
            angle={180}
            rotation={180}
            fill={accent}
          />
          <Circle x={0} y={-2} radius={2.4} fill={accent} />
          <Text
            x={-20}
            y={5.5}
            width={40}
            align="center"
            text={roleBadge}
            fontSize={badgeFontSize}
            fontStyle="bold"
            fill="#000000"
          />
        </Group>
      );
    }
  }
}
