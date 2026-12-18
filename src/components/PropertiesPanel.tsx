import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpDown,
  ArrowUpToLine,
  BatteryCharging,
  BrickWall,
  Building,
  Building2,
  Cable,
  CheckCircle2,
  ClipboardPaste,
  Combine,
  Compass,
  Copy,
  DoorOpen,
  Edit3,
  Factory,
  Info,
  Layers,
  LayoutGrid,
  Lock,
  MessageSquare,
  Monitor,
  Network,
  PanelLeftClose,
  PlugZap,
  Plus,
  Printer,
  RotateCw,
  Ruler,
  Server,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  GYPSUM_DIVIDER_SHAPE_META,
  GYPSUM_DOOR_MODE_META,
  resolveGypsumConfig,
} from '../utils/gypsumPartition';
import {
  CANVAS_FONT_OPTIONS,
  CANVAS_LABEL_COLOR_OPTIONS,
  DEFAULT_ANNOTATION_LINE_HEIGHT,
  DEFAULT_CANVAS_FONT,
  DEFAULT_LABEL_FILL_COLOR,
  DEFAULT_LABEL_LINE_HEIGHT,
  getDefaultHardwareMetadata,
  MAX_TEXT_LINE_HEIGHT,
  MIN_TEXT_LINE_HEIGHT,
  normalizeTextLineHeight,
} from '../data/deviceCatalog';
import { ANNOTATION_PRESETS, BUILDING_SYMBOL_PRESETS } from '../data/librariesCatalog';
import {
  computeCorridorEndWallSegment,
  computeRoomDividerWallSegment,
  extendWallToEnclosingRoomBounds,
  findSplittableRoomForWall,
  resizeWallEndpointsToMeters,
  straightenWallEndpoints,
  WALL_KIND_SPECS,
} from '../utils/wallDrawing';
import {
  CABLE_CATEGORY_GROUPS,
  CABLE_EXTENSION_SPECS,
  CABLE_TYPE_SPECS,
  DEFAULT_INTER_BUILDING_METERS,
  FIBER_ROLE_LABELS,
  getCableExtensionSpec,
  getCableTypeSpec,
  resolveDefaultExtensionMethod,
} from '../data/fiberCatalog';
import {
  AnnotationKind,
  BuildingAngledBayDirection,
  BuildingAngledFacadeConfig,
  BuildingExtensionAlignment,
  BuildingExtensionSide,
  BuildingFacadeCorner,
  BuildingFacadeShape,
  BuildingFacadeSide,
  BuildingSymbolType,
  CableExtensionMethod,
  CableType,
  CanvasLabelStyle,
  FiberConnectorType,
  FiberNodeRole,
  RoomMergeMode,
  RoomWallOpening,
  RoomWallOpeningKind,
  RoomZoneKind,
  TextOrientation,
} from '../types/network';
import {
  analyzeAngledFacade,
  ANGLED_FACADE_SHAPES,
  BUILDING_BAY_DIRECTION_LABELS,
  BUILDING_FACADE_CORNER_LABELS,
  BUILDING_FACADE_SHAPE_META,
  BUILDING_FACADE_SIDE_LABELS,
  buildAngledFacadeOutlinePoints,
  computeCutDepthForAngleDeg,
  QUICK_FACADE_ANGLES_DEG,
} from '../utils/angledFacade';
import {
  buildRecessedNotchBoundary,
  computeRoomBoundaryGeometry,
  createRoomWallOpeningId,
  deleteRoomBoundaryVertex,
  getRoomLocalBoundaryVertices,
  ROOM_WALL_OPENING_KIND_META,
  splitRoomBoundaryEdge,
} from '../utils/roomBoundary';
import { snapAccessoryToNearestWall } from '../utils/wallSnap';
import {
  computeRoomLabelLayout,
  DEFAULT_ELEMENT_SCALE,
  MAX_ELEMENT_SCALE,
  MIN_ELEMENT_SCALE,
} from '../utils/canvasResize';
import {
  COMPASS_DIRECTIONS_AR,
  computeInterBuildingVector,
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  formatCompassDirectionAr,
  isElementLabelVisible,
  MAX_LABEL_FONT_SIZE,
  MIN_LABEL_FONT_SIZE,
  normalizeCompassBearing,
} from '../utils/geometry';
import {
  DEPARTMENT_COLOR_PRESETS,
  ROOM_ZONE_LIST,
  areRoomsTouchingOrOverlapping,
  computeFloorAreaSummary,
  extractFloorDepartmentsLegend,
  findContainingRoomId,
  getBuildingSymbolAreaSqMeters,
  getRoomAreaSqMeters,
  getRoomElevationLabelAr,
  getRoomElevationLevel,
  getRoomZoneSpec,
  isAreaConsumingBuildingSymbolType,
  resolveElementRoomElevationLevel,
  scaleRoomOutlinePoints,
} from '../utils/roomLayout';
import {
  buildRoomDoorsUpdate,
  computeSingleRoomDoorGeometry,
  createDefaultRoomDoor,
  DEFAULT_DOUBLE_DOOR_WIDTH_M,
  DEFAULT_SINGLE_DOOR_WIDTH_M,
  findAdjacentRoomSharedWalls,
  getRoomDoors,
  MAX_DOOR_WIDTH_M,
  MIN_DOOR_WIDTH_M,
  pickNextSmartRoomDoor,
  ROOM_DOOR_SIDE_OPTIONS,
} from '../utils/roomDoor';
import {
  findBestRoomWallJackForEndpoint,
  findSameRoomWallJacks,
  getWallJackPortUsage,
  resolveElementRoomIdOnFloor,
  resolvePatchCableTypeForWallJack,
} from '../utils/roomNetworkProvisioning';
import { getFloorShortBadge } from '../utils/floorOrder';
import {
  BUILDING_EXTENSION_ALIGNMENT_LABELS,
  BUILDING_EXTENSION_SIDE_LABELS,
  computeExtensionWingAreaUsage,
  DEFAULT_EXTENSION_CONNECTOR_WIDTH_M,
  isSingleStoryExtension,
  resolveRoomExtensionWingId,
} from '../utils/buildingExtensions';
import {
  computeStaircaseDesignSpecs,
  formatStairClimbTargetSummary,
  getStairFloorsSpan,
  getStairMaterialFinish,
  getStairRailingStyle,
  getStairStepCount,
  getStairTravelDirection,
  getStairTurnDirection,
  isStairEnclosed,
  isStairSymbolType,
  isVerticalCoreSymbolType,
  STAIR_DIRECTION_PRESETS_AR,
  STAIR_MATERIAL_OPTIONS_AR,
  STAIR_RAILING_OPTIONS_AR,
  STAIR_TYPE_OPTIONS_AR,
} from '../utils/staircase';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';

interface LabelStyleSectionProps {
  labelStyle?: CanvasLabelStyle;
  defaultFontSize: number;
  presets: Array<{ label: string; offsetX: number; offsetY: number }>;
  allowToggleVisibility?: boolean;
  defaultVisible?: boolean;
  onChange: (next: CanvasLabelStyle, pushUndo?: boolean) => void;
}

