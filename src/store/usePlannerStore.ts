import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import {
  AnnotationKind,
  ArchitecturalWall,
  ArchitecturalWallKind,
  AuthUser,
  BlueprintPrintJobConfig,
  BuildingAngledFacadeConfig,
  BuildingExtensionAlignment,
  BuildingExtensionSide,
  BuildingExtensionWing,
  BuildingFootprint,
  BuildingGraphicStyle,
  BuildingOpenSpaceConfig,
  BuildingSymbol,
  BuildingSymbolType,
  CableExtensionMethod,
  CableLink,
  CableType,
  CampusViewMode,
  CanvasAnnotation,
  DeviceCatalogEntry,
  DeviceTypeRecord,
  DiscoveredNetworkDevice,
  ElementType,
  EmployeeDesk,
  EntityMapDistributionMode,
  ExteriorSiteElement,
  FacilityProfile,
  FacilityType,
  FloorCreationMethod,
  FloorRoom,
  IpRangeInput,
  LayerVisibility,
  NetworkElement,
  NetworkPointTestModalTarget,
  NetworkScanSession,
  PermissionCode,
  Point,
  RoomMergeMode,
  RoomZoneKind,
  SaveNetworkPointDefinitionPayload,
  SiteFloorPlan,
  SpecInspectionTarget,
  SubFacility,
  ToolMode,
  WorkspacePage,
} from '../types/network';
import { normalizeOpenSpaceConfig } from '../utils/sitePlotSpace';
import { normalizeAngledFacadeConfig } from '../utils/angledFacade';
import {
  DEFAULT_INTER_BUILDING_METERS,
  getCableTypeSpec,
  getFiberPresetById,
  resolveDefaultExtensionMethod,
} from '../data/fiberCatalog';
import {
  DEFAULT_ANNOTATION_LINE_HEIGHT,
  matchDiscoveredDeviceToCatalog,
} from '../data/deviceCatalog';
import { ANNOTATION_PRESETS, BUILDING_SYMBOL_PRESETS } from '../data/librariesCatalog';
import {
  authApi,
  catalogApi,
  networkApi,
  NetworkMonitorStateResponse,
  NetworkScanSummary,
  ServerWorkspacePayload,
  workspaceApi,
} from '../services/api';
import { DEFAULT_ELEMENT_SCALE } from '../utils/canvasResize';
import {
  alignAllFloorsToSharedCenter,
  bearingFromCanvasVector,
  computeCrossBuildingExteriorAnchor,
  computeExactBuildingBoundsFootprint,
  distancePx,
  ensurePointOutsideBuildingBounds,
  EXTERIOR_ANCHOR_MIN_CLEARANCE_PX,
  findFloorRiserPoint,
  findReferenceBaseFloor,
  formatJackLabel,
  normalizeCompassBearing,
  pickNextCableColor,
  resolveBuildingElement,
  resolveBuildingExteriorEnvelope,
  resolveFloorStructuralFootprint,
  syncFootprintWithFloorStructure,
} from '../utils/geometry';
import {
  computeNewWallJackCoordinatesInFloor,
  NETWORK_POINT_TEST_STATUS_LABELS,
  normalizePointNumber,
  resolvePointRackCode,
} from '../utils/networkPointIdentity';
import { getDefaultBuildingCampusPosition } from '../utils/campusLayout';
import {
  buildIntraRackPatchWaypoints,
  canMountInsideRack,
  findNearestRackForMounting,
  findPreferredHostRackForDevice,
  findSwitchInsideRack,
  isNetworkCableAllowedBetween,
  isSameRackLink,
  RACK_MOUNT_TYPE_SPECS,
  resolveRackMountType,
  sanitizeRackDataCablesAcrossSites,
} from '../utils/rackPower';
import {
  buildEntityMapGraph,
  computeEntityMapDistribution,
} from '../utils/entityMapLayout';
import {
  applyEditedCodeSequenceReorder,
  BuildingSlotCoordinates,
  formatSequentialBuildingCode,
  parseBuildingSequenceCode,
  syncSubFacilitiesSlotPositions,
} from '../utils/buildingSequence';
import {
  isStairSymbolType,
  isVerticalCoreSymbolType,
  resolveVerticalCoreTravelDirection,
} from '../utils/staircase';
import { createDefaultRoomDoor } from '../utils/roomDoor';
import {
  findSplittableRoomForWall,
  WALL_KIND_SPECS,
} from '../utils/wallDrawing';
import {
  buildExtensionWingRoomsLayout,
  computeAttachedExtensionRect,
  DEFAULT_EXTENSION_ACCENT,
  DEFAULT_EXTENSION_CONNECTOR_WIDTH_M,
  inferAttachmentSideFromRect,
  isPointInExtensionWing,
  isPointInsideMainFootprint,
  isSingleStoryExtension,
  resolveRoomExtensionWingId,
  resolveSymbolExtensionWingId,
} from '../utils/buildingExtensions';
import {
  computeRoomOutletConduitPath,
  computeRoomWallOutletPositions,
  findBestRoomWallJackForEndpoint,
  resolveElementRoomIdOnFloor,
  resolvePatchCableTypeForWallJack,
} from '../utils/roomNetworkProvisioning';
import {
  isWallAlignedAccessoryType,
  isWallMountedSymbolType,
  realignBuildingAccessoriesToFootprint,
  realignRoomWallAccessories,
  snapAccessoryToNearestWall,
  snapDoorOrWindowToNearestWall,
} from '../utils/wallSnap';
import {
  bindUnboundItemsToExistingRooms,
  buildAutoRoomLayout,
  collectRoomMoveMembership,
  computeFootprintEnvelopeForRooms,
  computeNextCorridorPlacement,
  createDefaultBuildingFootprint,
  DEFAULT_DESK_HEIGHT,
  DEFAULT_DESK_WIDTH,
  detectStackedRoomElevationLevel,
  findBuildingSymbolOwnerRoomId,
  findContainingRoomId,
  getRoomElevationLevel,
  mergeRoomsGeometry,
  RoomMoveMembership,
  translateEntireBuildingFloor,
  translateRoomWithMembership,
} from '../utils/roomLayout';
import {
  cloneFloorPlanIntoTarget,
  getNextSiblingFloor,
  isSameBuildingFloor,
} from '../utils/floorClone';
import {
  classifyArchitecturalFloor,
  sortFloorsArchitecturally,
} from '../utils/floorOrder';
import { computeNetworkDistributionPlan } from '../utils/networkDistribution';
import {
  DEFAULT_DEVICE_TYPES,
  DEVICE_CATALOG_PRESETS,
  getDefaultHardwareMetadata,
  sortCatalogEntriesChronologically,
  toDeviceCatalogEntries,
} from '../data/deviceCatalog';

export interface CopiedFloorPlanSnapshot {
  sourceSiteId: string;
  subFacilityId?: string;
  sourceBuildingName?: string;
  sourceName: string;
  snapshot: SiteFloorPlan;
}

interface CanvasSnapshot {
  buildingFootprint?: BuildingFootprint | null;
  buildingExtensions?: BuildingExtensionWing[];
  rooms: FloorRoom[];
  desks: EmployeeDesk[];
  elements: NetworkElement[];
  cables: CableLink[];
  walls: ArchitecturalWall[];
  annotations: CanvasAnnotation[];
  buildingSymbols: BuildingSymbol[];
  pixelsPerMeter: number;
}

interface ActiveCableDraft {
  sourceSwitchId: string;
  waypoints: Point[];
}

export interface FloorRoomsPlanInput {
  floorNumber: number;
  roomsCount: number;
  desksCount: number;
}

export interface SubFacilityPlanInput {
  id?: string;
  name: string;
  code: string;
  floorsCount: number;
  floorPlans: FloorRoomsPlanInput[];
}

export interface FacilitySetupInput {
  organizationName: string;
  facilityName: string;
  siteCode: string;
  facilityType: FacilityType;
  totalFloors?: number;
  city: string;
  address: string;
  contactEngineer: string;
  contactPhone: string;
  referenceNumber: string;
  notes: string;
  creationMethod: FloorCreationMethod;
  subFacilities?: SubFacilityPlanInput[];
  floorPlans?: FloorRoomsPlanInput[];
  includeSampleFloorplanOnFirstFloor: boolean;
  includeCorridorOnFloors?: boolean;
}

export type CanvasSelectableKind =
  | 'element'
  | 'cable'
  | 'wall'
  | 'room'
  | 'desk'
  | 'annotation'
  | 'buildingSymbol';

export type MultiAlignMode =
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'centerX'
  | 'centerY'
  | 'distributeX'
  | 'distributeY';

export const EMPTY_CANVAS_SELECTION = {
  selectedElementId: null as string | null,
  selectedElementIds: [] as string[],
  selectedCableId: null as string | null,
  selectedCableIds: [] as string[],
  selectedWallId: null as string | null,
  selectedWallIds: [] as string[],
  selectedRoomId: null as string | null,
  selectedRoomIds: [] as string[],
  selectedDeskId: null as string | null,
  selectedDeskIds: [] as string[],
  selectedAnnotationId: null as string | null,
  selectedAnnotationIds: [] as string[],
  selectedBuildingSymbolId: null as string | null,
  selectedBuildingSymbolIds: [] as string[],
  selectedExtensionWingId: null as string | null,
};

export interface CanvasSelectionStateSlice {
  selectedElementId: string | null;
  selectedElementIds: string[];
  selectedCableId: string | null;
  selectedCableIds: string[];
  selectedWallId: string | null;
  selectedWallIds: string[];
  selectedRoomId: string | null;
  selectedRoomIds: string[];
  selectedDeskId: string | null;
  selectedDeskIds: string[];
  selectedAnnotationId: string | null;
  selectedAnnotationIds: string[];
  selectedBuildingSymbolId: string | null;
  selectedBuildingSymbolIds: string[];
  selectedExtensionWingId?: string | null;
}

export function getSelectionSets(state: CanvasSelectionStateSlice) {
  const norm = (single: string | null, list: string[]) => {
    const out = list.length > 0 ? [...list] : single ? [single] : [];
    if (single && !out.includes(single)) out.push(single);
    return out;
  };
  const elementIds = norm(state.selectedElementId, state.selectedElementIds);
  const cableIds = norm(state.selectedCableId, state.selectedCableIds);
  const wallIds = norm(state.selectedWallId, state.selectedWallIds);
  const roomIds = norm(state.selectedRoomId, state.selectedRoomIds);
  const deskIds = norm(state.selectedDeskId, state.selectedDeskIds);
  const annotationIds = norm(state.selectedAnnotationId, state.selectedAnnotationIds);
  const buildingSymbolIds = norm(state.selectedBuildingSymbolId, state.selectedBuildingSymbolIds);
  const totalCount =
    elementIds.length +
    cableIds.length +
    wallIds.length +
    roomIds.length +
    deskIds.length +
    annotationIds.length +
    buildingSymbolIds.length;
  return {
    elementIds,
    cableIds,
    wallIds,
    roomIds,
    deskIds,
    annotationIds,
    buildingSymbolIds,
    totalCount,
  };
}

interface PlannerState {
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  activeSubFacilityId: string;
  hasCompletedSetup: boolean;
  isFacilityModalOpen: boolean;
  facilityModalMode: 'create' | 'edit';

  sites: SiteFloorPlan[];
  activeSiteId: string;

  toolMode: ToolMode;
  /** IDs of individually locked floor plans (each floor plan is locked/unlocked independently) */
  lockedSiteIds: string[];
  /** Derived convenience flag strictly synchronized to `lockedSiteIds.includes(activeSiteId)` */
  isPlanLocked: boolean;
  activeCableType: CableType;
  layers: LayerVisibility;
  snapToGrid: boolean;
  showPaletteSidebar: boolean;
  showPropertiesSidebar: boolean;

  selectedElementId: string | null;
  selectedElementIds: string[];
  selectedCableId: string | null;
  selectedCableIds: string[];
  selectedWallId: string | null;
  selectedWallIds: string[];
  selectedRoomId: string | null;
  selectedRoomIds: string[];
  selectedDeskId: string | null;
  selectedDeskIds: string[];
  selectedAnnotationId: string | null;
  selectedAnnotationIds: string[];
  selectedBuildingSymbolId: string | null;
  selectedBuildingSymbolIds: string[];
  selectedExtensionWingId: string | null;

  cableDraft: ActiveCableDraft | null;
  calibrationPoints: Point[];
  wallStartPoint: Point | null;

  past: CanvasSnapshot[];
  future: CanvasSnapshot[];
  copiedFloorSnapshot: CopiedFloorPlanSnapshot | null;

  isBomModalOpen: boolean;
  isEntityReportModalOpen: boolean;
  isPrintModalOpen: boolean;
  /** Single globally coordinated active local modal ID so no two modals (global or local) can ever appear on top of each other */
  activeLocalModalId: string | null;
  printJobConfig: BlueprintPrintJobConfig;

  // Auth, RBAC & SQLite persistence state
  currentUser: AuthUser | null;
  authChecked: boolean;
  workspaceReady: boolean;
  bootError: string | null;
  authLoading: boolean;
  activeEntityId: string | null;
  isAdminPanelOpen: boolean;
  syncStatus: 'idle' | 'saving' | 'saved' | 'error';
  syncError: string | null;
  lastSavedAt: string | null;

  // Multi-page & Hardware Catalog & Wired Network Auto-Discovery state
  activePage: WorkspacePage;
  campusViewMode: CampusViewMode;
  floorplanViewMode: '2d' | 'iso25d';
  deviceTypes: DeviceTypeRecord[];
  deviceCatalog: DeviceCatalogEntry[];
  networkMonitor: NetworkMonitorStateResponse | null;
  latestNetworkScan: NetworkScanSession | null;
  recentNetworkScans: NetworkScanSummary[];
  savedIpRanges: IpRangeInput[];
  networkScanLoading: boolean;
  inspectedSpecTarget: SpecInspectionTarget | null;
  networkPointTestTarget: NetworkPointTestModalTarget | null;

  setInspectedSpecTarget: (target: SpecInspectionTarget | null) => void;
  setNetworkPointTestTarget: (target: NetworkPointTestModalTarget | null) => void;
  saveNetworkPointDefinition: (
    payload: SaveNetworkPointDefinitionPayload
  ) => Promise<{
    elementId: string;
    siteId: string;
    pointCode: string;
    pointNumber: string;
    created: boolean;
  } | null>;
  setActivePage: (page: WorkspacePage) => void;
  togglePaletteSidebar: () => void;
  togglePropertiesSidebar: () => void;
  toggleBothSidebars: () => void;
  loadCatalog: () => Promise<void>;
  addCatalogDeviceType: (payload: { code?: string; label: string; baseElementType: ElementType }) => Promise<void>;
  removeCatalogDeviceType: (code: string) => Promise<void>;
  saveCatalogEntry: (payload: Omit<DeviceCatalogEntry, 'id'> & { id?: string }) => Promise<void>;
  removeCatalogEntry: (id: string) => Promise<void>;
  addElementFromCatalog: (
    catalogEntryId: string,
    x?: number,
    y?: number,
    extraPatch?: Partial<NetworkElement>
  ) => string;

  loadNetworkStatus: (options?: { light?: boolean }) => Promise<void>;
  triggerNetworkScan: (options?: {
    interfaceName?: string;
    ranges?: IpRangeInput[];
    scanMode?: 'fast' | 'deep';
    spanAllBetween?: boolean;
    includeOverlappingSubnets?: boolean;
  }) => Promise<void>;
  saveIpRange: (range: IpRangeInput) => Promise<void>;
  removeIpRange: (id: string) => Promise<void>;
  deleteScannedIpRange: (rangeKey: string) => Promise<number>;
  setNetworkAutoWatch: (enabled: boolean) => Promise<void>;
  updateDiscoveredDevice: (
    deviceId: string,
    patch: {
      catalogEntryId?: string | null;
      matchedElementId?: string | null;
      assignedBuildingId?: string | null;
      assignedRoomId?: string | null;
      assignedFloorId?: string | null;
      assignedDeskId?: string | null;
      assignedLocation?: string;
      notes?: string;
    }
  ) => Promise<void>;
  placeDiscoveredDeviceOnFloor: (
    dev: DiscoveredNetworkDevice,
    opts: {
      catalogEntryId?: string | null;
      buildingId?: string | null;
      floorId: string;
      roomId?: string | null;
      deskId?: string | null;
      locationNote?: string;
    }
  ) => Promise<string | null>;

  // Auth & Sync Actions
  initializeSession: () => Promise<void>;
  loginUser: (username: string, password: string) => Promise<void>;
  registerUser: (username: string, fullName: string, password: string) => Promise<void>;
  logoutUser: () => Promise<void>;
  refreshCurrentUser: () => Promise<void>;
  setAdminPanelOpen: (open: boolean) => void;
  loadWorkspaceSnapshot: (workspace: ServerWorkspacePayload | null) => void;
  persistEntityToDb: (mode: 'create' | 'update') => Promise<void>;
  flushAutoSaveNow: () => Promise<void>;

  // Actions
  setBomModalOpen: (open: boolean) => void;
  setEntityReportModalOpen: (open: boolean) => void;
  setPrintModalOpen: (open: boolean, initialPatch?: Partial<BlueprintPrintJobConfig>) => void;
  setPrintJobConfig: (patch: Partial<BlueprintPrintJobConfig>) => void;
  openFacilityModal: (mode: 'create' | 'edit') => void;
  closeFacilityModal: () => void;
  setActiveLocalModal: (id: string | null, expectedCurrentId?: string) => void;
  closeAllModals: () => void;
  registerFacilityAndStart: (input: FacilitySetupInput) => void;
  updateFacility: (
    patch: Partial<FacilityProfile>,
    subFacilitiesInput?: Array<{ id?: string; name: string; code: string; floorsCount: number }>
  ) => void;

  setToolMode: (mode: ToolMode) => void;
  setPlanLocked: (locked: boolean, siteId?: string) => void;
  togglePlanLocked: (siteId?: string) => void;
  isSiteLocked: (siteId: string) => boolean;
  setActiveCableType: (cableType: CableType) => void;
  toggleLayer: (key: keyof LayerVisibility) => void;
  setAllMeasurementsVisible: (visible: boolean) => void;
  toggleSnapToGrid: () => void;

  setSelectedElement: (id: string | null) => void;
  setSelectedCable: (id: string | null) => void;
  setSelectedWall: (id: string | null) => void;
  setSelectedRoom: (id: string | null) => void;
  setSelectedRoomIds: (ids: string[]) => void;
  toggleRoomSelection: (id: string) => void;
  setSelectedDesk: (id: string | null) => void;
  setSelectedAnnotation: (id: string | null) => void;
  setSelectedBuildingSymbol: (id: string | null) => void;
  setSelectedExtensionWing: (id: string | null) => void;
  /** Ctrl / Cmd multi-selection toggle across any canvas object kind */
  toggleItemSelection: (kind: CanvasSelectableKind, id: string) => void;
  clearSelection: () => void;
  moveSelectedItems: (
    dx: number,
    dy: number,
    pushUndo?: boolean,
    roomMemberships?: RoomMoveMembership[]
  ) => void;
  commitMultiSelectionMove: (
    totalDx: number,
    totalDy: number,
    roomMemberships?: RoomMoveMembership[]
  ) => void;
  duplicateSelectedItems: () => void;
  alignSelectedItems: (mode: MultiAlignMode) => void;

  // Annotations (Texts, Callouts, Notes)
  addAnnotation: (kind: AnnotationKind, x?: number, y?: number) => string;
  updateAnnotation: (id: string, patch: Partial<CanvasAnnotation>, pushUndo?: boolean) => void;
  commitAnnotationGeometry: (
    id: string,
    prev: Pick<CanvasAnnotation, 'x' | 'y' | 'width' | 'height' | 'rotationDeg'>,
    next: Pick<CanvasAnnotation, 'x' | 'y' | 'width' | 'height' | 'rotationDeg'>
  ) => void;

  // Architectural & Building Accessories Library
  addBuildingSymbol: (
    symbolType: BuildingSymbolType,
    x?: number,
    y?: number,
    initialPatch?: Partial<BuildingSymbol>
  ) => string;
  updateBuildingSymbol: (id: string, patch: Partial<BuildingSymbol>, pushUndo?: boolean) => void;
  commitBuildingSymbolGeometry: (
    id: string,
    prev: Pick<BuildingSymbol, 'x' | 'y' | 'width' | 'height'> & { rotationDeg?: number },
    next: Pick<BuildingSymbol, 'x' | 'y' | 'width' | 'height'> & {
      rotationDeg?: number;
      roomId?: string;
    }
  ) => void;
  /** Propagates an existing elevator or staircase to all unlocked floors of its building as one synced vertical core */
  syncVerticalCoreToAllFloors: (symbolId: string) => number;
  /** Converts an existing FloorRoom in place into any selected BuildingSymbol (e.g. gypsum_partition, restroom, staircase, elevator) preserving exact footprint & interior elements */
  convertRoomToBuildingSymbol: (roomId: string, symbolType: BuildingSymbolType) => string;
  /** Converts an enclosed BuildingSymbol (e.g. gypsum_partition enclosure or restroom) back into a standard FloorRoom */
  convertBuildingSymbolToRoom: (symbolId: string) => string;

  switchSubFacility: (subFacilityId: string) => void;
  addSubFacility: (
    name: string,
    code: string,
    floorsCount?: number,
    buildingGraphicStyle?: BuildingGraphicStyle,
    initialFootprintOptions?: {
      widthMeters?: number;
      heightMeters?: number;
      angledFacade?: BuildingAngledFacadeConfig | null;
    }
  ) => void;
  updateSubFacilityCampusLayout: (
    subFacilityId: string,
    patch: Partial<
      Pick<
        SubFacility,
        | 'name'
        | 'code'
        | 'notes'
        | 'buildingGraphicStyle'
        | 'campusX'
        | 'campusY'
        | 'campusWidth'
        | 'campusHeight'
        | 'mapX'
        | 'mapY'
        | 'fedFromExternal'
        | 'feedsExternal'
      >
    >
  ) => void;
  setEntityMapImage: (url: string | null) => void;
  setEntityMapOpacity: (opacity: number) => void;
  distributeEntityMapBuildings: (mode: EntityMapDistributionMode) => void;
  reorderSubFacilities: (
    orderedSubIds: string[],
    options?: { syncDefaultCodes?: boolean; syncSlotPositions?: boolean }
  ) => boolean;
  moveSubFacilityNumber: (
    subFacilityId: string,
    targetNumber1Based: number,
    options?: { syncDefaultCodes?: boolean; syncSlotPositions?: boolean }
  ) => boolean;
  addBuildingFromExteriorPlan: (params: {
    name: string;
    code?: string;
    floorsCount?: number;
    mapX: number;
    mapY: number;
    exteriorWidthM: number;
    exteriorDepthM: number;
    buildingGraphicStyle?: BuildingGraphicStyle;
  }) => string;
  publishExteriorBuildingPlan: (params: {
    name: string;
    code?: string;
    floorsCount?: number;
    buildingGraphicStyle?: BuildingGraphicStyle;
    notes?: string;
    footprint: BuildingFootprint;
    pixelsPerMeter?: number;
    exteriorSymbols?: Array<Omit<BuildingSymbol, 'id'>>;
    includeFiberEntryPoint?: Point | null;
    mapX?: number;
    mapY?: number;
    destination?: 'stay' | 'entityMap' | 'iso25d' | 'canvas2d';
  }) => string;
  updateBuildingExteriorDimensions: (
    subFacilityId: string,
    patch: {
      exteriorWidthM?: number;
      exteriorDepthM?: number;
      exteriorRotationDeg?: number;
      mapX?: number;
      mapY?: number;
      syncInteriorFootprint?: boolean;
    }
  ) => void;
  enterBuildingInteriorPlan: (subFacilityId: string, viewMode?: '2d' | 'iso25d') => void;
  addExteriorSiteElement: (element: Omit<ExteriorSiteElement, 'id'>) => string;
  updateExteriorSiteElement: (id: string, patch: Partial<ExteriorSiteElement>) => void;
  deleteExteriorSiteElement: (id: string) => void;
  setExteriorSitePixelsPerMeter: (ppm: number) => void;
  setCampusViewMode: (mode: CampusViewMode) => void;
  setFloorplanViewMode: (mode: '2d' | 'iso25d') => void;
  autoArrangeCampusBuildings: () => void;
  deleteSubFacility: (subFacilityId: string) => void;
  switchSite: (siteId: string) => void;
  addSite: (name: string, siteCode: string, withSampleFloorplan: boolean) => void;
  reorderFloor: (
    siteId: string,
    direction: 'up' | 'down',
    options?: { renameDefaultFloorNames?: boolean }
  ) => boolean;
  reorderBuildingFloors: (
    subFacilityId: string,
    orderedSiteIds: string[],
    options?: { renameDefaultFloorNames?: boolean }
  ) => boolean;
  sortBuildingFloorsArchitecturally: (subFacilityId?: string) => boolean;
  updateActiveSiteMeta: (
    patch: Partial<Pick<SiteFloorPlan, 'name' | 'siteCode' | 'plannedRoomsCount' | 'plannedDesksCount'>>
  ) => void;
  deleteSite: (siteId: string) => boolean;
  copyActiveFloorPlan: () => boolean;
  pasteCopiedFloorPlanToActive: () => boolean;
  cloneActiveFloorToTarget: (targetSiteId?: string) => string | null;
  alignBuildingFloorsCenter: () => void;
  resetDemoWorkspace: () => void;
  importProjectData: (bundle: {
    facility: FacilityProfile;
    subFacilities: SubFacility[];
    activeSubFacilityId: string;
    sites: SiteFloorPlan[];
    activeSiteId: string;
    deviceCatalog?: DeviceCatalogEntry[];
    deviceTypes?: DeviceTypeRecord[];
    savedIpRanges?: IpRangeInput[];
  }) => void;

  // Building Footprint (مسطح البناء ومساحة الفضاء ومواقف السيارات), Rooms, Corridors & Employee Desks
  createBuildingFootprint: (
    widthMeters?: number,
    heightMeters?: number,
    options?: {
      openSpace?: BuildingOpenSpaceConfig | null;
      preserveExistingOpenSpace?: boolean;
      angledFacade?: BuildingAngledFacadeConfig | null;
      preserveExistingAngledFacade?: boolean;
      applyToAllFloors?: boolean;
    }
  ) => void;
  updateBuildingFootprint: (patch: Partial<BuildingFootprint>, pushUndo?: boolean) => void;
  removeBuildingFootprint: () => void;
  fitBuildingFootprintToBounds: (syncAllBuildingFloors?: boolean) => boolean;
  syncFootprintFromBaseFloor: () => boolean;
  /** Adds an attached single-story extension / annex wing outside the main multi-story building mass (الجزء المستحدث) */
  addBuildingExtension: (params: {
    name?: string;
    attachSide: BuildingExtensionSide;
    widthMeters: number;
    depthMeters: number;
    alignment?: BuildingExtensionAlignment;
    edgeOffsetMeters?: number;
    storiesCount?: number;
    singleStoryOnly?: boolean;
    connectedToMainBuilding?: boolean;
    connectorWidthMeters?: number;
    accentColor?: string;
    populateLayout?: { roomsCount: number; includeCorridor?: boolean } | null;
  }) => string;
  /** Updates properties/size/alignment of an extension wing (re-attaching flush & shifting its interior rooms/items if geometry changes) */
  updateBuildingExtension: (
    extId: string,
    patch: Partial<BuildingExtensionWing> & { widthMeters?: number; depthMeters?: number },
    pushUndo?: boolean
  ) => void;
  /** Removes an extension wing (optionally deleting rooms inside it, or keeping them detached) */
  removeBuildingExtension: (extId: string, deleteContainedRooms?: boolean) => void;
  /** Auto-populates an extension wing with a connecting corridor into the main building + rooms */
  populateBuildingExtension: (
    extId: string,
    options?: { roomsCount?: number; includeCorridor?: boolean; replaceExisting?: boolean }
  ) => string[];
  /** Inserts a single room or connecting corridor directly inside an extension wing */
  addRoomToExtension: (extId: string, zoneKind?: RoomZoneKind) => string;
  /** Wraps 1+ existing selected rooms/corridors in-place into a single-story extension wing separate from the main multi-story mass */
  createExtensionFromRooms: (roomIds: string[], name?: string) => string;
  /** Assigns or detaches room(s) to/from an extension wing (`null` returns them to the main building) */
  assignRoomsToExtension: (roomIds: string[], extensionWingId: string | null) => void;
  addRoom: (room: Omit<FloorRoom, 'id'>) => string;
  provisionRoomWithNetworkPoints: (params: {
    room: Omit<FloorRoom, 'id'>;
    networkPointsCount: number;
    outletPresetId?: string;
    jackVariant?: 'single' | 'dual';
    sourceSwitchId?: string | null;
    cableType?: CableType;
    extensionMethod?: CableExtensionMethod;
    autoRouteCables?: boolean;
  }) => { roomId: string; createdElementIds: string[]; createdCableIds: string[] };
  addNetworkPointsToRoom: (params: {
    roomId: string;
    networkPointsCount: number;
    outletPresetId?: string;
    jackVariant?: 'single' | 'dual';
    sourceSwitchId?: string | null;
    cableType?: CableType;
    extensionMethod?: CableExtensionMethod;
    autoRouteCables?: boolean;
  }) => { createdElementIds: string[]; createdCableIds: string[] };
  quickInsertNextPlannedRoom: () => void;
  quickInsertCorridor: (orientation?: 'horizontal' | 'vertical') => string;
  generateRoomsOnActiveFloor: (
    roomsCount: number,
    desksCount: number,
    options?: { includeCorridor?: boolean }
  ) => void;
  distributeNetworkOnActiveFloor: () => number;
  updateRoom: (id: string, patch: Partial<FloorRoom>, pushUndo?: boolean) => void;
  setRoomsDepartment: (
    roomIds: string[],
    departmentName: string | undefined,
    departmentColor: string | undefined
  ) => void;
  moveRoomWithContents: (
    roomId: string,
    dx: number,
    dy: number,
    membership?: RoomMoveMembership,
    pushUndo?: boolean
  ) => void;
  commitRoomMoveWithContents: (
    roomId: string,
    totalDx: number,
    totalDy: number,
    membership: RoomMoveMembership
  ) => void;
  moveEntireBuilding: (dx: number, dy: number, pushUndo?: boolean) => void;
  commitEntireBuildingMove: (totalDx: number, totalDy: number) => void;
  commitRoomGeometry: (
    id: string,
    prev: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>,
    next: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'outlinePoints'>
  ) => void;
  reorderRoom: (id: string, action: 'toFront' | 'toBack' | 'forward' | 'backward') => void;
  mergeRooms: (
    roomIds: string[],
    options?: {
      mode?: RoomMergeMode;
      zoneKind?: RoomZoneKind;
      name?: string;
    }
  ) => string | null;

  addDesk: (x: number, y: number, roomId?: string) => string;
  addDeskInsideRoom: (roomId: string) => string;
  updateDesk: (id: string, patch: Partial<EmployeeDesk>, pushUndo?: boolean) => void;
  commitDeskPosition: (id: string, prevX: number, prevY: number, newX: number, newY: number) => void;
  commitDeskGeometry: (
    id: string,
    prev: { x: number; y: number; width: number; height: number },
    next: { x: number; y: number; width: number; height: number }
  ) => void;
  commitElementGeometry: (
    id: string,
    prev: { x: number; y: number; scale: number; rotationDeg?: number },
    next: { x: number; y: number; scale: number; rotationDeg?: number }
  ) => void;

  // Calibration & Walls
  setCalibrationPoints: (points: Point[]) => void;
  applyScaleCalibration: (realMeters: number, pixelDistance: number) => void;
  setWallStartPoint: (pt: Point | null) => void;
  addWall: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    options?: Partial<Pick<ArchitecturalWall, 'wallKind' | 'thicknessCm' | 'roomId' | 'elevationLevel'>>
  ) => string;
  updateWallEndpoints: (
    wallId: string,
    patch: Partial<
      Pick<
        ArchitecturalWall,
        'x1' | 'y1' | 'x2' | 'y2' | 'wallKind' | 'thicknessCm' | 'roomId' | 'elevationLevel' | 'labelStyle'
      >
    >,
    pushUndo?: boolean
  ) => void;
  commitWallEndpoints: (
    wallId: string,
    prev: Pick<ArchitecturalWall, 'x1' | 'y1' | 'x2' | 'y2'>,
    next: Pick<ArchitecturalWall, 'x1' | 'y1' | 'x2' | 'y2'>
  ) => void;
  deleteWall: (wallId: string) => void;
  splitRoomByWall: (wallId: string) => boolean;

  // Cables
  startCableFromSwitch: (switchId: string) => void;
  addCableWaypoint: (pt: Point) => void;
  finishCableAtElement: (targetElementId: string) => void;
  cancelActiveDraft: () => void;
  autoConnectCable: (
    targetElementId: string,
    switchId: string,
    options?: {
      cableType?: CableType;
      extensionMethod?: CableExtensionMethod;
      interBuildingMeters?: number;
      interBuildingDirectionDeg?: number;
      exteriorEntryPoint?: Point;
      allowParallelLink?: boolean;
    }
  ) => void;
  updateCableWaypoints: (cableId: string, waypoints: Point[], pushUndo?: boolean) => void;
  commitCableWaypoints: (cableId: string, prevWaypoints: Point[], nextWaypoints: Point[]) => void;
  insertCableWaypoint: (cableId: string, insertIndex: number, pt: Point) => void;
  removeCableWaypoint: (cableId: string, waypointIndex: number) => void;
  setCablePresetRoute: (cableId: string, preset: 'direct' | 'hv' | 'vh') => void;
  updateCableMeta: (
    cableId: string,
    patch: Partial<
      Pick<
        CableLink,
        | 'cableType'
        | 'extensionMethod'
        | 'interBuildingMeters'
        | 'interBuildingDirectionDeg'
        | 'exteriorEntryPoint'
        | 'sourceSwitchId'
        | 'color'
        | 'labelStyle'
        | 'campusWaypoints'
      >
    >
  ) => void;
  createInterBuildingLink: (params: {
    sourceSwitchId: string;
    targetElementId: string;
    cableType?: CableType;
    extensionMethod?: CableExtensionMethod;
    interBuildingMeters?: number;
    interBuildingDirectionDeg?: number;
    exteriorEntryPoint?: Point;
    campusWaypoints?: Point[];
  }) => string | null;
  deleteCable: (cableId: string) => void;
  reverseCableDirection: (cableId: string) => boolean;

  // Elements
  addElement: (
    type: ElementType,
    x: number,
    y: number,
    initialPatch?: Partial<NetworkElement>
  ) => string;
  addFiberElement: (presetId: string, x?: number, y?: number) => string;
  applyHardwarePreset: (id: string, presetId: string) => void;
  updateElement: (id: string, patch: Partial<NetworkElement>, pushUndo?: boolean) => void;
  commitElementPosition: (id: string, prevX: number, prevY: number, newX: number, newY: number) => void;
  deleteSelected: () => void;

  // Floorplan
  setFloorplanImage: (url: string | null) => void;
  setFloorplanOpacity: (opacity: number) => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;
}

const CLOSED_ALL_MODALS = {
  isBomModalOpen: false,
  isEntityReportModalOpen: false,
  isPrintModalOpen: false,
  isFacilityModalOpen: false,
  isAdminPanelOpen: false,
  inspectedSpecTarget: null as SpecInspectionTarget | null,
  networkPointTestTarget: null as NetworkPointTestModalTarget | null,
  activeLocalModalId: null as string | null,
};

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function snapshotOf(site: SiteFloorPlan): CanvasSnapshot {
  return {
    buildingFootprint: site.buildingFootprint ? structuredClone(site.buildingFootprint) : null,
    buildingExtensions: structuredClone(site.buildingExtensions ?? []),
    rooms: structuredClone(site.rooms),
    desks: structuredClone(site.desks),
    elements: structuredClone(site.elements),
    cables: structuredClone(site.cables),
    walls: structuredClone(site.walls),
    annotations: structuredClone(site.annotations ?? []),
    buildingSymbols: structuredClone(site.buildingSymbols ?? []),
    pixelsPerMeter: site.pixelsPerMeter,
  };
}

export function floorDisplayName(floorIndex1Based: number): string {
  switch (floorIndex1Based) {
    case 1:
      return 'الدور الأرضي';
    case 2:
      return 'الدور الأول';
    case 3:
      return 'الدور الثاني';
    case 4:
      return 'الدور الثالث';
    case 5:
      return 'الدور الرابع';
    case 6:
      return 'الدور الخامس';
    default:
      return `الدور رقم ${floorIndex1Based - 1}`;
  }
}

export function buildEmptyFloor(
  floorNumber: number,
  baseSiteCode: string,
  withSampleFloorplan: boolean,
  plannedRoomsCount = 4,
  plannedDesksCount = 0,
  rooms: FloorRoom[] = [],
  desks: EmployeeDesk[] = [],
  subFacilityId?: string
): SiteFloorPlan {
  const cleanCode = (baseSiteCode.trim() || 'SITE').toUpperCase();
  const floorSuffix = floorNumber === 1 ? 'GF' : `F${floorNumber - 1}`;
  return {
    id: uid(`floor-${floorNumber}`),
    subFacilityId,
    floorNumber,
    siteCode: `${cleanCode}-${floorSuffix}`,
    name: floorDisplayName(floorNumber),
    plannedRoomsCount,
    plannedDesksCount,
    floorplanUrl: withSampleFloorplan ? '/sample-floorplan.svg' : null,
    floorplanOpacity: 0.95,
    pixelsPerMeter: 25,
    buildingFootprint:
      rooms.length > 0
        ? computeFootprintEnvelopeForRooms(rooms, 0)
        : withSampleFloorplan
          ? null
          : { ...createDefaultBuildingFootprint(30, 18, 25), autoFitToBounds: true },
    rooms,
    desks,
    elements: [],
    cables: [],
    walls: [],
  };
}

export const defaultDemoSubFacilities: SubFacility[] = [
  {
    id: 'subfac-main',
    name: 'المبنى الإداري الرئيسي',
    code: 'B1',
    floorsCount: 2,
  },
  {
    id: 'subfac-support',
    name: 'مبنى الخدمات والمساندة',
    code: 'B2',
    floorsCount: 1,
  },
];

function resolveConnectionCableType(
  activeCableType: CableType,
  source?: NetworkElement,
  target?: NetworkElement
): { cableType: CableType; color: string | null } {
  const cableType: CableType =
    activeCableType !== 'Cat6'
      ? activeCableType
      : target?.type === 'fiber' && target.cableType
        ? target.cableType
        : source?.type === 'fiber' && source.cableType
          ? source.cableType
          : activeCableType;
  const spec = getCableTypeSpec(cableType);
  return {
    cableType,
    color: spec.isFiber ? spec.defaultColor : null,
  };
}

export const defaultDemoFacility: FacilityProfile = {
  organizationName: 'شركة النخبة للحلول الهندسية',
  facilityName: 'مجمع النخبة الرئيسي',
  siteCode: 'HQ',
  facilityType: 'مقر إداري',
  facilitiesCount: 2,
  totalFloors: 3,
  city: 'الرياض',
  address: 'حي العليا — طريق الملك فهد',
  contactEngineer: 'م. عبدالله السالم',
  contactPhone: '0500000000',
  referenceNumber: 'NP-2026-01',
  notes: 'شبكة داخلية Cat6 مع تغطية Wi-Fi شاملة وتوزيع نقاط الشبكة داخل غرف المبنى.',
  creationMethod: 'autoLayout',
  createdAtIso: new Date().toISOString(),
};

export function createDemoSite(): SiteFloorPlan {
  const rackId = 'rack-mdf-1';
  const swId = 'sw-core-1';
  const jack1Id = 'jack-1';
  const jack2Id = 'jack-2';
  const ap1Id = 'ap-1';
  const ap2Id = 'ap-2';

  return {
    id: 'site-hq-ground',
    subFacilityId: 'subfac-main',
    floorNumber: 1,
    siteCode: 'B1-GF',
    name: 'الدور الأرضي',
    plannedRoomsCount: 4,
    plannedDesksCount: 0,
    floorplanUrl: '/sample-floorplan.svg',
    floorplanOpacity: 0.95,
    pixelsPerMeter: 25,
    rooms: [],
    desks: [],
    walls: [],
    elements: [
      {
        id: rackId,
        type: 'rack',
        name: 'MDF-RACK-01',
        rackCode: 'R1',
        rackMountType: 'floor_standing',
        rackUnits: 42,
        pduOutletsCount: 12,
        pduCapacityWatts: 3600,
        ...getDefaultHardwareMetadata('rack'),
        x: 1055,
        y: 165,
      },
      {
        id: swId,
        type: 'switch',
        name: 'SW-CORE-01',
        ports: 24,
        isPoe: true,
        poeBudgetWatts: 370,
        rackId,
        rackPowerSource: 'rack_pdu',
        ...getDefaultHardwareMetadata('switch', { ports: 24, isPoe: true }),
        x: 955,
        y: 205,
      },
      {
        id: jack1Id,
        type: 'wallJack',
        name: 'HQ-R1-P01',
        jackVariant: 'single',
        connectedSwitchId: swId,
        ...getDefaultHardwareMetadata('wallJack', { jackVariant: 'single' }),
        x: 540,
        y: 185,
      },
      {
        id: jack2Id,
        type: 'wallJack',
        name: 'HQ-R1-P02',
        jackVariant: 'dual',
        connectedSwitchId: swId,
        ...getDefaultHardwareMetadata('wallJack', { jackVariant: 'dual' }),
        x: 240,
        y: 240,
      },
      {
        id: ap1Id,
        type: 'wifiAp',
        name: 'AP-OPEN-01',
        powerWatts: 15,
        coverageRadiusMeters: 12,
        connectedSwitchId: swId,
        ...getDefaultHardwareMetadata('wifiAp', { powerWatts: 15 }),
        x: 380,
        y: 530,
      },
      {
        id: ap2Id,
        type: 'wifiAp',
        name: 'AP-REC-02',
        powerWatts: 30,
        coverageRadiusMeters: 14,
        connectedSwitchId: swId,
        ...getDefaultHardwareMetadata('wifiAp', { powerWatts: 30 }),
        x: 950,
        y: 505,
      },
    ],
    cables: [
      {
        id: 'cable-1',
        sourceSwitchId: swId,
        targetElementId: jack1Id,
        cableType: 'Cat6',
        waypoints: [
          { x: 955, y: 296 },
          { x: 540, y: 296 },
        ],
      },
      {
        id: 'cable-2',
        sourceSwitchId: swId,
        targetElementId: jack2Id,
        cableType: 'Cat6',
        waypoints: [
          { x: 969, y: 205 },
          { x: 969, y: 314 },
          { x: 240, y: 314 },
        ],
      },
      {
        id: 'cable-3',
        sourceSwitchId: swId,
        targetElementId: ap1Id,
        cableType: 'Cat6',
        waypoints: [
          { x: 941, y: 205 },
          { x: 941, y: 366 },
          { x: 380, y: 366 },
        ],
      },
      {
        id: 'cable-4',
        sourceSwitchId: swId,
        targetElementId: ap2Id,
        cableType: 'Cat6',
        waypoints: [
          { x: 983, y: 205 },
          { x: 983, y: 425 },
          { x: 950, y: 425 },
        ],
      },
    ],
  };
}

function updateCurrentSite(
  sites: SiteFloorPlan[],
  activeSiteId: string,
  updater: (site: SiteFloorPlan) => SiteFloorPlan
): SiteFloorPlan[] {
  return sites.map((s) => (s.id === activeSiteId ? updater(s) : s));
}

function captureCurrentBuildingSlots(
  subFacilities: readonly SubFacility[],
  sites: readonly SiteFloorPlan[]
): Map<string, BuildingSlotCoordinates> {
  const slots = new Map<string, BuildingSlotCoordinates>();
  if (subFacilities.length === 0) return slots;
  const entityGraph = buildEntityMapGraph({ subFacilities, sites });
  const mapById = new Map(
    entityGraph.buildings.map((b) => [b.subFacility.id, { x: b.x, y: b.y }])
  );

  subFacilities.forEach((sf, idx) => {
    const campusFallback = getDefaultBuildingCampusPosition(idx, subFacilities.length);
    const mapFallback = mapById.get(sf.id);
    slots.set(sf.id, {
      mapX: sf.mapX ?? mapFallback?.x,
      mapY: sf.mapY ?? mapFallback?.y,
      campusX: sf.campusX ?? campusFallback.x,
      campusY: sf.campusY ?? campusFallback.y,
    });
  });
  return slots;
}

let isHydratingFromServer = false;
let canvasSyncTimer: ReturnType<typeof setTimeout> | null = null;
let checkpointWriteTimer: ReturnType<typeof setTimeout> | null = null;
let hasDirtyCheckpoint = false;
let retrySyncTimer: ReturnType<typeof setTimeout> | null = null;
let isServerSyncInFlight = false;
let hasQueuedServerSync = false;
let pendingFullEntitySync = false;
let autoSaveRetryCount = 0;
let isNetworkStatusInFlight = false;
let lastMonitorSig = '';
let lastLatestScanSig = '';
let lastRecentScansSig = '';
let lastSavedRangesSig = '';
const lastFootprintRefs = new Map<string, BuildingFootprint>();

const isBrowserEnv =
  typeof window !== 'undefined' && typeof fetch === 'function' && !(import.meta as { vitest?: unknown }).vitest;

const FOOTPRINT_BACKUP_STORAGE_KEY = 'netplan-building-footprints-v1';
const AUTOSAVE_CHECKPOINT_STORAGE_KEY = 'netplan-autosave-checkpoint-v1';
const AUTOSAVE_CHECKPOINT_SYNC_KEY = 'netplan-autosave-checkpoint-sync-v1';

export interface AutoSaveWorkspaceCheckpoint {
  entityId: string;
  savedAtMs: number;
  syncedToServer: boolean;
  needsFullEntitySync: boolean;
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  activeSubFacilityId: string;
  sites: SiteFloorPlan[];
  activeSiteId: string;
  layers: LayerVisibility;
  snapToGrid: boolean;
}

export function readAutoSaveCheckpoint(): AutoSaveWorkspaceCheckpoint | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_CHECKPOINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AutoSaveWorkspaceCheckpoint>;
    if (
      !parsed ||
      typeof parsed.entityId !== 'string' ||
      !parsed.facility ||
      !Array.isArray(parsed.sites)
    ) {
      return null;
    }
    let syncedToServer = Boolean(parsed.syncedToServer);
    let needsFullEntitySync = Boolean(parsed.needsFullEntitySync);
    try {
      const syncRaw = window.localStorage.getItem(AUTOSAVE_CHECKPOINT_SYNC_KEY);
      if (syncRaw) {
        const syncFlag = JSON.parse(syncRaw) as {
          entityId?: string;
          savedAtMs?: number;
          syncedToServer?: boolean;
          needsFullEntitySync?: boolean;
        };
        if (
          syncFlag &&
          syncFlag.entityId === parsed.entityId &&
          (!syncFlag.savedAtMs || syncFlag.savedAtMs >= (Number(parsed.savedAtMs) || 0))
        ) {
          if (syncFlag.syncedToServer) {
            syncedToServer = true;
            needsFullEntitySync = false;
          }
        }
      }
    } catch {
      // Ignore malformed sync flag
    }
    return {
      entityId: parsed.entityId,
      savedAtMs: Number(parsed.savedAtMs) || 0,
      syncedToServer,
      needsFullEntitySync,
      facility: parsed.facility,
      subFacilities: Array.isArray(parsed.subFacilities) ? parsed.subFacilities : [],
      activeSubFacilityId: String(parsed.activeSubFacilityId || ''),
      sites: parsed.sites,
      activeSiteId: String(parsed.activeSiteId || ''),
      layers: parsed.layers ?? {
        showWifiCoverage: true,
        showCableLengths: true,
        showRoomDimensions: true,
        showWallLengths: false,
        showScaleHud: true,
        showSiteLegend: true,
        showGrid: true,
        showFloorplan: true,
        showElementLabels: false,
        showBaseFloorUnderlay: true,
      },
      snapToGrid: parsed.snapToGrid !== false,
    };
  } catch {
    return null;
  }
}

export function writeAutoSaveCheckpoint(checkpoint: AutoSaveWorkspaceCheckpoint): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(AUTOSAVE_CHECKPOINT_STORAGE_KEY, JSON.stringify(checkpoint));
    window.localStorage.setItem(
      AUTOSAVE_CHECKPOINT_SYNC_KEY,
      JSON.stringify({
        entityId: checkpoint.entityId,
        savedAtMs: checkpoint.savedAtMs,
        syncedToServer: checkpoint.syncedToServer,
        needsFullEntitySync: checkpoint.needsFullEntitySync,
      })
    );
  } catch {
    // Ignore storage quota / private browsing failures
  }
}

export function markAutoSaveCheckpointSynced(entityId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    // Lightweight ~80-byte sync marker avoids re-parsing & re-serializing multi-MB workspace JSON!
    window.localStorage.setItem(
      AUTOSAVE_CHECKPOINT_SYNC_KEY,
      JSON.stringify({
        entityId,
        savedAtMs: Date.now(),
        syncedToServer: true,
        needsFullEntitySync: false,
      })
    );
  } catch {
    // Ignore storage failures
  }
}

/**
 * Resolves the authoritative workspace when loading from SQLite after a page refresh,
 * Vite HMR update, or API server restart: if an unsynced local checkpoint exists for the
 * exact same entity (written synchronously on every action), it is restored seamlessly
 * and flagged for immediate server synchronization so ZERO user actions are ever lost.
 */
export function resolveWorkspaceWithAutoSaveCheckpoint(
  serverWorkspace: ServerWorkspacePayload,
  checkpoint: AutoSaveWorkspaceCheckpoint | null
): {
  workspace: ServerWorkspacePayload;
  recoveredFromCheckpoint: boolean;
  needsFullEntitySync: boolean;
} {
  if (
    !checkpoint ||
    checkpoint.entityId !== serverWorkspace.entityId ||
    checkpoint.syncedToServer ||
    checkpoint.sites.length === 0
  ) {
    return {
      workspace: serverWorkspace,
      recoveredFromCheckpoint: false,
      needsFullEntitySync: false,
    };
  }
  return {
    workspace: {
      entityId: serverWorkspace.entityId,
      facility: checkpoint.facility,
      subFacilities:
        checkpoint.subFacilities.length > 0
          ? checkpoint.subFacilities
          : serverWorkspace.subFacilities,
      activeSubFacilityId:
        checkpoint.activeSubFacilityId || serverWorkspace.activeSubFacilityId,
      sites: checkpoint.sites,
      activeSiteId: checkpoint.activeSiteId || serverWorkspace.activeSiteId,
      layers: checkpoint.layers,
      snapToGrid: checkpoint.snapToGrid,
    },
    recoveredFromCheckpoint: true,
    needsFullEntitySync: checkpoint.needsFullEntitySync,
  };
}

export interface FootprintBackupCache {
  footprints: Record<string, BuildingFootprint>;
  removedIds: string[];
}

function cloneFootprint(
  fp: BuildingFootprint,
  opts?: { includeOpenSpace?: boolean }
): BuildingFootprint {
  const includeOpenSpace = opts?.includeOpenSpace !== false;
  return {
    ...fp,
    ...(fp.outlinePoints
      ? { outlinePoints: fp.outlinePoints.map((pt) => ({ x: pt.x, y: pt.y })) }
      : {}),
    ...(fp.outlinePolygons
      ? {
          outlinePolygons: fp.outlinePolygons.map((poly) =>
            poly.map((pt) => ({ x: pt.x, y: pt.y }))
          ),
        }
      : {}),
    ...(fp.outlineHoles
      ? {
          outlineHoles: fp.outlineHoles.map((hole) =>
            hole.map((pt) => ({ x: pt.x, y: pt.y }))
          ),
        }
      : {}),
    ...(fp.angledFacade ? { angledFacade: { ...fp.angledFacade } } : {}),
    ...(includeOpenSpace && fp.openSpace
      ? { openSpace: { ...fp.openSpace } }
      : { openSpace: undefined }),
  };
}

/**
 * Resolves the exact footprint (area, position, custom polygon outline) and scale (`pixelsPerMeter`)
 * that a newly added floor should inherit from the other floor(s) in the same building.
 */
export function resolveInheritedFloorTemplate(
  targetSubId: string | undefined,
  sites: readonly SiteFloorPlan[],
  subFacilities: readonly SubFacility[],
  preferredSiteId?: string | null
): { buildingFootprint: BuildingFootprint; pixelsPerMeter: number } {
  const floorsInSub = sites
    .filter((s) => (targetSubId ? s.subFacilityId === targetSubId : !s.subFacilityId))
    .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));

  const orderedCandidates: SiteFloorPlan[] = [];
  const preferred = preferredSiteId
    ? floorsInSub.find((f) => f.id === preferredSiteId)
    : undefined;
  if (preferred) orderedCandidates.push(preferred);
  for (const fl of floorsInSub) {
    if (!orderedCandidates.some((c) => c.id === fl.id)) {
      orderedCandidates.push(fl);
    }
  }

  const fallbackPpm = orderedCandidates[0]?.pixelsPerMeter || 25;

  // 1. Exact explicit buildingFootprint (preserves custom width, height, x, y, and L/U/polygon outlinePoints; omits ground-only openSpace)
  for (const cand of orderedCandidates) {
    if (cand.buildingFootprint && cand.buildingFootprint.width > 0 && cand.buildingFootprint.height > 0) {
      return {
        buildingFootprint: {
          ...cloneFootprint(cand.buildingFootprint, { includeOpenSpace: false }),
          name: cand.buildingFootprint.name || 'مسطح البناء',
        },
        pixelsPerMeter: cand.pixelsPerMeter || fallbackPpm,
      };
    }
  }

  // 2. Exact structural footprint derived from drawn rooms/walls (0px extra padding => exact same area)
  for (const cand of orderedCandidates) {
    const exactStruct = resolveFloorStructuralFootprint(cand, 0);
    if (exactStruct) {
      return {
        buildingFootprint: {
          ...cloneFootprint(exactStruct, { includeOpenSpace: false }),
          name: 'مسطح البناء',
        },
        pixelsPerMeter: cand.pixelsPerMeter || fallbackPpm,
      };
    }
  }

  // 3. SubFacility exterior dimensions if defined
  const sub = targetSubId ? subFacilities.find((sf) => sf.id === targetSubId) : undefined;
  if (sub?.exteriorWidthM && sub?.exteriorDepthM) {
    return {
      buildingFootprint: createDefaultBuildingFootprint(
        sub.exteriorWidthM,
        sub.exteriorDepthM,
        fallbackPpm
      ),
      pixelsPerMeter: fallbackPpm,
    };
  }

  return {
    buildingFootprint: createDefaultBuildingFootprint(30, 18, fallbackPpm),
    pixelsPerMeter: fallbackPpm,
  };
}

export function readFootprintBackupCache(): FootprintBackupCache {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { footprints: {}, removedIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(FOOTPRINT_BACKUP_STORAGE_KEY);
    if (!raw) return { footprints: {}, removedIds: [] };
    const parsed = JSON.parse(raw) as Partial<FootprintBackupCache>;
    return {
      footprints:
        parsed && parsed.footprints && typeof parsed.footprints === 'object'
          ? parsed.footprints
          : {},
      removedIds: Array.isArray(parsed?.removedIds)
        ? parsed.removedIds.map((id) => String(id))
        : [],
    };
  } catch {
    return { footprints: {}, removedIds: [] };
  }
}

function writeFootprintBackupCache(cache: FootprintBackupCache): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(FOOTPRINT_BACKUP_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function syncSitesFootprintsToBackupCache(sites: readonly SiteFloorPlan[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  // Fast O(N) reference check: skip localStorage read/parse/stringify completely when footprints did not change!
  let anyFootprintDirty = false;
  for (const site of sites) {
    if (site.buildingFootprint && site.buildingFootprint.width > 0 && site.buildingFootprint.height > 0) {
      if (lastFootprintRefs.get(site.id) !== site.buildingFootprint) {
        anyFootprintDirty = true;
        break;
      }
    }
  }
  if (!anyFootprintDirty) return;

  const cache = readFootprintBackupCache();
  let changed = false;
  const removedSet = new Set(cache.removedIds);

  for (const site of sites) {
    if (site.buildingFootprint && site.buildingFootprint.width > 0 && site.buildingFootprint.height > 0) {
      const prev = cache.footprints[site.id];
      const nextCloned = cloneFootprint(site.buildingFootprint);
      lastFootprintRefs.set(site.id, site.buildingFootprint);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(nextCloned)) {
        cache.footprints[site.id] = nextCloned;
        changed = true;
      }
      if (removedSet.delete(site.id)) {
        changed = true;
      }
    }
  }

  if (changed) {
    cache.removedIds = Array.from(removedSet).slice(-120);
    writeFootprintBackupCache(cache);
  }
}

export function markFootprintExplicitlyRemovedInBackupCache(siteId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  lastFootprintRefs.delete(siteId);
  const cache = readFootprintBackupCache();
  delete cache.footprints[siteId];
  const removedSet = new Set(cache.removedIds);
  removedSet.add(siteId);
  cache.removedIds = Array.from(removedSet).slice(-120);
  writeFootprintBackupCache(cache);
}

/**
 * Guarantees that `buildingFootprint` (مسطح البناء) never disappears across platform updates,
 * page reloads, HMR refreshes, or legacy SQLite rows that predate `building_footprint_json`.
 * Only floors explicitly cleared by the user (`removedIds`) or using an uploaded image floorplan
 * stay without a synthetic slab.
 */
export function restoreMissingBuildingFootprints(
  sites: readonly SiteFloorPlan[],
  subFacilities: readonly SubFacility[],
  backupCache: FootprintBackupCache = readFootprintBackupCache()
): { sites: SiteFloorPlan[]; recoveredAny: boolean } {
  const removedSet = new Set(backupCache.removedIds);
  const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
  let recoveredAny = false;

  // Pass 1: Keep server footprints or restore exact cached footprints (preserving custom polygons)
  const pass1 = sites.map((site) => {
    if (site.buildingFootprint && site.buildingFootprint.width > 0 && site.buildingFootprint.height > 0) {
      return site;
    }
    if (removedSet.has(site.id)) {
      return site;
    }
    const cachedFp = backupCache.footprints[site.id];
    if (cachedFp && cachedFp.width > 0 && cachedFp.height > 0) {
      recoveredAny = true;
      return {
        ...site,
        buildingFootprint: cloneFootprint(cachedFp),
      };
    }
    return site;
  });

  // Collect best available footprint per building so sibling floors inherit exact dimensions/polygon
  const buildingFpBySubId = new Map<string, BuildingFootprint>();
  for (const site of pass1) {
    if (site.subFacilityId && site.buildingFootprint && !buildingFpBySubId.has(site.subFacilityId)) {
      buildingFpBySubId.set(site.subFacilityId, site.buildingFootprint);
    }
  }

  // Pass 2: Reconstruct missing footprints for legacy/unmigrated floors without an uploaded floorplan image
  const pass2 = pass1.map((site) => {
    if (site.buildingFootprint && site.buildingFootprint.width > 0 && site.buildingFootprint.height > 0) {
      return site;
    }
    if (removedSet.has(site.id) || site.floorplanUrl) {
      return site;
    }

    const ppm = site.pixelsPerMeter || 25;
    // 2a. Derive exact flush structural footprint (0px margin) from drawn rooms/walls if present
    const structural = resolveFloorStructuralFootprint(site, 0);
    if (structural) {
      recoveredAny = true;
      const fitted: BuildingFootprint = { ...structural, autoFitToBounds: true };
      if (site.subFacilityId && !buildingFpBySubId.has(site.subFacilityId)) {
        buildingFpBySubId.set(site.subFacilityId, fitted);
      }
      return { ...site, buildingFootprint: fitted };
    }

    // 2b. Inherit from sibling floor in the same building (without copying ground-level outdoor parking)
    const siblingFp = site.subFacilityId ? buildingFpBySubId.get(site.subFacilityId) : undefined;
    if (siblingFp) {
      recoveredAny = true;
      return {
        ...site,
        buildingFootprint: cloneFootprint(siblingFp, { includeOpenSpace: false }),
      };
    }

    // 2c. Reconstruct from SubFacility exterior dimensions if saved
    const sub = site.subFacilityId ? subById.get(site.subFacilityId) : undefined;
    if (sub?.exteriorWidthM && sub?.exteriorDepthM) {
      recoveredAny = true;
      const fp = createDefaultBuildingFootprint(sub.exteriorWidthM, sub.exteriorDepthM, ppm);
      if (site.subFacilityId) buildingFpBySubId.set(site.subFacilityId, fp);
      return { ...site, buildingFootprint: fp };
    }

    // 2d. Fallback to standard default building footprint slab (auto-fits when rooms are drawn)
    recoveredAny = true;
    return {
      ...site,
      buildingFootprint: { ...createDefaultBuildingFootprint(30, 18, ppm), autoFitToBounds: true },
    };
  });

  return { sites: pass2, recoveredAny };
}

export function userHasPermission(
  user: AuthUser | null | undefined,
  perm: PermissionCode
): boolean {
  return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(perm));
}

export const usePlannerStore = create<PlannerState>()(
  persist(
    (rawSet, get) => {
      // Keep `isPlanLocked` strictly synchronized with the currently active floor (`activeSiteId`)
      // across every floor switch, floor creation, building switch, import, or lock toggle.
      const set: typeof rawSet = (partial, replace) => {
        return rawSet((state) => {
          const nextPatch = typeof partial === 'function' ? partial(state) : partial;
          if (!nextPatch || nextPatch === state) return nextPatch;
          const patchObj = nextPatch as Partial<PlannerState>;
          const nextActiveSiteId =
            'activeSiteId' in patchObj && patchObj.activeSiteId !== undefined
              ? patchObj.activeSiteId
              : state.activeSiteId;
          const nextLockedSiteIds =
            'lockedSiteIds' in patchObj && Array.isArray(patchObj.lockedSiteIds)
              ? patchObj.lockedSiteIds
              : state.lockedSiteIds;
          const derivedIsLocked = nextLockedSiteIds.includes(nextActiveSiteId);
          const currentToolMode =
            'toolMode' in patchObj && patchObj.toolMode !== undefined
              ? patchObj.toolMode
              : state.toolMode;
          if (
            patchObj.isPlanLocked === derivedIsLocked &&
            (!derivedIsLocked || currentToolMode === 'select')
          ) {
            return nextPatch;
          }
          return {
            ...patchObj,
            isPlanLocked: derivedIsLocked,
            ...(derivedIsLocked
              ? {
                toolMode: 'select' as ToolMode,
                cableDraft: null,
                calibrationPoints: [],
                wallStartPoint: null,
              }
              : {}),
          };
        }, replace as never);
      };

      const store: PlannerState = {
        facility: defaultDemoFacility,
        subFacilities: defaultDemoSubFacilities,
        activeSubFacilityId: 'subfac-main',
        hasCompletedSetup: false,
        isFacilityModalOpen: false,
        facilityModalMode: 'create',

        sites: [
          createDemoSite(),
          buildEmptyFloor(2, 'B1', false, 4, 0, [], [], 'subfac-main'),
          buildEmptyFloor(1, 'B2', false, 4, 0, [], [], 'subfac-support'),
        ],
        activeSiteId: 'site-hq-ground',

        toolMode: 'select',
        lockedSiteIds: [],
        isPlanLocked: false,
        activeCableType: 'Cat6',
        layers: {
          showWifiCoverage: true,
          showCableLengths: true,
          showRoomDimensions: true,
          showWallLengths: false,
          showScaleHud: true,
          showSiteLegend: true,
          showGrid: true,
          showFloorplan: true,
          showElementLabels: false,
          showBaseFloorUnderlay: true,
        },
        snapToGrid: true,
        showPaletteSidebar: true,
        showPropertiesSidebar: true,

        ...EMPTY_CANVAS_SELECTION,

        cableDraft: null,
        calibrationPoints: [],
        wallStartPoint: null,

        past: [],
        future: [],
        copiedFloorSnapshot: null,
        isBomModalOpen: false,
        isEntityReportModalOpen: false,
        isPrintModalOpen: false,
        activeLocalModalId: null,
        printJobConfig: {
          scope: 'floor',
          sortMode: 'building_floor_asc',
          skipEmptyFloors: true,
          printProjection: '2d',
          includeIsometricView: false,
          isometricConfig: {
            isoScope: 'building',
            rotationDeg: 0,
            wallHeight: 36,
            wallOpacity: 0.72,
            floorGap: 0,
            cableRoutingMode: 'wall',
            showLabels: true,
            showCables: true,
          },
          includeCampusDiagram: false,
          includeEntityMap: false,
          campusPlacement: 'first',
          includeBomTable: false,
          includeEntitySummaryCover: false,
          showFloorKpiBar: true,
        },

        currentUser: null,
        authChecked: false,
        workspaceReady: !isBrowserEnv,
        bootError: null,
        authLoading: false,
        activeEntityId: null,
        isAdminPanelOpen: false,
        syncStatus: 'idle',
        syncError: null,
        lastSavedAt: null,

        activePage: 'canvas',
        campusViewMode: 'graphic25d',
        floorplanViewMode: '2d',
        deviceTypes: DEFAULT_DEVICE_TYPES,
        deviceCatalog: toDeviceCatalogEntries(),
        networkMonitor: null,
        latestNetworkScan: null,
        recentNetworkScans: [],
        savedIpRanges: [],
        networkScanLoading: false,
        inspectedSpecTarget: null,
        networkPointTestTarget: null,

        setInspectedSpecTarget: (target) =>
          set(
            target
              ? { ...CLOSED_ALL_MODALS, inspectedSpecTarget: target }
              : { inspectedSpecTarget: null }
          ),
        setNetworkPointTestTarget: (target) =>
          set(
            target
              ? { ...CLOSED_ALL_MODALS, networkPointTestTarget: target }
              : { networkPointTestTarget: null }
          ),
        setActivePage: (page) => {
          set({
            ...CLOSED_ALL_MODALS,
            activePage: page,
          });
          if (isBrowserEnv && canvasSyncTimer) {
            setTimeout(() => {
              void flushAutoSaveToServer(false);
            }, 60);
          }
        },
        setCampusViewMode: (mode) => set({ campusViewMode: mode }),
        setFloorplanViewMode: (mode) => {
          set({ floorplanViewMode: mode });
          if (isBrowserEnv && canvasSyncTimer) {
            setTimeout(() => {
              void flushAutoSaveToServer(false);
            }, 60);
          }
        },
        togglePaletteSidebar: () =>
          set((state) => ({ showPaletteSidebar: !state.showPaletteSidebar })),
        togglePropertiesSidebar: () =>
          set((state) => ({ showPropertiesSidebar: !state.showPropertiesSidebar })),
        toggleBothSidebars: () =>
          set((state) => {
            const anyOpen = state.showPaletteSidebar || state.showPropertiesSidebar;
            return {
              showPaletteSidebar: !anyOpen,
              showPropertiesSidebar: !anyOpen,
            };
          }),

        loadCatalog: async () => {
          if (!isBrowserEnv || !get().currentUser) return;
          try {
            const { types, items } = await catalogApi.getAll();
            const mergedTypes = [...DEFAULT_DEVICE_TYPES];
            for (const t of types) {
              const idx = mergedTypes.findIndex((mt) => mt.code === t.code);
              if (idx >= 0) {
                mergedTypes[idx] = t;
              } else {
                mergedTypes.push(t);
              }
            }
            const builtinItems = toDeviceCatalogEntries();
            const builtinById = new Map(builtinItems.map((bi) => [bi.id, bi]));
            const mergedItems = items.map((mi) => {
              const bi = builtinById.get(mi.id);
              if (bi?.printerSpecs?.releaseYear && !mi.printerSpecs?.releaseYear) {
                return {
                  ...mi,
                  printerSpecs: {
                    ...bi.printerSpecs,
                    ...mi.printerSpecs,
                    releaseYear: bi.printerSpecs.releaseYear,
                  },
                };
              }
              return mi;
            });
            for (const bi of builtinItems) {
              if (!mergedItems.some((mi) => mi.id === bi.id)) {
                mergedItems.push(bi);
              }
            }
            const sortedCatalog = sortCatalogEntriesChronologically(
              mergedItems.length > 0 ? mergedItems : builtinItems
            );
            set({
              deviceTypes: mergedTypes,
              deviceCatalog: sortedCatalog,
            });
          } catch {
            // Retain seeded catalog fallback
          }
        },

        addCatalogDeviceType: async (payload) => {
          const { types } = await catalogApi.createType(payload);
          set({ deviceTypes: types });
        },

        removeCatalogDeviceType: async (code) => {
          const { types } = await catalogApi.deleteType(code);
          set({ deviceTypes: types });
        },

        saveCatalogEntry: async (payload) => {
          const { items } = await catalogApi.saveItem(payload);
          set({ deviceCatalog: sortCatalogEntriesChronologically(items) });
        },

        removeCatalogEntry: async (id) => {
          const { items } = await catalogApi.deleteItem(id);
          set({ deviceCatalog: sortCatalogEntriesChronologically(items) });
        },

        addElementFromCatalog: (catalogEntryId, x = 560, y = 340, extraPatch) => {
          const state = get();
          const entry = state.deviceCatalog.find((c) => c.id === catalogEntryId);
          if (!entry) return '';
          const baseType = entry.baseElementType ?? 'switch';
          const elId = state.addElement(baseType, x, y);
          if (!elId) return '';
          state.applyHardwarePreset(elId, entry.id);

          const site = get().sites.find((s) => s.id === get().activeSiteId);
          const catalogPrefixMap: Record<string, string> = {
            'sw-aruba-48p': 'SW-ARUBA48',
            'sw-aruba-48p-nonpoe': 'SW-ARUBA48',
            'sw-hp-procurve-6200yl-24g': 'SW-6200YL',
            'sw-hp-procurve-4204vl': 'SW-4204VL',
            'sw-cisco-2960x-24ps': 'SW-2960X',
            'wallbox-faceplate-single': 'WB-FP1',
            'wallbox-faceplate-dual': 'WB-FP2',
            'faceplate-patchcord-3m': 'FP-PC',
            'wallbox-conduit-prep': 'WB-BOX',
          };
          const typePrefixMap: Record<string, string> = {
            router: 'RTR',
            voice_gateway: 'VGW',
            gpon_ont: 'ONT-GPON',
            patch_panel: 'PP',
            cable_organizer: 'CM',
            server: 'SRV',
          };
          const customPrefix = catalogPrefixMap[entry.id] ?? typePrefixMap[entry.type];
          const autoNamePatch: Partial<NetworkElement> = {};
          if (customPrefix && site && !extraPatch?.name) {
            const count = site.elements.filter((e) => e.name.startsWith(`${customPrefix}-`)).length + 1;
            autoNamePatch.name = `${customPrefix}-${String(count).padStart(2, '0')}`;
          }

          if (Object.keys(autoNamePatch).length > 0 || extraPatch) {
            state.updateElement(elId, { ...autoNamePatch, ...extraPatch }, false);
          }

          // If an explicit roomId was passed (e.g. from scan placement) and the computer/printer wasn't
          // already linked by coordinates in addElement, link it now to an available wall jack in that room.
          if (
            (baseType === 'computer' || baseType === 'printer') &&
            extraPatch?.roomId &&
            !extraPatch.connectedSwitchId
          ) {
            const latestState = get();
            const latestSite = latestState.sites.find((s) => s.id === latestState.activeSiteId);
            const placedEl = latestSite?.elements.find((e) => e.id === elId);
            if (latestSite && placedEl && !placedEl.connectedSwitchId) {
              const bestJack = findBestRoomWallJackForEndpoint(
                { id: placedEl.id, x: placedEl.x, y: placedEl.y, roomId: extraPatch.roomId },
                latestSite
              );
              if (bestJack) {
                latestState.autoConnectCable(elId, bestJack.jack.id, {
                  cableType: resolvePatchCableTypeForWallJack(
                    bestJack.jack,
                    latestSite,
                    latestState.activeCableType
                  ),
                  extensionMethod: 'direct_patch',
                });
              }
            }
          }
          return elId;
        },

        loadNetworkStatus: async (options) => {
          if (!isBrowserEnv || !get().currentUser) return;
          if (isNetworkStatusInFlight) return;
          isNetworkStatusInFlight = true;
          try {
            const knownScanId =
              options?.light ? (get().latestNetworkScan?.id ?? null) : null;
            const res = await networkApi.getStatus(
              knownScanId ? { knownScanId } : undefined
            );
            const nextMonitor = res.monitorState;
            const nextRecentScans = res.recentScans;
            const nextSavedRanges = res.savedRanges ?? [];

            const monitorSig = JSON.stringify(nextMonitor ?? null);
            const recentScansSig = nextRecentScans
              .map((s) => `${s.id}:${s.completedAt}:${s.devicesCount}`)
              .join('|');
            const savedRangesSig = JSON.stringify(nextSavedRanges);

            const patch: Partial<PlannerState> = {};
            if (monitorSig !== lastMonitorSig || !get().networkMonitor) {
              lastMonitorSig = monitorSig;
              patch.networkMonitor = nextMonitor;
            }
            if (!res.latestScanUnchanged) {
              const nextLatestScan = res.latestScan ?? null;
              const latestScanSig = nextLatestScan
                ? `${nextLatestScan.id}|${nextLatestScan.completedAt}|${nextLatestScan.devicesCount}|${nextLatestScan.devices
                    .map(
                      (d) =>
                        `${d.id}:${d.matchedElementId ?? ''}:${d.assignedBuildingId ?? ''}:${d.assignedFloorId ?? ''}:${d.assignedRoomId ?? ''}:${d.assignedLocation ?? ''}:${d.catalogEntryId ?? ''}:${d.deviceStatus ?? ''}`
                    )
                    .join(',')}`
                : 'null';
              if (latestScanSig !== lastLatestScanSig) {
                lastLatestScanSig = latestScanSig;
                patch.latestNetworkScan = nextLatestScan;
              }
            }
            if (recentScansSig !== lastRecentScansSig) {
              lastRecentScansSig = recentScansSig;
              patch.recentNetworkScans = nextRecentScans;
            }
            if (savedRangesSig !== lastSavedRangesSig) {
              lastSavedRangesSig = savedRangesSig;
              patch.savedIpRanges = nextSavedRanges;
            }

            if (Object.keys(patch).length > 0) {
              set(patch);
            }
          } catch {
            // Ignore polling hiccup
          } finally {
            isNetworkStatusInFlight = false;
          }
        },

        triggerNetworkScan: async (options = {}) => {
          set({ networkScanLoading: true });
          try {
            const ranges = options.ranges?.filter((r) => r.fromIp.trim());
            const res = await networkApi.scan({
              interfaceName: options.interfaceName,
              ranges: ranges && ranges.length > 0 ? ranges : undefined,
              scanMode: options.scanMode ?? 'fast',
              spanAllBetween: Boolean(options.spanAllBetween),
              includeOverlappingSubnets: options.includeOverlappingSubnets !== false,
              triggerType: ranges && ranges.length > 0 ? 'manual_range' : 'manual',
            });
            set({
              latestNetworkScan: res.scan,
              recentNetworkScans: res.recentScans,
            });
            await get().loadNetworkStatus();
          } finally {
            set({ networkScanLoading: false });
          }
        },

        saveIpRange: async (range) => {
          const { ranges } = await networkApi.saveRange(range);
          set({ savedIpRanges: ranges });
        },

        removeIpRange: async (id) => {
          const { ranges } = await networkApi.deleteRange(id);
          lastSavedRangesSig = '';
          set({ savedIpRanges: ranges });
        },

        deleteScannedIpRange: async (rangeKey) => {
          const cleanKey = rangeKey.trim();
          if (!cleanKey) return 0;
          const currentScan = get().latestNetworkScan;
          if (!currentScan) return 0;

          if (isBrowserEnv && get().currentUser) {
            const res = await networkApi.deleteScannedRange(currentScan.id, cleanKey);
            lastLatestScanSig = '';
            lastRecentScansSig = '';
            set({
              latestNetworkScan: res.scan,
              recentNetworkScans: res.recentScans,
            });
            return res.deletedDevicesCount;
          }

          // Local/offline fallback (used in unit tests)
          const deriveFallback = (ip: string) => {
            const parts = (ip || '').split('.');
            return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0/24` : 'نطاق غير محدد';
          };
          const remaining = currentScan.devices.filter((d) => {
            const key = (d.subnetRange || '').trim() || deriveFallback(d.ipAddress);
            return key !== cleanKey;
          });
          const deletedCount = currentScan.devices.length - remaining.length;
          const nextRanges = (currentScan.ranges ?? []).filter((r) => {
            const fromIp = (r.fromIp || '').trim();
            const toIp = (r.toIp || '').trim();
            return (
              fromIp !== cleanKey &&
              `${fromIp} - ${toIp}` !== cleanKey &&
              `${fromIp}-${toIp}` !== cleanKey
            );
          });
          const nextScan: NetworkScanSession = {
            ...currentScan,
            devices: remaining,
            devicesCount: remaining.length,
            ranges: nextRanges,
          };
          lastLatestScanSig = '';
          set({ latestNetworkScan: nextScan });
          return deletedCount;
        },

        setNetworkAutoWatch: async (enabled) => {
          const res = await networkApi.setAutoWatch(enabled);
          set((state) => ({
            networkMonitor: state.networkMonitor
              ? { ...state.networkMonitor, autoWatchEnabled: res.autoWatchEnabled }
              : null,
          }));
        },

        updateDiscoveredDevice: async (deviceId, patch) => {
          const { scan } = await networkApi.updateDeviceMapping(deviceId, patch);
          set({ latestNetworkScan: scan });
        },

        placeDiscoveredDeviceOnFloor: async (dev, opts) => {
          const state = get();
          if (state.lockedSiteIds.includes(opts.floorId)) return null;
          const floor = state.sites.find((s) => s.id === opts.floorId);
          if (!floor) return null;

          if (floor.id !== state.activeSiteId) {
            state.switchSite(floor.id);
          }

          const desk = opts.deskId
            ? (floor.desks ?? []).find((d) => d.id === opts.deskId)
            : undefined;
          const room = opts.roomId
            ? floor.rooms.find((r) => r.id === opts.roomId)
            : desk?.roomId
              ? floor.rooms.find((r) => r.id === desk.roomId)
              : undefined;
          const posX = desk
            ? Math.round(desk.x + desk.width / 2)
            : room
              ? Math.round(room.x + room.width / 2)
              : 520;
          const posY = desk
            ? Math.round(desk.y + desk.height / 2)
            : room
              ? Math.round(room.y + room.height / 2 + 12)
              : 320;
          const locationNote = (opts.locationNote ?? dev.assignedLocation ?? '').trim();

          const catalogEntry = opts.catalogEntryId
            ? state.deviceCatalog.find((c) => c.id === opts.catalogEntryId)
            : matchDiscoveredDeviceToCatalog(dev, state.deviceCatalog).entry ?? undefined;

          const inferredBaseType: ElementType =
            dev.isGateway
              ? 'switch'
              : dev.deviceCategory === 'computer'
                ? 'computer'
                : dev.deviceCategory === 'printer'
                  ? 'printer'
                  : dev.deviceCategory === 'wifiAp'
                    ? 'wifiAp'
                    : dev.deviceCategory === 'server'
                      ? 'server'
                      : dev.deviceCategory === 'switch' || dev.deviceCategory === 'router'
                        ? 'switch'
                        : 'wallJack';

          const baseType: ElementType = catalogEntry?.baseElementType ?? inferredBaseType;
          const prefix =
            baseType === 'computer'
              ? 'PC'
              : baseType === 'printer'
                ? 'PRT'
                : baseType === 'server'
                  ? 'SRV'
                  : dev.isGateway
                    ? 'GW'
                    : 'NET';
          const label = dev.hostname || `${prefix}-${dev.ipAddress.split('.').pop()}`;

          const elId = catalogEntry
            ? get().addElementFromCatalog(catalogEntry.id, posX, posY, {
              name: label,
              serialOrMac: dev.macAddress,
              ipAddress: dev.ipAddress,
              ...(room ? { roomId: room.id } : {}),
            })
            : get().addElement(baseType, posX, posY);

          if (catalogEntry && elId && ((dev.detectedOs && baseType === 'computer') || locationNote)) {
            const baseSpecs = catalogEntry.specsSummary || '';
            get().updateElement(
              elId,
              {
                ...(dev.detectedOs && baseType === 'computer'
                  ? {
                    computerSpecs: {
                      ...(catalogEntry.computerSpecs ?? {}),
                      os: dev.detectedOs,
                    },
                  }
                  : {}),
                ...(locationNote
                  ? {
                    specsSummary: baseSpecs
                      ? `${baseSpecs} • الموقع: ${locationNote}`
                      : `الموقع: ${locationNote}`,
                  }
                  : {}),
              },
              false
            );
          }

          if (!catalogEntry && elId) {
            const detectedSummary = [
              locationNote ? `الموقع: ${locationNote}` : '',
              dev.detectedOs ? `نظام التشغيل: ${dev.detectedOs}` : '',
              dev.detectedDetails || '',
            ]
              .filter(Boolean)
              .join(' • ');
            get().updateElement(
              elId,
              {
                name: label,
                manufacturer: dev.vendor || dev.recognizedManufacturer || undefined,
                modelName: dev.hardwareModel || dev.recognizedModel || undefined,
                specsSummary: detectedSummary || undefined,
                ...(baseType === 'computer' && dev.detectedOs
                  ? { computerSpecs: { os: dev.detectedOs } }
                  : {}),
                serialOrMac: dev.macAddress,
                ipAddress: dev.ipAddress,
                ...(room ? { roomId: room.id } : {}),
              },
              false
            );
          }

          if (elId) {
            try {
              await get().updateDiscoveredDevice(dev.id, {
                ...(opts.catalogEntryId !== undefined ? { catalogEntryId: opts.catalogEntryId } : {}),
                matchedElementId: elId,
                assignedBuildingId: opts.buildingId ?? floor.subFacilityId ?? null,
                assignedFloorId: floor.id,
                assignedRoomId: room?.id ?? null,
                assignedDeskId: desk?.id ?? null,
                ...(locationNote ? { assignedLocation: locationNote } : {}),
              });
            } catch {
              // Allow placing discovered device cleanly in offline/local mode
            }
          }

          return elId || null;
        },

        saveNetworkPointDefinition: async (payload) => {
          const state = get();
          const targetSite = state.sites.find((s) => s.id === payload.targetSiteId);
          if (!targetSite) return null;
          if (state.lockedSiteIds.includes(targetSite.id)) return null;

          // Locate existing wallJack if updating
          let sourceSite: SiteFloorPlan | undefined;
          let existingEl: NetworkElement | undefined;
          if (payload.elementId) {
            if (payload.sourceSiteId) {
              const s = state.sites.find((st) => st.id === payload.sourceSiteId);
              const found = s?.elements.find((e) => e.id === payload.elementId);
              if (s && found) {
                sourceSite = s;
                existingEl = found;
              }
            }
            if (!existingEl) {
              for (const s of state.sites) {
                const found = s.elements.find((e) => e.id === payload.elementId);
                if (found) {
                  sourceSite = s;
                  existingEl = found;
                  break;
                }
              }
            }
          }

          if (sourceSite && sourceSite.id !== targetSite.id && state.lockedSiteIds.includes(sourceSite.id)) {
            return null;
          }

          const cleanNumber = normalizePointNumber(payload.pointNumber);
          const rackCode = resolvePointRackCode(
            targetSite,
            state.sites,
            payload.connectedSwitchId ?? existingEl?.connectedSwitchId
          );
          const cleanCode =
            (payload.pointCode || '').trim() ||
            formatJackLabel(targetSite.siteCode, rackCode, parseInt(cleanNumber, 10) || 1);
          const cleanLocation = (payload.pointLocation || '').trim() || undefined;
          const cleanPatchPanel = (payload.patchPanelPort || '').trim() || undefined;
          const cleanSwitchPort = (payload.switchPort || '').trim() || undefined;
          const cleanVlan = (payload.vlanId || '').trim() || undefined;
          const cleanIp = (payload.ipAddress || '').trim() || undefined;
          const cleanMac = (payload.serialOrMac || '').trim() || undefined;
          const nextRoomId = payload.roomId || undefined;
          const nextDeskId = payload.deskId || undefined;
          const nextSwitchId =
            payload.connectedSwitchId !== undefined
              ? payload.connectedSwitchId || undefined
              : existingEl?.connectedSwitchId;

          const created = !existingEl;
          const savedElementId = existingEl?.id ?? uid('el');
          const relocatingFloor = Boolean(existingEl && sourceSite && sourceSite.id !== targetSite.id);

          // Determine coordinates: preserve existing coords on same floor unless explicitly moved to a different room
          let nextX: number;
          let nextY: number;
          if (existingEl && !relocatingFloor) {
            const roomChanged = Boolean(nextRoomId && nextRoomId !== existingEl.roomId);
            if (roomChanged) {
              const targetRoom = targetSite.rooms.find((r) => r.id === nextRoomId);
              const alreadyInside =
                targetRoom &&
                existingEl.x >= targetRoom.x &&
                existingEl.x <= targetRoom.x + targetRoom.width &&
                existingEl.y >= targetRoom.y &&
                existingEl.y <= targetRoom.y + targetRoom.height;
              if (alreadyInside) {
                nextX = existingEl.x;
                nextY = existingEl.y;
              } else {
                const pt = computeNewWallJackCoordinatesInFloor(targetSite, nextRoomId, nextDeskId);
                nextX = pt.x;
                nextY = pt.y;
              }
            } else {
              nextX = existingEl.x;
              nextY = existingEl.y;
            }
          } else {
            const pt = computeNewWallJackCoordinatesInFloor(targetSite, nextRoomId, nextDeskId);
            nextX = pt.x;
            nextY = pt.y;
          }

          const updatedElement: NetworkElement = existingEl
            ? {
                ...existingEl,
                name: cleanCode,
                x: nextX,
                y: nextY,
                roomId: nextRoomId,
                assignedDeskId: nextDeskId,
                jackVariant: payload.jackVariant,
                pointNumber: cleanNumber,
                pointCode: cleanCode,
                pointCodeFormat: payload.pointCodeFormat,
                pointLocation: cleanLocation,
                patchPanelPort: cleanPatchPanel,
                switchPort: cleanSwitchPort,
                vlanId: cleanVlan,
                connectedSwitchId: nextSwitchId,
                ipAddress: cleanIp ?? existingEl.ipAddress,
                serialOrMac: cleanMac ?? existingEl.serialOrMac,
                linkedDiscoveredDeviceId:
                  payload.linkedDiscoveredDeviceId !== undefined
                    ? payload.linkedDiscoveredDeviceId || undefined
                    : existingEl.linkedDiscoveredDeviceId,
                pointTest:
                  payload.pointTest !== undefined
                    ? payload.pointTest ?? undefined
                    : existingEl.pointTest,
                labelStyle: {
                  ...(existingEl.labelStyle ?? {}),
                  visible: true,
                },
              }
            : {
                id: savedElementId,
                type: 'wallJack',
                name: cleanCode,
                x: nextX,
                y: nextY,
                roomId: nextRoomId,
                assignedDeskId: nextDeskId,
                jackVariant: payload.jackVariant,
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('wallJack', { jackVariant: payload.jackVariant }),
                pointNumber: cleanNumber,
                pointCode: cleanCode,
                pointCodeFormat: payload.pointCodeFormat,
                pointLocation: cleanLocation,
                patchPanelPort: cleanPatchPanel,
                switchPort: cleanSwitchPort,
                vlanId: cleanVlan,
                connectedSwitchId: nextSwitchId,
                ipAddress: cleanIp,
                serialOrMac: cleanMac,
                linkedDiscoveredDeviceId: payload.linkedDiscoveredDeviceId || undefined,
                pointTest: payload.pointTest ?? undefined,
                labelStyle: { visible: true },
              };

          const shouldRecordUndo = targetSite.id === state.activeSiteId;
          const undoSnapshot = shouldRecordUndo ? snapshotOf(targetSite) : null;

          set((prev) => {
            const nextSites = prev.sites.map((site) => {
              if (relocatingFloor && sourceSite && site.id === sourceSite.id) {
                return {
                  ...site,
                  elements: site.elements.filter((e) => e.id !== savedElementId),
                  cables: site.cables.filter(
                    (c) => c.targetElementId !== savedElementId && c.sourceSwitchId !== savedElementId
                  ),
                };
              }
              if (site.id !== targetSite.id) return site;

              const nextElements =
                existingEl && !relocatingFloor
                  ? site.elements.map((e) => (e.id === savedElementId ? updatedElement : e))
                  : [...site.elements, updatedElement];

              let nextCables = site.cables;
              if (payload.autoConnectCable && nextSwitchId) {
                const alreadyLinked = site.cables.some(
                  (c) =>
                    (c.sourceSwitchId === nextSwitchId && c.targetElementId === savedElementId) ||
                    (c.sourceSwitchId === savedElementId && c.targetElementId === nextSwitchId)
                );
                if (!alreadyLinked) {
                  const switchResolved = resolveBuildingElement(nextSwitchId, site, prev.sites);
                  const isCrossBuilding = Boolean(switchResolved?.isCrossBuilding);
                  const isCrossFloor = Boolean(switchResolved?.isCrossFloor);
                  const exteriorMeta =
                    isCrossBuilding && switchResolved
                      ? computeCrossBuildingExteriorAnchor({
                          currentSite: site,
                          sourceFloor: switchResolved.floor,
                          targetPoint: { x: updatedElement.x, y: updatedElement.y },
                          subFacilities: prev.subFacilities,
                        })
                      : null;
                  const anchorPt =
                    isCrossBuilding && exteriorMeta
                      ? exteriorMeta.point
                      : isCrossFloor && switchResolved
                      ? findFloorRiserPoint(
                          site,
                          { x: switchResolved.element.x, y: switchResolved.element.y },
                          switchResolved.floor,
                          { x: updatedElement.x, y: updatedElement.y }
                        ).point
                      : switchResolved
                      ? { x: switchResolved.element.x, y: switchResolved.element.y }
                      : null;
                  const resolvedType = resolveConnectionCableType(
                    prev.activeCableType,
                    switchResolved?.element,
                    updatedElement
                  );
                  const extMethod = resolveDefaultExtensionMethod(
                    resolvedType.cableType,
                    isCrossBuilding,
                    isCrossFloor
                  );
                  const cleanedPrevCables = site.cables.filter(
                    (c) => c.targetElementId !== savedElementId
                  );
                  const newCable: CableLink = {
                    id: uid('cab'),
                    sourceSwitchId: nextSwitchId,
                    targetElementId: savedElementId,
                    waypoints: anchorPt ? [{ x: anchorPt.x, y: updatedElement.y }] : [],
                    cableType: resolvedType.cableType,
                    extensionMethod: extMethod,
                    ...(isCrossBuilding && exteriorMeta
                      ? {
                          interBuildingMeters:
                            exteriorMeta.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS,
                          interBuildingDirectionDeg: exteriorMeta.directionDeg,
                          exteriorEntryPoint: exteriorMeta.point,
                        }
                      : {}),
                    color: resolvedType.color ?? pickNextCableColor(cleanedPrevCables),
                  };
                  nextCables = [...cleanedPrevCables, newCable];
                }
              }

              return {
                ...site,
                elements: nextElements,
                cables: nextCables,
              };
            });

            return {
              sites: nextSites,
              ...(undoSnapshot
                ? { past: [...prev.past.slice(-29), undoSnapshot], future: [] }
                : {}),
              ...(targetSite.id === prev.activeSiteId
                ? {
                    selectedElementId: savedElementId,
                    selectedElementIds: [savedElementId],
                    selectedRoomId: null,
                    selectedRoomIds: [],
                    selectedDeskId: null,
                    selectedDeskIds: [],
                    selectedCableId: null,
                    selectedWallId: null,
                    selectedAnnotationId: null,
                    selectedAnnotationIds: [],
                    selectedBuildingSymbolId: null,
                    selectedBuildingSymbolIds: [],
                  }
                : {}),
            };
          });

          // Synchronize linked discovered device (when defined from Network Testing)
          if (payload.linkedDiscoveredDeviceId) {
            const scan = get().latestNetworkScan;
            const dev = scan?.devices.find((d) => d.id === payload.linkedDiscoveredDeviceId);
            const locText = [
              `نقطة ${cleanCode}`,
              cleanLocation,
            ]
              .filter(Boolean)
              .join(' • ');
            const testSummary = payload.pointTest
              ? `اختبار النقطة (${NETWORK_POINT_TEST_STATUS_LABELS[payload.pointTest.status]})`
              : '';
            const notesCombined = [
              `الترميز: ${cleanCode} (#${cleanNumber})`,
              cleanPatchPanel ? `PP: ${cleanPatchPanel}` : '',
              cleanSwitchPort ? `Port: ${cleanSwitchPort}` : '',
              testSummary,
              payload.pointTest?.notes || '',
            ]
              .filter(Boolean)
              .join(' • ');

            const patchPayload = {
              ...(dev && !dev.matchedElementId ? { matchedElementId: savedElementId } : {}),
              assignedBuildingId: payload.buildingId ?? targetSite.subFacilityId ?? null,
              assignedFloorId: targetSite.id,
              assignedRoomId: nextRoomId ?? null,
              assignedDeskId: nextDeskId ?? null,
              assignedLocation: locText,
              notes: notesCombined,
            };

            try {
              await get().updateDiscoveredDevice(payload.linkedDiscoveredDeviceId, patchPayload);
            } catch {
              // Keep local scan state synced cleanly even in offline/test mode
              set((prev) => {
                if (!prev.latestNetworkScan) return {};
                return {
                  latestNetworkScan: {
                    ...prev.latestNetworkScan,
                    devices: prev.latestNetworkScan.devices.map((d) =>
                      d.id === payload.linkedDiscoveredDeviceId ? { ...d, ...patchPayload } : d
                    ),
                  },
                };
              });
            }
          }

          return {
            elementId: savedElementId,
            siteId: targetSite.id,
            pointCode: cleanCode,
            pointNumber: cleanNumber,
            created,
          };
        },

        setAdminPanelOpen: (open) =>
          set(
            open
              ? { ...CLOSED_ALL_MODALS, isAdminPanelOpen: true }
              : { isAdminPanelOpen: false }
          ),

        loadWorkspaceSnapshot: (workspace) => {
          let recoveredAnyFootprint = false;
          let recoveredFromCheckpoint = false;
          let checkpointNeedsFullSync = false;
          isHydratingFromServer = true;
          try {
            if (!workspace) {
              set({
                activeEntityId: null,
                hasCompletedSetup: false,
                workspaceReady: true,
                bootError: null,
                sites: [createDemoSite()],
                activeSiteId: 'site-hq-ground',
                past: [],
                future: [],
                syncStatus: 'idle',
                syncError: null,
              });
              return;
            }
            const checkpointResolved = resolveWorkspaceWithAutoSaveCheckpoint(
              workspace,
              readAutoSaveCheckpoint()
            );
            const effectiveWorkspace = checkpointResolved.workspace;
            recoveredFromCheckpoint = checkpointResolved.recoveredFromCheckpoint;
            checkpointNeedsFullSync = checkpointResolved.needsFullEntitySync;

            const loadedSubFacilities =
              effectiveWorkspace.subFacilities.length > 0
                ? effectiveWorkspace.subFacilities
                : defaultDemoSubFacilities;
            const restored =
              effectiveWorkspace.sites.length > 0
                ? restoreMissingBuildingFootprints(effectiveWorkspace.sites, loadedSubFacilities)
                : { sites: [createDemoSite()], recoveredAny: false };
            recoveredAnyFootprint = restored.recoveredAny;
            // Keep every room & component strictly pinned at the exact coordinates where the user placed it
            const alignedSites = restored.sites;
            syncSitesFootprintsToBackupCache(alignedSites);

            const validIds = new Set(alignedSites.map((s) => s.id));
            const mergedLockedIds = Array.from(
              new Set([
                ...get().lockedSiteIds.filter((id) => validIds.has(id)),
                ...alignedSites.filter((s) => s.isLocked).map((s) => s.id),
              ])
            );
            const nextActiveId = effectiveWorkspace.activeSiteId || alignedSites[0]?.id || '';

            set({
              activeEntityId: effectiveWorkspace.entityId,
              facility: effectiveWorkspace.facility,
              subFacilities: loadedSubFacilities,
              activeSubFacilityId:
                effectiveWorkspace.activeSubFacilityId ||
                effectiveWorkspace.subFacilities[0]?.id ||
                '',
              sites: alignedSites.map((s) =>
                mergedLockedIds.includes(s.id) ? { ...s, isLocked: true } : s
              ),
              activeSiteId: nextActiveId,
              lockedSiteIds: mergedLockedIds,
              layers: {
                ...effectiveWorkspace.layers,
                showRoomDimensions: effectiveWorkspace.layers?.showRoomDimensions ?? true,
                showWallLengths: effectiveWorkspace.layers?.showWallLengths ?? false,
                showScaleHud: effectiveWorkspace.layers?.showScaleHud ?? true,
                showSiteLegend: effectiveWorkspace.layers?.showSiteLegend ?? true,
              },
              snapToGrid: effectiveWorkspace.snapToGrid,
              hasCompletedSetup: true,
              workspaceReady: true,
              bootError: null,
              isFacilityModalOpen: false,
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedRoomId: null,
              selectedDeskId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
              past: [],
              future: [],
              copiedFloorSnapshot: null,
              syncStatus: recoveredFromCheckpoint ? 'saving' : 'saved',
              syncError: null,
              lastSavedAt: new Date().toISOString(),
            });
          } finally {
            isHydratingFromServer = false;
          }
          if ((recoveredAnyFootprint || recoveredFromCheckpoint) && isBrowserEnv) {
            if (checkpointNeedsFullSync) {
              pendingFullEntitySync = true;
            }
            void get().flushAutoSaveNow();
          }
        },

        initializeSession: async () => {
          if (!isBrowserEnv) {
            set({ authChecked: true, workspaceReady: true, bootError: null });
            return;
          }
          set({ authLoading: true, bootError: null });
          let authedUser: AuthUser | null = null;
          try {
            const { user } = await authApi.me();
            authedUser = user;
          } catch {
            set({ currentUser: null, authChecked: true, workspaceReady: false, authLoading: false });
            return;
          }

          // Keep `workspaceReady: false` until active workspace arrives so FacilitySetupModal NEVER flashes or freezes during boot!
          set({ currentUser: authedUser, authChecked: true, workspaceReady: false });

          try {
            // Load ONLY the active workspace first (fast ~8ms SQLite read) — NEVER block boot on network/status or catalog!
            const { workspace } = await workspaceApi.getActive();
            get().loadWorkspaceSnapshot(workspace);
            set({ workspaceReady: true, bootError: null });
            // Hydrate device catalog & network scan asynchronously in the background after UI is interactive
            void Promise.allSettled([get().loadCatalog(), get().loadNetworkStatus()]);
          } catch (err) {
            set({
              workspaceReady: false,
              bootError:
                err instanceof Error
                  ? err.message
                  : 'تعذر تحميل بيانات الكيان من الخادم — اضغط إعادة المحاولة',
            });
          } finally {
            set({ authLoading: false });
          }
        },

        loginUser: async (username, password) => {
          set({ authLoading: true, bootError: null });
          try {
            const { user } = await authApi.login(username, password);
            set({
              currentUser: user,
              authChecked: true,
              workspaceReady: false,
              activePage: 'canvas',
            });
            const { workspace } = await workspaceApi.getActive();
            get().loadWorkspaceSnapshot(workspace);
            set({ workspaceReady: true, bootError: null });
            void Promise.allSettled([get().loadCatalog(), get().loadNetworkStatus()]);
          } finally {
            set({ authLoading: false });
          }
        },

        registerUser: async (username, fullName, password) => {
          set({ authLoading: true, bootError: null });
          try {
            const { user } = await authApi.register(username, fullName, password);
            set({
              currentUser: user,
              authChecked: true,
              workspaceReady: false,
              activePage: 'canvas',
            });
            const { workspace } = await workspaceApi.getActive();
            get().loadWorkspaceSnapshot(workspace);
            set({ workspaceReady: true, bootError: null });
            void Promise.allSettled([get().loadCatalog(), get().loadNetworkStatus()]);
          } finally {
            set({ authLoading: false });
          }
        },

        logoutUser: async () => {
          // Flush any pending/unsynced edits (e.g. a freshly dropped staircase or building accessory)
          // to SQLite BEFORE ending the session so exiting never loses or reverts recent placements.
          const latestBeforeLogout = get();
          const cp = readAutoSaveCheckpoint();
          const hasPendingUnsynced =
            Boolean(canvasSyncTimer) ||
            Boolean(cp && !cp.syncedToServer && cp.entityId === latestBeforeLogout.activeEntityId);
          if (isBrowserEnv && hasPendingUnsynced && latestBeforeLogout.currentUser) {
            try {
              await flushAutoSaveToServer(false);
            } catch {
              // Local checkpoint remains intact if offline
            }
          }
          if (canvasSyncTimer) {
            clearTimeout(canvasSyncTimer);
            canvasSyncTimer = null;
          }
          try {
            await authApi.logout();
          } catch {
            // Ignore logout network failure
          }
          set({
            currentUser: null,
            workspaceReady: false,
            bootError: null,
            isAdminPanelOpen: false,
            isFacilityModalOpen: false,
            isBomModalOpen: false,
            isEntityReportModalOpen: false,
            syncStatus: 'idle',
          });
        },

        refreshCurrentUser: async () => {
          if (!isBrowserEnv || !get().currentUser) return;
          try {
            const { user } = await authApi.me();
            set({ currentUser: user });
          } catch {
            set({ currentUser: null });
          }
        },

        persistEntityToDb: async (mode) => {
          const state = get();
          if (!isBrowserEnv || !state.currentUser) return;
          if (canvasSyncTimer) {
            clearTimeout(canvasSyncTimer);
            canvasSyncTimer = null;
          }
          if (retrySyncTimer) {
            clearTimeout(retrySyncTimer);
            retrySyncTimer = null;
          }
          if (mode === 'update' && state.activeEntityId) {
            writeAutoSaveCheckpoint({
              entityId: state.activeEntityId,
              savedAtMs: Date.now(),
              syncedToServer: false,
              needsFullEntitySync: true,
              facility: state.facility,
              subFacilities: state.subFacilities,
              activeSubFacilityId: state.activeSubFacilityId,
              sites: state.sites,
              activeSiteId: state.activeSiteId,
              layers: state.layers,
              snapToGrid: state.snapToGrid,
            });
          }
          set({ syncStatus: 'saving', syncError: null });
          isServerSyncInFlight = true;
          try {
            const payload = {
              entityId: mode === 'update' ? state.activeEntityId ?? undefined : undefined,
              facility: state.facility,
              subFacilities: state.subFacilities,
              activeSubFacilityId: state.activeSubFacilityId,
              sites: state.sites,
              activeSiteId: state.activeSiteId,
              layers: state.layers,
              snapToGrid: state.snapToGrid,
            };
            const { workspace } =
              mode === 'create'
                ? await workspaceApi.createEntity(payload)
                : state.activeEntityId
                  ? await workspaceApi.updateActiveEntity(payload)
                  : await workspaceApi.createEntity(payload);

            pendingFullEntitySync = false;
            autoSaveRetryCount = 0;
            markAutoSaveCheckpointSynced(workspace.entityId);
            set({
              activeEntityId: workspace.entityId,
              syncStatus: 'saved',
              syncError: null,
              lastSavedAt: new Date().toISOString(),
            });
          } catch (err) {
            pendingFullEntitySync = true;
            set({
              syncStatus: 'error',
              syncError: err instanceof Error ? err.message : 'فشل الحفظ في قاعدة البيانات',
            });
            scheduleAutoSaveRetry();
          } finally {
            isServerSyncInFlight = false;
            if (hasQueuedServerSync) {
              hasQueuedServerSync = false;
              void get().flushAutoSaveNow();
            }
          }
        },

        flushAutoSaveNow: async () => {
          await flushAutoSaveToServer(false);
        },

        setBomModalOpen: (open) =>
          set(
            open
              ? { ...CLOSED_ALL_MODALS, isBomModalOpen: true }
              : { isBomModalOpen: false }
          ),

        setEntityReportModalOpen: (open) =>
          set(
            open
              ? { ...CLOSED_ALL_MODALS, isEntityReportModalOpen: true }
              : { isEntityReportModalOpen: false }
          ),

        setPrintModalOpen: (open, initialPatch) =>
          set((state) => ({
            ...(open ? CLOSED_ALL_MODALS : {}),
            isPrintModalOpen: open,
            printJobConfig: initialPatch
              ? { ...state.printJobConfig, ...initialPatch }
              : state.printJobConfig,
          })),

        setPrintJobConfig: (patch) =>
          set((state) => ({
            printJobConfig: { ...state.printJobConfig, ...patch },
          })),

        openFacilityModal: (mode) =>
          set({
            ...CLOSED_ALL_MODALS,
            isFacilityModalOpen: true,
            facilityModalMode: mode,
          }),

        closeFacilityModal: () =>
          set((state) => ({
            isFacilityModalOpen: false,
            hasCompletedSetup: state.hasCompletedSetup || state.sites.length > 0,
          })),

        setActiveLocalModal: (id, expectedCurrentId) =>
          set((state) => {
            if (id) {
              return {
                ...CLOSED_ALL_MODALS,
                activeLocalModalId: id,
              };
            }
            if (expectedCurrentId && state.activeLocalModalId !== expectedCurrentId) {
              return state;
            }
            return { activeLocalModalId: null };
          }),

        closeAllModals: () =>
          set((state) => ({
            ...CLOSED_ALL_MODALS,
            hasCompletedSetup: state.hasCompletedSetup || state.sites.length > 0,
          })),

        registerFacilityAndStart: (input) => {
          const cleanEntityCode = (input.siteCode.trim() || 'SITE').toUpperCase();
          const isBlankMode = input.creationMethod === 'blank';

          const subFacilityPlans: SubFacilityPlanInput[] =
            input.subFacilities && input.subFacilities.length > 0
              ? input.subFacilities
              : [
                {
                  name: input.facilityName.trim() || 'المرفق الرئيسي 1',
                  code: 'B1',
                  floorsCount: Math.max(1, Math.min(50, Math.round(input.totalFloors || 1))),
                  floorPlans: input.floorPlans ?? [],
                },
              ];

          const createdSubFacilities: SubFacility[] = [];
          const generatedFloors: SiteFloorPlan[] = [];

          subFacilityPlans.forEach((subInput, subIdx) => {
            const subId = uid(`sub-${subIdx + 1}`);
            const subFloorCount = Math.max(1, Math.min(50, Math.round(subInput.floorsCount || 1)));
            const subCode = (subInput.code.trim() || `B${subIdx + 1}`).toUpperCase();
            const codePrefix =
              subFacilityPlans.length === 1 ? cleanEntityCode : `${cleanEntityCode}-${subCode}`;

            createdSubFacilities.push({
              id: subId,
              name: subInput.name.trim() || `المرفق ${subIdx + 1}`,
              code: subCode,
              floorsCount: subFloorCount,
            });

            for (let f = 1; f <= subFloorCount; f += 1) {
              const plan = subInput.floorPlans.find((p) => p.floorNumber === f);
              const plannedRooms = plan?.roomsCount ?? 3;
              const plannedDesks = plan?.desksCount ?? 6;

              if (isBlankMode) {
                generatedFloors.push(
                  buildEmptyFloor(
                    f,
                    codePrefix,
                    false,
                    plannedRooms,
                    plannedDesks,
                    [],
                    [],
                    subId
                  )
                );
              } else {
                const { rooms, desks } = buildAutoRoomLayout(plannedRooms, plannedDesks, uid, {
                  includeCorridor: Boolean(input.includeCorridorOnFloors),
                });
                const useSampleBg =
                  subIdx === 0 &&
                  f === 1 &&
                  input.includeSampleFloorplanOnFirstFloor &&
                  rooms.length === 0;
                generatedFloors.push(
                  buildEmptyFloor(
                    f,
                    codePrefix,
                    useSampleBg,
                    plannedRooms,
                    plannedDesks,
                    rooms,
                    desks,
                    subId
                  )
                );
              }
            }
          });

          const newFacility: FacilityProfile = {
            organizationName: input.organizationName.trim() || 'جهة غير مسماة',
            facilityName: input.facilityName.trim() || 'الكيان الرئيسي',
            siteCode: cleanEntityCode,
            facilityType: input.facilityType,
            facilitiesCount: createdSubFacilities.length,
            totalFloors: generatedFloors.length,
            city: input.city.trim(),
            address: input.address.trim(),
            contactEngineer: input.contactEngineer.trim(),
            contactPhone: input.contactPhone.trim(),
            referenceNumber: input.referenceNumber.trim(),
            notes: input.notes.trim(),
            creationMethod: input.creationMethod,
            createdAtIso: new Date().toISOString(),
          };

          set({
            facility: newFacility,
            subFacilities: createdSubFacilities,
            activeSubFacilityId: createdSubFacilities[0].id,
            hasCompletedSetup: true,
            isFacilityModalOpen: false,
            sites: generatedFloors,
            activeSiteId: generatedFloors[0].id,
            toolMode: isBlankMode ? 'drawRoom' : 'select',
            selectedElementId: null,
            selectedCableId: null,
            selectedWallId: null,
            selectedRoomId: null,
            selectedDeskId: null,
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
            past: [],
            future: [],
          });

          void get().persistEntityToDb('create');
        },

        updateFacility: (patch, subFacilitiesInput) => {
          set((state) => {
            const updatedFacility: FacilityProfile = {
              ...state.facility,
              ...patch,
            };

            let nextSubFacilities = state.subFacilities;
            let updatedSites = [...state.sites];

            if (subFacilitiesInput && subFacilitiesInput.length > 0) {
              const rebuiltSubs: SubFacility[] = [];
              const keptSiteIds = new Set<string>();

              subFacilitiesInput.forEach((subDraft, idx) => {
                const existingSub = subDraft.id
                  ? state.subFacilities.find((s) => s.id === subDraft.id)
                  : undefined;
                const subId = existingSub?.id ?? uid(`sub-${idx + 1}`);
                const subCode = (subDraft.code.trim() || `B${idx + 1}`).toUpperCase();
                const desiredSubFloors = Math.max(1, Math.min(50, Math.round(subDraft.floorsCount || 1)));

                const existingFloors = updatedSites
                  .filter((s) => s.subFacilityId === subId)
                  .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
                const subSites: SiteFloorPlan[] = [...existingFloors];
                if (desiredSubFloors > subSites.length) {
                  const prefix =
                    subFacilitiesInput.length === 1
                      ? updatedFacility.siteCode
                      : `${updatedFacility.siteCode}-${subCode}`;
                  const inherited = resolveInheritedFloorTemplate(
                    subId,
                    subSites,
                    state.subFacilities,
                    state.activeSiteId
                  );
                  for (let f = subSites.length + 1; f <= desiredSubFloors; f += 1) {
                    const fresh = buildEmptyFloor(f, prefix, false, 3, 6, [], [], subId);
                    subSites.push({
                      ...fresh,
                      pixelsPerMeter: inherited.pixelsPerMeter,
                      buildingFootprint: cloneFootprint(inherited.buildingFootprint),
                    });
                  }
                } else if (desiredSubFloors < subSites.length) {
                  // Trim excess upper floors when user reduces floorsCount (e.g., added a floor by mistake)
                  subSites.splice(desiredSubFloors);
                }

                const normalizedSubSites = subSites.map((s, fIdx) => ({
                  ...s,
                  floorNumber: fIdx + 1,
                }));
                const normalizedById = new Map(normalizedSubSites.map((s) => [s.id, s]));

                normalizedSubSites.forEach((s) => keptSiteIds.add(s.id));
                if (!existingSub) {
                  updatedSites.push(...normalizedSubSites);
                } else {
                  updatedSites = updatedSites.map((s) => normalizedById.get(s.id) ?? s);
                  if (normalizedSubSites.length > existingFloors.length) {
                    updatedSites.push(...normalizedSubSites.slice(existingFloors.length));
                  }
                }

                rebuiltSubs.push({
                  ...(existingSub ?? {}),
                  id: subId,
                  name: subDraft.name.trim() || `المرفق ${idx + 1}`,
                  code: subCode,
                  floorsCount: normalizedSubSites.length,
                });
              });

              const removedElementIds = new Set(
                updatedSites
                  .filter((s) => s.subFacilityId && !keptSiteIds.has(s.id))
                  .flatMap((s) => s.elements.map((el) => el.id))
              );
              updatedSites = updatedSites
                .filter((s) => !s.subFacilityId || keptSiteIds.has(s.id))
                .map((s) => {
                  if (removedElementIds.size === 0) return s;
                  const cleanedCables = s.cables.filter(
                    (c) =>
                      !removedElementIds.has(c.sourceSwitchId) &&
                      !removedElementIds.has(c.targetElementId)
                  );
                  const cleanedElements = s.elements.map((el) => {
                    const nextIds = el.connectedSwitchIds?.filter(
                      (id) => !removedElementIds.has(id)
                    );
                    const nextPrimary =
                      el.connectedSwitchId && removedElementIds.has(el.connectedSwitchId)
                        ? nextIds?.[nextIds.length - 1]
                        : el.connectedSwitchId;
                    if (
                      nextPrimary === el.connectedSwitchId &&
                      nextIds?.length === el.connectedSwitchIds?.length
                    ) {
                      return el;
                    }
                    return {
                      ...el,
                      connectedSwitchId: nextPrimary,
                      ...(el.connectedSwitchIds ? { connectedSwitchIds: nextIds ?? [] } : {}),
                    };
                  });
                  return {
                    ...s,
                    cables: cleanedCables,
                    elements: cleanedElements,
                  };
                });
              let sequencedSubs = rebuiltSubs;
              if (rebuiltSubs.length > 1) {
                const prevCodeById = new Map(state.subFacilities.map((s) => [s.id, s.code]));
                const changedSeqIndices: number[] = [];
                rebuiltSubs.forEach((sf, idx) => {
                  const prevCode = prevCodeById.get(sf.id);
                  if (!prevCode) return;
                  const prevParsed = parseBuildingSequenceCode(prevCode);
                  const nextParsed = parseBuildingSequenceCode(sf.code);
                  if (
                    nextParsed.seqNumber !== null &&
                    nextParsed.seqNumber !== prevParsed.seqNumber &&
                    nextParsed.seqNumber !== idx + 1
                  ) {
                    changedSeqIndices.push(idx);
                  }
                });
                if (changedSeqIndices.length === 1) {
                  const idx = changedSeqIndices[0];
                  sequencedSubs = applyEditedCodeSequenceReorder(
                    rebuiltSubs,
                    idx,
                    rebuiltSubs[idx].code
                  ).items;
                } else if (changedSeqIndices.length > 1) {
                  const parsedAll = rebuiltSubs.map((sf, idx) => ({
                    sf,
                    idx,
                    parsed: parseBuildingSequenceCode(sf.code),
                  }));
                  if (parsedAll.every((p) => p.parsed.seqNumber !== null)) {
                    const sorted = [...parsedAll]
                      .sort((a, b) => (a.parsed.seqNumber! - b.parsed.seqNumber!) || a.idx - b.idx)
                      .map((entry, idx) => ({
                        ...entry.sf,
                        code: formatSequentialBuildingCode(entry.sf.code, idx + 1, true),
                      }));
                    sequencedSubs = sorted;
                  }
                }
              }

              const fallbackSlots = captureCurrentBuildingSlots(
                state.subFacilities,
                state.sites
              );
              nextSubFacilities = syncSubFacilitiesSlotPositions(
                state.subFacilities,
                sequencedSubs,
                fallbackSlots
              );
            } else {
              const desiredFloors = Math.max(1, Math.min(50, updatedFacility.totalFloors));
              if (desiredFloors > updatedSites.length) {
                const targetSubId = state.activeSubFacilityId || state.subFacilities[0]?.id;
                const existingInTarget = updatedSites.filter((s) => s.subFacilityId === targetSubId);
                const extraCount = desiredFloors - updatedSites.length;
                const extra: SiteFloorPlan[] = [];
                const inherited = resolveInheritedFloorTemplate(
                  targetSubId,
                  existingInTarget,
                  state.subFacilities,
                  state.activeSiteId
                );
                for (let i = 1; i <= extraCount; i += 1) {
                  const floorNum = existingInTarget.length + i;
                  const fresh = buildEmptyFloor(
                    floorNum,
                    updatedFacility.siteCode,
                    false,
                    3,
                    6,
                    [],
                    [],
                    targetSubId
                  );
                  extra.push({
                    ...fresh,
                    pixelsPerMeter: inherited.pixelsPerMeter,
                    buildingFootprint: cloneFootprint(inherited.buildingFootprint),
                  });
                }
                updatedSites = [...updatedSites, ...extra];
              }
            }

            const nextActiveSubId = nextSubFacilities.some((s) => s.id === state.activeSubFacilityId)
              ? state.activeSubFacilityId
              : nextSubFacilities[0]?.id ?? state.activeSubFacilityId;

            const activeSiteStillValid = updatedSites.some((s) => s.id === state.activeSiteId);
            const nextActiveSiteId = activeSiteStillValid
              ? state.activeSiteId
              : updatedSites.find((s) => s.subFacilityId === nextActiveSubId)?.id ??
              updatedSites[0].id;

            return {
              facility: {
                ...updatedFacility,
                facilitiesCount: nextSubFacilities.length,
                totalFloors: updatedSites.length,
              },
              subFacilities: nextSubFacilities,
              activeSubFacilityId: nextActiveSubId,
              sites: updatedSites,
              activeSiteId: nextActiveSiteId,
              isFacilityModalOpen: false,
            };
          });
          void get().persistEntityToDb('update');
        },

        setToolMode: (mode) => {
          if (get().isPlanLocked && mode !== 'select') return;
          set({
            toolMode: mode,
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
          });
        },

        setPlanLocked: (locked, siteId) =>
          set((state) => {
            const targetId = siteId ?? state.activeSiteId;
            if (!targetId) return state;
            const nextLockedSet = new Set(state.lockedSiteIds);
            if (locked) {
              nextLockedSet.add(targetId);
            } else {
              nextLockedSet.delete(targetId);
            }
            const nextLockedSiteIds = Array.from(nextLockedSet);
            const isLockingActive = locked && targetId === state.activeSiteId;
            return {
              lockedSiteIds: nextLockedSiteIds,
              isPlanLocked: nextLockedSiteIds.includes(state.activeSiteId),
              sites: state.sites.map((s) =>
                s.id === targetId ? { ...s, isLocked: locked } : s
              ),
              ...(isLockingActive
                ? {
                  toolMode: 'select' as ToolMode,
                  cableDraft: null,
                  calibrationPoints: [],
                  wallStartPoint: null,
                }
                : {}),
            };
          }),

        togglePlanLocked: (siteId) => {
          const state = get();
          const targetId = siteId ?? state.activeSiteId;
          if (!targetId) return;
          const currentlyLocked = state.lockedSiteIds.includes(targetId);
          state.setPlanLocked(!currentlyLocked, targetId);
        },

        isSiteLocked: (siteId) => get().lockedSiteIds.includes(siteId),

        setActiveCableType: (activeCableType) => set({ activeCableType }),

        toggleLayer: (key) =>
          set((state) => {
            const currentVal =
              key === 'showSiteLegend' || key === 'showScaleHud' || key === 'showRoomDimensions'
                ? state.layers[key] ?? true
                : Boolean(state.layers[key]);
            return {
              layers: {
                ...state.layers,
                [key]: !currentVal,
              },
            };
          }),

        setAllMeasurementsVisible: (visible) =>
          set((state) => ({
            layers: {
              ...state.layers,
              showCableLengths: visible,
              showRoomDimensions: visible,
              showWallLengths: visible,
              showScaleHud: visible,
            },
          })),

        toggleSnapToGrid: () => set((state) => ({ snapToGrid: !state.snapToGrid })),

        setSelectedElement: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedElementId: id,
            selectedElementIds: id ? [id] : [],
          }),

        setSelectedCable: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedCableId: id,
            selectedCableIds: id ? [id] : [],
          }),

        setSelectedWall: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedWallId: id,
            selectedWallIds: id ? [id] : [],
          }),

        setSelectedRoom: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedRoomId: id,
            selectedRoomIds: id ? [id] : [],
          }),

        setSelectedRoomIds: (ids) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedRoomIds: ids,
            selectedRoomId: ids[0] ?? null,
          }),

        toggleRoomSelection: (id) =>
          set((state) => {
            const base =
              state.selectedRoomIds.length > 0
                ? state.selectedRoomIds
                : state.selectedRoomId
                  ? [state.selectedRoomId]
                  : [];
            const exists = base.includes(id);
            const nextIds = exists ? base.filter((rid) => rid !== id) : [...base, id];
            return {
              ...EMPTY_CANVAS_SELECTION,
              selectedRoomIds: nextIds,
              selectedRoomId: nextIds[0] ?? null,
            };
          }),

        setSelectedDesk: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedDeskId: id,
            selectedDeskIds: id ? [id] : [],
          }),

        setSelectedAnnotation: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedAnnotationId: id,
            selectedAnnotationIds: id ? [id] : [],
          }),

        setSelectedBuildingSymbol: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedBuildingSymbolId: id,
            selectedBuildingSymbolIds: id ? [id] : [],
          }),

        setSelectedExtensionWing: (id) =>
          set({
            ...EMPTY_CANVAS_SELECTION,
            selectedExtensionWingId: id,
          }),

        toggleItemSelection: (kind, id) =>
          set((state) => {
            const sets = getSelectionSets(state);
            const toggleIn = (arr: string[]) =>
              arr.includes(id) ? arr.filter((item) => item !== id) : [...arr, id];

            const elementIds = kind === 'element' ? toggleIn(sets.elementIds) : sets.elementIds;
            const cableIds = kind === 'cable' ? toggleIn(sets.cableIds) : sets.cableIds;
            const wallIds = kind === 'wall' ? toggleIn(sets.wallIds) : sets.wallIds;
            const roomIds = kind === 'room' ? toggleIn(sets.roomIds) : sets.roomIds;
            const deskIds = kind === 'desk' ? toggleIn(sets.deskIds) : sets.deskIds;
            const annotationIds =
              kind === 'annotation' ? toggleIn(sets.annotationIds) : sets.annotationIds;
            const buildingSymbolIds =
              kind === 'buildingSymbol'
                ? toggleIn(sets.buildingSymbolIds)
                : sets.buildingSymbolIds;

            return {
              selectedElementIds: elementIds,
              selectedElementId: elementIds[elementIds.length - 1] ?? null,
              selectedCableIds: cableIds,
              selectedCableId: cableIds[cableIds.length - 1] ?? null,
              selectedWallIds: wallIds,
              selectedWallId: wallIds[wallIds.length - 1] ?? null,
              selectedRoomIds: roomIds,
              selectedRoomId: roomIds[0] ?? null,
              selectedDeskIds: deskIds,
              selectedDeskId: deskIds[deskIds.length - 1] ?? null,
              selectedAnnotationIds: annotationIds,
              selectedAnnotationId: annotationIds[annotationIds.length - 1] ?? null,
              selectedBuildingSymbolIds: buildingSymbolIds,
              selectedBuildingSymbolId: buildingSymbolIds[buildingSymbolIds.length - 1] ?? null,
            };
          }),

        clearSelection: () => set({ ...EMPTY_CANVAS_SELECTION }),

        moveSelectedItems: (dx, dy, pushUndo = true, roomMemberships) =>
          set((state) => {
            if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const sets = getSelectionSets(state);
            if (sets.totalCount === 0) {
              // Support deleting a selected extension wing via Delete/Backspace if unlocked
              if (state.selectedExtensionWingId) {
                const targetExt = (site.buildingExtensions ?? []).find(
                  (e) => e.id === state.selectedExtensionWingId
                );
                if (targetExt && !targetExt.positionLocked) {
                  return {
                    past: [...state.past.slice(-39), snapshotOf(site)],
                    future: [],
                    ...EMPTY_CANVAS_SELECTION,
                    sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                      ...s,
                      buildingExtensions: (s.buildingExtensions ?? []).filter(
                        (e) => e.id !== targetExt.id
                      ),
                      rooms: s.rooms.map((r) =>
                        r.extensionWingId === targetExt.id ? { ...r, extensionWingId: undefined } : r
                      ),
                    })),
                  };
                }
              }
              return state;
            }

            const elSet = new Set(sets.elementIds);
            const cableSet = new Set(sets.cableIds);
            const wallSet = new Set(sets.wallIds);
            const roomSet = new Set(sets.roomIds);
            const deskSet = new Set(sets.deskIds);
            const annSet = new Set(sets.annotationIds);
            const symSet = new Set(sets.buildingSymbolIds);

            const unlockedRoomIds = site.rooms
              .filter((r) => roomSet.has(r.id) && !r.positionLocked)
              .map((r) => r.id);
            const memberships =
              roomMemberships ??
              unlockedRoomIds.map((rid) => collectRoomMoveMembership(site, rid));

            const roomOwnerEl = new Map<string, string>();
            const roomOwnerDesk = new Map<string, string>();
            const roomOwnerSym = new Map<string, string>();
            const roomOwnerAnn = new Map<string, string>();
            const cableWpSets = new Map<string, Set<number>>();

            for (const m of memberships) {
              for (const id of m.elementIds) {
                elSet.add(id);
                if (!roomOwnerEl.has(id)) roomOwnerEl.set(id, m.roomId);
              }
              for (const id of m.deskIds) {
                deskSet.add(id);
                if (!roomOwnerDesk.has(id)) roomOwnerDesk.set(id, m.roomId);
              }
              for (const id of m.symbolIds) {
                symSet.add(id);
                if (!roomOwnerSym.has(id)) roomOwnerSym.set(id, m.roomId);
              }
              for (const id of m.annotationIds) {
                annSet.add(id);
                if (!roomOwnerAnn.has(id)) roomOwnerAnn.set(id, m.roomId);
              }
              for (const id of m.wallIds ?? []) {
                wallSet.add(id);
              }
              for (const [cabId, idxs] of Object.entries(m.cableWaypointIndices)) {
                const sSet = cableWpSets.get(cabId) ?? new Set<number>();
                for (const idx of idxs) sSet.add(idx);
                cableWpSets.set(cabId, sSet);
              }
            }

            const movedCoreGroupIds = new Set(
              (site.buildingSymbols ?? [])
                .filter(
                  (sym) =>
                    symSet.has(sym.id) &&
                    !sym.positionLocked &&
                    Boolean(sym.verticalCoreGroupId) &&
                    sym.syncAcrossBuildingFloors !== false &&
                    isVerticalCoreSymbolType(sym.symbolType)
                )
                .map((sym) => sym.verticalCoreGroupId!)
            );
            const lockedFloorSet = new Set(state.lockedSiteIds);
            const sameBuildingAsActive = (s: SiteFloorPlan): boolean =>
              site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId;

            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: state.sites.map((s) => {
                if (s.id !== state.activeSiteId) {
                  if (
                    movedCoreGroupIds.size === 0 ||
                    !sameBuildingAsActive(s) ||
                    lockedFloorSet.has(s.id)
                  ) {
                    return s;
                  }
                  const hasMatchingCore = (s.buildingSymbols ?? []).some(
                    (sym) =>
                      sym.verticalCoreGroupId &&
                      movedCoreGroupIds.has(sym.verticalCoreGroupId) &&
                      sym.syncAcrossBuildingFloors !== false &&
                      !sym.positionLocked
                  );
                  if (!hasMatchingCore) return s;
                  const shiftedSibling: SiteFloorPlan = {
                    ...s,
                    buildingSymbols: (s.buildingSymbols ?? []).map((sym) => {
                      if (
                        !sym.verticalCoreGroupId ||
                        !movedCoreGroupIds.has(sym.verticalCoreGroupId) ||
                        sym.syncAcrossBuildingFloors === false ||
                        sym.positionLocked
                      ) {
                        return sym;
                      }
                      const nx = sym.x + dx;
                      const ny = sym.y + dy;
                      const ownerRoomId = findBuildingSymbolOwnerRoomId(
                        { ...sym, x: nx, y: ny },
                        s.rooms
                      );
                      const ownerRoom = ownerRoomId
                        ? s.rooms.find((r) => r.id === ownerRoomId)
                        : undefined;
                      return {
                        ...sym,
                        x: nx,
                        y: ny,
                        roomId: ownerRoomId ?? undefined,
                        elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                      };
                    }),
                  };
                  return {
                    ...shiftedSibling,
                    buildingFootprint: syncFootprintWithFloorStructure(shiftedSibling),
                  };
                }
                const nextRooms = s.rooms.map((r) =>
                  roomSet.has(r.id) && !r.positionLocked
                    ? { ...r, x: r.x + dx, y: r.y + dy }
                    : r
                );
                const movedSite: SiteFloorPlan = {
                  ...s,
                  rooms: nextRooms,
                  desks: s.desks.map((d) => {
                    if (!deskSet.has(d.id) || d.positionLocked) return d;
                    const boundRoom = roomOwnerDesk.get(d.id);
                    return {
                      ...d,
                      x: d.x + dx,
                      y: d.y + dy,
                      ...(boundRoom ? { roomId: boundRoom } : {}),
                    };
                  }),
                  elements: s.elements.map((el) => {
                    if (!elSet.has(el.id) || el.positionLocked) return el;
                    const nx = el.x + dx;
                    const ny = el.y + dy;
                    const boundRoom = roomOwnerEl.get(el.id);
                    const ownerRoomId = boundRoom ?? findContainingRoomId(nx, ny, nextRooms, 12);
                    const ownerRoom = ownerRoomId
                      ? nextRooms.find((r) => r.id === ownerRoomId)
                      : undefined;
                    return {
                      ...el,
                      x: nx,
                      y: ny,
                      roomId: ownerRoomId ?? undefined,
                      elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                    };
                  }),
                  buildingSymbols: (s.buildingSymbols ?? []).map((sym) => {
                    if (!symSet.has(sym.id) || sym.positionLocked) return sym;
                    const nx = sym.x + dx;
                    const ny = sym.y + dy;
                    const boundRoom = roomOwnerSym.get(sym.id);
                    const ownerRoomId =
                      boundRoom ?? findBuildingSymbolOwnerRoomId({ ...sym, x: nx, y: ny }, nextRooms);
                    const ownerRoom = ownerRoomId
                      ? nextRooms.find((r) => r.id === ownerRoomId)
                      : undefined;
                    return {
                      ...sym,
                      x: nx,
                      y: ny,
                      roomId: ownerRoomId ?? undefined,
                      elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                    };
                  }),
                  annotations: (s.annotations ?? []).map((ann) => {
                    if (!annSet.has(ann.id) || ann.positionLocked) return ann;
                    const nx = ann.x + dx;
                    const ny = ann.y + dy;
                    const boundRoom = roomOwnerAnn.get(ann.id);
                    const ownerRoomId = boundRoom ?? findContainingRoomId(nx, ny, nextRooms, 12);
                    const ownerRoom = ownerRoomId
                      ? nextRooms.find((r) => r.id === ownerRoomId)
                      : undefined;
                    return {
                      ...ann,
                      x: nx,
                      y: ny,
                      roomId: ownerRoomId ?? undefined,
                      elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                    };
                  }),
                  walls: s.walls.map((w) =>
                    wallSet.has(w.id)
                      ? { ...w, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy }
                      : w
                  ),
                  cables: s.cables.map((c) => {
                    if (c.waypoints.length === 0) return c;
                    if (cableSet.has(c.id)) {
                      return {
                        ...c,
                        waypoints: c.waypoints.map((wp) => ({ x: wp.x + dx, y: wp.y + dy })),
                      };
                    }
                    const wpIdxs = cableWpSets.get(c.id);
                    if (!wpIdxs || wpIdxs.size === 0) return c;
                    return {
                      ...c,
                      waypoints: c.waypoints.map((wp, idx) =>
                        wpIdxs.has(idx) ? { x: wp.x + dx, y: wp.y + dy } : wp
                      ),
                    };
                  }),
                };
                return {
                  ...movedSite,
                  buildingFootprint: syncFootprintWithFloorStructure(movedSite),
                };
              }),
            };
          }),

        commitMultiSelectionMove: (totalDx, totalDy, roomMemberships) =>
          set((state) => {
            if (Math.abs(totalDx) < 0.5 && Math.abs(totalDy) < 0.5) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const sets = getSelectionSets(state);
            if (sets.totalCount === 0) {
              // Support deleting a selected extension wing via Delete/Backspace if unlocked
              if (state.selectedExtensionWingId) {
                const targetExt = (site.buildingExtensions ?? []).find(
                  (e) => e.id === state.selectedExtensionWingId
                );
                if (targetExt && !targetExt.positionLocked) {
                  return {
                    past: [...state.past.slice(-39), snapshotOf(site)],
                    future: [],
                    ...EMPTY_CANVAS_SELECTION,
                    sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                      ...s,
                      buildingExtensions: (s.buildingExtensions ?? []).filter(
                        (e) => e.id !== targetExt.id
                      ),
                      rooms: s.rooms.map((r) =>
                        r.extensionWingId === targetExt.id ? { ...r, extensionWingId: undefined } : r
                      ),
                    })),
                  };
                }
              }
              return state;
            }

            const elSet = new Set(sets.elementIds);
            const cableSet = new Set(sets.cableIds);
            const wallSet = new Set(sets.wallIds);
            const roomSet = new Set(sets.roomIds);
            const deskSet = new Set(sets.deskIds);
            const annSet = new Set(sets.annotationIds);
            const symSet = new Set(sets.buildingSymbolIds);

            const unlockedRoomIds = site.rooms
              .filter((r) => roomSet.has(r.id) && !r.positionLocked)
              .map((r) => r.id);
            const memberships =
              roomMemberships ??
              unlockedRoomIds.map((rid) => collectRoomMoveMembership(site, rid));

            const cableWpSets = new Map<string, Set<number>>();
            for (const m of memberships) {
              for (const id of m.elementIds) elSet.add(id);
              for (const id of m.deskIds) deskSet.add(id);
              for (const id of m.symbolIds) symSet.add(id);
              for (const id of m.annotationIds) annSet.add(id);
              for (const id of m.wallIds ?? []) wallSet.add(id);
              for (const [cabId, idxs] of Object.entries(m.cableWaypointIndices)) {
                const sSet = cableWpSets.get(cabId) ?? new Set<number>();
                for (const idx of idxs) sSet.add(idx);
                cableWpSets.set(cabId, sSet);
              }
            }

            const preSiteBase: SiteFloorPlan = {
              ...site,
              rooms: site.rooms.map((r) =>
                roomSet.has(r.id) && !r.positionLocked
                  ? { ...r, x: r.x - totalDx, y: r.y - totalDy }
                  : r
              ),
              desks: site.desks.map((d) =>
                deskSet.has(d.id) && !d.positionLocked
                  ? { ...d, x: d.x - totalDx, y: d.y - totalDy }
                  : d
              ),
              elements: site.elements.map((el) =>
                elSet.has(el.id) && !el.positionLocked
                  ? { ...el, x: el.x - totalDx, y: el.y - totalDy }
                  : el
              ),
              buildingSymbols: (site.buildingSymbols ?? []).map((sym) =>
                symSet.has(sym.id) && !sym.positionLocked
                  ? { ...sym, x: sym.x - totalDx, y: sym.y - totalDy }
                  : sym
              ),
              annotations: (site.annotations ?? []).map((ann) =>
                annSet.has(ann.id) && !ann.positionLocked
                  ? { ...ann, x: ann.x - totalDx, y: ann.y - totalDy }
                  : ann
              ),
              walls: site.walls.map((w) =>
                wallSet.has(w.id)
                  ? {
                    ...w,
                    x1: w.x1 - totalDx,
                    y1: w.y1 - totalDy,
                    x2: w.x2 - totalDx,
                    y2: w.y2 - totalDy,
                  }
                  : w
              ),
              cables: site.cables.map((c) => {
                if (c.waypoints.length === 0) return c;
                if (cableSet.has(c.id)) {
                  return {
                    ...c,
                    waypoints: c.waypoints.map((wp) => ({
                      x: wp.x - totalDx,
                      y: wp.y - totalDy,
                    })),
                  };
                }
                const wpIdxs = cableWpSets.get(c.id);
                if (!wpIdxs || wpIdxs.size === 0) return c;
                return {
                  ...c,
                  waypoints: c.waypoints.map((wp, idx) =>
                    wpIdxs.has(idx) ? { x: wp.x - totalDx, y: wp.y - totalDy } : wp
                  ),
                };
              }),
            };
            const preSite: SiteFloorPlan = {
              ...preSiteBase,
              buildingFootprint: syncFootprintWithFloorStructure(preSiteBase),
            };
            return {
              past: [...state.past.slice(-39), snapshotOf(preSite)],
              future: [],
            };
          }),

        duplicateSelectedItems: () =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const sets = getSelectionSets(state);
            if (sets.totalCount === 0) {
              // Support deleting a selected extension wing via Delete/Backspace if unlocked
              if (state.selectedExtensionWingId) {
                const targetExt = (site.buildingExtensions ?? []).find(
                  (e) => e.id === state.selectedExtensionWingId
                );
                if (targetExt && !targetExt.positionLocked) {
                  return {
                    past: [...state.past.slice(-39), snapshotOf(site)],
                    future: [],
                    ...EMPTY_CANVAS_SELECTION,
                    sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                      ...s,
                      buildingExtensions: (s.buildingExtensions ?? []).filter(
                        (e) => e.id !== targetExt.id
                      ),
                      rooms: s.rooms.map((r) =>
                        r.extensionWingId === targetExt.id ? { ...r, extensionWingId: undefined } : r
                      ),
                    })),
                  };
                }
              }
              return state;
            }

            const offset = 28;
            const newRoomIds: string[] = [];
            const newElIds: string[] = [];
            const newDeskIds: string[] = [];
            const newSymIds: string[] = [];
            const newAnnIds: string[] = [];
            const newWallIds: string[] = [];

            const clonedRooms: FloorRoom[] = site.rooms
              .filter((r) => sets.roomIds.includes(r.id))
              .map((r) => {
                const id = uid('room');
                newRoomIds.push(id);
                return {
                  ...r,
                  id,
                  name: `${r.name} (نسخة)`,
                  x: r.x + offset,
                  y: r.y + offset,
                  ...(r.outlinePoints ? { outlinePoints: r.outlinePoints.map((p) => ({ ...p })) } : {}),
                  ...(r.door ? { door: { ...r.door } } : {}),
                  ...(r.doors ? { doors: r.doors.map((d) => ({ ...d })) } : {}),
                  ...(r.labelStyle ? { labelStyle: { ...r.labelStyle } } : {}),
                };
              });

            const clonedDesks: EmployeeDesk[] = site.desks
              .filter((d) => sets.deskIds.includes(d.id))
              .map((d) => {
                const id = uid('desk');
                newDeskIds.push(id);
                return {
                  ...d,
                  id,
                  x: d.x + offset,
                  y: d.y + offset,
                  ...(d.labelStyle ? { labelStyle: { ...d.labelStyle } } : {}),
                };
              });

            const clonedElements: NetworkElement[] = site.elements
              .filter((el) => sets.elementIds.includes(el.id))
              .map((el) => {
                const id = uid('el');
                newElIds.push(id);
                return {
                  ...el,
                  id,
                  name: `${el.name} (نسخة)`,
                  x: el.x + offset,
                  y: el.y + offset,
                  connectedSwitchId: undefined,
                  connectedSwitchIds: undefined,
                  ...(el.labelStyle ? { labelStyle: { ...el.labelStyle } } : {}),
                };
              });

            const clonedSymbols: BuildingSymbol[] = (site.buildingSymbols ?? [])
              .filter((sym) => sets.buildingSymbolIds.includes(sym.id))
              .map((sym) => {
                const id = uid('bsym');
                newSymIds.push(id);
                return {
                  ...sym,
                  id,
                  x: sym.x + offset,
                  y: sym.y + offset,
                  ...(sym.labelStyle ? { labelStyle: { ...sym.labelStyle } } : {}),
                };
              });

            const clonedAnnotations: CanvasAnnotation[] = (site.annotations ?? [])
              .filter((ann) => sets.annotationIds.includes(ann.id))
              .map((ann) => {
                const id = uid('ann');
                newAnnIds.push(id);
                return {
                  ...ann,
                  id,
                  x: ann.x + offset,
                  y: ann.y + offset,
                };
              });

            const clonedWalls: ArchitecturalWall[] = site.walls
              .filter((w) => sets.wallIds.includes(w.id))
              .map((w) => {
                const id = uid('wall');
                newWallIds.push(id);
                return {
                  ...w,
                  id,
                  x1: w.x1 + offset,
                  y1: w.y1 + offset,
                  x2: w.x2 + offset,
                  y2: w.y2 + offset,
                  ...(w.labelStyle ? { labelStyle: { ...w.labelStyle } } : {}),
                };
              });

            const totalAdded =
              clonedRooms.length +
              clonedDesks.length +
              clonedElements.length +
              clonedSymbols.length +
              clonedAnnotations.length +
              clonedWalls.length;
            if (totalAdded === 0) return state;

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedRoomIds: newRoomIds,
              selectedRoomId: newRoomIds[0] ?? null,
              selectedDeskIds: newDeskIds,
              selectedDeskId: newDeskIds[newDeskIds.length - 1] ?? null,
              selectedElementIds: newElIds,
              selectedElementId: newElIds[newElIds.length - 1] ?? null,
              selectedBuildingSymbolIds: newSymIds,
              selectedBuildingSymbolId: newSymIds[newSymIds.length - 1] ?? null,
              selectedAnnotationIds: newAnnIds,
              selectedAnnotationId: newAnnIds[newAnnIds.length - 1] ?? null,
              selectedWallIds: newWallIds,
              selectedWallId: newWallIds[newWallIds.length - 1] ?? null,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                rooms: [...s.rooms, ...clonedRooms],
                desks: [...s.desks, ...clonedDesks],
                elements: [...s.elements, ...clonedElements],
                buildingSymbols: [...(s.buildingSymbols ?? []), ...clonedSymbols],
                annotations: [...(s.annotations ?? []), ...clonedAnnotations],
                walls: [...s.walls, ...clonedWalls],
              })),
            };
          }),

        alignSelectedItems: (mode) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const sets = getSelectionSets(state);

            interface AlignTarget {
              kind: 'room' | 'desk' | 'element' | 'buildingSymbol' | 'annotation';
              id: string;
              cx: number;
              cy: number;
              halfW: number;
              halfH: number;
            }

            const targets: AlignTarget[] = [];
            site.rooms
              .filter((r) => sets.roomIds.includes(r.id))
              .forEach((r) =>
                targets.push({
                  kind: 'room',
                  id: r.id,
                  cx: r.x + r.width / 2,
                  cy: r.y + r.height / 2,
                  halfW: r.width / 2,
                  halfH: r.height / 2,
                })
              );
            site.desks
              .filter((d) => sets.deskIds.includes(d.id))
              .forEach((d) =>
                targets.push({
                  kind: 'desk',
                  id: d.id,
                  cx: d.x,
                  cy: d.y,
                  halfW: d.width / 2,
                  halfH: d.height / 2,
                })
              );
            site.elements
              .filter((el) => sets.elementIds.includes(el.id))
              .forEach((el) =>
                targets.push({
                  kind: 'element',
                  id: el.id,
                  cx: el.x,
                  cy: el.y,
                  halfW: 16,
                  halfH: 16,
                })
              );
            (site.buildingSymbols ?? [])
              .filter((sym) => sets.buildingSymbolIds.includes(sym.id))
              .forEach((sym) =>
                targets.push({
                  kind: 'buildingSymbol',
                  id: sym.id,
                  cx: sym.x,
                  cy: sym.y,
                  halfW: sym.width / 2,
                  halfH: sym.height / 2,
                })
              );
            (site.annotations ?? [])
              .filter((ann) => sets.annotationIds.includes(ann.id))
              .forEach((ann) =>
                targets.push({
                  kind: 'annotation',
                  id: ann.id,
                  cx: ann.x,
                  cy: ann.y,
                  halfW: ann.width / 2,
                  halfH: ann.height / 2,
                })
              );

            if (targets.length < 2) return state;

            const deltaMap = new Map<string, { dx: number; dy: number }>();
            const keyOf = (t: AlignTarget) => `${t.kind}:${t.id}`;

            if (mode === 'left') {
              const minLeft = Math.min(...targets.map((t) => t.cx - t.halfW));
              targets.forEach((t) =>
                deltaMap.set(keyOf(t), { dx: minLeft + t.halfW - t.cx, dy: 0 })
              );
            } else if (mode === 'right') {
              const maxRight = Math.max(...targets.map((t) => t.cx + t.halfW));
              targets.forEach((t) =>
                deltaMap.set(keyOf(t), { dx: maxRight - t.halfW - t.cx, dy: 0 })
              );
            } else if (mode === 'top') {
              const minTop = Math.min(...targets.map((t) => t.cy - t.halfH));
              targets.forEach((t) =>
                deltaMap.set(keyOf(t), { dx: 0, dy: minTop + t.halfH - t.cy })
              );
            } else if (mode === 'bottom') {
              const maxBot = Math.max(...targets.map((t) => t.cy + t.halfH));
              targets.forEach((t) =>
                deltaMap.set(keyOf(t), { dx: 0, dy: maxBot - t.halfH - t.cy })
              );
            } else if (mode === 'centerX') {
              const avgX = targets.reduce((sum, t) => sum + t.cx, 0) / targets.length;
              targets.forEach((t) => deltaMap.set(keyOf(t), { dx: avgX - t.cx, dy: 0 }));
            } else if (mode === 'centerY') {
              const avgY = targets.reduce((sum, t) => sum + t.cy, 0) / targets.length;
              targets.forEach((t) => deltaMap.set(keyOf(t), { dx: 0, dy: avgY - t.cy }));
            } else if (mode === 'distributeX' && targets.length >= 3) {
              const sorted = [...targets].sort((a, b) => a.cx - b.cx);
              const first = sorted[0].cx;
              const last = sorted[sorted.length - 1].cx;
              const step = (last - first) / (sorted.length - 1);
              sorted.forEach((t, idx) =>
                deltaMap.set(keyOf(t), { dx: first + idx * step - t.cx, dy: 0 })
              );
            } else if (mode === 'distributeY' && targets.length >= 3) {
              const sorted = [...targets].sort((a, b) => a.cy - b.cy);
              const first = sorted[0].cy;
              const last = sorted[sorted.length - 1].cy;
              const step = (last - first) / (sorted.length - 1);
              sorted.forEach((t, idx) =>
                deltaMap.set(keyOf(t), { dx: 0, dy: first + idx * step - t.cy })
              );
            } else {
              return state;
            }

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                rooms: s.rooms.map((r) => {
                  const d = deltaMap.get(`room:${r.id}`);
                  return d ? { ...r, x: Math.round(r.x + d.dx), y: Math.round(r.y + d.dy) } : r;
                }),
                desks: s.desks.map((dk) => {
                  const d = deltaMap.get(`desk:${dk.id}`);
                  return d ? { ...dk, x: Math.round(dk.x + d.dx), y: Math.round(dk.y + d.dy) } : dk;
                }),
                elements: s.elements.map((el) => {
                  const d = deltaMap.get(`element:${el.id}`);
                  return d ? { ...el, x: Math.round(el.x + d.dx), y: Math.round(el.y + d.dy) } : el;
                }),
                buildingSymbols: (s.buildingSymbols ?? []).map((sym) => {
                  const d = deltaMap.get(`buildingSymbol:${sym.id}`);
                  return d ? { ...sym, x: Math.round(sym.x + d.dx), y: Math.round(sym.y + d.dy) } : sym;
                }),
                annotations: (s.annotations ?? []).map((ann) => {
                  const d = deltaMap.get(`annotation:${ann.id}`);
                  return d ? { ...ann, x: Math.round(ann.x + d.dx), y: Math.round(ann.y + d.dy) } : ann;
                }),
              })),
            };
          }),

        addAnnotation: (kind, x = 520, y = 280) => {
          const id = uid('ann');
          const preset =
            ANNOTATION_PRESETS.find((p) => p.kind === kind) ?? ANNOTATION_PRESETS[0];
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const ownerRoomId = findContainingRoomId(x, y, site.rooms, 8);
            const ownerRoom = ownerRoomId ? site.rooms.find((r) => r.id === ownerRoomId) : undefined;
            const nextItem: CanvasAnnotation = {
              id,
              kind,
              title: preset.defaultTitle,
              text: preset.defaultText,
              x,
              y,
              ...(ownerRoomId ? { roomId: ownerRoomId } : {}),
              elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
              width: preset.defaultWidth,
              height: preset.defaultHeight,
              fontSize: kind === 'text' ? 14 : 11,
              lineHeight: DEFAULT_ANNOTATION_LINE_HEIGHT,
              orientation: 'horizontal',
              textColor: preset.defaultTextColor,
              fillColor: preset.defaultFill,
              borderColor: preset.defaultBorder,
              calloutTailDir: 'bottom',
            };
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedAnnotationId: id,
              selectedAnnotationIds: [id],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                annotations: [...(s.annotations ?? []), nextItem],
              })),
            };
          });
          return id;
        },

        updateAnnotation: (id, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                annotations: (s.annotations ?? []).map((a) => {
                  if (a.id !== id) return a;
                  const safePatch: Partial<CanvasAnnotation> = { ...patch };
                  if (a.positionLocked && patch.positionLocked !== false) {
                    delete safePatch.x;
                    delete safePatch.y;
                  }
                  return { ...a, ...safePatch };
                }),
              })),
            };
          }),

        commitAnnotationGeometry: (id, prev, next) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const existing = (site.annotations ?? []).find((a) => a.id === id);
            const effectiveNext = existing?.positionLocked
              ? { ...next, x: existing.x, y: existing.y }
              : next;
            const effectivePrev = existing?.positionLocked
              ? { ...prev, x: existing.x, y: existing.y }
              : prev;
            const unchanged =
              Math.abs(effectivePrev.x - effectiveNext.x) < 0.5 &&
              Math.abs(effectivePrev.y - effectiveNext.y) < 0.5 &&
              Math.abs(effectivePrev.width - effectiveNext.width) < 0.5 &&
              Math.abs(effectivePrev.height - effectiveNext.height) < 0.5 &&
              Math.abs((effectivePrev.rotationDeg ?? 0) - (effectiveNext.rotationDeg ?? 0)) < 0.5;
            if (unchanged) return state;
            const movedPosition =
              Math.abs(effectivePrev.x - effectiveNext.x) >= 0.5 ||
              Math.abs(effectivePrev.y - effectiveNext.y) >= 0.5;
            const nextRoomId = movedPosition
              ? findContainingRoomId(effectiveNext.x, effectiveNext.y, site.rooms, 8)
              : undefined;
            const nextRoom = nextRoomId ? site.rooms.find((r) => r.id === nextRoomId) : undefined;
            const preSnap = snapshotOf({
              ...site,
              annotations: (site.annotations ?? []).map((a) =>
                a.id === id ? { ...a, ...effectivePrev } : a
              ),
            });
            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                annotations: (s.annotations ?? []).map((a) =>
                  a.id === id
                    ? {
                      ...a,
                      ...effectiveNext,
                      ...(movedPosition
                        ? {
                          roomId: nextRoomId,
                          elevationLevel: nextRoom ? getRoomElevationLevel(nextRoom) : 0,
                        }
                        : {}),
                    }
                    : a
                ),
              })),
            };
          }),

        addBuildingSymbol: (symbolType, x = 520, y = 300, initialPatch) => {
          const id = uid('bsym');
          const preset =
            BUILDING_SYMBOL_PRESETS.find((p) => p.symbolType === symbolType) ??
            BUILDING_SYMBOL_PRESETS[0];
          const resolvedWidth = initialPatch?.width ?? preset.defaultWidth;
          const resolvedHeight = initialPatch?.height ?? preset.defaultHeight;
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const wallSnap = isWallMountedSymbolType(symbolType)
              ? snapDoorOrWindowToNearestWall(site, { x, y }, resolvedWidth, 48)
              : isWallAlignedAccessoryType(symbolType) && !initialPatch?.gypsumLayout
              ? snapAccessoryToNearestWall(
                  site,
                  { x, y },
                  resolvedWidth,
                  resolvedHeight,
                  symbolType,
                  32,
                  { onlyDiagonalWalls: true }
                )
              : null;
            const finalX = wallSnap?.snapped ? wallSnap.x : x;
            const finalY = wallSnap?.snapped ? wallSnap.y : y;
            const finalRot = wallSnap?.snapped ? wallSnap.rotationDeg : 0;
            const isStair = isStairSymbolType(symbolType);
            const singleStoryExtensions = (site.buildingExtensions ?? []).filter((ext) =>
              isSingleStoryExtension(ext)
            );
            const placedInsideSingleStoryExt =
              singleStoryExtensions.length > 0 &&
              !isPointInsideMainFootprint(finalX, finalY, site.buildingFootprint, 2) &&
              singleStoryExtensions.some((ext) => isPointInExtensionWing(finalX, finalY, ext, 2));
            const isVerticalCore =
              isVerticalCoreSymbolType(symbolType) && !placedInsideSingleStoryExt;
            const sameBuildingFloors = state.sites
              .filter((s) =>
                site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId
              )
              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
            const buildingFloorsCount = Math.max(1, sameBuildingFloors.length);
            const floorIdxById = new Map<string, number>();
            sameBuildingFloors.forEach((fl, idx) => floorIdxById.set(fl.id, idx));
            const verticalCoreGroupId = isVerticalCore ? uid('vcore') : undefined;
            const lockedFloorSet = new Set(state.lockedSiteIds);

            const buildSymbolForFloor = (targetFloor: SiteFloorPlan, symId: string): BuildingSymbol => {
              const floorIdx = floorIdxById.get(targetFloor.id) ?? 0;
              const ownerRoomId =
                targetFloor.id === site.id && wallSnap?.roomId
                  ? wallSnap.roomId
                  : findBuildingSymbolOwnerRoomId(
                      {
                        x: finalX,
                        y: finalY,
                        width: preset.defaultWidth,
                        height: preset.defaultHeight,
                        rotationDeg: finalRot,
                        symbolType,
                      },
                      targetFloor.rooms
                    );
              const ownerRoom = ownerRoomId
                ? targetFloor.rooms.find((r) => r.id === ownerRoomId)
                : undefined;
              const defaultStairSpan =
                symbolType === 'stairwell'
                  ? Math.max(1, buildingFloorsCount - (targetFloor.floorNumber ?? floorIdx + 1))
                  : 1;
              const travelDir = resolveVerticalCoreTravelDirection(floorIdx, buildingFloorsCount);

              return {
                name: preset.defaultName,
                ...(ownerRoomId ? { roomId: ownerRoomId } : {}),
                elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                rotationDeg: finalRot,
                ...(isStair
                  ? {
                    stairFloorsSpan: defaultStairSpan,
                    stairTurnDirection: 'cw',
                    stairTravelDirection: travelDir,
                    ...(symbolType === 'stairwell' ? { hasStairwellWalls: true } : {}),
                  }
                  : {}),
                ...(isVerticalCore && verticalCoreGroupId
                  ? {
                    verticalCoreGroupId,
                    syncAcrossBuildingFloors: true,
                  }
                  : {}),
                ...(symbolType === 'restroom'
                  ? {
                    hasRestroomWalls: true,
                    restroomDoorSide: 'bottom' as const,
                    restroomDoorSwing: 'inward' as const,
                  }
                  : {}),
                ...(symbolType === 'gypsum_partition'
                  ? {
                    gypsumLayout: 'wall' as const,
                    gypsumStyle: 'full_height' as const,
                    gypsumDoorMode: 'door' as const,
                    gypsumDividerShape: 'bays' as const,
                    gypsumWorkZonesCount: 3,
                    restroomDoorSide: 'bottom' as const,
                    restroomDoorSwing: 'inward' as const,
                  }
                  : {}),
                ...(initialPatch ?? {}),
                id: symId,
                symbolType,
                x: finalX,
                y: finalY,
                width: resolvedWidth,
                height: resolvedHeight,
              };
            };

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedBuildingSymbolId: id,
              selectedBuildingSymbolIds: [id],
              sites: state.sites.map((s) => {
                const isActive = s.id === state.activeSiteId;
                const shouldAddToSibling =
                  !isActive &&
                  isVerticalCore &&
                  floorIdxById.has(s.id) &&
                  !lockedFloorSet.has(s.id);
                if (!isActive && !shouldAddToSibling) return s;

                const placedSym = buildSymbolForFloor(s, isActive ? id : uid('bsym'));
                const nextSite: SiteFloorPlan = {
                  ...s,
                  buildingSymbols: [...(s.buildingSymbols ?? []), placedSym],
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });
          return id;
        },

        updateBuildingSymbol: (id, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const existing = (site.buildingSymbols ?? []).find((b) => b.id === id);
            const safePatch: Partial<BuildingSymbol> = { ...patch };
            if (existing?.positionLocked && patch.positionLocked !== false) {
              delete safePatch.x;
              delete safePatch.y;
            }
            const movedOrResized =
              'x' in safePatch ||
              'y' in safePatch ||
              'width' in safePatch ||
              'height' in safePatch;

            const effectiveSync =
              safePatch.syncAcrossBuildingFloors ?? existing?.syncAcrossBuildingFloors;
            const groupId = existing?.verticalCoreGroupId;
            const shouldSyncSiblings =
              Boolean(groupId) &&
              effectiveSync !== false &&
              Boolean(existing && isVerticalCoreSymbolType(existing.symbolType)) &&
              !(Object.keys(safePatch).length === 1 && 'syncAcrossBuildingFloors' in safePatch);

            const siblingPatch: Partial<BuildingSymbol> = {};
            if (shouldSyncSiblings) {
              const sharedKeys: Array<keyof BuildingSymbol> = [
                'symbolType',
                'name',
                'x',
                'y',
                'width',
                'height',
                'rotationDeg',
                'stairTurnDirection',
                'hasStairwellWalls',
                'stairMaterial',
                'stairRailingStyle',
                'stairStepCount',
                'stairHasCentralCore',
                'positionLocked',
              ];
              for (const k of sharedKeys) {
                if (k in safePatch) {
                  (siblingPatch as Record<string, unknown>)[k] = safePatch[k];
                }
              }
            }
            const hasSiblingChanges = Object.keys(siblingPatch).length > 0;
            const lockedFloorSet = new Set(state.lockedSiteIds);
            const sameBuildingAsActive = (s: SiteFloorPlan): boolean =>
              site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId;

            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: state.sites.map((s) => {
                const isActive = s.id === state.activeSiteId;
                if (!isActive) {
                  if (
                    !hasSiblingChanges ||
                    !groupId ||
                    !sameBuildingAsActive(s) ||
                    lockedFloorSet.has(s.id)
                  ) {
                    return s;
                  }
                  const hasTarget = (s.buildingSymbols ?? []).some(
                    (b) => b.verticalCoreGroupId === groupId && b.syncAcrossBuildingFloors !== false
                  );
                  if (!hasTarget) return s;
                  const nextSibling: SiteFloorPlan = {
                    ...s,
                    buildingSymbols: (s.buildingSymbols ?? []).map((b) => {
                      if (
                        b.verticalCoreGroupId !== groupId ||
                        b.syncAcrossBuildingFloors === false
                      ) {
                        return b;
                      }
                      const merged: BuildingSymbol = { ...b, ...siblingPatch };
                      if (movedOrResized) {
                        const nextOwnerId = findBuildingSymbolOwnerRoomId(merged, s.rooms);
                        const nextOwnerRoom = nextOwnerId
                          ? s.rooms.find((r) => r.id === nextOwnerId)
                          : undefined;
                        return {
                          ...merged,
                          roomId: nextOwnerId,
                          ...(nextOwnerRoom
                            ? { elevationLevel: getRoomElevationLevel(nextOwnerRoom) }
                            : {}),
                        };
                      }
                      return merged;
                    }),
                  };
                  return {
                    ...nextSibling,
                    buildingFootprint: syncFootprintWithFloorStructure(nextSibling),
                  };
                }

                const nextSite: SiteFloorPlan = {
                  ...s,
                  buildingSymbols: (s.buildingSymbols ?? []).map((b) => {
                    if (b.id !== id) return b;
                    const merged: BuildingSymbol = { ...b, ...safePatch };
                    if (movedOrResized && !('roomId' in safePatch) && !('elevationLevel' in safePatch)) {
                      const nextOwnerId = findBuildingSymbolOwnerRoomId(merged, s.rooms);
                      const nextOwnerRoom = nextOwnerId
                        ? s.rooms.find((r) => r.id === nextOwnerId)
                        : undefined;
                      return {
                        ...merged,
                        roomId: nextOwnerId,
                        ...(nextOwnerRoom
                          ? { elevationLevel: getRoomElevationLevel(nextOwnerRoom) }
                          : {}),
                      };
                    }
                    return merged;
                  }),
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          }),

        commitBuildingSymbolGeometry: (id, prev, next) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const existing = (site.buildingSymbols ?? []).find((b) => b.id === id);
            const effectiveNext = existing?.positionLocked
              ? { ...next, x: existing.x, y: existing.y }
              : next;
            const effectivePrev = existing?.positionLocked
              ? { ...prev, x: existing.x, y: existing.y }
              : prev;
            const unchanged =
              Math.abs(effectivePrev.x - effectiveNext.x) < 0.5 &&
              Math.abs(effectivePrev.y - effectiveNext.y) < 0.5 &&
              Math.abs(effectivePrev.width - effectiveNext.width) < 0.5 &&
              Math.abs(effectivePrev.height - effectiveNext.height) < 0.5 &&
              Math.abs((effectivePrev.rotationDeg ?? 0) - (effectiveNext.rotationDeg ?? 0)) < 0.5;
            if (unchanged) return state;
            const movedPosition =
              Math.abs(effectivePrev.x - effectiveNext.x) >= 0.5 ||
              Math.abs(effectivePrev.y - effectiveNext.y) >= 0.5;
            const resized =
              Math.abs(effectivePrev.width - effectiveNext.width) >= 0.5 ||
              Math.abs(effectivePrev.height - effectiveNext.height) >= 0.5;
            const shouldRebindRoom = movedPosition || resized || effectiveNext.roomId !== undefined;
            const nextRoomId = shouldRebindRoom
              ? effectiveNext.roomId ??
                findBuildingSymbolOwnerRoomId(
                  {
                    symbolType: existing?.symbolType ?? 'column',
                    ...effectiveNext,
                    rotationDeg: effectiveNext.rotationDeg ?? existing?.rotationDeg ?? 0,
                  },
                  site.rooms
                )
              : undefined;
            const nextRoom = nextRoomId ? site.rooms.find((r) => r.id === nextRoomId) : undefined;
            const preSnap = snapshotOf({
              ...site,
              buildingSymbols: (site.buildingSymbols ?? []).map((b) =>
                b.id === id ? { ...b, ...effectivePrev } : b
              ),
            });

            const groupId = existing?.verticalCoreGroupId;
            const shouldSyncSiblings =
              Boolean(groupId) &&
              existing?.syncAcrossBuildingFloors !== false &&
              Boolean(existing && isVerticalCoreSymbolType(existing.symbolType));
            const lockedFloorSet = new Set(state.lockedSiteIds);
            const sameBuildingAsActive = (s: SiteFloorPlan): boolean =>
              site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId;

            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: state.sites.map((s) => {
                if (s.id !== state.activeSiteId) {
                  if (
                    !shouldSyncSiblings ||
                    !groupId ||
                    !sameBuildingAsActive(s) ||
                    lockedFloorSet.has(s.id)
                  ) {
                    return s;
                  }
                  const hasTarget = (s.buildingSymbols ?? []).some(
                    (b) => b.verticalCoreGroupId === groupId && b.syncAcrossBuildingFloors !== false
                  );
                  if (!hasTarget) return s;
                  const nextSibling: SiteFloorPlan = {
                    ...s,
                    buildingSymbols: (s.buildingSymbols ?? []).map((b) => {
                      if (
                        b.verticalCoreGroupId !== groupId ||
                        b.syncAcrossBuildingFloors === false
                      ) {
                        return b;
                      }
                      const updatedGeom: BuildingSymbol = {
                        ...b,
                        x: effectiveNext.x,
                        y: effectiveNext.y,
                        width: effectiveNext.width,
                        height: effectiveNext.height,
                        ...(effectiveNext.rotationDeg !== undefined
                          ? { rotationDeg: effectiveNext.rotationDeg }
                          : {}),
                      };
                      const sibRoomId = findBuildingSymbolOwnerRoomId(updatedGeom, s.rooms);
                      const sibRoom = sibRoomId
                        ? s.rooms.find((r) => r.id === sibRoomId)
                        : undefined;
                      return {
                        ...updatedGeom,
                        roomId: sibRoomId,
                        elevationLevel: sibRoom ? getRoomElevationLevel(sibRoom) : 0,
                      };
                    }),
                  };
                  return {
                    ...nextSibling,
                    buildingFootprint: syncFootprintWithFloorStructure(nextSibling),
                  };
                }

                const nextSite: SiteFloorPlan = {
                  ...s,
                  buildingSymbols: (s.buildingSymbols ?? []).map((b) =>
                    b.id === id
                      ? {
                        ...b,
                        ...effectiveNext,
                        ...(shouldRebindRoom
                          ? {
                            roomId: nextRoomId,
                            elevationLevel: nextRoom ? getRoomElevationLevel(nextRoom) : 0,
                          }
                          : {}),
                      }
                      : b
                  ),
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          }),

        syncVerticalCoreToAllFloors: (symbolId) => {
          let syncedCount = 0;
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const source = (site.buildingSymbols ?? []).find((b) => b.id === symbolId);
            if (!source || !isVerticalCoreSymbolType(source.symbolType)) return state;

            const buildingFloors = state.sites
              .filter((s) =>
                site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId
              )
              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
            const totalFloors = buildingFloors.length;
            const floorIdxById = new Map<string, number>();
            buildingFloors.forEach((fl, idx) => floorIdxById.set(fl.id, idx));
            const groupId = source.verticalCoreGroupId || uid('vcore');
            const lockedFloorSet = new Set(state.lockedSiteIds);
            const isStair = isStairSymbolType(source.symbolType);

            const nextSites = state.sites.map((s) => {
              if (!floorIdxById.has(s.id)) return s;
              const isActive = s.id === state.activeSiteId;
              if (!isActive && lockedFloorSet.has(s.id)) return s;

              const floorIdx = floorIdxById.get(s.id)!;
              const travelDir = resolveVerticalCoreTravelDirection(floorIdx, totalFloors);
              const existingList = s.buildingSymbols ?? [];
              const existingMatch = existingList.find(
                (b) =>
                  (isActive && b.id === symbolId) ||
                  (b.verticalCoreGroupId && b.verticalCoreGroupId === groupId)
              );

              syncedCount += 1;
              if (existingMatch) {
                const updatedList = existingList.map((b) => {
                  if (b.id !== existingMatch.id) return b;
                  const merged: BuildingSymbol = {
                    ...b,
                    symbolType: source.symbolType,
                    name: source.name,
                    x: source.x,
                    y: source.y,
                    width: source.width,
                    height: source.height,
                    rotationDeg: source.rotationDeg,
                    stairTurnDirection: source.stairTurnDirection,
                    hasStairwellWalls: source.hasStairwellWalls,
                    stairMaterial: source.stairMaterial,
                    stairRailingStyle: source.stairRailingStyle,
                    stairStepCount: source.stairStepCount,
                    stairHasCentralCore: source.stairHasCentralCore,
                    positionLocked: source.positionLocked,
                    verticalCoreGroupId: groupId,
                    syncAcrossBuildingFloors: true,
                    ...(isStair ? { stairTravelDirection: travelDir } : {}),
                  };
                  const ownerRoomId = findBuildingSymbolOwnerRoomId(merged, s.rooms);
                  const ownerRoom = ownerRoomId
                    ? s.rooms.find((r) => r.id === ownerRoomId)
                    : undefined;
                  return {
                    ...merged,
                    roomId: ownerRoomId,
                    elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                  };
                });
                const nextSite: SiteFloorPlan = { ...s, buildingSymbols: updatedList };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }

              const ownerRoomId = findBuildingSymbolOwnerRoomId(source, s.rooms);
              const ownerRoom = ownerRoomId
                ? s.rooms.find((r) => r.id === ownerRoomId)
                : undefined;
              const clonedCore: BuildingSymbol = {
                ...source,
                id: uid('bsym'),
                roomId: ownerRoomId,
                elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
                verticalCoreGroupId: groupId,
                syncAcrossBuildingFloors: true,
                ...(isStair
                  ? {
                    stairTravelDirection: travelDir,
                    stairFloorsSpan:
                      source.symbolType === 'stairwell'
                        ? Math.max(1, totalFloors - (s.floorNumber ?? floorIdx + 1))
                        : 1,
                  }
                  : {}),
              };
              const nextSite: SiteFloorPlan = {
                ...s,
                buildingSymbols: [...existingList, clonedCore],
              };
              return {
                ...nextSite,
                buildingFootprint: syncFootprintWithFloorStructure(nextSite),
              };
            });

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: nextSites,
            };
          });
          return syncedCount;
        },

        convertRoomToBuildingSymbol: (roomId, symbolType) => {
          const newSymId = uid('bsym');
          let createdId = '';
          const preset =
            BUILDING_SYMBOL_PRESETS.find((p) => p.symbolType === symbolType) ??
            BUILDING_SYMBOL_PRESETS[0];

          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const room = site.rooms.find((r) => r.id === roomId);
            if (!room) return state;

            const cx = Math.round(room.x + room.width / 2);
            const cy = Math.round(room.y + room.height / 2);
            const isWallOpening = isWallMountedSymbolType(symbolType);
            const finalW = isWallOpening
              ? preset.defaultWidth
              : Math.max(24, Math.round(room.width));
            const finalH = isWallOpening
              ? preset.defaultHeight
              : Math.max(18, Math.round(room.height));
            const roomElevation = getRoomElevationLevel(room);
            const inheritedDoor = room.door ?? room.doors?.[0] ?? null;
            const doorSide = inheritedDoor?.side ?? 'bottom';
            const doorSwing = inheritedDoor?.swing ?? 'inward';
            const isStair = isStairSymbolType(symbolType);
            const singleStoryExtensions = (site.buildingExtensions ?? []).filter((ext) =>
              isSingleStoryExtension(ext)
            );
            const placedInsideSingleStoryExt =
              singleStoryExtensions.length > 0 &&
              (resolveRoomExtensionWingId(room, singleStoryExtensions, site.buildingFootprint) !== null ||
                (!isPointInsideMainFootprint(cx, cy, site.buildingFootprint, 2) &&
                  singleStoryExtensions.some((ext) => isPointInExtensionWing(cx, cy, ext, 2))));
            const isVerticalCore =
              isVerticalCoreSymbolType(symbolType) && !placedInsideSingleStoryExt;
            const sameBuildingFloors = state.sites
              .filter((s) =>
                site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId
              )
              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
            const buildingFloorsCount = Math.max(1, sameBuildingFloors.length);
            const floorIdxById = new Map<string, number>();
            sameBuildingFloors.forEach((fl, idx) => floorIdxById.set(fl.id, idx));
            const verticalCoreGroupId = isVerticalCore ? uid('vcore') : undefined;
            const lockedFloorSet = new Set(state.lockedSiteIds);
            const baseName =
              room.name && room.name.trim() && !room.name.startsWith('غرفة')
                ? room.name.trim()
                : symbolType === 'gypsum_partition'
                ? room.name?.trim() || 'فواصل جبسية'
                : preset.defaultName;

            const buildConvertedForFloor = (
              targetFloor: SiteFloorPlan,
              symId: string
            ): BuildingSymbol => {
              const floorIdx = floorIdxById.get(targetFloor.id) ?? 0;
              const remainingRooms =
                targetFloor.id === site.id
                  ? targetFloor.rooms.filter((r) => r.id !== roomId)
                  : targetFloor.rooms;
              const ownerRoomId = findBuildingSymbolOwnerRoomId(
                {
                  x: cx,
                  y: cy,
                  width: finalW,
                  height: finalH,
                  rotationDeg: 0,
                  symbolType,
                },
                remainingRooms
              );
              const ownerRoom = ownerRoomId
                ? remainingRooms.find((r) => r.id === ownerRoomId)
                : undefined;
              const defaultStairSpan =
                symbolType === 'stairwell'
                  ? Math.max(1, buildingFloorsCount - (targetFloor.floorNumber ?? floorIdx + 1))
                  : 1;
              const travelDir = resolveVerticalCoreTravelDirection(floorIdx, buildingFloorsCount);

              return {
                id: symId,
                symbolType,
                name: baseName,
                x: cx,
                y: cy,
                ...(ownerRoomId ? { roomId: ownerRoomId } : {}),
                elevationLevel:
                  targetFloor.id === site.id
                    ? roomElevation
                    : ownerRoom
                    ? getRoomElevationLevel(ownerRoom)
                    : 0,
                width: finalW,
                height: finalH,
                rotationDeg: 0,
                ...(room.positionLocked ? { positionLocked: true } : {}),
                ...(room.labelStyle ? { labelStyle: { ...room.labelStyle, offsetX: undefined, offsetY: undefined } } : {}),
                ...(isStair
                  ? {
                    stairFloorsSpan: defaultStairSpan,
                    stairTurnDirection: 'cw',
                    stairTravelDirection: travelDir,
                    ...(symbolType === 'stairwell' ? { hasStairwellWalls: true } : {}),
                  }
                  : {}),
                ...(isVerticalCore && verticalCoreGroupId
                  ? {
                    verticalCoreGroupId,
                    syncAcrossBuildingFloors: true,
                  }
                  : {}),
                ...(symbolType === 'restroom'
                  ? {
                    hasRestroomWalls: true,
                    restroomDoorSide: doorSide,
                    restroomDoorSwing: doorSwing,
                  }
                  : {}),
                ...(symbolType === 'gypsum_partition'
                  ? {
                    gypsumLayout: 'enclosure' as const,
                    gypsumStyle: 'full_height' as const,
                    gypsumDoorMode:
                      room.door === null && (!room.doors || room.doors.length === 0)
                        ? ('none' as const)
                        : ('door' as const),
                    restroomDoorSide: doorSide,
                    restroomDoorSwing: doorSwing,
                  }
                  : {}),
              };
            };

            createdId = newSymId;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedBuildingSymbolId: newSymId,
              selectedBuildingSymbolIds: [newSymId],
              sites: state.sites.map((s) => {
                const isActive = s.id === state.activeSiteId;
                const shouldAddToSibling =
                  !isActive &&
                  isVerticalCore &&
                  floorIdxById.has(s.id) &&
                  !lockedFloorSet.has(s.id);
                if (!isActive && !shouldAddToSibling) return s;

                const placedSym = buildConvertedForFloor(s, isActive ? newSymId : uid('bsym'));
                if (!isActive) {
                  const nextSibling: SiteFloorPlan = {
                    ...s,
                    buildingSymbols: [...(s.buildingSymbols ?? []), placedSym],
                  };
                  return {
                    ...nextSibling,
                    buildingFootprint: syncFootprintWithFloorStructure(nextSibling),
                  };
                }

                const nextSite: SiteFloorPlan = {
                  ...s,
                  rooms: s.rooms.filter((r) => r.id !== roomId),
                  elements: s.elements.map((el) =>
                    el.roomId === roomId ? { ...el, roomId: undefined } : el
                  ),
                  desks: s.desks.map((d) =>
                    d.roomId === roomId ? { ...d, roomId: undefined } : d
                  ),
                  annotations: (s.annotations ?? []).map((ann) =>
                    ann.roomId === roomId ? { ...ann, roomId: undefined } : ann
                  ),
                  buildingSymbols: [
                    ...(s.buildingSymbols ?? []).map((b) =>
                      b.roomId === roomId ? { ...b, roomId: undefined } : b
                    ),
                    placedSym,
                  ],
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });

          return createdId;
        },

        convertBuildingSymbolToRoom: (symbolId) => {
          const newRoomId = uid('room');
          let createdId = '';
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const sym = (site.buildingSymbols ?? []).find((b) => b.id === symbolId);
            if (!sym) return state;

            const roomW = Math.max(40, Math.round(sym.width));
            const roomH = Math.max(40, Math.round(sym.height));
            const rx = Math.round(sym.x - roomW / 2);
            const ry = Math.round(sym.y - roomH / 2);
            const doorSide = sym.restroomDoorSide ?? 'bottom';
            const doorObj = createDefaultRoomDoor(doorSide, 0.5, 'single', {
              swing: sym.restroomDoorSwing ?? 'inward',
            });
            const newRoom: FloorRoom = {
              id: newRoomId,
              name: sym.name || 'غرفة',
              x: rx,
              y: ry,
              width: roomW,
              height: roomH,
              zoneKind: sym.symbolType === 'restroom' ? 'restroom' : 'room',
              elevationLevel: sym.elevationLevel ?? 0,
              door: doorObj,
              doors: [doorObj],
              ...(sym.positionLocked ? { positionLocked: true } : {}),
            };
            createdId = newRoomId;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedRoomId: newRoomId,
              selectedRoomIds: [newRoomId],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const nextSite: SiteFloorPlan = {
                  ...s,
                  rooms: [...s.rooms, newRoom],
                  buildingSymbols: (s.buildingSymbols ?? []).filter((b) => b.id !== symbolId),
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });
          return createdId;
        },

        switchSubFacility: (subFacilityId) => {
          set((state) => {
            const subFloors = state.sites.filter((s) => s.subFacilityId === subFacilityId);
            const nextSiteId = subFloors[0]?.id ?? state.activeSiteId;
            // Preserve active cableDraft sourceSwitchId across buildings so an engineer can
            // start a cable from a Switch/Cabinet in Building A and finish on Building B.
            const nextCableDraft = state.cableDraft
              ? { sourceSwitchId: state.cableDraft.sourceSwitchId, waypoints: [] }
              : null;
            return {
              activeSubFacilityId: subFacilityId,
              activeSiteId: nextSiteId,
              ...EMPTY_CANVAS_SELECTION,
              cableDraft: nextCableDraft,
              calibrationPoints: [],
              wallStartPoint: null,
              past: [],
              future: [],
            };
          });
          if (isBrowserEnv && canvasSyncTimer) {
            void flushAutoSaveToServer(false);
          }
        },

        addSubFacility: (
          name,
          code,
          floorsCount = 1,
          buildingGraphicStyle = 'auto',
          initialFootprintOptions
        ) => {
          set((state) => {
            const idx = state.subFacilities.length + 1;
            const subId = uid(`sub-${idx}`);
            const cleanCode = (code.trim() || `B${idx}`).toUpperCase();
            const count = Math.max(1, Math.min(50, Math.round(floorsCount || 1)));
            const defaultPos = getDefaultBuildingCampusPosition(idx - 1, idx);
            const normalizedAngled = normalizeAngledFacadeConfig(
              initialFootprintOptions?.angledFacade
            );
            const hasCustomFp = Boolean(
              normalizedAngled ||
                initialFootprintOptions?.widthMeters ||
                initialFootprintOptions?.heightMeters
            );
            const initWidthM = Math.max(
              1,
              Math.min(300, Number(initialFootprintOptions?.widthMeters) || 30)
            );
            const initHeightM = Math.max(
              1,
              Math.min(300, Number(initialFootprintOptions?.heightMeters) || 18)
            );
            const customBaseFp = hasCustomFp
              ? createDefaultBuildingFootprint(initWidthM, initHeightM, 25, {
                  angledFacade: normalizedAngled,
                  name: normalizedAngled ? `مسطح ${name.trim() || cleanCode} (واجهة بزاوية)` : `مسطح ${name.trim() || cleanCode}`,
                })
              : null;

            const newSub: SubFacility = {
              id: subId,
              name: name.trim() || `المرفق التابع ${idx}`,
              code: cleanCode,
              floorsCount: count,
              ...(buildingGraphicStyle && buildingGraphicStyle !== 'auto'
                ? { buildingGraphicStyle }
                : {}),
              ...(hasCustomFp
                ? {
                    exteriorWidthM: Math.round(initWidthM * 10) / 10,
                    exteriorDepthM: Math.round(initHeightM * 10) / 10,
                  }
                : {}),
              campusX: defaultPos.x,
              campusY: defaultPos.y,
            };
            const newFloors = Array.from({ length: count }, (_, fIdx) => {
              const fl = buildEmptyFloor(
                fIdx + 1,
                `${state.facility.siteCode}-${cleanCode}`,
                false,
                4,
                0,
                [],
                [],
                subId
              );
              return customBaseFp
                ? { ...fl, buildingFootprint: cloneFootprint(customBaseFp) }
                : fl;
            });
            const nextSubs = [...state.subFacilities, newSub];
            const nextSites = [...state.sites, ...newFloors];
            return {
              subFacilities: nextSubs,
              activeSubFacilityId: subId,
              sites: nextSites,
              activeSiteId: newFloors[0].id,
              facility: {
                ...state.facility,
                facilitiesCount: nextSubs.length,
                totalFloors: nextSites.length,
              },
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              past: [],
              future: [],
            };
          });
          void get().persistEntityToDb('update');
        },

        updateSubFacilityCampusLayout: (subFacilityId, patch) =>
          set((state) => ({
            subFacilities: state.subFacilities.map((sf) =>
              sf.id === subFacilityId ? { ...sf, ...patch } : sf
            ),
          })),

        setEntityMapImage: (url) =>
          set((state) => ({
            facility: {
              ...state.facility,
              entityMapUrl: url,
              entityMapOpacity: state.facility.entityMapOpacity ?? 0.9,
            },
          })),

        setEntityMapOpacity: (opacity) =>
          set((state) => ({
            facility: {
              ...state.facility,
              entityMapOpacity: Math.max(0.15, Math.min(1, opacity)),
            },
          })),

        distributeEntityMapBuildings: (mode) =>
          set((state) => {
            const coords = computeEntityMapDistribution(state.subFacilities, state.sites, mode);
            return {
              subFacilities: state.subFacilities.map((sf) => {
                const pt = coords.get(sf.id);
                return pt ? { ...sf, mapX: pt.x, mapY: pt.y } : sf;
              }),
            };
          }),

        reorderSubFacilities: (orderedSubIds, options) => {
          const syncDefaultCodes = Boolean(options?.syncDefaultCodes);
          const syncSlotPositions = options?.syncSlotPositions !== false;
          let didChange = false;
          set((state) => {
            if (state.subFacilities.length <= 1) return state;
            const byId = new Map(state.subFacilities.map((sf) => [sf.id, sf]));
            const seen = new Set<string>();
            const reordered: SubFacility[] = [];
            for (const id of orderedSubIds) {
              const sf = byId.get(id);
              if (sf && !seen.has(id)) {
                seen.add(id);
                reordered.push(sf);
              }
            }
            for (const sf of state.subFacilities) {
              if (!seen.has(sf.id)) {
                seen.add(sf.id);
                reordered.push(sf);
              }
            }

            const codedSubs = reordered.map((sf, idx) => {
              if (!syncDefaultCodes) return sf;
              const nextCode = formatSequentialBuildingCode(sf.code, idx + 1, true);
              return sf.code === nextCode ? sf : { ...sf, code: nextCode };
            });

            const updatedSubs = syncSlotPositions
              ? syncSubFacilitiesSlotPositions(
                state.subFacilities,
                codedSubs,
                captureCurrentBuildingSlots(state.subFacilities, state.sites)
              )
              : codedSubs;

            const orderChanged = updatedSubs.some((sf, idx) => {
              const prev = state.subFacilities[idx];
              return (
                !prev ||
                sf.id !== prev.id ||
                sf.code !== prev.code ||
                sf.mapX !== prev.mapX ||
                sf.mapY !== prev.mapY ||
                sf.campusX !== prev.campusX ||
                sf.campusY !== prev.campusY
              );
            });
            if (!orderChanged) return state;
            didChange = true;
            return {
              subFacilities: updatedSubs,
            };
          });
          if (didChange) {
            void get().persistEntityToDb('update');
          }
          return didChange;
        },

        moveSubFacilityNumber: (subFacilityId, targetNumber1Based, options) => {
          const subs = get().subFacilities;
          const fromIdx = subs.findIndex((sf) => sf.id === subFacilityId);
          if (fromIdx < 0 || subs.length <= 1) return false;
          const toIdx = Math.max(0, Math.min(subs.length - 1, Math.round(targetNumber1Based) - 1));
          if (fromIdx === toIdx) return false;
          const ids = subs.map((sf) => sf.id);
          const [moved] = ids.splice(fromIdx, 1);
          ids.splice(toIdx, 0, moved);
          return get().reorderSubFacilities(ids, options);
        },

        addBuildingFromExteriorPlan: (params) => {
          let createdSubId = '';
          set((state) => {
            const idx = state.subFacilities.length + 1;
            const subId = uid(`sub-${idx}`);
            createdSubId = subId;
            const cleanCode = ((params.code ?? '').trim() || `B${idx}`).toUpperCase();
            const floorsCount = Math.max(1, Math.min(50, Math.round(params.floorsCount || 1)));
            const widthM = Math.max(6, Math.min(120, Math.round(params.exteriorWidthM * 10) / 10));
            const depthM = Math.max(6, Math.min(120, Math.round(params.exteriorDepthM * 10) / 10));
            const defaultPos = getDefaultBuildingCampusPosition(idx - 1, idx);

            const newSub: SubFacility = {
              id: subId,
              name: params.name.trim() || `مبنى ${idx}`,
              code: cleanCode,
              floorsCount,
              ...(params.buildingGraphicStyle && params.buildingGraphicStyle !== 'auto'
                ? { buildingGraphicStyle: params.buildingGraphicStyle }
                : {}),
              campusX: defaultPos.x,
              campusY: defaultPos.y,
              mapX: Math.round(params.mapX),
              mapY: Math.round(params.mapY),
              exteriorWidthM: widthM,
              exteriorDepthM: depthM,
            };

            const syncedFootprint = createDefaultBuildingFootprint(widthM, depthM, 25);
            const newFloors = Array.from({ length: floorsCount }, (_, fIdx) => {
              const fl = buildEmptyFloor(
                fIdx + 1,
                `${state.facility.siteCode}-${cleanCode}`,
                false,
                4,
                0,
                [],
                [],
                subId
              );
              return {
                ...fl,
                buildingFootprint: { ...syncedFootprint },
              };
            });

            const nextSubs = [...state.subFacilities, newSub];
            const nextSites = [...state.sites, ...newFloors];
            return {
              subFacilities: nextSubs,
              sites: nextSites,
              facility: {
                ...state.facility,
                facilitiesCount: nextSubs.length,
                totalFloors: nextSites.length,
              },
            };
          });
          void get().persistEntityToDb('update');
          return createdSubId;
        },

        publishExteriorBuildingPlan: (params) => {
          let createdSubId = '';
          set((state) => {
            const idx = state.subFacilities.length + 1;
            const subId = uid(`sub-${idx}`);
            createdSubId = subId;
            const cleanCode = ((params.code ?? '').trim() || `B${idx}`).toUpperCase();
            const floorsCount = Math.max(1, Math.min(50, Math.round(params.floorsCount || 1)));
            const ppm = Math.max(10, Math.min(60, params.pixelsPerMeter ?? 25));
            const fp: BuildingFootprint = {
              x: Math.round(params.footprint.x),
              y: Math.round(params.footprint.y),
              width: Math.max(100, Math.round(params.footprint.width)),
              height: Math.max(80, Math.round(params.footprint.height)),
              name: params.footprint.name || `مسطح ${params.name.trim() || `مبنى ${idx}`}`,
              ...(params.footprint.outlinePoints && params.footprint.outlinePoints.length >= 3
                ? {
                  outlinePoints: params.footprint.outlinePoints.map((pt) => ({
                    x: Math.round(pt.x),
                    y: Math.round(pt.y),
                  })),
                }
                : {}),
            };

            const widthM = Math.max(4, Math.round((fp.width / ppm) * 10) / 10);
            const depthM = Math.max(4, Math.round((fp.height / ppm) * 10) / 10);

            // Compute clean non-overlapping positions on BOTH Interactive Map AND 2.5D Campus Master Plan
            const campusPos = getDefaultBuildingCampusPosition(idx - 1, idx);
            const existingMapPts = state.subFacilities
              .filter((sf) => typeof sf.mapX === 'number' && typeof sf.mapY === 'number')
              .map((sf) => ({ x: sf.mapX!, y: sf.mapY! }));
            let resolvedMapX = params.mapX;
            let resolvedMapY = params.mapY;
            if (resolvedMapX === undefined || resolvedMapY === undefined) {
              // Find an open well-spaced spot on the 1600×1000 interactive map
              const candidates: Point[] = [];
              const cols = 4;
              for (let slot = 0; slot < 20; slot += 1) {
                const col = slot % cols;
                const row = Math.floor(slot / cols);
                candidates.push({
                  x: 280 + col * 340 + (row % 2 === 1 ? 80 : 0),
                  y: 230 + row * 240,
                });
              }
              const openSpot =
                candidates.find((c) =>
                  existingMapPts.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= 190)
                ) ?? candidates[(idx - 1) % candidates.length];
              resolvedMapX = openSpot.x;
              resolvedMapY = openSpot.y;
            }

            const newSub: SubFacility = {
              id: subId,
              name: params.name.trim() || `مبنى ${idx}`,
              code: cleanCode,
              floorsCount,
              ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
              ...(params.buildingGraphicStyle && params.buildingGraphicStyle !== 'auto'
                ? { buildingGraphicStyle: params.buildingGraphicStyle }
                : {}),
              campusX: campusPos.x,
              campusY: campusPos.y,
              mapX: Math.round(resolvedMapX),
              mapY: Math.round(resolvedMapY),
              exteriorWidthM: widthM,
              exteriorDepthM: depthM,
            };

            // Build exterior perimeter ArchitecturalWall segments so 2.5D Isometric View extrudes the true exterior shell!
            const perimeterVerts: Point[] =
              fp.outlinePoints && fp.outlinePoints.length >= 3
                ? fp.outlinePoints.map((pt) => ({ x: fp.x + pt.x, y: fp.y + pt.y }))
                : [
                  { x: fp.x, y: fp.y },
                  { x: fp.x + fp.width, y: fp.y },
                  { x: fp.x + fp.width, y: fp.y + fp.height },
                  { x: fp.x, y: fp.y + fp.height },
                ];

            const makePerimeterWalls = (floorIdx: number): ArchitecturalWall[] =>
              perimeterVerts.map((vA, vIdx) => {
                const vB = perimeterVerts[(vIdx + 1) % perimeterVerts.length];
                return {
                  id: uid(`extw-f${floorIdx + 1}-${vIdx}`),
                  x1: vA.x,
                  y1: vA.y,
                  x2: vB.x,
                  y2: vB.y,
                };
              });

            const rawSymbols = params.exteriorSymbols ?? [];
            const newFloors: SiteFloorPlan[] = Array.from({ length: floorsCount }, (_, fIdx) => {
              const fl = buildEmptyFloor(
                fIdx + 1,
                `${state.facility.siteCode}-${cleanCode}`,
                false,
                4,
                0,
                [],
                [],
                subId
              );
              // Ground floor gets ALL drawn exterior doors/windows/elevators/HVAC; upper floors inherit windows & vertical cores
              const floorSymbols: BuildingSymbol[] = rawSymbols
                .filter(
                  (sym) =>
                    fIdx === 0 ||
                    sym.symbolType === 'window' ||
                    sym.symbolType === 'elevator' ||
                    isStairSymbolType(sym.symbolType) ||
                    (fIdx === floorsCount - 1 && sym.symbolType === 'hvac_unit')
                )
                .map((sym, sIdx) => ({
                  ...sym,
                  id: uid(`extsym-f${fIdx + 1}-${sIdx}`),
                }));

              const floorElements: NetworkElement[] = [];
              if (fIdx === 0 && params.includeFiberEntryPoint) {
                floorElements.push({
                  id: uid('fiber-er'),
                  type: 'fiber',
                  name: `ODF-${cleanCode}-ER`,
                  fiberRole: 'odf',
                  cableType: 'SMF_OS2',
                  fiberCoreCount: 24,
                  fiberConnector: 'LC',
                  scale: DEFAULT_ELEMENT_SCALE,
                  ...getDefaultHardwareMetadata('fiber'),
                  x: Math.round(params.includeFiberEntryPoint.x),
                  y: Math.round(params.includeFiberEntryPoint.y),
                });
              }

              return {
                ...fl,
                pixelsPerMeter: ppm,
                buildingFootprint: {
                  ...fp,
                  ...(fp.outlinePoints
                    ? { outlinePoints: fp.outlinePoints.map((pt) => ({ ...pt })) }
                    : {}),
                },
                walls: makePerimeterWalls(fIdx),
                buildingSymbols: floorSymbols,
                elements: floorElements,
              };
            });

            const nextSubs = [...state.subFacilities, newSub];
            const nextSites = [...state.sites, ...newFloors];
            const dest = params.destination ?? 'stay';

            return {
              subFacilities: nextSubs,
              sites: nextSites,
              activeSubFacilityId: subId,
              activeSiteId: newFloors[0].id,
              ...(dest === 'entityMap'
                ? { activePage: 'entityMap' as WorkspacePage }
                : dest === 'iso25d'
                  ? { activePage: 'canvas' as WorkspacePage, floorplanViewMode: 'iso25d' as const }
                  : dest === 'canvas2d'
                    ? {
                      activePage: 'canvas' as WorkspacePage,
                      floorplanViewMode: '2d' as const,
                      showPaletteSidebar: true,
                    }
                    : {}),
              facility: {
                ...state.facility,
                facilitiesCount: nextSubs.length,
                totalFloors: nextSites.length,
              },
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
            };
          });
          void get().persistEntityToDb('update');
          return createdSubId;
        },

        updateBuildingExteriorDimensions: (subFacilityId, patch) => {
          set((state) => {
            const targetSub = state.subFacilities.find((sf) => sf.id === subFacilityId);
            if (!targetSub) return state;
            const nextWidthM =
              patch.exteriorWidthM !== undefined
                ? Math.max(6, Math.min(120, Math.round(patch.exteriorWidthM * 10) / 10))
                : targetSub.exteriorWidthM;
            const nextDepthM =
              patch.exteriorDepthM !== undefined
                ? Math.max(6, Math.min(120, Math.round(patch.exteriorDepthM * 10) / 10))
                : targetSub.exteriorDepthM;

            const shouldSyncInterior =
              patch.syncInteriorFootprint !== false &&
              nextWidthM != null &&
              nextDepthM != null &&
              (patch.exteriorWidthM !== undefined || patch.exteriorDepthM !== undefined);

            const nextSubs = state.subFacilities.map((sf) =>
              sf.id === subFacilityId
                ? {
                  ...sf,
                  ...(nextWidthM !== undefined ? { exteriorWidthM: nextWidthM } : {}),
                  ...(nextDepthM !== undefined ? { exteriorDepthM: nextDepthM } : {}),
                  ...(patch.exteriorRotationDeg !== undefined
                    ? { exteriorRotationDeg: patch.exteriorRotationDeg }
                    : {}),
                  ...(patch.mapX !== undefined ? { mapX: Math.round(patch.mapX) } : {}),
                  ...(patch.mapY !== undefined ? { mapY: Math.round(patch.mapY) } : {}),
                }
                : sf
            );

            const nextSites = shouldSyncInterior
              ? state.sites.map((site) => {
                if (site.subFacilityId !== subFacilityId) return site;
                const ppm = site.pixelsPerMeter || 25;
                const nextFp = createDefaultBuildingFootprint(nextWidthM!, nextDepthM!, ppm);
                // Preserve existing footprint center if already positioned
                if (site.buildingFootprint) {
                  const cx = site.buildingFootprint.x + site.buildingFootprint.width / 2;
                  const cy = site.buildingFootprint.y + site.buildingFootprint.height / 2;
                  nextFp.x = Math.round((cx - nextFp.width / 2) / 10) * 10;
                  nextFp.y = Math.round((cy - nextFp.height / 2) / 10) * 10;
                  nextFp.name = site.buildingFootprint.name ?? nextFp.name;
                }
                return {
                  ...site,
                  buildingFootprint: nextFp,
                };
              })
              : state.sites;

            return {
              subFacilities: nextSubs,
              sites: nextSites,
            };
          });
          void get().persistEntityToDb('update');
        },

        enterBuildingInteriorPlan: (subFacilityId, viewMode = '2d') =>
          set((state) => {
            const buildingFloors = state.sites
              .filter((s) => s.subFacilityId === subFacilityId)
              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
            const targetFloor = buildingFloors[0];
            if (!targetFloor) return state;
            return {
              activeSubFacilityId: subFacilityId,
              activeSiteId: targetFloor.id,
              floorplanViewMode: viewMode,
              activePage: 'canvas',
              ...(viewMode === '2d' ? { showPaletteSidebar: true } : {}),
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
            };
          }),

        addExteriorSiteElement: (element) => {
          const id = uid(`ext-${element.kind}`);
          set((state) => {
            const prevPlan = state.facility.exteriorSitePlan ?? {
              pixelsPerMeter: 5,
              elements: [],
            };
            return {
              facility: {
                ...state.facility,
                exteriorSitePlan: {
                  ...prevPlan,
                  elements: [...prevPlan.elements, { ...element, id }],
                },
              },
            };
          });
          return id;
        },

        updateExteriorSiteElement: (id, patch) =>
          set((state) => {
            const prevPlan = state.facility.exteriorSitePlan;
            if (!prevPlan) return state;
            return {
              facility: {
                ...state.facility,
                exteriorSitePlan: {
                  ...prevPlan,
                  elements: prevPlan.elements.map((el) =>
                    el.id === id ? { ...el, ...patch } : el
                  ),
                },
              },
            };
          }),

        deleteExteriorSiteElement: (id) =>
          set((state) => {
            const prevPlan = state.facility.exteriorSitePlan;
            if (!prevPlan) return state;
            return {
              facility: {
                ...state.facility,
                exteriorSitePlan: {
                  ...prevPlan,
                  elements: prevPlan.elements.filter((el) => el.id !== id),
                },
              },
            };
          }),

        setExteriorSitePixelsPerMeter: (ppm) =>
          set((state) => {
            const prevPlan = state.facility.exteriorSitePlan ?? {
              pixelsPerMeter: 5,
              elements: [],
            };
            return {
              facility: {
                ...state.facility,
                exteriorSitePlan: {
                  ...prevPlan,
                  pixelsPerMeter: Math.max(2, Math.min(25, Math.round(ppm * 10) / 10)),
                },
              },
            };
          }),

        autoArrangeCampusBuildings: () =>
          set((state) => {
            const total = state.subFacilities.length;
            return {
              subFacilities: state.subFacilities.map((sf, idx) => {
                const pos = getDefaultBuildingCampusPosition(idx, total);
                return { ...sf, campusX: pos.x, campusY: pos.y };
              }),
            };
          }),

        deleteSubFacility: (subFacilityId) => {
          const currentState = get();
          const hasLockedFloorInBuilding = currentState.sites.some(
            (s) => s.subFacilityId === subFacilityId && currentState.lockedSiteIds.includes(s.id)
          );
          if (hasLockedFloorInBuilding) return;
          set((state) => {
            if (state.subFacilities.length <= 1) return state;
            const nextSubs = state.subFacilities.filter((s) => s.id !== subFacilityId);
            const removedElementIds = new Set(
              state.sites
                .filter((s) => s.subFacilityId === subFacilityId)
                .flatMap((s) => s.elements.map((el) => el.id))
            );
            const nextSites = state.sites
              .filter((s) => s.subFacilityId !== subFacilityId)
              .map((s) => {
                if (removedElementIds.size === 0) return s;
                const cleanedCables = s.cables.filter(
                  (c) =>
                    !removedElementIds.has(c.sourceSwitchId) &&
                    !removedElementIds.has(c.targetElementId)
                );
                const cleanedElements = s.elements.map((el) => {
                  const nextIds = el.connectedSwitchIds?.filter((id) => !removedElementIds.has(id));
                  const nextPrimary =
                    el.connectedSwitchId && removedElementIds.has(el.connectedSwitchId)
                      ? nextIds?.[nextIds.length - 1]
                      : el.connectedSwitchId;
                  if (
                    nextPrimary === el.connectedSwitchId &&
                    nextIds?.length === el.connectedSwitchIds?.length
                  ) {
                    return el;
                  }
                  return {
                    ...el,
                    connectedSwitchId: nextPrimary,
                    ...(el.connectedSwitchIds ? { connectedSwitchIds: nextIds ?? [] } : {}),
                  };
                });
                return {
                  ...s,
                  cables: cleanedCables,
                  elements: cleanedElements,
                };
              });
            if (nextSites.length === 0) return state;

            const nextActiveSubId =
              state.activeSubFacilityId === subFacilityId
                ? nextSubs[0].id
                : state.activeSubFacilityId;
            const activeStillExists = nextSites.some((s) => s.id === state.activeSiteId);
            const nextActiveSiteId = activeStillExists
              ? state.activeSiteId
              : nextSites.find((s) => s.subFacilityId === nextActiveSubId)?.id ?? nextSites[0].id;

            return {
              subFacilities: nextSubs,
              activeSubFacilityId: nextActiveSubId,
              sites: nextSites,
              activeSiteId: nextActiveSiteId,
              facility: {
                ...state.facility,
                facilitiesCount: nextSubs.length,
                totalFloors: nextSites.length,
              },
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
              past: [],
              future: [],
            };
          });
          void get().persistEntityToDb('update');
        },

        switchSite: (siteId) => {
          set((state) => {
            const targetSite = state.sites.find((s) => s.id === siteId);
            // Preserve active cableDraft sourceSwitchId when switching floors (same building or across buildings)
            // so an engineer can start a cable at a cabinet/switch/fiber and finish on another floor or building!
            const nextCableDraft = state.cableDraft
              ? { sourceSwitchId: state.cableDraft.sourceSwitchId, waypoints: [] }
              : null;
            return {
              activeSiteId: siteId,
              activeSubFacilityId: targetSite?.subFacilityId ?? state.activeSubFacilityId,
              ...EMPTY_CANVAS_SELECTION,
              cableDraft: nextCableDraft,
              calibrationPoints: [],
              wallStartPoint: null,
              past: [],
              future: [],
            };
          });
          if (isBrowserEnv && canvasSyncTimer) {
            void flushAutoSaveToServer(false);
          }
        },

        addSite: (name, siteCode, withSampleFloorplan) => {
          const cleanCode = (siteCode.trim() || 'FL').toUpperCase();
          set((state) => {
            const targetSubId = state.activeSubFacilityId || state.subFacilities[0]?.id;
            const floorsInSub = state.sites
              .filter((s) => (targetSubId ? s.subFacilityId === targetSubId : !s.subFacilityId))
              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
            const nextNum = floorsInSub.length + 1;
            const inherited = resolveInheritedFloorTemplate(
              targetSubId,
              state.sites,
              state.subFacilities,
              state.activeSiteId
            );
            // Collect any existing synced vertical cores (elevators & staircases) on this building's floors
            // so the newly added floor automatically inherits every elevator & staircase shaft at the exact same position!
            const verticalCoreTemplates = new Map<string, BuildingSymbol>();
            const assignedGroupBySymId = new Map<string, string>();
            for (const existingFl of floorsInSub) {
              const singleStoryExts = (existingFl.buildingExtensions ?? []).filter((ext) =>
                isSingleStoryExtension(ext)
              );
              for (const sym of existingFl.buildingSymbols ?? []) {
                if (!isVerticalCoreSymbolType(sym.symbolType) || sym.syncAcrossBuildingFloors === false) {
                  continue;
                }
                if (
                  singleStoryExts.length > 0 &&
                  resolveSymbolExtensionWingId(
                    sym,
                    singleStoryExts,
                    existingFl.buildingFootprint,
                    existingFl.rooms
                  ) !== null
                ) {
                  continue;
                }
                const gId = sym.verticalCoreGroupId || uid('vcore');
                if (!sym.verticalCoreGroupId) {
                  assignedGroupBySymId.set(sym.id, gId);
                }
                if (!verticalCoreTemplates.has(gId)) {
                  verticalCoreTemplates.set(gId, {
                    ...sym,
                    verticalCoreGroupId: gId,
                    syncAcrossBuildingFloors: true,
                  });
                }
              }
            }

            const existingFloorsWithCoreIds = floorsInSub.map((fl) => {
              const hasUpgrade = (fl.buildingSymbols ?? []).some((sym) =>
                assignedGroupBySymId.has(sym.id)
              );
              if (!hasUpgrade) return fl;
              return {
                ...fl,
                buildingSymbols: (fl.buildingSymbols ?? []).map((sym) => {
                  const newGid = assignedGroupBySymId.get(sym.id);
                  return newGid
                    ? { ...sym, verticalCoreGroupId: newGid, syncAcrossBuildingFloors: true }
                    : sym;
                }),
              };
            });

            const inheritedVerticalCores: BuildingSymbol[] = Array.from(
              verticalCoreTemplates.values()
            ).map((tmpl) => ({
              ...tmpl,
              id: uid('bsym'),
              roomId: undefined,
              elevationLevel: 0,
              syncAcrossBuildingFloors: true,
            }));

            const newSite: SiteFloorPlan = {
              id: uid('site'),
              subFacilityId: targetSubId,
              floorNumber: nextNum,
              siteCode: cleanCode,
              name: name.trim() || floorDisplayName(nextNum),
              plannedRoomsCount: 4,
              plannedDesksCount: 0,
              floorplanUrl: withSampleFloorplan ? '/sample-floorplan.svg' : null,
              floorplanOpacity: 0.95,
              pixelsPerMeter: inherited.pixelsPerMeter,
              buildingFootprint: cloneFootprint(inherited.buildingFootprint),
              rooms: [],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
              ...(inheritedVerticalCores.length > 0
                ? { buildingSymbols: inheritedVerticalCores }
                : {}),
            };
            // Automatically place the newly added floor into canonical architectural order:
            // Basements (B2, B1) -> Ground Floor (GF) -> Mezzanine (MZ) -> Upper Floors (F1, F2...) -> Annex -> Roof
            const rawSortedBuildingFloors = sortFloorsArchitecturally([
              ...existingFloorsWithCoreIds,
              newSite,
            ]);
            const totalAfterAdd = rawSortedBuildingFloors.length;
            const sortedBuildingFloors = rawSortedBuildingFloors.map((fl, idx) => {
              const travelDir = resolveVerticalCoreTravelDirection(idx, totalAfterAdd);
              const nextSymbols = (fl.buildingSymbols ?? []).map((sym) => {
                if (
                  !isStairSymbolType(sym.symbolType) ||
                  !sym.verticalCoreGroupId ||
                  sym.syncAcrossBuildingFloors === false
                ) {
                  return sym;
                }
                return {
                  ...sym,
                  stairTravelDirection: travelDir,
                  ...(sym.symbolType === 'stairwell'
                    ? { stairFloorsSpan: Math.max(1, totalAfterAdd - (idx + 1)) }
                    : {}),
                };
              });
              return {
                ...fl,
                floorNumber: idx + 1,
                ...(fl.buildingSymbols ? { buildingSymbols: nextSymbols } : {}),
              };
            });
            const buildingFloorIdSet = new Set(floorsInSub.map((f) => f.id));
            const nextSites: SiteFloorPlan[] = [];
            let insertedBuilding = false;
            for (const s of state.sites) {
              if (buildingFloorIdSet.has(s.id)) {
                if (!insertedBuilding) {
                  nextSites.push(...sortedBuildingFloors);
                  insertedBuilding = true;
                }
              } else {
                nextSites.push(s);
              }
            }
            if (!insertedBuilding) {
              nextSites.push(...sortedBuildingFloors);
            }
            return {
              sites: nextSites,
              activeSiteId: newSite.id,
              subFacilities: state.subFacilities.map((sub) =>
                sub.id === targetSubId ? { ...sub, floorsCount: sortedBuildingFloors.length } : sub
              ),
              facility: {
                ...state.facility,
                totalFloors: nextSites.length,
              },
              ...EMPTY_CANVAS_SELECTION,
              past: [],
              future: [],
            };
          });
          void get().persistEntityToDb('update');
        },

        reorderBuildingFloors: (subFacilityId, orderedSiteIds, options) => {
          const renameDefaults = options?.renameDefaultFloorNames !== false;
          let didReorder = false;
          set((state) => {
            const buildingFloors = state.sites.filter((s) =>
              subFacilityId ? s.subFacilityId === subFacilityId : !s.subFacilityId
            );
            if (buildingFloors.length < 2) return state;

            const byId = new Map(buildingFloors.map((f) => [f.id, f]));
            const reordered: SiteFloorPlan[] = [];
            for (const id of orderedSiteIds) {
              const fl = byId.get(id);
              if (fl) {
                reordered.push(fl);
                byId.delete(id);
              }
            }
            // Append any remaining floors in their original floorNumber order
            const leftovers = Array.from(byId.values()).sort(
              (a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1)
            );
            reordered.push(...leftovers);

            const basementCount = reordered.filter(
              (fl) => classifyArchitecturalFloor(fl.name, fl.siteCode).category === 'basement'
            ).length;

            const updatedBuildingFloors = reordered.map((fl, idx) => {
              const prevNum = fl.floorNumber ?? idx + 1;
              const nextNum = idx + 1;
              const isLockedFloor = state.lockedSiteIds.includes(fl.id);
              const isBasement =
                classifyArchitecturalFloor(fl.name, fl.siteCode).category === 'basement';
              const isDefaultName =
                !isBasement &&
                !isLockedFloor &&
                (fl.name.trim() === floorDisplayName(prevNum) ||
                  /^الدور\s*(الأرضي|الأول|الثاني|الثالث|الرابع|الخامس|\d+)$/.test(fl.name.trim()));
              const adjustedDisplayNum = Math.max(1, nextNum - basementCount);
              const nextName =
                renameDefaults && isDefaultName ? floorDisplayName(adjustedDisplayNum) : fl.name;
              return {
                ...fl,
                floorNumber: nextNum,
                name: nextName,
              };
            });

            const updatedMap = new Map(updatedBuildingFloors.map((f) => [f.id, f]));
            const buildingFloorIdSet = new Set(updatedBuildingFloors.map((f) => f.id));

            // Re-insert the reordered building floors in their exact new vertical sequence
            const nextSites: SiteFloorPlan[] = [];
            let insertedBuilding = false;
            for (const s of state.sites) {
              if (buildingFloorIdSet.has(s.id)) {
                if (!insertedBuilding) {
                  nextSites.push(...updatedBuildingFloors);
                  insertedBuilding = true;
                }
              } else {
                nextSites.push(updatedMap.get(s.id) ?? s);
              }
            }
            didReorder = true;
            return {
              sites: nextSites,
            };
          });
          if (didReorder) {
            void get().persistEntityToDb('update');
          }
          return didReorder;
        },

        sortBuildingFloorsArchitecturally: (subFacilityId) => {
          const state = get();
          const activeSite = state.sites.find((s) => s.id === state.activeSiteId);
          const targetSubId =
            subFacilityId !== undefined
              ? subFacilityId
              : activeSite?.subFacilityId ?? state.activeSubFacilityId ?? '';
          const buildingFloors = state.sites
            .filter((s) => (targetSubId ? s.subFacilityId === targetSubId : !s.subFacilityId))
            .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
          if (buildingFloors.length < 2) return false;

          const sorted = sortFloorsArchitecturally(buildingFloors);
          const alreadyOrdered = sorted.every(
            (fl, idx) =>
              fl.id === buildingFloors[idx].id && (fl.floorNumber ?? idx + 1) === idx + 1
          );
          if (alreadyOrdered) return false;

          return get().reorderBuildingFloors(
            targetSubId,
            sorted.map((f) => f.id),
            { renameDefaultFloorNames: false }
          );
        },

        reorderFloor: (siteId, direction, options) => {
          const state = get();
          const target = state.sites.find((s) => s.id === siteId);
          if (!target) return false;
          const subId = target.subFacilityId ?? '';
          const buildingFloors = state.sites
            .filter((s) => (subId ? s.subFacilityId === subId : !s.subFacilityId))
            .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
          const idx = buildingFloors.findIndex((f) => f.id === siteId);
          if (idx === -1) return false;
          // 'up' = move to a higher story (+1 floorNumber); 'down' = move to a lower story (-1 floorNumber)
          const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
          if (swapIdx < 0 || swapIdx >= buildingFloors.length) return false;

          const nextOrder = buildingFloors.map((f) => f.id);
          const tmp = nextOrder[idx];
          nextOrder[idx] = nextOrder[swapIdx];
          nextOrder[swapIdx] = tmp;
          return get().reorderBuildingFloors(subId, nextOrder, options);
        },

        updateActiveSiteMeta: (patch) =>
          set((state) => ({
            sites: updateCurrentSite(state.sites, state.activeSiteId, (site) => ({
              ...site,
              ...patch,
            })),
          })),

        deleteSite: (siteId) => {
          if (get().lockedSiteIds.includes(siteId)) return false;
          let didDelete = false;
          set((state) => {
            const target = state.sites.find((s) => s.id === siteId);
            if (!target) return state;
            const siblingFloors = state.sites
              .filter((s) => (s.subFacilityId || '') === (target.subFacilityId || ''))
              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
            if (siblingFloors.length <= 1 || state.sites.length <= 1) return state;

            const deletedIdx = siblingFloors.findIndex((s) => s.id === siteId);
            const removedElementIds = new Set(target.elements.map((el) => el.id));

            // Re-index remaining sibling floors sequentially (1..N) so no floorNumber gaps remain
            const remainingSiblingFloors = siblingFloors
              .filter((s) => s.id !== siteId)
              .map((s, idx) => ({
                ...s,
                floorNumber: idx + 1,
              }));
            const reindexedSiblingById = new Map(remainingSiblingFloors.map((s) => [s.id, s]));

            const remaining = state.sites
              .filter((s) => s.id !== siteId)
              .map((s) => {
                const base = reindexedSiblingById.get(s.id) ?? s;
                if (removedElementIds.size === 0) return base;
                const cleanedCables = base.cables.filter(
                  (c) =>
                    !removedElementIds.has(c.sourceSwitchId) &&
                    !removedElementIds.has(c.targetElementId)
                );
                const cleanedElements = base.elements.map((el) => {
                  const nextIds = el.connectedSwitchIds?.filter(
                    (id) => !removedElementIds.has(id)
                  );
                  const nextPrimary =
                    el.connectedSwitchId && removedElementIds.has(el.connectedSwitchId)
                      ? nextIds?.[nextIds.length - 1]
                      : el.connectedSwitchId;
                  if (
                    nextPrimary === el.connectedSwitchId &&
                    nextIds?.length === el.connectedSwitchIds?.length
                  ) {
                    return el;
                  }
                  return {
                    ...el,
                    connectedSwitchId: nextPrimary,
                    ...(el.connectedSwitchIds ? { connectedSwitchIds: nextIds ?? [] } : {}),
                  };
                });
                return {
                  ...base,
                  cables: cleanedCables,
                  elements: cleanedElements,
                };
              });

            const nextActive =
              state.activeSiteId === siteId
                ? remainingSiblingFloors[
                  Math.max(0, Math.min(deletedIdx - 1, remainingSiblingFloors.length - 1))
                ]?.id ??
                remainingSiblingFloors[0]?.id ??
                remaining[0].id
                : state.activeSiteId;

            const nextCopiedSnapshot =
              state.copiedFloorSnapshot?.sourceSiteId === siteId ? null : state.copiedFloorSnapshot;

            didDelete = true;
            return {
              sites: remaining,
              activeSiteId: nextActive,
              copiedFloorSnapshot: nextCopiedSnapshot,
              subFacilities: state.subFacilities.map((sub) =>
                sub.id === target.subFacilityId
                  ? { ...sub, floorsCount: remainingSiblingFloors.length }
                  : sub
              ),
              facility: {
                ...state.facility,
                totalFloors: remaining.length,
              },
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
              past: [],
              future: [],
            };
          });
          if (didDelete) {
            syncSitesFootprintsToBackupCache(get().sites);
            void get().persistEntityToDb('update');
          }
          return didDelete;
        },

        copyActiveFloorPlan: () => {
          const state = get();
          const active = state.sites.find((s) => s.id === state.activeSiteId);
          if (!active) return false;
          if (state.sites.length <= 1 && state.subFacilities.length <= 1) return false;

          const sourceSub = state.subFacilities.find((sf) => sf.id === active.subFacilityId);

          set({
            copiedFloorSnapshot: {
              sourceSiteId: active.id,
              subFacilityId: active.subFacilityId,
              sourceBuildingName: sourceSub?.name,
              sourceName: active.name,
              snapshot: structuredClone(active),
            },
          });
          return true;
        },

        pasteCopiedFloorPlanToActive: () => {
          const state = get();
          const copied = state.copiedFloorSnapshot;
          const target = state.sites.find((s) => s.id === state.activeSiteId);
          if (!copied || !target) return false;
          if (copied.sourceSiteId === target.id) return false;

          const updatedTarget = cloneFloorPlanIntoTarget(copied.snapshot, target);
          set({
            sites: state.sites.map((s) => (s.id === target.id ? updatedTarget : s)),
            past: [...state.past.slice(-39), snapshotOf(target)],
            future: [],
            selectedElementId: null,
            selectedCableId: null,
            selectedWallId: null,
            selectedRoomId: null,
            selectedRoomIds: [],
            selectedDeskId: null,
            selectedAnnotationId: null,
            selectedBuildingSymbolId: null,
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
          });
          return true;
        },

        cloneActiveFloorToTarget: (targetSiteId) => {
          const state = get();
          const source = state.sites.find((s) => s.id === state.activeSiteId);
          if (!source) return null;
          if (state.lockedSiteIds.includes(source.id)) return null;

          const target = targetSiteId
            ? state.sites.find((s) => s.id === targetSiteId)
            : getNextSiblingFloor(source.id, state.sites);

          if (!target || target.id === source.id) return null;
          if (state.lockedSiteIds.includes(target.id)) return null;
          if (!targetSiteId && !isSameBuildingFloor(source, target)) return null;

          const clonedTarget = cloneFloorPlanIntoTarget(source, target);
          set({
            sites: state.sites.map((s) => (s.id === target.id ? clonedTarget : s)),
            activeSiteId: target.id,
            activeSubFacilityId: target.subFacilityId ?? state.activeSubFacilityId,
            past: [snapshotOf(target)],
            future: [],
            selectedElementId: null,
            selectedCableId: null,
            selectedWallId: null,
            selectedRoomId: null,
            selectedRoomIds: [],
            selectedDeskId: null,
            selectedAnnotationId: null,
            selectedBuildingSymbolId: null,
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
          });
          return target.id;
        },

        alignBuildingFloorsCenter: () => {
          set((state) => {
            if (state.lockedSiteIds.includes(state.activeSiteId)) return state;
            const lockedSet = new Set(state.lockedSiteIds);
            const hasPinnedPieces = (s: SiteFloorPlan): boolean =>
              s.rooms.some((r) => Boolean(r.positionLocked)) ||
              (s.buildingSymbols ?? []).some((sym) => Boolean(sym.positionLocked)) ||
              s.elements.some((el) => Boolean(el.positionLocked)) ||
              s.desks.some((d) => Boolean(d.positionLocked)) ||
              (s.annotations ?? []).some((ann) => Boolean(ann.positionLocked));
            const aligned = alignAllFloorsToSharedCenter(state.sites);
            return {
              sites: state.sites.map((orig, idx) =>
                lockedSet.has(orig.id) || hasPinnedPieces(orig) ? orig : aligned[idx]
              ),
            };
          });
        },

        resetDemoWorkspace: () => {
          const demoGround = createDemoSite();
          const demoFloor1 = buildEmptyFloor(2, 'B1', false, 3, 6, [], [], 'subfac-main');
          const demoSupportFloor = buildEmptyFloor(1, 'B2', false, 3, 6, [], [], 'subfac-support');
          set({
            facility: { ...defaultDemoFacility, createdAtIso: new Date().toISOString() },
            subFacilities: defaultDemoSubFacilities.map((s) => ({ ...s })),
            activeSubFacilityId: 'subfac-main',
            hasCompletedSetup: true,
            isFacilityModalOpen: false,
            sites: [demoGround, demoFloor1, demoSupportFloor],
            activeSiteId: demoGround.id,
            toolMode: 'select',
            lockedSiteIds: [],
            isPlanLocked: false,
            selectedElementId: null,
            selectedCableId: null,
            selectedWallId: null,
            selectedRoomId: null,
            selectedDeskId: null,
            selectedAnnotationId: null,
            selectedBuildingSymbolId: null,
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
            past: [],
            future: [],
            copiedFloorSnapshot: null,
          });
          void get().persistEntityToDb(get().activeEntityId ? 'update' : 'create');
        },

        importProjectData: (bundle) => {
          const sanitizedSites = sanitizeRackDataCablesAcrossSites(bundle.sites);
          const importedLockedIds = sanitizedSites.filter((s) => s.isLocked).map((s) => s.id);
          set((state) => ({
            facility: bundle.facility,
            subFacilities: bundle.subFacilities,
            activeSubFacilityId: bundle.activeSubFacilityId,
            sites: sanitizedSites,
            activeSiteId: bundle.activeSiteId,
            deviceCatalog:
              bundle.deviceCatalog && bundle.deviceCatalog.length > 0
                ? bundle.deviceCatalog
                : state.deviceCatalog,
            deviceTypes:
              bundle.deviceTypes && bundle.deviceTypes.length > 0
                ? bundle.deviceTypes
                : state.deviceTypes,
            savedIpRanges: bundle.savedIpRanges ?? state.savedIpRanges,
            hasCompletedSetup: true,
            isFacilityModalOpen: false,
            toolMode: 'select',
            lockedSiteIds: importedLockedIds,
            isPlanLocked: importedLockedIds.includes(bundle.activeSiteId),
            selectedElementId: null,
            selectedCableId: null,
            selectedWallId: null,
            selectedRoomId: null,
            selectedDeskId: null,
            selectedAnnotationId: null,
            selectedBuildingSymbolId: null,
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
            past: [],
            future: [],
            copiedFloorSnapshot: null,
          }));
          void get().persistEntityToDb(get().activeEntityId ? 'update' : 'create');
        },

        addRoom: (roomInput) => {
          const id = uid('room');
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const resolvedElevation =
              roomInput.elevationLevel !== undefined
                ? Math.max(0, Math.min(4, Math.floor(roomInput.elevationLevel)))
                : detectStackedRoomElevationLevel(roomInput, site.rooms);
            const detectedExtId =
              roomInput.extensionWingId !== undefined
                ? roomInput.extensionWingId
                : resolveRoomExtensionWingId(
                    roomInput,
                    site.buildingExtensions,
                    site.buildingFootprint
                  ) ?? undefined;
            const newRoom: FloorRoom = {
              ...roomInput,
              ...(resolvedElevation > 0 ? { elevationLevel: resolvedElevation } : {}),
              ...(detectedExtId ? { extensionWingId: detectedExtId } : {}),
              id,
            };
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedRoomId: id,
              selectedRoomIds: [id],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                // Lock any existing unbound items onto their current rooms BEFORE adding the new room
                // so a new room drawn on top of Room 1 never steals Room 1's tools/accessories!
                const sealed = bindUnboundItemsToExistingRooms(s);
                const nextSite: SiteFloorPlan = {
                  ...sealed,
                  rooms: [...sealed.rooms, newRoom],
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });
          return id;
        },

        provisionRoomWithNetworkPoints: (params) => {
          const roomId = uid('room');
          const createdElementIds: string[] = [];
          const createdCableIds: string[] = [];

          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const resolvedElevation =
              params.room.elevationLevel !== undefined
                ? Math.max(0, Math.min(4, Math.floor(params.room.elevationLevel)))
                : detectStackedRoomElevationLevel(params.room, site.rooms);

            const detectedExtId =
              params.room.extensionWingId !== undefined
                ? params.room.extensionWingId
                : resolveRoomExtensionWingId(
                    params.room,
                    site.buildingExtensions,
                    site.buildingFootprint
                  ) ?? undefined;

            const newRoom: FloorRoom = {
              ...params.room,
              ...(resolvedElevation > 0 ? { elevationLevel: resolvedElevation } : {}),
              ...(detectedExtId ? { extensionWingId: detectedExtId } : {}),
              id: roomId,
            };

            const safeCount = Math.max(0, Math.min(32, Math.round(params.networkPointsCount || 0)));
            const preset =
              (params.outletPresetId
                ? DEVICE_CATALOG_PRESETS.find((p) => p.id === params.outletPresetId)
                : undefined) ??
              DEVICE_CATALOG_PRESETS.find((p) => p.id === 'wallbox-faceplate-single');
            const resolvedVariant: 'single' | 'dual' =
              params.jackVariant ?? preset?.patch?.jackVariant ?? 'single';

            const placements = computeRoomWallOutletPositions(
              newRoom,
              safeCount,
              site.pixelsPerMeter
            );

            const rawSourceResolved = params.sourceSwitchId
              ? resolveBuildingElement(params.sourceSwitchId, site, state.sites)
              : null;
            // Wall jacks connect strictly to a Switch (never directly to a Rack/Cabinet)
            const sourceResolved =
              rawSourceResolved?.element.type === 'rack'
                ? (() => {
                  const sw = findSwitchInsideRack(rawSourceResolved.element.id, site, state.sites);
                  return sw ? resolveBuildingElement(sw.id, site, state.sites) : null;
                })()
                : rawSourceResolved;
            const shouldRoute = Boolean(params.autoRouteCables !== false && sourceResolved);
            const rackCode =
              site.elements.find((e) => e.type === 'rack')?.rackCode ?? 'R1';
            const existingWallJacksCount = site.elements.filter((e) => e.type === 'wallJack').length;

            const newElements: NetworkElement[] = [];
            const newCables: CableLink[] = [];
            const allCablesSoFar: CableLink[] = [...site.cables];

            const cableType: CableType = params.cableType ?? 'Cat6';
            const extMethod: CableExtensionMethod =
              params.extensionMethod ??
              (sourceResolved
                ? resolveDefaultExtensionMethod(
                  cableType,
                  sourceResolved.isCrossBuilding,
                  sourceResolved.isCrossFloor
                )
                : 'conduit_wall');

            placements.forEach((pl, idx) => {
              const elId = uid('el');
              createdElementIds.push(elId);
              const portNumber = existingWallJacksCount + idx + 1;
              const jackName = formatJackLabel(site.siteCode, rackCode, portNumber);
              const el: NetworkElement = {
                id: elId,
                type: 'wallJack',
                name: jackName,
                x: pl.x,
                y: pl.y,
                roomId,
                elevationLevel: resolvedElevation,
                scale: DEFAULT_ELEMENT_SCALE,
                jackVariant: resolvedVariant,
                manufacturer: preset?.manufacturer ?? 'Panduit / Legrand',
                modelName:
                  preset?.modelName ??
                  'علبة جدارية + فيس بليت مفرد (1× RJ45 لتركيب باتش كورد)',
                partNumber: preset?.partNumber ?? 'WB-FP1-PC6',
                specsSummary:
                  preset?.specsSummary ??
                  'علبة تأسيس جدارية 86×86مم + فيس بليت RJ45 جاهز لتركيب سلك باتش كورد',
                warrantyYears: preset?.warrantyYears ?? 15,
                ...(shouldRoute && sourceResolved
                  ? { connectedSwitchId: sourceResolved.element.id }
                  : {}),
              };
              newElements.push(el);

              if (shouldRoute && sourceResolved) {
                const cabId = uid('cable');
                createdCableIds.push(cabId);
                const exteriorMeta = sourceResolved.isCrossBuilding
                  ? computeCrossBuildingExteriorAnchor({
                      currentSite: site,
                      sourceFloor: sourceResolved.floor,
                      targetPoint: { x: pl.x, y: pl.y },
                      subFacilities: state.subFacilities,
                    })
                  : null;
                const anchorPt =
                  sourceResolved.isCrossBuilding && exteriorMeta
                    ? exteriorMeta.point
                    : sourceResolved.isCrossFloor
                    ? findFloorRiserPoint(
                        site,
                        { x: sourceResolved.element.x, y: sourceResolved.element.y },
                        sourceResolved.floor,
                        { x: pl.x, y: pl.y }
                      ).point
                    : { x: sourceResolved.element.x, y: sourceResolved.element.y };

                const waypoints = computeRoomOutletConduitPath(anchorPt, pl, newRoom, idx);
                const cab: CableLink = {
                  id: cabId,
                  sourceSwitchId: sourceResolved.element.id,
                  targetElementId: elId,
                  waypoints,
                  cableType,
                  extensionMethod: extMethod,
                  ...(sourceResolved.isCrossBuilding && exteriorMeta
                    ? {
                        interBuildingMeters:
                          exteriorMeta.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS,
                        interBuildingDirectionDeg: exteriorMeta.directionDeg,
                        exteriorEntryPoint: exteriorMeta.point,
                      }
                    : {}),
                  color: pickNextCableColor(allCablesSoFar),
                };
                newCables.push(cab);
                allCablesSoFar.push(cab);
              }
            });

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              selectedRoomId: roomId,
              selectedRoomIds: [roomId],
              selectedDeskId: null,
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const sealed = bindUnboundItemsToExistingRooms(s);
                const nextSite: SiteFloorPlan = {
                  ...sealed,
                  rooms: [...sealed.rooms, newRoom],
                  elements: [...sealed.elements, ...newElements],
                  cables: [...sealed.cables, ...newCables],
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });

          return { roomId, createdElementIds, createdCableIds };
        },

        addNetworkPointsToRoom: (params) => {
          const createdElementIds: string[] = [];
          const createdCableIds: string[] = [];

          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const room = site.rooms.find((r) => r.id === params.roomId);
            if (!room) return state;

            const safeCount = Math.max(1, Math.min(32, Math.round(params.networkPointsCount || 1)));
            const preset =
              (params.outletPresetId
                ? DEVICE_CATALOG_PRESETS.find((p) => p.id === params.outletPresetId)
                : undefined) ??
              DEVICE_CATALOG_PRESETS.find((p) => p.id === 'wallbox-faceplate-single');
            const resolvedVariant: 'single' | 'dual' =
              params.jackVariant ?? preset?.patch?.jackVariant ?? 'single';

            const placements = computeRoomWallOutletPositions(room, safeCount, site.pixelsPerMeter);
            const rawSourceResolved = params.sourceSwitchId
              ? resolveBuildingElement(params.sourceSwitchId, site, state.sites)
              : null;
            // Wall jacks connect strictly to a Switch (never directly to a Rack/Cabinet)
            const sourceResolved =
              rawSourceResolved?.element.type === 'rack'
                ? (() => {
                  const sw = findSwitchInsideRack(rawSourceResolved.element.id, site, state.sites);
                  return sw ? resolveBuildingElement(sw.id, site, state.sites) : null;
                })()
                : rawSourceResolved;
            const shouldRoute = Boolean(params.autoRouteCables !== false && sourceResolved);
            const rackCode = site.elements.find((e) => e.type === 'rack')?.rackCode ?? 'R1';
            const existingWallJacksCount = site.elements.filter((e) => e.type === 'wallJack').length;
            const roomElevation = getRoomElevationLevel(room);

            const newElements: NetworkElement[] = [];
            const newCables: CableLink[] = [];
            const allCablesSoFar: CableLink[] = [...site.cables];
            const cableType: CableType = params.cableType ?? 'Cat6';
            const extMethod: CableExtensionMethod = params.extensionMethod ?? 'conduit_wall';

            placements.forEach((pl, idx) => {
              const elId = uid('el');
              createdElementIds.push(elId);
              const jackName = formatJackLabel(
                site.siteCode,
                rackCode,
                existingWallJacksCount + idx + 1
              );
              const el: NetworkElement = {
                id: elId,
                type: 'wallJack',
                name: jackName,
                x: pl.x,
                y: pl.y,
                roomId: room.id,
                elevationLevel: roomElevation,
                scale: DEFAULT_ELEMENT_SCALE,
                jackVariant: resolvedVariant,
                manufacturer: preset?.manufacturer ?? 'Panduit / Legrand',
                modelName:
                  preset?.modelName ??
                  'علبة جدارية + فيس بليت مفرد (1× RJ45 لتركيب باتش كورد)',
                partNumber: preset?.partNumber ?? 'WB-FP1-PC6',
                specsSummary:
                  preset?.specsSummary ??
                  'علبة تأسيس جدارية 86×86مم + فيس بليت RJ45 جاهز لتركيب سلك باتش كورد',
                warrantyYears: preset?.warrantyYears ?? 15,
                ...(shouldRoute && sourceResolved
                  ? { connectedSwitchId: sourceResolved.element.id }
                  : {}),
              };
              newElements.push(el);

              if (shouldRoute && sourceResolved) {
                const cabId = uid('cable');
                createdCableIds.push(cabId);
                const exteriorMeta = sourceResolved.isCrossBuilding
                  ? computeCrossBuildingExteriorAnchor({
                      currentSite: site,
                      sourceFloor: sourceResolved.floor,
                      targetPoint: { x: pl.x, y: pl.y },
                      subFacilities: state.subFacilities,
                    })
                  : null;
                const anchorPt =
                  sourceResolved.isCrossBuilding && exteriorMeta
                    ? exteriorMeta.point
                    : sourceResolved.isCrossFloor
                    ? findFloorRiserPoint(
                        site,
                        { x: sourceResolved.element.x, y: sourceResolved.element.y },
                        sourceResolved.floor,
                        { x: pl.x, y: pl.y }
                      ).point
                    : { x: sourceResolved.element.x, y: sourceResolved.element.y };
                const waypoints = computeRoomOutletConduitPath(anchorPt, pl, room, idx);
                const cab: CableLink = {
                  id: cabId,
                  sourceSwitchId: sourceResolved.element.id,
                  targetElementId: elId,
                  waypoints,
                  cableType,
                  extensionMethod: extMethod,
                  ...(sourceResolved.isCrossBuilding && exteriorMeta
                    ? {
                        interBuildingMeters:
                          exteriorMeta.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS,
                        interBuildingDirectionDeg: exteriorMeta.directionDeg,
                        exteriorEntryPoint: exteriorMeta.point,
                      }
                    : {}),
                  color: pickNextCableColor(allCablesSoFar),
                };
                newCables.push(cab);
                allCablesSoFar.push(cab);
              }
            });

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                elements: [...s.elements, ...newElements],
                cables: [...s.cables, ...newCables],
              })),
            };
          });

          return { createdElementIds, createdCableIds };
        },

        createBuildingFootprint: (widthMeters = 30, heightMeters = 18, options) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const existingFp = site.buildingFootprint ?? null;
            const resolvedOpenSpace =
              options && 'openSpace' in options
                ? normalizeOpenSpaceConfig(options.openSpace)
                : options?.preserveExistingOpenSpace !== false && existingFp?.openSpace
                ? normalizeOpenSpaceConfig(existingFp.openSpace)
                : null;
            const resolvedAngledFacade =
              options && 'angledFacade' in options
                ? normalizeAngledFacadeConfig(options.angledFacade)
                : options?.preserveExistingAngledFacade !== false && existingFp?.angledFacade
                ? normalizeAngledFacadeConfig(existingFp.angledFacade)
                : null;

            // Keep center anchored to existing slab or existing drawn rooms so resizing doesn't jump away from drawn layout
            let centerX: number | undefined;
            let centerY: number | undefined;
            if (existingFp && existingFp.width > 0 && existingFp.height > 0) {
              centerX = existingFp.x + existingFp.width / 2;
              centerY = existingFp.y + existingFp.height / 2;
            } else {
              const drawnBounds = computeExactBuildingBoundsFootprint(site, 0);
              if (drawnBounds) {
                centerX = drawnBounds.x + drawnBounds.width / 2;
                centerY = drawnBounds.y + drawnBounds.height / 2;
              }
            }

            const defaultFpName =
              existingFp?.name &&
              existingFp.name !== 'مسطح البناء' &&
              existingFp.name !== 'مسطح بناء بواجهة مائلة'
                ? existingFp.name
                : resolvedAngledFacade
                ? 'مسطح بناء بواجهة مائلة'
                : 'مسطح البناء';

            const footprint = createDefaultBuildingFootprint(
              widthMeters,
              heightMeters,
              site.pixelsPerMeter,
              {
                centerX,
                centerY,
                openSpace: resolvedOpenSpace,
                angledFacade: resolvedAngledFacade,
                name: defaultFpName,
              }
            );
            const nextSubFacilities = site.subFacilityId
              ? state.subFacilities.map((sf) =>
                sf.id === site.subFacilityId
                  ? {
                    ...sf,
                    exteriorWidthM: Math.round(widthMeters * 10) / 10,
                    exteriorDepthM: Math.round(heightMeters * 10) / 10,
                  }
                  : sf
              )
              : state.subFacilities;

            const nextSites = options?.applyToAllFloors
              ? state.sites.map((s) => {
                  if (s.id === state.activeSiteId) {
                    return {
                      ...s,
                      buildingFootprint: footprint,
                      buildingSymbols: realignBuildingAccessoriesToFootprint(
                        s.buildingSymbols,
                        s.buildingFootprint,
                        footprint
                      ),
                    };
                  }
                  if (
                    site.subFacilityId &&
                    s.subFacilityId === site.subFacilityId &&
                    !state.lockedSiteIds.includes(s.id)
                  ) {
                    const nextSiblingFp: BuildingFootprint = {
                      ...cloneFootprint(footprint, { includeOpenSpace: false }),
                      ...(s.buildingFootprint?.openSpace
                        ? { openSpace: { ...s.buildingFootprint.openSpace } }
                        : {}),
                    };
                    return {
                      ...s,
                      buildingFootprint: nextSiblingFp,
                      buildingSymbols: realignBuildingAccessoriesToFootprint(
                        s.buildingSymbols,
                        s.buildingFootprint,
                        nextSiblingFp
                      ),
                    };
                  }
                  return s;
                })
              : updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                  ...s,
                  buildingFootprint: footprint,
                  buildingSymbols: realignBuildingAccessoriesToFootprint(
                    s.buildingSymbols,
                    s.buildingFootprint,
                    footprint
                  ),
                }));

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              subFacilities: nextSubFacilities,
              sites: nextSites,
            };
          }),

        updateBuildingFootprint: (patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site || !site.buildingFootprint) return state;
            const normalizedPatch: Partial<BuildingFootprint> = {
              ...patch,
              ...('openSpace' in patch
                ? { openSpace: normalizeOpenSpaceConfig(patch.openSpace) }
                : {}),
            };
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const nextFp = s.buildingFootprint
                  ? { ...s.buildingFootprint, ...normalizedPatch }
                  : null;
                const geometryChanged =
                  'outlinePoints' in patch ||
                  'outlinePolygons' in patch ||
                  'angledFacade' in patch ||
                  'width' in patch ||
                  'height' in patch;
                return {
                  ...s,
                  buildingFootprint: nextFp,
                  ...(geometryChanged && nextFp
                    ? {
                        buildingSymbols: realignBuildingAccessoriesToFootprint(
                          s.buildingSymbols,
                          s.buildingFootprint,
                          nextFp
                        ),
                      }
                    : {}),
                };
              }),
            };
          }),

        removeBuildingFootprint: () =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            markFootprintExplicitlyRemovedInBackupCache(site.id);
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                buildingFootprint: null,
              })),
            };
          }),

        fitBuildingFootprintToBounds: (syncAllBuildingFloors = true) => {
          const state = get();
          const activeSite = state.sites.find((s) => s.id === state.activeSiteId);
          if (!activeSite) return false;
          const exact = computeExactBuildingBoundsFootprint(activeSite, 0);
          if (!exact) return false;
          const fittedFp: BuildingFootprint = {
            ...exact,
            name: 'مسطح البناء',
            autoFitToBounds: true,
          };
          const ppm = activeSite.pixelsPerMeter || 25;
          const widthM = Math.max(4, Math.round((fittedFp.width / ppm) * 10) / 10);
          const depthM = Math.max(4, Math.round((fittedFp.height / ppm) * 10) / 10);

          set((curr) => {
            const site = curr.sites.find((s) => s.id === curr.activeSiteId);
            if (!site) return curr;
            const nextSubFacilities = site.subFacilityId
              ? curr.subFacilities.map((sf) =>
                sf.id === site.subFacilityId
                  ? { ...sf, exteriorWidthM: widthM, exteriorDepthM: depthM }
                  : sf
              )
              : curr.subFacilities;
            const nextSites = curr.sites.map((s) => {
              if (s.id === site.id) {
                const nextActiveFp: BuildingFootprint = {
                  ...cloneFootprint(fittedFp, { includeOpenSpace: false }),
                  angledFacade: null,
                  ...(s.buildingFootprint?.openSpace
                    ? { openSpace: { ...s.buildingFootprint.openSpace } }
                    : {}),
                };
                return {
                  ...s,
                  buildingFootprint: nextActiveFp,
                  buildingSymbols: realignBuildingAccessoriesToFootprint(
                    s.buildingSymbols,
                    s.buildingFootprint,
                    nextActiveFp
                  ),
                };
              }
              if (
                syncAllBuildingFloors &&
                site.subFacilityId &&
                s.subFacilityId === site.subFacilityId &&
                !curr.lockedSiteIds.includes(s.id) &&
                !s.buildingFootprint?.angledFacade
              ) {
                const siblingHasOwnBuiltStructure = s.rooms.length > 0 || s.walls.length > 0;
                const siblingExact = siblingHasOwnBuiltStructure
                  ? computeExactBuildingBoundsFootprint(s, 0)
                  : null;
                const chosenSiblingFp: BuildingFootprint = {
                  ...cloneFootprint(siblingExact ?? fittedFp, { includeOpenSpace: false }),
                  autoFitToBounds: true,
                  angledFacade: null,
                  ...(s.buildingFootprint?.openSpace
                    ? { openSpace: { ...s.buildingFootprint.openSpace } }
                    : {}),
                };
                return {
                  ...s,
                  buildingFootprint: chosenSiblingFp,
                  buildingSymbols: realignBuildingAccessoriesToFootprint(
                    s.buildingSymbols,
                    s.buildingFootprint,
                    chosenSiblingFp
                  ),
                };
              }
              return s;
            });
            return {
              past: [...curr.past.slice(-39), snapshotOf(site)],
              future: [],
              subFacilities: nextSubFacilities,
              sites: nextSites,
            };
          });
          return true;
        },

        syncFootprintFromBaseFloor: () => {
          const state = get();
          const activeSite = state.sites.find((s) => s.id === state.activeSiteId);
          if (!activeSite) return false;
          const baseFloor = findReferenceBaseFloor(activeSite, state.sites);
          if (!baseFloor) return false;
          const baseFootprint = resolveFloorStructuralFootprint(baseFloor);
          if (!baseFootprint) return false;
          set((curr) => {
            const site = curr.sites.find((s) => s.id === curr.activeSiteId);
            if (!site) return curr;
            return {
              past: [...curr.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(curr.sites, curr.activeSiteId, (s) => ({
                ...s,
                pixelsPerMeter: baseFloor.pixelsPerMeter || s.pixelsPerMeter,
                buildingFootprint: {
                  ...cloneFootprint(baseFootprint, { includeOpenSpace: false }),
                  name: 'مسطح البناء (متطابق مع الدور الأول)',
                  ...(s.buildingFootprint?.openSpace
                    ? { openSpace: { ...s.buildingFootprint.openSpace } }
                    : {}),
                },
              })),
            };
          });
          return true;
        },

        addBuildingExtension: (params) => {
          const extId = uid('ext');
          let createdId = '';
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const ppm = Math.max(1, site.pixelsPerMeter || 25);
            const mainRef =
              site.buildingFootprint ??
              resolveFloorStructuralFootprint(site, 0) ??
              createDefaultBuildingFootprint(30, 18, ppm);

            const rect = computeAttachedExtensionRect({
              mainFootprint: mainRef,
              attachSide: params.attachSide,
              widthMeters: params.widthMeters,
              depthMeters: params.depthMeters,
              pixelsPerMeter: ppm,
              alignment: params.alignment ?? 'center',
              edgeOffsetMeters: params.edgeOffsetMeters ?? 0,
            });
            const existingCount = (site.buildingExtensions ?? []).length;
            const storiesCount = Math.max(1, Math.min(6, Math.round(params.storiesCount ?? 1)));
            const singleStoryOnly = params.singleStoryOnly ?? storiesCount <= 1;
            const newExt: BuildingExtensionWing = {
              id: extId,
              name:
                params.name?.trim() ||
                (existingCount === 0
                  ? 'الجزء المستحدث (دور واحد)'
                  : `الجزء المستحدث ${existingCount + 1}`),
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
              attachSide: params.attachSide,
              alignment: params.alignment ?? 'center',
              edgeOffsetMeters: params.edgeOffsetMeters ?? 0,
              storiesCount,
              singleStoryOnly,
              connectedToMainBuilding: params.connectedToMainBuilding !== false,
              connectorWidthMeters:
                params.connectorWidthMeters ?? DEFAULT_EXTENSION_CONNECTOR_WIDTH_M,
              accentColor: params.accentColor || DEFAULT_EXTENSION_ACCENT,
            };

            const populatedRooms = params.populateLayout
              ? buildExtensionWingRoomsLayout(newExt, ppm, {
                  roomsCount: params.populateLayout.roomsCount,
                  includeCorridor: params.populateLayout.includeCorridor !== false,
                  idPrefix: uid('extrm'),
                })
              : [];

            createdId = extId;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedExtensionWingId: extId,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                buildingExtensions: [...(s.buildingExtensions ?? []), newExt],
                rooms: populatedRooms.length > 0 ? [...s.rooms, ...populatedRooms] : s.rooms,
              })),
            };
          });
          return createdId;
        },

        updateBuildingExtension: (extId, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const existing = (site.buildingExtensions ?? []).find((e) => e.id === extId);
            if (!existing) return state;

            const ppm = Math.max(1, site.pixelsPerMeter || 25);
            const mainRef =
              site.buildingFootprint ?? resolveFloorStructuralFootprint(site, 0) ?? null;

            const nextAttachSide = patch.attachSide ?? existing.attachSide;
            const nextAlignment = patch.alignment ?? existing.alignment ?? 'center';
            const nextEdgeOffset =
              patch.edgeOffsetMeters !== undefined
                ? patch.edgeOffsetMeters
                : existing.edgeOffsetMeters ?? 0;
            const nextWidthM =
              patch.widthMeters !== undefined
                ? patch.widthMeters
                : patch.width !== undefined
                ? patch.width / ppm
                : existing.width / ppm;
            const nextDepthM =
              patch.depthMeters !== undefined
                ? patch.depthMeters
                : patch.height !== undefined
                ? patch.height / ppm
                : existing.height / ppm;

            const shouldReattach =
              Boolean(mainRef) &&
              (patch.attachSide !== undefined ||
                patch.alignment !== undefined ||
                patch.edgeOffsetMeters !== undefined ||
                patch.widthMeters !== undefined ||
                patch.depthMeters !== undefined);

            const geomRect = shouldReattach && mainRef
              ? computeAttachedExtensionRect({
                  mainFootprint: mainRef,
                  attachSide: nextAttachSide,
                  widthMeters: nextWidthM,
                  depthMeters: nextDepthM,
                  pixelsPerMeter: ppm,
                  alignment: nextAlignment,
                  edgeOffsetMeters: nextEdgeOffset,
                })
              : {
                  x: patch.x ?? existing.x,
                  y: patch.y ?? existing.y,
                  width: patch.width ?? Math.max(40, Math.round(nextWidthM * ppm)),
                  height: patch.height ?? Math.max(40, Math.round(nextDepthM * ppm)),
                };

            const dx = geomRect.x - existing.x;
            const dy = geomRect.y - existing.y;
            const hasShift = Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5;

            const nextStories =
              patch.storiesCount !== undefined
                ? Math.max(1, Math.min(6, Math.round(patch.storiesCount)))
                : existing.storiesCount;
            const nextSingleStory =
              patch.singleStoryOnly !== undefined
                ? patch.singleStoryOnly
                : patch.storiesCount !== undefined
                ? nextStories <= 1
                : existing.singleStoryOnly ?? nextStories <= 1;

            const { widthMeters: _wm, depthMeters: _dm, ...cleanPatch } = patch;
            void _wm;
            void _dm;
            const updatedExt: BuildingExtensionWing = {
              ...existing,
              ...cleanPatch,
              x: geomRect.x,
              y: geomRect.y,
              width: geomRect.width,
              height: geomRect.height,
              attachSide: nextAttachSide,
              alignment: nextAlignment,
              edgeOffsetMeters: nextEdgeOffset,
              storiesCount: nextStories,
              singleStoryOnly: nextSingleStory,
            };

            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const ownedRoomIds = new Set(
                  s.rooms
                    .filter((r) => resolveRoomExtensionWingId(r, [existing], s.buildingFootprint) === extId)
                    .map((r) => r.id)
                );
                const nextRooms = hasShift
                  ? s.rooms.map((r) =>
                      ownedRoomIds.has(r.id) ? { ...r, x: r.x + dx, y: r.y + dy } : r
                    )
                  : s.rooms;
                const nextDesks = hasShift
                  ? s.desks.map((d) =>
                      (d.roomId && ownedRoomIds.has(d.roomId)) ||
                      (!isPointInsideMainFootprint(d.x + d.width / 2, d.y + d.height / 2, s.buildingFootprint, 2) &&
                        isPointInExtensionWing(d.x + d.width / 2, d.y + d.height / 2, existing, 2))
                        ? { ...d, x: d.x + dx, y: d.y + dy }
                        : d
                    )
                  : s.desks;
                const movedElementIds = new Set<string>();
                const nextElements = hasShift
                  ? s.elements.map((el) => {
                      const inExt =
                        (el.roomId && ownedRoomIds.has(el.roomId)) ||
                        (!isPointInsideMainFootprint(el.x, el.y, s.buildingFootprint, 2) &&
                          isPointInExtensionWing(el.x, el.y, existing, 2));
                      if (inExt) {
                        movedElementIds.add(el.id);
                        return { ...el, x: el.x + dx, y: el.y + dy };
                      }
                      return el;
                    })
                  : s.elements;
                const nextSymbols = hasShift
                  ? (s.buildingSymbols ?? []).map((sym) =>
                      resolveSymbolExtensionWingId(sym, [existing], s.buildingFootprint, s.rooms) === extId
                        ? { ...sym, x: sym.x + dx, y: sym.y + dy }
                        : sym
                    )
                  : s.buildingSymbols;
                const nextCables = hasShift && movedElementIds.size > 0
                  ? s.cables.map((c) => {
                      if (
                        movedElementIds.has(c.sourceSwitchId) &&
                        movedElementIds.has(c.targetElementId)
                      ) {
                        return {
                          ...c,
                          waypoints: c.waypoints.map((wp) => ({ x: wp.x + dx, y: wp.y + dy })),
                        };
                      }
                      return c;
                    })
                  : s.cables;
                return {
                  ...s,
                  buildingExtensions: (s.buildingExtensions ?? []).map((e) =>
                    e.id === extId ? updatedExt : e
                  ),
                  rooms: nextRooms,
                  desks: nextDesks,
                  elements: nextElements,
                  cables: nextCables,
                  ...(nextSymbols ? { buildingSymbols: nextSymbols } : {}),
                };
              }),
            };
          }),

        removeBuildingExtension: (extId, deleteContainedRooms = false) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const targetExt = (site.buildingExtensions ?? []).find((e) => e.id === extId);
            if (!targetExt) return state;

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...(state.selectedExtensionWingId === extId ? { selectedExtensionWingId: null } : {}),
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const ownedRoomIds = new Set(
                  s.rooms
                    .filter((r) => resolveRoomExtensionWingId(r, [targetExt], s.buildingFootprint) === extId)
                    .map((r) => r.id)
                );
                const nextRooms = deleteContainedRooms
                  ? s.rooms.filter((r) => !ownedRoomIds.has(r.id))
                  : s.rooms.map((r) =>
                      r.extensionWingId === extId ? { ...r, extensionWingId: undefined } : r
                    );
                return {
                  ...s,
                  buildingExtensions: (s.buildingExtensions ?? []).filter((e) => e.id !== extId),
                  rooms: nextRooms,
                  ...(deleteContainedRooms
                    ? {
                        elements: s.elements.map((el) =>
                          el.roomId && ownedRoomIds.has(el.roomId) ? { ...el, roomId: undefined } : el
                        ),
                        desks: s.desks.map((d) =>
                          d.roomId && ownedRoomIds.has(d.roomId) ? { ...d, roomId: undefined } : d
                        ),
                      }
                    : {}),
                };
              }),
            };
          }),

        populateBuildingExtension: (extId, options) => {
          const createdIds: string[] = [];
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const ext = (site.buildingExtensions ?? []).find((e) => e.id === extId);
            if (!ext) return state;

            const newRooms = buildExtensionWingRoomsLayout(ext, site.pixelsPerMeter || 25, {
              roomsCount: options?.roomsCount ?? 2,
              includeCorridor: options?.includeCorridor !== false,
              idPrefix: uid('extrm'),
            });
            newRooms.forEach((r) => createdIds.push(r.id));

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const baseRooms = options?.replaceExisting
                  ? s.rooms.filter(
                      (r) => resolveRoomExtensionWingId(r, [ext], s.buildingFootprint) !== extId
                    )
                  : s.rooms;
                return {
                  ...s,
                  rooms: [...baseRooms, ...newRooms],
                };
              }),
            };
          });
          return createdIds;
        },

        addRoomToExtension: (extId, zoneKind = 'room') => {
          const newRoomId = uid('room');
          let createdId = '';
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const ext = (site.buildingExtensions ?? []).find((e) => e.id === extId);
            if (!ext) return state;

            const ppm = Math.max(1, site.pixelsPerMeter || 25);
            const existingInExt = site.rooms.filter(
              (r) => resolveRoomExtensionWingId(r, [ext], site.buildingFootprint) === extId
            );
            const isCorridor = zoneKind === 'corridor';
            const isHorizAttach = ext.attachSide === 'right' || ext.attachSide === 'left';

            let rx: number;
            let ry: number;
            let rw: number;
            let rh: number;

            if (isCorridor) {
              const corrThick = Math.max(
                36,
                Math.round(
                  Math.min(
                    (ext.connectorWidthMeters || DEFAULT_EXTENSION_CONNECTOR_WIDTH_M) * ppm,
                    (isHorizAttach ? ext.height : ext.width) * 0.34
                  )
                )
              );
              if (isHorizAttach) {
                rx = Math.round(ext.x);
                ry = Math.round(ext.y + (ext.height - corrThick) / 2);
                rw = Math.round(ext.width);
                rh = corrThick;
              } else {
                rx = Math.round(ext.x + (ext.width - corrThick) / 2);
                ry = Math.round(ext.y);
                rw = corrThick;
                rh = Math.round(ext.height);
              }
            } else {
              rw = Math.max(50, Math.min(Math.round(ext.width * 0.48), Math.round(4.5 * ppm)));
              rh = Math.max(46, Math.min(Math.round(ext.height * 0.44), Math.round(4 * ppm)));
              const cols = Math.max(1, Math.floor(ext.width / Math.max(40, rw)));
              const idx = existingInExt.filter((r) => r.zoneKind !== 'corridor').length;
              const col = idx % cols;
              const row = Math.floor(idx / cols);
              rx = Math.min(Math.round(ext.x + ext.width - rw), Math.round(ext.x + col * rw));
              ry = Math.min(Math.round(ext.y + ext.height - rh), Math.round(ext.y + row * rh));
            }

            const doorObj = isCorridor
              ? null
              : createDefaultRoomDoor(
                  ext.attachSide === 'right'
                    ? 'left'
                    : ext.attachSide === 'left'
                    ? 'right'
                    : ext.attachSide === 'front'
                    ? 'top'
                    : 'bottom',
                  0.5,
                  'single',
                  { swing: 'inward' }
                );
            const newRoom: FloorRoom = {
              id: newRoomId,
              name: isCorridor
                ? `ممر ربط ${ext.name}`
                : `غرفة ${ext.name} ${existingInExt.filter((r) => r.zoneKind !== 'corridor').length + 1}`,
              x: rx,
              y: ry,
              width: rw,
              height: rh,
              zoneKind,
              elevationLevel: 0,
              extensionWingId: extId,
              door: doorObj,
              doors: doorObj ? [doorObj] : [],
            };
            createdId = newRoomId;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedRoomId: newRoomId,
              selectedRoomIds: [newRoomId],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                rooms: [...s.rooms, newRoom],
              })),
            };
          });
          return createdId;
        },

        createExtensionFromRooms: (roomIds, name) => {
          const extId = uid('ext');
          let createdId = '';
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const targetSet = new Set(roomIds.filter(Boolean));
            const picked = site.rooms.filter((r) => targetSet.has(r.id));
            if (picked.length === 0) return state;

            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            for (const r of picked) {
              if (r.outlinePoints && r.outlinePoints.length >= 3) {
                for (const pt of r.outlinePoints) {
                  minX = Math.min(minX, r.x + pt.x);
                  minY = Math.min(minY, r.y + pt.y);
                  maxX = Math.max(maxX, r.x + pt.x);
                  maxY = Math.max(maxY, r.y + pt.y);
                }
              } else {
                minX = Math.min(minX, r.x);
                minY = Math.min(minY, r.y);
                maxX = Math.max(maxX, r.x + r.width);
                maxY = Math.max(maxY, r.y + r.height);
              }
            }
            if (!Number.isFinite(minX)) return state;
            const rect = {
              x: Math.round(minX),
              y: Math.round(minY),
              width: Math.max(40, Math.round(maxX - minX)),
              height: Math.max(40, Math.round(maxY - minY)),
            };
            const attachSide = inferAttachmentSideFromRect(rect, site.buildingFootprint);
            const existingCount = (site.buildingExtensions ?? []).length;
            const newExt: BuildingExtensionWing = {
              id: extId,
              name:
                name?.trim() ||
                (existingCount === 0
                  ? 'الجزء المستحدث (دور واحد)'
                  : `الجزء المستحدث ${existingCount + 1}`),
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
              attachSide,
              alignment: 'custom',
              storiesCount: 1,
              singleStoryOnly: true,
              connectedToMainBuilding: true,
              connectorWidthMeters: DEFAULT_EXTENSION_CONNECTOR_WIDTH_M,
              accentColor: DEFAULT_EXTENSION_ACCENT,
            };
            createdId = extId;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedExtensionWingId: extId,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const nextSite: SiteFloorPlan = {
                  ...s,
                  buildingExtensions: [...(s.buildingExtensions ?? []), newExt],
                  rooms: s.rooms.map((r) =>
                    targetSet.has(r.id)
                      ? { ...r, extensionWingId: extId, elevationLevel: 0 }
                      : r
                  ),
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });
          return createdId;
        },

        assignRoomsToExtension: (roomIds, extensionWingId) =>
          set((state) => {
            const targetSet = new Set(roomIds.filter(Boolean));
            if (targetSet.size === 0) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const nextSite: SiteFloorPlan = {
                  ...s,
                  rooms: s.rooms.map((r) =>
                    targetSet.has(r.id)
                      ? {
                          ...r,
                          extensionWingId: extensionWingId || undefined,
                          ...(extensionWingId ? { elevationLevel: 0 } : {}),
                        }
                      : r
                  ),
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          }),

        quickInsertNextPlannedRoom: () => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          if (!site) return;

          const index = site.rooms.filter((r) => r.zoneKind !== 'corridor').length + 1;
          const plannedTotal = Math.max(index, site.plannedRoomsCount || 4);
          const roomColumns = Math.max(1, Math.min(4, plannedTotal));
          const roomRows = Math.max(1, Math.ceil(plannedTotal / roomColumns));
          const fp = site.buildingFootprint;
          const gap = fp ? 12 : 20;
          const roomW = fp
            ? Math.max(70, Math.floor((fp.width - 28 - (roomColumns - 1) * gap) / roomColumns))
            : 215;
          const roomH = fp
            ? Math.max(64, Math.floor((fp.height - 28 - (roomRows - 1) * gap) / roomRows))
            : 185;
          const totalGridW = roomColumns * roomW + (roomColumns - 1) * gap;
          const totalGridH = roomRows * roomH + (roomRows - 1) * gap;
          const startX = fp
            ? Math.round(fp.x + (fp.width - totalGridW) / 2)
            : Math.max(40, Math.round((1200 - totalGridW) / 2 / 10) * 10);
          const startY = fp
            ? Math.round(fp.y + (fp.height - totalGridH) / 2)
            : Math.max(40, Math.round((760 - totalGridH) / 2 / 10) * 10);

          const col = (index - 1) % roomColumns;
          const row = Math.floor((index - 1) / roomColumns);

          state.addRoom({
            name: `غرفة ${index}`,
            x: startX + col * (roomW + gap),
            y: startY + row * (roomH + gap),
            width: roomW,
            height: roomH,
          });
          state.setToolMode('select');
        },

        quickInsertCorridor: (orientation = 'horizontal') => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          if (!site) return '';
          const placement = computeNextCorridorPlacement(site.rooms, orientation);
          const createdId = state.addRoom(placement);
          state.setToolMode('select');
          return createdId;
        },

        generateRoomsOnActiveFloor: (roomsCount, desksCount, options) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const { rooms, desks, footprint } = buildAutoRoomLayout(roomsCount, desksCount, uid, {
              ...options,
              footprint: site.buildingFootprint,
            });
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                plannedRoomsCount: roomsCount,
                plannedDesksCount: desksCount,
                buildingFootprint: footprint,
                rooms,
                desks,
              })),
            };
          }),

        distributeNetworkOnActiveFloor: () => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          if (!site) return 0;

          const sub = state.subFacilities.find((sf) => sf.id === site.subFacilityId);
          const siteCode = site.siteCode || sub?.code || state.facility.siteCode || 'HQ';
          const { addedElements, addedCables } = computeNetworkDistributionPlan(
            site,
            siteCode,
            uid,
            DEFAULT_ELEMENT_SCALE
          );

          if (addedElements.length === 0 && addedCables.length === 0) return 0;

          const enrichedElements = addedElements.map((el) => ({
            ...el,
            ...getDefaultHardwareMetadata(el.type, {
              ports: el.ports,
              isPoe: el.isPoe,
              jackVariant: el.jackVariant,
              powerWatts: el.powerWatts,
            }),
          }));

          set({
            past: [...state.past.slice(-39), snapshotOf(site)],
            future: [],
            sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
              ...s,
              elements: [...s.elements, ...enrichedElements],
              cables: [...s.cables, ...addedCables],
            })),
          });
          return addedElements.length;
        },

        updateRoom: (id, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const prevRoom = s.rooms.find((r) => r.id === id);
                let updatedRoom: FloorRoom | undefined;
                const nextRooms = s.rooms.map((r) => {
                  if (r.id !== id) return r;
                  const merged: FloorRoom = { ...r, ...patch };
                  // Keep multi-door `doors` and legacy single `door` strictly synchronized!
                  if ('doors' in patch && Array.isArray(patch.doors)) {
                    merged.doors = patch.doors;
                    merged.door = patch.doors[0] ?? null;
                  } else if ('door' in patch) {
                    if (patch.door) {
                      const existingRest = Array.isArray(r.doors) ? r.doors.slice(1) : [];
                      merged.doors = [patch.door, ...existingRest];
                      merged.door = patch.door;
                    } else {
                      merged.doors = [];
                      merged.door = null;
                    }
                  }
                  updatedRoom = merged;
                  return merged;
                });
                const boundaryEdited =
                  'outlinePoints' in patch || 'angledFacade' in patch || 'openWallEdges' in patch;
                const nextSymbols =
                  boundaryEdited && prevRoom && updatedRoom
                    ? realignRoomWallAccessories(s.buildingSymbols, prevRoom, updatedRoom)
                    : s.buildingSymbols;
                const nextSite: SiteFloorPlan = {
                  ...s,
                  rooms: nextRooms,
                  buildingSymbols: nextSymbols,
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          }),

        setRoomsDepartment: (roomIds, departmentName, departmentColor) =>
          set((state) => {
            const uniqueIds = new Set(roomIds.filter(Boolean));
            if (uniqueIds.size === 0) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const cleanName = departmentName?.trim() || undefined;
            const cleanColor = departmentColor?.trim() || undefined;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                rooms: s.rooms.map((r) =>
                  uniqueIds.has(r.id)
                    ? {
                      ...r,
                      departmentName: cleanName,
                      departmentColor: cleanColor,
                    }
                    : r
                ),
              })),
            };
          }),

        moveRoomWithContents: (roomId, dx, dy, membership, pushUndo = false) =>
          set((state) => {
            if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const resolvedMembership = membership ?? collectRoomMoveMembership(site, roomId);
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const moved = translateRoomWithMembership(s, resolvedMembership, dx, dy);
                return {
                  ...moved,
                  buildingFootprint: syncFootprintWithFloorStructure(moved),
                };
              }),
            };
          }),

        commitRoomMoveWithContents: (roomId, totalDx, totalDy, membership) =>
          set((state) => {
            if (Math.abs(totalDx) < 0.5 && Math.abs(totalDy) < 0.5) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const resolvedMembership =
              membership && membership.roomId === roomId
                ? membership
                : collectRoomMoveMembership(site, roomId);
            const preDragBase = translateRoomWithMembership(
              site,
              resolvedMembership,
              -totalDx,
              -totalDy
            );
            const preDragSite: SiteFloorPlan = {
              ...preDragBase,
              buildingFootprint: syncFootprintWithFloorStructure(preDragBase),
            };
            // Auto-sync room's extensionWingId if dragged into or out of an extension wing
            const hasExtensions = (site.buildingExtensions?.length ?? 0) > 0;
            return {
              past: [...state.past.slice(-39), snapshotOf(preDragSite)],
              future: [],
              ...(hasExtensions
                ? {
                    sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                      ...s,
                      rooms: s.rooms.map((r) => {
                        if (r.id !== roomId) return r;
                        const cx = r.x + r.width / 2;
                        const cy = r.y + r.height / 2;
                        if (isPointInsideMainFootprint(cx, cy, s.buildingFootprint, 2)) {
                          return r.extensionWingId ? { ...r, extensionWingId: undefined } : r;
                        }
                        const hitExt = (s.buildingExtensions ?? []).find((ext) =>
                          isPointInExtensionWing(cx, cy, ext, 2)
                        );
                        if (hitExt && r.extensionWingId !== hitExt.id) {
                          return { ...r, extensionWingId: hitExt.id, elevationLevel: 0 };
                        }
                        return r;
                      }),
                    })),
                  }
                : {}),
            };
          }),

        moveEntireBuilding: (dx, dy, pushUndo = false) =>
          set((state) => {
            if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            // Shift ALL sibling floors of the same building together so upper stories stay pinned directly above lower stories!
            const targetSubId = site.subFacilityId;
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: state.sites.map((s) => {
                const isSameBuilding = targetSubId
                  ? s.subFacilityId === targetSubId
                  : s.id === state.activeSiteId;
                return isSameBuilding ? translateEntireBuildingFloor(s, dx, dy) : s;
              }),
            };
          }),

        commitEntireBuildingMove: (totalDx, totalDy) =>
          set((state) => {
            if (Math.abs(totalDx) < 0.5 && Math.abs(totalDy) < 0.5) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const preDragSite = translateEntireBuildingFloor(site, -totalDx, -totalDy);
            return {
              past: [...state.past.slice(-39), snapshotOf(preDragSite)],
              future: [],
            };
          }),

        commitRoomGeometry: (id, prev, next) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const prevOutlineJson = prev.outlinePoints ? JSON.stringify(prev.outlinePoints) : '';
            const nextOutlineJson = next.outlinePoints ? JSON.stringify(next.outlinePoints) : '';
            const unchanged =
              Math.abs(prev.x - next.x) < 0.5 &&
              Math.abs(prev.y - next.y) < 0.5 &&
              Math.abs(prev.width - next.width) < 0.5 &&
              Math.abs(prev.height - next.height) < 0.5 &&
              prevOutlineJson === nextOutlineJson;
            if (unchanged) return state;

            const preSnap = snapshotOf({
              ...site,
              rooms: site.rooms.map((r) => (r.id === id ? { ...r, ...prev } : r)),
            });

            // Every component is an independent piece: moving or resizing a room moves ONLY that room piece itself.
            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const nextSite: SiteFloorPlan = {
                  ...s,
                  rooms: s.rooms.map((r) => (r.id === id ? { ...r, ...next } : r)),
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          }),

        reorderRoom: (id, action) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site || site.rooms.length < 2) return state;
            const idx = site.rooms.findIndex((r) => r.id === id);
            if (idx === -1) return state;

            const target = site.rooms[idx];
            let nextRooms: FloorRoom[] | null = null;

            if (action === 'toFront') {
              if (idx === site.rooms.length - 1) return state;
              nextRooms = [...site.rooms.filter((r) => r.id !== id), target];
            } else if (action === 'toBack') {
              if (idx === 0) return state;
              nextRooms = [target, ...site.rooms.filter((r) => r.id !== id)];
            } else if (action === 'forward') {
              if (idx === site.rooms.length - 1) return state;
              nextRooms = [...site.rooms];
              const swap = nextRooms[idx + 1];
              nextRooms[idx + 1] = target;
              nextRooms[idx] = swap;
            } else if (action === 'backward') {
              if (idx === 0) return state;
              nextRooms = [...site.rooms];
              const swap = nextRooms[idx - 1];
              nextRooms[idx - 1] = target;
              nextRooms[idx] = swap;
            }

            if (!nextRooms) return state;

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                rooms: nextRooms!,
              })),
            };
          }),

        mergeRooms: (roomIds, options) => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          if (!site) return null;
          const idSet = new Set(roomIds);
          const targets = site.rooms.filter((r) => idSet.has(r.id));
          if (targets.length < 2) return null;

          const mergedId = uid('room');
          const mergedRes = mergeRoomsGeometry(targets, {
            mode: options?.mode ?? 'exact',
            zoneKind: options?.zoneKind ?? 'space',
            name: options?.name,
            id: mergedId,
          });
          if (!mergedRes) return null;

          const firstIdx = site.rooms.findIndex((r) => idSet.has(r.id));
          const remainingRooms = site.rooms.filter((r) => !idSet.has(r.id));
          const insertAt = Math.max(0, Math.min(remainingRooms.length, firstIdx));
          const nextRooms = [
            ...remainingRooms.slice(0, insertAt),
            mergedRes.room,
            ...remainingRooms.slice(insertAt),
          ];

          set({
            past: [...state.past.slice(-39), snapshotOf(site)],
            future: [],
            selectedRoomId: mergedId,
            selectedRoomIds: [mergedId],
            selectedDeskId: null,
            selectedElementId: null,
            selectedCableId: null,
            selectedWallId: null,
            selectedAnnotationId: null,
            selectedBuildingSymbolId: null,
            sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
              ...s,
              rooms: nextRooms,
              desks: s.desks.map((d) =>
                d.roomId && idSet.has(d.roomId) ? { ...d, roomId: mergedId } : d
              ),
              elements: s.elements.map((el) =>
                el.roomId && idSet.has(el.roomId) ? { ...el, roomId: mergedId } : el
              ),
              buildingSymbols: (s.buildingSymbols ?? []).map((sym) =>
                sym.roomId && idSet.has(sym.roomId) ? { ...sym, roomId: mergedId } : sym
              ),
              annotations: (s.annotations ?? []).map((ann) =>
                ann.roomId && idSet.has(ann.roomId) ? { ...ann, roomId: mergedId } : ann
              ),
            })),
          });
          return mergedId;
        },

        addDesk: (x, y, explicitRoomId) => {
          const id = uid('desk');
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const containingRoomId = explicitRoomId ?? findContainingRoomId(x, y, site.rooms);
            const nextNum = site.desks.length + 1;
            const newDesk: EmployeeDesk = {
              id,
              name: `مكتب ${nextNum}`,
              roomId: containingRoomId,
              x,
              y,
              width: DEFAULT_DESK_WIDTH,
              height: DEFAULT_DESK_HEIGHT,
              rotationDeg: 0,
              requiredJacks: 2,
            };
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              selectedDeskId: id,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedElementId: null,
              selectedCableId: null,
              selectedWallId: null,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                desks: [...s.desks, newDesk],
              })),
            };
          });
          return id;
        },

        addDeskInsideRoom: (roomId) => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          const room = site?.rooms.find((r) => r.id === roomId);
          if (!site || !room) return '';

          const desksInRoom = site.desks.filter((d) => d.roomId === roomId).length;
          const cols = Math.max(1, Math.floor((room.width - 30) / 64));
          const col = desksInRoom % cols;
          const row = Math.floor(desksInRoom / cols);
          const x = Math.min(room.x + room.width - 30, room.x + 36 + col * 64);
          const y = Math.min(room.y + room.height - 24, room.y + 66 + row * 52);

          return state.addDesk(x, y, roomId);
        },

        updateDesk: (id, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                desks: s.desks.map((d) => {
                  if (d.id !== id) return d;
                  const safePatch: Partial<EmployeeDesk> = { ...patch };
                  if (d.positionLocked && patch.positionLocked !== false) {
                    delete safePatch.x;
                    delete safePatch.y;
                  }
                  return { ...d, ...safePatch };
                }),
              })),
            };
          }),

        commitDeskPosition: (id, prevX, prevY, newX, newY) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const existingDesk = site.desks.find((d) => d.id === id);
            if (existingDesk?.positionLocked) return state;
            if (Math.abs(prevX - newX) < 0.5 && Math.abs(prevY - newY) < 0.5) {
              return state;
            }
            const newRoomId = findContainingRoomId(newX, newY, site.rooms);
            const preSnap = snapshotOf({
              ...site,
              desks: site.desks.map((d) =>
                d.id === id ? { ...d, x: prevX, y: prevY } : d
              ),
            });
            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                desks: s.desks.map((d) =>
                  d.id === id ? { ...d, x: newX, y: newY, roomId: newRoomId } : d
                ),
              })),
            };
          }),

        commitDeskGeometry: (id, prev, next) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const unchanged =
              Math.abs(prev.x - next.x) < 0.5 &&
              Math.abs(prev.y - next.y) < 0.5 &&
              Math.abs(prev.width - next.width) < 0.5 &&
              Math.abs(prev.height - next.height) < 0.5;
            if (unchanged) return state;
            const newRoomId = findContainingRoomId(next.x, next.y, site.rooms);
            const preSnap = snapshotOf({
              ...site,
              desks: site.desks.map((d) => (d.id === id ? { ...d, ...prev } : d)),
            });
            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                desks: s.desks.map((d) =>
                  d.id === id ? { ...d, ...next, roomId: newRoomId } : d
                ),
              })),
            };
          }),

        setCalibrationPoints: (points) => {
          if (get().isPlanLocked && points.length > 0) return;
          set({ calibrationPoints: points });
        },

        applyScaleCalibration: (realMeters, pixelDistance) => {
          if (realMeters <= 0 || pixelDistance <= 0) return;
          const newRatio = pixelDistance / realMeters;
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              calibrationPoints: [],
              toolMode: 'select',
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                pixelsPerMeter: newRatio,
              })),
            };
          });
        },

        setWallStartPoint: (pt) => {
          if (get().isPlanLocked && pt !== null) return;
          set({ wallStartPoint: pt });
        },

        addWall: (x1, y1, x2, y2, options) => {
          const wallId = uid('wall');
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const containingRoomId =
              options?.roomId ?? findContainingRoomId(mx, my, site.rooms, 4);
            const containingRoom = containingRoomId
              ? site.rooms.find((r) => r.id === containingRoomId)
              : undefined;
            const resolvedElev =
              options?.elevationLevel ??
              (containingRoom ? getRoomElevationLevel(containingRoom) : 0);
            const wallKind: ArchitecturalWallKind = options?.wallKind ?? 'solid';
            const thicknessCm =
              options?.thicknessCm ?? WALL_KIND_SPECS[wallKind].defaultThicknessCm;
            const wall: ArchitecturalWall = {
              id: wallId,
              x1,
              y1,
              x2,
              y2,
              wallKind,
              thicknessCm,
              ...(containingRoomId ? { roomId: containingRoomId } : {}),
              ...(resolvedElev > 0 ? { elevationLevel: resolvedElev } : {}),
            };
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              wallStartPoint: null,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => {
                const nextSite: SiteFloorPlan = {
                  ...s,
                  walls: [...s.walls, wall],
                };
                return {
                  ...nextSite,
                  buildingFootprint: syncFootprintWithFloorStructure(nextSite),
                };
              }),
            };
          });
          return wallId;
        },

        splitRoomByWall: (wallId) => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          if (!site) return false;
          const wall = site.walls.find((w) => w.id === wallId);
          if (!wall) return false;
          const split = findSplittableRoomForWall(wall, site.rooms, site.pixelsPerMeter);
          if (!split) return false;

          const orig = split.targetRoom;
          const isCorridor = orig.zoneKind === 'corridor';
          const roomAId = orig.id;
          const roomBId = uid('room');
          const baseName = orig.name.replace(/\s*\(1\)\s*$/, '').trim() || 'غرفة';
          const roomA: FloorRoom = {
            ...orig,
            id: roomAId,
            name: `${baseName} (1)`,
            x: split.halfA.x,
            y: split.halfA.y,
            width: split.halfA.width,
            height: split.halfA.height,
            outlinePoints: undefined,
            angledFacade: undefined,
          };
          const roomB: FloorRoom = {
            ...orig,
            id: roomBId,
            name: `${baseName} (2)`,
            x: split.halfB.x,
            y: split.halfB.y,
            width: split.halfB.width,
            height: split.halfB.height,
            outlinePoints: undefined,
            angledFacade: undefined,
            door: undefined,
            doors: undefined,
          };

          const inHalfB = (ptX: number, ptY: number) =>
            split.axis === 'vertical' ? ptX >= split.cutCoord : ptY >= split.cutCoord;

          set((curr) => {
            const currSite = curr.sites.find((s) => s.id === curr.activeSiteId);
            if (!currSite) return curr;
            return {
              past: [...curr.past.slice(-39), snapshotOf(currSite)],
              future: [],
              selectedWallId: null,
              selectedWallIds: [],
              selectedRoomId: roomAId,
              selectedRoomIds: [roomAId],
              sites: updateCurrentSite(curr.sites, curr.activeSiteId, (s) => {
                const nextRooms = s.rooms.flatMap((r) =>
                  r.id === orig.id ? [roomA, roomB] : [r]
                );
                const nextDesks = s.desks.map((d) =>
                  d.roomId === orig.id ? { ...d, roomId: inHalfB(d.x, d.y) ? roomBId : roomAId } : d
                );
                const nextElements = s.elements.map((el) =>
                  el.roomId === orig.id
                    ? { ...el, roomId: inHalfB(el.x, el.y) ? roomBId : roomAId }
                    : el
                );
                const nextSymbols = (s.buildingSymbols ?? []).map((sym) =>
                  sym.roomId === orig.id
                    ? { ...sym, roomId: inHalfB(sym.x, sym.y) ? roomBId : roomAId }
                    : sym
                );
                const nextAnnotations = (s.annotations ?? []).map((ann) =>
                  ann.roomId === orig.id
                    ? { ...ann, roomId: inHalfB(ann.x, ann.y) ? roomBId : roomAId }
                    : ann
                );
                const nextWalls = isCorridor
                  ? s.walls
                  : s.walls.filter((w) => w.id !== wallId);
                return {
                  ...s,
                  rooms: nextRooms,
                  desks: nextDesks,
                  elements: nextElements,
                  buildingSymbols: nextSymbols,
                  annotations: nextAnnotations,
                  walls: nextWalls,
                };
              }),
            };
          });
          return true;
        },

        updateWallEndpoints: (wallId, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                walls: s.walls.map((w) => (w.id === wallId ? { ...w, ...patch } : w)),
              })),
            };
          }),

        commitWallEndpoints: (wallId, prev, next) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const unchanged =
              Math.abs(prev.x1 - next.x1) < 0.5 &&
              Math.abs(prev.y1 - next.y1) < 0.5 &&
              Math.abs(prev.x2 - next.x2) < 0.5 &&
              Math.abs(prev.y2 - next.y2) < 0.5;
            if (unchanged) return state;

            const preSnap = snapshotOf({
              ...site,
              walls: site.walls.map((w) => (w.id === wallId ? { ...w, ...prev } : w)),
            });

            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                walls: s.walls.map((w) => (w.id === wallId ? { ...w, ...next } : w)),
              })),
            };
          }),

        deleteWall: (wallId) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              selectedWallId: state.selectedWallId === wallId ? null : state.selectedWallId,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                walls: s.walls.filter((w) => w.id !== wallId),
              })),
            };
          }),

        startCableFromSwitch: (switchId) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            const resolved = site ? resolveBuildingElement(switchId, site, state.sites) : null;
            // Racks hold switches via AC PDU power only — never start a network data cable from a rack
            if (resolved?.element.type === 'rack') return state;
            return {
              cableDraft: { sourceSwitchId: switchId, waypoints: [] },
            };
          }),

        addCableWaypoint: (pt) =>
          set((state) => {
            if (!state.cableDraft) return state;
            return {
              cableDraft: {
                ...state.cableDraft,
                waypoints: [...state.cableDraft.waypoints, pt],
              },
            };
          }),

        finishCableAtElement: (targetElementId) =>
          set((state) => {
            const draft = state.cableDraft;
            if (!draft || draft.sourceSwitchId === targetElementId) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const sourceResolved = resolveBuildingElement(draft.sourceSwitchId, site, state.sites);
            const targetEl = site.elements.find((e) => e.id === targetElementId);
            if (!sourceResolved || !targetEl) return state;
            // Network data cables NEVER connect to/from a Rack/Cabinet (switches connect to racks via power only)
            if (!isNetworkCableAllowedBetween(sourceResolved.element, targetEl)) {
              return { cableDraft: null };
            }

            const isWallJackPatch =
              sourceResolved.element.type === 'wallJack' &&
              (targetEl.type === 'computer' || targetEl.type === 'printer');
            const resolved = isWallJackPatch
              ? {
                cableType: resolvePatchCableTypeForWallJack(
                  sourceResolved.element,
                  site,
                  state.activeCableType
                ),
                color: undefined,
              }
              : resolveConnectionCableType(
                state.activeCableType,
                sourceResolved.element,
                targetEl
              );
            const isSameRack =
              !sourceResolved.isCrossBuilding &&
              !sourceResolved.isCrossFloor &&
              isSameRackLink(sourceResolved.element, targetEl);
            const extensionMethod = isWallJackPatch || isSameRack
              ? 'direct_patch'
              : resolveDefaultExtensionMethod(
                resolved.cableType,
                sourceResolved.isCrossBuilding,
                sourceResolved.isCrossFloor
              );

            const isMultiLinkNode = targetEl.type === 'switch' || targetEl.type === 'fiber';
            const remainingCables = isMultiLinkNode
              ? site.cables.filter(
                (c) =>
                  !(
                    c.targetElementId === targetElementId &&
                    c.sourceSwitchId === draft.sourceSwitchId
                  )
              )
              : site.cables.filter((c) => c.targetElementId !== targetElementId);

            const hostRackForPatch = isSameRack
              ? site.elements.find((e) => e.type === 'rack' && e.id === targetEl.rackId)
              : undefined;
            const existingSamePairCount = isSameRack
              ? remainingCables.filter(
                  (c) =>
                    (c.sourceSwitchId === draft.sourceSwitchId && c.targetElementId === targetElementId) ||
                    (c.sourceSwitchId === targetElementId && c.targetElementId === draft.sourceSwitchId)
                ).length
              : 0;
            const finalWaypoints =
              draft.waypoints.length > 0
                ? draft.waypoints
                : isSameRack
                ? buildIntraRackPatchWaypoints(
                    sourceResolved.element,
                    targetEl,
                    hostRackForPatch,
                    existingSamePairCount
                  )
                : [];

            const exteriorMeta = sourceResolved.isCrossBuilding
              ? computeCrossBuildingExteriorAnchor({
                currentSite: site,
                sourceFloor: sourceResolved.floor,
                targetPoint: { x: targetEl.x, y: targetEl.y },
                subFacilities: state.subFacilities,
              })
              : null;

            const cable: CableLink = {
              id: uid('cable'),
              sourceSwitchId: draft.sourceSwitchId,
              targetElementId,
              waypoints: finalWaypoints,
              cableType: resolved.cableType,
              extensionMethod,
              ...(sourceResolved.isCrossBuilding && exteriorMeta
                ? {
                  interBuildingMeters:
                    exteriorMeta.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS,
                  interBuildingDirectionDeg: exteriorMeta.directionDeg,
                  exteriorEntryPoint: exteriorMeta.point,
                }
                : {}),
              color: resolved.color ?? pickNextCableColor(remainingCables),
            };
            const nextCables = [...remainingCables, cable];

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              cableDraft: null,
              selectedCableId: cable.id,
              selectedElementId: null,
              selectedRoomId: null,
              selectedRoomIds: [],
              selectedDeskId: null,
              selectedAnnotationId: null,
              selectedBuildingSymbolId: null,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: nextCables,
                elements: s.elements.map((el) => {
                  if (el.id !== targetElementId) return el;
                  const linkedIds = Array.from(
                    new Set([
                      ...(isMultiLinkNode
                        ? el.connectedSwitchIds ?? (el.connectedSwitchId ? [el.connectedSwitchId] : [])
                        : []),
                      ...nextCables
                        .filter((c) => c.targetElementId === targetElementId)
                        .map((c) => c.sourceSwitchId),
                      draft.sourceSwitchId,
                    ])
                  );
                  return {
                    ...el,
                    connectedSwitchId: draft.sourceSwitchId,
                    ...(isMultiLinkNode ? { connectedSwitchIds: linkedIds } : {}),
                  };
                }),
              })),
            };
          }),

        cancelActiveDraft: () =>
          set({
            cableDraft: null,
            calibrationPoints: [],
            wallStartPoint: null,
          }),

        autoConnectCable: (targetElementId, switchId, options) =>
          set((state) => {
            if (targetElementId === switchId) return state;
            // Locate target element on active floor first, or across any floor/building in the entity
            // so a switch on Floor 1 / Building A can directly feed a switch on Floor 2 / Building B!
            const activeSite = state.sites.find((s) => s.id === state.activeSiteId);
            const targetSite =
              activeSite && activeSite.elements.some((e) => e.id === targetElementId)
                ? activeSite
                : state.sites.find((s) => s.elements.some((e) => e.id === targetElementId));
            if (!targetSite) return state;
            const sourceResolved = resolveBuildingElement(switchId, targetSite, state.sites);
            const target = targetSite.elements.find((e) => e.id === targetElementId);
            if (!sourceResolved || !target) return state;
            // Network data cables NEVER connect to/from a Rack/Cabinet (switches connect to racks via power only)
            if (!isNetworkCableAllowedBetween(sourceResolved.element, target)) return state;

            const isMultiLinkNode = target.type === 'switch' || target.type === 'fiber';
            const remainingCables = isMultiLinkNode
              ? options?.allowParallelLink
                ? targetSite.cables
                : targetSite.cables.filter(
                    (c) =>
                      !(c.targetElementId === targetElementId && c.sourceSwitchId === switchId)
                  )
              : targetSite.cables.filter((c) => c.targetElementId !== targetElementId);

            const sw = sourceResolved.element;
            const exteriorMeta = sourceResolved.isCrossBuilding
              ? computeCrossBuildingExteriorAnchor({
                  currentSite: targetSite,
                  sourceFloor: sourceResolved.floor,
                  targetPoint: { x: target.x, y: target.y },
                  subFacilities: state.subFacilities,
                  explicitDirectionDeg: options?.interBuildingDirectionDeg,
                  customExteriorPoint: options?.exteriorEntryPoint,
                })
              : null;
            const anchor =
              sourceResolved.isCrossBuilding && exteriorMeta
                ? exteriorMeta.point
                : sourceResolved.isCrossFloor
                ? findFloorRiserPoint(
                    targetSite,
                    { x: sw.x, y: sw.y },
                    sourceResolved.floor,
                    { x: target.x, y: target.y }
                  ).point
                : { x: sw.x, y: sw.y };
            const dist = distancePx(anchor, target);
            // Stagger bend slightly if multiple trunk links already exist on this switch/fiber
            const existingLinksOnTarget = remainingCables.filter(
              (c) => c.targetElementId === targetElementId
            ).length;
            const staggerOffset =
              isMultiLinkNode && existingLinksOnTarget > 0
                ? (existingLinksOnTarget % 2 === 1 ? 1 : -1) *
                  Math.ceil(existingLinksOnTarget / 2) *
                  14
                : 0;
            const isWallJackPatch =
              sw.type === 'wallJack' &&
              (target.type === 'computer' || target.type === 'printer');
            const isSameRack =
              !sourceResolved.isCrossBuilding &&
              !sourceResolved.isCrossFloor &&
              isSameRackLink(sw, target);
            const hostRackForPatch = isSameRack
              ? targetSite.elements.find((e) => e.type === 'rack' && e.id === target.rackId)
              : undefined;
            const existingSamePairCount = isSameRack
              ? remainingCables.filter(
                  (c) =>
                    (c.sourceSwitchId === switchId && c.targetElementId === targetElementId) ||
                    (c.sourceSwitchId === targetElementId && c.targetElementId === switchId)
                ).length
              : 0;
            const waypoints: Point[] = isSameRack
              ? buildIntraRackPatchWaypoints(sw, target, hostRackForPatch, existingSamePairCount)
              : isWallJackPatch ||
                (sourceResolved.isCrossFloor && !sourceResolved.isCrossBuilding && dist <= 36)
              ? []
              : [{ x: anchor.x + staggerOffset, y: target.y + staggerOffset }];
            const preferredType = options?.cableType ?? state.activeCableType;
            const resolved = isWallJackPatch
              ? {
                  cableType:
                    options?.cableType && !getCableTypeSpec(options.cableType).isFiber
                      ? options.cableType
                      : resolvePatchCableTypeForWallJack(sw, targetSite, preferredType),
                  color: undefined,
                }
              : resolveConnectionCableType(preferredType, sw, target);
            const extensionMethod =
              options?.extensionMethod ??
              (isWallJackPatch || isSameRack
                ? 'direct_patch'
                : resolveDefaultExtensionMethod(
                    resolved.cableType,
                    sourceResolved.isCrossBuilding,
                    sourceResolved.isCrossFloor
                  ));
            const interBuildingMeters = sourceResolved.isCrossBuilding
              ? Math.max(
                  0,
                  options?.interBuildingMeters ??
                    exteriorMeta?.autoDistanceMeters ??
                    DEFAULT_INTER_BUILDING_METERS
                )
              : undefined;
            const cable: CableLink = {
              id: uid('cable'),
              sourceSwitchId: switchId,
              targetElementId,
              waypoints,
              cableType: resolved.cableType,
              extensionMethod,
              ...(interBuildingMeters !== undefined ? { interBuildingMeters } : {}),
              ...(sourceResolved.isCrossBuilding && exteriorMeta
                ? {
                    interBuildingDirectionDeg: exteriorMeta.directionDeg,
                    exteriorEntryPoint: exteriorMeta.point,
                  }
                : {}),
              color: resolved.color ?? pickNextCableColor(remainingCables),
            };
            const nextCables = [...remainingCables, cable];

            return {
              past:
                targetSite.id === state.activeSiteId
                  ? [...state.past.slice(-39), snapshotOf(targetSite)]
                  : state.past,
              future: [],
              sites: updateCurrentSite(state.sites, targetSite.id, (s) => ({
                ...s,
                cables: nextCables,
                elements: s.elements.map((el) => {
                  if (el.id !== targetElementId) return el;
                  const linkedIds = Array.from(
                    new Set([
                      ...(isMultiLinkNode
                        ? el.connectedSwitchIds ?? (el.connectedSwitchId ? [el.connectedSwitchId] : [])
                        : []),
                      ...nextCables
                        .filter((c) => c.targetElementId === targetElementId)
                        .map((c) => c.sourceSwitchId),
                      switchId,
                    ])
                  );
                  return {
                    ...el,
                    connectedSwitchId: switchId,
                    ...(isMultiLinkNode ? { connectedSwitchIds: linkedIds } : {}),
                  };
                }),
              })),
            };
          }),

        updateCableWaypoints: (cableId, waypoints, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: s.cables.map((c) => (c.id === cableId ? { ...c, waypoints } : c)),
              })),
            };
          }),

        commitCableWaypoints: (cableId, prevWaypoints, nextWaypoints) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const same =
              prevWaypoints.length === nextWaypoints.length &&
              prevWaypoints.every(
                (p, i) =>
                  Math.abs(p.x - nextWaypoints[i].x) < 0.5 &&
                  Math.abs(p.y - nextWaypoints[i].y) < 0.5
              );
            if (same) return state;

            const preSnap = snapshotOf({
              ...site,
              cables: site.cables.map((c) =>
                c.id === cableId ? { ...c, waypoints: prevWaypoints } : c
              ),
            });
            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: s.cables.map((c) =>
                  c.id === cableId ? { ...c, waypoints: nextWaypoints } : c
                ),
              })),
            };
          }),

        insertCableWaypoint: (cableId, insertIndex, pt) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const cable = site.cables.find((c) => c.id === cableId);
            if (!cable) return state;
            const clampedIndex = Math.max(0, Math.min(cable.waypoints.length, insertIndex));
            const updated = [...cable.waypoints];
            updated.splice(clampedIndex, 0, pt);

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: s.cables.map((c) => (c.id === cableId ? { ...c, waypoints: updated } : c)),
              })),
            };
          }),

        removeCableWaypoint: (cableId, waypointIndex) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const cable = site.cables.find((c) => c.id === cableId);
            if (!cable || waypointIndex < 0 || waypointIndex >= cable.waypoints.length) {
              return state;
            }
            const updated = cable.waypoints.filter((_, idx) => idx !== waypointIndex);
            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: s.cables.map((c) => (c.id === cableId ? { ...c, waypoints: updated } : c)),
              })),
            };
          }),

        setCablePresetRoute: (cableId, preset) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const cable = site.cables.find((c) => c.id === cableId);
            if (!cable) return state;
            const sourceResolved = resolveBuildingElement(cable.sourceSwitchId, site, state.sites);
            const target = site.elements.find((e) => e.id === cable.targetElementId);
            if (!sourceResolved || !target) return state;

            const anchor = sourceResolved.isCrossBuilding
              ? computeCrossBuildingExteriorAnchor({
                currentSite: site,
                sourceFloor: sourceResolved.floor,
                targetPoint: { x: target.x, y: target.y },
                subFacilities: state.subFacilities,
                explicitDirectionDeg: cable.interBuildingDirectionDeg,
                customExteriorPoint: cable.exteriorEntryPoint,
              }).point
              : sourceResolved.isCrossFloor
                ? findFloorRiserPoint(
                  site,
                  {
                    x: sourceResolved.element.x,
                    y: sourceResolved.element.y,
                  },
                  sourceResolved.floor,
                  { x: target.x, y: target.y }
                ).point
                : { x: sourceResolved.element.x, y: sourceResolved.element.y };

            let nextWaypoints: Point[] = [];
            if (preset === 'hv') {
              nextWaypoints = [{ x: target.x, y: anchor.y }];
            } else if (preset === 'vh') {
              nextWaypoints = [{ x: anchor.x, y: target.y }];
            }

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: s.cables.map((c) =>
                  c.id === cableId ? { ...c, waypoints: nextWaypoints } : c
                ),
              })),
            };
          }),

        updateCableMeta: (cableId, patch) =>
          set((state) => {
            const ownerSite = state.sites.find((s) => s.cables.some((c) => c.id === cableId));
            if (!ownerSite) return state;
            const cable = ownerSite.cables.find((c) => c.id === cableId);
            if (!cable) return state;

            const effectiveSourceId = patch.sourceSwitchId ?? cable.sourceSwitchId;
            const sourceResolved = resolveBuildingElement(effectiveSourceId, ownerSite, state.sites);
            const targetEl = ownerSite.elements.find((e) => e.id === cable.targetElementId);
            if (
              patch.sourceSwitchId !== undefined &&
              sourceResolved &&
              !isNetworkCableAllowedBetween(sourceResolved.element, targetEl)
            ) {
              return state;
            }

            const normalizedPatch: Partial<CableLink> = { ...patch };
            let refreshedWaypoints: Point[] | undefined;

            if (sourceResolved?.isCrossBuilding && targetEl) {
              const hasExplicitEntryPatch = Object.prototype.hasOwnProperty.call(
                patch,
                'exteriorEntryPoint'
              );
              const hasDirectionPatch = Object.prototype.hasOwnProperty.call(
                patch,
                'interBuildingDirectionDeg'
              );

              if (hasExplicitEntryPatch && patch.exteriorEntryPoint) {
                const bounds = resolveBuildingExteriorEnvelope(ownerSite, {
                  x: targetEl.x,
                  y: targetEl.y,
                });
                const outsidePt = ensurePointOutsideBuildingBounds(
                  patch.exteriorEntryPoint,
                  bounds,
                  EXTERIOR_ANCHOR_MIN_CLEARANCE_PX
                );
                normalizedPatch.exteriorEntryPoint = outsidePt;
                if (!hasDirectionPatch) {
                  normalizedPatch.interBuildingDirectionDeg = bearingFromCanvasVector(
                    outsidePt.x - bounds.cx,
                    outsidePt.y - bounds.cy
                  );
                }
                if (cable.waypoints.length <= 1) {
                  refreshedWaypoints = [{ x: outsidePt.x, y: targetEl.y }];
                }
              } else if (hasDirectionPatch && patch.interBuildingDirectionDeg != null) {
                const cleanDeg = normalizeCompassBearing(patch.interBuildingDirectionDeg);
                const recomputed = computeCrossBuildingExteriorAnchor({
                  currentSite: ownerSite,
                  sourceFloor: sourceResolved.floor,
                  targetPoint: { x: targetEl.x, y: targetEl.y },
                  subFacilities: state.subFacilities,
                  explicitDirectionDeg: cleanDeg,
                });
                normalizedPatch.interBuildingDirectionDeg = cleanDeg;
                normalizedPatch.exteriorEntryPoint = recomputed.point;
                if (cable.waypoints.length <= 1) {
                  refreshedWaypoints = [{ x: recomputed.point.x, y: targetEl.y }];
                }
              } else if (patch.sourceSwitchId && patch.sourceSwitchId !== cable.sourceSwitchId) {
                const recomputed = computeCrossBuildingExteriorAnchor({
                  currentSite: ownerSite,
                  sourceFloor: sourceResolved.floor,
                  targetPoint: { x: targetEl.x, y: targetEl.y },
                  subFacilities: state.subFacilities,
                });
                normalizedPatch.interBuildingDirectionDeg = recomputed.directionDeg;
                normalizedPatch.exteriorEntryPoint = recomputed.point;
                if (patch.interBuildingMeters == null) {
                  normalizedPatch.interBuildingMeters =
                    recomputed.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS;
                }
                if (!Object.prototype.hasOwnProperty.call(patch, 'waypoints')) {
                  refreshedWaypoints = [{ x: recomputed.point.x, y: targetEl.y }];
                }
              }
            } else if (
              patch.sourceSwitchId &&
              patch.sourceSwitchId !== cable.sourceSwitchId &&
              sourceResolved &&
              targetEl
            ) {
              // Switched away from a cross-building source to same-building (same floor or cross-floor):
              // clear stale inter-building geometry & refresh clean indoor/riser/intra-rack waypoints!
              normalizedPatch.interBuildingMeters = undefined;
              normalizedPatch.interBuildingDirectionDeg = undefined;
              normalizedPatch.exteriorEntryPoint = undefined;
              if (!Object.prototype.hasOwnProperty.call(patch, 'waypoints')) {
                if (sourceResolved.isCrossFloor) {
                  const riserPt = findFloorRiserPoint(
                    ownerSite,
                    { x: sourceResolved.element.x, y: sourceResolved.element.y },
                    sourceResolved.floor,
                    { x: targetEl.x, y: targetEl.y }
                  ).point;
                  const dist = distancePx(riserPt, targetEl);
                  refreshedWaypoints = dist <= 36 ? [] : [{ x: riserPt.x, y: targetEl.y }];
                } else if (isSameRackLink(sourceResolved.element, targetEl)) {
                  const hostRk = ownerSite.elements.find(
                    (e) => e.type === 'rack' && e.id === targetEl.rackId
                  );
                  refreshedWaypoints = buildIntraRackPatchWaypoints(
                    sourceResolved.element,
                    targetEl,
                    hostRk,
                    0
                  );
                  if (!patch.extensionMethod) {
                    normalizedPatch.extensionMethod = 'direct_patch';
                  }
                } else if (
                  sourceResolved.element.type === 'wallJack' &&
                  (targetEl.type === 'computer' || targetEl.type === 'printer')
                ) {
                  refreshedWaypoints = [];
                } else {
                  refreshedWaypoints = [{ x: sourceResolved.element.x, y: targetEl.y }];
                }
              }
            }

            return {
              past:
                ownerSite.id === state.activeSiteId
                  ? [...state.past.slice(-39), snapshotOf(ownerSite)]
                  : state.past,
              future: [],
              sites: updateCurrentSite(state.sites, ownerSite.id, (s) => {
                const nextCables = s.cables.map((c) =>
                  c.id === cableId
                    ? {
                      ...c,
                      ...normalizedPatch,
                      ...(refreshedWaypoints ? { waypoints: refreshedWaypoints } : {}),
                    }
                    : c
                );
                return {
                  ...s,
                  cables: nextCables,
                  elements:
                    patch.sourceSwitchId !== undefined
                      ? s.elements.map((el) => {
                        if (el.id !== cable.targetElementId) return el;
                        const isMultiLinkNode = el.type === 'switch' || el.type === 'fiber';
                        const linkedIds = isMultiLinkNode
                          ? Array.from(
                            new Set([
                              ...(el.connectedSwitchIds ?? []).filter(
                                (id) => id !== cable.sourceSwitchId
                              ),
                              ...nextCables
                                .filter((c) => c.targetElementId === el.id)
                                .map((c) => c.sourceSwitchId),
                              patch.sourceSwitchId!,
                            ])
                          )
                          : undefined;
                        return {
                          ...el,
                          connectedSwitchId: patch.sourceSwitchId,
                          ...(isMultiLinkNode && linkedIds ? { connectedSwitchIds: linkedIds } : {}),
                        };
                      })
                      : s.elements,
                };
              }),
            };
          }),

        createInterBuildingLink: ({
          sourceSwitchId,
          targetElementId,
          cableType,
          extensionMethod,
          interBuildingMeters,
          interBuildingDirectionDeg,
          exteriorEntryPoint,
          campusWaypoints,
        }) => {
          const state = get();
          if (!sourceSwitchId || !targetElementId || sourceSwitchId === targetElementId) {
            return null;
          }
          const targetSite = state.sites.find((s) =>
            s.elements.some((el) => el.id === targetElementId)
          );
          if (!targetSite) return null;
          const sourceResolved = resolveBuildingElement(sourceSwitchId, targetSite, state.sites);
          const targetEl = targetSite.elements.find((e) => e.id === targetElementId);
          if (!sourceResolved || !targetEl) return null;
          if (!isNetworkCableAllowedBetween(sourceResolved.element, targetEl)) return null;

          const preferredType =
            cableType ??
            (state.activeCableType !== 'Cat6'
              ? state.activeCableType
              : sourceResolved.isCrossBuilding
                ? 'SMF_OS2'
                : 'Cat6');
          const resolved = resolveConnectionCableType(preferredType, sourceResolved.element, targetEl);
          const extMethod =
            extensionMethod ??
            resolveDefaultExtensionMethod(
              resolved.cableType,
              sourceResolved.isCrossBuilding,
              sourceResolved.isCrossFloor
            );
          const exteriorMeta = sourceResolved.isCrossBuilding
            ? computeCrossBuildingExteriorAnchor({
              currentSite: targetSite,
              sourceFloor: sourceResolved.floor,
              targetPoint: { x: targetEl.x, y: targetEl.y },
              subFacilities: state.subFacilities,
              explicitDirectionDeg: interBuildingDirectionDeg,
              customExteriorPoint: exteriorEntryPoint,
            })
            : null;
          const anchor = sourceResolved.isCrossBuilding && exteriorMeta
            ? exteriorMeta.point
            : sourceResolved.isCrossFloor
              ? findFloorRiserPoint(
                targetSite,
                {
                  x: sourceResolved.element.x,
                  y: sourceResolved.element.y,
                },
                sourceResolved.floor,
                { x: targetEl.x, y: targetEl.y }
              ).point
              : { x: sourceResolved.element.x, y: sourceResolved.element.y };
          const dist = distancePx(anchor, targetEl);
          const indoorWaypoints: Point[] =
            dist <= 36 ? [] : [{ x: anchor.x, y: targetEl.y }];
          const isMultiLinkNode = targetEl.type === 'switch' || targetEl.type === 'fiber';
          const remainingCables = isMultiLinkNode
            ? targetSite.cables.filter(
              (c) =>
                !(c.targetElementId === targetElementId && c.sourceSwitchId === sourceSwitchId)
            )
            : targetSite.cables.filter((c) => c.targetElementId !== targetElementId);
          const id = uid('cable');
          const cable: CableLink = {
            id,
            sourceSwitchId,
            targetElementId,
            waypoints: indoorWaypoints,
            ...(campusWaypoints && campusWaypoints.length > 0 ? { campusWaypoints } : {}),
            cableType: resolved.cableType,
            extensionMethod: extMethod,
            ...(sourceResolved.isCrossBuilding && exteriorMeta
              ? {
                interBuildingMeters: Math.max(
                  0,
                  interBuildingMeters ??
                  exteriorMeta.autoDistanceMeters ??
                  DEFAULT_INTER_BUILDING_METERS
                ),
                interBuildingDirectionDeg: exteriorMeta.directionDeg,
                exteriorEntryPoint: exteriorMeta.point,
              }
              : {}),
            color: resolved.color ?? pickNextCableColor(remainingCables),
          };
          const nextCables = [...remainingCables, cable];

          set({
            past:
              targetSite.id === state.activeSiteId
                ? [...state.past.slice(-39), snapshotOf(targetSite)]
                : state.past,
            future: [],
            sites: updateCurrentSite(state.sites, targetSite.id, (s) => ({
              ...s,
              cables: nextCables,
              elements: s.elements.map((el) => {
                if (el.id !== targetElementId) return el;
                const linkedIds = Array.from(
                  new Set([
                    ...(isMultiLinkNode
                      ? el.connectedSwitchIds ?? (el.connectedSwitchId ? [el.connectedSwitchId] : [])
                      : []),
                    ...nextCables
                      .filter((c) => c.targetElementId === targetElementId)
                      .map((c) => c.sourceSwitchId),
                    sourceSwitchId,
                  ])
                );
                return {
                  ...el,
                  connectedSwitchId: sourceSwitchId,
                  ...(isMultiLinkNode ? { connectedSwitchIds: linkedIds } : {}),
                };
              }),
            })),
          });
          return id;
        },

        deleteCable: (cableId) =>
          set((state) => {
            const ownerSite = state.sites.find((s) => s.cables.some((c) => c.id === cableId));
            if (!ownerSite) return state;
            const removed = ownerSite.cables.find((c) => c.id === cableId);
            return {
              past:
                ownerSite.id === state.activeSiteId
                  ? [...state.past.slice(-39), snapshotOf(ownerSite)]
                  : state.past,
              future: [],
              selectedCableId: state.selectedCableId === cableId ? null : state.selectedCableId,
              sites: updateCurrentSite(state.sites, ownerSite.id, (s) => {
                const remainingCables = s.cables.filter((c) => c.id !== cableId);
                return {
                  ...s,
                  cables: remainingCables,
                  elements: removed
                    ? s.elements.map((el) => {
                      if (el.id !== removed.targetElementId) return el;
                      const remainingSources = remainingCables
                        .filter((c) => c.targetElementId === el.id)
                        .map((c) => c.sourceSwitchId);
                      const nextIds = Array.from(new Set(remainingSources));
                      const nextPrimary =
                        el.connectedSwitchId === removed.sourceSwitchId
                          ? nextIds[nextIds.length - 1]
                          : el.connectedSwitchId;
                      return {
                        ...el,
                        connectedSwitchId: nextPrimary,
                        ...(el.connectedSwitchIds ? { connectedSwitchIds: nextIds } : {}),
                      };
                    })
                    : s.elements,
                };
              }),
            };
          }),

        reverseCableDirection: (cableId) => {
          const state = get();
          const ownerSite = state.sites.find((s) => s.cables.some((c) => c.id === cableId));
          if (!ownerSite) return false;
          const cable = ownerSite.cables.find((c) => c.id === cableId);
          if (!cable) return false;
          const srcResolved = resolveBuildingElement(cable.sourceSwitchId, ownerSite, state.sites);
          const tgtEl = ownerSite.elements.find((e) => e.id === cable.targetElementId);
          if (!srcResolved || !tgtEl) return false;
          const srcEl = srcResolved.element;
          const bothTrunkNodes =
            (srcEl.type === 'switch' || srcEl.type === 'fiber') &&
            (tgtEl.type === 'switch' || tgtEl.type === 'fiber');
          if (!bothTrunkNodes) return false;

          // Same-floor reversal (including intra-rack switch-to-switch patch cords)
          if (srcResolved.floor.id === ownerSite.id) {
            set((curr) => {
              const site = curr.sites.find((s) => s.id === ownerSite.id);
              if (!site) return curr;
              const nextCables = site.cables.map((c) =>
                c.id === cableId
                  ? {
                      ...c,
                      sourceSwitchId: cable.targetElementId,
                      targetElementId: cable.sourceSwitchId,
                      waypoints: [...c.waypoints].reverse(),
                    }
                  : c
              );
              const nextElements = site.elements.map((el) => {
                if (el.id !== cable.sourceSwitchId && el.id !== cable.targetElementId) return el;
                const incomingSources = Array.from(
                  new Set(
                    nextCables
                      .filter((c) => c.targetElementId === el.id)
                      .map((c) => c.sourceSwitchId)
                  )
                );
                return {
                  ...el,
                  connectedSwitchId: incomingSources[incomingSources.length - 1],
                  connectedSwitchIds: incomingSources,
                };
              });
              return {
                past:
                  ownerSite.id === curr.activeSiteId
                    ? [...curr.past.slice(-39), snapshotOf(site)]
                    : curr.past,
                future: [],
                sites: updateCurrentSite(curr.sites, ownerSite.id, (s) => ({
                  ...s,
                  cables: nextCables,
                  elements: nextElements,
                })),
              };
            });
            return true;
          }

          // Cross-floor (same building) or Cross-building reversal:
          // Move cable ownership from oldTargetFloor (`ownerSite`) to newTargetFloor (`srcResolved.floor`)
          set((curr) => {
            const oldTargetSite = curr.sites.find((s) => s.id === ownerSite.id);
            const newTargetSite = curr.sites.find((s) => s.id === srcResolved.floor.id);
            if (!oldTargetSite || !newTargetSite) return curr;
            const liveCable = oldTargetSite.cables.find((c) => c.id === cableId);
            if (!liveCable) return curr;
            const newSourceEl = oldTargetSite.elements.find((e) => e.id === liveCable.targetElementId);
            const newTargetEl = newTargetSite.elements.find((e) => e.id === liveCable.sourceSwitchId);
            if (!newSourceEl || !newTargetEl) return curr;

            const isCrossBld = srcResolved.isCrossBuilding;
            const flippedBearing =
              liveCable.interBuildingDirectionDeg != null
                ? normalizeCompassBearing(liveCable.interBuildingDirectionDeg + 180)
                : undefined;
            const exteriorMeta = isCrossBld
              ? computeCrossBuildingExteriorAnchor({
                  currentSite: newTargetSite,
                  sourceFloor: oldTargetSite,
                  targetPoint: { x: newTargetEl.x, y: newTargetEl.y },
                  subFacilities: curr.subFacilities,
                  explicitDirectionDeg: flippedBearing,
                })
              : null;
            const anchorPt =
              isCrossBld && exteriorMeta
                ? exteriorMeta.point
                : findFloorRiserPoint(
                    newTargetSite,
                    { x: newSourceEl.x, y: newSourceEl.y },
                    oldTargetSite,
                    { x: newTargetEl.x, y: newTargetEl.y }
                  ).point;
            const dist = distancePx(anchorPt, newTargetEl);
            const reversedCable: CableLink = {
              ...liveCable,
              sourceSwitchId: newSourceEl.id,
              targetElementId: newTargetEl.id,
              waypoints:
                !isCrossBld && dist <= 36 ? [] : [{ x: anchorPt.x, y: newTargetEl.y }],
              ...(isCrossBld && exteriorMeta
                ? {
                    interBuildingMeters:
                      liveCable.interBuildingMeters ??
                      exteriorMeta.autoDistanceMeters ??
                      DEFAULT_INTER_BUILDING_METERS,
                    interBuildingDirectionDeg: exteriorMeta.directionDeg,
                    exteriorEntryPoint: exteriorMeta.point,
                  }
                : {
                    interBuildingMeters: undefined,
                    interBuildingDirectionDeg: undefined,
                    exteriorEntryPoint: undefined,
                  }),
            };

            const nextSites = curr.sites.map((s) => {
              if (s.id === oldTargetSite.id) {
                const remCables = s.cables.filter((c) => c.id !== cableId);
                return {
                  ...s,
                  cables: remCables,
                  elements: s.elements.map((el) => {
                    if (el.id !== newSourceEl.id) return el;
                    const incoming = Array.from(
                      new Set(
                        remCables
                          .filter((c) => c.targetElementId === el.id)
                          .map((c) => c.sourceSwitchId)
                      )
                    );
                    return {
                      ...el,
                      connectedSwitchId: incoming[incoming.length - 1],
                      connectedSwitchIds: incoming,
                    };
                  }),
                };
              }
              if (s.id === newTargetSite.id) {
                const addedCables = [
                  ...s.cables.filter(
                    (c) =>
                      !(c.sourceSwitchId === reversedCable.sourceSwitchId && c.targetElementId === reversedCable.targetElementId)
                  ),
                  reversedCable,
                ];
                return {
                  ...s,
                  cables: addedCables,
                  elements: s.elements.map((el) => {
                    if (el.id !== newTargetEl.id) return el;
                    const incoming = Array.from(
                      new Set([
                        ...(el.connectedSwitchIds ?? (el.connectedSwitchId ? [el.connectedSwitchId] : [])),
                        ...addedCables
                          .filter((c) => c.targetElementId === el.id)
                          .map((c) => c.sourceSwitchId),
                        reversedCable.sourceSwitchId,
                      ])
                    );
                    return {
                      ...el,
                      connectedSwitchId: reversedCable.sourceSwitchId,
                      connectedSwitchIds: incoming,
                    };
                  }),
                };
              }
              return s;
            });

            return {
              past:
                oldTargetSite.id === curr.activeSiteId
                  ? [...curr.past.slice(-39), snapshotOf(oldTargetSite)]
                  : curr.past,
              future: [],
              selectedCableId: curr.selectedCableId === cableId ? null : curr.selectedCableId,
              sites: nextSites,
            };
          });
          return true;
        },

        addElement: (type, x, y, initialPatch) => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          const id = uid(type);
          if (!site) return id;

          const racks = site.elements.filter((e) => e.type === 'rack');
          const countByType = site.elements.filter((e) => e.type === type).length + 1;

          let newElement: NetworkElement;

          switch (type) {
            case 'rack': {
              const mountType =
                initialPatch?.rackMountType ??
                (initialPatch?.rackUnits && initialPatch.rackUnits <= 18
                  ? 'wall_mounted'
                  : 'floor_standing');
              const mountSpec = RACK_MOUNT_TYPE_SPECS[mountType];
              const defaultUnits =
                initialPatch?.rackUnits ?? (mountType === 'wall_mounted' ? 12 : 24);
              newElement = {
                id,
                type,
                name:
                  mountType === 'wall_mounted'
                    ? `WM-RACK-${String(countByType).padStart(2, '0')}`
                    : `IDF-RACK-${String(countByType).padStart(2, '0')}`,
                rackCode: `R${countByType}`,
                rackMountType: mountType,
                rackUnits: defaultUnits,
                pduOutletsCount: mountSpec.defaultPduOutlets,
                pduCapacityWatts: mountSpec.defaultPduCapacityWatts,
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('rack'),
                ...(mountType === 'wall_mounted'
                  ? {
                    modelName: `Wall-Mount Network Cabinet ${defaultUnits}U`,
                    specsSummary: mountSpec.descriptionAr,
                  }
                  : {
                    modelName: `Floor-Standing Cabinet Enclosure ${defaultUnits}U`,
                    specsSummary: mountSpec.descriptionAr,
                  }),
                x,
                y,
              };
              break;
            }
            case 'switch': {
              const hostRack = findPreferredHostRackForDevice('switch', { x, y }, site, 180);
              newElement = {
                id,
                type,
                name: `SW-ACCESS-${String(countByType).padStart(2, '0')}`,
                ports: 24,
                isPoe: true,
                poeBudgetWatts: 370,
                rackId: hostRack?.id,
                ...(hostRack ? { rackPowerSource: 'rack_pdu' as const } : {}),
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('switch', { ports: 24, isPoe: true }),
                x,
                y,
              };
              break;
            }
            case 'server': {
              const hostRack = findPreferredHostRackForDevice('server', { x, y }, site, 220);
              newElement = {
                id,
                type,
                name: `SRV-${String(countByType).padStart(2, '0')}`,
                serverUnits: 2,
                serverFormFactor: 'rackmount',
                rackId: hostRack?.id,
                ...(hostRack ? { rackPowerSource: 'rack_pdu' as const } : {}),
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('server'),
                x,
                y,
              };
              break;
            }
            case 'wallJack': {
              const defaultRackCode = racks[0]?.rackCode ?? 'R1';
              newElement = {
                id,
                type,
                name: formatJackLabel(site.siteCode, defaultRackCode, countByType),
                jackVariant: 'single',
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('wallJack', { jackVariant: 'single' }),
                x,
                y,
              };
              break;
            }
            case 'wifiAp':
              newElement = {
                id,
                type,
                name: `AP-${String(countByType).padStart(2, '0')}`,
                powerWatts: 15,
                coverageRadiusMeters: 12,
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('wifiAp', { powerWatts: 15 }),
                x,
                y,
              };
              break;
            case 'computer':
              newElement = {
                id,
                type,
                name: `PC-${String(countByType).padStart(2, '0')}`,
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('computer'),
                x,
                y,
              };
              break;
            case 'printer':
              newElement = {
                id,
                type,
                name: `PRT-${String(countByType).padStart(2, '0')}`,
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('printer'),
                x,
                y,
              };
              break;
            case 'fiber':
              newElement = {
                id,
                type,
                name: `FIBER-${String(countByType).padStart(2, '0')}`,
                fiberRole: 'odf',
                cableType: 'SMF_OS2',
                fiberCoreCount: 12,
                fiberConnector: 'LC',
                scale: DEFAULT_ELEMENT_SCALE,
                ...getDefaultHardwareMetadata('fiber'),
                x,
                y,
              };
              break;
          }

          const ownerRoomId = findContainingRoomId(x, y, site.rooms, 12);
          const ownerRoom = ownerRoomId ? site.rooms.find((r) => r.id === ownerRoomId) : undefined;
          newElement = {
            ...newElement,
            ...(initialPatch ? { ...initialPatch, id, type } : {}),
            ...(ownerRoomId ? { roomId: ownerRoomId } : {}),
            elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
          };

          set((curr) => {
            const active = curr.sites.find((s) => s.id === curr.activeSiteId);
            if (!active) return curr;

            let elementToInsert = newElement;
            let autoPatchCable: CableLink | null = null;
            if (type === 'computer' || type === 'printer') {
              const bestJack = findBestRoomWallJackForEndpoint(
                { id, x, y, roomId: ownerRoomId },
                active
              );
              if (bestJack) {
                elementToInsert = {
                  ...elementToInsert,
                  roomId: bestJack.roomId,
                  connectedSwitchId: bestJack.jack.id,
                };
                autoPatchCable = {
                  id: uid('cable'),
                  sourceSwitchId: bestJack.jack.id,
                  targetElementId: id,
                  waypoints: [],
                  cableType: resolvePatchCableTypeForWallJack(
                    bestJack.jack,
                    active,
                    curr.activeCableType
                  ),
                  extensionMethod: 'direct_patch',
                  color: pickNextCableColor(active.cables),
                };
              }
            }

            return {
              past: [...curr.past.slice(-39), snapshotOf(active)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedElementId: id,
              selectedElementIds: [id],
              sites: updateCurrentSite(curr.sites, curr.activeSiteId, (s) => ({
                ...s,
                elements: [...s.elements, elementToInsert],
                ...(autoPatchCable ? { cables: [...s.cables, autoPatchCable] } : {}),
              })),
            };
          });

          return id;
        },

        addFiberElement: (presetId, x = 560, y = 340) => {
          const state = get();
          const site = state.sites.find((s) => s.id === state.activeSiteId);
          if (!site) return '';
          const preset = getFiberPresetById(presetId);
          const count = site.elements.filter((e) => e.type === 'fiber').length + 1;
          const id = uid('el');
          const ownerRoomId = findContainingRoomId(x, y, site.rooms, 12);
          const ownerRoom = ownerRoomId ? site.rooms.find((r) => r.id === ownerRoomId) : undefined;
          const newElement: NetworkElement = {
            id,
            type: 'fiber',
            name: `${preset.defaultName}-${String(count).padStart(2, '0')}`,
            fiberRole: preset.fiberRole,
            cableType: preset.cableType,
            fiberCoreCount: preset.fiberCoreCount,
            fiberConnector: preset.fiberConnector,
            scale: DEFAULT_ELEMENT_SCALE,
            ...getDefaultHardwareMetadata('fiber'),
            specsSummary: preset.subtitle,
            x,
            y,
            ...(ownerRoomId ? { roomId: ownerRoomId } : {}),
            elevationLevel: ownerRoom ? getRoomElevationLevel(ownerRoom) : 0,
          };

          set((curr) => {
            const active = curr.sites.find((s) => s.id === curr.activeSiteId);
            if (!active) return curr;
            return {
              past: [...curr.past.slice(-39), snapshotOf(active)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              selectedElementId: id,
              selectedElementIds: [id],
              sites: updateCurrentSite(curr.sites, curr.activeSiteId, (s) => ({
                ...s,
                elements: [...s.elements, newElement],
              })),
            };
          });

          return id;
        },

        applyHardwarePreset: (id, presetId) =>
          set((state) => {
            const liveEntry = state.deviceCatalog.find((c) => c.id === presetId);
            const staticPreset = DEVICE_CATALOG_PRESETS.find((p) => p.id === presetId);
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if ((!liveEntry && !staticPreset) || !site) return state;

            const hardwarePatch: Partial<NetworkElement> = liveEntry
              ? {
                manufacturer: liveEntry.manufacturer,
                modelName: liveEntry.modelName,
                partNumber: liveEntry.partNumber,
                specsSummary: liveEntry.specsSummary,
                warrantyYears: liveEntry.warrantyYears,
                ...(liveEntry.defaultPorts !== undefined ? { ports: liveEntry.defaultPorts } : {}),
                ...(liveEntry.defaultIsPoe !== undefined ? { isPoe: liveEntry.defaultIsPoe } : {}),
                ...(liveEntry.defaultPoeBudgetWatts !== undefined
                  ? { poeBudgetWatts: liveEntry.defaultPoeBudgetWatts }
                  : {}),
                ...(liveEntry.defaultRackUnits !== undefined
                  ? { rackUnits: liveEntry.defaultRackUnits }
                  : {}),
                ...(liveEntry.defaultRackMountType !== undefined
                  ? { rackMountType: liveEntry.defaultRackMountType }
                  : liveEntry.defaultRackUnits !== undefined
                    ? {
                      rackMountType:
                        liveEntry.defaultRackUnits <= 18 ? ('wall_mounted' as const) : ('floor_standing' as const),
                    }
                    : {}),
                ...(liveEntry.defaultJackVariant !== undefined
                  ? { jackVariant: liveEntry.defaultJackVariant }
                  : {}),
                ...(liveEntry.defaultPowerWatts !== undefined
                  ? { powerWatts: liveEntry.defaultPowerWatts }
                  : {}),
                ...(liveEntry.defaultCoverageRadiusMeters !== undefined
                  ? { coverageRadiusMeters: liveEntry.defaultCoverageRadiusMeters }
                  : {}),
                ...(liveEntry.computerSpecs ? { computerSpecs: liveEntry.computerSpecs } : {}),
                ...(liveEntry.printerSpecs ? { printerSpecs: liveEntry.printerSpecs } : {}),
              }
              : {
                manufacturer: staticPreset!.manufacturer,
                modelName: staticPreset!.modelName,
                partNumber: staticPreset!.partNumber,
                specsSummary: staticPreset!.specsSummary,
                warrantyYears: staticPreset!.warrantyYears,
                ...(staticPreset!.computerSpecs
                  ? { computerSpecs: staticPreset!.computerSpecs }
                  : {}),
                ...(staticPreset!.printerSpecs
                  ? { printerSpecs: staticPreset!.printerSpecs }
                  : {}),
                ...(staticPreset!.patch ?? {}),
              };

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                elements: s.elements.map((el) =>
                  el.id === id ? { ...el, ...hardwarePatch } : el
                ),
              })),
            };
          }),

        updateElement: (id, patch, pushUndo = true) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const target = site.elements.find((el) => el.id === id);
            if (!target) return state;

            const safePatch: Partial<NetworkElement> = { ...patch };
            if (target.positionLocked && patch.positionLocked !== false) {
              delete safePatch.x;
              delete safePatch.y;
            }
            // Never allow connecting a network endpoint's data link directly to a Rack/Cabinet
            if (safePatch.connectedSwitchId) {
              const resolvedConn = resolveBuildingElement(safePatch.connectedSwitchId, site, state.sites);
              if (resolvedConn?.element.type === 'rack') {
                delete safePatch.connectedSwitchId;
              }
            }
            if (target.type === 'rack') {
              delete safePatch.connectedSwitchId;
              delete safePatch.connectedSwitchIds;
              if (safePatch.rackMountType && safePatch.rackMountType !== resolveRackMountType(target)) {
                const mountSpec = RACK_MOUNT_TYPE_SPECS[safePatch.rackMountType];
                const currentUnits = safePatch.rackUnits ?? target.rackUnits ?? 24;
                if (!mountSpec.allowedUnits.includes(currentUnits)) {
                  safePatch.rackUnits = mountSpec.defaultUnits;
                }
                if (safePatch.pduOutletsCount === undefined) {
                  safePatch.pduOutletsCount = mountSpec.defaultPduOutlets;
                }
                if (safePatch.pduCapacityWatts === undefined) {
                  safePatch.pduCapacityWatts = mountSpec.defaultPduCapacityWatts;
                }
              }
            }
            // When mounting a switch/server inside a Rack, ensure electrical PDU power metadata is set
            if (canMountInsideRack(target) && Object.prototype.hasOwnProperty.call(safePatch, 'rackId')) {
              if (safePatch.rackId) {
                safePatch.rackPowerSource =
                  safePatch.rackPowerSource ?? target.rackPowerSource ?? 'rack_pdu';
              } else {
                safePatch.rackPowerSource = undefined;
                safePatch.rackPowerOutlet = undefined;
              }
            }

            return {
              past: pushUndo ? [...state.past.slice(-39), snapshotOf(site)] : state.past,
              future: pushUndo ? [] : state.future,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                elements: s.elements.map((el) => (el.id === id ? { ...el, ...safePatch } : el)),
              })),
            };
          }),

        commitElementPosition: (id, prevX, prevY, newX, newY) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const existingEl = site.elements.find((el) => el.id === id);
            if (existingEl?.positionLocked) return state;
            if (Math.abs(prevX - newX) < 0.5 && Math.abs(prevY - newY) < 0.5) {
              return state;
            }
            const nextRoomId = findContainingRoomId(newX, newY, site.rooms, 12);
            const nextRoom = nextRoomId ? site.rooms.find((r) => r.id === nextRoomId) : undefined;
            const preMoveSnap = snapshotOf({
              ...site,
              elements: site.elements.map((el) =>
                el.id === id ? { ...el, x: prevX, y: prevY } : el
              ),
            });
            const movedEl = site.elements.find((el) => el.id === id);
            let nextConnectedSwitchId = movedEl?.connectedSwitchId;
            let nextCables = site.cables;
            let nextRackId = movedEl?.rackId;
            let nextRackPowerSource = movedEl?.rackPowerSource;

            // Dropping a Switch or Server directly onto a Rack mounts it inside that Rack (AC PDU power only)
            if (movedEl && canMountInsideRack(movedEl)) {
              const dropRack = findNearestRackForMounting({ x: newX, y: newY }, site, 52);
              if (dropRack) {
                nextRackId = dropRack.id;
                nextRackPowerSource = movedEl.rackPowerSource ?? 'rack_pdu';
              }
            }

            if (movedEl && (movedEl.type === 'computer' || movedEl.type === 'printer') && nextRoomId) {
              const existingCable = site.cables.find((c) => c.targetElementId === id);
              const currentSourceEl = (existingCable?.sourceSwitchId || movedEl.connectedSwitchId)
                ? site.elements.find(
                  (e) => e.id === (existingCable?.sourceSwitchId || movedEl.connectedSwitchId)
                )
                : undefined;
              const currentSourceIsOtherRoomJack =
                currentSourceEl?.type === 'wallJack' &&
                resolveElementRoomIdOnFloor(currentSourceEl, site) !== nextRoomId;
              const isUnlinked = !existingCable && !movedEl.connectedSwitchId;

              if (isUnlinked || currentSourceIsOtherRoomJack) {
                const bestJack = findBestRoomWallJackForEndpoint(
                  { id, x: newX, y: newY, roomId: nextRoomId },
                  site
                );
                if (bestJack) {
                  nextConnectedSwitchId = bestJack.jack.id;
                  const filteredCables = site.cables.filter((c) => c.targetElementId !== id);
                  const patchCable: CableLink = {
                    id: existingCable?.id ?? uid('cable'),
                    sourceSwitchId: bestJack.jack.id,
                    targetElementId: id,
                    waypoints: [],
                    cableType: resolvePatchCableTypeForWallJack(
                      bestJack.jack,
                      site,
                      state.activeCableType
                    ),
                    extensionMethod: 'direct_patch',
                    color: existingCable?.color ?? pickNextCableColor(filteredCables),
                  };
                  nextCables = [...filteredCables, patchCable];
                }
              }
            }

            return {
              past: [...state.past.slice(-39), preMoveSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: nextCables,
                elements: s.elements.map((el) =>
                  el.id === id
                    ? {
                      ...el,
                      x: newX,
                      y: newY,
                      roomId: nextRoomId,
                      connectedSwitchId: nextConnectedSwitchId,
                      ...(canMountInsideRack(el)
                        ? { rackId: nextRackId, rackPowerSource: nextRackPowerSource }
                        : {}),
                      elevationLevel: nextRoom ? getRoomElevationLevel(nextRoom) : 0,
                    }
                    : el
                ),
              })),
            };
          }),

        commitElementGeometry: (id, prev, next) =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;
            const movedPosition = Math.abs(prev.x - next.x) >= 0.5 || Math.abs(prev.y - next.y) >= 0.5;
            if (
              !movedPosition &&
              Math.abs(prev.scale - next.scale) < 0.02 &&
              Math.abs((prev.rotationDeg ?? 0) - (next.rotationDeg ?? 0)) < 0.5
            ) {
              return state;
            }
            const nextRoomId = movedPosition ? findContainingRoomId(next.x, next.y, site.rooms, 12) : undefined;
            const nextRoom = nextRoomId ? site.rooms.find((r) => r.id === nextRoomId) : undefined;
            const preSnap = snapshotOf({
              ...site,
              elements: site.elements.map((el) =>
                el.id === id ? { ...el, ...prev } : el
              ),
            });
            const movedEl = site.elements.find((el) => el.id === id);
            let nextConnectedSwitchId = movedEl?.connectedSwitchId;
            let nextCables = site.cables;
            let nextRackId = movedEl?.rackId;
            let nextRackPowerSource = movedEl?.rackPowerSource;

            if (movedPosition && movedEl && canMountInsideRack(movedEl)) {
              const dropRack = findNearestRackForMounting({ x: next.x, y: next.y }, site, 52);
              if (dropRack) {
                nextRackId = dropRack.id;
                nextRackPowerSource = movedEl.rackPowerSource ?? 'rack_pdu';
              }
            }

            if (
              movedPosition &&
              movedEl &&
              (movedEl.type === 'computer' || movedEl.type === 'printer') &&
              nextRoomId
            ) {
              const existingCable = site.cables.find((c) => c.targetElementId === id);
              const currentSourceEl = (existingCable?.sourceSwitchId || movedEl.connectedSwitchId)
                ? site.elements.find(
                  (e) => e.id === (existingCable?.sourceSwitchId || movedEl.connectedSwitchId)
                )
                : undefined;
              const currentSourceIsOtherRoomJack =
                currentSourceEl?.type === 'wallJack' &&
                resolveElementRoomIdOnFloor(currentSourceEl, site) !== nextRoomId;
              const isUnlinked = !existingCable && !movedEl.connectedSwitchId;

              if (isUnlinked || currentSourceIsOtherRoomJack) {
                const bestJack = findBestRoomWallJackForEndpoint(
                  { id, x: next.x, y: next.y, roomId: nextRoomId },
                  site
                );
                if (bestJack) {
                  nextConnectedSwitchId = bestJack.jack.id;
                  const filteredCables = site.cables.filter((c) => c.targetElementId !== id);
                  const patchCable: CableLink = {
                    id: existingCable?.id ?? uid('cable'),
                    sourceSwitchId: bestJack.jack.id,
                    targetElementId: id,
                    waypoints: [],
                    cableType: resolvePatchCableTypeForWallJack(
                      bestJack.jack,
                      site,
                      state.activeCableType
                    ),
                    extensionMethod: 'direct_patch',
                    color: existingCable?.color ?? pickNextCableColor(filteredCables),
                  };
                  nextCables = [...filteredCables, patchCable];
                }
              }
            }

            return {
              past: [...state.past.slice(-39), preSnap],
              future: [],
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                cables: nextCables,
                elements: s.elements.map((el) =>
                  el.id === id
                    ? {
                      ...el,
                      ...next,
                      ...(movedPosition
                        ? {
                          roomId: nextRoomId,
                          connectedSwitchId: nextConnectedSwitchId,
                          ...(canMountInsideRack(el)
                            ? { rackId: nextRackId, rackPowerSource: nextRackPowerSource }
                            : {}),
                          elevationLevel: nextRoom ? getRoomElevationLevel(nextRoom) : 0,
                        }
                        : {}),
                    }
                    : el
                ),
              })),
            };
          }),

        deleteSelected: () =>
          set((state) => {
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const sets = getSelectionSets(state);
            if (sets.totalCount === 0) {
              // Support deleting a selected extension wing via Delete/Backspace if unlocked
              if (state.selectedExtensionWingId) {
                const targetExt = (site.buildingExtensions ?? []).find(
                  (e) => e.id === state.selectedExtensionWingId
                );
                if (targetExt && !targetExt.positionLocked) {
                  return {
                    past: [...state.past.slice(-39), snapshotOf(site)],
                    future: [],
                    ...EMPTY_CANVAS_SELECTION,
                    sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                      ...s,
                      buildingExtensions: (s.buildingExtensions ?? []).filter(
                        (e) => e.id !== targetExt.id
                      ),
                      rooms: s.rooms.map((r) =>
                        r.extensionWingId === targetExt.id ? { ...r, extensionWingId: undefined } : r
                      ),
                    })),
                  };
                }
              }
              return state;
            }

            const elDel = new Set(sets.elementIds);
            const cableDel = new Set(sets.cableIds);
            const wallDel = new Set(sets.wallIds);
            const deskDel = new Set(sets.deskIds);
            const roomDel = new Set(sets.roomIds);
            const annDel = new Set(sets.annotationIds);
            const symDel = new Set(sets.buildingSymbolIds);
            const deletedCoreGroupIds = new Set(
              (site.buildingSymbols ?? [])
                .filter(
                  (b) =>
                    symDel.has(b.id) &&
                    Boolean(b.verticalCoreGroupId) &&
                    b.syncAcrossBuildingFloors !== false &&
                    isVerticalCoreSymbolType(b.symbolType)
                )
                .map((b) => b.verticalCoreGroupId!)
            );
            const lockedFloorSet = new Set(state.lockedSiteIds);
            const sameBuildingAsActive = (s: SiteFloorPlan): boolean =>
              site.subFacilityId ? s.subFacilityId === site.subFacilityId : !s.subFacilityId;

            return {
              past: [...state.past.slice(-39), snapshotOf(site)],
              future: [],
              ...EMPTY_CANVAS_SELECTION,
              sites: state.sites.map((s) => {
                const isCurrent = s.id === state.activeSiteId;
                const filteredElements = (isCurrent
                  ? s.elements.filter((el) => !elDel.has(el.id))
                  : s.elements
                ).map((el) => {
                  const filteredConnIds = el.connectedSwitchIds
                    ? el.connectedSwitchIds.filter((id) => !elDel.has(id))
                    : undefined;
                  const nextRackId =
                    el.rackId && elDel.has(el.rackId) ? undefined : el.rackId;
                  const nextConnSwitchId =
                    el.connectedSwitchId && elDel.has(el.connectedSwitchId)
                      ? filteredConnIds?.[filteredConnIds.length - 1]
                      : el.connectedSwitchId;
                  const nextRoomId =
                    isCurrent && el.roomId && roomDel.has(el.roomId) ? undefined : el.roomId;
                  return {
                    ...el,
                    rackId: nextRackId,
                    connectedSwitchId: nextConnSwitchId,
                    ...(filteredConnIds ? { connectedSwitchIds: filteredConnIds } : {}),
                    ...(isCurrent ? { roomId: nextRoomId } : {}),
                  };
                });

                const filteredCables = s.cables.filter((c) => {
                  if (elDel.has(c.sourceSwitchId) || elDel.has(c.targetElementId)) return false;
                  if (isCurrent && cableDel.has(c.id)) return false;
                  return true;
                });

                if (!isCurrent) {
                  const shouldRemoveSiblingCores =
                    deletedCoreGroupIds.size > 0 &&
                    sameBuildingAsActive(s) &&
                    !lockedFloorSet.has(s.id) &&
                    (s.buildingSymbols ?? []).some(
                      (b) =>
                        b.verticalCoreGroupId &&
                        deletedCoreGroupIds.has(b.verticalCoreGroupId) &&
                        b.syncAcrossBuildingFloors !== false
                    );
                  return {
                    ...s,
                    elements: filteredElements,
                    cables: filteredCables,
                    ...(shouldRemoveSiblingCores
                      ? {
                        buildingSymbols: (s.buildingSymbols ?? []).filter(
                          (b) =>
                            !(
                              b.verticalCoreGroupId &&
                              deletedCoreGroupIds.has(b.verticalCoreGroupId) &&
                              b.syncAcrossBuildingFloors !== false
                            )
                        ),
                      }
                      : {}),
                  };
                }

                return {
                  ...s,
                  elements: filteredElements,
                  cables: filteredCables,
                  walls: s.walls.filter((w) => !wallDel.has(w.id)),
                  desks: s.desks
                    .filter((d) => !deskDel.has(d.id))
                    .map((d) =>
                      d.roomId && roomDel.has(d.roomId) ? { ...d, roomId: undefined } : d
                    ),
                  rooms: s.rooms.filter((r) => !roomDel.has(r.id)),
                  annotations: (s.annotations ?? [])
                    .filter((a) => !annDel.has(a.id))
                    .map((a) =>
                      a.roomId && roomDel.has(a.roomId) ? { ...a, roomId: undefined } : a
                    ),
                  buildingSymbols: (s.buildingSymbols ?? [])
                    .filter((b) => !symDel.has(b.id))
                    .map((b) =>
                      b.roomId && roomDel.has(b.roomId) ? { ...b, roomId: undefined } : b
                    ),
                };
              }),
            };
          }),

        setFloorplanImage: (url) =>
          set((state) => ({
            sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
              ...s,
              floorplanUrl: url,
            })),
          })),

        setFloorplanOpacity: (opacity) =>
          set((state) => ({
            sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
              ...s,
              floorplanOpacity: opacity,
            })),
          })),

        undo: () =>
          set((state) => {
            if (state.past.length === 0) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const previous = state.past[state.past.length - 1];
            const remainingPast = state.past.slice(0, -1);
            const currentSnap = snapshotOf(site);

            return {
              past: remainingPast,
              future: [currentSnap, ...state.future.slice(0, 39)],
              ...EMPTY_CANVAS_SELECTION,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                ...(previous.buildingFootprint !== undefined
                  ? { buildingFootprint: previous.buildingFootprint }
                  : {}),
                ...(previous.buildingExtensions !== undefined
                  ? { buildingExtensions: previous.buildingExtensions }
                  : {}),
                rooms: previous.rooms,
                desks: previous.desks,
                elements: previous.elements,
                cables: previous.cables,
                walls: previous.walls,
                annotations: previous.annotations,
                buildingSymbols: previous.buildingSymbols,
                pixelsPerMeter: previous.pixelsPerMeter,
              })),
            };
          }),

        redo: () =>
          set((state) => {
            if (state.future.length === 0) return state;
            const site = state.sites.find((s) => s.id === state.activeSiteId);
            if (!site) return state;

            const next = state.future[0];
            const remainingFuture = state.future.slice(1);
            const currentSnap = snapshotOf(site);

            return {
              past: [...state.past.slice(-39), currentSnap],
              future: remainingFuture,
              ...EMPTY_CANVAS_SELECTION,
              sites: updateCurrentSite(state.sites, state.activeSiteId, (s) => ({
                ...s,
                ...(next.buildingFootprint !== undefined
                  ? { buildingFootprint: next.buildingFootprint }
                  : {}),
                ...(next.buildingExtensions !== undefined
                  ? { buildingExtensions: next.buildingExtensions }
                  : {}),
                rooms: next.rooms,
                desks: next.desks,
                elements: next.elements,
                cables: next.cables,
                walls: next.walls,
                annotations: next.annotations,
                buildingSymbols: next.buildingSymbols,
                pixelsPerMeter: next.pixelsPerMeter,
              })),
            };
          }),
      };

      // Defense-in-depth Per-Floor Plan Lock guard:
      // Only blocks mutations targeting the currently active floor plan when THIS floor plan is locked
      // (`lockedSiteIds.includes(activeSiteId)`). Creating new floor plans (`addSite`), adding buildings,
      // switching floors, reordering floors, and editing other unlocked floors remain completely free.
      // Cross-floor/target-specific actions (`deleteSite`, `deleteSubFacility`, `cloneActiveFloorToTarget`,
      // `placeDiscoveredDeviceOnFloor`, `alignBuildingFloorsCenter`) enforce their own per-floor lock checks.
      const lockedActionFallbackReturns: Partial<Record<keyof PlannerState, () => unknown>> = {
        // Items & Selection bulk mutations on the active floor (move, duplicate, align, delete)
        moveSelectedItems: () => undefined,
        commitMultiSelectionMove: () => undefined,
        duplicateSelectedItems: () => undefined,
        alignSelectedItems: () => undefined,
        deleteSelected: () => undefined,
        undo: () => undefined,
        redo: () => undefined,
        // Elements & Catalog placement on the active floor
        addElement: () => '',
        addElementFromCatalog: () => '',
        addFiberElement: () => '',
        applyHardwarePreset: () => undefined,
        updateElement: () => undefined,
        commitElementPosition: () => undefined,
        commitElementGeometry: () => undefined,
        // Annotations & Building Accessories on the active floor
        addAnnotation: () => '',
        updateAnnotation: () => undefined,
        commitAnnotationGeometry: () => undefined,
        addBuildingSymbol: () => '',
        updateBuildingSymbol: () => undefined,
        commitBuildingSymbolGeometry: () => undefined,
        convertRoomToBuildingSymbol: () => '',
        convertBuildingSymbolToRoom: () => '',
        // Rooms, Corridors, Desks & Footprint on the active floor
        createBuildingFootprint: () => undefined,
        updateBuildingFootprint: () => undefined,
        removeBuildingFootprint: () => undefined,
        fitBuildingFootprintToBounds: () => false,
        syncFootprintFromBaseFloor: () => false,
        addBuildingExtension: () => '',
        updateBuildingExtension: () => undefined,
        removeBuildingExtension: () => undefined,
        populateBuildingExtension: () => [],
        addRoomToExtension: () => '',
        createExtensionFromRooms: () => '',
        assignRoomsToExtension: () => undefined,
        addRoom: () => '',
        provisionRoomWithNetworkPoints: () => ({
          roomId: '',
          createdElementIds: [],
          createdCableIds: [],
        }),
        addNetworkPointsToRoom: () => ({ createdElementIds: [], createdCableIds: [] }),
        quickInsertNextPlannedRoom: () => undefined,
        quickInsertCorridor: () => '',
        generateRoomsOnActiveFloor: () => undefined,
        distributeNetworkOnActiveFloor: () => 0,
        updateRoom: () => undefined,
        setRoomsDepartment: () => undefined,
        moveRoomWithContents: () => undefined,
        commitRoomMoveWithContents: () => undefined,
        moveEntireBuilding: () => undefined,
        commitEntireBuildingMove: () => undefined,
        commitRoomGeometry: () => undefined,
        reorderRoom: () => undefined,
        mergeRooms: () => null,
        addDesk: () => '',
        addDeskInsideRoom: () => '',
        updateDesk: () => undefined,
        commitDeskPosition: () => undefined,
        commitDeskGeometry: () => undefined,
        // Walls, Calibration & Cables on the active floor
        applyScaleCalibration: () => undefined,
        addWall: () => '',
        updateWallEndpoints: () => undefined,
        commitWallEndpoints: () => undefined,
        deleteWall: () => undefined,
        splitRoomByWall: () => false,
        startCableFromSwitch: () => undefined,
        addCableWaypoint: () => undefined,
        finishCableAtElement: () => undefined,
        autoConnectCable: () => undefined,
        updateCableWaypoints: () => undefined,
        commitCableWaypoints: () => undefined,
        insertCableWaypoint: () => undefined,
        removeCableWaypoint: () => undefined,
        setCablePresetRoute: () => undefined,
        updateCableMeta: () => undefined,
        deleteCable: () => undefined,
        reverseCableDirection: () => false,
        // Active floor background, metadata & copy/paste
        setFloorplanImage: () => undefined,
        setFloorplanOpacity: () => undefined,
        updateActiveSiteMeta: () => undefined,
        copyActiveFloorPlan: () => false,
        pasteCopiedFloorPlanToActive: () => false,
      };

      const mutableStore = store as unknown as Record<string, unknown>;
      for (const [key, fallbackFn] of Object.entries(lockedActionFallbackReturns)) {
        const original = mutableStore[key];
        if (typeof original === 'function' && fallbackFn) {
          mutableStore[key] = (...args: unknown[]) => {
            const st = get();
            if (st.lockedSiteIds.includes(st.activeSiteId)) return fallbackFn();
            return (original as (...a: unknown[]) => unknown)(...args);
          };
        }
      }

      return store;
    },
    {
      name: 'netplan-facility-planner-v5',
      storage: createJSONStorage((): StateStorage => {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage;
        }
        const mem = new Map<string, string>();
        return {
          getItem: (k) => mem.get(k) ?? null,
          setItem: (k, v) => {
            mem.set(k, v);
          },
          removeItem: (k) => {
            mem.delete(k);
          },
        };
      }),
      partialize: (state) => ({
        layers: state.layers,
        snapToGrid: state.snapToGrid,
        lockedSiteIds: state.lockedSiteIds,
        showPaletteSidebar: state.showPaletteSidebar,
        showPropertiesSidebar: state.showPropertiesSidebar,
        activePage: state.activePage,
        floorplanViewMode: state.floorplanViewMode,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<PlannerState>;
        const nextLockedSiteIds = Array.isArray(persisted.lockedSiteIds)
          ? persisted.lockedSiteIds.filter((id): id is string => typeof id === 'string')
          : [];
        const rawPage = persisted.activePage as string | undefined;
        const safeActivePage: WorkspacePage =
          rawPage && rawPage !== 'world3d'
            ? (rawPage as WorkspacePage)
            : currentState.activePage;
        const merged: PlannerState = {
          ...currentState,
          ...persisted,
          activePage: safeActivePage,
          lockedSiteIds: nextLockedSiteIds,
          isPlanLocked: nextLockedSiteIds.includes(currentState.activeSiteId),
        };
        return merged;
      },
    }
  )
);

function scheduleAutoSaveRetry(): void {
  if (!isBrowserEnv) return;
  if (retrySyncTimer) clearTimeout(retrySyncTimer);
  const delaysMs = [900, 2200, 4500, 8000];
  const delay = delaysMs[Math.min(autoSaveRetryCount, delaysMs.length - 1)];
  autoSaveRetryCount += 1;
  retrySyncTimer = setTimeout(() => {
    retrySyncTimer = null;
    void flushAutoSaveToServer(false);
  }, delay);
}

function flushDirtyAutoSaveCheckpointNow(): void {
  if (checkpointWriteTimer) {
    clearTimeout(checkpointWriteTimer);
    checkpointWriteTimer = null;
  }
  if (!hasDirtyCheckpoint) return;
  const latest = usePlannerStore.getState();
  if (!latest.activeEntityId) return;
  hasDirtyCheckpoint = false;
  writeAutoSaveCheckpoint({
    entityId: latest.activeEntityId,
    savedAtMs: Date.now(),
    syncedToServer: false,
    needsFullEntitySync: pendingFullEntitySync,
    facility: latest.facility,
    subFacilities: latest.subFacilities,
    activeSubFacilityId: latest.activeSubFacilityId,
    sites: latest.sites,
    activeSiteId: latest.activeSiteId,
    layers: latest.layers,
    snapToGrid: latest.snapToGrid,
  });
}

async function flushAutoSaveToServer(keepalive = false): Promise<void> {
  if (!isBrowserEnv) return;
  const latest = usePlannerStore.getState();
  if (!latest.currentUser || !latest.activeEntityId || !latest.hasCompletedSetup) return;
  if (!userHasPermission(latest.currentUser, 'workspace:design')) return;

  if (canvasSyncTimer) {
    clearTimeout(canvasSyncTimer);
    canvasSyncTimer = null;
  }
  if (retrySyncTimer) {
    clearTimeout(retrySyncTimer);
    retrySyncTimer = null;
  }

  // Only serialize local checkpoint if unsaved workspace changes haven't been checkpointed yet
  flushDirtyAutoSaveCheckpointNow();

  if (isServerSyncInFlight && !keepalive) {
    hasQueuedServerSync = true;
    return;
  }

  const canFullSync = userHasPermission(latest.currentUser, 'facility:edit');
  const shouldFullSync = pendingFullEntitySync && canFullSync;

  isServerSyncInFlight = true;
  if (!keepalive && latest.syncStatus !== 'saving') {
    usePlannerStore.setState({ syncStatus: 'saving', syncError: null });
  }
  try {
    if (shouldFullSync) {
      await workspaceApi.updateActiveEntity(
        {
          entityId: latest.activeEntityId,
          facility: latest.facility,
          subFacilities: latest.subFacilities,
          activeSubFacilityId: latest.activeSubFacilityId,
          sites: latest.sites,
          activeSiteId: latest.activeSiteId,
          layers: latest.layers,
          snapToGrid: latest.snapToGrid,
        },
        { keepalive }
      );
      pendingFullEntitySync = false;
    } else {
      await workspaceApi.saveCanvas(
        {
          activeSubFacilityId: latest.activeSubFacilityId,
          activeSiteId: latest.activeSiteId,
          layers: latest.layers,
          snapToGrid: latest.snapToGrid,
          sites: latest.sites,
          subFacilities: latest.subFacilities,
          facility: latest.facility,
        },
        { keepalive }
      );
    }

    autoSaveRetryCount = 0;
    markAutoSaveCheckpointSynced(latest.activeEntityId);
    if (!keepalive) {
      usePlannerStore.setState({
        syncStatus: 'saved',
        syncError: null,
        lastSavedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    if (!keepalive) {
      usePlannerStore.setState({
        syncStatus: 'error',
        syncError: err instanceof Error ? err.message : 'تعذر الحفظ في SQLite',
      });
      scheduleAutoSaveRetry();
    }
  } finally {
    isServerSyncInFlight = false;
    if (hasQueuedServerSync && !keepalive) {
      hasQueuedServerSync = false;
      void flushAutoSaveToServer(false);
    }
  }
}

if (isBrowserEnv) {
  usePlannerStore.subscribe((state, prev) => {
    if (state.sites !== prev.sites) {
      syncSitesFootprintsToBackupCache(state.sites);
    }
    if (isHydratingFromServer) return;
    if (!state.currentUser || !state.activeEntityId || !state.hasCompletedSetup) return;
    if (!userHasPermission(state.currentUser, 'workspace:design')) return;

    const workspaceChanged =
      state.facility !== prev.facility ||
      state.sites !== prev.sites ||
      state.subFacilities !== prev.subFacilities ||
      state.activeSiteId !== prev.activeSiteId ||
      state.activeSubFacilityId !== prev.activeSubFacilityId ||
      state.layers !== prev.layers ||
      state.snapToGrid !== prev.snapToGrid;

    if (!workspaceChanged) return;

    if (
      state.subFacilities.length !== prev.subFacilities.length ||
      state.sites.length !== prev.sites.length ||
      state.facility.facilityName !== prev.facility.facilityName ||
      state.facility.organizationName !== prev.facility.organizationName ||
      state.facility.siteCode !== prev.facility.siteCode
    ) {
      pendingFullEntitySync = true;
    }

    // 1. Debounced local checkpoint (450ms) prevents synchronous 1MB JSON.stringify freezing drags & clicks,
    //    while `flushOnLeave` flushes synchronously on refresh/tab-close so zero edits are ever lost.
    hasDirtyCheckpoint = true;
    if (checkpointWriteTimer) clearTimeout(checkpointWriteTimer);
    checkpointWriteTimer = setTimeout(() => {
      flushDirtyAutoSaveCheckpointNow();
    }, 450);

    // 2. Batched SQLite server auto-save (650ms debounce + auto-retry)
    if (canvasSyncTimer) clearTimeout(canvasSyncTimer);
    if (state.syncStatus !== 'saving') {
      usePlannerStore.setState({ syncStatus: 'saving', syncError: null });
    }
    canvasSyncTimer = setTimeout(() => {
      canvasSyncTimer = null;
      void flushAutoSaveToServer(false);
    }, 650);
  });

  // Flush any pending auto-save cleanly before page reload, tab close, tab switch, or Vite HMR full reload
  const flushOnLeave = () => {
    flushDirtyAutoSaveCheckpointNow();
    const state = usePlannerStore.getState();
    const cp = readAutoSaveCheckpoint();
    if (canvasSyncTimer || (cp && !cp.syncedToServer && cp.entityId === state.activeEntityId)) {
      void flushAutoSaveToServer(true);
    }
  };
  window.addEventListener('pagehide', flushOnLeave);
  window.addEventListener('beforeunload', flushOnLeave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushOnLeave();
    }
  });
  window.addEventListener('online', () => {
    const cp = readAutoSaveCheckpoint();
    const state = usePlannerStore.getState();
    if (state.syncStatus === 'error' || (cp && !cp.syncedToServer)) {
      void flushAutoSaveToServer(false);
    }
  });
  const hot = (import.meta as { hot?: { on: (event: string, cb: () => void) => void } }).hot;
  hot?.on('vite:beforeFullReload', flushOnLeave);
}