const LabelStyleSection: React.FC<LabelStyleSectionProps> = ({
  labelStyle,
  defaultFontSize,
  presets,
  allowToggleVisibility = false,
  defaultVisible,
  onChange,
}) => {
  const showElementLabels = usePlannerStore((s) => Boolean(s.layers.showElementLabels));
  const isLabelVisible = labelStyle?.visible ?? defaultVisible ?? showElementLabels;
  const fontFamily = labelStyle?.fontFamily ?? DEFAULT_CANVAS_FONT;
  const fontSize = labelStyle?.fontSize ?? defaultFontSize;
  const lineHeight = normalizeTextLineHeight(labelStyle?.lineHeight, DEFAULT_LABEL_LINE_HEIGHT);
  const orientation: TextOrientation = labelStyle?.orientation ?? 'horizontal';
  const offsetX = Math.round(labelStyle?.offsetX ?? 0);
  const offsetY = Math.round(labelStyle?.offsetY ?? 0);
  const fillColor = labelStyle?.fillColor ?? DEFAULT_LABEL_FILL_COLOR;

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-black">
        <span className="flex items-center gap-1.5">
          <Type className="h-4 w-4 text-sky-700" />
          <span>تنسيق وموضع النص على المخطط</span>
        </span>
        {(offsetX !== 0 ||
          offsetY !== 0 ||
          labelStyle?.visible !== undefined ||
          labelStyle?.fontFamily ||
          labelStyle?.fontSize ||
          labelStyle?.lineHeight !== undefined ||
          (labelStyle?.fillColor && labelStyle.fillColor !== DEFAULT_LABEL_FILL_COLOR) ||
          labelStyle?.textColor ||
          labelStyle?.borderColor ||
          orientation !== 'horizontal') && (
          <button
            type="button"
            onClick={() =>
              onChange(
                {
                  visible: undefined,
                  offsetX: 0,
                  offsetY: 0,
                  fontFamily: undefined,
                  fontSize: undefined,
                  lineHeight: undefined,
                  orientation: 'horizontal',
                  fillColor: undefined,
                  textColor: undefined,
                  borderColor: undefined,
                },
                true
              )
            }
            className="text-[10px] font-bold text-sky-800 hover:underline cursor-pointer"
          >
            استعادة الافتراضي
          </button>
        )}
      </div>

      {allowToggleVisibility && (
        <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
          <span>إظهار المسمى أو العنوان على المخطط</span>
          <input
            type="checkbox"
            checked={isLabelVisible}
            onChange={(e) => onChange({ ...labelStyle, visible: e.target.checked }, true)}
            className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
          />
        </label>
      )}

      <div>
        <label className="mb-1 block text-[10px] font-bold text-black">
          خلفية ولون التسمية (الشفافية افتراضي)
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {CANVAS_LABEL_COLOR_OPTIONS.map((opt) => {
            const isActive = fillColor === opt.fillColor;
            const isTransparent = opt.fillColor === 'transparent';
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChange(
                    {
                      ...labelStyle,
                      fillColor: isTransparent ? 'transparent' : opt.fillColor,
                      borderColor: isTransparent ? undefined : opt.borderColor,
                      textColor: isTransparent ? undefined : opt.textColor,
                    },
                    true
                  )
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                  isActive
                    ? 'border-sky-700 bg-sky-100/80 text-black ring-1 ring-sky-600/30'
                    : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                }`}
              >
                <span
                  className="inline-block h-3.5 w-3.5 shrink-0 rounded border"
                  style={{
                    backgroundColor: isTransparent ? '#f8fafc' : opt.fillColor,
                    borderColor: isTransparent ? '#94a3b8' : opt.borderColor,
                    backgroundImage: isTransparent
                      ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)'
                      : undefined,
                    backgroundSize: isTransparent ? '6px 6px' : undefined,
                    backgroundPosition: isTransparent ? '0 0, 0 3px, 3px -3px, -3px 0' : undefined,
                  }}
                />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[10px] font-bold text-black">اتجاه النص</label>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChange(
                { ...labelStyle, orientation: 'horizontal', offsetX: 0, offsetY: 0 },
                true
              )
            }
            className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
              orientation === 'horizontal'
                ? 'border-sky-700 bg-sky-100 text-black'
                : 'border-slate-300 bg-white text-black hover:bg-slate-100'
            }`}
          >
            أفقي (—)
          </button>
          <button
            type="button"
            onClick={() =>
              onChange(
                { ...labelStyle, orientation: 'vertical', offsetX: 0, offsetY: 0 },
                true
              )
            }
            className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
              orientation === 'vertical'
                ? 'border-sky-700 bg-sky-100 text-black'
                : 'border-slate-300 bg-white text-black hover:bg-slate-100'
            }`}
          >
            عمودي (|)
          </button>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[10px] font-bold text-black">نوع الخط</label>
        <select
          value={fontFamily}
          onChange={(e) => onChange({ ...labelStyle, fontFamily: e.target.value }, true)}
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
        >
          {CANVAS_FONT_OPTIONS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-black">
          <span>حجم الخط (px)</span>
          <span className="font-mono-tech font-extrabold text-sky-800">{fontSize}px</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={MIN_LABEL_FONT_SIZE}
            max={34}
            step={0.5}
            value={fontSize}
            onChange={(e) =>
              onChange({ ...labelStyle, fontSize: Number(e.target.value) }, false)
            }
            onMouseUp={(e) =>
              onChange(
                { ...labelStyle, fontSize: Number((e.target as HTMLInputElement).value) },
                true
              )
            }
            className="flex-1 accent-sky-700 cursor-pointer"
          />
          <input
            type="number"
            min={MIN_LABEL_FONT_SIZE}
            max={MAX_LABEL_FONT_SIZE}
            step={0.5}
            value={fontSize}
            onChange={(e) => {
              const raw = Number(e.target.value);
              const clamped = Number.isFinite(raw)
                ? Math.max(MIN_LABEL_FONT_SIZE, Math.min(MAX_LABEL_FONT_SIZE, raw))
                : defaultFontSize;
              onChange({ ...labelStyle, fontSize: clamped }, true);
            }}
            className="font-mono-tech w-14 rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-center text-[11px] font-bold text-black"
          />
        </div>
        <div className="mt-1.5 grid grid-cols-5 gap-1">
          {[4.5, 5.5, 7, 9, 12].map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => onChange({ ...labelStyle, fontSize: sz }, true)}
              className={`font-mono-tech rounded border py-0.5 text-[9.5px] font-bold transition cursor-pointer ${
                Math.abs(fontSize - sz) < 0.2
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-slate-300 bg-white text-black hover:bg-sky-50'
              }`}
            >
              {sz}px
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-black">
          <span>تباعد الأسطر (لمنع التصاق النص)</span>
          <span className="font-mono-tech font-extrabold text-sky-800">{lineHeight.toFixed(2)}×</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={MIN_TEXT_LINE_HEIGHT}
            max={MAX_TEXT_LINE_HEIGHT}
            step={0.05}
            value={lineHeight}
            onChange={(e) =>
              onChange(
                { ...labelStyle, lineHeight: normalizeTextLineHeight(Number(e.target.value)) },
                false
              )
            }
            onMouseUp={(e) =>
              onChange(
                {
                  ...labelStyle,
                  lineHeight: normalizeTextLineHeight(Number((e.target as HTMLInputElement).value)),
                },
                true
              )
            }
            className="flex-1 accent-sky-700 cursor-pointer"
          />
          <div className="flex items-center gap-1">
            {[1.3, 1.5, 1.85].map((presetVal) => (
              <button
                key={presetVal}
                type="button"
                onClick={() => onChange({ ...labelStyle, lineHeight: presetVal }, true)}
                className={`font-mono-tech rounded border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                  Math.abs(lineHeight - presetVal) < 0.03
                    ? 'border-sky-700 bg-sky-100 text-sky-900'
                    : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                }`}
              >
                {presetVal}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[10px] font-bold text-black">
          مكان النص السريع (أو اسحب النص مباشرة على المخطط)
        </label>
        <div className="flex flex-wrap gap-1">
          {presets.map((p) => {
            const active = Math.abs(offsetX - p.offsetX) <= 2 && Math.abs(offsetY - p.offsetY) <= 2;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() =>
                  onChange({ ...labelStyle, offsetX: p.offsetX, offsetY: p.offsetY }, true)
                }
                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                  active
                    ? 'border-sky-700 bg-sky-100 text-black'
                    : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-0.5 block text-[10px] font-bold text-black">إزاحة أفقية (X)</label>
          <input
            type="number"
            step={5}
            value={offsetX}
            onChange={(e) =>
              onChange({ ...labelStyle, offsetX: Number(e.target.value) || 0 }, false)
            }
            className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
          />
        </div>
        <div>
          <label className="mb-0.5 block text-[10px] font-bold text-black">إزاحة عمودية (Y)</label>
          <input
            type="number"
            step={5}
            value={offsetY}
            onChange={(e) =>
              onChange({ ...labelStyle, offsetY: Number(e.target.value) || 0 }, false)
            }
            className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
          />
        </div>
      </div>
    </div>
  );
};
import { getSwitchPowerAndPorts } from '../utils/bomCalculator';
import {
  computeRackPowerSummary,
  getIntraRackSwitchFeedLinks,
  isSameRackLink,
  RACK_MOUNT_TYPE_SPECS,
  RACK_POWER_SOURCE_LABELS,
  resolveRackMountType,
} from '../utils/rackPower';
import { DecimalInput } from './DecimalInput';
import {
  CABLE_ROUTE_COLORS,
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  CrossBuildingConnectionOption,
  formatJackLabel,
  getBuildingConnectableSources,
  getCableFullPoints,
  getCableRouteColor,
  getCrossBuildingConnectableSources,
  metersToPixels,
  pixelsToMeters,
  resolveBuildingElement,
  resolveCableAnchor,
} from '../utils/geometry';
import { formatDecimal } from '../utils/numberFormat';
import { getWallJackIdentitySummary } from '../utils/networkPointIdentity';

export const PropertiesPanel: React.FC = React.memo(() => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const deviceCatalog = usePlannerStore((s) => s.deviceCatalog);
  const deviceTypes = usePlannerStore((s) => s.deviceTypes);
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const setFloorplanViewMode = usePlannerStore((s) => s.setFloorplanViewMode);
  const facility = usePlannerStore((s) => s.facility);
  const canEditFacility = userHasPermission(currentUser, 'facility:edit');
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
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
  const toggleItemSelection = usePlannerStore((s) => s.toggleItemSelection);
  const clearSelection = usePlannerStore((s) => s.clearSelection);
  const moveSelectedItems = usePlannerStore((s) => s.moveSelectedItems);
  const duplicateSelectedItems = usePlannerStore((s) => s.duplicateSelectedItems);
  const alignSelectedItems = usePlannerStore((s) => s.alignSelectedItems);

  const openFacilityModal = usePlannerStore((s) => s.openFacilityModal);
  const switchSubFacility = usePlannerStore((s) => s.switchSubFacility);
  const switchSite = usePlannerStore((s) => s.switchSite);
  const addElement = usePlannerStore((s) => s.addElement);
  const updateElement = usePlannerStore((s) => s.updateElement);
  const applyHardwarePreset = usePlannerStore((s) => s.applyHardwarePreset);
  const updateRoom = usePlannerStore((s) => s.updateRoom);
  const addNetworkPointsToRoom = usePlannerStore((s) => s.addNetworkPointsToRoom);
  const reorderRoom = usePlannerStore((s) => s.reorderRoom);
  const updateAnnotation = usePlannerStore((s) => s.updateAnnotation);
  const updateBuildingSymbol = usePlannerStore((s) => s.updateBuildingSymbol);
  const syncVerticalCoreToAllFloors = usePlannerStore((s) => s.syncVerticalCoreToAllFloors);
  const convertRoomToBuildingSymbol = usePlannerStore((s) => s.convertRoomToBuildingSymbol);
  const convertBuildingSymbolToRoom = usePlannerStore((s) => s.convertBuildingSymbolToRoom);
  const selectedExtensionWingId = usePlannerStore((s) => s.selectedExtensionWingId);
  const setSelectedExtensionWing = usePlannerStore((s) => s.setSelectedExtensionWing);
  const updateBuildingExtension = usePlannerStore((s) => s.updateBuildingExtension);
  const removeBuildingExtension = usePlannerStore((s) => s.removeBuildingExtension);
  const populateBuildingExtension = usePlannerStore((s) => s.populateBuildingExtension);
  const addRoomToExtension = usePlannerStore((s) => s.addRoomToExtension);
  const createExtensionFromRooms = usePlannerStore((s) => s.createExtensionFromRooms);
  const assignRoomsToExtension = usePlannerStore((s) => s.assignRoomsToExtension);
  const generateRoomsOnActiveFloor = usePlannerStore((s) => s.generateRoomsOnActiveFloor);
  const quickInsertCorridor = usePlannerStore((s) => s.quickInsertCorridor);
  const updateActiveSiteMeta = usePlannerStore((s) => s.updateActiveSiteMeta);
  const deleteSelected = usePlannerStore((s) => s.deleteSelected);
  const deleteWall = usePlannerStore((s) => s.deleteWall);
  const addWall = usePlannerStore((s) => s.addWall);
  const splitRoomByWall = usePlannerStore((s) => s.splitRoomByWall);
  const setSelectedWall = usePlannerStore((s) => s.setSelectedWall);
  const deleteCable = usePlannerStore((s) => s.deleteCable);
  const reverseCableDirection = usePlannerStore((s) => s.reverseCableDirection);
  const updateWallEndpoints = usePlannerStore((s) => s.updateWallEndpoints);
  const autoConnectCable = usePlannerStore((s) => s.autoConnectCable);
  const startCableFromSwitch = usePlannerStore((s) => s.startCableFromSwitch);
  const insertCableWaypoint = usePlannerStore((s) => s.insertCableWaypoint);
  const removeCableWaypoint = usePlannerStore((s) => s.removeCableWaypoint);
  const setCablePresetRoute = usePlannerStore((s) => s.setCablePresetRoute);
  const updateCableMeta = usePlannerStore((s) => s.updateCableMeta);
  const setToolMode = usePlannerStore((s) => s.setToolMode);
  const activeCableType = usePlannerStore((s) => s.activeCableType);
  const setActiveCableType = usePlannerStore((s) => s.setActiveCableType);
  const setFloorplanOpacity = usePlannerStore((s) => s.setFloorplanOpacity);
  const setFloorplanImage = usePlannerStore((s) => s.setFloorplanImage);
  const setSelectedElement = usePlannerStore((s) => s.setSelectedElement);
  const setSelectedCable = usePlannerStore((s) => s.setSelectedCable);
  const setNetworkPointTestTarget = usePlannerStore((s) => s.setNetworkPointTestTarget);
  const setSelectedRoom = usePlannerStore((s) => s.setSelectedRoom);
  const setSelectedRoomIds = usePlannerStore((s) => s.setSelectedRoomIds);
  const setRoomsDepartment = usePlannerStore((s) => s.setRoomsDepartment);
  const mergeRooms = usePlannerStore((s) => s.mergeRooms);
  const layers = usePlannerStore((s) => s.layers);
  const toggleLayer = usePlannerStore((s) => s.toggleLayer);
  const setAllMeasurementsVisible = usePlannerStore((s) => s.setAllMeasurementsVisible);
  const copiedFloorSnapshot = usePlannerStore((s) => s.copiedFloorSnapshot);
  const copyActiveFloorPlan = usePlannerStore((s) => s.copyActiveFloorPlan);
  const pasteCopiedFloorPlanToActive = usePlannerStore((s) => s.pasteCopiedFloorPlanToActive);
  const cloneActiveFloorToTarget = usePlannerStore((s) => s.cloneActiveFloorToTarget);
  const lockedSiteIds = usePlannerStore((s) => s.lockedSiteIds);
  const isPlanLocked = usePlannerStore((s) => s.isPlanLocked);
  const togglePlanLocked = usePlannerStore((s) => s.togglePlanLocked);
  const reorderFloor = usePlannerStore((s) => s.reorderFloor);
  const sortBuildingFloorsArchitecturally = usePlannerStore(
    (s) => s.sortBuildingFloorsArchitecturally
  );

  const [activeRoomDoorIdx, setActiveRoomDoorIdx] = React.useState(0);

  const activeSite = React.useMemo(
    () => sites.find((s) => s.id === activeSiteId) ?? sites[0],
    [activeSiteId, sites]
  );
  const currentBuildingFloors = React.useMemo(
    () =>
      sites
        .filter((s) =>
          activeSite.subFacilityId ? s.subFacilityId === activeSite.subFacilityId : !s.subFacilityId
        )
        .slice()
        .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1)),
    [activeSite.subFacilityId, sites]
  );
  const selectedElement = activeSite.elements.find((e) => e.id === selectedElementId);
  const selectedCable = activeSite.cables.find((c) => c.id === selectedCableId);
  const selectedWall = activeSite.walls.find((w) => w.id === selectedWallId);
  const selectedRoom = activeSite.rooms.find((r) => r.id === selectedRoomId);
  const selectedAnnotation = (activeSite.annotations ?? []).find(
    (a) => a.id === selectedAnnotationId
  );
  const selectedBuildingSymbol = (activeSite.buildingSymbols ?? []).find(
    (b) => b.id === selectedBuildingSymbolId
  );
  const selectedExtensionWing = (activeSite.buildingExtensions ?? []).find(
    (e) => e.id === selectedExtensionWingId
  );

  const totalSelectedCount =
    selectedElementIds.length +
    selectedCableIds.length +
    selectedWallIds.length +
    selectedRoomIds.length +
    selectedDeskIds.length +
    selectedAnnotationIds.length +
    selectedBuildingSymbolIds.length;
  const isMultiSelectActive = totalSelectedCount >= 2;

  const racks = React.useMemo(
    () => activeSite.elements.filter((e) => e.type === 'rack'),
    [activeSite.elements]
  );
  const siblingSites = sites;
  const buildingElements = React.useMemo(() => sites.flatMap((s) => s.elements), [sites]);
  const buildingCables = React.useMemo(() => sites.flatMap((s) => s.cables), [sites]);
  const buildingConnectables = React.useMemo(
    () => getBuildingConnectableSources(activeSite, sites, ['switch', 'fiber']),
    [activeSite, sites]
  );
  const buildingSwitchSources = React.useMemo(
    () => buildingConnectables.filter((opt) => opt.element.type === 'switch'),
    [buildingConnectables]
  );
  const sameFloorSwitchSources = React.useMemo(
    () => buildingSwitchSources.filter((opt) => !opt.isCrossFloor),
    [buildingSwitchSources]
  );
  const crossFloorSwitchSources = React.useMemo(
    () => buildingSwitchSources.filter((opt) => opt.isCrossFloor),
    [buildingSwitchSources]
  );
  const buildingRacks = React.useMemo(
    () => getBuildingConnectableSources(activeSite, sites, ['rack']),
    [activeSite, sites]
  );
  const crossBuildingConnectables: CrossBuildingConnectionOption[] = React.useMemo(
    () =>
      getCrossBuildingConnectableSources(
        activeSite,
        sites,
        subFacilities,
        ['switch', 'fiber'],
        selectedElement?.id
      ),
    [activeSite, selectedElement?.id, sites, subFacilities]
  );
  const togglePropertiesSidebar = usePlannerStore((s) => s.togglePropertiesSidebar);

  const [connectorCableType, setConnectorCableType] = React.useState<CableType>('Cat6');
  const [connectorExtensionMethod, setConnectorExtensionMethod] =
    React.useState<CableExtensionMethod>('indoor_tray');
  const [connectorInterBuildingMeters, setConnectorInterBuildingMeters] = React.useState<number>(
    DEFAULT_INTER_BUILDING_METERS
  );
  const [connectorInterBuildingDirectionDeg, setConnectorInterBuildingDirectionDeg] =
    React.useState<number>(90);
  const [pendingTrunkTargetId, setPendingTrunkTargetId] = React.useState<string>('');
  const [trunkConnectDirection, setTrunkConnectDirection] = React.useState<'feed_peer' | 'fed_by_peer'>(
    'feed_peer'
  );
  const [rackFeedSourceId, setRackFeedSourceId] = React.useState<string>('');
  const [rackFeedTargetId, setRackFeedTargetId] = React.useState<string>('');
  const [rackFeedCableType, setRackFeedCableType] = React.useState<CableType>('Cat6A');
  const [autoFeedNewRackSwitch, setAutoFeedNewRackSwitch] = React.useState<boolean>(true);
  const [mergePeerIds, setMergePeerIds] = React.useState<string[]>([]);
  const [panelMergeZoneKind, setPanelMergeZoneKind] = React.useState<RoomZoneKind>('space');
  const [roomConvertTarget, setRoomConvertTarget] =
    React.useState<BuildingSymbolType>('gypsum_partition');
  const [extPopulateCount, setExtPopulateCount] = React.useState<number>(2);
  const [panelMergeMode, setPanelMergeMode] = React.useState<RoomMergeMode>('exact');
  const [panelMergeName, setPanelMergeName] = React.useState('');
  const [roomProvisionCount, setRoomProvisionCount] = React.useState<number>(2);
  const [roomProvisionPresetId, setRoomProvisionPresetId] = React.useState<string>(
    'wallbox-faceplate-single'
  );
  const [roomProvisionExtMethod, setRoomProvisionExtMethod] =
    React.useState<CableExtensionMethod>('conduit_wall');
  const [roomProvisionSwitchId, setRoomProvisionSwitchId] = React.useState<string>('');
  const [roomBoundaryTab, setRoomBoundaryTab] = React.useState<'angle' | 'opening' | 'free'>(
    'angle'
  );
  const [openingEdgeIndex, setOpeningEdgeIndex] = React.useState<number>(2);
  const [openingKind, setOpeningKind] = React.useState<RoomWallOpeningKind>('passage');
  const [openingWidthM, setOpeningWidthM] = React.useState<number>(1.6);
  const [notchSide, setNotchSide] = React.useState<BuildingFacadeSide>('front');
  const [notchPosition, setNotchPosition] = React.useState<'start' | 'center' | 'end'>('center');
  const [notchWidthM, setNotchWidthM] = React.useState<number>(2);
  const [notchDepthM, setNotchDepthM] = React.useState<number>(1.2);
  const [notchOpenBackWall, setNotchOpenBackWall] = React.useState<boolean>(true);
  const [splitEdgeIdx, setSplitEdgeIdx] = React.useState<number>(0);

  React.useEffect(() => {
    if (!selectedRoom) {
      setMergePeerIds([]);
      return;
    }
    const extraSelected = selectedRoomIds.filter((rid) => rid !== selectedRoom.id);
    setMergePeerIds(extraSelected);
    setPanelMergeZoneKind(selectedRoom.zoneKind ?? 'space');
    setPanelMergeName('');
  }, [selectedRoom?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!selectedElement) return;
    const existing = activeSite.cables.find((c) => c.targetElementId === selectedElement.id);
    const isCrossBld = existing
      ? crossBuildingConnectables.some((o) => o.element.id === existing.sourceSwitchId)
      : selectedElement.connectedSwitchId
      ? crossBuildingConnectables.some((o) => o.element.id === selectedElement.connectedSwitchId)
      : false;
    const isCrossFlr = existing
      ? crossFloorSwitchSources.some((o) => o.element.id === existing.sourceSwitchId)
      : selectedElement.connectedSwitchId
      ? crossFloorSwitchSources.some((o) => o.element.id === selectedElement.connectedSwitchId)
      : false;
    const nextType: CableType =
      existing?.cableType ??
      (selectedElement.type === 'fiber'
        ? selectedElement.cableType ?? 'SMF_OS2'
        : selectedElement.type === 'switch'
        ? isCrossBld
          ? 'SMF_OS2'
          : 'Cat6A'
        : 'Cat6');
    const nextExt: CableExtensionMethod =
      existing?.extensionMethod ?? resolveDefaultExtensionMethod(nextType, isCrossBld, isCrossFlr);
    setConnectorCableType(nextType);
    setConnectorExtensionMethod(nextExt);
    setConnectorInterBuildingMeters(existing?.interBuildingMeters ?? DEFAULT_INTER_BUILDING_METERS);
    setConnectorInterBuildingDirectionDeg(existing?.interBuildingDirectionDeg ?? 90);
    setPendingTrunkTargetId('');
  }, [selectedElement?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <aside className="flex h-full min-h-0 w-80 shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white text-black">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-sky-700" />
          <h2 className="text-sm font-bold text-black">لوحة الخصائص</h2>
        </div>

        <div className="flex items-center gap-1.5">
          {!isPlanLocked &&
            (totalSelectedCount > 0 ||
              selectedElement ||
              selectedCable ||
              selectedWall ||
              selectedRoom ||
              selectedAnnotation ||
              selectedBuildingSymbol ||
              selectedExtensionWing) && (
            <button
              type="button"
              onClick={deleteSelected}
              title={isMultiSelectActive ? 'حذف جميع العناصر المحددة' : 'حذف العنصر المحدد'}
              className="flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{isMultiSelectActive ? `حذف (${totalSelectedCount})` : 'حذف'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={togglePropertiesSidebar}
            title="إخفاء لوحة الخصائص لتوسيع مساحة عرض المخطط"
            aria-label="إخفاء لوحة الخصائص"
            className="rounded-md border border-slate-300 bg-white p-1 text-neutral-700 hover:border-sky-500 hover:bg-sky-50 hover:text-sky-800 transition cursor-pointer"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        {isPlanLocked && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-950">
            <span className="flex items-center gap-1.5 min-w-0">
              <Lock className="h-3.5 w-3.5 shrink-0 text-rose-700" />
              <span className="truncate">مخطط «{activeSite.name}» مقفل — للعرض فقط</span>
            </span>
            <button
              type="button"
              onClick={() => togglePlanLocked()}
              className="shrink-0 rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-rose-700 transition cursor-pointer"
            >
              إلغاء القفل
            </button>
          </div>
        )}
        <fieldset
          disabled={isPlanLocked}
          className="m-0 min-w-0 space-y-4 border-0 p-0 disabled:opacity-80"
        >
        {/* MULTI-SELECTION SUMMARY & BULK ACTIONS PANEL (Ctrl / Cmd + Click) */}
        {isMultiSelectActive && (() => {
          const summaryItems: Array<{
            kind:
              | 'room'
              | 'element'
              | 'buildingSymbol'
              | 'annotation'
              | 'wall'
              | 'cable'
              | 'desk';
            id: string;
            label: string;
            badge: string;
          }> = [];
          activeSite.rooms
            .filter((r) => selectedRoomIds.includes(r.id))
            .forEach((r) =>
              summaryItems.push({ kind: 'room', id: r.id, label: r.name, badge: 'غرفة' })
            );
          activeSite.elements
            .filter((el) => selectedElementIds.includes(el.id))
            .forEach((el) =>
              summaryItems.push({ kind: 'element', id: el.id, label: el.name, badge: 'جهاز' })
            );
          (activeSite.buildingSymbols ?? [])
            .filter((sym) => selectedBuildingSymbolIds.includes(sym.id))
            .forEach((sym) =>
              summaryItems.push({
                kind: 'buildingSymbol',
                id: sym.id,
                label: sym.name,
                badge: 'رمز معماري',
              })
            );
          (activeSite.annotations ?? [])
            .filter((ann) => selectedAnnotationIds.includes(ann.id))
            .forEach((ann) =>
              summaryItems.push({
                kind: 'annotation',
                id: ann.id,
                label: ann.title || ann.text.slice(0, 22) || 'نص',
                badge: 'نص',
              })
            );
          activeSite.walls
            .filter((w) => selectedWallIds.includes(w.id))
            .forEach((w, idx) =>
              summaryItems.push({ kind: 'wall', id: w.id, label: `جدار #${idx + 1}`, badge: 'جدار' })
            );
          activeSite.cables
            .filter((c) => selectedCableIds.includes(c.id))
            .forEach((c) =>
              summaryItems.push({
                kind: 'cable',
                id: c.id,
                label: `كابل ${c.cableType}`,
                badge: 'كابل',
              })
            );
          activeSite.desks
            .filter((d) => selectedDeskIds.includes(d.id))
            .forEach((d) =>
              summaryItems.push({ kind: 'desk', id: d.id, label: d.name, badge: 'مكتب' })
            );

          return (
            <div className="space-y-3 rounded-2xl border border-indigo-300 bg-indigo-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-indigo-950">
                    التحديد المتعدد ({totalSelectedCount} عناصر)
                  </div>
                  <div className="text-[10px] font-semibold text-indigo-800">
                    اضغط Ctrl أو ⌘ + نقر لإضافة أو إزالة أي عنصر، واسحب لتحريك المجموعة معاً
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="shrink-0 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-[10px] font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                >
                  إلغاء
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-black">محاذاة وتوزيع العناصر المحددة</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { mode: 'right', label: 'محاذاة يمين' },
                      { mode: 'centerX', label: 'توسيط عمودي' },
                      { mode: 'left', label: 'محاذاة يسار' },
                      { mode: 'top', label: 'محاذاة أعلى' },
                      { mode: 'centerY', label: 'توسيط أفقي' },
                      { mode: 'bottom', label: 'محاذاة أسفل' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.mode}
                      type="button"
                      onClick={() => alignSelectedItems(btn.mode)}
                      className="rounded-lg border border-slate-300 bg-white py-1 text-[10px] font-bold text-black hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
                {totalSelectedCount >= 3 && (
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => alignSelectedItems('distributeX')}
                      className="rounded-lg border border-indigo-300 bg-white py-1 text-[10px] font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                    >
                      توزيع أفقي متساوٍ
                    </button>
                    <button
                      type="button"
                      onClick={() => alignSelectedItems('distributeY')}
                      className="rounded-lg border border-indigo-300 bg-white py-1 text-[10px] font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                    >
                      توزيع عمودي متساوٍ
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-black">تحريك المجموعة (أو بأسهم لوحة المفاتيح)</div>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => moveSelectedItems(0, -10, true)}
                    className="rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    ↑ أعلى
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSelectedItems(0, 10, true)}
                    className="rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    ↓ أسفل
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSelectedItems(10, 0, true)}
                    className="rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    → يمين
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSelectedItems(-10, 0, true)}
                    className="rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                  >
                    ← يسار
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={duplicateSelectedItems}
                  className="rounded-xl bg-sky-700 py-1.5 text-[11px] font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  تكرار الكل
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="rounded-xl bg-rose-600 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  حذف ({totalSelectedCount})
                </button>
              </div>
              {selectedRoomIds.length >= 1 && (
                <button
                  type="button"
                  onClick={() => createExtensionFromRooms(selectedRoomIds)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-teal-400 bg-teal-50 px-2.5 py-2 text-[11px] font-extrabold text-teal-950 hover:bg-teal-100 transition cursor-pointer"
                >
                  <span>
                    🏗️ تحويل الغرف والممرات المحددة ({selectedRoomIds.length}) إلى جزء مستحدث (دور واحد)
                  </span>
                </button>
              )}

              {summaryItems.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto border-t border-indigo-200 pt-2">
                  {summaryItems.map((item) => (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px]"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-indigo-900">
                          {item.badge}
                        </span>
                        <span className="truncate font-bold text-black">{item.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleItemSelection(item.kind, item.id)}
                        title="إزالة هذا العنصر من التحديد"
                        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* CASE 0.25: Selected Attached Single-Story Extension / Annex Wing */}
        {!selectedRoom && selectedExtensionWing && (() => {
          const ppm = Math.max(1, activeSite.pixelsPerMeter || 25);
          const wM = pixelsToMeters(selectedExtensionWing.width, ppm);
          const hM = pixelsToMeters(selectedExtensionWing.height, ppm);
          const usage = computeExtensionWingAreaUsage(
            selectedExtensionWing,
            activeSite.rooms,
            activeSite.buildingSymbols,
            ppm,
            activeSite.buildingFootprint
          );
          const isSingle = isSingleStoryExtension(selectedExtensionWing);
          const usedPct = Math.min(100, usage.utilizationPercent);
          const extRoomsList = activeSite.rooms.filter(
            (r) =>
              resolveRoomExtensionWingId(
                r,
                [selectedExtensionWing],
                activeSite.buildingFootprint
              ) === selectedExtensionWing.id
          );

          return (
            <div className="space-y-3.5">
              <div className="flex items-center gap-2.5 rounded-xl border border-teal-300 bg-teal-50/80 p-3">
                <Building2 className="h-5 w-5 text-teal-700 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-extrabold text-teal-950">
                    {selectedExtensionWing.name}
                  </div>
                  <div className="font-mono-tech text-[10px] font-bold text-teal-800">
                    {isSingle ? 'دور واحد فقط (خارج مسطح المبنى الرئيسي)' : `${selectedExtensionWing.storiesCount} أدوار`} •{' '}
                    {formatDecimal(wM, 1)}×{formatDecimal(hM, 1)}م ({formatDecimal(usage.totalAreaM2, 1)} م²)
                  </div>
                </div>
              </div>

              {/* Dedicated Area Usage Meter for this Extension Wing */}
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[10.5px]">
                <div className="flex items-center justify-between font-extrabold text-slate-900">
                  <span>استغلال الجزء المستحدث ({usage.utilizationPercent}%)</span>
                  <span
                    className={`font-mono-tech ${
                      usage.overAreaM2 > 0 ? 'text-rose-700' : 'text-teal-800'
                    }`}
                  >
                    {usage.overAreaM2 > 0
                      ? `تجاوز +${formatDecimal(usage.overAreaM2, 1)}م²`
                      : `متبقي: ${formatDecimal(usage.remainingAreaM2, 1)}م²`}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-teal-600 transition-all"
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                  <span>الغرف والممرات: {usage.roomsCount} ({formatDecimal(usage.roomsAreaM2, 1)}م²)</span>
                  <span>المساحة: {formatDecimal(usage.totalAreaM2, 1)}م²</span>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">
                  اسم الجزء المستحدث / الملحق
                </label>
                <input
                  type="text"
                  value={selectedExtensionWing.name}
                  onChange={(e) =>
                    updateBuildingExtension(selectedExtensionWing.id, { name: e.target.value }, false)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-700">
                    جهة الالتصاق بالمبنى
                  </span>
                  <select
                    value={selectedExtensionWing.attachSide}
                    onChange={(e) =>
                      updateBuildingExtension(selectedExtensionWing.id, {
                        attachSide: e.target.value as BuildingExtensionSide,
                        alignment:
                          selectedExtensionWing.alignment === 'custom'
                            ? 'center'
                            : selectedExtensionWing.alignment ?? 'center',
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black"
                  >
                    {(Object.keys(BUILDING_EXTENSION_SIDE_LABELS) as BuildingExtensionSide[]).map(
                      (side) => (
                        <option key={side} value={side}>
                          {BUILDING_EXTENSION_SIDE_LABELS[side]}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-700">
                    المحاذاة على الجدار
                  </span>
                  <select
                    value={
                      selectedExtensionWing.alignment === 'custom'
                        ? 'center'
                        : selectedExtensionWing.alignment ?? 'center'
                    }
                    onChange={(e) =>
                      updateBuildingExtension(selectedExtensionWing.id, {
                        alignment: e.target.value as Exclude<BuildingExtensionAlignment, 'custom'>,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black"
                  >
                    {(
                      Object.keys(BUILDING_EXTENSION_ALIGNMENT_LABELS) as Array<
                        Exclude<BuildingExtensionAlignment, 'custom'>
                      >
                    ).map((al) => (
                      <option key={al} value={al}>
                        {BUILDING_EXTENSION_ALIGNMENT_LABELS[al]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="mb-1 block text-[10.5px] font-bold text-slate-700">العرض (م)</span>
                  <input
                    type="number"
                    min={2}
                    max={150}
                    step={0.5}
                    value={Math.round(wM * 10) / 10}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 2) {
                        updateBuildingExtension(selectedExtensionWing.id, { widthMeters: v });
                      }
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10.5px] font-bold text-slate-700">العمق (م)</span>
                  <input
                    type="number"
                    min={2}
                    max={150}
                    step={0.5}
                    value={Math.round(hM * 10) / 10}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 2) {
                        updateBuildingExtension(selectedExtensionWing.id, { depthMeters: v });
                      }
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10.5px] font-bold text-slate-700">إزاحة (م)</span>
                  <input
                    type="number"
                    min={-100}
                    max={100}
                    step={0.5}
                    value={selectedExtensionWing.edgeOffsetMeters ?? 0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) {
                        updateBuildingExtension(selectedExtensionWing.id, { edgeOffsetMeters: v });
                      }
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                  />
                </label>
              </div>

              {/* Single-Story Isolation & Architectural Connection Settings */}
              <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/45 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-teal-950">عدد أدوار الجزء المستحدث</span>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={selectedExtensionWing.storiesCount || 1}
                    onChange={(e) => {
                      const n = Math.max(1, Math.min(6, Math.round(Number(e.target.value) || 1)));
                      updateBuildingExtension(selectedExtensionWing.id, {
                        storiesCount: n,
                        singleStoryOnly: n <= 1,
                      });
                    }}
                    className="font-mono-tech w-16 rounded-lg border border-teal-300 bg-white px-2 py-1 text-center font-extrabold text-teal-950"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] font-bold text-teal-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedExtensionWing.connectedToMainBuilding !== false}
                    onChange={(e) =>
                      updateBuildingExtension(selectedExtensionWing.id, {
                        connectedToMainBuilding: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 accent-teal-700 cursor-pointer"
                  />
                  <span>مرتبط بالمبنى الرئيسي (ممر عبور مفتوح على الجدار المشترك)</span>
                </label>
                {selectedExtensionWing.connectedToMainBuilding !== false && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] font-bold text-slate-700">عرض ممر الربط (م)</span>
                    <input
                      type="number"
                      min={1.2}
                      max={8}
                      step={0.2}
                      value={
                        selectedExtensionWing.connectorWidthMeters ??
                        DEFAULT_EXTENSION_CONNECTOR_WIDTH_M
                      }
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 1.2) {
                          updateBuildingExtension(selectedExtensionWing.id, {
                            connectorWidthMeters: Math.min(8, Math.round(v * 10) / 10),
                          });
                        }
                      }}
                      className="font-mono-tech w-20 rounded-lg border border-teal-300 bg-white px-2 py-0.5 text-center text-xs font-bold"
                    />
                  </div>
                )}
              </div>

              {/* Build Connected Corridors & Rooms inside this Extension Wing */}
              <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
                <div className="text-xs font-extrabold text-sky-950">
                  بناء الغرف والممرات المرتبطة داخل الجزء المستحدث
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => addRoomToExtension(selectedExtensionWing.id, 'room')}
                    className="rounded-lg border border-teal-300 bg-white px-2 py-1.5 text-[11px] font-extrabold text-teal-950 hover:bg-teal-100 transition cursor-pointer"
                  >
                    + إضافة غرفة
                  </button>
                  <button
                    type="button"
                    onClick={() => addRoomToExtension(selectedExtensionWing.id, 'corridor')}
                    className="rounded-lg border border-sky-300 bg-white px-2 py-1.5 text-[11px] font-extrabold text-sky-950 hover:bg-sky-100 transition cursor-pointer"
                  >
                    + إضافة ممر ربط
                  </button>
                </div>
                <div className="flex items-center gap-1.5 pt-1 border-t border-sky-200">
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={extPopulateCount}
                    onChange={(e) =>
                      setExtPopulateCount(Math.max(1, Math.min(12, Math.round(Number(e.target.value) || 2))))
                    }
                    className="font-mono-tech w-14 rounded-lg border border-sky-300 bg-white px-2 py-1 text-center text-xs font-bold"
                    title="عدد الغرف"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      populateBuildingExtension(selectedExtensionWing.id, {
                        roomsCount: extPopulateCount,
                        includeCorridor: true,
                        replaceExisting: extRoomsList.length > 0,
                      })
                    }
                    className="flex-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-teal-800 transition cursor-pointer"
                  >
                    توزيع ممر ربط + {extPopulateCount} غرف
                  </button>
                </div>
                {extRoomsList.length > 0 && (
                  <div className="max-h-28 space-y-1 overflow-y-auto pt-1 border-t border-sky-200">
                    {extRoomsList.map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => setSelectedRoom(rm.id)}
                        className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-900 hover:border-teal-400 hover:bg-teal-50 cursor-pointer"
                      >
                        <span className="truncate">{rm.name}</span>
                        <span className="shrink-0 text-[9.5px] text-teal-800">
                          {getRoomZoneSpec(rm.zoneKind).labelAr}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => removeBuildingExtension(selectedExtensionWing.id, false)}
                  className="rounded-xl border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10.5px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                >
                  إزالة الإطار (مع بقاء الغرف)
                </button>
                <button
                  type="button"
                  onClick={() => removeBuildingExtension(selectedExtensionWing.id, true)}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-2 py-1.5 text-[10.5px] font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  حذف الملحق وغرفه
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedExtensionWing(null)}
                className="w-full rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء التحديد
              </button>
            </div>
          );
        })()}

        {/* CASE 0: Selected Room */}
        {selectedRoom && (() => {
          const widthM = pixelsToMeters(selectedRoom.width, activeSite.pixelsPerMeter);
          const heightM = pixelsToMeters(selectedRoom.height, activeSite.pixelsPerMeter);
          const areaM2 = getRoomAreaSqMeters(selectedRoom, activeSite.pixelsPerMeter);
          const zoneSpec = getRoomZoneSpec(selectedRoom.zoneKind);
          const validRoomIds = new Set(activeSite.rooms.map((r) => r.id));
          const roomElements = activeSite.elements.filter((el) =>
            el.roomId && validRoomIds.has(el.roomId)
              ? el.roomId === selectedRoom.id
              : findContainingRoomId(el.x, el.y, activeSite.rooms, 12) === selectedRoom.id
          );
          const otherRoomsOnFloor = activeSite.rooms.filter((r) => r.id !== selectedRoom.id);
          const touchingRooms = otherRoomsOnFloor.filter((r) =>
            areRoomsTouchingOrOverlapping(selectedRoom, r)
          );

          return (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-300 bg-slate-50 p-3">
                <DoorOpen className="h-5 w-5 text-sky-700" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-extrabold text-black">
                    {selectedRoom.name}
                  </div>
                  <div className="font-mono-tech text-[10px] font-semibold text-neutral-800">
                    {zoneSpec.labelAr} • {formatDecimal(widthM, 1)}m × {formatDecimal(heightM, 1)}m •{' '}
                    {formatDecimal(areaM2, 1)} m²
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">اسم الغرفة / المساحة</label>
                <input
                  type="text"
                  value={selectedRoom.name}
                  onChange={(e) => updateRoom(selectedRoom.id, { name: e.target.value }, false)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">
                  تصنيف المربع / المساحة الهندسية
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {ROOM_ZONE_LIST.map((z) => {
                    const active = (selectedRoom.zoneKind ?? 'room') === z.kind;
                    return (
                      <button
                        key={z.kind}
                        type="button"
                        onClick={() => updateRoom(selectedRoom.id, { zoneKind: z.kind })}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          active
                            ? 'border-sky-700 bg-sky-50 text-sky-950'
                            : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                        }`}
                      >
                        {z.labelAr}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Room Boundary Editor: Angle / Wall Opening & Cutout / Free Vertex Editing */}
              {(() => {
                const roomPpm = Math.max(5, activeSite.pixelsPerMeter || 25);
                const boundaryGeom = computeRoomBoundaryGeometry(selectedRoom, roomPpm);
                const edgesCount = boundaryGeom.edges.length;
                const safeOpeningEdgeIdx = Math.max(0, Math.min(edgesCount - 1, openingEdgeIndex));
                const safeSplitEdgeIdx = Math.max(0, Math.min(edgesCount - 1, splitEdgeIdx));
                const selectedEdgeInfo = boundaryGeom.edges[safeOpeningEdgeIdx] ?? boundaryGeom.edges[0];
                const currentAngled =
                  selectedRoom.angledFacade && selectedRoom.angledFacade.shape !== 'rectangular'
                    ? selectedRoom.angledFacade
                    : null;
                const roomAngledAnalysis = analyzeAngledFacade(
                  widthM,
                  heightM,
                  currentAngled,
                  roomPpm
                );
                const defaultCutM = Math.max(
                  0.5,
                  Math.min(6, Math.round(Math.min(widthM, heightM) * 0.35 * 10) / 10)
                );

                const applyRoomAngledFacade = (
                  nextCfg: BuildingAngledFacadeConfig | null,
                  pushUndo = true
                ) => {
                  if (!nextCfg || nextCfg.shape === 'rectangular') {
                    updateRoom(
                      selectedRoom.id,
                      {
                        angledFacade: null,
                        outlinePoints: undefined,
                        openWallEdges: (selectedRoom.openWallEdges ?? []).filter((idx) => idx < 4),
                        wallOpenings: (selectedRoom.wallOpenings ?? []).filter(
                          (op) => op.edgeIndex < 4
                        ),
                      },
                      pushUndo
                    );
                    return;
                  }
                  const nextOutline = buildAngledFacadeOutlinePoints(
                    selectedRoom.width,
                    selectedRoom.height,
                    roomPpm,
                    nextCfg
                  );
                  const nextEdgeCount = nextOutline?.length ?? 4;
                  // Replace the old boundary cleanly with the new angled boundary (pruning stale out-of-range edges)
                  updateRoom(
                    selectedRoom.id,
                    {
                      angledFacade: nextCfg,
                      outlinePoints: nextOutline,
                      openWallEdges: (selectedRoom.openWallEdges ?? []).filter(
                        (idx) => idx < nextEdgeCount
                      ),
                      wallOpenings: (selectedRoom.wallOpenings ?? []).filter(
                        (op) => op.edgeIndex < nextEdgeCount
                      ),
                    },
                    pushUndo
                  );
                };

                const patchRoomAngledFacade = (
                  patch: Partial<BuildingAngledFacadeConfig>,
                  pushUndo = true
                ) => {
                  const base: BuildingAngledFacadeConfig = currentAngled ?? {
                    shape: 'corner_chamfer',
                    facadeSide: 'front',
                    corner: 'right',
                    cutWidthMeters: defaultCutM,
                    cutDepthMeters: defaultCutM,
                    bayDirection: 'outward',
                  };
                  applyRoomAngledFacade({ ...base, ...patch }, pushUndo);
                };

                const toggleEdgeOpen = (edgeIdx: number) => {
                  const curr = selectedRoom.openWallEdges ?? [];
                  const exists = curr.includes(edgeIdx);
                  const nextOpenEdges = exists
                    ? curr.filter((idx) => idx !== edgeIdx)
                    : [...curr, edgeIdx];
                  const nextOpenings = exists
                    ? selectedRoom.wallOpenings ?? []
                    : (selectedRoom.wallOpenings ?? []).filter((op) => op.edgeIndex !== edgeIdx);
                  updateRoom(
                    selectedRoom.id,
                    {
                      openWallEdges: nextOpenEdges,
                      wallOpenings: nextOpenings,
                    },
                    true
                  );
                };

                const handleAddWallOpening = () => {
                  const newOp: RoomWallOpening = {
                    id: createRoomWallOpeningId(),
                    edgeIndex: safeOpeningEdgeIdx,
                    offsetRatio: 0.5,
                    widthMeters: Math.max(0.4, Math.min(30, Number(openingWidthM) || 1.4)),
                    kind: openingKind,
                    label: ROOM_WALL_OPENING_KIND_META[openingKind].shortLabelAr,
                  };
                  // If the edge was fully open, re-enable it with ONLY this specific carved opening
                  const nextOpenEdges = (selectedRoom.openWallEdges ?? []).filter(
                    (idx) => idx !== safeOpeningEdgeIdx
                  );
                  updateRoom(
                    selectedRoom.id,
                    {
                      openWallEdges: nextOpenEdges,
                      wallOpenings: [...(selectedRoom.wallOpenings ?? []), newOp],
                    },
                    true
                  );
                };

                const updateWallOpeningItem = (
                  opId: string,
                  patch: Partial<RoomWallOpening>,
                  pushUndo = true
                ) => {
                  const nextList = (selectedRoom.wallOpenings ?? []).map((op) =>
                    op.id === opId ? { ...op, ...patch } : op
                  );
                  updateRoom(selectedRoom.id, { wallOpenings: nextList }, pushUndo);
                };

                const removeWallOpeningItem = (opId: string) => {
                  const nextList = (selectedRoom.wallOpenings ?? []).filter(
                    (op) => op.id !== opId
                  );
                  updateRoom(selectedRoom.id, { wallOpenings: nextList }, true);
                };

                const handleApplyRecessedNotch = () => {
                  const { outlinePoints, notchBackEdgeIndex } = buildRecessedNotchBoundary(
                    selectedRoom.width,
                    selectedRoom.height,
                    roomPpm,
                    {
                      side: notchSide,
                      position: notchPosition,
                      widthMeters: notchWidthM,
                      depthMeters: notchDepthM,
                    }
                  );
                  // Completely remove the old straight wall & replace with the new recessed cutout boundary
                  updateRoom(
                    selectedRoom.id,
                    {
                      angledFacade: null,
                      outlinePoints,
                      openWallEdges: notchOpenBackWall ? [notchBackEdgeIndex] : [],
                      wallOpenings: [],
                    },
                    true
                  );
                };

                const handleEnableFreeVertexEdit = () => {
                  if (selectedRoom.outlinePoints && selectedRoom.outlinePoints.length >= 3) return;
                  updateRoom(
                    selectedRoom.id,
                    {
                      outlinePoints: getRoomLocalBoundaryVertices(selectedRoom),
                      dimensionsLocked: false,
                    },
                    true
                  );
                };

                const handleSplitSelectedEdge = () => {
                  const res = splitRoomBoundaryEdge(selectedRoom, safeSplitEdgeIdx);
                  updateRoom(
                    selectedRoom.id,
                    {
                      angledFacade: null,
                      outlinePoints: res.outlinePoints,
                      openWallEdges: res.openWallEdges,
                      wallOpenings: res.wallOpenings,
                      dimensionsLocked: false,
                    },
                    true
                  );
                };

                const handleDeleteVertex = (vIdx: number) => {
                  const next = deleteRoomBoundaryVertex(selectedRoom, vIdx);
                  if (!next) return;
                  updateRoom(
                    selectedRoom.id,
                    {
                      angledFacade: null,
                      ...next,
                    },
                    true
                  );
                };

                const handleResetBoundaryToRect = () => {
                  updateRoom(
                    selectedRoom.id,
                    {
                      angledFacade: null,
                      outlinePoints: undefined,
                      openWallEdges: [],
                      wallOpenings: [],
                    },
                    true
                  );
                };

                const openingsTotalCount =
                  (selectedRoom.wallOpenings?.length ?? 0) +
                  (selectedRoom.openWallEdges?.length ?? 0);

                return (
                  <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/60 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-950">
                        ◿ تعديل حدود الغرفة (زاوية / فتحة / إزالة جدار)
                      </span>
                      {roomAngledAnalysis.isAngled ? (
                        <span className="font-mono-tech rounded bg-amber-600 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                          زاوية {formatDecimal(roomAngledAnalysis.primaryAngleDeg, 1)}°
                        </span>
                      ) : openingsTotalCount > 0 ? (
                        <span className="rounded bg-sky-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                          {openingsTotalCount} فتحة
                        </span>
                      ) : (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700">
                          {boundaryGeom.vertices.length} أضلاع
                        </span>
                      )}
                    </div>

                    <p className="text-[10px] font-semibold text-amber-950/90 leading-relaxed">
                      يُزال الحدّ القديم تماماً ويُستبدل بالحدود الجديدة عند تعديل زاوية أو عمل فتحة
                      أو إزالة جدار (2D و2.5D والطباعة).
                    </p>

                    {/* 3-Tab Boundary Mode Switcher */}
                    <div className="grid grid-cols-3 gap-1 rounded-lg border border-amber-200 bg-white p-0.5 text-[10px] font-extrabold">
                      <button
                        type="button"
                        onClick={() => setRoomBoundaryTab('angle')}
                        className={`rounded-md py-1 px-1 cursor-pointer ${
                          roomBoundaryTab === 'angle'
                            ? 'bg-amber-600 text-white'
                            : 'text-slate-800 hover:bg-amber-50'
                        }`}
                      >
                        ◿ زاوية
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoomBoundaryTab('opening')}
                        className={`rounded-md py-1 px-1 cursor-pointer ${
                          roomBoundaryTab === 'opening'
                            ? 'bg-sky-700 text-white'
                            : 'text-slate-800 hover:bg-sky-50'
                        }`}
                      >
                        فتحة / إزالة حدّ
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoomBoundaryTab('free')}
                        className={`rounded-md py-1 px-1 cursor-pointer ${
                          roomBoundaryTab === 'free'
                            ? 'bg-indigo-700 text-white'
                            : 'text-slate-800 hover:bg-indigo-50'
                        }`}
                      >
                        تحرير حر
                      </button>
                    </div>

                    {/* Live Boundary SVG Preview showing ONLY the new actual walls & openings (no old ghost border!) */}
                    {(() => {
                      const svgW = 136;
                      const svgH = 72;
                      const pad = 8;
                      const rw = Math.max(1, selectedRoom.width);
                      const rh = Math.max(1, selectedRoom.height);
                      const sc = Math.min((svgW - pad * 2) / rw, (svgH - pad * 2) / rh);
                      const ox = (svgW - rw * sc) / 2;
                      const oy = (svgH - rh * sc) / 2;
                      const polyPts = boundaryGeom.vertices
                        .map((p) => `${(ox + p.x * sc).toFixed(1)},${(oy + p.y * sc).toFixed(1)}`)
                        .join(' ');
                      return (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2 py-1.5">
                          <svg
                            width={svgW}
                            height={svgH}
                            viewBox={`0 0 ${svgW} ${svgH}`}
                            className="shrink-0"
                            aria-label="معاينة الحدود الجديدة للغرفة"
                          >
                            <polygon points={polyPts} fill="#e0f2fe" stroke="none" />
                            {boundaryGeom.solidSegments.map((seg, sIdx) => (
                              <line
                                key={`rm-bprev-seg-${sIdx}`}
                                x1={ox + seg.a.x * sc}
                                y1={oy + seg.a.y * sc}
                                x2={ox + seg.b.x * sc}
                                y2={oy + seg.b.y * sc}
                                stroke={currentAngled && seg.isDiagonal ? '#d97706' : '#0f172a'}
                                strokeWidth={currentAngled && seg.isDiagonal ? 2.8 : 2}
                                strokeLinecap="round"
                              />
                            ))}
                            {boundaryGeom.removedEdges.map((rem) => (
                              <line
                                key={`rm-bprev-open-${rem.edgeIndex}`}
                                x1={ox + rem.a.x * sc}
                                y1={oy + rem.a.y * sc}
                                x2={ox + rem.b.x * sc}
                                y2={oy + rem.b.y * sc}
                                stroke="#cbd5e1"
                                strokeWidth={1}
                                strokeDasharray="2 3"
                              />
                            ))}
                          </svg>
                          <div className="min-w-0 flex-1 space-y-0.5 text-[10px] font-bold text-slate-700">
                            <div className="font-extrabold text-slate-950">
                              {currentAngled
                                ? BUILDING_FACADE_SHAPE_META[currentAngled.shape].shortLabelAr
                                : selectedRoom.outlinePoints
                                ? `حدود مخصصة (${boundaryGeom.vertices.length} أضلاع)`
                                : 'حدود مستقيمة (4 أضلاع)'}
                            </div>
                            <div className="font-mono-tech text-sky-900">
                              صافي المساحة: {formatDecimal(areaM2, 2)} م²
                            </div>
                            {openingsTotalCount > 0 && (
                              <div className="text-[9.5px] font-extrabold text-sky-800">
                                فتحات/جدران مفتوحة: {openingsTotalCount}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* TAB 1: Angled Facade Controls */}
                    {roomBoundaryTab === 'angle' && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => applyRoomAngledFacade(null)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-extrabold cursor-pointer ${
                              !currentAngled
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                            }`}
                          >
                            مستقيم (قياسي)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!currentAngled) {
                                patchRoomAngledFacade({ shape: 'corner_chamfer' });
                              }
                            }}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-extrabold cursor-pointer ${
                              currentAngled
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : 'border-amber-300 bg-white text-amber-950 hover:bg-amber-100'
                            }`}
                          >
                            ◿ واجهة بها زاوية
                          </button>
                        </div>

                        {currentAngled && (
                          <div className="space-y-2 border-t border-amber-200 pt-2">
                            <div className="grid grid-cols-2 gap-1">
                              {ANGLED_FACADE_SHAPES.map(
                                (shapeKey: Exclude<BuildingFacadeShape, 'rectangular'>) => (
                                  <button
                                    key={shapeKey}
                                    type="button"
                                    onClick={() => patchRoomAngledFacade({ shape: shapeKey })}
                                    title={BUILDING_FACADE_SHAPE_META[shapeKey].descriptionAr}
                                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                                      currentAngled.shape === shapeKey
                                        ? 'border-sky-700 bg-sky-700 text-white'
                                        : 'border-slate-300 bg-white text-black hover:border-sky-500'
                                    }`}
                                  >
                                    {BUILDING_FACADE_SHAPE_META[shapeKey].shortLabelAr}
                                  </button>
                                )
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="block">
                                <span className="text-[10.5px] font-bold text-slate-800">جهة الواجهة</span>
                                <select
                                  aria-label="جهة واجهة الغرفة ذات الزاوية"
                                  value={currentAngled.facadeSide}
                                  onChange={(e) =>
                                    patchRoomAngledFacade({
                                      facadeSide: e.target.value as BuildingFacadeSide,
                                    })
                                  }
                                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black"
                                >
                                  {(
                                    Object.keys(BUILDING_FACADE_SIDE_LABELS) as BuildingFacadeSide[]
                                  ).map((side) => (
                                    <option key={side} value={side}>
                                      {BUILDING_FACADE_SIDE_LABELS[side]}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              {currentAngled.shape === 'angled_bay' ? (
                                <label className="block">
                                  <span className="text-[10.5px] font-bold text-slate-800">
                                    اتجاه الزاوية
                                  </span>
                                  <select
                                    aria-label="اتجاه الزاوية المركزية للغرفة"
                                    value={currentAngled.bayDirection ?? 'outward'}
                                    onChange={(e) =>
                                      patchRoomAngledFacade({
                                        bayDirection: e.target.value as BuildingAngledBayDirection,
                                      })
                                    }
                                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black"
                                  >
                                    {(
                                      Object.keys(
                                        BUILDING_BAY_DIRECTION_LABELS
                                      ) as BuildingAngledBayDirection[]
                                    ).map((dir) => (
                                      <option key={dir} value={dir}>
                                        {BUILDING_BAY_DIRECTION_LABELS[dir]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : currentAngled.shape !== 'double_chamfer' ? (
                                <label className="block">
                                  <span className="text-[10.5px] font-bold text-slate-800">
                                    موقع الزاوية
                                  </span>
                                  <select
                                    aria-label="موقع زاوية الغرفة"
                                    value={currentAngled.corner ?? 'right'}
                                    onChange={(e) =>
                                      patchRoomAngledFacade({
                                        corner: e.target.value as BuildingFacadeCorner,
                                      })
                                    }
                                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black"
                                  >
                                    {(
                                      Object.keys(
                                        BUILDING_FACADE_CORNER_LABELS
                                      ) as BuildingFacadeCorner[]
                                    ).map((c) => (
                                      <option key={c} value={c}>
                                        {BUILDING_FACADE_CORNER_LABELS[c]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : (
                                <div className="flex items-end pb-1.5 text-[10.5px] font-bold text-amber-950">
                                  زاويتان متماثلتان
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              {(currentAngled.shape === 'corner_chamfer' ||
                                currentAngled.shape === 'double_chamfer') && (
                                <label className="block">
                                  <span className="text-[10.5px] font-bold text-slate-800">
                                    عرض الزاوية (م)
                                  </span>
                                  <input
                                    type="number"
                                    min={0.2}
                                    max={150}
                                    step={0.25}
                                    value={currentAngled.cutWidthMeters}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v) && v >= 0.2) {
                                        patchRoomAngledFacade({ cutWidthMeters: v }, false);
                                      }
                                    }}
                                    className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                                  />
                                </label>
                              )}
                              <label
                                className={`block ${
                                  currentAngled.shape === 'slanted_facade' ||
                                  currentAngled.shape === 'angled_bay'
                                    ? 'col-span-2'
                                    : ''
                                }`}
                              >
                                <span className="text-[10.5px] font-bold text-slate-800">
                                  {currentAngled.shape === 'angled_bay'
                                    ? 'بروز / عمق الزاوية (م)'
                                    : currentAngled.shape === 'slanted_facade'
                                    ? 'ميلان الجدار (م)'
                                    : 'عمق الزاوية (م)'}
                                </span>
                                <input
                                  type="number"
                                  min={0.2}
                                  max={150}
                                  step={0.25}
                                  value={currentAngled.cutDepthMeters}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v) && v >= 0.2) {
                                      patchRoomAngledFacade({ cutDepthMeters: v }, false);
                                    }
                                  }}
                                  className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                                />
                              </label>
                            </div>

                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold text-slate-700">
                                زوايا سريعة:
                              </span>
                              <div className="flex items-center gap-1">
                                {QUICK_FACADE_ANGLES_DEG.map((deg) => (
                                  <button
                                    key={deg}
                                    type="button"
                                    onClick={() => {
                                      const nextDepth = computeCutDepthForAngleDeg(
                                        deg,
                                        widthM,
                                        heightM,
                                        {
                                          shape: currentAngled.shape,
                                          facadeSide: currentAngled.facadeSide,
                                          cutWidthMeters: currentAngled.cutWidthMeters,
                                        }
                                      );
                                      patchRoomAngledFacade({ cutDepthMeters: nextDepth });
                                    }}
                                    className="font-mono-tech rounded-md border border-amber-400 bg-white px-2 py-0.5 text-[10px] font-extrabold text-amber-950 hover:bg-amber-600 hover:text-white cursor-pointer"
                                  >
                                    {deg}°
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAB 2: Wall Opening / Remove Boundary Edge / Recessed Boundary Cutout */}
                    {roomBoundaryTab === 'opening' && (
                      <div className="space-y-2.5">
                        {/* A. Carve Wall Opening or Remove Full Edge */}
                        <div className="space-y-2 rounded-lg border border-sky-200 bg-white p-2">
                          <div className="text-[10.5px] font-extrabold text-sky-950">
                            1) عمل فتحة في الجدار أو إزالة حدّ بالكامل
                          </div>
                          <label className="block">
                            <span className="text-[10px] font-bold text-slate-700">
                              اختر الجدار / الضلع من حدود الغرفة:
                            </span>
                            <select
                              aria-label="اختيار الضلع لعمل فتحة أو إزالة الجدار"
                              value={safeOpeningEdgeIdx}
                              onChange={(e) => setOpeningEdgeIndex(Number(e.target.value) || 0)}
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[10.5px] font-bold text-black"
                            >
                              {boundaryGeom.edges.map((ed) => (
                                <option key={ed.edgeIndex} value={ed.edgeIndex}>
                                  {ed.labelAr}
                                  {ed.isOpenEdge ? ' [مفتوح/محذوف]' : ''}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">نوع الفتحة</span>
                              <select
                                aria-label="نوع الفتحة الجدارية"
                                value={openingKind}
                                onChange={(e) => {
                                  const k = e.target.value as RoomWallOpeningKind;
                                  setOpeningKind(k);
                                  setOpeningWidthM(ROOM_WALL_OPENING_KIND_META[k].defaultWidthM);
                                }}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-bold text-black"
                              >
                                {(
                                  Object.keys(
                                    ROOM_WALL_OPENING_KIND_META
                                  ) as RoomWallOpeningKind[]
                                ).map((k) => (
                                  <option key={k} value={k}>
                                    {ROOM_WALL_OPENING_KIND_META[k].shortLabelAr}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">
                                عرض الفتحة (م)
                              </span>
                              <input
                                type="number"
                                min={0.4}
                                max={30}
                                step={0.2}
                                value={openingWidthM}
                                onChange={(e) =>
                                  setOpeningWidthM(
                                    Math.max(0.4, Math.min(30, Number(e.target.value) || 1.2))
                                  )
                                }
                                className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={handleAddWallOpening}
                              className="rounded-lg bg-sky-700 px-2 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-sky-800 cursor-pointer"
                            >
                              + عمل فتحة بالجدار
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleEdgeOpen(safeOpeningEdgeIdx)}
                              className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-extrabold cursor-pointer ${
                                selectedEdgeInfo?.isOpenEdge
                                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                                  : 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-700 hover:text-white'
                              }`}
                            >
                              {selectedEdgeInfo?.isOpenEdge
                                ? 'استعادة هذا الحدّ'
                                : 'إزالة الحدّ بالكامل'}
                            </button>
                          </div>

                          {/* Active Removed Edges & Carved Openings List */}
                          {((selectedRoom.openWallEdges?.length ?? 0) > 0 ||
                            (selectedRoom.wallOpenings?.length ?? 0) > 0) && (
                            <div className="space-y-1.5 border-t border-slate-200 pt-1.5">
                              {(selectedRoom.openWallEdges ?? []).map((eIdx) => {
                                const info = boundaryGeom.edges[eIdx];
                                if (!info) return null;
                                return (
                                  <div
                                    key={`open-edge-chip-${eIdx}`}
                                    className="flex items-center justify-between gap-1 rounded-md border border-rose-200 bg-rose-50/70 px-2 py-1 text-[10px]"
                                  >
                                    <span className="truncate font-bold text-rose-950">
                                      حدّ محذوف: {info.labelAr}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => toggleEdgeOpen(eIdx)}
                                      className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-800 border border-emerald-300 hover:bg-emerald-50 cursor-pointer"
                                    >
                                      استعادة
                                    </button>
                                  </div>
                                );
                              })}

                              {(selectedRoom.wallOpenings ?? []).map((op) => {
                                const edgeInf = boundaryGeom.edges[op.edgeIndex];
                                return (
                                  <div
                                    key={op.id}
                                    className="space-y-1 rounded-md border border-sky-200 bg-sky-50/60 p-1.5 text-[10px]"
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="truncate font-extrabold text-sky-950">
                                        {ROOM_WALL_OPENING_KIND_META[op.kind].shortLabelAr} •{' '}
                                        {edgeInf?.labelAr ?? `ضلع ${op.edgeIndex + 1}`}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => removeWallOpeningItem(op.id)}
                                        className="shrink-0 rounded border border-rose-300 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white cursor-pointer"
                                      >
                                        إغلاق
                                      </button>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <label className="flex items-center gap-1 font-bold text-slate-700">
                                        <span>العرض:</span>
                                        <input
                                          type="number"
                                          min={0.4}
                                          max={30}
                                          step={0.2}
                                          value={op.widthMeters}
                                          onChange={(e) => {
                                            const v = Number(e.target.value);
                                            if (Number.isFinite(v) && v >= 0.4) {
                                              updateWallOpeningItem(
                                                op.id,
                                                { widthMeters: v },
                                                false
                                              );
                                            }
                                          }}
                                          className="font-mono-tech w-14 rounded border border-slate-300 bg-white px-1 py-0.5 text-[10px] font-bold"
                                        />
                                        <span>م</span>
                                      </label>
                                      <label className="flex flex-1 items-center gap-1 font-bold text-slate-700">
                                        <span>الموضع:</span>
                                        <input
                                          type="range"
                                          min={5}
                                          max={95}
                                          value={Math.round((op.offsetRatio ?? 0.5) * 100)}
                                          onChange={(e) =>
                                            updateWallOpeningItem(
                                              op.id,
                                              { offsetRatio: Number(e.target.value) / 100 },
                                              false
                                            )
                                          }
                                          className="w-full accent-sky-700 cursor-pointer"
                                        />
                                      </label>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* B. Carve Recessed Architectural Cutout / Notch into Boundary */}
                        <div className="space-y-1.5 rounded-lg border border-amber-200 bg-white p-2">
                          <div className="text-[10.5px] font-extrabold text-amber-950">
                            2) عمل فتحة / تجويف بتعديل شكل الحدود
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">الجهة</span>
                              <select
                                value={notchSide}
                                onChange={(e) => setNotchSide(e.target.value as BuildingFacadeSide)}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-bold"
                              >
                                {(
                                  Object.keys(BUILDING_FACADE_SIDE_LABELS) as BuildingFacadeSide[]
                                ).map((s) => (
                                  <option key={s} value={s}>
                                    {BUILDING_FACADE_SIDE_LABELS[s]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">الموقع</span>
                              <select
                                value={notchPosition}
                                onChange={(e) =>
                                  setNotchPosition(e.target.value as 'start' | 'center' | 'end')
                                }
                                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-bold"
                              >
                                <option value="start">بداية الضلع</option>
                                <option value="center">منتصف الضلع</option>
                                <option value="end">نهاية الضلع</option>
                              </select>
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">
                                عرض الفتحة (م)
                              </span>
                              <input
                                type="number"
                                min={0.4}
                                max={50}
                                step={0.25}
                                value={notchWidthM}
                                onChange={(e) =>
                                  setNotchWidthM(
                                    Math.max(0.4, Math.min(50, Number(e.target.value) || 1.5))
                                  )
                                }
                                className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">
                                عمق التجويف (م)
                              </span>
                              <input
                                type="number"
                                min={0.3}
                                max={50}
                                step={0.25}
                                value={notchDepthM}
                                onChange={(e) =>
                                  setNotchDepthM(
                                    Math.max(0.3, Math.min(50, Number(e.target.value) || 1))
                                  )
                                }
                                className="font-mono-tech mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold"
                              />
                            </label>
                          </div>
                          <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={notchOpenBackWall}
                              onChange={(e) => setNotchOpenBackWall(e.target.checked)}
                              className="h-3.5 w-3.5 accent-amber-600 cursor-pointer"
                            />
                            <span>إزالة الجدار الداخلي للفتحة (تركها مفتوحة)</span>
                          </label>
                          <button
                            type="button"
                            onClick={handleApplyRecessedNotch}
                            className="w-full rounded-lg bg-amber-600 px-2.5 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-amber-700 cursor-pointer"
                          >
                            تطبيق الفتحة واستبدال الحدود القديمة
                          </button>
                        </div>
                      </div>
                    )}

                    {/* TAB 3: Free Direct Vertex & Boundary Editing on Canvas */}
                    {roomBoundaryTab === 'free' && (
                      <div className="space-y-2 rounded-lg border border-indigo-200 bg-white p-2">
                        {!selectedRoom.outlinePoints ? (
                          <button
                            type="button"
                            onClick={handleEnableFreeVertexEdit}
                            className="w-full rounded-lg bg-indigo-700 px-2.5 py-2 text-[11px] font-extrabold text-white hover:bg-indigo-800 cursor-pointer"
                          >
                            تفعيل تحرير الزوايا والحدود بالسحب على المخطط
                          </button>
                        ) : (
                          <p className="rounded-md bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-950">
                            التحرير الحر مفعّل: اسحب أي دائرة زاوية على المخطط لتعديل الزاوية أو اسحب
                            منتصف أي ضلع لتحريكه.
                          </p>
                        )}

                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="اختيار ضلع لتقسيمه بنقطة جديدة"
                            value={safeSplitEdgeIdx}
                            onChange={(e) => setSplitEdgeIdx(Number(e.target.value) || 0)}
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[10px] font-bold text-black"
                          >
                            {boundaryGeom.edges.map((ed) => (
                              <option key={ed.edgeIndex} value={ed.edgeIndex}>
                                {ed.labelAr}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={handleSplitSelectedEdge}
                            className="shrink-0 rounded-lg border border-indigo-400 bg-indigo-50 px-2 py-1 text-[10px] font-extrabold text-indigo-950 hover:bg-indigo-700 hover:text-white cursor-pointer"
                          >
                            + إضافة نقطة زاوية
                          </button>
                        </div>

                        {boundaryGeom.vertices.length > 3 && selectedRoom.outlinePoints && (
                          <div className="space-y-1 border-t border-slate-200 pt-1.5">
                            <div className="text-[9.5px] font-bold text-slate-600">
                              إزالة نقطة زاوية قديمة ({boundaryGeom.vertices.length} نقاط):
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {boundaryGeom.vertices.map((_, vIdx) => (
                                <button
                                  key={`del-v-${vIdx}`}
                                  type="button"
                                  onClick={() => handleDeleteVertex(vIdx)}
                                  className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-800 hover:bg-rose-600 hover:text-white cursor-pointer"
                                >
                                  × نقطة {vIdx + 1}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {(selectedRoom.outlinePoints ||
                          openingsTotalCount > 0 ||
                          currentAngled) && (
                          <button
                            type="button"
                            onClick={handleResetBoundaryToRect}
                            className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1 text-[10px] font-bold text-slate-800 hover:bg-slate-200 cursor-pointer"
                          >
                            إعادة الحدود لمستطيل قياسي مغلق
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Extension Wing Membership / Single-Story Annex Assignment */}
              {(() => {
                const targetRoomIds =
                  selectedRoomIds.length > 1 && selectedRoomIds.includes(selectedRoom.id)
                    ? selectedRoomIds
                    : [selectedRoom.id];
                const currentExtId = resolveRoomExtensionWingId(
                  selectedRoom,
                  activeSite.buildingExtensions,
                  activeSite.buildingFootprint
                );
                const currentExt = currentExtId
                  ? (activeSite.buildingExtensions ?? []).find((e) => e.id === currentExtId)
                  : undefined;
                return (
                  <div className="space-y-2 rounded-xl border border-teal-300 bg-teal-50/50 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-teal-950">
                        🏗️ الانتماء: المبنى الرئيسي / الجزء المستحدث
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                          currentExt
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-800 text-white'
                        }`}
                      >
                        {currentExt ? 'دور واحد فقط' : 'المبنى الرئيسي'}
                      </span>
                    </div>
                    {(activeSite.buildingExtensions ?? []).length > 0 && (
                      <select
                        aria-label="تعيين الغرفة إلى المبنى الرئيسي أو الجزء المستحدث"
                        value={currentExtId ?? ''}
                        onChange={(e) =>
                          assignRoomsToExtension(targetRoomIds, e.target.value || null)
                        }
                        className="w-full rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer"
                      >
                        <option value="">المبنى الرئيسي (متعدد الأدوار)</option>
                        {(activeSite.buildingExtensions ?? []).map((ext) => (
                          <option key={ext.id} value={ext.id}>
                            🏗️ {ext.name} ({isSingleStoryExtension(ext) ? 'دور واحد فقط' : `${ext.storiesCount} أدوار`})
                          </option>
                        ))}
                      </select>
                    )}
                    {!currentExt && (
                      <button
                        type="button"
                        onClick={() => createExtensionFromRooms(targetRoomIds)}
                        className="flex w-full items-center justify-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-teal-800 transition cursor-pointer"
                      >
                        <span>
                          {targetRoomIds.length > 1
                            ? `تحويل الغرف المحددة (${targetRoomIds.length}) إلى جزء مستحدث (دور واحد)`
                            : 'تعيين كجزء مستحدث (دور واحد فقط — خارج المبنى الرئيسي)'}
                        </span>
                      </button>
                    )}
                    {currentExt && (
                      <button
                        type="button"
                        onClick={() => setSelectedExtensionWing(currentExt.id)}
                        className="w-full rounded-lg border border-teal-400 bg-white px-2 py-1 text-[10.5px] font-extrabold text-teal-900 hover:bg-teal-100 cursor-pointer"
                      >
                        تعديل إعدادات «{currentExt.name}»
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Convert Selected Room into ANY Building Accessory (Gypsum Partitions, Restroom, Stairs, Elevator, etc.) */}
              <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/55 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold text-teal-950">
                    <Building className="h-3.5 w-3.5 text-teal-700" />
                    <span>تغيير الغرفة إلى ملحق بناء</span>
                  </span>
                  <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                    تحويل فوري
                  </span>
                </div>
                <p className="text-[10px] font-semibold text-teal-900 leading-relaxed">
                  إذا كانت المساحة في الواقع فواصل جبسية أو دورة مياه أو درجاً أو مصعداً، اختر نوع
                  الملحق من القائمة للتحويل بنفس الأبعاد والموقع مع بقاء الأجهزة الداخلية في مكانها.
                </p>
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="اختيار نوع ملحق البناء للتحويل إليه"
                    value={roomConvertTarget}
                    onChange={(e) => setRoomConvertTarget(e.target.value as BuildingSymbolType)}
                    className="min-w-0 flex-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-teal-600 focus:outline-none cursor-pointer"
                  >
                    {BUILDING_SYMBOL_PRESETS.map((preset) => (
                      <option key={preset.symbolType} value={preset.symbolType}>
                        {preset.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => convertRoomToBuildingSymbol(selectedRoom.id, roomConvertTarget)}
                    className="shrink-0 rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-teal-800 transition cursor-pointer"
                  >
                    تغيير
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { type: 'gypsum_partition', label: 'فواصل جبسية' },
                      { type: 'restroom', label: 'دورة مياه' },
                      { type: 'staircase_u', label: 'درج' },
                      { type: 'elevator', label: 'مصعد' },
                    ] as const
                  ).map((quick) => (
                    <button
                      key={quick.type}
                      type="button"
                      onClick={() => convertRoomToBuildingSymbol(selectedRoom.id, quick.type)}
                      className="rounded-lg border border-teal-300 bg-white px-1.5 py-1 text-[10px] font-bold text-teal-950 hover:bg-teal-100 transition cursor-pointer"
                    >
                      {quick.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Department / Section Color Coding (2D Engineering Blueprint ONLY) */}
              {(() => {
                const targetRoomIds =
                  selectedRoomIds.length > 1 && selectedRoomIds.includes(selectedRoom.id)
                    ? selectedRoomIds
                    : [selectedRoom.id];
                const buildingDepts = extractFloorDepartmentsLegend(
                  sites
                    .filter((s) => s.subFacilityId === activeSite.subFacilityId)
                    .flatMap((s) => s.rooms)
                );
                return (
                  <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/45 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-indigo-950">
                        تمييز الإدارة / القسم بلون (المخطط الهندسي)
                      </span>
                      {targetRoomIds.length > 1 && (
                        <span className="rounded bg-indigo-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {targetRoomIds.length} غرف محددة
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="اسم الإدارة أو القسم (مثلاً: تقنية المعلومات، الموارد البشرية)"
                      value={selectedRoom.departmentName ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (targetRoomIds.length > 1) {
                          setRoomsDepartment(targetRoomIds, val, selectedRoom.departmentColor);
                        } else {
                          updateRoom(selectedRoom.id, { departmentName: val }, false);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-indigo-600 focus:outline-none"
                    />
                    <div className="grid grid-cols-5 gap-1.5">
                      {DEPARTMENT_COLOR_PRESETS.map((preset) => {
                        const isPicked =
                          selectedRoom.departmentColor?.toLowerCase() === preset.color.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            title={`لون القسم: ${preset.labelAr}`}
                            onClick={() =>
                              setRoomsDepartment(
                                targetRoomIds,
                                selectedRoom.departmentName,
                                preset.color
                              )
                            }
                            className={`flex flex-col items-center gap-0.5 rounded-lg border p-1 transition cursor-pointer ${
                              isPicked
                                ? 'border-slate-900 bg-white ring-2 ring-indigo-500/40'
                                : 'border-slate-200 bg-white/90 hover:border-slate-400'
                            }`}
                          >
                            <span
                              className="h-4 w-full rounded"
                              style={{
                                backgroundColor: preset.solidFill,
                                border: `2px solid ${preset.color}`,
                              }}
                            />
                            <span className="truncate w-full text-center text-[9px] font-bold text-slate-800">
                              {preset.labelAr.split(' ')[0]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {buildingDepts.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {buildingDepts.map((dept) => (
                          <button
                            key={dept.key}
                            type="button"
                            onClick={() =>
                              setRoomsDepartment(
                                targetRoomIds,
                                dept.departmentName,
                                dept.departmentColor
                              )
                            }
                            className="flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: dept.departmentColor }}
                            />
                            <span>{dept.departmentName}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {(selectedRoom.departmentColor || selectedRoom.departmentName) && (
                      <button
                        type="button"
                        onClick={() => setRoomsDepartment(targetRoomIds, undefined, undefined)}
                        className="w-full rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        إزالة لون القسم (استعادة الافتراضي)
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Multi-Door & Inter-Room Connecting Door Placement Control */}
              {(() => {
                const roomDoors = getRoomDoors(selectedRoom);
                const safeDoorIdx =
                  roomDoors.length > 0
                    ? Math.max(0, Math.min(activeRoomDoorIdx, roomDoors.length - 1))
                    : 0;
                const activeDoor = roomDoors[safeDoorIdx] ?? null;
                const doorGeom = activeDoor
                  ? computeSingleRoomDoorGeometry(
                      selectedRoom,
                      activeDoor,
                      activeSite.pixelsPerMeter,
                      safeDoorIdx
                    )
                  : null;
                const sharedWalls = findAdjacentRoomSharedWalls(selectedRoom, activeSite.rooms);
                const sideLabelAr = (side: string) =>
                  ROOM_DOOR_SIDE_OPTIONS.find((o) => o.side === side)?.labelAr ?? side;

                const commitDoorList = (nextDoors: typeof roomDoors, pushUndo = true) => {
                  updateRoom(selectedRoom.id, buildRoomDoorsUpdate(nextDoors), pushUndo);
                };

                const patchActiveDoor = (
                  patch: Partial<NonNullable<typeof activeDoor>>,
                  pushUndo = true
                ) => {
                  if (!activeDoor) return;
                  const nextList = roomDoors.map((d, idx) =>
                    idx === safeDoorIdx ? { ...d, ...patch } : d
                  );
                  commitDoorList(nextList, pushUndo);
                };

                const handleAddNextDoor = () => {
                  const newDoor = pickNextSmartRoomDoor(selectedRoom, activeSite.rooms);
                  const nextList = [...roomDoors, newDoor];
                  updateRoom(selectedRoom.id, buildRoomDoorsUpdate(nextList));
                  setActiveRoomDoorIdx(nextList.length - 1);
                };

                const handleConnectAdjacentRoom = (
                  sw: (typeof sharedWalls)[number]
                ) => {
                  const connDoor = createDefaultRoomDoor(sw.side, sw.offsetRatio, 'single', {
                    label: `باب متصل مع ${sw.neighborRoomName}`,
                    connectedRoomId: sw.neighborRoomId,
                  });
                  const nextList = [...roomDoors, connDoor];
                  updateRoom(selectedRoom.id, buildRoomDoorsUpdate(nextList));
                  setActiveRoomDoorIdx(nextList.length - 1);
                };

                const handleRemoveDoorAt = (idxToRemove: number) => {
                  const nextList = roomDoors.filter((_, idx) => idx !== idxToRemove);
                  updateRoom(selectedRoom.id, buildRoomDoorsUpdate(nextList));
                  setActiveRoomDoorIdx(Math.max(0, Math.min(idxToRemove, nextList.length - 1)));
                };

                return (
                  <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/55 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                        <DoorOpen className="h-3.5 w-3.5 text-amber-700" />
                        <span>أبواب ومخارج الغرفة</span>
                        {roomDoors.length > 0 && (
                          <span className="rounded-full bg-amber-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                            {roomDoors.length}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddNextDoor}
                        className="rounded-md bg-amber-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-amber-800 cursor-pointer"
                        title="إضافة باب جديد أو مخرج إضافي على جدار آخر للغرفة"
                      >
                        + إضافة باب / مخرج
                      </button>
                    </div>

                    {/* One-Click Inter-Room Connecting Doors on Shared Walls */}
                    {sharedWalls.length > 0 && (
                      <div className="rounded-lg border border-teal-200 bg-teal-50/75 p-2 space-y-1.5">
                        <div className="text-[10px] font-extrabold text-teal-950">
                          ربط بباب مباشر مع غرفة مجاورة (جدار مشترك):
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {sharedWalls.map((sw) => (
                            <button
                              key={`${sw.neighborRoomId}-${sw.side}`}
                              type="button"
                              onClick={() => handleConnectAdjacentRoom(sw)}
                              title={`فتح باب عبور مباشر عبر الجدار المشترك (${sideLabelAr(sw.side)}) مع ${sw.neighborRoomName}`}
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                                sw.alreadyConnected
                                  ? 'border-teal-400 bg-white text-teal-800 hover:bg-teal-100'
                                  : 'border-teal-600 bg-teal-700 text-white hover:bg-teal-800'
                              }`}
                            >
                              {sw.alreadyConnected ? '✓ + باب إضافي' : '+ باب مع'} «{sw.neighborRoomName}» ({sideLabelAr(sw.side)})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Multi-Door Selector Tabs when room has 1+ doors */}
                    {roomDoors.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {roomDoors.map((d, idx) => {
                          const isCurrent = idx === safeDoorIdx;
                          const isConn = Boolean(d.connectedRoomId);
                          return (
                            <button
                              key={d.id || idx}
                              type="button"
                              onClick={() => setActiveRoomDoorIdx(idx)}
                              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                                isCurrent
                                  ? isConn
                                    ? 'border-teal-700 bg-teal-700 text-white shadow-2xs'
                                    : 'border-amber-700 bg-amber-700 text-white shadow-2xs'
                                  : 'border-amber-200 bg-white text-amber-950 hover:bg-amber-100'
                              }`}
                            >
                              <span>
                                {d.label ? `${idx + 1}. ${d.label}` : `باب ${idx + 1}`} ({sideLabelAr(d.side)})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {activeDoor && doorGeom ? (
                      <div className="space-y-2.5 rounded-lg border border-amber-200/80 bg-white/80 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={activeDoor.label ?? ''}
                            placeholder={`وصف باب ${safeDoorIdx + 1} (مثال: مدخل رئيسي / مخرج طوارئ / باب متصل)`}
                            onChange={(e) =>
                              patchActiveDoor({ label: e.target.value || undefined }, false)
                            }
                            onBlur={(e) =>
                              patchActiveDoor({ label: e.target.value.trim() || undefined }, true)
                            }
                            className="min-w-0 flex-1 rounded-md border border-amber-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveDoorAt(safeDoorIdx)}
                            className="shrink-0 rounded-md border border-rose-300 bg-white px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            حذف الباب
                          </button>
                        </div>

                        {/* Wall Side Selector */}
                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold text-amber-950">
                            الجدار الذي يقع عليه هذا الباب:
                          </label>
                          <div className="grid grid-cols-4 gap-1">
                            {ROOM_DOOR_SIDE_OPTIONS.map((opt) => (
                              <button
                                key={opt.side}
                                type="button"
                                onClick={() => patchActiveDoor({ side: opt.side })}
                                className={`rounded-lg border px-1.5 py-1 text-[10.5px] font-bold transition cursor-pointer ${
                                  activeDoor.side === opt.side
                                    ? 'border-amber-700 bg-amber-700 text-white shadow-2xs'
                                    : 'border-amber-200 bg-white text-amber-950 hover:bg-amber-100'
                                }`}
                              >
                                {opt.arrow} {opt.labelAr}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Position Along Wall Slider + Quick Presets */}
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[10.5px] font-bold text-amber-950">
                            <span>مكان فتحة الباب على الجدار:</span>
                            <span className="font-mono-tech text-amber-900">
                              {Math.round(doorGeom.effectiveOffsetRatio * 100)}% (
                              {formatDecimal(doorGeom.distanceFromStartMeters, 1)} م)
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={95}
                            step={1}
                            value={Math.round(activeDoor.offsetRatio * 100)}
                            onChange={(e) => {
                              const ratio = Number(e.target.value) / 100;
                              patchActiveDoor({ offsetRatio: ratio }, false);
                            }}
                            onMouseUp={(e) => {
                              const ratio = Number((e.target as HTMLInputElement).value) / 100;
                              patchActiveDoor({ offsetRatio: ratio }, true);
                            }}
                            className="w-full accent-amber-700 cursor-pointer"
                          />
                          <div className="mt-1 grid grid-cols-3 gap-1">
                            {[
                              { label: 'بداية الجدار', ratio: 0.18 },
                              { label: 'منتصف الجدار', ratio: 0.5 },
                              { label: 'نهاية الجدار', ratio: 0.82 },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => patchActiveDoor({ offsetRatio: preset.ratio })}
                                className="rounded border border-amber-200 bg-white py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Width, Type, Swing & Hinge */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-1 block text-[10.5px] font-bold text-amber-950">
                              عرض الفتحة (متر)
                            </label>
                            <input
                              type="number"
                              min={MIN_DOOR_WIDTH_M}
                              max={MAX_DOOR_WIDTH_M}
                              step={0.1}
                              value={activeDoor.widthMeters}
                              onChange={(e) => {
                                const w = Math.max(
                                  MIN_DOOR_WIDTH_M,
                                  Math.min(MAX_DOOR_WIDTH_M, Number(e.target.value) || 0.9)
                                );
                                patchActiveDoor({ widthMeters: w });
                              }}
                              className="font-mono-tech w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-amber-700 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10.5px] font-bold text-amber-950">
                              نوع الباب
                            </label>
                            <div className="grid grid-cols-2 gap-1">
                              {(
                                [
                                  { kind: 'single', label: 'مفرد' },
                                  { kind: 'double', label: 'مزدوج' },
                                ] as const
                              ).map((k) => (
                                <button
                                  key={k.kind}
                                  type="button"
                                  onClick={() =>
                                    patchActiveDoor({
                                      kind: k.kind,
                                      widthMeters:
                                        k.kind === 'double'
                                          ? Math.max(activeDoor.widthMeters, DEFAULT_DOUBLE_DOOR_WIDTH_M)
                                          : Math.min(activeDoor.widthMeters, DEFAULT_SINGLE_DOOR_WIDTH_M),
                                    })
                                  }
                                  className={`rounded-lg border py-1 text-[10.5px] font-bold cursor-pointer ${
                                    activeDoor.kind === k.kind
                                      ? 'border-amber-700 bg-amber-700 text-white'
                                      : 'border-amber-200 bg-white text-amber-950 hover:bg-amber-100'
                                  }`}
                                >
                                  {k.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              patchActiveDoor({
                                swing: activeDoor.swing === 'inward' ? 'outward' : 'inward',
                              })
                            }
                            className="rounded-lg border border-amber-300 bg-white py-1 text-[10.5px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                          >
                            فتح الباب: {activeDoor.swing === 'inward' ? 'للداخل' : 'للخارج'}
                          </button>
                          <button
                            type="button"
                            disabled={activeDoor.kind === 'double'}
                            onClick={() =>
                              patchActiveDoor({
                                hinge: activeDoor.hinge === 'start' ? 'end' : 'start',
                              })
                            }
                            className="rounded-lg border border-amber-300 bg-white py-1 text-[10.5px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45 cursor-pointer"
                          >
                            عكس المفصلة ({activeDoor.hinge === 'start' ? 'يسار' : 'يمين'})
                          </button>
                        </div>

                        <p className="text-[10px] font-medium text-amber-900">
                          يمكنك إضافة أي عدد من الأبواب أو المخارج للغرفة وسحب مقبض كل باب بشكل مستقل على أي جدار.
                        </p>
                      </div>
                    ) : (
                      <p className="text-[10.5px] font-medium text-amber-900/90">
                        أضف باباً أو عدة أبواب للغرفة (مخرجين أو باب متصل بغرفة مجاورة) وتحكم بمكان كل فتحة بحرية.
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Room Network Points Provisioning (تأسيس نقاط الشبكة ومسار التمديدات داخل الغرفة) */}
              {(() => {
                const roomOutletsCount = activeSite.elements.filter(
                  (el) => el.type === 'wallJack' && el.roomId === selectedRoom.id
                ).length;
                const crossBuildingSwitchesOnly = crossBuildingConnectables.filter(
                  (o) => o.element.type === 'switch'
                );
                const allRoomSwitchIds = new Set([
                  ...sameFloorSwitchSources.map((o) => o.element.id),
                  ...crossFloorSwitchSources.map((o) => o.element.id),
                  ...crossBuildingSwitchesOnly.map((o) => o.element.id),
                ]);
                const effectiveRoomSwitchId =
                  roomProvisionSwitchId && allRoomSwitchIds.has(roomProvisionSwitchId)
                    ? roomProvisionSwitchId
                    : sameFloorSwitchSources[0]?.element.id ??
                      crossFloorSwitchSources[0]?.element.id ??
                      crossBuildingSwitchesOnly[0]?.element.id ??
                      '';
                const isRoomSwitchCrossBuilding = crossBuildingSwitchesOnly.some(
                  (o) => o.element.id === effectiveRoomSwitchId
                );
                const isRoomSwitchCrossFloor = crossFloorSwitchSources.some(
                  (o) => o.element.id === effectiveRoomSwitchId
                );
                return (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/55 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                        <PlugZap className="h-3.5 w-3.5 text-emerald-700" />
                        <span>تأسيس نقاط الشبكة في الغرفة</span>
                      </span>
                      <span className="font-mono-tech rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                        {roomOutletsCount} نقطة
                      </span>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-emerald-950">
                        السويتش المغذي (نفس المبنى أو مبنى آخر):
                      </label>
                      <select
                        value={effectiveRoomSwitchId}
                        onChange={(e) => {
                          const nextSwId = e.target.value;
                          setRoomProvisionSwitchId(nextSwId);
                          if (crossBuildingSwitchesOnly.some((o) => o.element.id === nextSwId)) {
                            setRoomProvisionExtMethod('underground_duct');
                          } else if (crossFloorSwitchSources.some((o) => o.element.id === nextSwId)) {
                            setRoomProvisionExtMethod('riser_vertical');
                          } else {
                            setRoomProvisionExtMethod('conduit_wall');
                          }
                        }}
                        className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                      >
                        <option value="">بدون توصيل سويتش تلقائي</option>
                        {sameFloorSwitchSources.length > 0 && (
                          <optgroup label={`سويتشات الدور الحالي (${activeSite.name})`}>
                            {sameFloorSwitchSources.map((opt) => (
                              <option key={opt.element.id} value={opt.element.id}>
                                {opt.element.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {crossFloorSwitchSources.length > 0 && (
                          <optgroup label="سويتشات أدوار أخرى في نفس المبنى">
                            {crossFloorSwitchSources.map((opt) => (
                              <option key={opt.element.id} value={opt.element.id}>
                                {opt.element.name} ({opt.floor.name} • +{formatDecimal(opt.verticalMeters, 1)}m)
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {crossBuildingSwitchesOnly.length > 0 && (
                          <optgroup label="🏢 سويتشات مباني أخرى">
                            {crossBuildingSwitchesOnly.map((opt) => (
                              <option key={opt.element.id} value={opt.element.id}>
                                {opt.buildingName} ({opt.floor.name}) — {opt.element.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="mb-0.5 block text-[10px] font-bold text-emerald-950">
                          عدد النقاط المضافة:
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={32}
                          value={roomProvisionCount}
                          onChange={(e) =>
                            setRoomProvisionCount(
                              Math.max(1, Math.min(32, Math.round(Number(e.target.value) || 1)))
                            )
                          }
                          className="font-mono-tech w-full rounded-lg border border-emerald-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-emerald-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] font-bold text-emerald-950">
                          مسار التمديدات:
                        </label>
                        <select
                          value={roomProvisionExtMethod}
                          onChange={(e) =>
                            setRoomProvisionExtMethod(e.target.value as CableExtensionMethod)
                          }
                          className="w-full rounded-lg border border-emerald-300 bg-white px-1.5 py-1 text-[10.5px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                        >
                          {CABLE_EXTENSION_SPECS.map((ext) => (
                            <option key={ext.method} value={ext.method}>
                              {ext.shortLabelAr}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <select
                      value={roomProvisionPresetId}
                      onChange={(e) => setRoomProvisionPresetId(e.target.value)}
                      className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black focus:border-emerald-700 focus:outline-none"
                    >
                      <option value="wallbox-faceplate-single">
                        علبة جدارية + فيس بليت مفرد (1× RJ45)
                      </option>
                      <option value="wallbox-faceplate-dual">
                        علبة جدارية + فيس بليت مزدوج (2× RJ45)
                      </option>
                      <option value="faceplate-patchcord-3m">
                        فيس بليت + باتش كورد Cat6A (3م)
                      </option>
                      <option value="wallbox-conduit-prep">
                        علبة تأسيس جدارية بمسار مواسير
                      </option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        addNetworkPointsToRoom({
                          roomId: selectedRoom.id,
                          networkPointsCount: roomProvisionCount,
                          outletPresetId: roomProvisionPresetId,
                          sourceSwitchId: effectiveRoomSwitchId || null,
                          cableType: activeCableType,
                          extensionMethod:
                            isRoomSwitchCrossBuilding && roomProvisionExtMethod === 'conduit_wall'
                              ? 'underground_duct'
                              : isRoomSwitchCrossFloor && roomProvisionExtMethod === 'conduit_wall'
                              ? 'riser_vertical'
                              : roomProvisionExtMethod,
                          autoRouteCables: Boolean(effectiveRoomSwitchId),
                        })
                      }
                      className="w-full rounded-lg bg-emerald-700 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800 transition cursor-pointer"
                    >
                      + تأسيس {roomProvisionCount} نقاط شبكة{effectiveRoomSwitchId ? ' ورسم المسار' : ''}
                    </button>
                  </div>
                );
              })()}

              {/* Quick Architectural Walls for Corridors (Close Ends / Corridor Walls) & Room Dividing */}
              {(() => {
                const isCorr = selectedRoom.zoneKind === 'corridor';
                const roomElev = getRoomElevationLevel(selectedRoom);
                return (
                  <div className="space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-extrabold text-black">
                        <BrickWall className="h-3.5 w-3.5 text-slate-700" />
                        <span>
                          {isCorr
                            ? 'بناء جدار في الممر أو إغلاق نهاية الممر'
                            : 'تقسيم الغرفة بجدار داخلي'}
                        </span>
                      </span>
                    </div>
                    {isCorr ? (
                      <>
                        <p className="text-[10px] font-medium text-neutral-700">
                          أغلق أي نهاية أو جانب للممر بجدار معماري مطابق تماماً لعرض الممر أو ارسم جداراً مخصصاً:
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { side: 'top', label: '⬆ جدار نهاية علوي' },
                              { side: 'bottom', label: '⬇ جدار نهاية سفلي' },
                              { side: 'right', label: '➡ جدار نهاية يمين' },
                              { side: 'left', label: '⬅ جدار نهاية يسار' },
                            ] as const
                          ).map((btn) => (
                            <button
                              key={btn.side}
                              type="button"
                              onClick={() => {
                                const seg = computeCorridorEndWallSegment(selectedRoom, btn.side);
                                const wId = addWall(seg.x1, seg.y1, seg.x2, seg.y2, {
                                  wallKind: 'solid',
                                  roomId: selectedRoom.id,
                                  elevationLevel: roomElev,
                                });
                                if (wId) setSelectedWall(wId);
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-black hover:border-sky-500 hover:bg-sky-50 transition cursor-pointer"
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const axis =
                                selectedRoom.width >= selectedRoom.height
                                  ? 'vertical'
                                  : 'horizontal';
                              const seg = computeRoomDividerWallSegment(selectedRoom, axis, 0.5);
                              const wId = addWall(seg.x1, seg.y1, seg.x2, seg.y2, {
                                wallKind: 'partition',
                                roomId: selectedRoom.id,
                                elevationLevel: roomElev,
                              });
                              if (wId) setSelectedWall(wId);
                            }}
                            className="rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-[10.5px] font-bold text-sky-950 hover:bg-sky-100 transition cursor-pointer"
                          >
                            قاطع عرضي بوسط الممر
                          </button>
                          <button
                            type="button"
                            onClick={() => setToolMode('drawWall')}
                            className="rounded-lg bg-slate-800 px-2 py-1.5 text-[10.5px] font-bold text-white hover:bg-slate-900 transition cursor-pointer"
                          >
                            رسم جدار حر ✎
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-[10px] font-medium text-neutral-700">
                          أضف جدار تقسيم مطابق تماماً لحدود الغرفة، أو استخدم أداة «جدار» للسحب والالتصاق التلقائي:
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const seg = computeRoomDividerWallSegment(selectedRoom, 'vertical', 0.5);
                              const wId = addWall(seg.x1, seg.y1, seg.x2, seg.y2, {
                                wallKind: 'partition',
                                roomId: selectedRoom.id,
                                elevationLevel: roomElev,
                              });
                              if (wId) setSelectedWall(wId);
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-black hover:border-sky-500 hover:bg-sky-50 transition cursor-pointer"
                          >
                            ║ جدار تقسيم عمودي
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const seg = computeRoomDividerWallSegment(selectedRoom, 'horizontal', 0.5);
                              const wId = addWall(seg.x1, seg.y1, seg.x2, seg.y2, {
                                wallKind: 'partition',
                                roomId: selectedRoom.id,
                                elevationLevel: roomElev,
                              });
                              if (wId) setSelectedWall(wId);
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-black hover:border-sky-500 hover:bg-sky-50 transition cursor-pointer"
                          >
                            ═ جدار تقسيم أفقي
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setToolMode('drawWall')}
                          className="w-full rounded-lg bg-slate-800 py-1.5 text-[10.5px] font-bold text-white hover:bg-slate-900 transition cursor-pointer"
                        >
                          رسم جدار تقسيم حر بالسحب ✎
                        </button>
                      </>
                    )}
                  </div>
                );
              })()}

              {/* Partial Upper-Floor / Room Elevation Level Control (دور ثانٍ جزئي فوق الغرفة) */}
              {(() => {
                const currentElev = getRoomElevationLevel(selectedRoom);
                const baseFloorNum = activeSite.floorNumber ?? 1;
                return (
                  <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/55 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                        <Building2 className="h-3.5 w-3.5 text-indigo-700" />
                        <span>مستوى الغرفة (دور علوي / فوق غرفة)</span>
                      </span>
                      <span className="rounded-md bg-indigo-700 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                        {currentElev > 0
                          ? `⬆ ${getRoomElevationLabelAr(currentElev, baseFloorNum)}`
                          : 'نفس الدور'}
                      </span>
                    </div>
                    <p className="text-[10.5px] font-medium text-indigo-900/90">
                      ارفع أي غرفة فوق غرفة أخرى في جزء من المبنى لتظهر تلقائياً كالدور الثاني في المخطط ومخطط 2.5D والخريطة التفاعلية.
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { lvl: 0, label: 'نفس الدور (الأرضي)' },
                        { lvl: 1, label: '⬆ كالدور الثاني (+1)' },
                        { lvl: 2, label: '⬆ طابق علوي (+2)' },
                        { lvl: 3, label: '⬆ طابق علوي (+3)' },
                      ].map((opt) => (
                        <button
                          key={opt.lvl}
                          type="button"
                          onClick={() =>
                            updateRoom(selectedRoom.id, {
                              elevationLevel: opt.lvl > 0 ? opt.lvl : undefined,
                            })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                            currentElev === opt.lvl
                              ? 'border-indigo-700 bg-indigo-700 text-white shadow-2xs'
                              : 'border-indigo-200 bg-white text-indigo-950 hover:bg-indigo-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {currentElev > 0 && (
                      <button
                        type="button"
                        onClick={() => setFloorplanViewMode('iso25d')}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-800 py-1.5 text-[11px] font-extrabold text-white hover:bg-indigo-900 transition cursor-pointer"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>معاينة الغرفة كدور ثانٍ في 2.5D</span>
                      </button>
                    )}
                  </div>
                );
              })()}

              {activeSite.rooms.length > 1 && (() => {
                const roomOrderIdx = activeSite.rooms.findIndex((r) => r.id === selectedRoom.id);
                const isAtBack = roomOrderIdx === 0;
                const isAtFront = roomOrderIdx === activeSite.rooms.length - 1;
                return (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-black">
                        <Layers className="h-3.5 w-3.5 text-sky-700" />
                        <span>ترتيب ظهور المساحة (المقدمة / المؤخرة)</span>
                      </span>
                      <span className="font-mono-tech rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
                        {isAtFront
                          ? 'في المقدمة'
                          : isAtBack
                          ? 'في المؤخرة'
                          : `طبقة ${roomOrderIdx + 1} من ${activeSite.rooms.length}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isAtFront}
                        onClick={() => reorderRoom(selectedRoom.id, 'toFront')}
                        title="وضع المساحة في المقدمة فوق جميع المساحات المتقاطعة معها"
                        className="flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-white px-2 py-1.5 text-[11px] font-bold text-sky-950 hover:bg-sky-50 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                      >
                        <ArrowUpToLine className="h-3.5 w-3.5 text-sky-700" />
                        <span>وضع في المقدمة</span>
                      </button>

                      <button
                        type="button"
                        disabled={isAtBack}
                        onClick={() => reorderRoom(selectedRoom.id, 'toBack')}
                        title="وضع المساحة في المؤخرة خلف جميع المساحات المتقاطعة معها"
                        className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black hover:bg-slate-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                      >
                        <ArrowDownToLine className="h-3.5 w-3.5 text-slate-700" />
                        <span>وضع في المؤخرة</span>
                      </button>

                      <button
                        type="button"
                        disabled={isAtFront}
                        onClick={() => reorderRoom(selectedRoom.id, 'forward')}
                        title="تقديم المساحة مستوى واحداً للأمام"
                        className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3 text-sky-700" />
                        <span>تقديم خطوة للأمام</span>
                      </button>

                      <button
                        type="button"
                        disabled={isAtBack}
                        onClick={() => reorderRoom(selectedRoom.id, 'backward')}
                        title="إرجاع المساحة مستوى واحداً للخلف"
                        className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black hover:bg-slate-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3 text-slate-700" />
                        <span>إرجاع خطوة للخلف</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {otherRoomsOnFloor.length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                      <Combine className="h-4 w-4 text-indigo-700" />
                      <span>دمج المربعات (مساحة / ممر / مدخل)</span>
                    </span>
                    {touchingRooms.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMergePeerIds(touchingRooms.map((r) => r.id))}
                        className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-900 hover:bg-indigo-200 cursor-pointer"
                      >
                        تحديد المتجاورة ({touchingRooms.length})
                      </button>
                    )}
                  </div>

                  <p className="text-[10.5px] font-medium text-neutral-800">
                    اختر المربعات المراد دمجها مع «{selectedRoom.name}» (أو استخدم Shift+نقر على المخطط):
                  </p>

                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-indigo-200 bg-white p-1.5">
                    {otherRoomsOnFloor.map((other) => {
                      const checked = mergePeerIds.includes(other.id);
                      const isNeighbor = touchingRooms.some((t) => t.id === other.id);
                      return (
                        <label
                          key={other.id}
                          className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px] font-bold cursor-pointer ${
                            checked ? 'bg-indigo-50 text-indigo-950' : 'text-black hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...mergePeerIds, other.id]
                                  : mergePeerIds.filter((id) => id !== other.id);
                                setMergePeerIds(next);
                                setSelectedRoomIds([selectedRoom.id, ...next]);
                              }}
                              className="accent-indigo-700"
                            />
                            <span className="truncate">{other.name}</span>
                          </span>
                          {isNeighbor && (
                            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.2 text-[9.5px] font-bold text-emerald-900">
                              مجاور
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10.5px] font-bold text-black">
                        نوع المساحة الناتجة
                      </label>
                      <select
                        value={panelMergeZoneKind}
                        onChange={(e) => setPanelMergeZoneKind(e.target.value as RoomZoneKind)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      >
                        {ROOM_ZONE_LIST.map((z) => (
                          <option key={z.kind} value={z.kind}>
                            {z.labelAr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10.5px] font-bold text-black">
                        نمط الدمج الهندسي
                      </label>
                      <select
                        value={panelMergeMode}
                        onChange={(e) => setPanelMergeMode(e.target.value as RoomMergeMode)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      >
                        <option value="exact">دمج هندسي دقيق (بدون فواصل)</option>
                        <option value="bounding">دمج مستطيل شامل (جسر/ممر)</option>
                      </select>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={panelMergeName}
                    onChange={(e) => setPanelMergeName(e.target.value)}
                    placeholder={`الاسم الناتج (مثال: ${getRoomZoneSpec(panelMergeZoneKind).defaultTitle})`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-indigo-600 focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={mergePeerIds.length === 0}
                    onClick={() => {
                      mergeRooms([selectedRoom.id, ...mergePeerIds], {
                        mode: panelMergeMode,
                        zoneKind: panelMergeZoneKind,
                        name: panelMergeName.trim() || undefined,
                      });
                      setMergePeerIds([]);
                      setPanelMergeName('');
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-45 transition cursor-pointer"
                  >
                    <Combine className="h-4 w-4" />
                    <span>
                      دمج ({1 + mergePeerIds.length} مربعات) في {getRoomZoneSpec(panelMergeZoneKind).labelAr}
                    </span>
                  </button>
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-black">
                    الأجهزة ونقاط الشبكة داخل المساحة ({roomElements.length})
                  </span>
                </div>

                {roomElements.length === 0 ? (
                  <p className="text-[11px] text-neutral-800">
                    اسحب أي نقطة شبكة أو جهاز كمبيوتر أو طابعة أو سويتش وأفلتها داخل هذه المساحة.
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto pt-1">
                    {roomElements.map((el) => (
                      <button
                        key={el.id}
                        type="button"
                        onClick={() => setSelectedElement(el.id)}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black hover:border-sky-400 cursor-pointer"
                      >
                        <span className="truncate">{el.name}</span>
                        <span className="font-mono-tech text-[10px] text-sky-800">
                          {el.type}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-black">
                    الأبعاد والمساحة (الحد الأدنى 1م)
                  </span>
                  <span className="font-mono-tech rounded-md bg-sky-100 px-1.5 py-0.5 text-[10.5px] font-extrabold text-sky-900">
                    {formatDecimal(areaM2, 2)} م²
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">العرض (متر)</label>
                    <DecimalInput
                      min={1}
                      decimals={2}
                      value={widthM}
                      onChangeValue={(val) => {
                        if (val >= 1) {
                          const nextW = metersToPixels(val, activeSite.pixelsPerMeter);
                          const nextOutline =
                            selectedRoom.angledFacade &&
                            selectedRoom.angledFacade.shape !== 'rectangular'
                              ? buildAngledFacadeOutlinePoints(
                                  nextW,
                                  selectedRoom.height,
                                  activeSite.pixelsPerMeter,
                                  selectedRoom.angledFacade
                                )
                              : scaleRoomOutlinePoints(
                                  selectedRoom.outlinePoints,
                                  selectedRoom.width,
                                  selectedRoom.height,
                                  nextW,
                                  selectedRoom.height
                                );
                          updateRoom(
                            selectedRoom.id,
                            nextOutline
                              ? { width: nextW, outlinePoints: nextOutline, dimensionsLocked: true }
                              : { width: nextW, dimensionsLocked: true },
                            true
                          );
                        }
                      }}
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">الطول (متر)</label>
                    <DecimalInput
                      min={1}
                      decimals={2}
                      value={heightM}
                      onChangeValue={(val) => {
                        if (val >= 1) {
                          const nextH = metersToPixels(val, activeSite.pixelsPerMeter);
                          const nextOutline =
                            selectedRoom.angledFacade &&
                            selectedRoom.angledFacade.shape !== 'rectangular'
                              ? buildAngledFacadeOutlinePoints(
                                  selectedRoom.width,
                                  nextH,
                                  activeSite.pixelsPerMeter,
                                  selectedRoom.angledFacade
                                )
                              : scaleRoomOutlinePoints(
                                  selectedRoom.outlinePoints,
                                  selectedRoom.width,
                                  selectedRoom.height,
                                  selectedRoom.width,
                                  nextH
                                );
                          updateRoom(
                            selectedRoom.id,
                            nextOutline
                              ? { height: nextH, outlinePoints: nextOutline, dimensionsLocked: true }
                              : { height: nextH, dimensionsLocked: true },
                            true
                          );
                        }
                      }}
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateRoom(
                      selectedRoom.id,
                      { dimensionsLocked: !selectedRoom.dimensionsLocked },
                      true
                    )
                  }
                  className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                    selectedRoom.dimensionsLocked
                      ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span>
                    {selectedRoom.dimensionsLocked
                      ? '🔒 المساحة مثبتة يدوياً — اضغط لفتح التعديل بالسحب'
                      : '🔓 تثبيت الأبعاد والمساحة (منع تغيير الحجم بالسحب)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateRoom(
                      selectedRoom.id,
                      { positionLocked: !selectedRoom.positionLocked },
                      true
                    )
                  }
                  className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                    selectedRoom.positionLocked
                      ? 'border-sky-500 bg-sky-100 text-sky-950 hover:bg-sky-200'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span>
                    {selectedRoom.positionLocked
                      ? '📌 موقع الغرفة مقفول — اضغط للسماح بتحريك القطعة'
                      : '📌 تثبيت/قفل موقع الغرفة في مكانها'}
                  </span>
                </button>
                <p className="text-[10px] font-medium text-neutral-700 leading-relaxed">
                  تبقى الغرفة ثابتة في نفس المكان الذي وُضعت به، وكل مكون (غرفة، مكتب، نقطة شبكة،
                  سويتش، باب) يُعامل كقطعة مستقلة عند التحريك.
                </p>
              </div>

              {(() => {
                const subtitle =
                  selectedRoom.outlinePoints && selectedRoom.outlinePoints.length >= 3
                    ? `${formatDecimal(areaM2, 1)}m² • ${zoneSpec.labelAr}`
                    : `${formatDecimal(widthM, 1)}×${formatDecimal(heightM, 1)}m (${formatDecimal(areaM2, 1)}m²)`;
                const lay = computeRoomLabelLayout({
                  roomWidth: selectedRoom.width,
                  roomHeight: selectedRoom.height,
                  title: selectedRoom.name,
                  subtitle,
                  offsetX: selectedRoom.labelStyle?.offsetX ?? 0,
                  offsetY: selectedRoom.labelStyle?.offsetY ?? 0,
                  fontSize: selectedRoom.labelStyle?.fontSize ?? 13,
                  lineHeight: selectedRoom.labelStyle?.lineHeight,
                  orientation: selectedRoom.labelStyle?.orientation ?? 'horizontal',
                });
                const topOffY = Math.round(lay.minCy - lay.defaultCy);
                const centerOffY = Math.round(selectedRoom.height / 2 - lay.defaultCy);
                const bottomOffY = Math.round(lay.maxCy - lay.defaultCy);
                const rightOffX = Math.round(lay.maxCx - lay.defaultCx);
                const leftOffX = Math.round(lay.minCx - lay.defaultCx);

                return (
                  <LabelStyleSection
                    labelStyle={selectedRoom.labelStyle}
                    defaultFontSize={13}
                    allowToggleVisibility
                    defaultVisible
                    presets={[
                      { label: 'أعلى الغرفة', offsetX: 0, offsetY: topOffY },
                      { label: 'المنتصف', offsetX: 0, offsetY: centerOffY },
                      { label: 'الأسفل', offsetX: 0, offsetY: bottomOffY },
                      { label: 'يمين', offsetX: rightOffX, offsetY: centerOffY },
                      { label: 'يسار', offsetX: leftOffX, offsetY: centerOffY },
                    ]}
                    onChange={(labelStyle, pushUndo = true) =>
                      updateRoom(selectedRoom.id, { labelStyle }, pushUndo)
                    }
                  />
                );
              })()}

              <p className="text-[11px] text-neutral-800">
                يمكنك تغيير مقاس الغرفة بسحب أي من مقابض التغيير الـ 8 من جميع الاتجاهات، أو سحب النص لتغيير مكانه مباشرة.
              </p>
            </div>
          );
        })()}

        {/* CASE 1: Selected Network Element */}
        {!selectedRoom && selectedElement && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-300 bg-slate-50 p-3">
              {selectedElement.type === 'rack' && <Server className="h-5 w-5 text-indigo-700" />}
              {selectedElement.type === 'switch' && <Network className="h-5 w-5 text-sky-700" />}
              {selectedElement.type === 'wallJack' && <PlugZap className="h-5 w-5 text-emerald-700" />}
              {selectedElement.type === 'wifiAp' && <Wifi className="h-5 w-5 text-blue-700" />}
              {selectedElement.type === 'computer' && <Monitor className="h-5 w-5 text-teal-700" />}
              {selectedElement.type === 'printer' && <Printer className="h-5 w-5 text-amber-700" />}
              {selectedElement.type === 'fiber' && <Layers className="h-5 w-5 text-amber-600" />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-black">{selectedElement.name}</div>
                <div className="font-mono-tech text-[10px] font-semibold text-neutral-800">
                  X: {Math.round(selectedElement.x)}px • Y: {Math.round(selectedElement.y)}px
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                updateElement(
                  selectedElement.id,
                  { positionLocked: !selectedElement.positionLocked },
                  true
                )
              }
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-extrabold transition cursor-pointer ${
                selectedElement.positionLocked
                  ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              <span>
                {selectedElement.positionLocked
                  ? '📌 موقع القطعة مقفول ومثبت — اضغط للسماح بالتحريك'
                  : '📌 تثبيت/قفل موقع هذه القطعة في مكانها'}
              </span>
            </button>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-black">الاسم / التسمية الهندسية</label>
                {selectedElement.type === 'wallJack' && (
                  <button
                    type="button"
                    onClick={() => {
                      const sw = buildingElements.find(
                        (s) => s.id === selectedElement.connectedSwitchId
                      );
                      const rack =
                        buildingElements.find((r) => r.type === 'rack' && r.id === sw?.rackId) ??
                        racks[0] ??
                        buildingRacks[0]?.element;
                      const idx =
                        activeSite.elements
                          .filter((e) => e.type === 'wallJack')
                          .findIndex((j) => j.id === selectedElement.id) + 1;
                      updateElement(selectedElement.id, {
                        name: formatJackLabel(activeSite.siteCode, rack?.rackCode ?? 'R1', idx),
                      });
                    }}
                    className="text-[10px] font-bold text-sky-800 hover:underline cursor-pointer"
                  >
                    ترقيم تلقائي
                  </button>
                )}
              </div>
              <input
                type="text"
                value={selectedElement.name}
                onChange={(e) => updateElement(selectedElement.id, { name: e.target.value }, false)}
                className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-black">
                <span>حجم النقطة / الرمز على المخطط</span>
                <div className="flex items-center gap-2">
                  {(selectedElement.scale ?? DEFAULT_ELEMENT_SCALE) !== DEFAULT_ELEMENT_SCALE && (
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedElement.id, { scale: DEFAULT_ELEMENT_SCALE }, true)
                      }
                      className="text-[10px] font-bold text-sky-700 hover:underline cursor-pointer"
                    >
                      افتراضي 30%
                    </button>
                  )}
                  <span className="font-mono-tech text-sky-800">
                    {Math.round((selectedElement.scale ?? DEFAULT_ELEMENT_SCALE) * 100)}%
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={MIN_ELEMENT_SCALE}
                max={MAX_ELEMENT_SCALE}
                step={0.05}
                value={selectedElement.scale ?? DEFAULT_ELEMENT_SCALE}
                onChange={(e) =>
                  updateElement(selectedElement.id, { scale: Number(e.target.value) }, false)
                }
                className="w-full accent-sky-700"
              />

              <div className="border-t border-slate-200 pt-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-black">
                  <span className="flex items-center gap-1">
                    <RotateCw className="h-3.5 w-3.5 text-sky-700" />
                    <span>تدوير الرمز (أو من المقبض العلوي)</span>
                  </span>
                  <span className="font-mono-tech text-sky-800">
                    {Math.round(selectedElement.rotationDeg ?? 0)}°
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 90, 180, 270].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => updateElement(selectedElement.id, { rotationDeg: deg })}
                      className={`rounded-lg border py-1 text-[10.5px] font-bold cursor-pointer ${
                        Math.round(selectedElement.rotationDeg ?? 0) === deg
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <LabelStyleSection
              labelStyle={selectedElement.labelStyle}
              defaultFontSize={DEFAULT_ITEM_LABEL_FONT_SIZE}
              allowToggleVisibility
              defaultVisible={isElementLabelVisible(
                selectedElement,
                Boolean(usePlannerStore.getState().layers.showElementLabels)
              )}
              presets={[
                { label: 'أسفل الرمز', offsetX: 0, offsetY: 0 },
                {
                  label: 'فوق الرمز',
                  offsetX: 0,
                  offsetY: -Math.round(68 * (selectedElement.scale ?? DEFAULT_ELEMENT_SCALE)),
                },
                {
                  label: 'يمين الرمز',
                  offsetX: Math.round(74 * (selectedElement.scale ?? DEFAULT_ELEMENT_SCALE)),
                  offsetY: -Math.round(34 * (selectedElement.scale ?? DEFAULT_ELEMENT_SCALE)),
                },
                {
                  label: 'يسار الرمز',
                  offsetX: -Math.round(74 * (selectedElement.scale ?? DEFAULT_ELEMENT_SCALE)),
                  offsetY: -Math.round(34 * (selectedElement.scale ?? DEFAULT_ELEMENT_SCALE)),
                },
              ]}
              onChange={(labelStyle, pushUndo = true) =>
                updateElement(selectedElement.id, { labelStyle }, pushUndo)
              }
            />

            {/* Device Hardware & Manufacturer Card */}
            {(() => {
              const presets = deviceCatalog.filter(
                (p) => p.baseElementType === selectedElement.type || p.type === selectedElement.type
              );
              const fallback = getDefaultHardwareMetadata(selectedElement.type, {
                ports: selectedElement.ports,
                isPoe: selectedElement.isPoe,
                jackVariant: selectedElement.jackVariant,
                powerWatts: selectedElement.powerWatts,
              });
              const manufacturer = selectedElement.manufacturer ?? fallback.manufacturer ?? '';
              const modelName = selectedElement.modelName ?? fallback.modelName ?? '';
              const partNumber = selectedElement.partNumber ?? fallback.partNumber ?? '';
              const specsSummary = selectedElement.specsSummary ?? fallback.specsSummary ?? '';

              return (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-black">
                    <span className="flex items-center gap-1.5">
                      <Factory className="h-4 w-4 text-sky-700" />
                      <span>معلومات الجهاز والشركة المصنّعة</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePage('catalog')}
                      className="text-[10px] font-bold text-sky-800 hover:underline cursor-pointer"
                    >
                      + إضافة موديل
                    </button>
                  </div>

                  {presets.length > 0 && (
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-black">
                        اختيار سريع من الكتالوج ({presets.length})
                      </label>
                      <select
                        value={
                          presets.find(
                            (p) => p.manufacturer === manufacturer && p.modelName === modelName
                          )?.id ?? ''
                        }
                        onChange={(e) => {
                          if (e.target.value) {
                            applyHardwarePreset(selectedElement.id, e.target.value);
                          }
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                      >
                        <option value="">تخصيص يدوي...</option>
                        {presets.map((p) => {
                          const typeLabel =
                            deviceTypes.find((dt) => dt.code === p.type)?.label ?? p.type;
                          const yearTag = p.printerSpecs?.releaseYear
                            ? ` (${p.printerSpecs.releaseYear})`
                            : '';
                          return (
                            <option key={p.id} value={p.id}>
                              [{typeLabel}]{yearTag} {p.manufacturer} — {p.modelName}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">
                        الشركة المصنّعة
                      </label>
                      <input
                        type="text"
                        value={manufacturer}
                        onChange={(e) =>
                          updateElement(selectedElement.id, { manufacturer: e.target.value }, false)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">
                        الموديل (Model)
                      </label>
                      <input
                        type="text"
                        value={modelName}
                        onChange={(e) =>
                          updateElement(selectedElement.id, { modelName: e.target.value }, false)
                        }
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">
                      رقم القطعة (Part No.)
                    </label>
                    <input
                      type="text"
                      value={partNumber}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { partNumber: e.target.value }, false)
                      }
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-black focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">
                        عنوان IP (IP Address)
                      </label>
                      <input
                        type="text"
                        value={selectedElement.ipAddress ?? ''}
                        placeholder="مثال: 192.168.1.50"
                        onChange={(e) =>
                          updateElement(selectedElement.id, { ipAddress: e.target.value }, false)
                        }
                        className="font-mono-tech w-full rounded-lg border border-sky-300 bg-sky-50/40 px-2 py-1.5 text-[11px] font-bold text-sky-950 placeholder:text-neutral-500 focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">
                        الرقم التسلسلي / MAC
                      </label>
                      <input
                        type="text"
                        value={selectedElement.serialOrMac ?? ''}
                        placeholder="AA:BB:CC:11:22:33"
                        onChange={(e) =>
                          updateElement(selectedElement.id, { serialOrMac: e.target.value }, false)
                        }
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-black placeholder:text-neutral-500 focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">
                      المواصفات الفنية
                    </label>
                    <textarea
                      rows={2}
                      value={specsSummary}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { specsSummary: e.target.value }, false)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-black focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>
              );
            })()}

            {selectedElement.type === 'rack' && (() => {
              const rackMountType = resolveRackMountType(selectedElement);
              const mountSpec = RACK_MOUNT_TYPE_SPECS[rackMountType];
              const rackSummary = computeRackPowerSummary(
                selectedElement,
                buildingElements,
                buildingCables
              );
              const unmountedFloorDevices = activeSite.elements.filter(
                (el) =>
                  (el.type === 'switch' || el.type === 'server') &&
                  el.rackId !== selectedElement.id
              );
              const pduPercent =
                rackSummary.pduCapacityWatts > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (rackSummary.totalElectricalWatts / rackSummary.pduCapacityWatts) * 100
                      )
                    )
                  : 0;

              return (
                <div className="space-y-3">
                  {/* Clear Architectural Principle Banner */}
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50/90 p-2.5 text-[10.5px] font-bold leading-relaxed text-amber-950">
                    <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <div>
                        الكابينة تحمل السويتشات والخوادم/السيرفرات بداخلها وتتصل بها عبر الكهرباء فقط (AC PDU).
                      </div>
                      <div className="mt-0.5 font-semibold text-amber-900/90">
                        نقاط الشبكة تتصل بـ <strong>السويتشات</strong> داخل الكابينة وليس بالكابينة مباشرة.
                      </div>
                    </div>
                  </div>

                  {/* Cabinet Installation Type: Floor-Standing Cabinet vs Wall-Mounted Cabinet */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-black">
                      نوع تثبيت الكابينة (دولاب أرضي أو معلّقة بالجدار)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['floor_standing', 'wall_mounted'] as const).map((mt) => {
                        const sp = RACK_MOUNT_TYPE_SPECS[mt];
                        const active = rackMountType === mt;
                        return (
                          <button
                            key={mt}
                            type="button"
                            onClick={() =>
                              updateElement(selectedElement.id, { rackMountType: mt })
                            }
                            className={`flex flex-col items-start rounded-xl border p-2 text-right transition cursor-pointer ${
                              active
                                ? mt === 'wall_mounted'
                                  ? 'border-teal-700 bg-teal-50 text-teal-950 shadow-2xs'
                                  : 'border-indigo-700 bg-indigo-50 text-indigo-950 shadow-2xs'
                                : 'border-slate-300 bg-slate-50 text-black hover:bg-white'
                            }`}
                          >
                            <span className="text-[11px] font-extrabold">{sp.shortLabelAr}</span>
                            <span className="mt-0.5 text-[9.5px] font-semibold text-neutral-700">
                              {mt === 'floor_standing'
                                ? 'دولاب أرضي (24U–47U)'
                                : 'معلّقة بالجدار (6U–18U)'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {rackMountType === 'wall_mounted' && rackSummary.mountedServers.length > 0 && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-2 text-[10.5px] font-bold text-rose-950">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
                      <span>
                        يُنصح بتحويل الكابينة إلى <strong>دولاب أرضي (Floor-Standing 24U/42U)</strong> عند تركيب الخوادم والسيرفرات لتحمّل الوزن والعمق والتهوية.
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">
                      رمز الراك للترقيم (Rack Code)
                    </label>
                    <input
                      type="text"
                      maxLength={5}
                      value={selectedElement.rackCode ?? 'R1'}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { rackCode: e.target.value.toUpperCase() })
                      }
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">
                      ارتفاع الكابينة ({mountSpec.shortLabelAr} — Rack Units)
                    </label>
                    <div
                      className={`grid gap-1.5 ${
                        mountSpec.allowedUnits.length >= 5 ? 'grid-cols-5' : 'grid-cols-4'
                      }`}
                    >
                      {mountSpec.allowedUnits.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => updateElement(selectedElement.id, { rackUnits: u })}
                          className={`rounded-xl border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                            (selectedElement.rackUnits ?? mountSpec.defaultUnits) === u
                              ? rackMountType === 'wall_mounted'
                                ? 'border-teal-700 bg-teal-50 text-teal-950'
                                : 'border-indigo-700 bg-indigo-50 text-indigo-950'
                              : 'border-slate-300 bg-slate-50 text-black hover:bg-slate-100'
                          }`}
                        >
                          {u}U
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Mini Visual Cabinet Bay Elevation (مخطط توزيع الأجهزة داخل الكابينة) */}
                  <div className="rounded-xl border border-slate-300 bg-slate-900 p-2.5 text-white space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-300">
                      <span>
                        {rackMountType === 'wall_mounted'
                          ? 'مخطط الكابينة الجدارية المعلّقة'
                          : 'مخطط الدولاب الأرضي من الداخل'}
                      </span>
                      <span className="font-mono-tech text-amber-300">
                        {rackSummary.usedUnits}U / {rackSummary.totalUnits}U
                      </span>
                    </div>
                    <div className="space-y-1 rounded-lg border border-slate-700 bg-slate-950 p-1.5">
                      {rackSummary.mountedSwitches.map((sw) => (
                        <button
                          key={`bay-${sw.id}`}
                          type="button"
                          onClick={() => setSelectedElement(sw.id)}
                          className="flex w-full items-center justify-between rounded border border-sky-500/60 bg-sky-950/90 px-2 py-1 text-[10px] font-bold text-sky-100 hover:border-sky-300 cursor-pointer"
                        >
                          <span className="font-mono-tech truncate">{sw.name}</span>
                          <span className="font-mono-tech shrink-0 text-[9px] text-sky-300">
                            1U • {sw.ports ?? 24}P
                          </span>
                        </button>
                      ))}
                      {rackSummary.mountedServers.map((srv) => (
                        <button
                          key={`bay-${srv.id}`}
                          type="button"
                          onClick={() => setSelectedElement(srv.id)}
                          className="flex w-full items-center justify-between rounded border border-cyan-500/70 bg-cyan-950/90 px-2 py-1.5 text-[10px] font-bold text-cyan-100 hover:border-cyan-300 cursor-pointer"
                        >
                          <span className="font-mono-tech truncate">{srv.name}</span>
                          <span className="font-mono-tech shrink-0 text-[9px] text-cyan-300">
                            {srv.serverUnits ?? 2}U خادم
                          </span>
                        </button>
                      ))}
                      {rackSummary.mountedDevices.length === 0 && (
                        <div className="py-2 text-center text-[10px] font-semibold text-slate-400">
                          مساحة الوحدات فارغة — أضف سويتش أو خادم بالأسفل
                        </div>
                      )}
                      <div className="flex items-center justify-between rounded border border-amber-500/60 bg-amber-950/80 px-2 py-0.5 text-[9.5px] font-bold text-amber-200">
                        <span>⚡ وحدة توزيع الكهرباء (Rack PDU)</span>
                        <span className="font-mono-tech">
                          {rackSummary.pduUsedOutlets}/{rackSummary.pduTotalOutlets} •{' '}
                          {rackSummary.totalElectricalWatts}W
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Rack PDU Electrical Power Summary */}
                  <div className="rounded-xl border border-amber-200 bg-amber-50/45 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-extrabold text-amber-950">
                      <span className="flex items-center gap-1.5">
                        <Zap className="h-3.5 w-3.5 text-amber-700" />
                        <span>التغذية الكهربائية داخل الكابينة (PDU)</span>
                      </span>
                      <span className="font-mono-tech text-[10.5px]">
                        {rackSummary.pduUsedOutlets}/{rackSummary.pduTotalOutlets} مخارج
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg border border-amber-200/80 bg-white px-2 py-1.5">
                        <div className="text-[10px] font-semibold text-neutral-600">السعة المستخدمة</div>
                        <div
                          className={`font-mono-tech font-extrabold ${
                            rackSummary.isOverUnits ? 'text-rose-700' : 'text-black'
                          }`}
                        >
                          {rackSummary.usedUnits}U / {rackSummary.totalUnits}U
                        </div>
                      </div>
                      <div className="rounded-lg border border-amber-200/80 bg-white px-2 py-1.5">
                        <div className="text-[10px] font-semibold text-neutral-600">الحمل الكهربائي AC</div>
                        <div
                          className={`font-mono-tech font-extrabold ${
                            rackSummary.isOverPduCapacity ? 'text-rose-700' : 'text-amber-950'
                          }`}
                        >
                          {rackSummary.totalElectricalWatts}W / {rackSummary.pduCapacityWatts}W
                        </div>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70">
                      <div
                        className={`h-full rounded-full ${
                          rackSummary.isOverPduCapacity ? 'bg-rose-600' : 'bg-amber-600'
                        }`}
                        style={{ width: `${pduPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Mounted Switches & Servers Hosted INSIDE this Rack */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-black">
                        السويتشات والخوادم داخل الكابينة
                      </span>
                      <span className="font-mono-tech rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-900">
                        {rackSummary.mountedSwitches.length} سويتش • {rackSummary.mountedServers.length} سيرفر
                      </span>
                    </div>

                    {rackSummary.mountedDevices.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-300 bg-white px-2.5 py-2 text-[11px] font-medium text-neutral-700">
                        لا توجد سويتشات أو خوادم مثبّتة داخل هذه الكابينة بعد. أضف سويتش أو خادم بالأسفل.
                      </p>
                    ) : (() => {
                      const intraRackLinks = getIntraRackSwitchFeedLinks(
                        selectedElement.id,
                        buildingElements,
                        buildingCables
                      );
                      return (
                      <div className="space-y-1.5">
                        {rackSummary.mountedDevices.map((dev) => {
                          const devFloor = siblingSites.find((sf) =>
                            sf.elements.some((e) => e.id === dev.id)
                          );
                          const isSameFloor = devFloor?.id === activeSite.id;
                          const isSw = dev.type === 'switch';
                          const fedByInRack = isSw
                            ? intraRackLinks.filter((l) => l.fedSwitch.id === dev.id)
                            : [];
                          const feedsInRack = isSw
                            ? intraRackLinks.filter((l) => l.feederSwitch.id === dev.id)
                            : [];
                          return (
                            <div
                              key={dev.id}
                              className="flex flex-col gap-1.5 rounded-lg border border-slate-300 bg-white p-2 text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isSameFloor) setSelectedElement(dev.id);
                                  }}
                                  className="flex min-w-0 flex-1 items-center gap-1.5 text-right font-extrabold text-black hover:text-sky-700 cursor-pointer"
                                >
                                  {isSw ? (
                                    <Network className="h-3.5 w-3.5 shrink-0 text-sky-700" />
                                  ) : (
                                    <Server className="h-3.5 w-3.5 shrink-0 text-cyan-700" />
                                  )}
                                  <span className="font-mono-tech truncate">
                                    {dev.name}
                                    {!isSameFloor && devFloor ? ` (${devFloor.name})` : ''}
                                  </span>
                                </button>
                                <span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-extrabold text-amber-900">
                                  ⚡ كهرباء PDU
                                </span>
                              </div>
                              {isSw && (fedByInRack.length > 0 || feedsInRack.length > 0) && (
                                <div className="flex flex-wrap items-center gap-1 text-[9.5px] font-bold">
                                  {fedByInRack.map((l) => (
                                    <span
                                      key={`in-${l.cable.id}`}
                                      className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-emerald-900"
                                    >
                                      ⬅ يتغذى من {l.feederSwitch.name}
                                    </span>
                                  ))}
                                  {feedsInRack.map((l) => (
                                    <span
                                      key={`out-${l.cable.id}`}
                                      className="rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-sky-900"
                                    >
                                      ➡ يغذّي {l.fedSwitch.name}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-1.5 text-[10px]">
                                <span className="font-mono-tech font-bold text-slate-600">
                                  {isSw
                                    ? `${dev.ports ?? 24} منفذ${dev.isPoe ? ' PoE' : ''}`
                                    : `خادم ${dev.serverUnits ?? 2}U`}
                                  {dev.rackPowerOutlet ? ` • ${dev.rackPowerOutlet}` : ''}
                                </span>
                                <div className="flex items-center gap-1">
                                  {isSw && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setToolMode('drawCable');
                                        startCableFromSwitch(dev.id);
                                      }}
                                      title="توصيل كيبل شبكة من هذا السويتش إلى سويتش آخر أو نقاط الشبكة"
                                      className="flex items-center gap-1 rounded-md bg-sky-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-sky-800 cursor-pointer"
                                    >
                                      <Cable className="h-3 w-3" />
                                      <span>توصيل شبكة</span>
                                    </button>
                                  )}
                                  {isSameFloor && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateElement(dev.id, { rackId: undefined })
                                      }
                                      title="إخراج الجهاز من هذه الكابينة"
                                      className="rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-800 cursor-pointer"
                                    >
                                      إخراج
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      );
                    })()}

                    {/* Dedicated Intra-Rack Switch-to-Switch Feeding Panel (سويتش يغذّي آخر داخل نفس الكابينة) */}
                    {rackSummary.mountedSwitches.length >= 2 && (() => {
                      const sameFloorRackSwitches = rackSummary.mountedSwitches.filter((sw) =>
                        activeSite.elements.some((e) => e.id === sw.id)
                      );
                      const intraLinks = getIntraRackSwitchFeedLinks(
                        selectedElement.id,
                        activeSite.elements,
                        activeSite.cables
                      );
                      const effectiveFeederId =
                        sameFloorRackSwitches.some((s) => s.id === rackFeedSourceId)
                          ? rackFeedSourceId
                          : sameFloorRackSwitches[0]?.id ?? '';
                      const targetChoices = sameFloorRackSwitches.filter(
                        (s) => s.id !== effectiveFeederId
                      );
                      const effectiveFedId =
                        targetChoices.some((s) => s.id === rackFeedTargetId)
                          ? rackFeedTargetId
                          : targetChoices[0]?.id ?? '';
                      const alreadyLinkedPair = intraLinks.some(
                        (l) =>
                          l.feederSwitch.id === effectiveFeederId &&
                          l.fedSwitch.id === effectiveFedId
                      );

                      return sameFloorRackSwitches.length >= 2 ? (
                        <div className="space-y-2 rounded-xl border border-sky-300 bg-sky-50/70 p-2.5 text-[11px]">
                          <div className="flex items-center justify-between gap-1.5 font-extrabold text-sky-950">
                            <span className="flex items-center gap-1">
                              <Cable className="h-3.5 w-3.5 text-sky-700" />
                              <span>تغذية السويتشات داخل نفس الكابينة</span>
                            </span>
                            <span className="font-mono-tech rounded bg-sky-200/80 px-1.5 py-0.5 text-[9.5px] text-sky-950">
                              {intraLinks.length} ربط داخلي
                            </span>
                          </div>

                          {intraLinks.length > 0 && (
                            <div className="space-y-1">
                              {intraLinks.map((lnk) => (
                                <div
                                  key={lnk.cable.id}
                                  className="flex flex-col gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[10px]"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono-tech font-extrabold text-black truncate">
                                      {lnk.feederSwitch.name}{' '}
                                      <span className="text-sky-700">──يغذّي──▶</span>{' '}
                                      {lnk.fedSwitch.name}
                                    </span>
                                    <select
                                      aria-label="نوع كيبل الربط داخل الكابينة"
                                      value={lnk.cable.cableType}
                                      onChange={(e) => {
                                        const nextType = e.target.value as CableType;
                                        const spec = getCableTypeSpec(nextType);
                                        updateCableMeta(lnk.cable.id, {
                                          cableType: nextType,
                                          ...(spec.isFiber ? { color: spec.defaultColor } : {}),
                                        });
                                      }}
                                      className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1 py-0.5 text-[9.5px] font-bold text-black cursor-pointer"
                                    >
                                      {(['Cat6', 'Cat6A', 'Cat7', 'Cat8', 'MMF_OM3', 'MMF_OM4', 'SMF_OS2'] as CableType[]).map(
                                        (ct) => (
                                          <option key={ct} value={ct}>
                                            {getCableTypeSpec(ct).shortCode}
                                          </option>
                                        )
                                      )}
                                    </select>
                                  </div>
                                  <div className="flex items-center justify-between gap-1 text-[9.5px]">
                                    <span className="font-bold text-emerald-800">
                                      باتش كورد مباشر داخل الكابينة
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => reverseCableDirection(lnk.cable.id)}
                                        title="عكس اتجاه التغذية بين السويتشين"
                                        className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                                      >
                                        ⇄ عكس التغذية
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteCable(lnk.cable.id)}
                                        className="rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                                      >
                                        فصل ×
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">
                                السويتش المُغذّي (المصدر)
                              </span>
                              <select
                                aria-label="السويتش المغذي داخل الكابينة"
                                value={effectiveFeederId}
                                onChange={(e) => setRackFeedSourceId(e.target.value)}
                                className="font-mono-tech mt-0.5 w-full rounded-lg border border-sky-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black"
                              >
                                {sameFloorRackSwitches.map((sw) => (
                                  <option key={sw.id} value={sw.id}>
                                    {sw.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold text-slate-700">
                                السويتش المُغذّى (المستقبِل)
                              </span>
                              <select
                                aria-label="السويتش المغذى داخل الكابينة"
                                value={effectiveFedId}
                                onChange={(e) => setRackFeedTargetId(e.target.value)}
                                className="font-mono-tech mt-0.5 w-full rounded-lg border border-sky-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black"
                              >
                                {targetChoices.map((sw) => (
                                  <option key={sw.id} value={sw.id}>
                                    {sw.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label="نوع كيبل التغذية داخل الكابينة"
                              value={rackFeedCableType}
                              onChange={(e) => setRackFeedCableType(e.target.value as CableType)}
                              className="font-mono-tech rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black"
                            >
                              <option value="Cat6A">Cat6A باتش (10G)</option>
                              <option value="Cat6">Cat6 باتش (1G)</option>
                              <option value="Cat7">Cat7 S/FTP</option>
                              <option value="Cat8">Cat8 (25G/40G)</option>
                              <option value="MMF_OM4">ألياف OM4 SFP+</option>
                              <option value="SMF_OS2">ألياف OS2 SFP+</option>
                            </select>
                            <button
                              type="button"
                              disabled={!effectiveFeederId || !effectiveFedId}
                              onClick={() => {
                                if (!effectiveFeederId || !effectiveFedId) return;
                                autoConnectCable(effectiveFedId, effectiveFeederId, {
                                  cableType: rackFeedCableType,
                                  extensionMethod: 'direct_patch',
                                  allowParallelLink: alreadyLinkedPair,
                                });
                              }}
                              className="flex-1 rounded-lg bg-emerald-700 px-2 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
                            >
                              {alreadyLinkedPair ? '+ مسار رديف (LACP)' : '🔗 ربط وتغذية الآن'}
                            </button>
                          </div>

                          {sameFloorRackSwitches.length >= 2 &&
                            intraLinks.length < sameFloorRackSwitches.length - 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  for (let i = 0; i + 1 < sameFloorRackSwitches.length; i += 1) {
                                    const feeder = sameFloorRackSwitches[i];
                                    const fed = sameFloorRackSwitches[i + 1];
                                    const exists = intraLinks.some(
                                      (l) =>
                                        (l.feederSwitch.id === feeder.id && l.fedSwitch.id === fed.id) ||
                                        (l.feederSwitch.id === fed.id && l.fedSwitch.id === feeder.id)
                                    );
                                    if (!exists) {
                                      autoConnectCable(fed.id, feeder.id, {
                                        cableType: rackFeedCableType,
                                        extensionMethod: 'direct_patch',
                                      });
                                    }
                                  }
                                }}
                                className="w-full rounded-lg border border-sky-400 bg-white px-2 py-1 text-[10px] font-extrabold text-sky-900 hover:bg-sky-100 cursor-pointer"
                              >
                                ⚡ ربط تسلسلي تلقائي لكل سويتشات الكابينة ({sameFloorRackSwitches.map((s) => s.name).join(' ← ')})
                              </button>
                            )}
                        </div>
                      ) : null;
                    })()}

                    {/* Quick Mount Existing Switch/Server into this Rack */}
                    {unmountedFloorDevices.length > 0 && (
                      <select
                        aria-label="تثبيت سويتش أو سيرفر موجود داخل الكابينة"
                        value=""
                        onChange={(e) => {
                          const targetDevId = e.target.value;
                          if (!targetDevId) return;
                          updateElement(targetDevId, {
                            rackId: selectedElement.id,
                            rackPowerSource: 'rack_pdu',
                          });
                        }}
                        className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-950 focus:border-indigo-600 focus:outline-none cursor-pointer"
                      >
                        <option value="">+ تثبيت سويتش / خادم موجود داخل هذه الكابينة...</option>
                        {unmountedFloorDevices.map((dev) => (
                          <option key={dev.id} value={dev.id}>
                            {dev.name} ({dev.type === 'switch' ? 'سويتش' : 'خادم / سيرفر'})
                          </option>
                        ))}
                      </select>
                    )}

                    {/* Auto-feed new switch option when a switch already exists in this cabinet */}
                    {rackSummary.mountedSwitches.length > 0 && (
                      <label className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-[10px] font-bold text-emerald-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoFeedNewRackSwitch}
                          onChange={(e) => setAutoFeedNewRackSwitch(e.target.checked)}
                          className="accent-emerald-700"
                        />
                        <span>
                          تغذية السويتش الجديد تلقائياً من{' '}
                          <strong className="font-mono-tech">
                            {rackSummary.mountedSwitches[0].name}
                          </strong>{' '}
                          (باتش كورد)
                        </span>
                      </label>
                    )}

                    {/* Quick Add New Switch OR New Server directly inside this Rack */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const offsetIdx = rackSummary.mountedDevices.length;
                          const primarySw = rackSummary.mountedSwitches[0];
                          const newSwId = addElement(
                            'switch',
                            Math.max(40, Math.round(selectedElement.x - 68)),
                            Math.round(selectedElement.y + offsetIdx * 34),
                            {
                              rackId: selectedElement.id,
                              rackPowerSource: 'rack_pdu',
                              rackPowerOutlet: `PDU-${String(rackSummary.pduUsedOutlets + 1).padStart(2, '0')}`,
                            }
                          );
                          if (newSwId && primarySw && autoFeedNewRackSwitch) {
                            autoConnectCable(newSwId, primarySw.id, {
                              cableType: rackFeedCableType,
                              extensionMethod: 'direct_patch',
                            });
                          }
                          if (newSwId) setSelectedElement(newSwId);
                        }}
                        className="flex items-center justify-center gap-1 rounded-xl bg-sky-700 px-2 py-2 text-[10.5px] font-bold text-white hover:bg-sky-800 transition cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span>إضافة سويتش</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const offsetIdx = rackSummary.mountedDevices.length;
                          const newSrvId = addElement(
                            'server',
                            Math.max(40, Math.round(selectedElement.x - 68)),
                            Math.round(selectedElement.y + offsetIdx * 34),
                            {
                              rackId: selectedElement.id,
                              serverFormFactor: 'rackmount',
                              rackPowerSource: 'rack_pdu',
                              rackPowerOutlet: `PDU-${String(rackSummary.pduUsedOutlets + 1).padStart(2, '0')}`,
                            }
                          );
                          // Auto-link server network interface to first switch in this same cabinet if present
                          const hostSw = rackSummary.mountedSwitches[0];
                          if (newSrvId && hostSw) {
                            autoConnectCable(newSrvId, hostSw.id, {
                              cableType: 'Cat6A',
                              extensionMethod: 'direct_patch',
                            });
                          }
                          if (newSrvId) setSelectedElement(newSrvId);
                        }}
                        className="flex items-center justify-center gap-1 rounded-xl bg-cyan-700 px-2 py-2 text-[10.5px] font-bold text-white hover:bg-cyan-800 transition cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span>إضافة خادم / سيرفر</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {selectedElement.type === 'switch' && (() => {
              const stats = getSwitchPowerAndPorts(
                selectedElement,
                buildingElements,
                buildingCables
              );
              const poePercent =
                stats.budgetWatts > 0
                  ? Math.min(100, Math.round((stats.usedWatts / stats.budgetWatts) * 100))
                  : stats.usedWatts > 0
                  ? 100
                  : 0;

              return (
                <div className="space-y-3.5">
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                    <label className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                      <Zap className="h-3.5 w-3.5 text-amber-700" />
                      <span>الكابينة الحاضنة والتغذية الكهربائية (كهرباء فقط)</span>
                    </label>
                    <select
                      value={selectedElement.rackId ?? ''}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          rackId: e.target.value || undefined,
                        })
                      }
                      className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-amber-600 focus:outline-none"
                    >
                      <option value="">غير مثبّت داخل كابينة (تثبيت جداري / مستقل)</option>
                      {buildingRacks.map((opt) => (
                        <option key={opt.element.id} value={opt.element.id}>
                          {opt.element.name} ({opt.element.rackCode ?? 'R1'})
                          {opt.isCrossFloor ? ` — ${opt.floor.name}` : ''}
                        </option>
                      ))}
                    </select>
                    {selectedElement.rackId && (() => {
                      const hostRk = buildingRacks.find(
                        (opt) => opt.element.id === selectedElement.rackId
                      )?.element;
                      return (
                        <div className="space-y-2 pt-1">
                          <div className="rounded-lg border border-amber-300/80 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-amber-950">
                            ⚡ يتصل السويتش بالكابينة{' '}
                            <span className="font-mono-tech">{hostRk?.name ?? 'الكابينة'}</span>{' '}
                            عبر <strong>الكهرباء فقط (PDU)</strong> — والربط الشبكي يتم بين السويتش ونقاط الشبكة.
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label className="mb-0.5 block text-[10px] font-bold text-amber-950">
                                مصدر التغذية بالكابينة
                              </label>
                              <select
                                value={selectedElement.rackPowerSource ?? 'rack_pdu'}
                                onChange={(e) =>
                                  updateElement(selectedElement.id, {
                                    rackPowerSource: e.target
                                      .value as NonNullable<typeof selectedElement.rackPowerSource>,
                                  })
                                }
                                className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black focus:border-amber-600 focus:outline-none"
                              >
                                {(
                                  Object.keys(RACK_POWER_SOURCE_LABELS) as Array<
                                    keyof typeof RACK_POWER_SOURCE_LABELS
                                  >
                                ).map((k) => (
                                  <option key={k} value={k}>
                                    {k === 'rack_pdu'
                                      ? 'Rack PDU (AC)'
                                      : k === 'ups_pdu'
                                      ? 'UPS PDU'
                                      : 'مأخذ مباشر AC'}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-0.5 block text-[10px] font-bold text-amber-950">
                                مخرج الكهرباء (PDU)
                              </label>
                              <input
                                type="text"
                                placeholder="PDU-01"
                                value={selectedElement.rackPowerOutlet ?? ''}
                                onChange={(e) =>
                                  updateElement(
                                    selectedElement.id,
                                    { rackPowerOutlet: e.target.value },
                                    false
                                  )
                                }
                                className="font-mono-tech w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10.5px] font-bold text-black focus:border-amber-600 focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">
                      عدد المنافذ (Ports)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {([24, 48] as const).map((ports) => (
                        <button
                          key={ports}
                          type="button"
                          onClick={() => updateElement(selectedElement.id, { ports })}
                          className={`rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                            (selectedElement.ports ?? 24) === ports
                              ? 'border-sky-700 bg-sky-50 text-black'
                              : 'border-slate-300 bg-slate-50 text-black hover:bg-slate-100'
                          }`}
                        >
                          {ports} منفذ
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-black">دعم الطاقة (PoE)</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateElement(selectedElement.id, {
                            isPoe: !selectedElement.isPoe,
                            poeBudgetWatts: !selectedElement.isPoe
                              ? selectedElement.poeBudgetWatts || 370
                              : 0,
                          })
                        }
                        className={`rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                          selectedElement.isPoe
                            ? 'border-emerald-400 bg-emerald-50 text-black'
                            : 'border-slate-300 bg-white text-black'
                        }`}
                      >
                        {selectedElement.isPoe ? 'PoE مفعّل' : 'Non-PoE'}
                      </button>
                    </div>

                    {selectedElement.isPoe && (
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-black">
                          ميزانية الطاقة القصوى (Watts)
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {[370, 740].map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                updateElement(selectedElement.id, { poeBudgetWatts: w })
                              }
                              className={`font-mono-tech rounded-lg border py-1.5 text-xs font-bold transition cursor-pointer ${
                                (selectedElement.poeBudgetWatts ?? 370) === w
                                  ? 'border-sky-700 bg-sky-50 text-black'
                                  : 'border-slate-300 bg-white text-black'
                              }`}
                            >
                              {w}W
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div
                    className={`rounded-xl border p-3 ${
                      stats.isOverPoeBudget
                        ? 'border-rose-400 bg-rose-50'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-black">
                        <BatteryCharging
                          className={`h-4 w-4 ${
                            stats.isOverPoeBudget ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        />
                        <span>ميزانية PoE</span>
                      </span>
                      <span
                        className={`font-mono-tech font-bold ${
                          stats.isOverPoeBudget ? 'text-rose-700' : 'text-black'
                        }`}
                      >
                        {stats.usedWatts}W / {stats.budgetWatts}W
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          stats.isOverPoeBudget
                            ? 'bg-rose-600'
                            : poePercent > 80
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{ width: `${poePercent}%` }}
                      />
                    </div>

                    {stats.isOverPoeBudget && (
                      <p className="mt-2 flex items-center gap-1 text-[11px] font-bold text-rose-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>تجاوز استهلاك الطاقة سعة السويتش! فعّل PoE أو أضف سويتش آخر.</span>
                      </p>
                    )}

                    <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
                      <span className="font-semibold text-black">المنافذ المستخدمة:</span>
                      <span
                        className={`font-mono-tech font-bold ${
                          stats.isOverPortCapacity ? 'text-rose-700' : 'text-black'
                        }`}
                      >
                        {stats.usedPorts} / {stats.totalPorts} منفذ
                      </span>
                    </div>
                  </div>

                  {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                    allowCrossBuilding: true,
                    isUplink: true,
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setToolMode('drawCable');
                      startCableFromSwitch(selectedElement.id);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-sky-800 transition cursor-pointer"
                  >
                    <Cable className="h-4 w-4" />
                    <span>رسم مسار كيبل يدوياً من هذا السويتش</span>
                  </button>
                  <p className="text-[10.5px] font-medium text-neutral-700">
                    يمكنك التبديل لأي دور أو مبنى آخر أثناء الرسم ثم النقر على السويتش الهدف للربط.
                  </p>
                </div>
              );
            })()}

            {selectedElement.type === 'wallJack' && (
              <div className="space-y-3">
                {/* Network Point Testing & Identification Card */}
                {(() => {
                  const idSummary = getWallJackIdentitySummary(selectedElement);
                  const testSt = idSummary.testStatus;
                  const statusClasses =
                    testSt === 'passed'
                      ? 'border-emerald-300 bg-emerald-100 text-emerald-950'
                      : testSt === 'warning'
                      ? 'border-amber-300 bg-amber-100 text-amber-950'
                      : testSt === 'failed'
                      ? 'border-rose-300 bg-rose-100 text-rose-950'
                      : 'border-slate-300 bg-slate-100 text-slate-800';
                  return (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-emerald-950">
                          بطاقة تعريف واختبار النقطة الشبكية
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${statusClasses}`}
                        >
                          {idSummary.testStatusLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                        <div className="rounded-lg border border-emerald-200 bg-white px-2 py-1">
                          <span className="block text-[9.5px] font-bold text-neutral-600">
                            رقم النقطة
                          </span>
                          <span className="font-mono-tech font-extrabold text-black">
                            #{idSummary.pointNumber}
                          </span>
                        </div>
                        <div className="rounded-lg border border-emerald-200 bg-white px-2 py-1">
                          <span className="block text-[9.5px] font-bold text-neutral-600">
                            الترميز الخاص
                          </span>
                          <span className="font-mono-tech font-extrabold text-emerald-900">
                            {idSummary.pointCode}
                          </span>
                        </div>
                      </div>

                      {(selectedElement.pointLocation ||
                        selectedElement.patchPanelPort ||
                        selectedElement.switchPort ||
                        selectedElement.vlanId) && (
                        <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[10.5px] space-y-0.5">
                          {selectedElement.pointLocation && (
                            <div className="font-bold text-black">
                              الموقع التفصيلي: {selectedElement.pointLocation}
                            </div>
                          )}
                          <div className="font-mono-tech flex flex-wrap gap-2 text-[10px] font-bold text-neutral-700">
                            {selectedElement.patchPanelPort && (
                              <span>PP: {selectedElement.patchPanelPort}</span>
                            )}
                            {selectedElement.switchPort && (
                              <span>Port: {selectedElement.switchPort}</span>
                            )}
                            {selectedElement.vlanId && <span>{selectedElement.vlanId}</span>}
                          </div>
                        </div>
                      )}

                      {selectedElement.pointTest && (
                        <div className="font-mono-tech flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold text-neutral-700">
                          <span>
                            آخر فحص:{' '}
                            {new Date(selectedElement.pointTest.testedAt).toLocaleString('ar-SA')}
                          </span>
                          {selectedElement.pointTest.rttMs != null && (
                            <span className="text-emerald-900">
                              RTT: {Math.round(selectedElement.pointTest.rttMs)} ms
                            </span>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setNetworkPointTestTarget({
                            source: 'floorplan',
                            elementId: selectedElement.id,
                            siteId: activeSite.id,
                            buildingId: activeSite.subFacilityId ?? null,
                            roomId: selectedElement.roomId ?? null,
                          })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 transition cursor-pointer"
                      >
                        <PlugZap className="h-3.5 w-3.5" />
                        <span>اختبار وتعريف النقطة (الرقم • الترميز • الموقع)</span>
                      </button>
                    </div>
                  );
                })()}

                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    نوع نقطة الشبكة (RJ45)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedElement.id, { jackVariant: 'single' })
                      }
                      className={`rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                        (selectedElement.jackVariant ?? 'single') === 'single'
                          ? 'border-emerald-700 bg-emerald-50 text-black'
                          : 'border-slate-300 bg-slate-50 text-black'
                      }`}
                    >
                      Single RJ45 (مفرد)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedElement.id, { jackVariant: 'dual' })
                      }
                      className={`rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                        selectedElement.jackVariant === 'dual'
                          ? 'border-emerald-700 bg-emerald-50 text-black'
                          : 'border-slate-300 bg-slate-50 text-black'
                      }`}
                    >
                      Dual RJ45 (مزدوج)
                    </button>
                  </div>
                </div>
                {(() => {
                  const jackUsage = getWallJackPortUsage(selectedElement, activeSite);
                  const patchedDevices = jackUsage.connectedIds
                    .map((cid) => activeSite.elements.find((e) => e.id === cid))
                    .filter((e): e is NonNullable<typeof e> => Boolean(e));
                  return (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-emerald-950">
                        <span>الأجهزة المتصلة بهذه النقطة (Patch Cord)</span>
                        <span className="font-mono-tech rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-[10px]">
                          {jackUsage.used}/{jackUsage.capacity} RJ45
                        </span>
                      </div>
                      {patchedDevices.length === 0 ? (
                        <div className="text-[10.5px] font-semibold text-neutral-700">
                          لا يوجد كمبيوتر أو طابعة مربوطة بهذه النقطة حالياً (الربط يتم تلقائياً عند إضافة جهاز في نفس الغرفة).
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {patchedDevices.map((pd) => (
                            <div
                              key={pd.id}
                              className="flex items-center justify-between rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10.5px] font-bold text-black"
                            >
                              <span className="flex items-center gap-1.5">
                                {pd.type === 'printer' ? (
                                  <Printer className="h-3 w-3 text-amber-700" />
                                ) : (
                                  <Monitor className="h-3 w-3 text-teal-700" />
                                )}
                                <span>{pd.name}</span>
                              </span>
                              <span className="font-mono-tech text-[9.5px] text-neutral-700">
                                {pd.ipAddress || (pd.type === 'printer' ? 'طابعة' : 'كمبيوتر')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                  allowCrossBuilding: true,
                })}
              </div>
            )}

            {selectedElement.type === 'wifiAp' && (
              <div className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    استهلاك الطاقة (PoE)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[15, 30].map((watts) => (
                      <button
                        key={watts}
                        type="button"
                        onClick={() => updateElement(selectedElement.id, { powerWatts: watts })}
                        className={`font-mono-tech rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                          (selectedElement.powerWatts ?? 15) === watts
                            ? 'border-sky-700 bg-sky-50 text-black'
                            : 'border-slate-300 bg-slate-50 text-black'
                        }`}
                      >
                        {watts}W {watts === 30 ? '(PoE+)' : '(PoE)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label className="font-bold text-black">نصف قطر التغطية (متر)</label>
                    <span className="font-mono-tech font-bold text-black">
                      {selectedElement.coverageRadiusMeters ?? 12}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={30}
                    step={1}
                    value={selectedElement.coverageRadiusMeters ?? 12}
                    onChange={(e) =>
                      updateElement(
                        selectedElement.id,
                        { coverageRadiusMeters: Number(e.target.value) },
                        false
                      )
                    }
                    className="w-full accent-sky-700"
                  />
                </div>
                {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                  allowCrossBuilding: true,
                })}
              </div>
            )}

            {selectedElement.type === 'computer' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
                  <div className="text-[11px] font-extrabold text-teal-950">
                    مواصفات جهاز الكمبيوتر / محطة العمل
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">المعالج (CPU)</label>
                      <input
                        type="text"
                        value={selectedElement.computerSpecs?.cpu ?? ''}
                        onChange={(e) =>
                          updateElement(
                            selectedElement.id,
                            {
                              computerSpecs: {
                                ...selectedElement.computerSpecs,
                                cpu: e.target.value,
                              },
                            },
                            false
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">RAM (GB)</label>
                      <input
                        type="number"
                        min={2}
                        value={selectedElement.computerSpecs?.ramGb ?? 16}
                        onChange={(e) =>
                          updateElement(
                            selectedElement.id,
                            {
                              computerSpecs: {
                                ...selectedElement.computerSpecs,
                                ramGb: Number(e.target.value) || 8,
                              },
                            },
                            false
                          )
                        }
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">نظام التشغيل</label>
                      <input
                        type="text"
                        value={selectedElement.computerSpecs?.os ?? ''}
                        onChange={(e) =>
                          updateElement(
                            selectedElement.id,
                            {
                              computerSpecs: {
                                ...selectedElement.computerSpecs,
                                os: e.target.value,
                              },
                            },
                            false
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">منفذ الشبكة</label>
                      <input
                        type="text"
                        value={selectedElement.computerSpecs?.nicSpeed ?? ''}
                        onChange={(e) =>
                          updateElement(
                            selectedElement.id,
                            {
                              computerSpecs: {
                                ...selectedElement.computerSpecs,
                                nicSpeed: e.target.value,
                              },
                            },
                            false
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                      />
                    </div>
                  </div>
                </div>
                {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                  allowWallJack: true,
                  allowCrossBuilding: true,
                })}
              </div>
            )}

            {selectedElement.type === 'printer' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                  <div className="text-[11px] font-extrabold text-amber-950">
                    مواصفات الطابعة الشبكية
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">تقنية الطباعة</label>
                    <input
                      type="text"
                      value={selectedElement.printerSpecs?.printTech ?? ''}
                      onChange={(e) =>
                        updateElement(
                          selectedElement.id,
                          {
                            printerSpecs: {
                              ...selectedElement.printerSpecs,
                              printTech: e.target.value,
                            },
                          },
                          false
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">بروتوكولات الطباعة الشبكية</label>
                    <input
                      type="text"
                      value={selectedElement.printerSpecs?.protocols ?? ''}
                      onChange={(e) =>
                        updateElement(
                          selectedElement.id,
                          {
                            printerSpecs: {
                              ...selectedElement.printerSpecs,
                              protocols: e.target.value,
                            },
                          },
                          false
                        )
                      }
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                    />
                  </div>
                </div>
                {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                  allowWallJack: true,
                  allowCrossBuilding: true,
                })}
              </div>
            )}

            {selectedElement.type === 'server' && (
              <div className="space-y-3">
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                  <label className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                    <Zap className="h-3.5 w-3.5 text-amber-700" />
                    <span>تثبيت الخادم / السيرفر داخل الكابينة (كهرباء PDU فقط)</span>
                  </label>
                  <select
                    value={selectedElement.rackId ?? ''}
                    onChange={(e) =>
                      updateElement(selectedElement.id, {
                        rackId: e.target.value || undefined,
                        serverFormFactor: e.target.value ? 'rackmount' : 'tower',
                      })
                    }
                    className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-amber-600 focus:outline-none"
                  >
                    <option value="">غير مثبّت داخل كابينة (خادم مستقل Tower)</option>
                    {buildingRacks.map((opt) => (
                      <option key={opt.element.id} value={opt.element.id}>
                        {opt.element.name} ({RACK_MOUNT_TYPE_SPECS[resolveRackMountType(opt.element)].shortLabelAr}{' '}
                        • {opt.element.rackUnits ?? 24}U)
                        {opt.isCrossFloor ? ` — ${opt.floor.name}` : ''}
                      </option>
                    ))}
                  </select>
                  {selectedElement.rackId && (
                    <div className="rounded-lg border border-amber-300/80 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-amber-950">
                      ⚡ الخادم مثبّت داخل الكابينة ويتغذى منها عبر <strong>الكهرباء (PDU)</strong>، بينما يتصل شبكياً بـ <strong>السويتش</strong> أدناه.
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1, 2, 4] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => updateElement(selectedElement.id, { serverUnits: u })}
                        className={`rounded-lg border py-1 text-xs font-bold cursor-pointer ${
                          (selectedElement.serverUnits ?? 2) === u
                            ? 'border-cyan-700 bg-cyan-50 text-black'
                            : 'border-slate-300 bg-white text-black'
                        }`}
                      >
                        {u}U
                      </button>
                    ))}
                  </div>
                </div>
                {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                  allowCrossBuilding: true,
                })}
              </div>
            )}

            {selectedElement.type === 'fiber' && (() => {
              const currSpec = getCableTypeSpec(selectedElement.cableType ?? 'SMF_OS2');
              return (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-extrabold text-amber-950">
                      <span>إعدادات الألياف البصرية (Fiber Optics)</span>
                      <span
                        className="font-mono-tech rounded border bg-white px-1.5 py-0.5 text-[10px]"
                        style={{ borderColor: currSpec.defaultColor, color: currSpec.defaultColor }}
                      >
                        {currSpec.shortCode}
                      </span>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-black">
                        معيار الألياف (SMF / MMF / Specialized FO)
                      </label>
                      <select
                        value={currSpec.type}
                        onChange={(e) => {
                          const nextType = e.target.value as CableType;
                          const nextSpec = getCableTypeSpec(nextType);
                          updateElement(selectedElement.id, {
                            cableType: nextType,
                            specsSummary: `${nextSpec.coreSpec} • ${nextSpec.wavelength} • ${nextSpec.description}`,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                      >
                        {CABLE_CATEGORY_GROUPS.filter((g) => g.category !== 'copper').map((grp) => (
                          <optgroup key={grp.category} label={grp.label}>
                            {CABLE_TYPE_SPECS.filter((s) => s.category === grp.category).map((spec) => (
                              <option key={spec.type} value={spec.type}>
                                {spec.labelAr} ({spec.coreSpec})
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-black">
                        وظيفة وشكل الرمز على المخطط
                      </label>
                      <select
                        value={selectedElement.fiberRole ?? 'termination'}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            fiberRole: e.target.value as FiberNodeRole,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                      >
                        {(Object.keys(FIBER_ROLE_LABELS) as FiberNodeRole[]).map((role) => (
                          <option key={role} value={role}>
                            {FIBER_ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] font-bold text-black">
                          عدد الشعيرات (Cores)
                        </label>
                        <select
                          value={selectedElement.fiberCoreCount ?? 4}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              fiberCoreCount: Number(e.target.value),
                            })
                          }
                          className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                        >
                          {[2, 4, 6, 8, 12, 24, 48, 96].map((cnt) => (
                            <option key={cnt} value={cnt}>
                              {cnt} Core
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] font-bold text-black">
                          نوع الموصل (Connector)
                        </label>
                        <select
                          value={selectedElement.fiberConnector ?? 'LC'}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              fiberConnector: e.target.value as FiberConnectorType,
                            })
                          }
                          className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                        >
                          {(['LC', 'SC', 'ST', 'FC', 'MPO/MTP'] as const).map((conn) => (
                            <option key={conn} value={conn}>
                              {conn}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-[10.5px] font-medium text-neutral-800">
                      {currSpec.coreSpec} • {currSpec.wavelength} • مدى حتى{' '}
                      <span className="font-mono-tech font-bold text-black">
                        {currSpec.maxMeters >= 1000
                          ? `${currSpec.maxMeters / 1000} كم`
                          : `${currSpec.maxMeters}م`}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveCableType(currSpec.type);
                      setToolMode('drawCable');
                      startCableFromSwitch(selectedElement.id);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 transition cursor-pointer"
                  >
                    <Cable className="h-4 w-4" />
                    <span>توصيل مسار ألياف ({currSpec.shortCode}) من هنا</span>
                  </button>

                  {renderSwitchConnector(selectedElement.id, selectedElement.connectedSwitchId, {
                    allowCrossBuilding: true,
                    isUplink: true,
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {/* CASE 2: Selected Cable */}
        {!selectedRoom && !selectedElement && selectedCable && (() => {
          const anchor = resolveCableAnchor(
            selectedCable,
            activeSite.elements,
            activeSite,
            sites,
            subFacilities
          );
          const pts = getCableFullPoints(
            selectedCable,
            activeSite.elements,
            activeSite,
            sites,
            subFacilities
          );
          const metrics = calculateCableMetrics(
            pts,
            activeSite.pixelsPerMeter,
            CABLE_SLACK_MULTIPLIER,
            selectedCable.cableType,
            anchor?.verticalMeters ?? 0,
            anchor?.interBuildingMeters ?? 0,
            Boolean(anchor?.isCrossBuilding)
          );
          const cableSpec = getCableTypeSpec(selectedCable.cableType);
          const swResolved = resolveBuildingElement(
            selectedCable.sourceSwitchId,
            activeSite,
            sites
          );
          const sw = anchor?.sourceElement ?? swResolved?.element;
          const swFloor = anchor?.isCrossFloor || anchor?.isCrossBuilding ? anchor.sourceFloor : undefined;
          const swBuildingName =
            anchor?.isCrossBuilding && swFloor?.subFacilityId
              ? subFacilities.find((sf) => sf.id === swFloor.subFacilityId)?.name
              : undefined;
          const activeExtMethod =
            selectedCable.extensionMethod ??
            resolveDefaultExtensionMethod(
              selectedCable.cableType,
              Boolean(anchor?.isCrossBuilding),
              Boolean(anchor?.isCrossFloor)
            );
          const extSpec = getCableExtensionSpec(activeExtMethod);
          const target = activeSite.elements.find((e) => e.id === selectedCable.targetElementId);

          return (
            <div className="space-y-4">
              <div
                className={`rounded-xl border p-3.5 ${
                  metrics.exceedsCat6Limit
                    ? 'border-rose-400 bg-rose-50'
                    : 'border-emerald-400 bg-emerald-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  {metrics.exceedsCat6Limit ? (
                    <AlertTriangle className="h-5 w-5 text-rose-700" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                  )}
                  <div>
                    <div className="text-xs font-bold text-black">
                      {metrics.exceedsCat6Limit
                        ? `! تحذير: تجاوز حد ${cableSpec.maxMeters}m لمسار ${cableSpec.shortCode}`
                        : `مسار مطابق لمعيار ${cableSpec.shortCode} (${cableSpec.maxMeters >= 1000 ? `${cableSpec.maxMeters / 1000}كم` : `${cableSpec.maxMeters}م`})`}
                    </div>
                    <div className="text-[11px] font-medium text-neutral-800">
                      {cableSpec.labelAr} • يشمل 15% هامش أمان
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">من السويتش/الكابينة:</span>
                  <span className="font-mono-tech font-bold text-black text-left">
                    {sw?.name ?? '—'}
                    {swBuildingName
                      ? ` (${swBuildingName}${swFloor ? ` / ${swFloor.name}` : ''})`
                      : swFloor
                      ? ` (${swFloor.name})`
                      : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">إلى الجهاز / السويتش:</span>
                  <span className="font-mono-tech font-bold text-black">
                    {target?.name ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">نوع التمديد:</span>
                  <span className="font-bold text-teal-900">{extSpec.shortLabelAr}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">المسافة الأفقية:</span>
                  <span className="font-mono-tech font-bold text-black">
                    {formatDecimal(metrics.horizontalMeters, 1)}m
                  </span>
                </div>
                {metrics.isCrossBuilding && (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-teal-800">نقطة الاتصال:</span>
                      <span className="font-bold text-teal-950">خارج المبنى</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-teal-800">المسافة الخارجية بين المباني:</span>
                      <span className="font-mono-tech font-bold text-teal-950">
                        +{formatDecimal(metrics.interBuildingMeters, 1)}m
                      </span>
                    </div>
                    {anchor?.interBuildingDirectionDeg != null && (
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-teal-800">الاتجاه نحو المبنى الآخر:</span>
                        <span className="font-bold text-teal-950">
                          {anchor.interBuildingDirectionArrow} {anchor.interBuildingDirectionLabelAr}{' '}
                          <span className="font-mono-tech">({anchor.interBuildingDirectionDeg}°)</span>
                        </span>
                      </div>
                    )}
                  </>
                )}
                {metrics.isCrossFloor && (
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-indigo-800">
                      الصاعد الرأسي ({anchor?.floorDelta ?? 1} دور):
                    </span>
                    <span className="font-mono-tech font-bold text-indigo-900">
                      +{formatDecimal(metrics.verticalMeters, 1)}m
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-bold text-black">الطول الفعلي (+15%):</span>
                  <span
                    className={`font-mono-tech font-extrabold ${
                      metrics.exceedsCat6Limit ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatDecimal(metrics.totalMeters, 1)}m
                  </span>
                </div>
              </div>

              {/* Cable Route & Path Editor */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-black">تغيير وتعديل مسار الكيبل</div>
                  {sw &&
                    target &&
                    (sw.type === 'switch' || sw.type === 'fiber') &&
                    (target.type === 'switch' || target.type === 'fiber') && (
                      <button
                        type="button"
                        onClick={() => reverseCableDirection(selectedCable.id)}
                        title="عكس اتجاه التغذية بين السويتشين (سواء في نفس المبنى أو مبنى آخر)"
                        className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-extrabold text-amber-950 hover:bg-amber-100 cursor-pointer"
                      >
                        ⇄ عكس التغذية
                      </button>
                    )}
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    السويتش / الكبينة المصدر (المبنى الحالي أو مبنى آخر)
                  </label>
                  <select
                    value={selectedCable.sourceSwitchId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const isCrossBld = crossBuildingConnectables.some(
                        (o) => o.element.id === nextId
                      );
                      const isCrossFlr = buildingConnectables.some(
                        (o) => o.element.id === nextId && o.isCrossFloor
                      );
                      const nextExt = resolveDefaultExtensionMethod(
                        selectedCable.cableType,
                        isCrossBld,
                        isCrossFlr
                      );
                      updateCableMeta(selectedCable.id, {
                        sourceSwitchId: nextId,
                        extensionMethod: nextExt,
                        ...(isCrossBld && selectedCable.interBuildingMeters == null
                          ? { interBuildingMeters: DEFAULT_INTER_BUILDING_METERS }
                          : {}),
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                  >
                    <optgroup label={`المبنى الحالي (${activeSite.name})`}>
                      {buildingConnectables
                        .filter((opt) => opt.element.id !== selectedCable.targetElementId)
                        .map((opt) => {
                          const hostRk =
                            opt.element.type === 'switch' && opt.element.rackId
                              ? buildingElements.find(
                                  (r) => r.type === 'rack' && r.id === opt.element.rackId
                                )
                              : undefined;
                          return (
                            <option key={opt.element.id} value={opt.element.id}>
                              {opt.element.name}
                              {hostRk ? ` [داخل ${hostRk.name}]` : ''}
                              {opt.isCrossFloor
                                ? ` — ${opt.floor.name} (+${formatDecimal(opt.verticalMeters, 1)}m رأسي)`
                                : ''}
                            </option>
                          );
                        })}
                    </optgroup>
                    {crossBuildingConnectables.filter(
                      (o) => o.element.id !== selectedCable.targetElementId
                    ).length > 0 && (
                      <optgroup label="🏢 مباني أخرى (ربط بين المباني)">
                        {crossBuildingConnectables
                          .filter((o) => o.element.id !== selectedCable.targetElementId)
                          .map((opt) => (
                            <option key={opt.element.id} value={opt.element.id}>
                              {opt.buildingName} ({opt.floor.name}) — {opt.element.name}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    نوع الكيبل / الألياف البصرية (نوع التوصيل)
                  </label>
                  <select
                    value={selectedCable.cableType}
                    onChange={(e) => {
                      const nextType = e.target.value as CableType;
                      const nextSpec = getCableTypeSpec(nextType);
                      updateCableMeta(selectedCable.id, {
                        cableType: nextType,
                        ...(nextSpec.isFiber ? { color: nextSpec.defaultColor } : {}),
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                  >
                    {CABLE_CATEGORY_GROUPS.map((grp) => (
                      <optgroup key={grp.category} label={grp.label}>
                        {CABLE_TYPE_SPECS.filter((s) => s.category === grp.category).map((spec) => (
                          <option key={spec.type} value={spec.type}>
                            {spec.labelAr} ({spec.coreSpec})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <p className="mt-1 text-[10.5px] font-medium text-neutral-700">
                    {cableSpec.description}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    نوع التمديد والمسار الهندسي
                  </label>
                  <select
                    value={activeExtMethod}
                    onChange={(e) => {
                      const nextExt = e.target.value as CableExtensionMethod;
                      const needsDist =
                        nextExt === 'underground_duct' || nextExt === 'aerial_messenger';
                      updateCableMeta(selectedCable.id, {
                        extensionMethod: nextExt,
                        ...(needsDist && selectedCable.interBuildingMeters == null
                          ? { interBuildingMeters: DEFAULT_INTER_BUILDING_METERS }
                          : {}),
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                  >
                    {CABLE_EXTENSION_SPECS.map((ext) => (
                      <option key={ext.method} value={ext.method}>
                        {ext.labelAr}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10.5px] font-medium text-neutral-700">
                    {extSpec.description}
                  </p>
                </div>

                {(metrics.isCrossBuilding ||
                  activeExtMethod === 'underground_duct' ||
                  activeExtMethod === 'aerial_messenger') && (() => {
                  const activeDirDeg =
                    selectedCable.interBuildingDirectionDeg ??
                    anchor?.interBuildingDirectionDeg ??
                    90;
                  const activeDirInfo = formatCompassDirectionAr(activeDirDeg);
                  const currentSubObj = activeSite.subFacilityId
                    ? subFacilities.find((sf) => sf.id === activeSite.subFacilityId)
                    : undefined;
                  const remoteSubObj = anchor?.sourceFloor?.subFacilityId
                    ? subFacilities.find((sf) => sf.id === anchor.sourceFloor?.subFacilityId)
                    : undefined;
                  const autoVec =
                    currentSubObj && remoteSubObj
                      ? computeInterBuildingVector(currentSubObj, remoteSubObj, subFacilities)
                      : null;

                  return (
                    <div className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1 text-[11px] font-extrabold text-teal-950">
                          <Compass className="h-3.5 w-3.5 text-teal-700" />
                          <span>نقطة الاتصال الخارجية (المسافة والاتجاه)</span>
                        </span>
                        {autoVec?.hasPhysicalCoords && (
                          <button
                            type="button"
                            onClick={() => {
                              updateCableMeta(selectedCable.id, {
                                interBuildingDirectionDeg: autoVec.directionDeg,
                                ...(autoVec.distanceMeters != null
                                  ? { interBuildingMeters: autoVec.distanceMeters }
                                  : {}),
                              });
                            }}
                            className="rounded-md border border-teal-400 bg-white px-2 py-0.5 text-[10px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                          >
                            حساب تلقائي من موقع المبنيين
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold text-teal-900">
                            المسافة بين النقطتين (متر)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            step={1}
                            value={selectedCable.interBuildingMeters ?? DEFAULT_INTER_BUILDING_METERS}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              updateCableMeta(selectedCable.id, { interBuildingMeters: val });
                            }}
                            className="font-mono-tech w-full rounded-lg border border-teal-300 bg-white px-2 py-1.5 text-xs font-bold text-black focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold text-teal-900">
                            زاوية الاتجاه (0°–359°)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={359}
                            step={5}
                            value={activeDirDeg}
                            onChange={(e) => {
                              const deg = normalizeCompassBearing(Number(e.target.value) || 0);
                              updateCableMeta(selectedCable.id, {
                                interBuildingDirectionDeg: deg,
                              });
                            }}
                            className="font-mono-tech w-full rounded-lg border border-teal-300 bg-white px-2 py-1.5 text-xs font-bold text-black focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-teal-900">
                          <span>تحديد اتجاه نقطة الخروج خارج المبنى:</span>
                          <span>
                            {activeDirInfo.arrow} {activeDirInfo.labelAr} ({activeDirInfo.deg}°)
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {COMPASS_DIRECTIONS_AR.map((dir) => {
                            const isActive = Math.abs(activeDirInfo.deg - dir.deg) <= 15 ||
                              (dir.deg === 0 && activeDirInfo.deg >= 345);
                            return (
                              <button
                                key={dir.deg}
                                type="button"
                                onClick={() =>
                                  updateCableMeta(selectedCable.id, {
                                    interBuildingDirectionDeg: dir.deg,
                                  })
                                }
                                title={`${dir.labelAr} (${dir.deg}°)`}
                                className={`rounded-lg border px-1.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                                  isActive
                                    ? 'border-teal-700 bg-teal-700 text-white shadow-xs'
                                    : 'border-teal-200 bg-white text-teal-950 hover:bg-teal-100'
                                }`}
                              >
                                {dir.arrow} {dir.labelAr}
                              </button>
                            );
                          })}
                        </div>
                        <p className="mt-1 text-[10px] font-medium text-teal-800">
                          يمكنك أيضاً سحب نقطة الاتصال الخارجية مباشرة حول محيط المبنى على المخطط.
                        </p>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-black">
                    لون المسار (لتمييزه عن باقي المسارات)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CABLE_ROUTE_COLORS.map((clr) => {
                      const activeColor = getCableRouteColor(
                        selectedCable,
                        undefined,
                        activeSite.cables
                      );
                      return (
                        <button
                          key={clr}
                          type="button"
                          onClick={() => updateCableMeta(selectedCable.id, { color: clr })}
                          className={`h-6 w-6 rounded-full border-2 transition cursor-pointer ${
                            activeColor === clr
                              ? 'scale-110 border-black ring-2 ring-sky-500/40'
                              : 'border-white shadow-xs hover:scale-105'
                          }`}
                          style={{ backgroundColor: clr }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                    <span>إظهار طول ومقاس الكيبل على المخطط</span>
                    <input
                      type="checkbox"
                      checked={selectedCable.labelStyle?.visible ?? Boolean(layers.showCableLengths)}
                      onChange={(e) =>
                        updateCableMeta(selectedCable.id, {
                          labelStyle: {
                            ...selectedCable.labelStyle,
                            visible: e.target.checked,
                          },
                        })
                      }
                      className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                    />
                  </label>
                  <label className="mb-1.5 block text-[11px] font-bold text-black">
                    خلفية ولون تسمية الكيبل (الشفافية افتراضي)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CANVAS_LABEL_COLOR_OPTIONS.map((opt) => {
                      const currentFill = selectedCable.labelStyle?.fillColor ?? DEFAULT_LABEL_FILL_COLOR;
                      const isActive = currentFill === opt.fillColor;
                      const isTransparent = opt.fillColor === 'transparent';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateCableMeta(selectedCable.id, {
                              labelStyle: {
                                ...selectedCable.labelStyle,
                                fillColor: isTransparent ? 'transparent' : opt.fillColor,
                                borderColor: isTransparent ? undefined : opt.borderColor,
                                textColor: isTransparent ? undefined : opt.textColor,
                              },
                            })
                          }
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                            isActive
                              ? 'border-sky-700 bg-sky-100/80 text-black ring-1 ring-sky-600/30'
                              : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="inline-block h-3.5 w-3.5 shrink-0 rounded border"
                            style={{
                              backgroundColor: isTransparent ? '#f8fafc' : opt.fillColor,
                              borderColor: isTransparent ? '#94a3b8' : opt.borderColor,
                              backgroundImage: isTransparent
                                ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)'
                                : undefined,
                              backgroundSize: isTransparent ? '6px 6px' : undefined,
                              backgroundPosition: isTransparent ? '0 0, 0 3px, 3px -3px, -3px 0' : undefined,
                            }}
                          />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-black">
                    تغيير شكل المسار بضغطة زر
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCablePresetRoute(selectedCable.id, 'hv')}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                    >
                      زاوية (أفقي ← عمودي)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCablePresetRoute(selectedCable.id, 'vh')}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                    >
                      زاوية (عمودي ← أفقي)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCablePresetRoute(selectedCable.id, 'direct')}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                    >
                      خط مستقيم
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (pts.length >= 2) {
                          const mid = {
                            x: Math.round((pts[0].x + pts[pts.length - 1].x) / 2),
                            y: Math.round((pts[0].y + pts[pts.length - 1].y) / 2),
                          };
                          insertCableWaypoint(selectedCable.id, selectedCable.waypoints.length, mid);
                        }
                      }}
                      className="rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-[11px] font-bold text-black hover:bg-sky-100 cursor-pointer"
                    >
                      + نقطة انحناء
                    </button>
                  </div>
                </div>

                {/* Waypoints list */}
                <div className="space-y-1.5 border-t border-slate-200 pt-2">
                  <div className="text-[11px] font-bold text-black">
                    نقاط الانحناء الحالية ({selectedCable.waypoints.length})
                  </div>
                  {selectedCable.waypoints.length === 0 ? (
                    <p className="text-[11px] text-neutral-800">
                      المسار مستقيم حاليًا. انقر على علامة (+) في منتصف الخط على المخطط لإضافة انحناء وسحبه.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {selectedCable.waypoints.map((wp, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="font-bold text-black">نقطة {idx + 1}</span>
                          <span className="font-mono-tech text-[10px] font-semibold text-black">
                            ({Math.round(wp.x)}, {Math.round(wp.y)})
                          </span>
                          <button
                            type="button"
                            onClick={() => removeCableWaypoint(selectedCable.id, idx)}
                            title="حذف نقطة الانحناء"
                            className="rounded px-1.5 py-0.5 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <p className="text-[10px] leading-relaxed text-neutral-800">
                  تلميح: اسحب الدوائر الزرقاء على الخط لتغيير مساره مباشرة، أو انقر مرتين على أي نقطة لحذفها.
                </p>
              </div>
            </div>
          );
        })()}

        {/* CASE 3: Selected Wall */}
        {!selectedRoom && !selectedElement && !selectedCable && selectedWall && (() => {
          const wallPx = Math.hypot(
            selectedWall.x2 - selectedWall.x1,
            selectedWall.y2 - selectedWall.y1
          );
          const wallMeters = pixelsToMeters(wallPx, activeSite.pixelsPerMeter);
          const activeKind = selectedWall.wallKind ?? 'solid';
          const splittable = findSplittableRoomForWall(
            selectedWall,
            activeSite.rooms,
            activeSite.pixelsPerMeter
          );
          const extendedPreview = extendWallToEnclosingRoomBounds(selectedWall, activeSite.rooms);
          return (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between font-bold text-black">
                <span className="flex items-center gap-1.5">
                  <BrickWall className="h-4 w-4 text-sky-700" />
                  <span>{WALL_KIND_SPECS[activeKind].labelAr}</span>
                </span>
                <span className="font-mono-tech text-sky-800">
                  {formatDecimal(wallMeters, 2)} م
                </span>
              </div>

              {/* Wall Style Picker */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">نوع الجدار</label>
                <div className="grid grid-cols-3 gap-1">
                  {(['solid', 'partition', 'glass'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() =>
                        updateWallEndpoints(
                          selectedWall.id,
                          {
                            wallKind: kind,
                            thicknessCm: WALL_KIND_SPECS[kind].defaultThicknessCm,
                          },
                          true
                        )
                      }
                      className={`rounded-lg border py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                        activeKind === kind
                          ? 'border-sky-700 bg-sky-700 text-white'
                          : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                      }`}
                    >
                      {WALL_KIND_SPECS[kind].shortLabelAr}
                    </button>
                  ))}
                </div>
              </div>

              {/* Exact Length (m) & Thickness (cm) */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-black">
                    طول الجدار (متر)
                  </label>
                  <input
                    type="number"
                    min={0.3}
                    max={200}
                    step={0.1}
                    value={Number(wallMeters.toFixed(2))}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val) || val < 0.3) return;
                      const resized = resizeWallEndpointsToMeters(
                        selectedWall,
                        val,
                        activeSite.pixelsPerMeter
                      );
                      updateWallEndpoints(selectedWall.id, resized, true);
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-black">
                    سماكة الجدار (سم)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    step={1}
                    value={selectedWall.thicknessCm ?? WALL_KIND_SPECS[activeKind].defaultThicknessCm}
                    onChange={(e) => {
                      const cm = Math.max(5, Math.min(60, Number(e.target.value) || 15));
                      updateWallEndpoints(selectedWall.id, { thicknessCm: cm }, true);
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Quick Alignment & Corridor/Room Flush Snap */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateWallEndpoints(
                        selectedWall.id,
                        straightenWallEndpoints(selectedWall, 'horizontal'),
                        true
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white py-1.5 text-[10.5px] font-bold text-black hover:bg-sky-50 hover:border-sky-400 cursor-pointer"
                  >
                    ═ تثبيت أفقي
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateWallEndpoints(
                        selectedWall.id,
                        straightenWallEndpoints(selectedWall, 'vertical'),
                        true
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white py-1.5 text-[10.5px] font-bold text-black hover:bg-sky-50 hover:border-sky-400 cursor-pointer"
                  >
                    ║ تثبيت عمودي
                  </button>
                </div>
                {extendedPreview && (
                  <button
                    type="button"
                    onClick={() =>
                      updateWallEndpoints(
                        selectedWall.id,
                        {
                          x1: extendedPreview.x1,
                          y1: extendedPreview.y1,
                          x2: extendedPreview.x2,
                          y2: extendedPreview.y2,
                          roomId: extendedPreview.roomId,
                        },
                        true
                      )
                    }
                    className="w-full rounded-lg border border-sky-400 bg-sky-50 py-1.5 text-[10.5px] font-extrabold text-sky-950 hover:bg-sky-100 transition cursor-pointer"
                  >
                    ↔ تمديد ومطابقة الجدار مع حافتي الغرفة / الممر
                  </button>
                )}
              </div>

              {/* Split Enclosing Room into 2 Independent Rooms at this Wall */}
              {splittable && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-2.5 space-y-1.5">
                  <div className="text-[10.5px] font-extrabold text-emerald-950">
                    هذا الجدار يقسم «{splittable.targetRoom.name}» بالكامل
                  </div>
                  <button
                    type="button"
                    onClick={() => splitRoomByWall(selectedWall.id)}
                    className="w-full rounded-lg bg-emerald-700 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800 transition cursor-pointer"
                  >
                    ✂ تحويل التقسيم إلى غرفتين مستقلتين
                  </button>
                </div>
              )}

              <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                <span>إظهار طول الجدار على المخطط</span>
                <input
                  type="checkbox"
                  checked={selectedWall.labelStyle?.visible ?? Boolean(layers.showWallLengths)}
                  onChange={(e) =>
                    updateWallEndpoints(
                      selectedWall.id,
                      {
                        labelStyle: {
                          ...selectedWall.labelStyle,
                          visible: e.target.checked,
                        },
                      },
                      true
                    )
                  }
                  className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                />
              </label>
              <p className="text-[10.5px] text-neutral-800">
                اسحب جسم الجدار لنقله أو اسحب الطرفين الأزرقين مع الالتصاق التلقائي بحواف الغرف والممرات.
              </p>
              <button
                type="button"
                onClick={() => deleteWall(selectedWall.id)}
                className="w-full rounded-xl border border-rose-300 bg-rose-50 py-2 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
              >
                حذف الجدار
              </button>
            </div>
          );
        })()}

        {/* CASE 3.5: Selected Building Symbol */}
        {!selectedRoom &&
          !selectedElement &&
          !selectedCable &&
          !selectedWall &&
          selectedBuildingSymbol && (() => {
            const presetMeta = BUILDING_SYMBOL_PRESETS.find(
              (p) => p.symbolType === selectedBuildingSymbol.symbolType
            );
            return (
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <Building className="h-4 w-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-black truncate">
                      {presetMeta?.title ?? 'رمز مبنى / ملحقات'}
                    </div>
                    <div className="text-[10px] font-semibold text-neutral-700">
                      {presetMeta?.subtitle ?? 'مكتبة المباني وملحقات البناء'}
                    </div>
                    <div className="font-mono-tech mt-0.5 text-[9.5px] font-semibold text-emerald-900">
                      الموقع المثبت: X: {Math.round(selectedBuildingSymbol.x)}px • Y: {Math.round(selectedBuildingSymbol.y)}px
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateBuildingSymbol(
                      selectedBuildingSymbol.id,
                      { positionLocked: !selectedBuildingSymbol.positionLocked },
                      true
                    )
                  }
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-extrabold transition cursor-pointer ${
                    selectedBuildingSymbol.positionLocked
                      ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span>
                    {selectedBuildingSymbol.positionLocked
                      ? '📌 موقع الملحق/الدرج مقفول ومثبت — اضغط للسماح بالتحريك'
                      : '📌 تثبيت/قفل موقع الملحق أو الدرج في مكان إفلاته'}
                  </span>
                </button>

                {/* Multi-Story Vertical Core Sync Card (Elevators & Staircases connected across ALL floors) */}
                {isVerticalCoreSymbolType(selectedBuildingSymbol.symbolType) && (() => {
                  const sameBuildingFloors = sites.filter((s) =>
                    activeSite.subFacilityId
                      ? s.subFacilityId === activeSite.subFacilityId
                      : !s.subFacilityId
                  );
                  if (sameBuildingFloors.length <= 1) return null;
                  const gId = selectedBuildingSymbol.verticalCoreGroupId;
                  const isSynced = Boolean(gId) && selectedBuildingSymbol.syncAcrossBuildingFloors !== false;
                  const linkedCount = gId
                    ? sameBuildingFloors.filter((fl) =>
                        (fl.buildingSymbols ?? []).some(
                          (b) => b.verticalCoreGroupId === gId && b.syncAcrossBuildingFloors !== false
                        )
                      ).length
                    : 1;
                  const coreKindLabel =
                    selectedBuildingSymbol.symbolType === 'elevator' ? 'المصعد' : 'الدرج';
                  return (
                    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/65 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-950">
                          <Layers className="h-3.5 w-3.5 text-indigo-700" />
                          <span>اتصال {coreKindLabel} بجميع طوابق المبنى</span>
                        </span>
                        <span className="rounded-md bg-indigo-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                          ⇅ {linkedCount}/{sameBuildingFloors.length} أدوار
                        </span>
                      </div>
                      <p className="text-[10px] font-semibold text-indigo-900 leading-relaxed">
                        {isSynced
                          ? `${coreKindLabel} متصل تلقائياً بجميع طوابق المبنى صعوداً ونزولاً، وأي تعديل أو نقل ينعكس على كل الأدوار معاً.`
                          : `هذا ${coreKindLabel} مفصول عن باقي الطوابق — يمكنك تفعيل الربط التلقائي لتعميمه على جميع أدوار المبنى.`}
                      </p>
                      <label className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-indigo-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSynced}
                          onChange={(e) => {
                            if (e.target.checked) {
                              syncVerticalCoreToAllFloors(selectedBuildingSymbol.id);
                            } else {
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                syncAcrossBuildingFloors: false,
                              });
                            }
                          }}
                          className="accent-indigo-700"
                        />
                        <span>مزامنة وربط {coreKindLabel} تلقائياً عبر جميع الطوابق</span>
                      </label>
                      {(!isSynced || linkedCount < sameBuildingFloors.length) && (
                        <button
                          type="button"
                          onClick={() => syncVerticalCoreToAllFloors(selectedBuildingSymbol.id)}
                          className="w-full rounded-lg bg-indigo-700 px-2.5 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-indigo-800 transition cursor-pointer"
                        >
                          تعميم وربط {coreKindLabel} على جميع طوابق المبنى ({sameBuildingFloors.length} أدوار)
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Change Building Accessory Type OR Convert Back to Standard Room */}
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
                  <label className="block text-[10.5px] font-extrabold text-slate-900">
                    تغيير نوع ملحق البناء
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="تغيير نوع ملحق البناء"
                      value={selectedBuildingSymbol.symbolType}
                      onChange={(e) => {
                        const nextType = e.target.value as BuildingSymbolType;
                        if (nextType === selectedBuildingSymbol.symbolType) return;
                        const nextPreset = BUILDING_SYMBOL_PRESETS.find(
                          (p) => p.symbolType === nextType
                        );
                        updateBuildingSymbol(selectedBuildingSymbol.id, {
                          symbolType: nextType,
                          ...(nextType === 'gypsum_partition'
                            ? {
                                gypsumLayout:
                                  selectedBuildingSymbol.width >= 46 &&
                                  selectedBuildingSymbol.height >= 42
                                    ? 'enclosure'
                                    : 'wall',
                                gypsumStyle: selectedBuildingSymbol.gypsumStyle ?? 'full_height',
                              }
                            : {}),
                          ...(nextType === 'restroom'
                            ? {
                                hasRestroomWalls: true,
                                restroomDoorSide:
                                  selectedBuildingSymbol.restroomDoorSide ?? 'bottom',
                              }
                            : {}),
                          ...(nextType === 'stairwell' ? { hasStairwellWalls: true } : {}),
                          ...(nextPreset &&
                          selectedBuildingSymbol.name ===
                            (presetMeta?.defaultName ?? '')
                            ? { name: nextPreset.defaultName }
                            : {}),
                        });
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none cursor-pointer"
                    >
                      {BUILDING_SYMBOL_PRESETS.map((p) => (
                        <option key={p.symbolType} value={p.symbolType}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      title="تحويل هذا الملحق إلى غرفة عادية"
                      onClick={() => convertBuildingSymbolToRoom(selectedBuildingSymbol.id)}
                      className="shrink-0 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-[10px] font-extrabold text-sky-900 hover:bg-sky-100 transition cursor-pointer"
                    >
                      ← غرفة
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-black">الاسم / التسمية</label>
                  <input
                    type="text"
                    value={selectedBuildingSymbol.name}
                    onChange={(e) =>
                      updateBuildingSymbol(selectedBuildingSymbol.id, { name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black outline-none focus:border-sky-600"
                  />
                </div>

                {(() => {
                  const ppm = Math.max(1, activeSite.pixelsPerMeter || 25);
                  const symWidthM = pixelsToMeters(selectedBuildingSymbol.width, ppm);
                  const symHeightM = pixelsToMeters(selectedBuildingSymbol.height, ppm);
                  const consumesArea = isAreaConsumingBuildingSymbolType(
                    selectedBuildingSymbol.symbolType
                  );
                  const symAreaM2 = getBuildingSymbolAreaSqMeters(selectedBuildingSymbol, ppm);
                  const floorArea = computeFloorAreaSummary(activeSite);
                  return (
                    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-emerald-950">
                          {consumesArea
                            ? 'أبعاد القطعة ومساحتها ضمن البناء'
                            : 'أبعاد الفتحة الجدارية'}
                        </span>
                        <span className="font-mono-tech rounded-md bg-white px-2 py-0.5 text-[11px] font-extrabold text-emerald-900 border border-emerald-200">
                          {consumesArea ? `${formatDecimal(symAreaM2, 2)} م²` : 'فتحة جدارية'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold text-black">
                            العرض (متر)
                          </label>
                          <DecimalInput
                            min={0.3}
                            max={40}
                            decimals={2}
                            value={symWidthM}
                            onChangeValue={(val) => {
                              if (val >= 0.3) {
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  width: Math.max(12, Math.round(metersToPixels(val, ppm))),
                                });
                              }
                            }}
                            className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black outline-none focus:border-sky-600"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold text-black">
                            الطول / العمق (متر)
                          </label>
                          <DecimalInput
                            min={0.3}
                            max={40}
                            decimals={2}
                            value={symHeightM}
                            onChangeValue={(val) => {
                              if (val >= 0.3) {
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  height: Math.max(12, Math.round(metersToPixels(val, ppm))),
                                });
                              }
                            }}
                            className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black outline-none focus:border-sky-600"
                          />
                        </div>
                      </div>

                      {consumesArea ? (
                        <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-950 space-y-0.5">
                          <div>
                            تُحسب هذه القطعة ضمن مساحة البناء وتستقطع{' '}
                            <strong className="font-mono-tech text-emerald-800">
                              {formatDecimal(symAreaM2, 2)} م²
                            </strong>{' '}
                            من مساحة المسطح.
                          </div>
                          {floorArea.footprintAreaM2 > 0 && (
                            <div className="text-[10px] text-slate-700">
                              إجمالي المستغل (غرف + ملحقات):{' '}
                              <strong className="font-mono-tech text-black">
                                {formatDecimal(floorArea.totalUsedAreaM2, 1)} م²
                              </strong>{' '}
                              • المتبقي من المسطح:{' '}
                              <strong
                                className={`font-mono-tech ${
                                  floorArea.overFootprintAreaM2 > 0
                                    ? 'text-rose-700'
                                    : 'text-emerald-800'
                                }`}
                              >
                                {floorArea.overFootprintAreaM2 > 0
                                  ? `تجاوز +${formatDecimal(floorArea.overFootprintAreaM2, 1)} م²`
                                  : `${formatDecimal(floorArea.remainingFootprintAreaM2, 1)} م²`}
                              </strong>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-[10px] font-medium text-neutral-700">
                          الأبواب والنوافذ فتحات على الجدار ولا تستقطع من مساحة أرضية المسطح.
                        </p>
                      )}
                    </div>
                  );
                })()}

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-black">
                    <Layers className="h-3.5 w-3.5 text-indigo-700" />
                    <span>مستوى ظهور الملحق (الدور الأرضي / العلوي)</span>
                  </label>
                  {(() => {
                    const symElev = resolveElementRoomElevationLevel(
                      selectedBuildingSymbol,
                      activeSite.rooms
                    );
                    return (
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { lvl: 0, label: 'الدور الأرضي (أسفل الغرف العلوية)' },
                          { lvl: 1, label: '⬆ الدور العلوي (+1)' },
                          { lvl: 2, label: '⬆ طابق علوي (+2)' },
                          { lvl: 3, label: '⬆ طابق علوي (+3)' },
                        ].map((opt) => (
                          <button
                            key={opt.lvl}
                            type="button"
                            onClick={() =>
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                elevationLevel: opt.lvl,
                                roomId: undefined,
                              })
                            }
                            className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-bold cursor-pointer ${
                              symElev === opt.lvl
                                ? 'border-indigo-700 bg-indigo-700 text-white'
                                : 'border-slate-300 bg-white text-black hover:bg-indigo-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {isStairSymbolType(selectedBuildingSymbol.symbolType) ? (() => {
                  const activeSpan = getStairFloorsSpan(selectedBuildingSymbol);
                  const activeTurn = getStairTurnDirection(selectedBuildingSymbol);
                  const activeTravel = getStairTravelDirection(selectedBuildingSymbol);
                  const activeMat = getStairMaterialFinish(selectedBuildingSymbol);
                  const activeRail = getStairRailingStyle(selectedBuildingSymbol);
                  const activeSteps = getStairStepCount(selectedBuildingSymbol);
                  const enclosed = isStairEnclosed(selectedBuildingSymbol);
                  const curDeg = (((selectedBuildingSymbol.rotationDeg ?? 0) % 360) + 360) % 360;
                  const activeTypeOpt =
                    STAIR_TYPE_OPTIONS_AR.find(
                      (o) => o.symbolType === selectedBuildingSymbol.symbolType
                    ) ?? STAIR_TYPE_OPTIONS_AR[0];
                  const stairSpecs = computeStaircaseDesignSpecs(
                    selectedBuildingSymbol,
                    activeSite.pixelsPerMeter,
                    3.2
                  );
                  const buildingFloorsCount = activeSite.subFacilityId
                    ? sites.filter((s) => s.subFacilityId === activeSite.subFacilityId).length
                    : sites.length;
                  const maxClimbableBuildingFloors = Math.max(
                    1,
                    buildingFloorsCount - (activeSite.floorNumber ?? 1)
                  );

                  return (
                    <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/55 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-extrabold text-sky-950">
                          <Layers className="h-3.5 w-3.5 text-sky-700" />
                          <span>مصمّم الدرج المعماري</span>
                        </span>
                        <span className="rounded-md bg-sky-700 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                          {activeTypeOpt.shortAr}
                        </span>
                      </div>

                      {/* 1. 8 Architectural Staircase Shapes Switcher */}
                      <div>
                        <label className="mb-1 block text-[10.5px] font-bold text-sky-950">
                          شكل وتصميم الدرج ({STAIR_TYPE_OPTIONS_AR.length} أنواع):
                        </label>
                        <div className="grid grid-cols-4 gap-1">
                          {STAIR_TYPE_OPTIONS_AR.map((opt) => (
                            <button
                              key={opt.symbolType}
                              type="button"
                              title={opt.descriptionAr}
                              onClick={() =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  symbolType: opt.symbolType,
                                  width: opt.defaultWidth,
                                  height: opt.defaultHeight,
                                  stairStepCount: opt.defaultSteps,
                                  hasStairwellWalls:
                                    opt.symbolType === 'stairwell'
                                      ? true
                                      : selectedBuildingSymbol.hasStairwellWalls,
                                })
                              }
                              className={`rounded-lg border px-1 py-1.5 text-[9.5px] font-bold transition cursor-pointer ${
                                selectedBuildingSymbol.symbolType === opt.symbolType
                                  ? 'border-sky-700 bg-sky-700 text-white shadow-2xs'
                                  : 'border-sky-200 bg-white text-sky-950 hover:bg-sky-100'
                              }`}
                            >
                              {opt.shortAr}
                            </button>
                          ))}
                        </div>
                        <p className="mt-1 text-[10px] font-medium text-sky-900/90">
                          {activeTypeOpt.descriptionAr}
                        </p>
                      </div>

                      {/* 1b. Material Finish & Railing Style */}
                      <div className="grid grid-cols-1 gap-2 rounded-lg border border-sky-200 bg-white p-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-bold text-sky-950">
                            خامة وتشطيب الدرج:
                          </label>
                          <div className="grid grid-cols-2 gap-1">
                            {STAIR_MATERIAL_OPTIONS_AR.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  updateBuildingSymbol(selectedBuildingSymbol.id, {
                                    stairMaterial: m.id,
                                  })
                                }
                                className={`flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-[9.5px] font-bold cursor-pointer ${
                                  activeMat === m.id
                                    ? 'border-sky-700 bg-sky-700 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-sky-50'
                                }`}
                              >
                                <span
                                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-slate-400"
                                  style={{ backgroundColor: m.treadLight }}
                                />
                                <span className="truncate">{m.labelAr}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-bold text-sky-950">
                            نوع الدرابزين والحماية:
                          </label>
                          <div className="grid grid-cols-4 gap-1">
                            {STAIR_RAILING_OPTIONS_AR.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() =>
                                  updateBuildingSymbol(selectedBuildingSymbol.id, {
                                    stairRailingStyle: r.id,
                                  })
                                }
                                className={`rounded-md border px-1 py-1 text-[9.5px] font-bold cursor-pointer ${
                                  activeRail === r.id
                                    ? 'border-indigo-700 bg-indigo-700 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-indigo-50'
                                }`}
                              >
                                {r.labelAr}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Steps per Story Slider */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <label className="text-[10px] font-bold text-slate-800">
                            عدد الدرجات/طابق:
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="range"
                              min={6}
                              max={24}
                              step={1}
                              value={activeSteps}
                              onChange={(e) =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  stairStepCount: Number(e.target.value),
                                })
                              }
                              className="w-24 accent-sky-700"
                            />
                            <span className="font-mono-tech min-w-[26px] rounded bg-sky-100 px-1 py-0.5 text-center text-[10.5px] font-extrabold text-sky-950">
                              {activeSteps}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 1c. Live Architectural Blondel Design Calculator (2R + T = 60..65 cm) */}
                      <div
                        className={`rounded-lg border p-2 text-[10px] ${
                          stairSpecs.blondelStatus === 'optimal'
                            ? 'border-emerald-300 bg-emerald-50/75 text-emerald-950'
                            : stairSpecs.blondelStatus === 'steep'
                            ? 'border-amber-300 bg-amber-50/80 text-amber-950'
                            : 'border-sky-300 bg-sky-50/80 text-sky-950'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-1 font-extrabold">
                          <span>حاسبة التصميم المعماري (بلونديل 2R+T)</span>
                          <span className="font-mono-tech rounded bg-white/90 px-1.5 py-0.5 text-[9.5px] shadow-2xs">
                            {stairSpecs.blondelValueCm} سم{' '}
                            {stairSpecs.blondelStatus === 'optimal'
                              ? '✓'
                              : stairSpecs.blondelStatus === 'steep'
                              ? '⚠'
                              : 'ℹ'}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1 text-center font-mono-tech text-[9.5px] font-bold">
                          <div className="rounded bg-white/80 py-0.5">
                            <div className="text-[8.5px] text-slate-600">القائمة R</div>
                            <div>{stairSpecs.riserHeightCm} سم</div>
                          </div>
                          <div className="rounded bg-white/80 py-0.5">
                            <div className="text-[8.5px] text-slate-600">النائمة T</div>
                            <div>{stairSpecs.treadDepthCm} سم</div>
                          </div>
                          <div className="rounded bg-white/80 py-0.5">
                            <div className="text-[8.5px] text-slate-600">الميل</div>
                            <div>{stairSpecs.slopeDeg}°</div>
                          </div>
                          <div className="rounded bg-white/80 py-0.5">
                            <div className="text-[8.5px] text-slate-600">القلبة</div>
                            <div>{stairSpecs.flightWidthM} م</div>
                          </div>
                        </div>
                        <p className="mt-1 text-[9.5px] font-semibold leading-snug">
                          {stairSpecs.engineeringTipAr}
                        </p>
                      </div>

                      {/* 2. Floors Climbed Span (لكم طابق يصعد الدرج) */}
                      <div className="space-y-1.5 rounded-lg border border-sky-200 bg-white p-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[10.5px] font-bold text-black">
                            عدد الطوابق التي يصعدها الدرج:
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={activeSpan}
                            onChange={(e) => {
                              const nextSpan = Math.max(
                                1,
                                Math.min(20, Math.round(Number(e.target.value) || 1))
                              );
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                stairFloorsSpan: nextSpan,
                              });
                            }}
                            className="font-mono-tech w-14 rounded-md border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-center text-xs font-extrabold text-sky-950 focus:border-sky-600 focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {[1, 2, 3, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  stairFloorsSpan: n,
                                })
                              }
                              className={`rounded border py-0.5 text-[10px] font-bold cursor-pointer ${
                                activeSpan === n
                                  ? 'border-sky-700 bg-sky-700 text-white'
                                  : 'border-slate-200 bg-slate-50 text-black hover:bg-sky-100'
                              }`}
                            >
                              {n} {n === 1 ? 'طابق' : 'ط'}
                            </button>
                          ))}
                          <button
                            type="button"
                            title="تعيين الدرج ليصعد حتى آخر دور في المبنى"
                            onClick={() =>
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                stairFloorsSpan: maxClimbableBuildingFloors,
                              })
                            }
                            className="rounded border border-emerald-300 bg-emerald-50 py-0.5 text-[9.5px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                          >
                            كل الأدوار
                          </button>
                        </div>
                        <p className="text-[10px] font-bold text-sky-800">
                          {formatStairClimbTargetSummary(
                            activeSite.floorNumber ?? 1,
                            activeSpan,
                            activeTravel
                          )}
                        </p>
                      </div>

                      {/* 3. Travel Direction (صعود / نزول / كلاهما) & Turn Direction (يمين / يسار) */}
                      <div className="space-y-1.5">
                        <label className="block text-[10.5px] font-bold text-sky-950">
                          اتجاه الحركة على الدرج:
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'up', label: '↑ صعود' },
                              { id: 'down', label: '↓ نزول' },
                              { id: 'both', label: '⇅ صعود ونزول' },
                            ] as const
                          ).map((tr) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  stairTravelDirection: tr.id,
                                })
                              }
                              className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                activeTravel === tr.id
                                  ? 'border-sky-700 bg-sky-700 text-white'
                                  : 'border-sky-200 bg-white text-sky-950 hover:bg-sky-100'
                              }`}
                            >
                              {tr.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {activeTypeOpt.supportsTurn && (
                        <div className="space-y-1">
                          <label className="block text-[10.5px] font-bold text-sky-950">
                            اتجاه التفاف المسار:
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  stairTurnDirection: 'cw',
                                })
                              }
                              className={`rounded-lg border py-1 text-[10.5px] font-bold cursor-pointer ${
                                activeTurn === 'cw'
                                  ? 'border-sky-700 bg-sky-700 text-white'
                                  : 'border-sky-200 bg-white text-sky-950 hover:bg-sky-100'
                              }`}
                            >
                              ↻ يمين (مع العقارب)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  stairTurnDirection: 'ccw',
                                })
                              }
                              className={`rounded-lg border py-1 text-[10.5px] font-bold cursor-pointer ${
                                activeTurn === 'ccw'
                                  ? 'border-sky-700 bg-sky-700 text-white'
                                  : 'border-sky-200 bg-white text-sky-950 hover:bg-sky-100'
                              }`}
                            >
                              ↺ يسار (عكس العقارب)
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 4. 8 Climb Directions + Exact Angle + Flip 180° */}
                      <div>
                        <div className="mb-1 flex items-center justify-between text-[10.5px] font-bold text-sky-950">
                          <span className="flex items-center gap-1">
                            <RotateCw className="h-3.5 w-3.5 text-sky-700" />
                            <span>اتجاه الصعود (8 اتجاهات):</span>
                          </span>
                          <span className="font-mono-tech text-sky-900">{Math.round(curDeg)}°</span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {STAIR_DIRECTION_PRESETS_AR.map((dir) => (
                            <button
                              key={dir.deg}
                              type="button"
                              onClick={() =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  rotationDeg: dir.deg,
                                })
                              }
                              className={`rounded-lg border px-1 py-1 text-[10px] font-bold cursor-pointer ${
                                Math.round(curDeg) === dir.deg
                                  ? 'border-sky-700 bg-sky-700 text-white'
                                  : 'border-sky-200 bg-white text-black hover:bg-sky-100'
                              }`}
                            >
                              {dir.arrow} {dir.labelAr}
                            </button>
                          ))}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                rotationDeg: (((selectedBuildingSymbol.rotationDeg ?? 0) + 180) % 360 + 360) % 360,
                              })
                            }
                            className="flex-1 rounded-lg border border-sky-300 bg-white py-1 text-[10.5px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                          >
                            عكس اتجاه الصعود (180°)
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={359}
                            step={5}
                            value={Math.round(curDeg)}
                            onChange={(e) => {
                              const deg = (((Number(e.target.value) || 0) % 360) + 360) % 360;
                              updateBuildingSymbol(selectedBuildingSymbol.id, { rotationDeg: deg });
                            }}
                            title="زاوية اتجاه الدرج بالدرجات"
                            className="font-mono-tech w-16 rounded-lg border border-sky-300 bg-white px-2 py-1 text-center text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* 5. Optional Hollow Structural/Elevator Core + Enclosed Stairwell Shaft Walls */}
                      {activeTypeOpt.supportsCoreShaft && (
                        <label className="flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-sky-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedBuildingSymbol.stairHasCentralCore)}
                            onChange={(e) =>
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                stairHasCentralCore: e.target.checked,
                              })
                            }
                            className="accent-sky-700"
                          />
                          <span>إضافة قلب خرساني / بئر مصعد مركزي داخل الدرج</span>
                        </label>
                      )}
                      {selectedBuildingSymbol.symbolType !== 'stairwell' && (
                        <label className="flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-sky-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enclosed}
                            onChange={(e) =>
                              updateBuildingSymbol(selectedBuildingSymbol.id, {
                                hasStairwellWalls: e.target.checked,
                              })
                            }
                            className="accent-sky-700"
                          />
                          <span>إحاطة الدرج بجدران بيت درج مغلق</span>
                        </label>
                      )}
                    </div>
                  );
                })() : (
                  <div className="space-y-3">
                    {selectedBuildingSymbol.symbolType === 'restroom' && (() => {
                      const hasWalls = selectedBuildingSymbol.hasRestroomWalls !== false;
                      const activeDoorSide = selectedBuildingSymbol.restroomDoorSide ?? 'bottom';
                      const activeDoorSwing = selectedBuildingSymbol.restroomDoorSwing ?? 'inward';
                      return (
                        <div className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-extrabold text-teal-950">
                              <Building className="h-3.5 w-3.5 text-teal-700" />
                              <span>جدران وباب دورة المياه (مثل الغرفة)</span>
                            </span>
                            <span className="rounded-md bg-teal-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                              {hasWalls ? 'غرفة بجدران' : 'تجهيزات فقط'}
                            </span>
                          </div>

                          <label className="flex items-center gap-2 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-teal-950 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={hasWalls}
                              onChange={(e) =>
                                updateBuildingSymbol(selectedBuildingSymbol.id, {
                                  hasRestroomWalls: e.target.checked,
                                })
                              }
                              className="accent-teal-700"
                            />
                            <span>إحاطة دورة المياه بجدران كاملة وباب مدخل (مثل نظام الغرف)</span>
                          </label>

                          {hasWalls && (
                            <>
                              <div>
                                <label className="mb-1 block text-[10.5px] font-bold text-teal-950">
                                  جهة باب المدخل:
                                </label>
                                <div className="grid grid-cols-4 gap-1">
                                  {(
                                    [
                                      { side: 'bottom', label: 'أسفل' },
                                      { side: 'top', label: 'أعلى' },
                                      { side: 'right', label: 'يمين' },
                                      { side: 'left', label: 'يسار' },
                                    ] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt.side}
                                      type="button"
                                      onClick={() =>
                                        updateBuildingSymbol(selectedBuildingSymbol.id, {
                                          restroomDoorSide: opt.side,
                                        })
                                      }
                                      className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                        activeDoorSide === opt.side
                                          ? 'border-teal-700 bg-teal-700 text-white'
                                          : 'border-teal-200 bg-white text-teal-950 hover:bg-teal-100'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <label className="mb-1 block text-[10.5px] font-bold text-teal-950">
                                  اتجاه فتح الباب:
                                </label>
                                <div className="grid grid-cols-2 gap-1.5">
                                  {(
                                    [
                                      { swing: 'inward', label: 'فتح للداخل' },
                                      { swing: 'outward', label: 'فتح للخارج' },
                                    ] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt.swing}
                                      type="button"
                                      onClick={() =>
                                        updateBuildingSymbol(selectedBuildingSymbol.id, {
                                          restroomDoorSwing: opt.swing,
                                        })
                                      }
                                      className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                        activeDoorSwing === opt.swing
                                          ? 'border-teal-700 bg-teal-700 text-white'
                                          : 'border-teal-200 bg-white text-teal-950 hover:bg-teal-100'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {selectedBuildingSymbol.symbolType === 'gypsum_partition' && (() => {
                      const gCfg = resolveGypsumConfig(selectedBuildingSymbol);
                      const activeLayout = gCfg.layout;
                      const activeStyle = gCfg.style;
                      const activeDoorMode = gCfg.doorMode;
                      const activeDoorSide = gCfg.doorSide;
                      const activeDoorSwing = gCfg.doorSwing;
                      const activeDividerShape = gCfg.dividerShape;
                      const activeZonesCount = gCfg.workZonesCount;
                      const layoutBadgeLabel =
                        activeLayout === 'enclosure'
                          ? activeDoorMode === 'none'
                            ? 'غرفة بدون باب'
                            : activeDoorMode === 'open_entry'
                            ? 'غرفة بفتحة مفتوحة'
                            : 'غرفة بباب'
                          : activeLayout === 'divider_screen'
                          ? `ساتر (${activeZonesCount} مناطق عمل)`
                          : 'فاصل خطي';
                      return (
                        <div className="space-y-2.5 rounded-xl border border-slate-300 bg-slate-50/80 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                              <Layers className="h-3.5 w-3.5 text-sky-700" />
                              <span>إعدادات بناء الجبس بورد</span>
                            </span>
                            <span className="rounded-md bg-slate-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                              {layoutBadgeLabel}
                            </span>
                          </div>

                          <div>
                            <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                              نمط بناء الجبس بورد:
                            </label>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'wall', label: 'فاصل خطي' },
                                  { id: 'enclosure', label: 'غرفة جبس' },
                                  { id: 'divider_screen', label: 'ساتر مناطق عمل' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    updateBuildingSymbol(selectedBuildingSymbol.id, {
                                      gypsumLayout: opt.id,
                                      ...(opt.id === 'wall' && selectedBuildingSymbol.height > 28
                                        ? { height: 14 }
                                        : opt.id === 'enclosure' &&
                                          selectedBuildingSymbol.height < 56
                                        ? {
                                            width: Math.max(selectedBuildingSymbol.width, 120),
                                            height: 95,
                                          }
                                        : opt.id === 'divider_screen'
                                        ? {
                                            width: Math.max(selectedBuildingSymbol.width, 150),
                                            height: Math.max(selectedBuildingSymbol.height, 88),
                                            gypsumDividerShape:
                                              selectedBuildingSymbol.gypsumDividerShape ?? 'bays',
                                            gypsumWorkZonesCount:
                                              selectedBuildingSymbol.gypsumWorkZonesCount ?? 3,
                                          }
                                        : {}),
                                    })
                                  }
                                  className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                    activeLayout === opt.id
                                      ? 'border-sky-700 bg-sky-700 text-white'
                                      : 'border-slate-300 bg-white text-black hover:bg-sky-50'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {activeLayout === 'enclosure' && (
                            <div className="space-y-2 rounded-lg border border-sky-200 bg-white p-2">
                              <div>
                                <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                                  خيار الباب لغرفة الجبس بورد:
                                </label>
                                <div className="grid grid-cols-3 gap-1">
                                  {(['none', 'open_entry', 'door'] as const).map((dm) => (
                                    <button
                                      key={dm}
                                      type="button"
                                      title={GYPSUM_DOOR_MODE_META[dm].descAr}
                                      onClick={() =>
                                        updateBuildingSymbol(selectedBuildingSymbol.id, {
                                          gypsumDoorMode: dm,
                                        })
                                      }
                                      className={`rounded-lg border py-1 text-[9.5px] font-bold cursor-pointer ${
                                        activeDoorMode === dm
                                          ? 'border-teal-700 bg-teal-700 text-white'
                                          : 'border-slate-300 bg-slate-50 text-black hover:bg-teal-50'
                                      }`}
                                    >
                                      {GYPSUM_DOOR_MODE_META[dm].shortAr}
                                    </button>
                                  ))}
                                </div>
                                <div className="mt-1 text-[9.5px] font-medium text-slate-600">
                                  {GYPSUM_DOOR_MODE_META[activeDoorMode].descAr}
                                </div>
                              </div>

                              {activeDoorMode !== 'none' && (
                                <div>
                                  <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                                    {activeDoorMode === 'open_entry'
                                      ? 'جهة فتحة الدخول:'
                                      : 'جهة باب المدخل:'}
                                  </label>
                                  <div className="grid grid-cols-4 gap-1">
                                    {(
                                      [
                                        { side: 'bottom', label: 'أسفل' },
                                        { side: 'top', label: 'أعلى' },
                                        { side: 'right', label: 'يمين' },
                                        { side: 'left', label: 'يسار' },
                                      ] as const
                                    ).map((opt) => (
                                      <button
                                        key={opt.side}
                                        type="button"
                                        onClick={() =>
                                          updateBuildingSymbol(selectedBuildingSymbol.id, {
                                            restroomDoorSide: opt.side,
                                          })
                                        }
                                        className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                          activeDoorSide === opt.side
                                            ? 'border-sky-700 bg-sky-700 text-white'
                                            : 'border-slate-300 bg-white text-black hover:bg-sky-50'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {activeDoorMode === 'door' && (
                                <div>
                                  <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                                    اتجاه فتح الباب:
                                  </label>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {(
                                      [
                                        { swing: 'inward', label: 'فتح للداخل' },
                                        { swing: 'outward', label: 'فتح للخارج' },
                                      ] as const
                                    ).map((opt) => (
                                      <button
                                        key={opt.swing}
                                        type="button"
                                        onClick={() =>
                                          updateBuildingSymbol(selectedBuildingSymbol.id, {
                                            restroomDoorSwing: opt.swing,
                                          })
                                        }
                                        className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                          activeDoorSwing === opt.swing
                                            ? 'border-sky-700 bg-sky-700 text-white'
                                            : 'border-slate-300 bg-white text-black hover:bg-sky-50'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {activeLayout === 'divider_screen' && (
                            <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-2">
                              <div>
                                <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                                  شكل الساتر / الحاجز لفصل مناطق العمل:
                                </label>
                                <div className="grid grid-cols-2 gap-1">
                                  {(
                                    ['bays', 't_shape', 'cross', 'l_shape', 'straight'] as const
                                  ).map((shapeId) => (
                                    <button
                                      key={shapeId}
                                      type="button"
                                      title={GYPSUM_DIVIDER_SHAPE_META[shapeId].descAr}
                                      onClick={() =>
                                        updateBuildingSymbol(selectedBuildingSymbol.id, {
                                          gypsumDividerShape: shapeId,
                                          gypsumWorkZonesCount:
                                            shapeId === 'bays'
                                              ? selectedBuildingSymbol.gypsumWorkZonesCount ?? 3
                                              : GYPSUM_DIVIDER_SHAPE_META[shapeId].defaultZones,
                                        })
                                      }
                                      className={`rounded-lg border py-1 px-1.5 text-[9.5px] font-bold cursor-pointer ${
                                        activeDividerShape === shapeId
                                          ? 'border-amber-600 bg-amber-600 text-white'
                                          : 'border-slate-300 bg-slate-50 text-black hover:bg-amber-50'
                                      }`}
                                    >
                                      {GYPSUM_DIVIDER_SHAPE_META[shapeId].labelAr}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {activeDividerShape === 'bays' && (
                                <div>
                                  <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                                    عدد مناطق العمل المفصولة:
                                  </label>
                                  <div className="grid grid-cols-5 gap-1">
                                    {[2, 3, 4, 5, 6].map((cnt) => (
                                      <button
                                        key={cnt}
                                        type="button"
                                        onClick={() =>
                                          updateBuildingSymbol(selectedBuildingSymbol.id, {
                                            gypsumWorkZonesCount: cnt,
                                            width: Math.max(selectedBuildingSymbol.width, cnt * 52),
                                          })
                                        }
                                        className={`rounded-lg border py-1 text-[10px] font-extrabold cursor-pointer ${
                                          activeZonesCount === cnt
                                            ? 'border-sky-700 bg-sky-700 text-white'
                                            : 'border-slate-300 bg-white text-black hover:bg-sky-50'
                                        }`}
                                      >
                                        {cnt}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          <div>
                            <label className="mb-1 block text-[10.5px] font-bold text-slate-900">
                              نوع وارتفاع الجبس بورد:
                            </label>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'full_height', label: 'جبس كامل' },
                                  { id: 'half_height', label: 'نصفي مكاتب' },
                                  { id: 'glass_top', label: 'جبس + زجاج' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    updateBuildingSymbol(selectedBuildingSymbol.id, {
                                      gypsumStyle: opt.id,
                                    })
                                  }
                                  className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                    activeStyle === opt.id
                                      ? 'border-sky-700 bg-sky-700 text-white'
                                      : 'border-slate-300 bg-white text-black hover:bg-sky-50'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="space-y-1.5">
                      {(() => {
                        const curDeg =
                          Math.round(
                            ((((selectedBuildingSymbol.rotationDeg ?? 0) % 360) + 360) % 360) * 10
                          ) / 10;
                        return (
                          <>
                            <div className="flex items-center justify-between text-[11px] font-bold text-black">
                              <span className="flex items-center gap-1.5">
                                <RotateCw className="h-3.5 w-3.5 text-sky-700" />
                                <span>اتجاه ومحاذاة الملحق مع الجدار/الزاوية</span>
                              </span>
                              <span className="font-mono-tech rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                {curDeg}°
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const snapped = snapAccessoryToNearestWall(
                                  activeSite,
                                  { x: selectedBuildingSymbol.x, y: selectedBuildingSymbol.y },
                                  selectedBuildingSymbol.width,
                                  selectedBuildingSymbol.height,
                                  selectedBuildingSymbol.symbolType,
                                  320
                                );
                                if (snapped.snapped) {
                                  updateBuildingSymbol(selectedBuildingSymbol.id, {
                                    x: snapped.x,
                                    y: snapped.y,
                                    rotationDeg: snapped.rotationDeg,
                                    ...(snapped.roomId ? { roomId: snapped.roomId } : {}),
                                  });
                                }
                              }}
                              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-2 py-1.5 text-[10.5px] font-extrabold text-amber-950 hover:bg-amber-100 cursor-pointer"
                            >
                              <span>◿ محاذاة تلقائية مع أقرب جدار أو زاوية في المبنى</span>
                            </button>

                            <div className="grid grid-cols-4 gap-1">
                              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                                <button
                                  key={deg}
                                  type="button"
                                  onClick={() =>
                                    updateBuildingSymbol(selectedBuildingSymbol.id, {
                                      rotationDeg: deg,
                                    })
                                  }
                                  className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                                    Math.abs(curDeg - deg) < 0.6
                                      ? 'border-sky-600 bg-sky-600 text-white'
                                      : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                                  }`}
                                >
                                  {deg}°
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateBuildingSymbol(selectedBuildingSymbol.id, {
                                    rotationDeg:
                                      Math.round(
                                        ((((selectedBuildingSymbol.rotationDeg ?? 0) + 180) % 360 +
                                          360) %
                                          360) *
                                          10
                                      ) / 10,
                                  })
                                }
                                className="flex-1 rounded-lg border border-slate-300 bg-white py-1 text-[10.5px] font-bold text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                عكس الاتجاه للداخل/الخارج (180°)
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={359.5}
                                step={1}
                                value={curDeg}
                                onChange={(e) => {
                                  const raw = Number(e.target.value);
                                  const deg = Number.isFinite(raw)
                                    ? Math.round((((raw % 360) + 360) % 360) * 10) / 10
                                    : 0;
                                  updateBuildingSymbol(selectedBuildingSymbol.id, {
                                    rotationDeg: deg,
                                  });
                                }}
                                title="زاوية اتجاه الملحق بالدرجات"
                                aria-label="زاوية اتجاه الملحق بالدرجات"
                                className="font-mono-tech w-16 rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-center text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                              />
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}

                <LabelStyleSection
                  labelStyle={selectedBuildingSymbol.labelStyle}
                  defaultFontSize={DEFAULT_ITEM_LABEL_FONT_SIZE}
                  allowToggleVisibility
                  defaultVisible={Boolean(usePlannerStore.getState().layers.showElementLabels)}
                  presets={[
                    { label: 'أسفل', offsetX: 0, offsetY: 0 },
                    { label: 'أعلى', offsetX: 0, offsetY: -54 },
                    { label: 'يمين', offsetX: 54, offsetY: -26 },
                    { label: 'يسار', offsetX: -54, offsetY: -26 },
                  ]}
                  onChange={(nextStyle, pushUndo) =>
                    updateBuildingSymbol(
                      selectedBuildingSymbol.id,
                      { labelStyle: nextStyle },
                      pushUndo
                    )
                  }
                />

                <p className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10.5px] font-semibold text-neutral-700">
                  يمكنك سحب المقابض الثمانية على المخطط لتغيير عرض وارتفاع الرمز من جميع الاتجاهات.
                </p>
              </div>
            );
          })()}

        {/* CASE 3.75: Selected Annotation (Text / Callout / Note) */}
        {!selectedRoom &&
          !selectedExtensionWing &&
          !selectedElement &&
          !selectedCable &&
          !selectedWall &&
          !selectedBuildingSymbol &&
          selectedAnnotation && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                {selectedAnnotation.kind === 'note' ? (
                  <StickyNote className="h-4 w-4 text-amber-700 shrink-0" />
                ) : selectedAnnotation.kind === 'callout' ? (
                  <MessageSquare className="h-4 w-4 text-sky-700 shrink-0" />
                ) : (
                  <Type className="h-4 w-4 text-sky-700 shrink-0" />
                )}
                <div>
                  <div className="text-xs font-extrabold text-black">
                    {ANNOTATION_PRESETS.find((p) => p.kind === selectedAnnotation.kind)?.title ??
                      'نص وتعليق هندسي'}
                  </div>
                  <div className="text-[10px] font-semibold text-neutral-700">
                    اسحب الإطار على المخطط أو المقابض لتغيير الحجم والاتجاه
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  updateAnnotation(
                    selectedAnnotation.id,
                    { positionLocked: !selectedAnnotation.positionLocked },
                    true
                  )
                }
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-extrabold transition cursor-pointer ${
                  selectedAnnotation.positionLocked
                    ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span>
                  {selectedAnnotation.positionLocked
                    ? '📌 موقع الملاحظة مقفول ومثبت — اضغط للسماح بالتحريك'
                    : '📌 تثبيت/قفل موقع الملاحظة في مكانها'}
                </span>
              </button>

              {/* Annotation Type Switcher */}
              <div>
                <label className="mb-1.5 block text-[11px] font-bold text-black">نوع العنصر</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { kind: 'text', label: 'نص حر' },
                    { kind: 'callout', label: 'تعليق سهمي' },
                    { kind: 'note', label: 'ملاحظة' },
                  ] as Array<{ kind: AnnotationKind; label: string }>).map((opt) => (
                    <button
                      key={opt.kind}
                      type="button"
                      onClick={() => {
                        const meta = ANNOTATION_PRESETS.find((p) => p.kind === opt.kind);
                        updateAnnotation(selectedAnnotation.id, {
                          kind: opt.kind,
                          fillColor: meta?.defaultFill ?? selectedAnnotation.fillColor,
                          borderColor: meta?.defaultBorder ?? selectedAnnotation.borderColor,
                        });
                      }}
                      className={`rounded-lg border py-1.5 text-[11px] font-bold cursor-pointer ${
                        selectedAnnotation.kind === opt.kind
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {(selectedAnnotation.kind === 'note' || selectedAnnotation.kind === 'callout') && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">العنوان</label>
                  <input
                    type="text"
                    value={selectedAnnotation.title ?? ''}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, { title: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-black outline-none focus:border-sky-600"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-black">
                  محتوى النص / الملاحظة
                </label>
                <textarea
                  rows={3}
                  value={selectedAnnotation.text}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, { text: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold leading-relaxed text-black outline-none focus:border-sky-600"
                />
              </div>

              {selectedAnnotation.kind === 'callout' && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-black">
                    اتجاه مؤشر السهم
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([
                      { dir: 'bottom', label: 'أسفل' },
                      { dir: 'top', label: 'أعلى' },
                      { dir: 'right', label: 'يمين' },
                      { dir: 'left', label: 'يسار' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.dir}
                        type="button"
                        onClick={() =>
                          updateAnnotation(selectedAnnotation.id, { calloutTailDir: opt.dir })
                        }
                        className={`rounded-lg border py-1 text-[11px] font-bold cursor-pointer ${
                          (selectedAnnotation.calloutTailDir ?? 'bottom') === opt.dir
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Typography & Orientation */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-black">نوع الخط</label>
                    <select
                      value={selectedAnnotation.fontFamily ?? DEFAULT_CANVAS_FONT}
                      onChange={(e) =>
                        updateAnnotation(selectedAnnotation.id, { fontFamily: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black outline-none"
                    >
                      {CANVAS_FONT_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-black">
                      حجم الخط ({selectedAnnotation.fontSize ?? 12}px)
                    </label>
                    <input
                      type="range"
                      min={5}
                      max={28}
                      step={0.5}
                      value={selectedAnnotation.fontSize ?? 12}
                      onChange={(e) =>
                        updateAnnotation(selectedAnnotation.id, {
                          fontSize: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-sky-600 cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-black">
                    <span>تباعد الأسطر (لمنع التصاق النصوص)</span>
                    <span className="font-mono-tech font-extrabold text-sky-800">
                      {normalizeTextLineHeight(
                        selectedAnnotation.lineHeight,
                        DEFAULT_ANNOTATION_LINE_HEIGHT
                      ).toFixed(2)}
                      ×
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={MIN_TEXT_LINE_HEIGHT}
                      max={MAX_TEXT_LINE_HEIGHT}
                      step={0.05}
                      value={normalizeTextLineHeight(
                        selectedAnnotation.lineHeight,
                        DEFAULT_ANNOTATION_LINE_HEIGHT
                      )}
                      onChange={(e) =>
                        updateAnnotation(
                          selectedAnnotation.id,
                          {
                            lineHeight: normalizeTextLineHeight(
                              Number(e.target.value),
                              DEFAULT_ANNOTATION_LINE_HEIGHT
                            ),
                          },
                          false
                        )
                      }
                      onMouseUp={(e) =>
                        updateAnnotation(
                          selectedAnnotation.id,
                          {
                            lineHeight: normalizeTextLineHeight(
                              Number((e.target as HTMLInputElement).value),
                              DEFAULT_ANNOTATION_LINE_HEIGHT
                            ),
                          },
                          true
                        )
                      }
                      className="flex-1 accent-sky-600 cursor-pointer"
                    />
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    {([
                      { label: 'مضغوط 1.3', value: 1.3 },
                      { label: 'مريح 1.6', value: 1.6 },
                      { label: 'واسع 1.95', value: 1.95 },
                    ] as const).map((preset) => {
                      const currentLh = normalizeTextLineHeight(
                        selectedAnnotation.lineHeight,
                        DEFAULT_ANNOTATION_LINE_HEIGHT
                      );
                      const isActive = Math.abs(currentLh - preset.value) < 0.03;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() =>
                            updateAnnotation(selectedAnnotation.id, { lineHeight: preset.value }, true)
                          }
                          className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                            isActive
                              ? 'border-sky-600 bg-sky-600 text-white'
                              : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold text-black">اتجاه النص</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([
                      { id: 'horizontal', label: 'أفقي' },
                      { id: 'vertical', label: 'عمودي' },
                    ] as Array<{ id: TextOrientation; label: string }>).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          updateAnnotation(selectedAnnotation.id, { orientation: o.id })
                        }
                        className={`rounded-lg border py-1 text-[11px] font-bold cursor-pointer ${
                          (selectedAnnotation.orientation ?? 'horizontal') === o.id
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-slate-200 pt-2">
                  <div className="flex items-center justify-between text-[10.5px] font-bold text-black">
                    <span className="flex items-center gap-1">
                      <RotateCw className="h-3 w-3 text-sky-700" />
                      <span>تدوير الإطار (أو من المقبض العلوي)</span>
                    </span>
                    <span className="font-mono-tech text-sky-800">
                      {Math.round(selectedAnnotation.rotationDeg ?? 0)}°
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() =>
                          updateAnnotation(selectedAnnotation.id, { rotationDeg: deg })
                        }
                        className={`rounded-lg border py-1 text-[10.5px] font-bold cursor-pointer ${
                          Math.round(selectedAnnotation.rotationDeg ?? 0) === deg
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>

                {/* Colors */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-black">
                      خلفية البطاقة
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {[
                        { color: '#ffffff', label: 'أبيض' },
                        { color: '#fffbeb', label: 'أصفر' },
                        { color: '#f0f9ff', label: 'سماوي' },
                        { color: '#ecfdf5', label: 'أخضر' },
                        { color: '#fef2f2', label: 'أحمر' },
                        { color: 'transparent', label: 'شفاف' },
                      ].map((sw) => (
                        <button
                          key={sw.color}
                          type="button"
                          title={sw.label}
                          onClick={() =>
                            updateAnnotation(selectedAnnotation.id, { fillColor: sw.color })
                          }
                          className={`h-5 w-5 rounded border cursor-pointer ${
                            (selectedAnnotation.fillColor ?? '#ffffff') === sw.color
                              ? 'ring-2 ring-sky-600 border-sky-700'
                              : 'border-slate-400'
                          }`}
                          style={{
                            backgroundColor:
                              sw.color === 'transparent' ? '#f8fafc' : sw.color,
                          }}
                        >
                          {sw.color === 'transparent' ? '×' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-black">
                      لون الإطار والنص
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {[
                        '#000000',
                        '#0284c7',
                        '#d97706',
                        '#059669',
                        '#dc2626',
                        '#475569',
                      ].map((clr) => (
                        <button
                          key={clr}
                          type="button"
                          onClick={() =>
                            updateAnnotation(selectedAnnotation.id, {
                              borderColor: clr,
                              textColor: clr === '#000000' ? '#000000' : selectedAnnotation.textColor,
                            })
                          }
                          className={`h-5 w-5 rounded border cursor-pointer ${
                            (selectedAnnotation.borderColor ?? '#0284c7') === clr
                              ? 'ring-2 ring-sky-600 border-black'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: clr }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">العرض (px)</label>
                  <input
                    type="number"
                    min={40}
                    max={800}
                    value={Math.round(selectedAnnotation.width)}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, {
                        width: Math.max(40, Number(e.target.value) || 40),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    الارتفاع (px)
                  </label>
                  <input
                    type="number"
                    min={24}
                    max={600}
                    value={Math.round(selectedAnnotation.height)}
                    onChange={(e) =>
                      updateAnnotation(selectedAnnotation.id, {
                        height: Math.max(24, Number(e.target.value) || 24),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black outline-none focus:border-sky-600"
                  />
                </div>
              </div>
            </div>
          )}

        {/* CASE 4: Nothing Selected -> Facility Card + Planned Rooms + Floor Settings */}
        {!selectedRoom &&
          !selectedExtensionWing &&
          !selectedElement &&
          !selectedCable &&
          !selectedWall &&
          !selectedBuildingSymbol &&
          !selectedAnnotation && (
          <div className="space-y-4">
            {/* Registered Facility Card */}
            <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-black">
                  <Building2 className="h-4 w-4 text-sky-700" />
                  <span>بيانات المنشأة المسجلة</span>
                </span>
                {canEditFacility && (
                  <button
                    type="button"
                    onClick={() => openFacilityModal('edit')}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black hover:bg-sky-100 transition cursor-pointer"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>تعديل</span>
                  </button>
                )}
              </div>

              <div className="space-y-1.5 text-[11px] text-black">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">الجهة:</span>
                  <span className="font-bold text-black text-left">
                    {facility.organizationName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">الكيان:</span>
                  <span className="font-bold text-black text-left">
                    {facility.facilityName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-neutral-800">النوع / المرافق:</span>
                  <span className="font-bold text-black">
                    {facility.facilityType} • {subFacilities.length} مرافق • {sites.length} أدوار
                  </span>
                </div>
                {facility.city && (
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-neutral-800">المدينة:</span>
                    <span className="font-bold text-black">{facility.city}</span>
                  </div>
                )}
                {facility.contactEngineer && (
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-neutral-800">المهندس المسؤول:</span>
                    <span className="font-bold text-black">{facility.contactEngineer}</span>
                  </div>
                )}
              </div>

              {subFacilities.length > 0 && (
                <div className="space-y-1 border-t border-sky-200 pt-2">
                  <div className="text-[11px] font-bold text-black">
                    المرافق التابعة للكيان ({subFacilities.length}):
                  </div>
                  <div className="max-h-28 space-y-1 overflow-y-auto">
                    {subFacilities.map((sub) => {
                      const isActive = sub.id === activeSite.subFacilityId;
                      const floorCount = sites.filter((s) => s.subFacilityId === sub.id).length || sub.floorsCount;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => switchSubFacility(sub.id)}
                          className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                            isActive
                              ? 'border-sky-700 bg-sky-700 text-white'
                              : 'border-slate-200 bg-white text-black hover:border-sky-400'
                          }`}
                        >
                          <span className="truncate">{sub.name}</span>
                          <span
                            className={`font-mono-tech text-[10px] ${
                              isActive ? 'text-sky-100' : 'text-neutral-800'
                            }`}
                          >
                            {sub.code} • {floorCount} أدوار
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Building / Floor Rooms & Corridors Manager */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-black">
                  <DoorOpen className="h-4 w-4 text-sky-700" />
                  <span>غرف وممرات الدور ({activeSite.rooms.length})</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => generateRoomsOnActiveFloor(activeSite.plannedRoomsCount, 0)}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black hover:bg-sky-50 cursor-pointer"
                  >
                    <LayoutGrid className="h-3 w-3 text-sky-700" />
                    <span>توزيع الغرف</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      generateRoomsOnActiveFloor(activeSite.plannedRoomsCount, 0, {
                        includeCorridor: true,
                      })
                    }
                    title="توزيع الغرف مع إدراج ممر رئيسي يفصل بين صفوف الغرف تلقائياً"
                    className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    <Layers className="h-3 w-3 text-amber-700" />
                    <span>غرف + ممر</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => quickInsertCorridor('horizontal')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-amber-950 hover:bg-amber-50 cursor-pointer"
                >
                  <Layers className="h-3 w-3 text-amber-700" />
                  <span>إدراج ممر أفقي</span>
                </button>
                <button
                  type="button"
                  onClick={() => quickInsertCorridor('vertical')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-amber-950 hover:bg-amber-50 cursor-pointer"
                >
                  <RotateCw className="h-3 w-3 text-amber-700" />
                  <span>إدراج ممر عمودي</span>
                </button>
              </div>

              <div className="text-[11px]">
                <label className="mb-1 block font-bold text-black">
                  المبنى الإداري / الدور على كم غرفة يحتوي؟
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={activeSite.plannedRoomsCount}
                  onChange={(e) =>
                    updateActiveSiteMeta({
                      plannedRoomsCount: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black"
                />
              </div>

              {activeSite.rooms.length > 0 && (
                <div className="max-h-40 space-y-1 overflow-y-auto pt-1">
                  {activeSite.rooms.map((room, rIdx) => {
                    const rSpec = getRoomZoneSpec(room.zoneKind);
                    const rArea = getRoomAreaSqMeters(room, activeSite.pixelsPerMeter);
                    const isBack = rIdx === 0;
                    const isFront = rIdx === activeSite.rooms.length - 1;
                    return (
                      <div
                        key={room.id}
                        className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-black hover:border-sky-400"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedRoom(room.id)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right cursor-pointer"
                        >
                          <span className="truncate">
                            {room.name}{' '}
                            {room.zoneKind && room.zoneKind !== 'room' && (
                              <span
                                className="mr-1 rounded px-1 py-0.2 text-[9.5px]"
                                style={{ backgroundColor: rSpec.badgeBg, color: rSpec.badgeText }}
                              >
                                {rSpec.labelAr}
                              </span>
                            )}
                          </span>
                          <span className="font-mono-tech shrink-0 text-[10px] text-neutral-800">
                            {formatDecimal(rArea, 1)}m²
                          </span>
                        </button>
                        {activeSite.rooms.length > 1 && (
                          <div className="flex shrink-0 items-center gap-0.5 border-r border-slate-200 pr-1">
                            <button
                              type="button"
                              disabled={isFront}
                              onClick={() => reorderRoom(room.id, 'toFront')}
                              title="وضع المساحة في المقدمة"
                              className="rounded p-1 text-sky-700 hover:bg-sky-50 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <ArrowUpToLine className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={isBack}
                              onClick={() => reorderRoom(room.id, 'toBack')}
                              title="وضع المساحة في المؤخرة"
                              className="rounded p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <ArrowDownToLine className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {activeSite.rooms.length >= 2 && (
                <p className="text-[10.5px] font-medium text-indigo-900">
                  لدمج غرفتين أو مربعات في ممر أو مدخل أو مساحة: اضغط Shift+نقر عليها أو اختر مربعاً ثم استخدم قسم «دمج المربعات».
                </p>
              )}
            </div>

            {/* Current Floor Scale & Identity */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-2 text-xs font-bold text-black">
                <Info className="h-4 w-4 text-sky-700" />
                <span>إعدادات الدور الحالي والمقياس</span>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  اسم الدور
                </label>
                <input
                  type="text"
                  value={activeSite.name}
                  onChange={(e) => updateActiveSiteMeta({ name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-black focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  رمز الدور (للترقيم التلقائي)
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={activeSite.siteCode}
                  onChange={(e) =>
                    updateActiveSiteMeta({ siteCode: e.target.value.toUpperCase() })
                  }
                  className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs">
                <span className="font-semibold text-black">نسبة المقياس الحالية</span>
                <span className="font-mono-tech font-bold text-black">
                  {formatDecimal(activeSite.pixelsPerMeter, 1)} px/m
                </span>
              </div>

              <button
                type="button"
                onClick={() => setToolMode('calibrate')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 py-2 text-xs font-bold text-black hover:bg-sky-100 transition cursor-pointer"
              >
                <Ruler className="h-4 w-4 text-sky-700" />
                <span>معايرة القياس على المخطط</span>
              </button>

              {/* Floor Order & Smart Architectural Reordering */}
              {currentBuildingFloors.length > 1 && (
                <div className="space-y-2 border-t border-slate-200 pt-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-black">
                      <ArrowUpDown className="h-3.5 w-3.5 text-sky-700" />
                      <span>ترتيب أدوار المبنى</span>
                    </span>
                    <span className="font-mono-tech rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                      {currentBuildingFloors.length} أدوار
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      sortBuildingFloorsArchitecturally(activeSite.subFacilityId ?? '')
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-100 transition cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                    <span>ترتيب تلقائي (بدروم ← أرضي GF ← علوي)</span>
                  </button>
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {[...currentBuildingFloors].reverse().map((fl) => {
                      const flIdx = currentBuildingFloors.findIndex((s) => s.id === fl.id);
                      const isTop = flIdx === currentBuildingFloors.length - 1;
                      const isBottom = flIdx === 0;
                      const isCurrent = fl.id === activeSite.id;
                      const badge = getFloorShortBadge(fl, flIdx);
                      return (
                        <div
                          key={`prop-reord-${fl.id}`}
                          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
                            isCurrent
                              ? 'border-sky-400 bg-sky-50/70'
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
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              disabled={isTop}
                              title="نقل هذا الدور لطابق أعلى"
                              onClick={() =>
                                reorderFloor(fl.id, 'up', { renameDefaultFloorNames: false })
                              }
                              className="rounded border border-slate-300 bg-white p-1 text-slate-800 hover:bg-sky-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={isBottom}
                              title="نقل هذا الدور لطابق أسفل"
                              onClick={() =>
                                reorderFloor(fl.id, 'down', { renameDefaultFloorNames: false })
                              }
                              className="rounded border border-slate-300 bg-white p-1 text-slate-800 hover:bg-sky-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Copy & Paste Floor Plan Across Buildings or Floors */}
              {(sites.length > 1 || subFacilities.length > 1) && (
                <div className="space-y-2 border-t border-slate-200 pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-black">
                      <Copy className="h-3.5 w-3.5 text-indigo-700" />
                      <span>نسخ ولصق المخطط بين المباني والأدوار</span>
                    </span>
                    {copiedFloorSnapshot && copiedFloorSnapshot.sourceSiteId === activeSite.id && (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                        منسوخ
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyActiveFloorPlan()}
                      className="flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-white px-2 py-1.5 text-[11px] font-bold text-sky-950 hover:bg-sky-50 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5 text-sky-700" />
                      <span>نسخ مخطط الدور</span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        !copiedFloorSnapshot || copiedFloorSnapshot.sourceSiteId === activeSite.id
                      }
                      onClick={() => pasteCopiedFloorPlanToActive()}
                      className="flex items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-950 hover:bg-emerald-100 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" />
                      <span>لصق المخطط هنا</span>
                    </button>
                  </div>

                  {copiedFloorSnapshot && (
                    <p className="text-[10.5px] font-semibold text-indigo-950">
                      المخطط المنسوخ حالياً:{' '}
                      <span className="font-bold">
                        {copiedFloorSnapshot.sourceBuildingName
                          ? `${copiedFloorSnapshot.sourceBuildingName} — `
                          : ''}
                        {copiedFloorSnapshot.sourceName}
                      </span>
                    </p>
                  )}

                  {sites.some((s) => s.id !== activeSite.id) && (
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold text-black">
                        نسخ ولصق مباشر إلى مبنى أو دور آخر:
                      </label>
                      <select
                        aria-label="نسخ ولصق مباشر إلى مبنى أو دور آخر"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            cloneActiveFloorToTarget(e.target.value);
                          }
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black focus:border-indigo-600 focus:outline-none cursor-pointer"
                      >
                        <option value="">اختر المبنى / الدور الهدف للصق المخطط فيه...</option>
                        {subFacilities.length > 0
                          ? subFacilities.map((sub) => {
                              const subFloors = sites.filter(
                                (s) => s.subFacilityId === sub.id && s.id !== activeSite.id
                              );
                              if (subFloors.length === 0) return null;
                              const isOtherBld = sub.id !== activeSite.subFacilityId;
                              return (
                                <optgroup
                                  key={sub.id}
                                  label={`${isOtherBld ? '🏢 مبنى آخر: ' : 'المبنى الحالي: '}${sub.name} (${sub.code})`}
                                >
                                  {subFloors.map((flr) => {
                                    const flrLocked = lockedSiteIds.includes(flr.id);
                                    return (
                                      <option key={flr.id} value={flr.id} disabled={flrLocked}>
                                        {flrLocked ? '🔒 ' : ''}
                                        {sub.name} — {flr.name} ({flr.siteCode})
                                        {flrLocked ? ' [مقفل]' : ''}
                                      </option>
                                    );
                                  })}
                                </optgroup>
                              );
                            })
                          : sites
                              .filter((s) => s.id !== activeSite.id)
                              .map((flr) => {
                                const flrLocked = lockedSiteIds.includes(flr.id);
                                return (
                                  <option key={flr.id} value={flr.id} disabled={flrLocked}>
                                    {flrLocked ? '🔒 ' : ''}
                                    {flr.name} ({flr.siteCode})
                                    {flrLocked ? ' [مقفل]' : ''}
                                  </option>
                                );
                              })}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Show / Hide Lengths, Dimensions & Measurements */}
              <div className="space-y-2 border-t border-slate-200 pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-black">
                    <Ruler className="h-3.5 w-3.5 text-emerald-700" />
                    <span>إظهار وإخفاء الأطوال والمقاسات</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAllMeasurementsVisible(true)}
                      className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                    >
                      إظهار الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllMeasurementsVisible(false)}
                      className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-neutral-800 hover:bg-rose-50 hover:text-rose-800 cursor-pointer"
                    >
                      إخفاء الكل
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                    <span>إظهار أطوال الكابلات والمسارات (متر)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(layers.showCableLengths)}
                      onChange={() => toggleLayer('showCableLengths')}
                      className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                    <span>إظهار أبعاد ومساحات الغرف والممرات (m / m²)</span>
                    <input
                      type="checkbox"
                      checked={layers.showRoomDimensions ?? true}
                      onChange={() => toggleLayer('showRoomDimensions')}
                      className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                    <span>إظهار أطوال الجدران المرسومة (متر)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(layers.showWallLengths)}
                      onChange={() => toggleLayer('showWallLengths')}
                      className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                    <span>إظهار شريط مقياس الرسم والإحداثيات</span>
                    <input
                      type="checkbox"
                      checked={layers.showScaleHud ?? true}
                      onChange={() => toggleLayer('showScaleHud')}
                      className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
                    <span>إظهار لوحة مفاتيح الموقع على المخطط</span>
                    <input
                      type="checkbox"
                      checked={layers.showSiteLegend ?? true}
                      onChange={() => toggleLayer('showSiteLegend')}
                      className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>

            {activeSite.floorplanUrl && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-black">شفافية المخطط المعماري</span>
                  <span className="font-mono-tech font-bold text-black">
                    {Math.round(activeSite.floorplanOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={activeSite.floorplanOpacity}
                  onChange={(e) => setFloorplanOpacity(Number(e.target.value))}
                  className="w-full accent-sky-700"
                />
                <button
                  type="button"
                  onClick={() => setFloorplanImage(null)}
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-bold text-black hover:border-rose-400 hover:text-rose-700 transition cursor-pointer"
                >
                  إزالة صورة المخطط المعماري
                </button>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 text-xs font-bold text-black">
                فحص مسارات الكابلات ({activeSite.cables.length})
              </div>
              {activeSite.cables.length === 0 ? (
                <p className="text-[11px] font-medium text-neutral-800">
                  استخدم أداة «توصيل كيبل» لرسم المسارات بين السويتش والأجهزة.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {activeSite.cables.map((cable, idx) => {
                    const target = activeSite.elements.find((e) => e.id === cable.targetElementId);
                    const anchor = resolveCableAnchor(cable, activeSite.elements, activeSite, sites);
                    const routeColor = getCableRouteColor(cable, idx, activeSite.cables);
                    const metrics = calculateCableMetrics(
                      getCableFullPoints(cable, activeSite.elements, activeSite, sites),
                      activeSite.pixelsPerMeter,
                      CABLE_SLACK_MULTIPLIER,
                      cable.cableType,
                      anchor?.verticalMeters ?? 0
                    );
                    return (
                      <button
                        key={cable.id}
                        type="button"
                        onClick={() => setSelectedCable(cable.id)}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] hover:border-sky-400 transition cursor-pointer"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white shadow-xs"
                            style={{ backgroundColor: routeColor }}
                          />
                          <span className="font-mono-tech truncate font-bold text-black">
                            {target?.name ?? 'جهاز'}
                            {anchor?.isCrossFloor && anchor.sourceFloor
                              ? ` ⇅ ${anchor.sourceFloor.name}`
                              : ''}
                          </span>
                        </span>
                        <span
                          className={`font-mono-tech font-bold ${
                            metrics.exceedsCat6Limit ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatDecimal(metrics.totalMeters, 1)}m {metrics.exceedsCat6Limit ? '!' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
        </fieldset>
      </div>
    </aside>
  );

  function renderSwitchConnector(
    deviceId: string,
    currentSwitchId?: string,
    opts?: { allowCrossBuilding?: boolean; isUplink?: boolean; allowWallJack?: boolean }
  ) {
    const existingCable = activeSite.cables.find((c) => c.targetElementId === deviceId);
    const deviceEl = activeSite.elements.find((e) => e.id === deviceId);
    const deviceRoomId = deviceEl ? resolveElementRoomIdOnFloor(deviceEl, activeSite) : undefined;
    const sameRoomJacks =
      opts?.allowWallJack && deviceRoomId ? findSameRoomWallJacks(deviceRoomId, activeSite) : [];
    const otherFloorJacks = opts?.allowWallJack
      ? activeSite.elements.filter(
          (e) =>
            e.type === 'wallJack' &&
            e.id !== deviceId &&
            !sameRoomJacks.some((j) => j.id === e.id)
        )
      : [];
    const sameFloorOptions = (
      opts?.isUplink ? buildingConnectables.filter((o) => !o.isCrossFloor) : sameFloorSwitchSources
    ).filter((opt) => opt.element.id !== deviceId);
    const crossFloorOptions = (
      opts?.isUplink ? buildingConnectables.filter((o) => o.isCrossFloor) : crossFloorSwitchSources
    ).filter((opt) => opt.element.id !== deviceId);
    const crossBuildingOptions = opts?.allowCrossBuilding
      ? crossBuildingConnectables.filter((opt) => opt.element.id !== deviceId)
      : [];

    const crossBuildingGroups = new Map<string, { label: string; items: CrossBuildingConnectionOption[] }>();
    for (const opt of crossBuildingOptions) {
      const gid = opt.subFacilityId || opt.floor.id;
      const existingGroup = crossBuildingGroups.get(gid);
      if (existingGroup) {
        existingGroup.items.push(opt);
      } else {
        crossBuildingGroups.set(gid, {
          label: `🏢 مبنى آخر: ${opt.buildingName}`,
          items: [opt],
        });
      }
    }

    // Multi-Switch & Multi-Fiber Trunk Connection Manager for Switches and Fiber Optic Nodes
    if (opts?.isUplink) {
      // Collect all trunk cables where this switch/fiber is either target OR source to another switch/fiber/rack
      const trunkLinks: Array<{
        cable: (typeof activeSite.cables)[number];
        ownerFloor: (typeof sites)[number];
        peerElement: (typeof activeSite.elements)[number];
        peerFloor: (typeof sites)[number];
        peerBuildingName?: string;
        direction: 'uplink' | 'downlink';
      }> = [];

      for (const flr of sites) {
        for (const cab of flr.cables) {
          if (cab.targetElementId === deviceId) {
            const srcRes = resolveBuildingElement(cab.sourceSwitchId, flr, sites);
            if (srcRes) {
              const bld = srcRes.isCrossBuilding
                ? subFacilities.find((sf) => sf.id === srcRes.floor.subFacilityId)?.name
                : undefined;
              trunkLinks.push({
                cable: cab,
                ownerFloor: flr,
                peerElement: srcRes.element,
                peerFloor: srcRes.floor,
                peerBuildingName: bld,
                direction: 'uplink',
              });
            }
          } else if (cab.sourceSwitchId === deviceId) {
            const tgtEl = flr.elements.find((e) => e.id === cab.targetElementId);
            if (tgtEl && (tgtEl.type === 'switch' || tgtEl.type === 'fiber')) {
              const isCrossBld = (flr.subFacilityId || '') !== (activeSite.subFacilityId || '');
              const bld = isCrossBld
                ? subFacilities.find((sf) => sf.id === flr.subFacilityId)?.name
                : undefined;
              trunkLinks.push({
                cable: cab,
                ownerFloor: flr,
                peerElement: tgtEl,
                peerFloor: flr,
                peerBuildingName: bld,
                direction: 'downlink',
              });
            }
          }
        }
      }

      const connectedPeerIds = new Set(trunkLinks.map((l) => l.peerElement.id));
      const allTargetCandidates = [
        ...sameFloorOptions,
        ...crossFloorOptions,
        ...crossBuildingOptions,
      ];
      const effectiveTargetId =
        pendingTrunkTargetId ||
        allTargetCandidates.find((o) => !connectedPeerIds.has(o.element.id))?.element.id ||
        allTargetCandidates[0]?.element.id ||
        '';
      const selectedTargetOpt = allTargetCandidates.find(
        (o) => o.element.id === effectiveTargetId
      );
      const isTargetCrossBuilding = crossBuildingOptions.some(
        (o) => o.element.id === effectiveTargetId
      );
      const isTargetCrossFloor = crossFloorOptions.some(
        (o) => o.element.id === effectiveTargetId
      );
      const isOutdoorTarget =
        isTargetCrossBuilding ||
        connectorExtensionMethod === 'underground_duct' ||
        connectorExtensionMethod === 'aerial_messenger';

      return (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-extrabold text-black">
              <Cable className="h-4 w-4 text-sky-700" />
              <span>الربط المتعدد مع السويتشات والألياف</span>
            </span>
            <span className="font-mono-tech rounded-lg bg-sky-100 px-2 py-0.5 text-[10.5px] font-extrabold text-sky-900">
              {trunkLinks.length} ارتباط
            </span>
          </div>

          {/* Active Multi-Switch / Multi-Fiber Connections List */}
          {trunkLinks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-[11px] font-medium text-neutral-700">
              لا توجد ارتباطات حالية مع سويتشات أو ألياف أخرى — اختر سويتش أو موزع ألياف أدناه لإضافة ربط واحد أو عدة ارتباطات.
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-bold text-neutral-700">
                السويتشات والألياف المتصلة حالياً ({trunkLinks.length}):
              </div>
              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                {trunkLinks.map((lnk) => {
                  const peerTypeAr =
                    lnk.peerElement.type === 'fiber' ? 'ألياف بصرية' : 'سويتش';
                  const peerBadgeClass =
                    lnk.peerElement.type === 'fiber'
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-sky-300 bg-sky-50 text-sky-900';
                  const isLinkSameRack = isSameRackLink(deviceEl, lnk.peerElement);
                  const canReverseDir =
                    (deviceEl?.type === 'switch' || deviceEl?.type === 'fiber') &&
                    (lnk.peerElement.type === 'switch' || lnk.peerElement.type === 'fiber');

                  return (
                    <div
                      key={lnk.cable.id}
                      className="flex flex-col gap-1.5 rounded-lg border border-slate-300 bg-white p-2 text-[11px] shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0 flex-wrap">
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-extrabold ${
                              lnk.direction === 'uplink'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                : 'border-indigo-300 bg-indigo-50 text-indigo-900'
                            }`}
                          >
                            {lnk.direction === 'uplink' ? '⬅ يتغذى من' : '➡ يغذّي'}
                          </span>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold ${peerBadgeClass}`}
                          >
                            {peerTypeAr}
                          </span>
                          <span className="font-mono-tech truncate font-extrabold text-black">
                            {lnk.peerElement.name}
                          </span>
                          {isLinkSameRack && (
                            <span className="shrink-0 rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[9px] font-extrabold text-amber-900">
                              نفس الكابينة
                            </span>
                          )}
                        </div>
                        <select
                          aria-label="تغيير نوع الكيبل للارتباط"
                          value={lnk.cable.cableType}
                          onChange={(e) => {
                            const nextType = e.target.value as CableType;
                            const nextSpec = getCableTypeSpec(nextType);
                            updateCableMeta(lnk.cable.id, {
                              cableType: nextType,
                              ...(nextSpec.isFiber ? { color: nextSpec.defaultColor } : {}),
                            });
                          }}
                          className="font-mono-tech shrink-0 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-900 focus:border-sky-600 focus:outline-none cursor-pointer"
                        >
                          {CABLE_TYPE_SPECS.map((sp) => (
                            <option key={sp.type} value={sp.type}>
                              {sp.shortCode}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] text-neutral-700">
                        <span className="truncate font-semibold">
                          {isLinkSameRack
                            ? '🔌 باتش كورد داخل نفس الكابينة'
                            : lnk.peerBuildingName
                            ? `🏢 ${lnk.peerBuildingName} (${lnk.peerFloor.name})`
                            : lnk.peerFloor.id !== activeSite.id
                            ? `⇅ ${lnk.peerFloor.name}`
                            : `نفس الدور (${activeSite.name})`}
                        </span>

                        <div className="flex items-center gap-1 shrink-0">
                          {canReverseDir && (
                            <button
                              type="button"
                              onClick={() => reverseCableDirection(lnk.cable.id)}
                              title="عكس اتجاه التغذية بين السويتشين"
                              className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                            >
                              ⇄ عكس
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (lnk.ownerFloor.id !== activeSite.id) {
                                switchSite(lnk.ownerFloor.id);
                              }
                              setSelectedCable(lnk.cable.id);
                            }}
                            className="rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                          >
                            تعديل المسار
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCable(lnk.cable.id)}
                            title="فصل وحذف هذا الارتباط"
                            className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                          >
                            فصل ×
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Add New Connection to Another Switch or Fiber Optic Node */}
          <div className="space-y-2 border-t border-sky-200/80 pt-2.5">
            <label className="block text-[11px] font-extrabold text-black">
              + إضافة ربط وتغذية مع سويتش آخر (في نفس الكابينة أو الدور أو مبنى آخر)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTrunkConnectDirection('feed_peer')}
                className={`rounded-lg border px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                  trunkConnectDirection === 'feed_peer'
                    ? 'border-sky-700 bg-sky-700 text-white'
                    : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                }`}
              >
                ➡ هذا السويتش يغذّي الآخر
              </button>
              <button
                type="button"
                onClick={() => setTrunkConnectDirection('fed_by_peer')}
                className={`rounded-lg border px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                  trunkConnectDirection === 'fed_by_peer'
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                }`}
              >
                ⬅ هذا السويتش يتغذى من الآخر
              </button>
            </div>
            {(() => {
              const sameRackOptions = sameFloorOptions.filter((o) =>
                isSameRackLink(deviceEl, o.element)
              );
              const otherSameFloorOptions = sameFloorOptions.filter(
                (o) => !isSameRackLink(deviceEl, o.element)
              );
              const connectPairWithDir = (
                peerId: string,
                cableT: CableType,
                extM: CableExtensionMethod,
                isOutdoor: boolean
              ) => {
                // Honor user's chosen direction across ALL scopes: same rack, same floor, cross-floor (same building), AND cross-building!
                const useThisAsFeeder = trunkConnectDirection === 'feed_peer';
                const tgtId = useThisAsFeeder ? peerId : deviceId;
                const srcId = useThisAsFeeder ? deviceId : peerId;
                autoConnectCable(tgtId, srcId, {
                  cableType: cableT,
                  extensionMethod: extM,
                  allowParallelLink: connectedPeerIds.has(peerId),
                  ...(isOutdoor
                    ? {
                        interBuildingMeters: connectorInterBuildingMeters,
                        interBuildingDirectionDeg: connectorInterBuildingDirectionDeg,
                      }
                    : {}),
                });
              };
              return (
                <>
            <select
              aria-label="اختيار سويتش أو ألياف للربط"
              value=""
              onChange={(e) => {
                const nextId = e.target.value;
                if (!nextId) return;
                setPendingTrunkTargetId(nextId);
                const picked = allTargetCandidates.find((o) => o.element.id === nextId);
                const isNextCrossBld = crossBuildingOptions.some((o) => o.element.id === nextId);
                const isNextCrossFlr = crossFloorOptions.some((o) => o.element.id === nextId);
                const isNextSameRack = isSameRackLink(deviceEl, picked?.element);
                const nextSuggestedType: CableType =
                  picked?.element.type === 'fiber' && picked.element.cableType
                    ? picked.element.cableType
                    : selectedElement?.type === 'fiber' && selectedElement.cableType
                    ? selectedElement.cableType
                    : isNextSameRack && connectorCableType === 'Cat6'
                    ? 'Cat6A'
                    : isNextCrossBld && connectorCableType === 'Cat6'
                    ? 'SMF_OS2'
                    : connectorCableType;
                const nextSuggestedExt: CableExtensionMethod = isNextSameRack
                  ? 'direct_patch'
                  : resolveDefaultExtensionMethod(
                      nextSuggestedType,
                      isNextCrossBld,
                      isNextCrossFlr
                    );
                setConnectorCableType(nextSuggestedType);
                setConnectorExtensionMethod(nextSuggestedExt);
                const isNextOutdoor =
                  isNextCrossBld ||
                  nextSuggestedExt === 'underground_duct' ||
                  nextSuggestedExt === 'aerial_messenger';
                connectPairWithDir(nextId, nextSuggestedType, nextSuggestedExt, isNextOutdoor);
              }}
              className="w-full rounded-xl border border-emerald-400 bg-white px-3 py-2 text-xs font-bold text-black focus:border-emerald-600 focus:outline-none cursor-pointer"
            >
              <option value="">
                {allTargetCandidates.length === 0
                  ? 'لا توجد سويتشات أو ألياف أخرى متاحة للربط'
                  : '+ اختر سويتش أو نقطة ألياف للربط المباشر الفوري...'}
              </option>
              {sameRackOptions.length > 0 && (
                <optgroup label="📦 داخل نفس الكابينة (باتش كورد مباشر)">
                  {sameRackOptions.map((opt) => (
                    <option key={opt.element.id} value={opt.element.id}>
                      {opt.element.name} ({opt.element.isPoe ? 'سويتش PoE' : 'سويتش'} • نفس الكابينة)
                      {connectedPeerIds.has(opt.element.id)
                        ? ' — مربوط ✓ (إضافة مسار رديف)'
                        : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherSameFloorOptions.length > 0 && (
                <optgroup label={`الدور الحالي (${activeSite.name})`}>
                  {otherSameFloorOptions.map((opt) => {
                    const hostRk =
                      opt.element.type === 'switch' && opt.element.rackId
                        ? buildingElements.find(
                            (r) => r.type === 'rack' && r.id === opt.element.rackId
                          )
                        : undefined;
                    return (
                      <option key={opt.element.id} value={opt.element.id}>
                        {opt.element.name} (
                        {opt.element.type === 'fiber'
                          ? 'ألياف بصرية'
                          : opt.element.isPoe
                          ? 'سويتش PoE'
                          : 'سويتش'}
                        {hostRk ? ` • داخل ${hostRk.name}` : ''})
                        {connectedPeerIds.has(opt.element.id)
                          ? ' — مربوط ✓ (إضافة مسار إضافي)'
                          : ''}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {crossFloorOptions.length > 0 && (
                <optgroup label="أدوار أخرى في نفس المبنى (صاعد رأسي)">
                  {crossFloorOptions.map((opt) => (
                    <option key={opt.element.id} value={opt.element.id}>
                      {opt.element.name} (
                      {opt.element.type === 'fiber' ? 'ألياف بصرية' : 'سويتش'} • {opt.floor.name} •
                      +{formatDecimal(opt.verticalMeters, 1)}m رأسي)
                      {connectedPeerIds.has(opt.element.id) ? ' — مربوط ✓ (إضافة مسار إضافي)' : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {Array.from(crossBuildingGroups.entries()).map(([gid, grp]) => (
                <optgroup key={gid} label={grp.label}>
                  {grp.items.map((opt) => (
                    <option key={opt.element.id} value={opt.element.id}>
                      {opt.element.name} ({opt.floor.name} •{' '}
                      {opt.element.type === 'fiber' ? 'ألياف بصرية' : 'سويتش'})
                      {connectedPeerIds.has(opt.element.id) ? ' — مربوط ✓ (إضافة مسار إضافي)' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-black">
                نوع التوصيل (كيبل شبكة / ألياف بصرية)
              </label>
              <select
                value={connectorCableType}
                onChange={(e) => {
                  const nextType = e.target.value as CableType;
                  setConnectorCableType(nextType);
                  setActiveCableType(nextType);
                  const nextExt = resolveDefaultExtensionMethod(
                    nextType,
                    isTargetCrossBuilding,
                    isTargetCrossFloor
                  );
                  setConnectorExtensionMethod(nextExt);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {CABLE_CATEGORY_GROUPS.map((grp) => (
                  <optgroup key={grp.category} label={grp.label}>
                    {CABLE_TYPE_SPECS.filter((s) => s.category === grp.category).map((spec) => (
                      <option key={spec.type} value={spec.type}>
                        {spec.labelAr} ({spec.coreSpec})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-black">
                نوع التمديد والمسار
              </label>
              <select
                value={connectorExtensionMethod}
                onChange={(e) =>
                  setConnectorExtensionMethod(e.target.value as CableExtensionMethod)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {CABLE_EXTENSION_SPECS.map((ext) => (
                  <option key={ext.method} value={ext.method}>
                    {ext.labelAr}
                  </option>
                ))}
              </select>
            </div>

            {isOutdoorTarget && (
              <div>
                <label className="mb-1 block text-[11px] font-bold text-teal-900">
                  المسافة الخارجية بين المبنيين (بالمتر)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  value={connectorInterBuildingMeters}
                  onChange={(e) =>
                    setConnectorInterBuildingMeters(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="font-mono-tech w-full rounded-lg border border-teal-300 bg-teal-50/50 px-2.5 py-1.5 text-xs font-bold text-black focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              disabled={!effectiveTargetId}
              onClick={() => {
                if (!effectiveTargetId) return;
                const isEffSameRack = isSameRackLink(deviceEl, selectedTargetOpt?.element);
                connectPairWithDir(
                  effectiveTargetId,
                  connectorCableType,
                  isEffSameRack ? 'direct_patch' : connectorExtensionMethod,
                  isOutdoorTarget
                );
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-45 transition cursor-pointer"
            >
              <Cable className="h-3.5 w-3.5" />
              <span>
                {selectedTargetOpt
                  ? connectedPeerIds.has(effectiveTargetId)
                    ? `+ إضافة مسار رديف مع (${selectedTargetOpt.element.name})`
                    : trunkConnectDirection === 'feed_peer'
                    ? `➡ تغذية (${selectedTargetOpt.element.name}) من هذا السويتش`
                    : `⬅ تغذية هذا السويتش من (${selectedTargetOpt.element.name})`
                  : '+ إضافة وربط المسار'}
              </span>
            </button>
                </>
              );
            })()}
          </div>
        </div>
      );
    }

    const selectedCrossBldTarget = crossBuildingOptions.find(
      (opt) => opt.element.id === currentSwitchId
    );
    const isOutdoorOrCrossBuilding =
      Boolean(selectedCrossBldTarget) ||
      (existingCable ? crossBuildingConnectables.some((o) => o.element.id === existingCable.sourceSwitchId) : false) ||
      connectorExtensionMethod === 'underground_duct' ||
      connectorExtensionMethod === 'aerial_messenger';

    const effectiveCableType = existingCable?.cableType ?? connectorCableType;
    const effectiveExtensionMethod =
      existingCable?.extensionMethod ?? connectorExtensionMethod;
    const effectiveInterBuildingMeters =
      existingCable?.interBuildingMeters ?? connectorInterBuildingMeters;
    const linkedWallJack = opts?.allowWallJack
      ? activeSite.elements.find(
          (e) => e.type === 'wallJack' && e.id === (existingCable?.sourceSwitchId ?? currentSwitchId)
        )
      : undefined;
    const linkedJackUpstreamSwitch = linkedWallJack
      ? (() => {
          const jackCable = activeSite.cables.find((c) => c.targetElementId === linkedWallJack.id);
          const upId = jackCable?.sourceSwitchId ?? linkedWallJack.connectedSwitchId;
          return upId ? resolveBuildingElement(upId, activeSite, sites)?.element : undefined;
        })()
      : undefined;
    const isLinkedToSameRoomJack = Boolean(
      linkedWallJack && sameRoomJacks.some((j) => j.id === linkedWallJack.id)
    );

    return (
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <label className="block text-xs font-bold text-black">
          {opts?.allowWallJack
            ? 'الربط بنقطة الشبكة (نفس الغرفة) أو السويتش'
            : opts?.allowCrossBuilding
            ? 'الربط بسويتش (نفس المبنى أو مبنى آخر)'
            : 'الربط بالسويتش (نفس المبنى — ليس بالكابينة)'}
        </label>

        {opts?.allowWallJack && linkedWallJack && (
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[10.5px] font-extrabold text-emerald-950">
            <PlugZap className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>
              {isLinkedToSameRoomJack ? 'مربوط بنقطة نفس الغرفة: ' : 'مربوط بنقطة الشبكة: '}
              <span className="font-mono-tech">{linkedWallJack.name}</span>
              {linkedJackUpstreamSwitch ? ` ← ${linkedJackUpstreamSwitch.name}` : ''}
            </span>
          </div>
        )}

        {opts?.allowWallJack && !isLinkedToSameRoomJack && sameRoomJacks.length > 0 && deviceEl && (
          <button
            type="button"
            onClick={() => {
              const best = findBestRoomWallJackForEndpoint(deviceEl, activeSite);
              if (!best) return;
              const patchType = resolvePatchCableTypeForWallJack(
                best.jack,
                activeSite,
                connectorCableType
              );
              setConnectorCableType(patchType);
              setConnectorExtensionMethod('direct_patch');
              autoConnectCable(deviceId, best.jack.id, {
                cableType: patchType,
                extensionMethod: 'direct_patch',
              });
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-700 hover:text-white transition cursor-pointer"
          >
            <PlugZap className="h-3.5 w-3.5" />
            <span>ربط تلقائي بنقطة نفس الغرفة ({sameRoomJacks[0].name})</span>
          </button>
        )}

        <select
          value={currentSwitchId ?? ''}
          onChange={(e) => {
            const nextSwitchId = e.target.value || undefined;
            updateElement(deviceId, { connectedSwitchId: nextSwitchId });
            if (nextSwitchId) {
              const targetWallJack = opts?.allowWallJack
                ? activeSite.elements.find((el) => el.id === nextSwitchId && el.type === 'wallJack')
                : undefined;
              const isNextCrossBld = crossBuildingOptions.some(
                (o) => o.element.id === nextSwitchId
              );
              const isNextCrossFlr = crossFloorOptions.some(
                (o) => o.element.id === nextSwitchId
              );
              const nextSuggestedType: CableType = targetWallJack
                ? resolvePatchCableTypeForWallJack(targetWallJack, activeSite, effectiveCableType)
                : isNextCrossBld && !existingCable && connectorCableType === 'Cat6'
                ? 'SMF_OS2'
                : effectiveCableType;
              const nextSuggestedExt: CableExtensionMethod = targetWallJack
                ? 'direct_patch'
                : resolveDefaultExtensionMethod(
                    nextSuggestedType,
                    isNextCrossBld,
                    isNextCrossFlr
                  );
              setConnectorCableType(nextSuggestedType);
              setConnectorExtensionMethod(nextSuggestedExt);
              if (existingCable) {
                const nextSpec = getCableTypeSpec(nextSuggestedType);
                updateCableMeta(existingCable.id, {
                  sourceSwitchId: nextSwitchId,
                  cableType: nextSuggestedType,
                  extensionMethod: nextSuggestedExt,
                  ...(targetWallJack ? { waypoints: [] } : {}),
                  ...(isNextCrossBld && existingCable.interBuildingMeters == null
                    ? { interBuildingMeters: DEFAULT_INTER_BUILDING_METERS }
                    : {}),
                  ...(nextSpec.isFiber ? { color: nextSpec.defaultColor } : {}),
                });
              } else {
                autoConnectCable(deviceId, nextSwitchId, {
                  cableType: nextSuggestedType,
                  extensionMethod: nextSuggestedExt,
                  ...(isNextCrossBld
                    ? {
                        interBuildingMeters: connectorInterBuildingMeters,
                        interBuildingDirectionDeg: connectorInterBuildingDirectionDeg,
                      }
                    : {}),
                });
              }
            } else if (existingCable) {
              deleteCable(existingCable.id);
            }
          }}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-black focus:border-sky-600 focus:outline-none"
        >
          <option value="">
            {opts?.allowWallJack
              ? 'غير مربوط بنقطة شبكة أو سويتش'
              : 'غير مربوط بسويتش'}
          </option>
          {sameRoomJacks.length > 0 && (
            <optgroup label="نقاط الشبكة في نفس الغرفة (مخارج جدارية)">
              {sameRoomJacks.map((jack) => {
                const usage = getWallJackPortUsage(jack, activeSite, deviceId);
                return (
                  <option key={jack.id} value={jack.id}>
                    {jack.name} (نقطة نفس الغرفة • {jack.jackVariant === 'dual' ? 'Dual' : 'Single'}{' '}
                    • {usage.used}/{usage.capacity})
                  </option>
                );
              })}
            </optgroup>
          )}
          {otherFloorJacks.length > 0 && (
            <optgroup label={`نقاط شبكة أخرى في الدور (${activeSite.name})`}>
              {otherFloorJacks.map((jack) => {
                const usage = getWallJackPortUsage(jack, activeSite, deviceId);
                return (
                  <option key={jack.id} value={jack.id}>
                    {jack.name} (مخرج جداري • {usage.used}/{usage.capacity})
                  </option>
                );
              })}
            </optgroup>
          )}
          {sameFloorOptions.length > 0 && (
            <optgroup label={`سويتشات الدور الحالي (${activeSite.name})`}>
              {sameFloorOptions.map((opt) => {
                const hostRk =
                  opt.element.type === 'switch' && opt.element.rackId
                    ? buildingElements.find((r) => r.type === 'rack' && r.id === opt.element.rackId)
                    : undefined;
                return (
                  <option key={opt.element.id} value={opt.element.id}>
                    {opt.element.name} (
                    {opt.element.type === 'fiber'
                      ? 'ألياف'
                      : opt.element.isPoe
                      ? 'PoE'
                      : 'Non-PoE'}
                    {hostRk ? ` • داخل ${hostRk.name}` : ''})
                  </option>
                );
              })}
            </optgroup>
          )}
          {crossFloorOptions.length > 0 && (
            <optgroup label="سويتشات أدوار أخرى في نفس المبنى (توصيل صاعد رأسي)">
              {crossFloorOptions.map((opt) => (
                <option key={opt.element.id} value={opt.element.id}>
                  {opt.element.name} ({opt.element.type === 'fiber' ? 'ألياف' : 'سويتش'} •{' '}
                  {opt.floor.name} • +{formatDecimal(opt.verticalMeters, 1)}m رأسي)
                </option>
              ))}
            </optgroup>
          )}
          {Array.from(crossBuildingGroups.entries()).map(([gid, grp]) => (
            <optgroup key={gid} label={grp.label}>
              {grp.items.map((opt) => (
                <option key={opt.element.id} value={opt.element.id}>
                  {opt.element.name} ({opt.floor.name} •{' '}
                  {opt.element.type === 'fiber' ? 'ألياف' : 'سويتش'})
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        {(opts?.isUplink || Boolean(currentSwitchId) || Boolean(existingCable)) && (
          <div className="space-y-2 border-t border-slate-200 pt-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-black">
                نوع التوصيل (كيبل شبكة / ألياف بصرية)
              </label>
              <select
                value={effectiveCableType}
                onChange={(e) => {
                  const nextType = e.target.value as CableType;
                  const nextSpec = getCableTypeSpec(nextType);
                  setConnectorCableType(nextType);
                  setActiveCableType(nextType);
                  const nextExt = resolveDefaultExtensionMethod(
                    nextType,
                    Boolean(selectedCrossBldTarget),
                    crossFloorOptions.some((o) => o.element.id === currentSwitchId)
                  );
                  setConnectorExtensionMethod(nextExt);
                  if (existingCable) {
                    updateCableMeta(existingCable.id, {
                      cableType: nextType,
                      extensionMethod: nextExt,
                      ...(nextSpec.isFiber ? { color: nextSpec.defaultColor } : {}),
                    });
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {CABLE_CATEGORY_GROUPS.map((grp) => (
                  <optgroup key={grp.category} label={grp.label}>
                    {CABLE_TYPE_SPECS.filter((s) => s.category === grp.category).map((spec) => (
                      <option key={spec.type} value={spec.type}>
                        {spec.labelAr} ({spec.coreSpec})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-black">
                نوع التمديد والمسار
              </label>
              <select
                value={effectiveExtensionMethod}
                onChange={(e) => {
                  const nextExt = e.target.value as CableExtensionMethod;
                  setConnectorExtensionMethod(nextExt);
                  if (existingCable) {
                    updateCableMeta(existingCable.id, {
                      extensionMethod: nextExt,
                      ...(nextExt === 'underground_duct' || nextExt === 'aerial_messenger'
                        ? {
                            interBuildingMeters:
                              existingCable.interBuildingMeters ?? connectorInterBuildingMeters,
                          }
                        : {}),
                    });
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {CABLE_EXTENSION_SPECS.map((ext) => (
                  <option key={ext.method} value={ext.method}>
                    {ext.labelAr}
                  </option>
                ))}
              </select>
            </div>

            {isOutdoorOrCrossBuilding && (() => {
              const effectiveDirDeg =
                existingCable?.interBuildingDirectionDeg ?? connectorInterBuildingDirectionDeg;
              const dirInfo = formatCompassDirectionAr(effectiveDirDeg);
              return (
                <div className="space-y-2 rounded-lg border border-teal-200 bg-teal-50/50 p-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold text-teal-900">
                        المسافة بين المبنيين (متر)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        step={1}
                        value={effectiveInterBuildingMeters}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setConnectorInterBuildingMeters(val);
                          if (existingCable) {
                            updateCableMeta(existingCable.id, { interBuildingMeters: val });
                          }
                        }}
                        className="font-mono-tech w-full rounded-lg border border-teal-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold text-teal-900">
                        زاوية الاتجاه ({dirInfo.arrow} {dirInfo.labelAr})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={359}
                        step={5}
                        value={effectiveDirDeg}
                        onChange={(e) => {
                          const deg = normalizeCompassBearing(Number(e.target.value) || 0);
                          setConnectorInterBuildingDirectionDeg(deg);
                          if (existingCable) {
                            updateCableMeta(existingCable.id, { interBuildingDirectionDeg: deg });
                          }
                        }}
                        className="font-mono-tech w-full rounded-lg border border-teal-300 bg-white px-2 py-1 text-xs font-bold text-black focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {COMPASS_DIRECTIONS_AR.map((dir) => {
                      const active =
                        Math.abs(dirInfo.deg - dir.deg) <= 15 ||
                        (dir.deg === 0 && dirInfo.deg >= 345);
                      return (
                        <button
                          key={dir.deg}
                          type="button"
                          onClick={() => {
                            setConnectorInterBuildingDirectionDeg(dir.deg);
                            if (existingCable) {
                              updateCableMeta(existingCable.id, {
                                interBuildingDirectionDeg: dir.deg,
                              });
                            }
                          }}
                          className={`rounded border px-1 py-0.5 text-[9.5px] font-bold cursor-pointer ${
                            active
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-teal-200 bg-white text-teal-950 hover:bg-teal-100'
                          }`}
                        >
                          {dir.arrow} {dir.labelAr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {currentSwitchId && !existingCable && (
          <button
            type="button"
            onClick={() =>
              autoConnectCable(deviceId, currentSwitchId, {
                cableType: connectorCableType,
                extensionMethod: connectorExtensionMethod,
                ...(isOutdoorOrCrossBuilding
                  ? {
                      interBuildingMeters: connectorInterBuildingMeters,
                      interBuildingDirectionDeg: connectorInterBuildingDirectionDeg,
                    }
                  : {}),
              })
            }
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-50 py-1.5 text-[11px] font-bold text-black hover:bg-emerald-100 transition cursor-pointer"
          >
            <Cable className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              {selectedCrossBldTarget
                ? 'إنشاء مسار ربط بين المباني بالخيارات المحددة'
                : 'رسم مسار كيبل تلقائي بالخيارات المحددة'}
            </span>
          </button>
        )}

        {existingCable && (
          <button
            type="button"
            onClick={() => setSelectedCable(existingCable.id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-bold text-black hover:bg-slate-100 transition cursor-pointer"
          >
            <Cable className="h-3.5 w-3.5 text-sky-700" />
            <span>عرض تفاصيل مسار الكيبل المرسوم</span>
          </button>
        )}
      </div>
    );
  }
});
