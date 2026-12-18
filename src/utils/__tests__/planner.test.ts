import { describe, expect, it } from 'vitest';
import {
  createDefaultSiteHandoverForm,
  createPerSiteHandoverForms,
  extractSiteHandoverPlanMetrics,
  generateHandoverDigitalSeal,
  sha256HexSync,
  syncHandoverFormWithFloorplan,
  verifyHandoverDigitalSeal,
} from '../siteHandover';
import {
  buildGypsumDividerGeometry,
  isPointInsideGypsumEnclosure,
  resolveGypsumConfig,
} from '../gypsumPartition';
import {
  computeBlueprintWithSiteLegendLayout,
  computeSiteKeyLegendStats,
  drawSiteKeyLegendOnCanvas,
} from '../siteLegend';
import {
  clampFloatingWindowToSafeArea,
  computeRectIntersectionArea,
  pickNonOverlappingDockCorner,
} from '../floatingWindowLayout';
import {
  computeOpenSpaceDepthFromArea,
  createDefaultOpenSpaceConfig,
  resolveSiteOpenSpaceGeometry,
} from '../sitePlotSpace';
import {
  computeExtensionSharedPassageSegment,
  computeExtensionWingAreaUsage,
  isPointInExtensionWing,
  resolveRoomExtensionWingId,
} from '../buildingExtensions';
import {
  analyzeAngledFacade,
  buildAngledFacadeOutlinePoints,
  computeCutDepthForAngleDeg,
  getFootprintWorldPolygon,
} from '../angledFacade';
import {
  buildRecessedNotchBoundary,
  computeRoomBoundaryGeometry,
  deleteRoomBoundaryVertex,
  splitRoomBoundaryEdge,
} from '../roomBoundary';
import {
  computeBuiltOnlyFootprint,
  computePlanarPolygonsUnion,
  isPointStrictlyInPolygon,
} from '../footprintTrim';
import {
  computePolygonEdgeInwardRotationDeg,
  snapAccessoryToNearestWall,
} from '../wallSnap';
import {
  bomReportToCsv,
  generateBomReport,
  generateMultiSiteBomReport,
  getSwitchPowerAndPorts,
} from '../bomCalculator';
import { computeDeviceLocationAndDistance } from '../networkDistance';
import {
  computeElementScaleFromHandle,
  computePolygonEdgeDrag,
  computePolygonVertexDrag,
  computeResizedBox,
  computeResizedCenterBox,
  computeRoomLabelLayout,
  computeRotationDegFromPointer,
  DEFAULT_ELEMENT_SCALE,
  getCenterBoxResizeHandles,
  getPolygonRoomHandles,
  getRectResizeHandles,
  getResizeHandleMetrics,
  getRotationHandlePoint,
  resolveElementDisplayMode,
} from '../canvasResize';
import {
  CABLE_EXTENSION_SPECS,
  CABLE_TYPE_SPECS,
  DEFAULT_INTER_BUILDING_METERS,
  FIBER_SYMBOL_PRESETS,
  getCableExtensionSpec,
  getCableTypeSpec,
} from '../../data/fiberCatalog';
import {
  alignAllFloorsToSharedCenter,
  DEFAULT_FLOOR_HEIGHT_METERS,
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  FLOORPLAN_SHEET_CENTER,
  MIN_LABEL_FONT_SIZE,
  calculateCableMetrics,
  computeBlueprintLabelLayout,
  computeCableLabelPlacements,
  computeTextPillSize,
  findBuildingSiblingSites,
  findReferenceBaseFloor,
  formatCableLengthLabel,
  formatJackLabel,
  getBuildingConnectableSources,
  getBuildingSymbolLabelBaseY,
  getCableFullPoints,
  getCableRouteColor,
  getCrossBuildingConnectableSources,
  getElementLabelBaseY,
  getFloorIntrinsicBounds,
  isBuildingSymbolLabelVisible,
  isElementLabelVisible,
  measureCanvasTextWidth,
  pickNextCableColor,
  pointAtPolylineRatio,
  recenterFloorToPoint,
  resolveBuildingElement,
  resolveCableAnchor,
  resolveFloorStructuralFootprint,
} from '../geometry';
import {
  formatDecimal,
  formatMetersLabel,
  normalizeNumericInput,
  parseLocaleNumber,
  roundDecimal,
} from '../numberFormat';
import {
  analyzeClientRangeOverlaps,
  expandContiguousSubnetsFromFirstToLast,
  mergeOverlappingClientRanges,
  parseBulkRangesText,
  parseRangeEntryClient,
} from '../networkRangeAnalysis';
import {
  buildNetworkRangeReports,
  matchesIpRangeSearchQuery,
  networkRangeReportToCsv,
  networkRangeReportToExcelHtml,
  parseIpRangeSearchFilter,
} from '../networkRangeReport';
import {
  buildNetworkPointCode,
  buildNetworkPointLabelCardText,
  findDuplicatePointCodes,
  normalizePointNumber,
  parseNetworkPointNumberFromCode,
  resolveNetworkPointLocationSummary,
  suggestNextPointNumber,
} from '../networkPointIdentity';
import {
  clampWindowDragOffset,
  computeDragBoundsDelta,
} from '../windowDrag';
import { computeViewportSafeMenuPosition } from '../viewportMenu';
import { stripSolidBackgroundFromRgba } from '../logoTransparency';
import {
  computeRackPowerSummary,
  getIntraRackSwitchFeedLinks,
  isNetworkCableAllowedBetween,
  isSameRackSwitchFeedLink,
  resolveRackMountType,
  sanitizeRackDataCablesAcrossSites,
} from '../rackPower';
import {
  applyEditedCodeSequenceReorder,
  parseBuildingSequenceCode,
  reorderBuildingsBySequenceNumber,
} from '../buildingSequence';
import {
  classifyArchitecturalFloor,
  getFloorShortBadge,
  sortFloorsArchitecturally,
  suggestFloorCodeSuffix,
} from '../floorOrder';
import {
  buildRoomDoorsUpdate,
  buildVirtualRoomDoorSymbols,
  computeRoomDoorGeometry,
  computeRoomDoorsGeometry,
  computeSingleRoomDoorGeometry,
  createDefaultRoomDoor,
  findAdjacentRoomSharedWalls,
  getRoomDoors,
  pickNextSmartRoomDoor,
  projectPointerToRoomWallDoor,
  resolveSmartRoomDoorSide,
} from '../roomDoor';
import {
  computeStaircaseDesignSpecs,
  formatStairClimbTargetSummary,
  formatStairSpanBadge,
  isStairSymbolType,
  STAIR_MATERIAL_OPTIONS_AR,
  STAIR_RAILING_OPTIONS_AR,
  STAIR_TYPE_OPTIONS_AR,
} from '../staircase';
import {
  computeRoomOutletConduitPath,
  computeRoomWallOutletPositions,
  findBestRoomWallJackForEndpoint,
  getWallJackPortUsage,
} from '../roomNetworkProvisioning';
import {
  DEFAULT_ANNOTATION_LINE_HEIGHT,
  DEFAULT_LABEL_LINE_HEIGHT,
  DEVICE_CATALOG_PRESETS,
  HP_NETWORK_PRINTER_PRESETS,
  matchDiscoveredDeviceToCatalog,
  normalizeTextLineHeight,
  sortCatalogEntriesChronologically,
} from '../../data/deviceCatalog';
import { drawAnnotationVector } from '../canvasVectorDraw';
import { snapDoorOrWindowToNearestWall } from '../wallSnap';
import {
  assembleCmykPagesToPdf,
  compressZlibDeflate,
  drawReportCoverOnCanvas,
  formatReportPageNumber,
  getPdfPagePoints,
  hexToCmyk,
  rgbaBufferToCmykBuffer,
  rgbToCmyk,
} from '../cmykReportPdf';
import {
  applyAgentAutoFix,
  buildReportMetricsSnapshot,
  computeEngineeringReportFingerprint,
  createDefaultReportWizardConfig,
  extractEngineeringAdditionsSummary,
  generateReportDraftWithAgent,
  handleInternalAgentCommand,
  PROFESSIONAL_REPORT_SKILLS,
  REPORT_TEMPLATES,
  reviewReportWithAgent,
  syncReportConfigWithEngineering,
} from '../reportAgent';
import {
  computeCorridorEndWallSegment,
  computeRoomDividerWallSegment,
  extendWallToEnclosingRoomBounds,
  findSplittableRoomForWall,
  resizeWallEndpointsToMeters,
  snapWallPointToArchitecture,
  straightenWallEndpoints,
} from '../wallDrawing';
import {
  DiscoveredNetworkDevice,
  FacilityProfile,
  FloorRoom,
  SiteFloorPlan,
  SubFacility,
} from '../../types/network';
import {
  createDemoSite,
  defaultDemoFacility,
  getSelectionSets,
  markAutoSaveCheckpointSynced,
  readAutoSaveCheckpoint,
  resolveWorkspaceWithAutoSaveCheckpoint,
  restoreMissingBuildingFootprints,
  syncSitesFootprintsToBackupCache,
  usePlannerStore,
  writeAutoSaveCheckpoint,
} from '../../store/usePlannerStore';
import {
  getNextSiblingFloor,
  hasFloorDrawnContent,
} from '../floorClone';
import {
  ANNOTATION_PRESETS,
  BUILDING_SYMBOL_PRESETS,
} from '../../data/librariesCatalog';
import {
  buildComprehensiveEntityReport,
  comprehensiveReportToCsv,
  comprehensiveReportToExcelXml,
} from '../entityReport';
import {
  buildAutoRoomLayout,
  collectRoomMoveMembership,
  computeFloorAreaSummary,
  computeFootprintEnvelopeForRooms,
  computeNextCorridorPlacement,
  createDefaultBuildingFootprint,
  DEPARTMENT_COLOR_PRESETS,
  detectStackedRoomElevationLevel,
  extractFloorDepartmentsLegend,
  findContainingRoomId,
  getBuildingSymbolAreaSqMeters,
  getRoomAreaSqMeters,
  getRoomElevationLevel,
  getRoomFloorPolygon,
  getRoomZoneSpec,
  isAreaConsumingBuildingSymbolType,
  isPointInPolygon,
  isPointInRoom,
  mergeRoomsGeometry,
  resolveElementRoomElevationLevel,
  resolvePointRoomElevationLevel,
  resolveRoomDepartmentTheme,
  scaleRoomOutlinePoints,
  translateEntireBuildingFloor,
  translateRoomWithMembership,
} from '../roomLayout';
import {
  assembleJpegPagesToPdf,
  BLUEPRINT_PRINT_SCOPE_OPTIONS,
  buildProjectJsonContent,
  computeFloorPrintMetrics,
  drawCampusDiagramIntoBox,
  drawEntityMapIntoBox,
  drawVectorBlueprintIntoBox,
  filterExportableFloors,
  getFloorContentBounds,
  hasFloorContent,
  parseImportedProjectJson,
  sortAndFilterBlueprints,
} from '../projectExport';
import {
  drawIsometricBlueprintIntoBox,
  resolveIsometricPrintConfig,
  resolveIsometricPrintTarget,
} from '../isometricCanvasDraw';
import {
  BUILDING_GRAPHIC_PRESETS,
  buildCampusTopologyLayout,
  getCampusDiagramBounds,
  getDefaultBuildingCampusPosition,
  resolveBuildingGraphicStyle,
} from '../campusLayout';
import {
  buildIsometricBuildingScene,
  buildIsometricCampusScene,
  ISO_WALL_MATERIAL_THEMES,
  IsoWallMaterialTheme,
  projectIsoPoint,
} from '../isometricProjection';
import {
  buildEntityMapGraph,
  computeEntityMapDistribution,
  detectPrimaryHubSubId,
} from '../entityMapLayout';
import { buildEntityMap3DBuildingModel } from '../entityMap3dBuilding';
import {
  computeBuildingExteriorRect,
  normalizeExteriorDragBox,
  sortExteriorElementsForRender,
} from '../exteriorSitePlan';
import {
  getHardwareChassisMetrics,
  isRealisticHardwareType,
  resolveHardwareVisualKind,
} from '../hardwareVisuals';
import {
  CANVAS_LABEL_COLOR_OPTIONS,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_LABEL_FILL_COLOR,
  resolveLabelColorTheme,
  toDeviceCatalogEntries,
} from '../../data/deviceCatalog';
import { drawTextPillBadge } from '../canvasVectorDraw';

describe('Geometry & Cat6 Cable Rules', () => {
  it('adds 15% engineering slack margin and flags cables exceeding 90m', () => {
    const ok = calculateCableMetrics(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
      ],
      25
    );
    expect(ok.rawMeters).toBeCloseTo(40, 2);
    expect(ok.totalMeters).toBeCloseTo(46, 2);
    expect(ok.exceedsCat6Limit).toBe(false);

    const over = calculateCableMetrics(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
      ],
      25
    );
    expect(over.rawMeters).toBeCloseTo(80, 2);
    expect(over.totalMeters).toBeCloseTo(92, 2);
    expect(over.exceedsCat6Limit).toBe(true);
  });

  it('formats wall jack code as [SITE]-[RACK]-P[01]', () => {
    expect(formatJackLabel('hq', 'r1', 1)).toBe('HQ-R1-P01');
    expect(formatJackLabel('b2', 'r3', 14)).toBe('B2-R3-P14');
  });
});

describe('PoE Budget & BOM Calculator', () => {
  it('calculates PoE budget usage, port counts, and detects overload', () => {
    const site: SiteFloorPlan = {
      id: 's1',
      siteCode: 'HQ',
      name: 'Test Site',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 1,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [
        { id: 'r1', type: 'rack', name: 'MDF-R1', rackCode: 'R1', rackUnits: 24, x: 0, y: 0 },
        {
          id: 'sw1',
          type: 'switch',
          name: 'SW-01',
          ports: 24,
          isPoe: true,
          poeBudgetWatts: 50,
          rackId: 'r1',
          x: 0,
          y: 0,
        },
        {
          id: 'ap1',
          type: 'wifiAp',
          name: 'AP-01',
          powerWatts: 30,
          coverageRadiusMeters: 12,
          connectedSwitchId: 'sw1',
          x: 250,
          y: 0,
        },
        {
          id: 'ap2',
          type: 'wifiAp',
          name: 'AP-02',
          powerWatts: 15,
          coverageRadiusMeters: 12,
          connectedSwitchId: 'sw1',
          x: 500,
          y: 0,
        },
        {
          id: 'ap3',
          type: 'wifiAp',
          name: 'AP-03',
          powerWatts: 15,
          coverageRadiusMeters: 12,
          connectedSwitchId: 'sw1',
          x: 750,
          y: 0,
        },
        {
          id: 'j1',
          type: 'wallJack',
          name: 'HQ-R1-P01',
          jackVariant: 'dual',
          connectedSwitchId: 'sw1',
          x: 100,
          y: 0,
        },
      ],
      cables: [
        { id: 'c1', sourceSwitchId: 'sw1', targetElementId: 'ap1', waypoints: [], cableType: 'Cat6' },
      ],
    };

    const sw = site.elements.find((e) => e.id === 'sw1')!;
    const stats = getSwitchPowerAndPorts(sw, site.elements, site.cables);

    expect(stats.usedWatts).toBe(60);
    expect(stats.budgetWatts).toBe(50);
    expect(stats.isOverPoeBudget).toBe(true);
    expect(stats.usedPorts).toBe(5);
  });

  it('generates BOM with 305m cable rolls, faceplates, keystones, patch panels, and facility metadata', () => {
    const demo = createDemoSite();
    const report = generateBomReport(demo, defaultDemoFacility);

    expect(report.racksCount).toBe(1);
    expect(report.totalSwitches).toBe(1);
    expect(report.faceplatesCount).toBe(2);
    expect(report.keystoneJacksCount).toBe(3);
    expect(report.wifiAp15wCount).toBe(1);
    expect(report.wifiAp30wCount).toBe(1);
    expect(report.totalCableMeters).toBeGreaterThan(0);
    expect(report.cableRolls305m).toBe(Math.ceil(report.totalCableMeters / 305));
    expect(report.patchPanels24Total).toBe(1);

    const csv = bomReportToCsv(report);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(defaultDemoFacility.organizationName);
    expect(csv).toContain('Cat6');
  });

  it('dynamically updates cable endpoints when elements move', () => {
    const demo = createDemoSite();
    const cable = demo.cables[0];
    const ptsBefore = getCableFullPoints(cable, demo.elements);
    const targetIdx = demo.elements.findIndex((e) => e.id === cable.targetElementId);
    demo.elements[targetIdx] = { ...demo.elements[targetIdx], x: 50, y: 50 };
    const ptsAfter = getCableFullPoints(cable, demo.elements);
    expect(ptsAfter[ptsAfter.length - 1]).toEqual({ x: 50, y: 50 });
    expect(ptsBefore[ptsBefore.length - 1]).not.toEqual({ x: 50, y: 50 });
  });
});

describe('Facility Registration, Blank Room Builder & Auto Layout', () => {
  it('supports auto-layout generation of rooms containing employee desks per floor', () => {
    usePlannerStore.getState().registerFacilityAndStart({
      organizationName: 'جامعة المستقبل',
      facilityName: 'كلية الهندسة',
      siteCode: 'ENG',
      facilityType: 'منشأة تعليمية',
      totalFloors: 2,
      city: 'جدة',
      address: 'الحي الجامعي',
      contactEngineer: 'م. خالد',
      contactPhone: '0551234567',
      referenceNumber: 'EDU-2026',
      notes: 'تجهيز معامل الحاسب',
      creationMethod: 'autoLayout',
      floorPlans: [
        { floorNumber: 1, roomsCount: 3, desksCount: 0 },
        { floorNumber: 2, roomsCount: 2, desksCount: 0 },
      ],
      includeSampleFloorplanOnFirstFloor: false,
    });

    const state = usePlannerStore.getState();
    expect(state.hasCompletedSetup).toBe(true);
    expect(state.sites).toHaveLength(2);
    expect(state.sites[0].rooms).toHaveLength(3);
    expect(state.sites[0].desks).toHaveLength(0);
    expect(state.sites[1].rooms).toHaveLength(2);
    expect(state.sites[1].desks).toHaveLength(0);
  });

  it('supports blank-page mode to draw rooms and tracks room counts cleanly without workstations', () => {
    usePlannerStore.getState().registerFacilityAndStart({
      organizationName: 'هيئة التطوير',
      facilityName: 'مبنى المشاريع',
      siteCode: 'DEV',
      facilityType: 'مبنى حكومي',
      totalFloors: 2,
      city: 'الرياض',
      address: 'النخيل',
      contactEngineer: 'م. سعد',
      contactPhone: '0501112223',
      referenceNumber: 'DEV-01',
      notes: '',
      creationMethod: 'blank',
      floorPlans: [
        { floorNumber: 1, roomsCount: 5, desksCount: 0 },
        { floorNumber: 2, roomsCount: 3, desksCount: 0 },
      ],
      includeSampleFloorplanOnFirstFloor: false,
    });

    const state = usePlannerStore.getState();
    expect(state.toolMode).toBe('drawRoom');
    expect(state.sites[0].floorplanUrl).toBeNull();
    expect(state.sites[0].rooms).toHaveLength(0);
    expect(state.sites[0].desks).toHaveLength(0);
    expect(state.sites[0].elements).toHaveLength(0);
    expect(state.sites[0].plannedRoomsCount).toBe(5);
    expect(state.sites[0].plannedDesksCount).toBe(0);

    // Manually draw a room on the blank sheet
    const roomId = usePlannerStore.getState().addRoom({
      name: 'غرفة السيرفرات',
      x: 100,
      y: 100,
      width: 240,
      height: 180,
    });
    expect(usePlannerStore.getState().sites[0].rooms).toHaveLength(1);
    expect(usePlannerStore.getState().selectedRoomId).toBe(roomId);

    // Moving the room + Undo / Redo works cleanly
    usePlannerStore.getState().commitRoomGeometry(
      roomId,
      { x: 100, y: 100, width: 240, height: 180 },
      { x: 160, y: 140, width: 240, height: 180 }
    );
    expect(usePlannerStore.getState().sites[0].rooms[0].x).toBe(160);

    usePlannerStore.getState().undo();
    expect(usePlannerStore.getState().sites[0].rooms[0].x).toBe(100);
    usePlannerStore.getState().undo();
    expect(usePlannerStore.getState().sites[0].rooms).toHaveLength(0);
    usePlannerStore.getState().redo();
    expect(usePlannerStore.getState().sites[0].rooms).toHaveLength(1);

    // Elements & scale calibration
    const addedId = usePlannerStore.getState().addElement('wifiAp', 300, 300);
    expect(usePlannerStore.getState().sites[0].elements).toHaveLength(1);
    expect(usePlannerStore.getState().selectedElementId).toBe(addedId);
    usePlannerStore.getState().applyScaleCalibration(10, 500);
    expect(usePlannerStore.getState().sites[0].pixelsPerMeter).toBe(50);
  });

  it('supports editing, inserting, removing, and preset-rerouting cable paths and wall endpoints', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const firstCable = usePlannerStore.getState().sites[0].cables[0];
    const initialWpCount = firstCable.waypoints.length;

    // Insert a bend point
    usePlannerStore.getState().insertCableWaypoint(firstCable.id, 0, { x: 700, y: 260 });
    let updatedCable = usePlannerStore.getState().sites[0].cables[0];
    expect(updatedCable.waypoints).toHaveLength(initialWpCount + 1);
    expect(updatedCable.waypoints[0]).toEqual({ x: 700, y: 260 });

    // Remove the inserted bend point
    usePlannerStore.getState().removeCableWaypoint(firstCable.id, 0);
    updatedCable = usePlannerStore.getState().sites[0].cables[0];
    expect(updatedCable.waypoints).toHaveLength(initialWpCount);

    // Preset route: direct straight line vs orthogonal L-route
    usePlannerStore.getState().setCablePresetRoute(firstCable.id, 'direct');
    expect(usePlannerStore.getState().sites[0].cables[0].waypoints).toHaveLength(0);

    usePlannerStore.getState().setCablePresetRoute(firstCable.id, 'hv');
    expect(usePlannerStore.getState().sites[0].cables[0].waypoints).toHaveLength(1);

    // Undo restores previous route
    usePlannerStore.getState().undo();
    expect(usePlannerStore.getState().sites[0].cables[0].waypoints).toHaveLength(0);

    // Wall endpoint editing
    usePlannerStore.getState().addWall(100, 100, 300, 100);
    const wall = usePlannerStore.getState().sites[0].walls[0];
    usePlannerStore.getState().commitWallEndpoints(
      wall.id,
      { x1: 100, y1: 100, x2: 300, y2: 100 },
      { x1: 100, y1: 100, x2: 400, y2: 200 }
    );
    expect(usePlannerStore.getState().sites[0].walls[0].x2).toBe(400);
    expect(usePlannerStore.getState().sites[0].walls[0].y2).toBe(200);
  });

  it('attaches manufacturer and hardware metadata to newly added devices and supports preset switching', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const swId = usePlannerStore.getState().addElement('switch', 450, 300);
    const addedSwitch = usePlannerStore
      .getState()
      .sites[0].elements.find((e) => e.id === swId)!;

    expect(addedSwitch.manufacturer).toBe('Cisco');
    expect(addedSwitch.modelName).toContain('Catalyst');
    expect(addedSwitch.partNumber).toBeTruthy();

    usePlannerStore.getState().applyHardwarePreset(swId, 'sw-aruba-24p');
    const updatedSwitch = usePlannerStore
      .getState()
      .sites[0].elements.find((e) => e.id === swId)!;
    expect(updatedSwitch.manufacturer).toBe('HPE Aruba');
    expect(updatedSwitch.partNumber).toBe('JL677A');
  });

  it('registers entity with multiple affiliated sub-facilities, switches between them, and computes multi-site BOM', () => {
    usePlannerStore.getState().registerFacilityAndStart({
      organizationName: 'أمانة المنطقة',
      facilityName: 'المجمع البلدي',
      siteCode: 'MUN',
      facilityType: 'مبنى حكومي',
      city: 'الدمام',
      address: 'الحي الإداري',
      contactEngineer: 'م. فهد',
      contactPhone: '0559998887',
      referenceNumber: 'MUN-2026',
      notes: 'عدة مبانٍ تابعة للكيان',
      creationMethod: 'autoLayout',
      subFacilities: [
        {
          name: 'مبنى الإدارة العامة',
          code: 'B1',
          floorsCount: 2,
          floorPlans: [
            { floorNumber: 1, roomsCount: 3, desksCount: 0 },
            { floorNumber: 2, roomsCount: 2, desksCount: 0 },
          ],
        },
        {
          name: 'مبنى الشؤون الهندسية',
          code: 'B2',
          floorsCount: 1,
          floorPlans: [{ floorNumber: 1, roomsCount: 4, desksCount: 0 }],
        },
      ],
      includeSampleFloorplanOnFirstFloor: false,
    });

    let state = usePlannerStore.getState();
    expect(state.subFacilities).toHaveLength(2);
    expect(state.facility.facilitiesCount).toBe(2);
    expect(state.facility.totalFloors).toBe(3);
    expect(state.sites).toHaveLength(3);

    const b2Id = state.subFacilities[1].id;
    usePlannerStore.getState().switchSubFacility(b2Id);
    state = usePlannerStore.getState();
    expect(state.activeSubFacilityId).toBe(b2Id);
    const activeFloorInB2 = state.sites.find((s) => s.id === state.activeSiteId)!;
    expect(activeFloorInB2.subFacilityId).toBe(b2Id);
    expect(activeFloorInB2.rooms).toHaveLength(4);
    expect(activeFloorInB2.desks).toHaveLength(0);

    // Add a 3rd affiliated facility and then delete it
    usePlannerStore.getState().addSubFacility('مبنى الخدمات', 'B3', 2);
    state = usePlannerStore.getState();
    expect(state.subFacilities).toHaveLength(3);
    expect(state.sites).toHaveLength(5);
    const b3Id = state.subFacilities[2].id;
    usePlannerStore.getState().addElement('switch', 300, 200);
    usePlannerStore.getState().switchSubFacility(state.subFacilities[0].id);
    usePlannerStore.getState().addElement('switch', 300, 200);

    const multiReport = generateMultiSiteBomReport(
      usePlannerStore.getState().sites,
      'كامل الكيان',
      'MUN',
      usePlannerStore.getState().facility
    );
    expect(multiReport.totalSwitches).toBe(2);

    usePlannerStore.getState().deleteSubFacility(b3Id);
    expect(usePlannerStore.getState().subFacilities).toHaveLength(2);
    expect(usePlannerStore.getState().sites).toHaveLength(3);
  });

  it('adds elements from custom registered catalog models and computes physical distance to main network core', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.setState((s) => ({
      deviceCatalog: [
        ...s.deviceCatalog,
        {
          id: 'custom-fg-60f',
          type: 'router',
          baseElementType: 'switch',
          manufacturer: 'Fortinet',
          modelName: 'FortiGate 60F',
          partNumber: 'FG-60F',
          specsSummary: 'Firewall/Router',
          warrantyYears: 3,
          defaultPorts: 24,
          defaultIsPoe: false,
        },
      ],
    }));

    const floorId = usePlannerStore.getState().activeSiteId;
    const roomId = usePlannerStore.getState().addRoom({
      name: 'قسم الأمن السيبراني',
      x: 200,
      y: 200,
      width: 200,
      height: 160,
    });
    const elId = usePlannerStore
      .getState()
      .addElementFromCatalog('custom-fg-60f', 300, 280, { serialOrMac: '00:09:0f:11:22:33' });

    const state = usePlannerStore.getState();
    const added = state.sites.find((s) => s.id === floorId)!.elements.find((e) => e.id === elId)!;
    expect(added.manufacturer).toBe('Fortinet');
    expect(added.modelName).toBe('FortiGate 60F');

    const dist = computeDeviceLocationAndDistance(
      {
        id: 'd-1',
        scanId: 's-1',
        ipAddress: '192.168.1.50',
        macAddress: '00:09:0f:11:22:33',
        hostname: 'fw.local',
        vendor: 'Fortinet',
        interfaceName: 'en2',
        isGateway: false,
        isLocalHost: false,
        isWired: true,
        rttMs: 1.5,
        hops: 0,
        discoveredAt: new Date().toISOString(),
      },
      state.sites,
      state.subFacilities
    );
    expect(dist.isMapped).toBe(true);
    expect(dist.roomName).toBe('قسم الأمن السيبراني');
    expect(dist.directMeters).toBeGreaterThan(0);
    expect(roomId).toBeTruthy();
  });

  it('places registered computers & network printers on floorplan and counts them in BOM', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const stateBefore = usePlannerStore.getState();
    const floorId = stateBefore.activeSiteId;
    const swId = stateBefore.addElement('switch', 300, 200);
    const pcId = stateBefore.addElementFromCatalog('pc-dell-optiplex-7010', 420, 260, {
      serialOrMac: '14:fe:b5:11:22:33',
      connectedSwitchId: swId,
    });
    const prtId = stateBefore.addElementFromCatalog('prt-hp-laserjet-m404dn', 480, 260, {
      serialOrMac: '3c:d9:2b:44:55:66',
      connectedSwitchId: swId,
    });

    const activeFloor = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    const pcEl = activeFloor.elements.find((e) => e.id === pcId)!;
    const prtEl = activeFloor.elements.find((e) => e.id === prtId)!;
    expect(pcEl.type).toBe('computer');
    expect(pcEl.computerSpecs?.ramGb).toBe(16);
    expect(prtEl.type).toBe('printer');
    expect(prtEl.printerSpecs?.protocols).toContain('RAW 9100');

    const bom = generateBomReport(activeFloor);
    expect(bom.lineItems.some((item) => item.id === 'bom-computers')).toBe(true);
    expect(bom.lineItems.some((item) => item.id === 'bom-printers')).toBe(true);
  });

  it('resizes rooms, desks, and elements across all 8 handle directions and updates label style', () => {
    const startRoom = { x: 200, y: 200, width: 200, height: 150 };
    expect(getRectResizeHandles(startRoom)).toHaveLength(8);

    // Dragging North-West handle shifts top-left edge while anchoring bottom-right corner
    const resizedNw = computeResizedBox(startRoom, 'nw', { x: 150, y: 140 }, 60, 60);
    expect(resizedNw).toEqual({ x: 150, y: 140, width: 250, height: 210 });

    // Clamping minimum dimensions preserves anchored edge
    const resizedWestMin = computeResizedBox(startRoom, 'w', { x: 390, y: 250 }, 60, 60);
    expect(resizedWestMin).toEqual({ x: 340, y: 200, width: 60, height: 150 });

    // Rotated center-anchored desk handles (90 degrees) & East edge drag
    const deskBox = { x: 300, y: 300, width: 44, height: 24, rotationDeg: 0 };
    expect(getCenterBoxResizeHandles(deskBox)).toHaveLength(8);
    const deskRight = computeResizedCenterBox(deskBox, 'e', { x: 342, y: 300 }, 28, 18);
    expect(deskRight.width).toBe(64);
    expect(deskRight.x).toBe(310);

    // Network element uniform scale from SE corner
    const nextScale = computeElementScaleFromHandle({ x: 100, y: 100 }, 'se', { x: 148, y: 136 }, 24);
    expect(nextScale).toBe(2);

    usePlannerStore.getState().resetDemoWorkspace();
    const s = usePlannerStore.getState();
    const roomId = s.addRoom({ name: 'قاعة الاجتماعات', x: 100, y: 100, width: 200, height: 160 });
    s.updateRoom(roomId, {
      labelStyle: { offsetX: 15, offsetY: 25, fontSize: 18, fontFamily: 'Arial, sans-serif' },
    });
    const activeFloor = usePlannerStore
      .getState()
      .sites.find((fl) => fl.id === usePlannerStore.getState().activeSiteId)!;
    const room = activeFloor.rooms.find((r) => r.id === roomId)!;
    expect(room.labelStyle?.offsetX).toBe(15);
    expect(room.labelStyle?.fontSize).toBe(18);
    expect(room.labelStyle?.fontFamily).toBe('Arial, sans-serif');

    // Horizontal and vertical room label layout stays strictly inside room frame even on extreme drag offsets
    const horizLay = computeRoomLabelLayout({
      roomWidth: 220,
      roomHeight: 160,
      title: 'قسم تقنية المعلومات',
      subtitle: '5.5×4.0m',
      offsetX: 999,
      offsetY: 999,
      fontSize: 13,
      orientation: 'horizontal',
    });
    expect(horizLay.rotationDeg).toBe(0);
    expect(horizLay.cx + horizLay.visualW / 2).toBeLessThanOrEqual(214);
    expect(horizLay.cy + horizLay.visualH / 2).toBeLessThanOrEqual(154);

    const vertLay = computeRoomLabelLayout({
      roomWidth: 90,
      roomHeight: 240,
      title: 'ممر الشبكة الرئيسي',
      subtitle: '2.2×6.0m',
      offsetX: -999,
      offsetY: -999,
      fontSize: 12,
      orientation: 'vertical',
    });
    expect(vertLay.rotationDeg).toBe(-90);
    expect(vertLay.cx - vertLay.visualW / 2).toBeGreaterThanOrEqual(6);
    expect(vertLay.cy - vertLay.visualH / 2).toBeGreaterThanOrEqual(6);
    expect(vertLay.cx + vertLay.visualW / 2).toBeLessThanOrEqual(84);
    expect(vertLay.cy + vertLay.visualH / 2).toBeLessThanOrEqual(234);
  });
});

describe('Engineering Libraries: Annotations & Building Symbols', () => {
  it('exposes complete presets for annotations and 20 architectural/MEP building symbols including gypsum partitions and 8 staircase shapes', () => {
    expect(ANNOTATION_PRESETS.map((p) => p.kind)).toEqual(['text', 'callout', 'note']);
    expect(BUILDING_SYMBOL_PRESETS.length).toBe(20);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'door_single')).toBe(true);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'gypsum_partition')).toBe(true);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'spiral_staircase')).toBe(true);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'staircase_curved')).toBe(true);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'staircase_winder_u')).toBe(true);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'staircase_three_flight')).toBe(true);
    expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === 'electrical_panel')).toBe(true);
  });

  it('adds, resizes, updates orientation/style, deletes, and undoes/redoes canvas annotations', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const store = usePlannerStore.getState();

    const annId = store.addAnnotation('callout', 320, 240);
    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const created = (site.annotations ?? []).find((a) => a.id === annId);
    expect(created).toBeDefined();
    expect(created?.kind).toBe('callout');
    expect(usePlannerStore.getState().selectedAnnotationId).toBe(annId);

    // Resize & move commit + style update
    usePlannerStore
      .getState()
      .commitAnnotationGeometry(
        annId,
        { x: 320, y: 240, width: created!.width, height: created!.height },
        { x: 400, y: 260, width: 230, height: 90 }
      );
    usePlannerStore
      .getState()
      .updateAnnotation(annId, { orientation: 'vertical', fontSize: 16, calloutTailDir: 'right' });

    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const updated = (site.annotations ?? []).find((a) => a.id === annId)!;
    expect(updated.width).toBe(230);
    expect(updated.height).toBe(90);
    expect(updated.orientation).toBe('vertical');
    expect(updated.calloutTailDir).toBe('right');

    // Undo orientation update -> goes back to horizontal
    usePlannerStore.getState().undo();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.annotations ?? []).find((a) => a.id === annId)?.orientation).toBe('horizontal');

    // Redo orientation update -> vertical restored
    usePlannerStore.getState().redo();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.annotations ?? []).find((a) => a.id === annId)?.orientation).toBe('vertical');

    // Delete selected annotation
    usePlannerStore.getState().setSelectedAnnotation(annId);
    usePlannerStore.getState().deleteSelected();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.annotations ?? []).some((a) => a.id === annId)).toBe(false);
    expect(usePlannerStore.getState().selectedAnnotationId).toBeNull();
  });

  it('adds, resizes, rotates, deletes, and undoes/redoes architectural building symbols', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const symId = usePlannerStore.getState().addBuildingSymbol('door_double', 460, 310);

    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const sym = (site.buildingSymbols ?? []).find((b) => b.id === symId)!;
    expect(sym).toBeDefined();
    expect(sym.symbolType).toBe('door_double');
    expect(usePlannerStore.getState().selectedBuildingSymbolId).toBe(symId);

    // Resize 8-way geometry commit + 90 deg rotation
    usePlannerStore
      .getState()
      .commitBuildingSymbolGeometry(
        symId,
        { x: 460, y: 310, width: sym.width, height: sym.height },
        { x: 480, y: 310, width: 110, height: 60 }
      );
    usePlannerStore.getState().updateBuildingSymbol(symId, { rotationDeg: 90, name: 'بوابة رئيسية' });

    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const updatedSym = (site.buildingSymbols ?? []).find((b) => b.id === symId)!;
    expect(updatedSym.width).toBe(110);
    expect(updatedSym.height).toBe(60);
    expect(updatedSym.rotationDeg).toBe(90);
    expect(updatedSym.name).toBe('بوابة رئيسية');

    // Delete + Undo restores symbol
    usePlannerStore.getState().setSelectedBuildingSymbol(symId);
    usePlannerStore.getState().deleteSelected();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.buildingSymbols ?? []).some((b) => b.id === symId)).toBe(false);

    usePlannerStore.getState().undo();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.buildingSymbols ?? []).some((b) => b.id === symId)).toBe(true);
  });

  it('shows labels by default only for core network components while hiding remaining engineering components with per-item override', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    expect(Boolean(usePlannerStore.getState().layers.showElementLabels)).toBe(false);

    const rackId = usePlannerStore.getState().addElement('rack', 160, 160);
    const swId = usePlannerStore.getState().addElement('switch', 220, 160);
    const jackId = usePlannerStore.getState().addElement('wallJack', 240, 220);
    const wifiId = usePlannerStore.getState().addElement('wifiAp', 280, 220);
    const pcId = usePlannerStore.getState().addElement('computer', 320, 260);
    const prtId = usePlannerStore.getState().addElement('printer', 360, 260);
    const symId = usePlannerStore.getState().addBuildingSymbol('door_single', 400, 260);

    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;

    // Core network nodes default visible; end-devices & building symbols default hidden
    expect(isElementLabelVisible(site.elements.find((e) => e.id === rackId)!, false)).toBe(true);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === swId)!, false)).toBe(true);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === jackId)!, false)).toBe(true);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === wifiId)!, false)).toBe(true);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === pcId)!, false)).toBe(false);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === prtId)!, false)).toBe(false);
    expect(
      isBuildingSymbolLabelVisible(
        (site.buildingSymbols ?? []).find((b) => b.id === symId)!,
        false
      )
    ).toBe(false);

    // Enabling labelStyle.visible in Properties shows non-core item labels cleanly
    usePlannerStore.getState().updateElement(pcId, { labelStyle: { visible: true, fontSize: 10 } });
    usePlannerStore
      .getState()
      .updateBuildingSymbol(symId, { labelStyle: { visible: true } });
    // Explicitly hiding a core network component via Properties hides its label too
    usePlannerStore.getState().updateElement(jackId, { labelStyle: { visible: false } });

    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(isElementLabelVisible(site.elements.find((e) => e.id === pcId)!, false)).toBe(true);
    expect(
      isBuildingSymbolLabelVisible(
        (site.buildingSymbols ?? []).find((b) => b.id === symId)!,
        false
      )
    ).toBe(true);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === jackId)!, false)).toBe(false);

    // Global layer toggle still switches visibility for default-hidden components
    usePlannerStore.getState().toggleLayer('showElementLabels');
    expect(usePlannerStore.getState().layers.showElementLabels).toBe(true);
    expect(isElementLabelVisible(site.elements.find((e) => e.id === prtId)!, true)).toBe(true);
    usePlannerStore.getState().toggleLayer('showElementLabels');
  });

  it('serializes/imports full project bundles to disk and builds valid multi-page PDF binaries', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const state = usePlannerStore.getState();

    const jsonText = buildProjectJsonContent({
      facility: state.facility,
      subFacilities: state.subFacilities,
      activeSubFacilityId: state.activeSubFacilityId,
      sites: state.sites,
      activeSiteId: state.activeSiteId,
      deviceCatalog: state.deviceCatalog,
    });
    const parsed = parseImportedProjectJson(jsonText);
    expect(parsed.format).toBe('netplan-project');
    expect(parsed.sites.length).toBe(state.sites.length);
    expect(parsed.facility.organizationName).toBe(state.facility.organizationName);

    // Modify facility name in imported file and restore cleanly via importProjectData
    const modified = {
      ...parsed,
      facility: { ...parsed.facility, facilityName: 'مشروع مستورد تجريبي' },
    };
    usePlannerStore.getState().importProjectData(modified);
    expect(usePlannerStore.getState().facility.facilityName).toBe('مشروع مستورد تجريبي');

    // Assemble minimal JPEG bytes into a compliant PDF 1.4 binary
    const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
    const pdfBytes = assembleJpegPagesToPdf([
      { width: 1684, height: 1190, jpegBytes: dummyJpeg },
      { width: 1684, height: 1190, jpegBytes: dummyJpeg },
    ]);
    const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 8));
    const pdfText = new TextDecoder().decode(pdfBytes);
    expect(pdfHeader).toBe('%PDF-1.4');
    expect(pdfText).toContain('/Type /Catalog');
    expect(pdfText).toContain('/Count 2');
    expect(pdfText).toContain('xref');
    expect(pdfText.trim().endsWith('%%EOF')).toBe(true);
  });

  it('skips blank floors when exporting PDF and tightly crops to drawn engineering bounds', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const state = usePlannerStore.getState();

    // Demo workspace starts with 1 populated ground floor and 2 empty floors (B1-F2, B2-F1)
    expect(state.sites.length).toBeGreaterThan(1);
    const nonEmpty = filterExportableFloors(state.sites, state.activeSiteId);
    expect(nonEmpty.length).toBe(1);
    expect(nonEmpty[0].id).toBe(state.activeSiteId);

    const emptyFloor = state.sites.find((s) => s.id !== state.activeSiteId)!;
    expect(hasFloorContent(emptyFloor)).toBe(false);
    expect(getFloorContentBounds(emptyFloor)).toBeNull();

    // Drawn floor bounds tightly fit only the drawn content + padding rather than full 1200x760 sheet
    const tightFloor: SiteFloorPlan = {
      ...emptyFloor,
      rooms: [{ id: 'r-crop', name: 'غرفة الاختبار', x: 200, y: 150, width: 300, height: 200 }],
      elements: [],
      desks: [],
      walls: [],
      cables: [],
    };
    const bounds = getFloorContentBounds(tightFloor, 20)!;
    expect(bounds).toEqual({ x: 180, y: 130, width: 340, height: 240 });
  });

  it('assigns distinct colors to each cable route and supports color customization', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const demoSite = usePlannerStore.getState().sites[0];

    // Existing demo cables resolve to distinct colors automatically
    const resolvedColors = demoSite.cables.map((c, idx) =>
      getCableRouteColor(c, idx, demoSite.cables)
    );
    expect(new Set(resolvedColors).size).toBe(demoSite.cables.length);

    // Adding a new cable route picks a color not yet used on the floor
    const swId = demoSite.elements.find((e) => e.type === 'switch')!.id;
    const jackId = usePlannerStore.getState().addElement('wallJack', 350, 320);
    const expectedNext = pickNextCableColor(demoSite.cables);
    expect(resolvedColors.includes(expectedNext)).toBe(false);

    usePlannerStore.getState().autoConnectCable(jackId, swId);
    const updatedSite = usePlannerStore.getState().sites[0];
    const createdCable = updatedSite.cables.find((c) => c.targetElementId === jackId)!;
    expect(createdCable.color).toBe(expectedNext);

    // Customizing a route color via updateCableMeta persists cleanly
    usePlannerStore.getState().updateCableMeta(createdCable.id, { color: '#7c3aed' });
    const afterPatch = usePlannerStore
      .getState()
      .sites[0].cables.find((c) => c.id === createdCable.id)!;
    expect(getCableRouteColor(afterPatch)).toBe('#7c3aed');
  });

  it('defaults newly added elements to 30% map dot and expands on click or zoom in', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    expect(DEFAULT_ELEMENT_SCALE).toBe(0.3);

    const jackId = usePlannerStore.getState().addElement('wallJack', 300, 260);
    const addedJack = usePlannerStore
      .getState()
      .sites[0].elements.find((e) => e.id === jackId)!;
    expect(addedJack.scale).toBe(0.3);

    // At overview zoom (0.85) when unselected, renders cleanly as a map point dot
    const overviewDot = resolveElementDisplayMode({
      scale: addedJack.scale,
      stageScale: 0.85,
      isSelected: false,
    });
    expect(overviewDot.renderAsDot).toBe(true);
    expect(overviewDot.dotRadius).toBeCloseTo(4.8, 1);

    // Clicking/selecting expands to crisp interactive vector icon
    const clickedMode = resolveElementDisplayMode({
      scale: addedJack.scale,
      stageScale: 0.85,
      isSelected: true,
    });
    expect(clickedMode.renderAsDot).toBe(false);
    expect(clickedMode.visualScale).toBe(0.72);

    // Zooming in (>= 1.35) reveals full vector details even when unselected
    const zoomedMode = resolveElementDisplayMode({
      scale: addedJack.scale,
      stageScale: 1.6,
      isSelected: false,
    });
    expect(zoomedMode.renderAsDot).toBe(false);
    expect(zoomedMode.visualScale).toBe(0.3);

    // Compact components use tiny proportional corner handles so grips never cover the symbol
    const compactGrips = getResizeHandleMetrics(1.6, 24, 24);
    expect(compactGrips.filterCornersOnly).toBe(true);
    expect(compactGrips.size).toBeLessThan(5);

    const roomGrips = getResizeHandleMetrics(0.85, 220, 180);
    expect(roomGrips.filterCornersOnly).toBe(false);
    expect(roomGrips.size).toBeLessThan(8);
  });

  it('staggers cable length label placements so parallel cables never overlap', () => {
    const sampleStart = pointAtPolylineRatio(
      [
        { x: 100, y: 200 },
        { x: 500, y: 200 },
      ],
      0.5
    );
    expect(sampleStart.x).toBe(300);
    expect(sampleStart.y).toBe(200);
    expect(Math.abs(sampleStart.ny)).toBe(1);

    // Three parallel horizontal cables running side by side (6px apart) would overlap at midpoints
    const placements = computeCableLabelPlacements(
      [
        { id: 'c1', points: [{ x: 100, y: 200 }, { x: 460, y: 200 }], text: '14.4m' },
        { id: 'c2', points: [{ x: 100, y: 206 }, { x: 460, y: 206 }], text: '14.4m' },
        { id: 'c3', points: [{ x: 100, y: 212 }, { x: 460, y: 212 }], text: '14.4m' },
      ],
      [
        { x: 100, y: 200 },
        { x: 460, y: 200 },
      ]
    );

    const pts = [placements.get('c1')!, placements.get('c2')!, placements.get('c3')!];
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        const dx = Math.abs(pts[i].x - pts[j].x);
        const dy = Math.abs(pts[i].y - pts[j].y);
        const separated = dx >= 42 || dy >= 18;
        expect(separated).toBe(true);
      }
    }
  });

  it('clones and pastes engineering plans across floors in the same building and across different buildings', () => {
    usePlannerStore.getState().resetDemoWorkspace();

    // Building 2 ('subfac-support') only has 1 floor -> cannot clone to "next floor" in same building,
    // but CAN copy its floor plan to paste into another building
    const supportSubId = usePlannerStore.getState().subFacilities[1].id;
    usePlannerStore.getState().switchSubFacility(supportSubId);
    expect(usePlannerStore.getState().copyActiveFloorPlan()).toBe(true);
    expect(usePlannerStore.getState().cloneActiveFloorToTarget()).toBeNull();

    // Building 1 ('subfac-main') has 2 floors: Ground Floor -> Floor 1
    const mainSubId = usePlannerStore.getState().subFacilities[0].id;
    usePlannerStore.getState().switchSubFacility(mainSubId);
    const state1 = usePlannerStore.getState();
    const groundFloor = state1.sites.find((s) => s.subFacilityId === mainSubId && s.floorNumber === 1)!;
    const floor1 = getNextSiblingFloor(groundFloor.id, state1.sites)!;
    const supportFloor = state1.sites.find((s) => s.subFacilityId === supportSubId)!;
    expect(floor1).toBeTruthy();
    expect(hasFloorDrawnContent(floor1)).toBe(false);

    // Add an architectural symbol and callout annotation on Ground Floor so full floor fidelity is verified
    state1.addAnnotation('note', 310, 190);
    state1.addBuildingSymbol('door_single', 220, 260);
    const updatedGround = usePlannerStore.getState().sites.find((s) => s.id === groundFloor.id)!;

    // 1-click clone onto next floor in same building
    const targetId = usePlannerStore.getState().cloneActiveFloorToTarget();
    expect(targetId).toBe(floor1.id);

    const afterClone = usePlannerStore.getState();
    expect(afterClone.activeSiteId).toBe(floor1.id);
    const clonedFloor1 = afterClone.sites.find((s) => s.id === floor1.id)!;

    // Target floor retains its own identity while cloning all rooms, elements, cables, walls, notes & symbols
    expect(clonedFloor1.name).toBe(floor1.name);
    expect(clonedFloor1.siteCode).toBe(floor1.siteCode);
    expect(clonedFloor1.floorNumber).toBe(2);
    expect(clonedFloor1.rooms).toHaveLength(updatedGround.rooms.length);
    expect(clonedFloor1.elements).toHaveLength(updatedGround.elements.length);
    expect(clonedFloor1.cables).toHaveLength(updatedGround.cables.length);
    expect(clonedFloor1.annotations).toHaveLength(1);
    expect(clonedFloor1.buildingSymbols).toHaveLength(1);

    // Fresh non-colliding IDs with preserved internal cable & rack wiring topology
    const srcElIds = new Set(updatedGround.elements.map((e) => e.id));
    const dstElIds = new Set(clonedFloor1.elements.map((e) => e.id));
    clonedFloor1.elements.forEach((el) => {
      expect(srcElIds.has(el.id)).toBe(false);
    });
    clonedFloor1.cables.forEach((cable) => {
      expect(dstElIds.has(cable.sourceSwitchId)).toBe(true);
      expect(dstElIds.has(cable.targetElementId)).toBe(true);
      expect(srcElIds.has(cable.sourceSwitchId)).toBe(false);
    });

    // Undo on target floor cleanly reverts it back to empty
    usePlannerStore.getState().undo();
    const revertedFloor1 = usePlannerStore.getState().sites.find((s) => s.id === floor1.id)!;
    expect(revertedFloor1.rooms).toHaveLength(0);
    expect(revertedFloor1.elements).toHaveLength(0);

    // Manual copy on Ground Floor of Building 1 -> paste onto Building 2 (cross-building paste!)
    usePlannerStore.getState().switchSite(groundFloor.id);
    expect(usePlannerStore.getState().copyActiveFloorPlan()).toBe(true);
    expect(usePlannerStore.getState().copiedFloorSnapshot?.sourceBuildingName).toBe(
      usePlannerStore.getState().subFacilities[0].name
    );

    // Pasting onto the source floor itself is rejected
    expect(usePlannerStore.getState().pasteCopiedFloorPlanToActive()).toBe(false);

    // Switch to Building 2 and paste the copied floor plan from Building 1
    usePlannerStore.getState().switchSubFacility(supportSubId);
    expect(usePlannerStore.getState().pasteCopiedFloorPlanToActive()).toBe(true);
    const pastedBuilding2Floor = usePlannerStore
      .getState()
      .sites.find((s) => s.id === supportFloor.id)!;
    expect(pastedBuilding2Floor.subFacilityId).toBe(supportSubId);
    expect(pastedBuilding2Floor.siteCode).toBe(supportFloor.siteCode);
    expect(pastedBuilding2Floor.elements).toHaveLength(updatedGround.elements.length);
    expect(pastedBuilding2Floor.cables).toHaveLength(updatedGround.cables.length);
    expect(pastedBuilding2Floor.annotations).toHaveLength(1);
    expect(pastedBuilding2Floor.buildingSymbols).toHaveLength(1);

    // Undo in Building 2 reverts the cross-building paste cleanly
    usePlannerStore.getState().undo();
    expect(
      usePlannerStore.getState().sites.find((s) => s.id === supportFloor.id)!.elements
    ).toHaveLength(0);

    // Direct 1-click cloneActiveFloorToTarget from Building 1 Ground Floor directly into Building 2 Floor
    usePlannerStore.getState().switchSite(groundFloor.id);
    const crossCloneId = usePlannerStore.getState().cloneActiveFloorToTarget(supportFloor.id);
    expect(crossCloneId).toBe(supportFloor.id);
    expect(usePlannerStore.getState().activeSubFacilityId).toBe(supportSubId);
    expect(usePlannerStore.getState().activeSiteId).toBe(supportFloor.id);
    expect(
      usePlannerStore.getState().sites.find((s) => s.id === supportFloor.id)!.elements
    ).toHaveLength(updatedGround.elements.length);
  });

  it('maintains clear gaps between blueprint labels and distributes floor points without overlap', () => {
    // 1. Auto-distribute points across a multi-room floor without overlapping coordinates or cable lanes
    usePlannerStore.getState().resetDemoWorkspace();
    const state = usePlannerStore.getState();
    state.switchSubFacility(state.subFacilities[0].id);
    // Go to empty Floor 1 and generate 4 rooms
    const floor1Id = usePlannerStore
      .getState()
      .sites.find((s) => s.subFacilityId === state.subFacilities[0].id && s.floorNumber === 2)!.id;
    usePlannerStore.getState().switchSite(floor1Id);
    usePlannerStore.getState().generateRoomsOnActiveFloor(4, 0);

    const addedCount = usePlannerStore.getState().distributeNetworkOnActiveFloor();
    expect(addedCount).toBeGreaterThanOrEqual(6);

    const distributedSite = usePlannerStore.getState().sites.find((s) => s.id === floor1Id)!;
    // All distributed elements maintain safe distance >= 50px from one another
    for (let i = 0; i < distributedSite.elements.length; i += 1) {
      for (let j = i + 1; j < distributedSite.elements.length; j += 1) {
        const a = distributedSite.elements[i];
        const b = distributedSite.elements[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(50);
      }
    }

    // 2. Unified blueprint label layout leaves explicit spacing between all element labels and cable labels
    const layout = computeBlueprintLabelLayout({
      rooms: distributedSite.rooms,
      elements: distributedSite.elements,
      cables: distributedSite.cables,
      walls: distributedSite.walls,
      pixelsPerMeter: distributedSite.pixelsPerMeter,
      showCableLengths: true,
      showWifiCoverage: true,
      showElementLabels: true,
      forceAllElementLabels: true,
    });

    const elBoxes = distributedSite.elements.map((el) => {
      const off = layout.elementLabelOffsets.get(el.id)!;
      return { cx: el.x + off.x, cy: el.y + off.y };
    });
    for (let i = 0; i < elBoxes.length; i += 1) {
      for (let j = i + 1; j < elBoxes.length; j += 1) {
        const separated =
          Math.abs(elBoxes[i].cx - elBoxes[j].cx) >= 48 ||
          Math.abs(elBoxes[i].cy - elBoxes[j].cy) >= 20;
        expect(separated).toBe(true);
      }
    }

    const cableBoxes = distributedSite.cables.map((c) => layout.cableLabels.get(c.id)!);
    for (let i = 0; i < cableBoxes.length; i += 1) {
      for (let j = i + 1; j < cableBoxes.length; j += 1) {
        const separated =
          Math.abs(cableBoxes[i].x - cableBoxes[j].x) >= 40 ||
          Math.abs(cableBoxes[i].y - cableBoxes[j].y) >= 20;
        expect(separated).toBe(true);
      }
    }
  });

  it('toggles sidebars individually and together to maximize engineering canvas workspace', () => {
    const store = usePlannerStore.getState();
    expect(store.showPaletteSidebar).toBe(true);
    expect(store.showPropertiesSidebar).toBe(true);

    store.togglePaletteSidebar();
    expect(usePlannerStore.getState().showPaletteSidebar).toBe(false);
    expect(usePlannerStore.getState().showPropertiesSidebar).toBe(true);

    // Clicking toggleBothSidebars when at least one is open hides all sidebars for full canvas focus
    usePlannerStore.getState().toggleBothSidebars();
    expect(usePlannerStore.getState().showPaletteSidebar).toBe(false);
    expect(usePlannerStore.getState().showPropertiesSidebar).toBe(false);

    // Calling toggleBothSidebars again restores both sidebars
    usePlannerStore.getState().toggleBothSidebars();
    expect(usePlannerStore.getState().showPaletteSidebar).toBe(true);
    expect(usePlannerStore.getState().showPropertiesSidebar).toBe(true);

    usePlannerStore.getState().togglePropertiesSidebar();
    expect(usePlannerStore.getState().showPropertiesSidebar).toBe(false);
    usePlannerStore.getState().togglePropertiesSidebar();
  });

  it('clamps draggable details card and modal offsets cleanly within parent bounds', () => {
    const baseCard = { left: 668, top: 478, width: 320, height: 270 };
    const canvasRect = { left: 100, top: 80, width: 900, height: 680 };

    const bounds = computeDragBoundsDelta(baseCard, canvasRect, 10);
    // Moving left/up stays inside canvas bounds with 10px margin; moving off bottom/right clamps cleanly
    expect(bounds.minX).toBe(-558);
    expect(bounds.maxX).toBe(2);
    expect(bounds.minY).toBe(-388);
    expect(bounds.maxY).toBe(2);

    expect(clampWindowDragOffset({ x: -1200, y: -900 }, baseCard, canvasRect, 10)).toEqual({
      x: -558,
      y: -388,
    });
    expect(clampWindowDragOffset({ x: -240, y: -150 }, baseCard, canvasRect, 10)).toEqual({
      x: -240,
      y: -150,
    });
  });

  it('locks manually positioned label coordinates in Stage 0 across nearby additions and anchor queries', () => {
    // Constant base anchors independent of selection or canvas zoom
    expect(getElementLabelBaseY(0.3, 15)).toBe(getElementLabelBaseY(0.3, 15));
    expect(getBuildingSymbolLabelBaseY(40, 9.5)).toBe(getBuildingSymbolLabelBaseY(40, 9.5));

    const elBaseY = getElementLabelBaseY(
      0.3,
      computeTextPillSize('SW-CORE', DEFAULT_ITEM_LABEL_FONT_SIZE).height
    );
    const symBaseY = getBuildingSymbolLabelBaseY(36, DEFAULT_ITEM_LABEL_FONT_SIZE);

    const pinnedFloor: SiteFloorPlan = {
      id: 'fl-pin',
      siteCode: 'PIN',
      name: 'Pinned Floor',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 20,
      rooms: [
        {
          id: 'r-pin',
          name: 'Server Room',
          x: 40,
          y: 40,
          width: 400,
          height: 300,
          labelStyle: { offsetX: 15, offsetY: 18 },
        },
      ],
      desks: [],
      elements: [
        {
          id: 'sw-pin',
          type: 'switch',
          name: 'SW-CORE',
          x: 180,
          y: 160,
          scale: 0.3,
          labelStyle: { visible: true, offsetX: 42, offsetY: -18 },
        },
        {
          id: 'ap-pin',
          type: 'wifiAp',
          name: 'AP-01',
          x: 280,
          y: 160,
          scale: 0.3,
          labelStyle: { visible: true },
        },
      ],
      buildingSymbols: [
        {
          id: 'sym-pin',
          symbolType: 'electrical_panel',
          name: 'لوحة كهرباء',
          x: 100,
          y: 120,
          width: 28,
          height: 36,
          rotationDeg: 0,
          labelStyle: { visible: true, offsetX: -28, offsetY: 14 },
        },
      ],
      walls: [
        {
          id: 'wl-pin',
          x1: 40,
          y1: 260,
          x2: 240,
          y2: 260,
          labelStyle: { offsetX: 30, offsetY: -22 },
        },
      ],
      cables: [
        {
          id: 'cb-pin',
          sourceSwitchId: 'sw-pin',
          targetElementId: 'ap-pin',
          waypoints: [],
          cableType: 'Cat6A',
          labelStyle: { offsetX: 12, offsetY: -34 },
        },
      ],
    };

    const initialLayout = computeBlueprintLabelLayout({
      rooms: pinnedFloor.rooms,
      elements: pinnedFloor.elements,
      cables: pinnedFloor.cables,
      walls: pinnedFloor.walls,
      buildingSymbols: pinnedFloor.buildingSymbols,
      pixelsPerMeter: pinnedFloor.pixelsPerMeter,
      showCableLengths: true,
      showElementLabels: true,
    });

    expect(initialLayout.elementLabelOffsets.get('sw-pin')).toEqual({ x: 42, y: elBaseY - 18 });
    expect(initialLayout.buildingLabelOffsets.get('sym-pin')).toEqual({
      x: -28,
      y: symBaseY + 14,
    });
    expect(initialLayout.wallLabels.get('wl-pin')).toEqual({ x: 170, y: 238 });
    expect(initialLayout.cableLabels.get('cb-pin')).toEqual({ x: 242, y: 126 });

    // Adding nearby unpinned items right next to pinned coordinates must NEVER move pinned labels
    const updatedFloor: SiteFloorPlan = {
      ...pinnedFloor,
      elements: [
        ...pinnedFloor.elements,
        {
          id: 'jk-near',
          type: 'wallJack',
          name: 'PIN-R1-P01',
          x: 222,
          y: 142,
          scale: 0.3,
          labelStyle: { visible: true },
        },
      ],
      cables: [
        ...pinnedFloor.cables,
        {
          id: 'cb-near',
          sourceSwitchId: 'sw-pin',
          targetElementId: 'jk-near',
          waypoints: [],
          cableType: 'Cat6',
        },
      ],
    };

    const afterAddLayout = computeBlueprintLabelLayout({
      rooms: updatedFloor.rooms,
      elements: updatedFloor.elements,
      cables: updatedFloor.cables,
      walls: updatedFloor.walls,
      buildingSymbols: updatedFloor.buildingSymbols,
      pixelsPerMeter: updatedFloor.pixelsPerMeter,
      showCableLengths: true,
      showElementLabels: true,
    });

    expect(afterAddLayout.elementLabelOffsets.get('sw-pin')).toEqual(
      initialLayout.elementLabelOffsets.get('sw-pin')
    );
    expect(afterAddLayout.buildingLabelOffsets.get('sym-pin')).toEqual(
      initialLayout.buildingLabelOffsets.get('sym-pin')
    );
    expect(afterAddLayout.wallLabels.get('wl-pin')).toEqual(initialLayout.wallLabels.get('wl-pin'));
    expect(afterAddLayout.cableLabels.get('cb-pin')).toEqual(initialLayout.cableLabels.get('cb-pin'));
  });

  it('supports Single-Mode, Multi-Mode, and specialized Fiber Optic symbols, distances, and BOM calculations', () => {
    // 1. Catalog exposes Single-Mode, Multi-Mode, and specialized Fiber types
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'SMF_OS2' && s.category === 'fiber_sm')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'SMF_OS1' && s.category === 'fiber_sm')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'MMF_OM3' && s.category === 'fiber_mm')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'MMF_OM4' && s.category === 'fiber_mm')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'MMF_OM5' && s.category === 'fiber_mm')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'FIBER_ARMORED' && s.category === 'fiber_other')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'FIBER_FTTH')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'FIBER_MPO')).toBe(true);
    expect(CABLE_TYPE_SPECS.some((s) => s.type === 'FIBER_ADSS')).toBe(true);
    expect(FIBER_SYMBOL_PRESETS.some((p) => p.category === 'single_mode')).toBe(true);
    expect(FIBER_SYMBOL_PRESETS.some((p) => p.category === 'multi_mode')).toBe(true);
    expect(FIBER_SYMBOL_PRESETS.some((p) => p.category === 'other')).toBe(true);

    // 2. Store can place SM, MM, and ODF/FTTH symbols & draw fiber cables
    usePlannerStore.getState().resetDemoWorkspace();
    const store = usePlannerStore.getState();
    const smId = store.addFiberElement('fiber-sm-os2', 200, 200);
    const mmId = usePlannerStore.getState().addFiberElement('fiber-mm-om4', 700, 200);
    const odfId = usePlannerStore.getState().addFiberElement('fiber-odf', 450, 200);

    usePlannerStore.getState().setActiveCableType('SMF_OS2');
    usePlannerStore.getState().startCableFromSwitch(odfId);
    usePlannerStore.getState().finishCableAtElement(smId);

    usePlannerStore.getState().setActiveCableType('MMF_OM4');
    usePlannerStore.getState().startCableFromSwitch(odfId);
    usePlannerStore.getState().finishCableAtElement(mmId);

    const activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const smEl = activeSite.elements.find((e) => e.id === smId)!;
    expect(smEl.type).toBe('fiber');
    expect(smEl.cableType).toBe('SMF_OS2');
    expect(isElementLabelVisible(smEl, false)).toBe(true);

    const smCable = activeSite.cables.find((c) => c.targetElementId === smId)!;
    const mmCable = activeSite.cables.find((c) => c.targetElementId === mmId)!;
    expect(smCable.cableType).toBe('SMF_OS2');
    expect(smCable.color).toBe(getCableTypeSpec('SMF_OS2').defaultColor);
    expect(mmCable.cableType).toBe('MMF_OM4');
    expect(mmCable.color).toBe(getCableTypeSpec('MMF_OM4').defaultColor);

    // 3. Distance validation: 200m route exceeds Cat6 90m limit but passes Single-Mode OS2 & Multi-Mode OM4
    const longPts = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 }, // 200m at 20px/m
    ];
    const cat6Metrics = calculateCableMetrics(longPts, 20, 1.15, 'Cat6');
    const os2Metrics = calculateCableMetrics(longPts, 20, 1.15, 'SMF_OS2');
    expect(cat6Metrics.exceedsCat6Limit).toBe(true);
    expect(os2Metrics.exceedsCat6Limit).toBe(false);
    expect(formatCableLengthLabel(os2Metrics, 'SMF_OS2')).toContain('SMF-OS2');

    // 4. BOM separates fiber meters by Single-Mode / Multi-Mode and includes fiber nodes
    const bom = generateBomReport(activeSite);
    expect((bom.singleModeFiberMeters ?? 0)).toBeGreaterThan(0);
    expect((bom.multiModeFiberMeters ?? 0)).toBeGreaterThan(0);
    expect((bom.fiberNodesCount ?? 0)).toBeGreaterThanOrEqual(3);
    expect(bom.lineItems.some((i) => i.id === 'bom-fiber-SMF_OS2')).toBe(true);
    expect(bom.lineItems.some((i) => i.id === 'bom-fiber-MMF_OM4')).toBe(true);
  });

  it('orders copper cable standards from oldest Cat5 to newest Cat8.2 with accurate distance limits and BOM rows', () => {
    const copperSpecs = CABLE_TYPE_SPECS.filter((s) => s.category === 'copper');
    expect(copperSpecs.map((s) => s.type)).toEqual([
      'Cat5',
      'Cat5e',
      'Cat6',
      'Cat6A',
      'Cat7',
      'Cat7A',
      'Cat8',
      'Cat8_2',
    ]);

    // 30m horizontal run (34.5m w/ +15% slack) passes Cat5..Cat7A (90m limit) but exceeds Cat8 24m permanent link limit
    const run30m = [
      { x: 0, y: 0 },
      { x: 600, y: 0 }, // 30m at 20px/m -> 34.5m total
    ];
    expect(calculateCableMetrics(run30m, 20, 1.15, 'Cat5').exceedsCat6Limit).toBe(false);
    expect(calculateCableMetrics(run30m, 20, 1.15, 'Cat7').exceedsCat6Limit).toBe(false);
    const cat8Metrics = calculateCableMetrics(run30m, 20, 1.15, 'Cat8');
    expect(cat8Metrics.exceedsCat6Limit).toBe(true);
    expect(cat8Metrics.maxMeters).toBe(24);
    expect(formatCableLengthLabel(cat8Metrics, 'Cat8')).toContain('Cat8');

    const site: SiteFloorPlan = {
      id: 'fl-cu',
      siteCode: 'CU',
      name: 'Copper Test',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 1,
      pixelsPerMeter: 20,
      rooms: [],
      desks: [],
      walls: [],
      elements: [
        { id: 'sw1', type: 'switch', name: 'SW1', x: 0, y: 0 },
        { id: 'j5', type: 'wallJack', name: 'J5', x: 200, y: 0 },
        { id: 'j7', type: 'wallJack', name: 'J7', x: 300, y: 0 },
        { id: 'j8', type: 'wallJack', name: 'J8', x: 160, y: 0 },
      ],
      cables: [
        { id: 'c5', sourceSwitchId: 'sw1', targetElementId: 'j5', waypoints: [], cableType: 'Cat5' },
        { id: 'c7a', sourceSwitchId: 'sw1', targetElementId: 'j7', waypoints: [], cableType: 'Cat7A' },
        { id: 'c82', sourceSwitchId: 'sw1', targetElementId: 'j8', waypoints: [], cableType: 'Cat8_2' },
      ],
    };

    const bom = generateBomReport(site);
    expect(bom.lineItems.some((i) => i.id === 'bom-cable-Cat5')).toBe(true);
    expect(bom.lineItems.some((i) => i.id === 'bom-cable-Cat7A')).toBe(true);
    expect(bom.lineItems.some((i) => i.id === 'bom-cable-Cat8_2')).toBe(true);
  });

  it('computes handle rotation geometry, pointer angles, rotated resize scale, and Undo/Redo rotation commits', () => {
    const center = { x: 200, y: 200 };

    // Top handle sits directly above center at 0° and rotates clockwise around center
    const h0 = getRotationHandlePoint(center, 40, 0, 20);
    expect(h0.topX).toBeCloseTo(200, 3);
    expect(h0.topY).toBeCloseTo(180, 3);
    expect(h0.knobX).toBeCloseTo(200, 3);
    expect(h0.knobY).toBeCloseTo(160, 3);

    const h90 = getRotationHandlePoint(center, 40, 90, 20);
    expect(h90.knobX).toBeCloseTo(240, 3);
    expect(h90.knobY).toBeCloseTo(200, 3);

    // Pointer angle calculation + soft cardinal snap + 15° Shift snap
    expect(computeRotationDegFromPointer(center, { x: 200, y: 120 })).toBe(0);
    expect(computeRotationDegFromPointer(center, { x: 280, y: 200 })).toBe(90);
    expect(computeRotationDegFromPointer(center, { x: 200, y: 280 })).toBe(180);
    expect(computeRotationDegFromPointer(center, { x: 120, y: 200 })).toBe(270);
    // Soft cardinal snap within +-3° of 90° -> 90°
    expect(computeRotationDegFromPointer(center, { x: 280, y: 202 })).toBe(90);
    // Shift 15° step snap at ~43° -> 45°
    expect(computeRotationDegFromPointer(center, { x: 250, y: 146 }, 15)).toBe(45);

    // Scaled drag along local East axis when rotated 90° (points south in world space)
    const rotatedScale = computeElementScaleFromHandle(center, 'e', { x: 200, y: 248 }, 24, 90);
    expect(rotatedScale).toBeCloseTo(2.0, 2);

    // Store commit undo/redo on NetworkElement & CanvasAnnotation rotation from handles
    usePlannerStore.getState().resetDemoWorkspace();
    const elId = usePlannerStore.getState().addElement('switch', 320, 260);
    usePlannerStore.getState().updateElement(elId, { rotationDeg: 45 }, false);
    usePlannerStore
      .getState()
      .commitElementGeometry(
        elId,
        { x: 320, y: 260, scale: DEFAULT_ELEMENT_SCALE, rotationDeg: 0 },
        { x: 320, y: 260, scale: DEFAULT_ELEMENT_SCALE, rotationDeg: 45 }
      );
    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(site.elements.find((e) => e.id === elId)?.rotationDeg).toBe(45);

    usePlannerStore.getState().undo();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(site.elements.find((e) => e.id === elId)?.rotationDeg ?? 0).toBe(0);

    usePlannerStore.getState().redo();
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(site.elements.find((e) => e.id === elId)?.rotationDeg).toBe(45);

    const annId = usePlannerStore.getState().addAnnotation('note', 420, 300);
    usePlannerStore
      .getState()
      .commitAnnotationGeometry(
        annId,
        { x: 420, y: 300, width: 195, height: 86, rotationDeg: 0 },
        { x: 420, y: 300, width: 195, height: 86, rotationDeg: 30 }
      );
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.annotations ?? []).find((a) => a.id === annId)?.rotationDeg).toBe(30);
  });

  it('parses Arabic-Indic numerals, comma decimals, formats clean decimals with thousands separators', () => {
    expect(parseLocaleNumber('3.5')).toBe(3.5);
    expect(parseLocaleNumber('3,5')).toBe(3.5);
    expect(parseLocaleNumber('٣٫٧٥')).toBe(3.75);
    expect(parseLocaleNumber('١٬٢٥٠٫٥')).toBe(1250.5);
    expect(parseLocaleNumber('1,250.5')).toBe(1250.5);
    expect(normalizeNumericInput(' –٤٢٫٥ ')).toBe('-42.5');
    expect(roundDecimal(12.349, 1)).toBe(12.3);
    expect(roundDecimal(12.35, 1)).toBe(12.4);
    expect(formatDecimal(1250.5, 1)).toBe('1,250.5');
    expect(formatMetersLabel(22.54, 1)).toBe('22.5m');
    expect(
      formatCableLengthLabel({
        totalMeters: 1045.5,
        maxMeters: 2000,
        isFiber: true,
        exceedsCat6Limit: false,
        isCrossFloor: true,
      })
    ).toBe('⇅ 1,045.5m');
  });

  it('connects points across floors within the same building using riser shaft vertical height & BOM attribution', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    let state = usePlannerStore.getState();

    // Demo has B1 (subfac-main) with Floor 1 (Ground) + Floor 2 (First) and B2 (subfac-support)
    const floor1 = state.sites.find((s) => s.subFacilityId === 'subfac-main' && s.floorNumber === 1)!;
    const floor2 = state.sites.find((s) => s.subFacilityId === 'subfac-main' && s.floorNumber === 2)!;
    const otherBuildingFloor = state.sites.find((s) => s.subFacilityId === 'subfac-support')!;

    // Place a Cabinet + Switch on Floor 1, and a Wall Jack + Riser Shaft on Floor 2
    usePlannerStore.getState().switchSite(floor1.id);
    const f1RackId = usePlannerStore.getState().addElement('rack', 200, 200);
    const f1SwitchId = usePlannerStore.getState().addElement('switch', 230, 210);
    // Start live cable draft on Floor 1 Switch -> switch to Floor 2 in same building -> draft stays alive!
    usePlannerStore.getState().startCableFromSwitch(f1SwitchId);
    usePlannerStore.getState().switchSite(floor2.id);
    expect(usePlannerStore.getState().cableDraft?.sourceSwitchId).toBe(f1SwitchId);

    const riserId = usePlannerStore.getState().addBuildingSymbol('riser_shaft', 300, 250);
    expect(riserId).toBeTruthy();
    const f2JackId = usePlannerStore.getState().addElement('wallJack', 550, 250); // 250px = 10m from riser at 25 px/m
    usePlannerStore.getState().finishCableAtElement(f2JackId);

    // Also add an AP on Floor 2 auto-connected to the Switch mounted inside Floor 1's Cabinet (Rack)
    // Direct connection to the Rack itself is blocked (Rack holds switches via power only)
    const f2ApId = usePlannerStore.getState().addElement('wifiAp', 550, 500);
    usePlannerStore.getState().autoConnectCable(f2ApId, f1RackId);
    expect(
      usePlannerStore
        .getState()
        .sites.find((s) => s.id === floor2.id)!
        .cables.some((c) => c.targetElementId === f2ApId)
    ).toBe(false);
    usePlannerStore.getState().autoConnectCable(f2ApId, f1SwitchId);

    state = usePlannerStore.getState();
    const updatedF1 = state.sites.find((s) => s.id === floor1.id)!;
    const updatedF2 = state.sites.find((s) => s.id === floor2.id)!;

    // Cross-building isolation: Building B2 must NOT expose Floor 1 of B1 as connectable source
    expect(findBuildingSiblingSites(otherBuildingFloor, state.sites)).toHaveLength(1);
    const b2Options = getBuildingConnectableSources(otherBuildingFloor, state.sites);
    expect(b2Options.some((o) => o.element.id === f1SwitchId || o.element.id === f1RackId)).toBe(false);

    // Cross-floor anchor resolution routes Floor 2 cables through the Riser Shaft and adds +3.5m vertical drop
    const swCable = updatedF2.cables.find((c) => c.targetElementId === f2JackId)!;
    expect(swCable.sourceSwitchId).toBe(f1SwitchId);
    const anchor = resolveCableAnchor(swCable, updatedF2.elements, updatedF2, state.sites)!;
    expect(anchor.isCrossFloor).toBe(true);
    expect(anchor.verticalMeters).toBe(DEFAULT_FLOOR_HEIGHT_METERS);
    expect(anchor.sourceAnchorPoint).toEqual({ x: 300, y: 250 });

    const pts = getCableFullPoints(swCable, updatedF2.elements, updatedF2, state.sites);
    expect(pts).toHaveLength(2);
    expect(pts[0]).toEqual({ x: 300, y: 250 });
    expect(pts[1]).toEqual({ x: 550, y: 250 });

    const metrics = calculateCableMetrics(
      pts,
      updatedF2.pixelsPerMeter,
      undefined,
      swCable.cableType,
      anchor.verticalMeters
    );
    // Horizontal 250px / 25 = 10.0m + 3.5m vertical = 13.5m raw -> * 1.15 = 15.525m
    expect(metrics.horizontalMeters).toBeCloseTo(10.0, 2);
    expect(metrics.verticalMeters).toBeCloseTo(3.5, 2);
    expect(metrics.totalMeters).toBeCloseTo(15.525, 2);

    // Preset routing works on cross-floor cables too (uses Riser anchor)
    usePlannerStore.getState().setCablePresetRoute(swCable.id, 'vh');
    const updatedSwCable = usePlannerStore
      .getState()
      .sites.find((s) => s.id === floor2.id)!
      .cables.find((c) => c.id === swCable.id)!;
    expect(updatedSwCable.waypoints).toEqual([{ x: 300, y: 250 }]);

    // Building-wide switch PoE/Ports + BOM include cross-floor connected endpoints cleanly
    const buildingElements = [...updatedF1.elements, ...updatedF2.elements];
    const buildingCables = [...updatedF1.cables, ...updatedF2.cables];
    const swStats = getSwitchPowerAndPorts(
      updatedF1.elements.find((e) => e.id === f1SwitchId)!,
      buildingElements,
      buildingCables
    );
    expect(swStats.usedPorts).toBeGreaterThanOrEqual(1);
    expect(swStats.connectedDeviceIds).toContain(f2JackId);

    const floor2Bom = generateBomReport(updatedF2, defaultDemoFacility, 'B1', state.sites);
    expect(floor2Bom.totalCableMeters).toBeGreaterThan(15);
    // Patch panel count on Floor 1 BOM sees direct cross-floor connections to Rack R1 when given building context
    const floor1Bom = generateBomReport(updatedF1, defaultDemoFacility, 'B1', state.sites);
    expect(floor1Bom.rackRecommendations.some((r) => r.rackId === f1RackId && r.terminatedPorts >= 1)).toBe(true);
  });

  it('expands export bounds for labels/rotated symbols and renders full vector component shapes & unclipped labels in export', () => {
    const arabicPill = computeTextPillSize('مكتب مدير العمليات والأمن', 10);
    const shortPill = computeTextPillSize('SW-1', 10);
    expect(arabicPill.width).toBeGreaterThan(shortPill.width);
    expect(arabicPill.width).toBeGreaterThan(140);
    expect(measureCanvasTextWidth('لوحة التوزيع', 12)).toBeGreaterThan(50);

    const floor: SiteFloorPlan = {
      id: 'fl-exp',
      subFacilityId: 'sf-exp',
      floorNumber: 1,
      siteCode: 'EXP-1',
      name: 'الدور الأرضي',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-1', name: 'غرفة الخوادم الرئيسية', x: 100, y: 100, width: 220, height: 150 }],
      desks: [],
      walls: [{ id: 'w-1', x1: 100, y1: 100, x2: 320, y2: 100 }],
      elements: [
        {
          id: 'sw-exp',
          type: 'switch',
          name: 'سويتش الدور الأول الرئيسي',
          x: 110,
          y: 250,
          scale: 0.3,
          rotationDeg: 90,
          ports: 48,
          isPoe: true,
        },
        {
          id: 'pc-exp',
          type: 'computer',
          name: 'جهاز المناوبة',
          x: 280,
          y: 220,
          scale: 0.3,
        },
        {
          id: 'fo-exp',
          type: 'fiber',
          name: 'ODF-SM-01',
          x: 160,
          y: 160,
          scale: 0.3,
          fiberRole: 'odf',
          cableType: 'SMF_OS2',
        },
      ],
      buildingSymbols: [
        {
          id: 'sym-door',
          symbolType: 'door_single',
          name: 'باب غرفة السيرفر',
          x: 210,
          y: 250,
          width: 36,
          height: 36,
          rotationDeg: 45,
        },
        {
          id: 'sym-panel',
          symbolType: 'electrical_panel',
          name: 'لوحة كهرباء رئيسية',
          x: 310,
          y: 140,
          width: 32,
          height: 32,
          rotationDeg: 0,
        },
      ],
      cables: [
        {
          id: 'c-exp',
          sourceSwitchId: 'sw-exp',
          targetElementId: 'pc-exp',
          waypoints: [],
          cableType: 'Cat6A',
        },
      ],
      annotations: [
        {
          id: 'ann-exp',
          kind: 'callout',
          title: 'ملاحظة هندسية',
          text: 'ربط مزدوج مع البوابة الضوئية الرئيسية',
          x: 200,
          y: 340,
          width: 160,
          height: 46,
          calloutTailDir: 'bottom',
        },
      ],
    };

    // Bounds must expand below y=250 & around callout+element labels so perimeter labels never clip
    const rawBounds = getFloorContentBounds(floor, 20, undefined, false)!;
    const exportBounds = getFloorContentBounds(floor, 20, undefined, true)!;
    expect(exportBounds.width).toBeGreaterThanOrEqual(rawBounds.width);
    expect(exportBounds.y + exportBounds.height).toBeGreaterThan(360);

    // Verify drawVectorBlueprintIntoBox draws actual vector detail + all Arabic/ASCII labels
    const drawnTexts: Array<{ text: string; direction: string }> = [];
    let arcCalls = 0;
    let rectCalls = 0;
    let roundedCornerCalls = 0;

    const fakeCtxObj = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      textAlign: 'center',
      textBaseline: 'alphabetic',
      direction: 'ltr',
      globalAlpha: 1,
      save() { },
      restore() { },
      beginPath() { },
      closePath() { },
      moveTo() { },
      lineTo() { },
      quadraticCurveTo() {
        roundedCornerCalls += 1;
      },
      rect() {
        rectCalls += 1;
      },
      fillRect() {
        rectCalls += 1;
      },
      strokeRect() { },
      arc() {
        arcCalls += 1;
      },
      clip() { },
      fill() { },
      stroke() { },
      translate() { },
      rotate() { },
      scale() { },
      setLineDash() { },
      drawImage() { },
      measureText(txt: string) {
        return { width: txt.length * 7 };
      },
      fillText(txt: string) {
        drawnTexts.push({ text: txt, direction: fakeCtxObj.direction });
      },
      strokeText() { },
    };
    const fakeCtx = fakeCtxObj as unknown as CanvasRenderingContext2D;

    drawVectorBlueprintIntoBox(
      fakeCtx,
      floor,
      { x: 0, y: 0, w: 1600, h: 900 },
      { showAllLabels: true }
    );

    const texts = drawnTexts.map((d) => d.text);
    expect(arcCalls).toBeGreaterThan(2); // Door swing arc + ODF/fiber ports
    expect(rectCalls).toBeGreaterThan(4); // Rooms + electrical panel + door jamb
    expect(roundedCornerCalls).toBeGreaterThan(20); // Switch chassis/ports + pill badges + ODF + callout
    expect(texts).toContain('48P PoE'); // Switch chassis internal icon badge renders even at scale 0.3
    expect(texts).toContain('ODF'); // Fiber internal role icon badge renders even at scale 0.3
    expect(texts).toContain('DB ⚡'); // Building MEP electrical panel icon renders
    expect(texts).toContain('سويتش الدور الأول الرئيسي');
    expect(texts).toContain('جهاز المناوبة');
    expect(texts).toContain('باب غرفة السيرفر');
    expect(texts).toContain('لوحة كهرباء رئيسية');
    expect(texts).toContain('غرفة الخوادم الرئيسية');

    // Arabic names are explicitly rendered with RTL direction (not inverted/scrambled LTR)
    const arSwitch = drawnTexts.find((d) => d.text === 'سويتش الدور الأول الرئيسي');
    expect(arSwitch?.direction).toBe('rtl');
    // Wall measurements must NOT be drawn on exported blueprints or auto-placed in layout
    expect(texts).not.toContain('8.8m');
    const wallLayout = computeBlueprintLabelLayout({
      rooms: [],
      elements: [],
      cables: [],
      walls: [{ id: 'w-1', x1: 100, y1: 100, x2: 320, y2: 100 }],
      pixelsPerMeter: 25,
    });
    expect(wallLayout.wallLabels.size).toBe(0);
  });

  it('parses multi-format network ranges, expands first-to-last contiguous subnets, detects overlaps, and merges collisions', () => {
    const cidrParsed = parseRangeEntryClient({ fromIp: '192.168.10.0/24', toIp: '' }, 0);
    expect('error' in cidrParsed).toBe(false);
    if (!('error' in cidrParsed)) {
      expect(cidrParsed.fromIp).toBe('192.168.10.1');
      expect(cidrParsed.toIp).toBe('192.168.10.254');
      expect(cidrParsed.count).toBe(254);
    }

    const shortParsed = parseRangeEntryClient({ fromIp: '١٧٧.١٢.٣.١٠-٣٠', toIp: '' }, 1);
    expect('error' in shortParsed).toBe(false);
    if (!('error' in shortParsed)) {
      expect(shortParsed.fromIp).toBe('177.12.3.10');
      expect(shortParsed.toIp).toBe('177.12.3.30');
      expect(shortParsed.count).toBe(21);
    }

    const bulk = parseBulkRangesText('192.168.1.0/24\n192.168.4.1-192.168.4.254');
    expect(bulk).toHaveLength(2);

    const expandedSpan = expandContiguousSubnetsFromFirstToLast(bulk, 16);
    expect(expandedSpan).toHaveLength(4);
    expect(expandedSpan.map((r) => `${r.fromIp}-${r.toIp}`)).toEqual([
      '192.168.1.1-192.168.1.254',
      '192.168.2.1-192.168.2.254',
      '192.168.3.1-192.168.3.254',
      '192.168.4.1-192.168.4.254',
    ]);

    const overlapPreview = analyzeClientRangeOverlaps(
      [
        { label: 'نطاق IP A', fromIp: '10.20.1.1', toIp: '10.20.1.50' },
        { label: 'نطاق IP B', fromIp: '10.20.1.30', toIp: '10.20.1.80' },
      ],
      [{ label: 'محفوظ C', fromIp: '10.20.1.70', toIp: '10.20.1.100' }],
      [
        {
          name: 'en0',
          hardwarePort: 'Ethernet',
          isWired: true,
          connected: true,
          ipAddresses: [{ ipAddress: '10.20.1.5', cidr: '10.20.1.5/24' }],
        },
      ]
    );
    expect(overlapPreview.totalIpsRaw).toBe(101);
    expect(overlapPreview.uniqueIpsCount).toBe(80);
    expect(overlapPreview.overlappingIpsCount).toBe(21);
    expect(overlapPreview.overlaps.some((o) => o.kind === 'partial_overlap')).toBe(true);
    expect(overlapPreview.overlaps.some((o) => o.kind === 'saved_range_overlap')).toBe(true);
    expect(overlapPreview.overlaps.some((o) => o.kind === 'nic_subnet_overlap')).toBe(true);

    const merged = mergeOverlappingClientRanges([
      { label: 'نطاق IP A', fromIp: '10.20.1.1', toIp: '10.20.1.50' },
      { label: 'نطاق IP B', fromIp: '10.20.1.30', toIp: '10.20.1.80' },
    ]);
    expect(merged).toEqual([
      { label: 'نطاق IP A + نطاق IP B', fromIp: '10.20.1.1', toIp: '10.20.1.80' },
    ]);
  });

  it('connects Switch-to-Switch across different buildings via canvas draft or options panel with cable/fiber type, extension method, BOM ports, and inter-building distance', () => {
    const subA = { id: 'sub-main', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 1 };
    const subB = { id: 'sub-annex', name: 'مبنى الأدلة الجنائية', code: 'B2', floorsCount: 1 };

    const siteA: SiteFloorPlan = {
      id: 'site-a-f1',
      subFacilityId: subA.id,
      floorNumber: 1,
      name: 'الدور الأرضي B1',
      siteCode: 'B1-F1',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [],
      cables: [],
    };
    const siteB: SiteFloorPlan = {
      id: 'site-b-f1',
      subFacilityId: subB.id,
      floorNumber: 1,
      name: 'الدور الأرضي B2',
      siteCode: 'B2-F1',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [],
      cables: [],
    };

    usePlannerStore.setState({
      subFacilities: [subA, subB],
      activeSubFacilityId: subA.id,
      sites: [siteA, siteB],
      activeSiteId: siteA.id,
      cableDraft: null,
      activeCableType: 'SMF_OS2',
      toolMode: 'select',
      selectedElementId: null,
      selectedCableId: null,
    });

    // Place Core Switch in Building 1 and Distribution Switch + Riser in Building 2
    const swAId = usePlannerStore.getState().addElement('switch', 100, 100);
    usePlannerStore.getState().switchSubFacility(subB.id);
    const riserBId = usePlannerStore.getState().addBuildingSymbol('riser_shaft', 150, 200);
    expect(riserBId).toBeTruthy();
    const swBId = usePlannerStore.getState().addElement('switch', 400, 200); // 250px = 10.0m from riser

    // Building-scoped options stay isolated; cross-building catalog exposes Building 1's switch for Building 2
    let state = usePlannerStore.getState();
    const b2Current = state.sites.find((s) => s.id === siteB.id)!;
    expect(getBuildingConnectableSources(b2Current, state.sites).some((o) => o.element.id === swAId)).toBe(
      false
    );
    const crossOptions = getCrossBuildingConnectableSources(
      b2Current,
      state.sites,
      state.subFacilities,
      ['switch', 'rack', 'fiber'],
      swBId
    );
    expect(crossOptions.some((o) => o.element.id === swAId && o.buildingName === subA.name)).toBe(true);
    expect(crossOptions.some((o) => o.element.id === swBId)).toBe(false);

    // 1) Interactive canvas draw: start on Switch A in B1 -> switch to Building B -> finish on Switch B
    usePlannerStore.getState().switchSubFacility(subA.id);
    usePlannerStore.getState().setToolMode('drawCable');
    usePlannerStore.getState().startCableFromSwitch(swAId);
    usePlannerStore.getState().switchSubFacility(subB.id);
    expect(usePlannerStore.getState().cableDraft?.sourceSwitchId).toBe(swAId);
    usePlannerStore.getState().finishCableAtElement(swBId);

    state = usePlannerStore.getState();
    const b2AfterDraw = state.sites.find((s) => s.id === siteB.id)!;
    expect(b2AfterDraw.cables).toHaveLength(1);
    const drawnCable = b2AfterDraw.cables[0];
    expect(drawnCable.sourceSwitchId).toBe(swAId);
    expect(drawnCable.targetElementId).toBe(swBId);
    expect(drawnCable.cableType).toBe('SMF_OS2');
    expect(drawnCable.extensionMethod).toBe('underground_duct');
    expect(drawnCable.interBuildingMeters).toBe(DEFAULT_INTER_BUILDING_METERS);

    const resolvedSrc = resolveBuildingElement(swAId, b2AfterDraw, state.sites)!;
    expect(resolvedSrc.isCrossBuilding).toBe(true);
    expect(resolvedSrc.floor.id).toBe(siteA.id);

    // 2) Options panel autoConnectCable + explicit copper/fiber & extension type + custom trench distance
    usePlannerStore.getState().autoConnectCable(swBId, swAId, {
      cableType: 'FIBER_ADSS',
      extensionMethod: 'aerial_messenger',
      interBuildingMeters: 50,
    });

    state = usePlannerStore.getState();
    const b2Updated = state.sites.find((s) => s.id === siteB.id)!;
    const updatedCable = b2Updated.cables.find((c) => c.targetElementId === swBId)!;
    expect(updatedCable.cableType).toBe('FIBER_ADSS');
    expect(updatedCable.extensionMethod).toBe('aerial_messenger');
    expect(updatedCable.interBuildingMeters).toBe(50);

    const anchor = resolveCableAnchor(
      updatedCable,
      b2Updated.elements,
      b2Updated,
      state.sites,
      state.subFacilities
    )!;
    expect(anchor.isCrossBuilding).toBe(true);
    expect(anchor.isExteriorAnchor).toBe(true);
    // Exterior connection point sits strictly outside Building B (switch at x=400, west exit x=324)
    expect(anchor.sourceAnchorPoint).toEqual({ x: 324, y: 200 });
    expect(anchor.interBuildingDirectionDeg).toBe(270);
    expect(anchor.interBuildingDirectionLabelAr).toBe('غرب');
    expect(anchor.interBuildingMeters).toBe(50);

    const pts = getCableFullPoints(
      updatedCable,
      b2Updated.elements,
      b2Updated,
      state.sites,
      state.subFacilities
    );
    const metrics = calculateCableMetrics(
      pts,
      b2Updated.pixelsPerMeter,
      undefined,
      updatedCable.cableType,
      anchor.verticalMeters,
      anchor.interBuildingMeters,
      anchor.isCrossBuilding
    );
    // Indoor run from exterior entry (324,200) to switch (400,200) = 3.04m + 50m inter-building = 53.04m * 1.15 = 61.0m
    expect(metrics.isCrossBuilding).toBe(true);
    expect(metrics.horizontalMeters).toBeCloseTo(3.04, 2);
    expect(metrics.interBuildingMeters).toBeCloseTo(50.0, 2);
    expect(metrics.totalMeters).toBeCloseTo(61.0, 1);
    const canvasTag = formatCableLengthLabel(metrics, updatedCable.cableType, updatedCable.extensionMethod);
    expect(canvasTag).toContain('⇄');
    expect(canvasTag).toContain('ADSS');
    expect(canvasTag).toContain(getCableExtensionSpec('aerial_messenger').shortLabelAr);
    expect(CABLE_EXTENSION_SPECS.some((s) => s.method === 'underground_duct')).toBe(true);

    // Switch A in Building 1 reflects 1 consumed uplink port across buildings + BOM counts fiber meters
    const b1Site = state.sites.find((s) => s.id === siteA.id)!;
    const swA = b1Site.elements.find((e) => e.id === swAId)!;
    const stats = getSwitchPowerAndPorts(
      swA,
      state.sites.flatMap((s) => s.elements),
      state.sites.flatMap((s) => s.cables)
    );
    expect(stats.usedPorts).toBe(1);
    expect(stats.connectedDeviceIds).toEqual([swBId]);

    const floorBom = generateBomReport(b2Updated, undefined, subB.name, state.sites);
    expect(floorBom.totalFiberMeters).toBeCloseTo(61.0, 1);

    // Editing cable meta via Options panel changes cableType/extensionMethod/interBuildingMeters cleanly
    usePlannerStore.getState().updateCableMeta(updatedCable.id, {
      cableType: 'Cat6A',
      extensionMethod: 'conduit_wall',
      interBuildingMeters: 30,
    });
    const afterMeta = usePlannerStore
      .getState()
      .sites.find((s) => s.id === siteB.id)!
      .cables.find((c) => c.id === updatedCable.id)!;
    expect(afterMeta.cableType).toBe('Cat6A');
    expect(afterMeta.extensionMethod).toBe('conduit_wall');
    expect(afterMeta.interBuildingMeters).toBe(30);

    // Deleting Switch A on Building 1 cleans up the cross-building link in Building 2
    usePlannerStore.getState().switchSubFacility(subA.id);
    usePlannerStore.getState().setSelectedElement(swAId);
    usePlannerStore.getState().deleteSelected();
    const afterDeleteState = usePlannerStore.getState();
    const b2Clean = afterDeleteState.sites.find((s) => s.id === siteB.id)!;
    expect(b2Clean.cables).toHaveLength(0);
    expect(b2Clean.elements.find((e) => e.id === swBId)?.connectedSwitchId).toBeUndefined();
  });

  it('generates comprehensive entity, multi-site, and cabling totals report + CSV export', () => {
    const subMain = { id: 'sub-r1', name: 'المبنى الرئيسي', code: 'M1', floorsCount: 2 };
    const subBranch = { id: 'sub-r2', name: 'مبنى الطوارئ', code: 'E2', floorsCount: 1 };

    const f1: SiteFloorPlan = {
      id: 'fl-r1-1',
      subFacilityId: subMain.id,
      floorNumber: 1,
      siteCode: 'M1-F1',
      name: 'الدور الأرضي',
      plannedRoomsCount: 2,
      plannedDesksCount: 2,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-a', name: 'العمليات', x: 50, y: 50, width: 200, height: 150 }],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'sw-m1', type: 'switch', name: 'SW-M1', x: 100, y: 100, ports: 24, isPoe: true },
        { id: 'jk-m1', type: 'wallJack', name: 'J-01', x: 200, y: 100, connectedSwitchId: 'sw-m1' },
      ],
      cables: [
        {
          id: 'cab-copper-1',
          sourceSwitchId: 'sw-m1',
          targetElementId: 'jk-m1',
          waypoints: [],
          cableType: 'Cat6A',
          extensionMethod: 'indoor_tray',
        },
      ],
    };

    const f2: SiteFloorPlan = {
      id: 'fl-r1-2',
      subFacilityId: subMain.id,
      floorNumber: 2,
      siteCode: 'M1-F2',
      name: 'الدور الثاني',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [{ id: 'rs-2', symbolType: 'riser_shaft', name: 'صاعد', x: 100, y: 100, width: 32, height: 32, rotationDeg: 0 }],
      elements: [
        { id: 'ap-m2', type: 'wifiAp', name: 'AP-02', x: 200, y: 100, connectedSwitchId: 'sw-m1', powerWatts: 15 },
      ],
      cables: [
        {
          id: 'cab-riser-2',
          sourceSwitchId: 'sw-m1',
          targetElementId: 'ap-m2',
          waypoints: [],
          cableType: 'Cat6A',
          extensionMethod: 'riser_vertical',
        },
      ],
    };

    const b1: SiteFloorPlan = {
      id: 'fl-r2-1',
      subFacilityId: subBranch.id,
      floorNumber: 1,
      siteCode: 'E2-F1',
      name: 'الدور الأرضي - الطوارئ',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'sw-e2', type: 'switch', name: 'SW-E2', x: 350, y: 100, ports: 24, connectedSwitchId: 'sw-m1' },
      ],
      cables: [
        {
          id: 'cab-inter-e2',
          sourceSwitchId: 'sw-m1',
          targetElementId: 'sw-e2',
          waypoints: [],
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 40,
        },
      ],
    };

    const report = buildComprehensiveEntityReport({
      facility: {
        ...defaultDemoFacility,
        organizationName: 'شرطة منطقة المدينة المنورة',
        facilityName: 'مجمع الإدارات الأمنية',
        siteCode: 'SEC-01',
      },
      subFacilities: [subMain, subBranch],
      sites: [f1, f2, b1],
    });

    expect(report.sitesCount).toBe(2);
    expect(report.floorsCount).toBe(3);
    expect(report.totalCablesCount).toBe(3);
    expect(report.sameFloorCablesCount).toBe(1);
    expect(report.crossFloorCablesCount).toBe(1);
    expect(report.crossBuildingCablesCount).toBe(1);
    expect(report.siteBreakdowns).toHaveLength(2);
    expect(report.cablingByType.some((t) => t.cableType === 'Cat6A' && t.count === 2)).toBe(true);
    expect(report.cablingByType.some((t) => t.cableType === 'SMF_OS2' && t.isFiber)).toBe(true);
    expect(report.cablingByExtension.some((e) => e.method === 'underground_duct')).toBe(true);
    expect(report.crossBuildingLinks).toHaveLength(1);
    expect(report.crossBuildingLinks[0].sourceSiteName).toBe(subMain.name);
    expect(report.crossBuildingLinks[0].targetSiteName).toBe(subBranch.name);
    // Copper: cab-copper-1 (4m * 1.15 = 4.6) + cab-riser-2 ((4 + 3.5) * 1.15 = 8.625) = 13.2m
    expect(report.totalCopperMeters).toBeCloseTo(13.2, 1);
    // Fiber: cab-inter-e2 (exterior exit 3.04m + 40m inter-building = 43.04m * 1.15 = 49.5m)
    expect(report.totalFiberMeters).toBeCloseTo(49.5, 1);
    expect(report.totalCableMeters).toBeCloseTo(62.7, 1);

    const csv = comprehensiveReportToCsv(report);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('شرطة منطقة المدينة المنورة');
    expect(csv).toContain('مبنى الطوارئ');
    expect(csv).toContain('underground_duct'.includes('x') ? 'x' : 'حفر ومد أنابيب أرضية');
  });

  it('merges touching, L-shaped, or bridged room boxes into corridors/entrances/spaces with accurate polygon area, containment, scaling, export, and undo', () => {
    // 1. Exact colinear merge simplifies cleanly into a single rectangle
    const rA = { id: 'r-a', name: 'مربع 1', x: 100, y: 100, width: 100, height: 100 };
    const rB = { id: 'r-b', name: 'مربع 2', x: 200, y: 100, width: 150, height: 100 };
    const rectMerge = mergeRoomsGeometry([rA, rB], {
      mode: 'exact',
      zoneKind: 'entrance',
      name: 'مدخل رئيسي',
      id: 'm-rect',
    })!;
    expect(rectMerge.wasBridged).toBe(false);
    expect(rectMerge.room.outlinePoints).toBeUndefined();
    expect(rectMerge.room.width).toBe(250);
    expect(rectMerge.room.height).toBe(100);
    expect(rectMerge.room.zoneKind).toBe('entrance');

    // 2. L-shape exact union removes internal border and computes exact L polygon area (48.0m² not 64.0m²)
    const rTop = { id: 'r-top', name: 'جناح أ', x: 100, y: 100, width: 100, height: 100 };
    const rBottom = { id: 'r-bot', name: 'جناح ب', x: 100, y: 200, width: 200, height: 100 };
    const lMerge = mergeRoomsGeometry([rTop, rBottom], {
      mode: 'exact',
      zoneKind: 'corridor',
      name: 'ممر حرف L',
      id: 'm-l',
    })!;
    expect(lMerge.wasBridged).toBe(false);
    expect(lMerge.room.outlinePoints).toHaveLength(6);
    expect(lMerge.room.width).toBe(200);
    expect(lMerge.room.height).toBe(200);
    expect(getRoomAreaSqMeters(lMerge.room, 25)).toBeCloseTo(48.0, 2);
    // Point inside occupied L arms returns true; cut-out corner (250, 150) returns false!
    expect(isPointInRoom(150, 150, lMerge.room)).toBe(true);
    expect(isPointInRoom(250, 250, lMerge.room)).toBe(true);
    expect(isPointInRoom(250, 150, lMerge.room)).toBe(false);
    expect(findContainingRoomId(250, 150, [lMerge.room])).toBeUndefined();

    const scaled = scaleRoomOutlinePoints(lMerge.room.outlinePoints, 200, 200, 400, 300)!;
    expect(scaled).toHaveLength(6);
    expect(Math.max(...scaled.map((p) => p.x))).toBe(400);
    expect(Math.max(...scaled.map((p) => p.y))).toBe(300);

    // 3. Bounding merge across gap bridges two rooms into one continuous hall/corridor
    const rLeft = { id: 'r-l', name: 'يسار', x: 100, y: 100, width: 80, height: 80 };
    const rRight = { id: 'r-r', name: 'يمين', x: 260, y: 100, width: 80, height: 80 };
    const bridged = mergeRoomsGeometry([rLeft, rRight], {
      mode: 'bounding',
      zoneKind: 'space',
      name: 'ساحة موحدة',
    })!;
    expect(bridged.wasBridged).toBe(true);
    expect(bridged.room.x).toBe(100);
    expect(bridged.room.width).toBe(240);

    // 4. Store mergeRooms updates rooms, reassigns desks, supports vector export, and supports undo
    const floor: SiteFloorPlan = {
      id: 'fl-merge',
      subFacilityId: 'sub-1',
      floorNumber: 1,
      siteCode: 'M-1',
      name: 'الدور الأول',
      plannedRoomsCount: 2,
      plannedDesksCount: 2,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [rTop, rBottom],
      desks: [
        { id: 'd-1', name: 'مكتب 1', roomId: 'r-top', x: 140, y: 140, width: 44, height: 24, rotationDeg: 0, requiredJacks: 2 },
        { id: 'd-2', name: 'مكتب 2', roomId: 'r-bot', x: 240, y: 240, width: 44, height: 24, rotationDeg: 0, requiredJacks: 2 },
      ],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [],
      cables: [],
    };
    usePlannerStore.setState({ sites: [floor], activeSiteId: floor.id, past: [], future: [] });
    const mergedId = usePlannerStore.getState().mergeRooms(['r-top', 'r-bot'], {
      mode: 'exact',
      zoneKind: 'corridor',
      name: 'ممر الدور الرئيسي',
    });
    expect(mergedId).toBeTruthy();

    const afterMerge = usePlannerStore.getState().sites.find((s) => s.id === floor.id)!;
    expect(afterMerge.rooms).toHaveLength(1);
    expect(afterMerge.rooms[0].name).toBe('ممر الدور الرئيسي');
    expect(afterMerge.rooms[0].zoneKind).toBe('corridor');
    expect(afterMerge.rooms[0].outlinePoints).toHaveLength(6);
    expect(afterMerge.desks.every((d) => d.roomId === mergedId)).toBe(true);

    // Undo restores the original 2 boxes & desk assignments
    usePlannerStore.getState().undo();
    const afterUndo = usePlannerStore.getState().sites.find((s) => s.id === floor.id)!;
    expect(afterUndo.rooms).toHaveLength(2);
    expect(afterUndo.desks.find((d) => d.id === 'd-2')?.roomId).toBe('r-bot');
  });

  it('inserts horizontal and vertical corridors in building floors and supports auto-layout with central corridor', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const state0 = usePlannerStore.getState();
    const floorId = state0.activeSiteId;

    // 1. Auto-generate 4 rooms with an automatic central corridor
    state0.generateRoomsOnActiveFloor(4, 0, { includeCorridor: true });
    let activeSite = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    expect(activeSite.rooms).toHaveLength(5);
    const mainCorridor = activeSite.rooms.find((r) => r.zoneKind === 'corridor')!;
    expect(mainCorridor).toBeDefined();
    expect(mainCorridor.name).toBe('الممر الرئيسي');
    expect(mainCorridor.width).toBeGreaterThan(mainCorridor.height);

    // 2. Quick-insert an additional vertical corridor
    const vertCorrId = usePlannerStore.getState().quickInsertCorridor('vertical');
    expect(vertCorrId).toBeTruthy();
    activeSite = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    const vertCorridor = activeSite.rooms.find((r) => r.id === vertCorrId)!;
    expect(vertCorridor.zoneKind).toBe('corridor');
    expect(vertCorridor.labelStyle?.orientation).toBe('vertical');
    expect(vertCorridor.height).toBeGreaterThan(vertCorridor.width);

    // 3. computeNextCorridorPlacement on an empty floor centers the corridor
    const centeredHoriz = computeNextCorridorPlacement([], 'horizontal');
    expect(centeredHoriz.zoneKind).toBe('corridor');
    expect(centeredHoriz.x + centeredHoriz.width / 2).toBeCloseTo(600, -1);
    expect(centeredHoriz.y + centeredHoriz.height / 2).toBeCloseTo(380, -1);

    const autoWithCorr = buildAutoRoomLayout(4, 0, (p) => `${p}-1`, { includeCorridor: true });
    expect(autoWithCorr.rooms.filter((r) => r.zoneKind === 'corridor')).toHaveLength(1);
    expect(autoWithCorr.rooms.filter((r) => r.zoneKind !== 'corridor')).toHaveLength(4);
  });
});

describe('Inter-Building Campus Connection Schematic', () => {
  it('computes non-overlapping default campus positions and builds topology with cross-building links only', () => {
    const p0 = getDefaultBuildingCampusPosition(0, 2);
    const p1 = getDefaultBuildingCampusPosition(1, 2);
    expect(p0.x).toBeGreaterThan(p1.x);

    const g0 = getDefaultBuildingCampusPosition(0, 4);
    const g1 = getDefaultBuildingCampusPosition(1, 4);
    const g2 = getDefaultBuildingCampusPosition(2, 4);
    expect(g0.x).not.toBe(g1.x);
    expect(g2.y).toBeGreaterThan(g0.y);

    const subFacilities = [
      { id: 'sub-main', name: 'المبنى الرئيسي', code: 'MAIN', floorsCount: 1, campusX: 900, campusY: 200 },
      { id: 'sub-annex', name: 'المبنى الملحق', code: 'ANX', floorsCount: 1, campusX: 220, campusY: 200 },
    ];
    const sites: SiteFloorPlan[] = [
      {
        id: 'fl-main',
        subFacilityId: 'sub-main',
        floorNumber: 1,
        siteCode: 'M-1',
        name: 'الأرضي الرئيسي',
        plannedRoomsCount: 0,
        plannedDesksCount: 0,
        floorplanUrl: null,
        floorplanOpacity: 0.9,
        pixelsPerMeter: 25,
        rooms: [],
        desks: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
        elements: [
          { id: 'sw-main', type: 'switch', name: 'CORE-MAIN', x: 100, y: 100, ports: 24 },
          { id: 'ap-main', type: 'wifiAp', name: 'AP-1', x: 200, y: 100 },
        ],
        cables: [
          {
            id: 'c-internal',
            sourceSwitchId: 'sw-main',
            targetElementId: 'ap-main',
            waypoints: [],
            cableType: 'Cat6',
          },
        ],
      },
      {
        id: 'fl-annex',
        subFacilityId: 'sub-annex',
        floorNumber: 1,
        siteCode: 'A-1',
        name: 'الأرضي الملحق',
        plannedRoomsCount: 0,
        plannedDesksCount: 0,
        floorplanUrl: null,
        floorplanOpacity: 0.9,
        pixelsPerMeter: 25,
        rooms: [],
        desks: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
        elements: [
          { id: 'sw-anx', type: 'switch', name: 'SW-ANNEX', x: 140, y: 120, ports: 24 },
        ],
        cables: [
          {
            id: 'c-ext-1',
            sourceSwitchId: 'sw-main',
            targetElementId: 'sw-anx',
            waypoints: [{ x: 100, y: 120 }],
            campusWaypoints: [{ x: 560, y: 150 }],
            cableType: 'SMF_OS2',
            extensionMethod: 'underground_duct',
            interBuildingMeters: 80,
          },
        ],
      },
    ];

    const layout = buildCampusTopologyLayout({ subFacilities, sites });
    expect(layout.blocks).toHaveLength(2);
    // wifiAp is excluded from connectable trunk nodes; only switches/racks/fiber nodes show as trunk slots
    expect(layout.blocks[0].nodes).toHaveLength(1);
    expect(layout.blocks[0].totalDevicesEndpointsCount).toBe(1);
    // Same-building AP cable excluded; cross-building fiber link included with manhole waypoint
    expect(layout.links).toHaveLength(1);
    const link = layout.links[0];
    expect(link.cableSpec.shortCode).toBe('SMF-OS2');
    expect(link.extensionSpec.shortLabelAr).toBe('حفر أرضي');
    expect(link.points).toHaveLength(3);
    expect(link.points[1]).toEqual({ x: 560, y: 150 });
    // sub-main sits East (campusX=900) of sub-annex (campusX=220) -> exterior entry exits East at (216,120) -> 6.24m + 80m = 86.24m * 1.15 = 99.2m
    expect(link.totalMeters).toBeCloseTo(99.2, 1);

    const bounds = getCampusDiagramBounds(layout);
    expect(bounds.width).toBeGreaterThan(420);
    expect(bounds.height).toBeGreaterThan(280);
  });

  it('creates, updates, drags, auto-arranges, deletes inter-building links in store and renders CAD vector schematic', () => {
    const subs = [
      { id: 's-1', name: 'مبنى أ', code: 'A', floorsCount: 1 },
      { id: 's-2', name: 'مبنى ب', code: 'B', floorsCount: 1 },
    ];
    const floors: SiteFloorPlan[] = [
      {
        id: 'f-1',
        subFacilityId: 's-1',
        floorNumber: 1,
        siteCode: 'A1',
        name: 'الدور 1',
        plannedRoomsCount: 0,
        plannedDesksCount: 0,
        floorplanUrl: null,
        floorplanOpacity: 0.9,
        pixelsPerMeter: 25,
        rooms: [],
        desks: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
        elements: [{ id: 'el-a', type: 'switch', name: 'CORE-A', x: 100, y: 100, ports: 24 }],
        cables: [],
      },
      {
        id: 'f-2',
        subFacilityId: 's-2',
        floorNumber: 1,
        siteCode: 'B1',
        name: 'الدور 1',
        plannedRoomsCount: 0,
        plannedDesksCount: 0,
        floorplanUrl: null,
        floorplanOpacity: 0.9,
        pixelsPerMeter: 25,
        rooms: [],
        desks: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
        elements: [{ id: 'el-b', type: 'fiber', name: 'ODF-B', x: 180, y: 140 }],
        cables: [],
      },
    ];

    usePlannerStore.setState({
      subFacilities: subs,
      activeSubFacilityId: 's-1',
      sites: floors,
      activeSiteId: 'f-1',
      past: [],
      future: [],
    });

    // Store auto-arrange & drag layout updates
    usePlannerStore.getState().autoArrangeCampusBuildings();
    usePlannerStore.getState().updateSubFacilityCampusLayout('s-2', {
      campusX: 190,
      campusY: 310,
      notes: 'توصيل عبر غرفة التفتيش رقم 2',
    });
    const updatedS2 = usePlannerStore.getState().subFacilities.find((s) => s.id === 's-2')!;
    expect(updatedS2.campusX).toBe(190);
    expect(updatedS2.campusY).toBe(310);

    // Create cross-building link directly from Campus Schematic
    const linkId = usePlannerStore.getState().createInterBuildingLink({
      sourceSwitchId: 'el-a',
      targetElementId: 'el-b',
      cableType: 'FIBER_ADSS',
      extensionMethod: 'aerial_messenger',
      interBuildingMeters: 65,
      campusWaypoints: [{ x: 540, y: 270 }],
    });
    expect(linkId).toBeTruthy();

    // Verify vector schematic rendering contains buildings, ODF/Switch chips, and CAD pill
    const drawnTexts: string[] = [];
    const dashedCalls: number[][] = [];
    const fakeCtx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      textAlign: 'center',
      textBaseline: 'alphabetic',
      direction: 'ltr',
      globalAlpha: 1,
      save() { },
      restore() { },
      beginPath() { },
      closePath() { },
      moveTo() { },
      lineTo() { },
      quadraticCurveTo() { },
      rect() { },
      fillRect() { },
      strokeRect() { },
      arc() { },
      clip() { },
      fill() { },
      stroke() { },
      translate() { },
      rotate() { },
      scale() { },
      setLineDash(arr: number[]) {
        dashedCalls.push(arr);
      },
      measureText(txt: string) {
        return { width: txt.length * 7 };
      },
      fillText(txt: string) {
        drawnTexts.push(txt);
      },
    } as unknown as CanvasRenderingContext2D;

    const st = usePlannerStore.getState();
    drawCampusDiagramIntoBox(
      fakeCtx,
      { subFacilities: st.subFacilities, sites: st.sites },
      { x: 0, y: 0, w: 1600, h: 900 }
    );

    expect(drawnTexts.some((t) => t.includes('مبنى أ'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('مبنى ب'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('CORE-A'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('ODF-B'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('ADSS') && t.includes('معلّق هوائي'))).toBe(true);
    expect(dashedCalls.some((d) => d.length === 2 && d[0] === 12)).toBe(true);

    // Update metadata while viewing a DIFFERENT floor & delete
    usePlannerStore.getState().updateCableMeta(linkId!, {
      interBuildingMeters: 95,
      campusWaypoints: [{ x: 510, y: 240 }, { x: 430, y: 260 }],
    });
    const afterUpdate = usePlannerStore
      .getState()
      .sites.find((s) => s.id === 'f-2')!
      .cables.find((c) => c.id === linkId)!;
    expect(afterUpdate.interBuildingMeters).toBe(95);
    expect(afterUpdate.campusWaypoints).toHaveLength(2);

    usePlannerStore.getState().deleteCable(linkId!);
    expect(usePlannerStore.getState().sites.find((s) => s.id === 'f-2')!.cables).toHaveLength(0);
  });

  it('defaults labels to transparent and supports multi-color background themes', () => {
    expect(DEFAULT_LABEL_FILL_COLOR).toBe('transparent');
    expect(CANVAS_LABEL_COLOR_OPTIONS[0].fillColor).toBe('transparent');
    expect(CANVAS_LABEL_COLOR_OPTIONS.length).toBeGreaterThanOrEqual(8);

    // Default (undefined or transparent) resolves to transparent with fallback text color
    const defaultTheme = resolveLabelColorTheme(undefined, '#000000', '#334155');
    expect(defaultTheme.isTransparent).toBe(true);
    expect(defaultTheme.fillColor).toBe('transparent');
    expect(defaultTheme.textColor).toBe('#000000');

    // Preset colors resolve to their distinct background, border, and text colors
    const skyPreset = CANVAS_LABEL_COLOR_OPTIONS.find((o) => o.id === 'sky')!;
    const skyTheme = resolveLabelColorTheme({ fillColor: skyPreset.fillColor });
    expect(skyTheme.isTransparent).toBe(false);
    expect(skyTheme.fillColor).toBe('#e0f2fe');
    expect(skyTheme.borderColor).toBe('#0284c7');
    expect(skyTheme.textColor).toBe('#0c4a6e');

    const darkPreset = CANVAS_LABEL_COLOR_OPTIONS.find((o) => o.id === 'dark')!;
    const darkTheme = resolveLabelColorTheme({ fillColor: darkPreset.fillColor });
    expect(darkTheme.isTransparent).toBe(false);
    expect(darkTheme.fillColor).toBe('#0f172a');
    expect(darkTheme.textColor).toBe('#ffffff');

    // Verify drawTextPillBadge draws halo stroke without box fill when transparent, and fills box when colored
    let fillCount = 0;
    let strokeTextCount = 0;
    let fillTextCount = 0;
    const mockCtx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineJoin: 'miter',
      miterLimit: 10,
      textAlign: 'center',
      textBaseline: 'middle',
      direction: 'ltr',
      save() { },
      restore() { },
      translate() { },
      rotate() { },
      beginPath() { },
      moveTo() { },
      lineTo() { },
      quadraticCurveTo() { },
      closePath() { },
      fill() {
        fillCount += 1;
      },
      stroke() { },
      strokeText() {
        strokeTextCount += 1;
      },
      fillText() {
        fillTextCount += 1;
      },
    } as unknown as CanvasRenderingContext2D;

    drawTextPillBadge(mockCtx, {
      text: 'SW-CORE-01',
      x: 100,
      y: 100,
      fill: 'transparent',
    });
    expect(fillCount).toBe(0);
    expect(strokeTextCount).toBe(1);
    expect(fillTextCount).toBe(1);

    drawTextPillBadge(mockCtx, {
      text: 'SW-CORE-01',
      x: 100,
      y: 100,
      fill: '#fef3c7',
      border: '#d97706',
      textColor: '#78350f',
    });
    expect(fillCount).toBe(1);
    expect(strokeTextCount).toBe(1);
    expect(fillTextCount).toBe(2);
  });

  it('toggles individual and global lengths, dimensions, and measurements across canvas and exports', () => {
    usePlannerStore.getState().resetDemoWorkspace();

    // Check default visibility states
    const initialLayers = usePlannerStore.getState().layers;
    expect(initialLayers.showCableLengths).toBe(true);
    expect(initialLayers.showRoomDimensions ?? true).toBe(true);
    expect(initialLayers.showWallLengths ?? false).toBe(false);
    expect(initialLayers.showScaleHud ?? true).toBe(true);

    // Hide all measurements in one click
    usePlannerStore.getState().setAllMeasurementsVisible(false);
    const hiddenLayers = usePlannerStore.getState().layers;
    expect(hiddenLayers.showCableLengths).toBe(false);
    expect(hiddenLayers.showRoomDimensions).toBe(false);
    expect(hiddenLayers.showWallLengths).toBe(false);
    expect(hiddenLayers.showScaleHud).toBe(false);

    // Show all measurements in one click
    usePlannerStore.getState().setAllMeasurementsVisible(true);
    const visibleLayers = usePlannerStore.getState().layers;
    expect(visibleLayers.showCableLengths).toBe(true);
    expect(visibleLayers.showRoomDimensions).toBe(true);
    expect(visibleLayers.showWallLengths).toBe(true);
    expect(visibleLayers.showScaleHud).toBe(true);

    // Verify room label layout adapts height cleanly when room dimensions subtitle is hidden
    const layoutWithDims = computeRoomLabelLayout({
      roomWidth: 220,
      roomHeight: 160,
      title: 'غرفة الخوادم',
      subtitle: '8.8×6.4m (56.3m²)',
    });
    const layoutWithoutDims = computeRoomLabelLayout({
      roomWidth: 220,
      roomHeight: 160,
      title: 'غرفة الخوادم',
      subtitle: '',
    });
    expect(layoutWithoutDims.localH).toBeLessThan(layoutWithDims.localH);

    // Verify vector blueprint drawing respects showRoomDimensions, showWallLengths, and showCableLengths
    usePlannerStore.getState().addRoom({
      name: 'قاعة الاجتماعات',
      x: 200,
      y: 180,
      width: 250,
      height: 150,
    });
    usePlannerStore.getState().addWall(100, 100, 350, 100); // 250px = 10.0m at 25px/m

    const buildMockCtx = (texts: string[]) =>
      ({
        font: '',
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        miterLimit: 10,
        textAlign: 'center',
        textBaseline: 'middle',
        direction: 'ltr',
        globalAlpha: 1,
        save() { },
        restore() { },
        beginPath() { },
        closePath() { },
        moveTo() { },
        lineTo() { },
        quadraticCurveTo() { },
        rect() { },
        fillRect() { },
        strokeRect() { },
        arc() { },
        clip() { },
        fill() { },
        stroke() { },
        translate() { },
        rotate() { },
        scale() { },
        setLineDash() { },
        measureText(txt: string) {
          return { width: txt.length * 7 };
        },
        strokeText() { },
        fillText(txt: string) {
          texts.push(txt);
        },
      }) as unknown as CanvasRenderingContext2D;

    const activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;

    const drawnAllVisible: string[] = [];
    drawVectorBlueprintIntoBox(
      buildMockCtx(drawnAllVisible),
      activeSite,
      { x: 0, y: 0, w: 1200, h: 800 },
      {
        allSites: usePlannerStore.getState().sites,
        layers: {
          showCableLengths: true,
          showRoomDimensions: true,
          showWallLengths: true,
          showWifiCoverage: true,
        },
      }
    );
    expect(drawnAllVisible.some((t) => t.includes('قاعة الاجتماعات'))).toBe(true);
    expect(drawnAllVisible.some((t) => t.includes('m²'))).toBe(true);
    expect(drawnAllVisible.some((t) => t === '10.0m')).toBe(true);

    const drawnMeasurementsHidden: string[] = [];
    drawVectorBlueprintIntoBox(
      buildMockCtx(drawnMeasurementsHidden),
      activeSite,
      { x: 0, y: 0, w: 1200, h: 800 },
      {
        allSites: usePlannerStore.getState().sites,
        layers: {
          showCableLengths: false,
          showRoomDimensions: false,
          showWallLengths: false,
          showWifiCoverage: false,
        },
      }
    );
    expect(drawnMeasurementsHidden.some((t) => t.includes('قاعة الاجتماعات'))).toBe(true);
    expect(drawnMeasurementsHidden.some((t) => t.includes('m²'))).toBe(false);
    expect(drawnMeasurementsHidden.some((t) => t === '10.0m')).toBe(false);
  });

  it('reorders rooms and spaces to front, back, forward, and backward with undo support', () => {
    usePlannerStore.getState().resetDemoWorkspace();

    const r1 = usePlannerStore.getState().addRoom({
      name: 'مساحة خلفية 1',
      x: 100,
      y: 100,
      width: 300,
      height: 250,
    });
    const r2 = usePlannerStore.getState().addRoom({
      name: 'غرفة وسطى 2',
      x: 140,
      y: 130,
      width: 220,
      height: 180,
    });
    const r3 = usePlannerStore.getState().addRoom({
      name: 'غرفة أمامية 3',
      x: 160,
      y: 150,
      width: 180,
      height: 140,
    });

    const getRoomIds = () =>
      usePlannerStore
        .getState()
        .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!
        .rooms.map((r) => r.id);

    expect(getRoomIds()).toEqual([r1, r2, r3]);

    // findContainingRoomId resolves the topmost (frontmost) overlapping room first
    const getRooms = () =>
      usePlannerStore
        .getState()
        .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!.rooms;
    expect(findContainingRoomId(200, 200, getRooms())).toBe(r3);

    // Bring r1 to front
    usePlannerStore.getState().reorderRoom(r1, 'toFront');
    expect(getRoomIds()).toEqual([r2, r3, r1]);
    expect(findContainingRoomId(200, 200, getRooms())).toBe(r1);

    // Send r1 to back
    usePlannerStore.getState().reorderRoom(r1, 'toBack');
    expect(getRoomIds()).toEqual([r1, r2, r3]);
    expect(findContainingRoomId(200, 200, getRooms())).toBe(r3);

    // Step r1 forward one level
    usePlannerStore.getState().reorderRoom(r1, 'forward');
    expect(getRoomIds()).toEqual([r2, r1, r3]);

    // Step r3 backward one level
    usePlannerStore.getState().reorderRoom(r3, 'backward');
    expect(getRoomIds()).toEqual([r2, r3, r1]);

    // Undo restores previous order
    usePlannerStore.getState().undo();
    expect(getRoomIds()).toEqual([r2, r1, r3]);
  });

  it('registers rack hardware device types and models from rack photos and places them from library', () => {
    const typeCodes = DEFAULT_DEVICE_TYPES.map((t) => t.code);
    expect(typeCodes).toContain('router');
    expect(typeCodes).toContain('voice_gateway');
    expect(typeCodes).toContain('gpon_ont');
    expect(typeCodes).toContain('patch_panel');
    expect(typeCodes).toContain('cable_organizer');

    const catalogEntries = toDeviceCatalogEntries();
    const expectedIds = [
      'sw-hp-procurve-4204vl',
      'sw-hp-procurve-6200yl-24g',
      'sw-cisco-2960x-24ps',
      'rtr-cisco-isr-4331',
      'vgw-cisco-2911-voice',
      'ont-alcatel-gpon-g24240e',
      'fiber-odf-24-sc-duplex',
      'fiber-odf-24-angled-sc',
      'pp-commscope-systimax-24p',
      'cm-netbox-2u-duct',
    ];
    for (const id of expectedIds) {
      expect(catalogEntries.some((e) => e.id === id)).toBe(true);
    }

    usePlannerStore.setState({
      deviceTypes: DEFAULT_DEVICE_TYPES,
      deviceCatalog: catalogEntries,
    });
    usePlannerStore.getState().resetDemoWorkspace();

    const rtrId = usePlannerStore.getState().addElementFromCatalog('rtr-cisco-isr-4331', 300, 200);
    const vgwId = usePlannerStore.getState().addElementFromCatalog('vgw-cisco-2911-voice', 340, 200);
    const ontId = usePlannerStore.getState().addElementFromCatalog('ont-alcatel-gpon-g24240e', 380, 200);
    const ppId = usePlannerStore.getState().addElementFromCatalog('pp-commscope-systimax-24p', 420, 200);
    const pc6200Id = usePlannerStore.getState().addElementFromCatalog('sw-hp-procurve-6200yl-24g', 460, 200);

    const activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const rtrEl = activeSite.elements.find((e) => e.id === rtrId)!;
    const vgwEl = activeSite.elements.find((e) => e.id === vgwId)!;
    const ontEl = activeSite.elements.find((e) => e.id === ontId)!;
    const ppEl = activeSite.elements.find((e) => e.id === ppId)!;
    const pc6200El = activeSite.elements.find((e) => e.id === pc6200Id)!;

    expect(rtrEl.name).toBe('RTR-01');
    expect(rtrEl.modelName).toContain('ISR 4300');
    expect(vgwEl.name).toBe('VGW-01');
    expect(vgwEl.modelName).toContain('2911');
    expect(ontEl.name).toBe('ONT-GPON-01');
    expect(ontEl.manufacturer).toContain('Alcatel-Lucent');
    expect(ppEl.name).toBe('PP-01');
    expect(ppEl.manufacturer).toContain('CommScope SYSTIMAX');
    expect(pc6200El.name).toBe('SW-6200YL-01');
    expect(pc6200El.modelName).toContain('ProCurve Switch 6200yl-24G');
    expect(pc6200El.partNumber).toBe('J8992A');
  });

  it('supports building and entity print scopes with blueprint sorting and custom ordering', () => {
    const subFacilities = [
      { id: 'b-main', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 2 },
      { id: 'b-annex', name: 'المبنى الملحق', code: 'B2', floorsCount: 2 },
    ];

    const baseDemo = createDemoSite();
    const floors: SiteFloorPlan[] = [
      {
        ...baseDemo,
        id: 'hq-f2',
        subFacilityId: 'b-main',
        floorNumber: 2,
        siteCode: 'HQ-F2',
        name: 'الدور الثاني - الرئيسي',
        elements: baseDemo.elements.slice(0, 2),
        cables: [],
      },
      {
        ...baseDemo,
        id: 'hq-f1',
        subFacilityId: 'b-main',
        floorNumber: 1,
        siteCode: 'HQ-F1',
        name: 'الدور الأرضي - الرئيسي',
        elements: baseDemo.elements,
        cables: baseDemo.cables,
      },
      {
        ...baseDemo,
        id: 'b2-f1',
        subFacilityId: 'b-annex',
        floorNumber: 1,
        siteCode: 'B2-F1',
        name: 'الدور الأول - الملحق',
        elements: baseDemo.elements.slice(0, 4),
        cables: baseDemo.cables.slice(0, 1),
      },
      {
        ...baseDemo,
        id: 'b2-f2-empty',
        subFacilityId: 'b-annex',
        floorNumber: 2,
        siteCode: 'B2-F2',
        name: 'الدور الثاني - فارغ',
        floorplanUrl: null,
        rooms: [],
        desks: [],
        elements: [],
        cables: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
      },
    ];

    // 1. Building scope filters strictly to target building and sorts ascending by floor number
    const mainBldAsc = sortAndFilterBlueprints({
      sites: floors,
      subFacilities,
      activeSiteId: 'hq-f2',
      scope: 'building',
      targetBuildingId: 'b-main',
      sortMode: 'building_floor_asc',
      skipEmptyFloors: true,
    });
    expect(mainBldAsc.map((f) => f.id)).toEqual(['hq-f1', 'hq-f2']);

    // 2. Building scope descending order
    const mainBldDesc = sortAndFilterBlueprints({
      sites: floors,
      subFacilities,
      activeSiteId: 'hq-f1',
      scope: 'building',
      targetBuildingId: 'b-main',
      sortMode: 'building_floor_desc',
      skipEmptyFloors: true,
    });
    expect(mainBldDesc.map((f) => f.id)).toEqual(['hq-f2', 'hq-f1']);

    // 3. Entity scope skips empty floor by default and includes all buildings
    const entityAsc = sortAndFilterBlueprints({
      sites: floors,
      subFacilities,
      activeSiteId: 'hq-f2',
      scope: 'entity',
      sortMode: 'building_floor_asc',
      skipEmptyFloors: true,
    });
    expect(entityAsc.map((f) => f.id)).toEqual(['hq-f1', 'hq-f2', 'b2-f1']);

    // 4. Entity scope with skipEmptyFloors=false includes empty floor too
    const entityWithEmpty = sortAndFilterBlueprints({
      sites: floors,
      subFacilities,
      activeSiteId: 'hq-f2',
      scope: 'entity',
      sortMode: 'building_floor_asc',
      skipEmptyFloors: false,
    });
    expect(entityWithEmpty.map((f) => f.id)).toEqual([
      'hq-f1',
      'hq-f2',
      'b2-f1',
      'b2-f2-empty',
    ]);

    // 5. Sort by elements density descending
    const byElementsDesc = sortAndFilterBlueprints({
      sites: floors,
      subFacilities,
      activeSiteId: 'hq-f2',
      scope: 'entity',
      sortMode: 'elements_desc',
      skipEmptyFloors: true,
    });
    expect(byElementsDesc.map((f) => f.id)).toEqual(['hq-f1', 'b2-f1', 'hq-f2']);

    // 6. Custom manual ordering
    const customOrder = sortAndFilterBlueprints({
      sites: floors,
      subFacilities,
      activeSiteId: 'hq-f1',
      scope: 'entity',
      sortMode: 'custom',
      orderedSiteIds: ['b2-f1', 'hq-f2', 'hq-f1'],
      skipEmptyFloors: true,
    });
    expect(customOrder.map((f) => f.id)).toEqual(['b2-f1', 'hq-f2', 'hq-f1']);

    // 7. Store printJobConfig update
    usePlannerStore.getState().setPrintModalOpen(true, {
      scope: 'entity',
      sortMode: 'cables_desc',
      includeEntitySummaryCover: true,
    });
    expect(usePlannerStore.getState().isPrintModalOpen).toBe(true);
    expect(usePlannerStore.getState().printJobConfig.scope).toBe('entity');
    expect(usePlannerStore.getState().printJobConfig.sortMode).toBe('cables_desc');
    expect(usePlannerStore.getState().printJobConfig.includeEntitySummaryCover).toBe(true);

    const f1Metrics = computeFloorPrintMetrics(floors[1], floors, 1);
    expect(f1Metrics.hasContent).toBe(true);
    expect(f1Metrics.elementsCount).toBe(baseDemo.elements.length);
  });

  it('aligns multiple floors in the same building to the same center point and prevents long cross-floor cable runs', () => {
    const base = createDemoSite();
    // Floor 1 drawn around center (200, 180)
    const floor1: SiteFloorPlan = {
      ...base,
      id: 'bld-f1',
      subFacilityId: 'subfac-main',
      floorNumber: 1,
      floorplanUrl: null,
      rooms: [{ id: 'r1', name: 'غرفة 1', x: 100, y: 100, width: 200, height: 160 }],
      desks: [],
      walls: [],
      elements: [
        {
          id: 'sw-f1',
          type: 'switch',
          name: 'SW-F1',
          x: 200,
          y: 180,
          ports: 24,
          isPoe: true,
        },
      ],
      cables: [],
    };

    // Floor 2 drawn far away around center (1400, 900) with a stale cross-floor waypoint at (200, 900)
    const floor2: SiteFloorPlan = {
      ...base,
      id: 'bld-f2',
      subFacilityId: 'subfac-main',
      floorNumber: 2,
      floorplanUrl: null,
      rooms: [{ id: 'r2', name: 'غرفة 2', x: 1300, y: 820, width: 200, height: 160 }],
      desks: [],
      walls: [],
      elements: [
        {
          id: 'sw-f2',
          type: 'switch',
          name: 'SW-F2',
          x: 1400,
          y: 900,
          ports: 24,
          isPoe: true,
          connectedSwitchId: 'sw-f1',
        },
      ],
      cables: [
        {
          id: 'c-cross',
          sourceSwitchId: 'sw-f1',
          targetElementId: 'sw-f2',
          waypoints: [{ x: 200, y: 900 }],
          cableType: 'Cat6',
        },
      ],
    };

    // Even before recentering, relative riser mapping maps sw-f1 (at center of floor1) to center of floor2 (1400, 900)
    const preAnchor = resolveCableAnchor(
      floor2.cables[0],
      floor2.elements,
      floor2,
      [floor1, floor2]
    )!;
    expect(preAnchor.isCrossFloor).toBe(true);
    expect(Math.abs(preAnchor.sourceAnchorPoint.x - 1400)).toBeLessThanOrEqual(30);
    expect(Math.abs(preAnchor.sourceAnchorPoint.y - 900)).toBeLessThanOrEqual(30);

    // And getCableFullPoints discards the stale far-away waypoint (200, 900)
    const prePts = getCableFullPoints(
      floor2.cables[0],
      floor2.elements,
      floor2,
      [floor1, floor2]
    );
    expect(prePts.every((p) => p.x >= 1250 && p.x <= 1550)).toBe(true);

    // Aligning all floors brings both Floor 1 and Floor 2 to the exact same center point (600, 380)
    const aligned = alignAllFloorsToSharedCenter([floor1, floor2]);
    const b1 = getFloorIntrinsicBounds(aligned[0])!;
    const b2 = getFloorIntrinsicBounds(aligned[1])!;
    expect(b1.cx).toBe(FLOORPLAN_SHEET_CENTER.x);
    expect(b1.cy).toBe(FLOORPLAN_SHEET_CENTER.y);
    expect(b2.cx).toBe(FLOORPLAN_SHEET_CENTER.x);
    expect(b2.cy).toBe(FLOORPLAN_SHEET_CENTER.y);

    // Both switches now sit at the exact same shared center (600, 380)
    expect(aligned[0].elements[0].x).toBe(FLOORPLAN_SHEET_CENTER.x);
    expect(aligned[0].elements[0].y).toBe(FLOORPLAN_SHEET_CENTER.y);
    expect(aligned[1].elements[0].x).toBe(FLOORPLAN_SHEET_CENTER.x);
    expect(aligned[1].elements[0].y).toBe(FLOORPLAN_SHEET_CENTER.y);

    // Recentering an already-centered floor is a no-op
    expect(recenterFloorToPoint(aligned[0])).toBe(aligned[0]);
  });

  it('allows a switch or fiber node to connect with multiple switches and fiber nodes simultaneously', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const store = usePlannerStore.getState();
    const coreSw1Id = store.addElement('switch', 300, 200);
    const coreSw2Id = store.addElement('switch', 450, 200);
    const fiberOdf1Id = store.addFiberElement('fiber-odf-24-sc-duplex', 600, 200);
    const fiberOdf2Id = store.addFiberElement('fiber-odf-24-angled-sc', 750, 200);
    const distSwId = store.addElement('switch', 500, 450);

    // 1. Connect distSwId to coreSw1Id via canvas draft
    usePlannerStore.getState().startCableFromSwitch(coreSw1Id);
    usePlannerStore.getState().finishCableAtElement(distSwId);

    // 2. Connect distSwId to coreSw2Id via autoConnectCable
    usePlannerStore.getState().autoConnectCable(distSwId, coreSw2Id, {
      cableType: 'Cat6A',
    });

    // 3. Connect distSwId to fiberOdf1Id and fiberOdf2Id via autoConnectCable
    usePlannerStore.getState().autoConnectCable(distSwId, fiberOdf1Id, {
      cableType: 'SMF_OS2',
    });
    usePlannerStore.getState().autoConnectCable(distSwId, fiberOdf2Id, {
      cableType: 'MMF_OM4',
    });

    let activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const distCables = activeSite.cables.filter((c) => c.targetElementId === distSwId);
    expect(distCables).toHaveLength(4);
    expect(distCables.map((c) => c.sourceSwitchId)).toEqual([
      coreSw1Id,
      coreSw2Id,
      fiberOdf1Id,
      fiberOdf2Id,
    ]);

    const distSwEl = activeSite.elements.find((e) => e.id === distSwId)!;
    expect(distSwEl.connectedSwitchIds).toEqual([
      coreSw1Id,
      coreSw2Id,
      fiberOdf1Id,
      fiberOdf2Id,
    ]);

    // Both core switches report distSwId in their connected devices & port count
    const core1Stats = getSwitchPowerAndPorts(
      activeSite.elements.find((e) => e.id === coreSw1Id)!,
      activeSite.elements,
      activeSite.cables
    );
    const core2Stats = getSwitchPowerAndPorts(
      activeSite.elements.find((e) => e.id === coreSw2Id)!,
      activeSite.elements,
      activeSite.cables
    );
    expect(core1Stats.connectedDeviceIds).toContain(distSwId);
    expect(core2Stats.connectedDeviceIds).toContain(distSwId);

    // 4. Adding a redundant parallel link between distSwId and fiberOdf1Id preserves all 4 and adds a 5th
    usePlannerStore.getState().autoConnectCable(distSwId, fiberOdf1Id, {
      cableType: 'SMF_OS2',
      allowParallelLink: true,
    });
    activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(activeSite.cables.filter((c) => c.targetElementId === distSwId)).toHaveLength(5);

    // 5. Deleting one link preserves the remaining links and updates connectedSwitchIds
    const cableToRemove = activeSite.cables.find(
      (c) => c.targetElementId === distSwId && c.sourceSwitchId === coreSw2Id
    )!;
    usePlannerStore.getState().deleteCable(cableToRemove.id);
    activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(activeSite.cables.filter((c) => c.targetElementId === distSwId)).toHaveLength(4);
    const updatedDistSw = activeSite.elements.find((e) => e.id === distSwId)!;
    expect(updatedDistSw.connectedSwitchIds).not.toContain(coreSw2Id);
    expect(updatedDistSw.connectedSwitchIds).toContain(coreSw1Id);
    expect(updatedDistSw.connectedSwitchIds).toContain(fiberOdf1Id);
    expect(updatedDistSw.connectedSwitchIds).toContain(fiberOdf2Id);
  });

  it('classifies 2.5D graphic campus buildings, builds cutaway floor bands, and converts multi-story floorplans into 2.5D isometric scenes', () => {
    const subs = [
      { id: 'sub-hub', name: 'شعبة الاتصالات وتقنية المعلومات', code: 'HUB', floorsCount: 2 },
      { id: 'sub-tower', name: 'البرج الإداري', code: 'TWR', floorsCount: 5 },
      { id: 'sub-hall', name: 'قاعة الاجتماعات الكبرى', code: 'H1', floorsCount: 1 },
      {
        id: 'sub-custom',
        name: 'المبنى الفرعي',
        code: 'B4',
        floorsCount: 1,
        buildingGraphicStyle: 'high_rise' as const,
      },
    ];

    const floorHub1: SiteFloorPlan = {
      id: 'fl-hub-1',
      subFacilityId: 'sub-hub',
      floorNumber: 1,
      siteCode: 'HUB-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 2,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [
        { id: 'r-mdf', name: 'غرفة السيرفرات MDF', x: 100, y: 100, width: 220, height: 180 },
        { id: 'r-corr', name: 'الممر الرئيسي', x: 320, y: 100, width: 120, height: 180, zoneKind: 'corridor' },
      ],
      desks: [],
      walls: [{ id: 'w-1', x1: 100, y1: 300, x2: 440, y2: 300 }],
      elements: [
        { id: 'rk-hub', type: 'rack', name: 'MDF-RACK-01', x: 150, y: 150, rackUnits: 42 },
        { id: 'fb-hub', type: 'fiber', name: 'ODF-CORE-01', x: 190, y: 160, cableType: 'SMF_OS2' },
        { id: 'sw-hub-1', type: 'switch', name: 'SW-CORE-01', x: 230, y: 160, ports: 48 },
      ],
      cables: [
        { id: 'c-in-1', sourceSwitchId: 'fb-hub', targetElementId: 'sw-hub-1', waypoints: [], cableType: 'SMF_OS2' },
      ],
    };

    const floorHub2: SiteFloorPlan = {
      id: 'fl-hub-2',
      subFacilityId: 'sub-hub',
      floorNumber: 2,
      siteCode: 'HUB-F1',
      name: 'الدور الأول',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [{ id: 'r-f2', name: 'مكتب الشبكات', x: 100, y: 100, width: 240, height: 180 }],
      desks: [],
      walls: [],
      elements: [
        { id: 'sw-hub-2', type: 'switch', name: 'SW-F1-01', x: 230, y: 160, ports: 24, connectedSwitchId: 'sw-hub-1' },
      ],
      cables: [
        { id: 'c-riser-1', sourceSwitchId: 'sw-hub-1', targetElementId: 'sw-hub-2', waypoints: [], cableType: 'MMF_OM3' },
      ],
    };

    const floorTower: SiteFloorPlan = {
      id: 'fl-twr-1',
      subFacilityId: 'sub-tower',
      floorNumber: 1,
      siteCode: 'TWR-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [{ id: 'sw-twr', type: 'switch', name: 'SW-TWR-01', x: 200, y: 200, ports: 24 }],
      cables: [
        {
          id: 'c-campus-1',
          sourceSwitchId: 'fb-hub',
          targetElementId: 'sw-twr',
          waypoints: [],
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 120,
        },
      ],
    };

    const floorHall: SiteFloorPlan = {
      id: 'fl-hall-1',
      subFacilityId: 'sub-hall',
      floorNumber: 1,
      siteCode: 'H1-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [],
      cables: [],
    };

    const floorCustom: SiteFloorPlan = {
      ...floorHall,
      id: 'fl-custom-1',
      subFacilityId: 'sub-custom',
      siteCode: 'B4-GF',
    };

    const allSites = [floorHub1, floorHub2, floorTower, floorHall, floorCustom];

    // 1. Style auto-classification + explicit override
    expect(resolveBuildingGraphicStyle(subs[0], [floorHub1, floorHub2], [{ element: floorHub1.elements[1] }])).toBe('core_hub');
    expect(resolveBuildingGraphicStyle(subs[1], [floorTower], [{ element: floorTower.elements[0] }])).toBe('high_rise');
    expect(resolveBuildingGraphicStyle(subs[2], [floorHall], [])).toBe('annex_hall');
    expect(resolveBuildingGraphicStyle(subs[3], [floorCustom], [])).toBe('high_rise');

    // 2. 2.5D Graphic Campus Layout + Cutaway Floor Bands
    const campus25d = buildCampusTopologyLayout({
      subFacilities: subs,
      sites: allSites,
      viewMode: 'graphic25d',
      expandAllCutaway: true,
    });
    expect(campus25d.viewMode).toBe('graphic25d');
    const hubBlock = campus25d.blocks.find((b) => b.subFacility.id === 'sub-hub')!;
    expect(hubBlock.resolvedStyle).toBe('core_hub');
    expect(hubBlock.isCutaway).toBe(true);
    expect(hubBlock.isoDepthX).toBeGreaterThan(0);
    expect(hubBlock.isoDepthY).toBeGreaterThan(0);
    // Floor bands ordered top floor (Floor 2) down to Ground Floor (Floor 1)
    expect(hubBlock.floorBands).toHaveLength(2);
    expect(hubBlock.floorBands[0].floorNumber).toBe(2);
    expect(hubBlock.floorBands[1].floorNumber).toBe(1);
    expect(hubBlock.riserBottomY).toBeGreaterThan(hubBlock.riserTopY);
    expect(campus25d.links).toHaveLength(1);

    // 3. Converting a multi-story Engineering Floorplan into a true 2.5D Isometric Building Scene
    const isoScene0 = buildIsometricBuildingScene([floorHub1, floorHub2], {
      rotationDeg: 0,
      wallHeight: 36,
      floorSpacing: 140,
      allSites,
    });
    expect(isoScene0.floors).toHaveLength(2);
    expect(isoScene0.floors[0].baseZ).toBe(0);
    expect(isoScene0.floors[1].baseZ).toBe(140);
    // Floor 1 has 2 rooms (each extruded into 4 wall quads), 1 standalone wall, and 3 3D equipment prisms
    expect(isoScene0.floors[0].rooms).toHaveLength(2);
    expect(isoScene0.floors[0].rooms[0].wallQuads).toHaveLength(4);
    expect(isoScene0.floors[0].walls).toHaveLength(1);
    expect(isoScene0.floors[0].equipment).toHaveLength(3);
    // True 3D cross-floor vertical riser cable connecting Floor 1 switch straight up to Floor 2 switch
    expect(isoScene0.crossFloorCables).toHaveLength(1);
    expect(isoScene0.crossFloorCables[0].verticalSegment).toBeDefined();
    const [riserBot, riserTop] = isoScene0.crossFloorCables[0].verticalSegment!;
    expect(riserBot.y).toBeGreaterThan(riserTop.y); // Upper floor sits higher (smaller screen Y)

    // Rotation math shifts perspective cleanly across arbitrary 360-degree angles
    const p0 = projectIsoPoint(300, 100, 0, { x: 200, y: 200 }, 0);
    const p35 = projectIsoPoint(300, 100, 0, { x: 200, y: 200 }, 35);
    const p90 = projectIsoPoint(300, 100, 0, { x: 200, y: 200 }, 90);
    expect(p0).not.toEqual(p35);
    expect(p35).not.toEqual(p90);

    // 4. Compact realistic wallJack boxes + wall-mounted cable routing with vertical wall drops
    const floorWithJack: SiteFloorPlan = {
      ...floorHub1,
      elements: [
        ...floorHub1.elements,
        { id: 'jk-wall-1', type: 'wallJack', name: 'J-01', x: 300, y: 260, connectedSwitchId: 'sw-hub-1' },
      ],
      cables: [
        ...floorHub1.cables,
        { id: 'c-jack-1', sourceSwitchId: 'sw-hub-1', targetElementId: 'jk-wall-1', waypoints: [], cableType: 'Cat6' },
      ],
    };
    const wallCableScene = buildIsometricBuildingScene([floorWithJack], {
      rotationDeg: 35,
      wallHeight: 36,
      cableRoutingMode: 'wall',
    });
    const jackEq = wallCableScene.floors[0].equipment.find((e) => e.element.id === 'jk-wall-1')!;
    const rackEq = wallCableScene.floors[0].equipment.find((e) => e.element.id === 'rk-hub')!;
    expect(jackEq.isCompactOutlet).toBe(true);
    expect(rackEq.isCompactOutlet).toBe(false);
    // Wall jack visual height is significantly smaller than server rack height
    const jackHeightPx = Math.abs(jackEq.baseCenter.y - jackEq.topCenter.y);
    const rackHeightPx = Math.abs(rackEq.baseCenter.y - rackEq.topCenter.y);
    expect(jackHeightPx).toBeLessThan(rackHeightPx * 0.25);
    // Wall-mounted cable includes elevated wall run and vertical drop segments
    const jackCable = wallCableScene.floors[0].cables.find((c) => c.cable.id === 'c-jack-1')!;
    expect(jackCable.wallMounted).toBe(true);
    expect(jackCable.dropSegments?.length).toBeGreaterThanOrEqual(1);
    expect(jackCable.points.length).toBeGreaterThanOrEqual(4);

    // 5. Full Master Campus 2.5D Isometric Scene (all buildings + outdoor fiber links + 360° rotation)
    const campusIso = buildIsometricCampusScene({
      subFacilities: subs,
      sites: allSites,
      options: { rotationDeg: 25, wallHeight: 34, cableRoutingMode: 'wall' },
    });
    expect(campusIso.buildings).toHaveLength(4);
    expect(campusIso.siteGroundPolygon).toHaveLength(4);
    expect(campusIso.outdoorLinks).toHaveLength(1);
    expect(campusIso.outdoorLinks[0].isFiber).toBe(true);
    expect(campusIso.outdoorLinks[0].totalMeters).toBeGreaterThan(100);

    // Store view mode toggles work cleanly
    usePlannerStore.getState().setFloorplanViewMode('iso25d');
    expect(usePlannerStore.getState().floorplanViewMode).toBe('iso25d');
    usePlannerStore.getState().setFloorplanViewMode('2d');
    expect(usePlannerStore.getState().floorplanViewMode).toBe('2d');
    usePlannerStore.getState().setCampusViewMode('schematic2d');
    expect(usePlannerStore.getState().campusViewMode).toBe('schematic2d');
    usePlannerStore.getState().setCampusViewMode('graphic25d');
    expect(usePlannerStore.getState().campusViewMode).toBe('graphic25d');
  });

  it('builds the Entity Master Map with building icons, smart distributions, and inter-building network links', () => {
    const subs = [
      { id: 'em-hub', name: 'مبنى الاتصالات الرئيسي', code: 'HUB', floorsCount: 2 },
      { id: 'em-b1', name: 'المبنى الإداري 1', code: 'B1', floorsCount: 3 },
      { id: 'em-b2', name: 'الشؤون المالية', code: 'B2', floorsCount: 2 },
      { id: 'em-b3', name: 'قاعة المؤتمرات', code: 'B3', floorsCount: 1 },
    ];
    const mkFloor = (
      id: string,
      subId: string,
      elements: SiteFloorPlan['elements'],
      cables: SiteFloorPlan['cables'] = []
    ): SiteFloorPlan => ({
      id,
      subFacilityId: subId,
      floorNumber: 1,
      siteCode: id,
      name: 'الدور الأرضي',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements,
      cables,
    });

    const sites: SiteFloorPlan[] = [
      mkFloor('f-hub', 'em-hub', [
        { id: 'odf-main', type: 'fiber', name: 'ODF-MAIN', x: 200, y: 200, cableType: 'SMF_OS2' },
      ]),
      mkFloor(
        'f-b1',
        'em-b1',
        [{ id: 'sw-b1', type: 'switch', name: 'SW-B1', x: 200, y: 200, ports: 24 }],
        [
          {
            id: 'lnk-1',
            sourceSwitchId: 'odf-main',
            targetElementId: 'sw-b1',
            waypoints: [],
            cableType: 'SMF_OS2',
            extensionMethod: 'underground_duct',
            interBuildingMeters: 90,
          },
          {
            id: 'lnk-1-backup',
            sourceSwitchId: 'odf-main',
            targetElementId: 'sw-b1',
            waypoints: [],
            cableType: 'MMF_OM3',
            extensionMethod: 'underground_duct',
            interBuildingMeters: 95,
          },
        ]
      ),
      mkFloor(
        'f-b2',
        'em-b2',
        [{ id: 'sw-b2', type: 'switch', name: 'SW-B2', x: 200, y: 200, ports: 24 }],
        [
          {
            id: 'lnk-2',
            sourceSwitchId: 'odf-main',
            targetElementId: 'sw-b2',
            waypoints: [],
            cableType: 'SMF_OS2',
            extensionMethod: 'aerial_messenger',
            interBuildingMeters: 140,
          },
        ]
      ),
      mkFloor('f-b3', 'em-b3', [{ id: 'sw-b3', type: 'switch', name: 'SW-B3', x: 200, y: 200, ports: 24 }]),
    ];

    // 1. Primary hub detection picks em-hub (highest degree + ODF)
    expect(detectPrimaryHubSubId(subs, sites)).toBe('em-hub');

    // 2. All 4 map distribution strategies produce unique non-overlapping coordinates for every building
    for (const mode of ['hub_spoke', 'boulevard', 'ring', 'grid'] as const) {
      const dist = computeEntityMapDistribution(subs, sites, mode);
      expect(dist.size).toBe(4);
      const pts = Array.from(dist.values());
      for (let i = 0; i < pts.length; i += 1) {
        for (let j = i + 1; j < pts.length; j += 1) {
          expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThan(80);
        }
      }
    }

    // 3. Entity Map graph reflects building icons, neighbor connections, parallel link curves, and KPI stats
    const graph = buildEntityMapGraph({ subFacilities: subs, sites });
    expect(graph.buildings).toHaveLength(4);
    expect(graph.edges).toHaveLength(3);
    expect(graph.stats.connectedBuildings).toBe(3);
    expect(graph.stats.isolatedBuildings).toBe(1);
    expect(graph.stats.totalFiberMeters).toBeGreaterThan(300);

    const hubNode = graph.buildings.find((b) => b.subFacility.id === 'em-hub')!;
    expect(hubNode.isHub).toBe(true);
    expect(hubNode.connectedLinksCount).toBe(3);
    expect(hubNode.connectedBuildingIds).toContain('em-b1');
    expect(hubNode.connectedBuildingIds).toContain('em-b2');

    // Parallel links between em-hub and em-b1 receive opposite curve offsets so they never overlap
    const pairEdges = graph.edges.filter(
      (e) => e.sourceSubId === 'em-hub' && e.targetSubId === 'em-b1'
    );
    expect(pairEdges).toHaveLength(2);
    expect(pairEdges[0].curveOffset).toBe(-pairEdges[1].curveOffset);
    expect(Math.abs(pairEdges[0].curveOffset)).toBeGreaterThan(0);

    // 4. Store actions for Entity Map page, distribution, and custom map background
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().setActivePage('entityMap');
    expect(usePlannerStore.getState().activePage).toBe('entityMap');
    usePlannerStore.getState().distributeEntityMapBuildings('ring');
    const distributedSubs = usePlannerStore.getState().subFacilities;
    expect(distributedSubs.every((s) => typeof s.mapX === 'number' && typeof s.mapY === 'number')).toBe(
      true
    );
    usePlannerStore.getState().setEntityMapImage('data:image/png;base64,AAA');
    usePlannerStore.getState().setEntityMapOpacity(0.75);
    expect(usePlannerStore.getState().facility.entityMapUrl).toBe('data:image/png;base64,AAA');
    expect(usePlannerStore.getState().facility.entityMapOpacity).toBe(0.75);
    usePlannerStore.getState().setEntityMapImage(null);
    expect(usePlannerStore.getState().facility.entityMapUrl).toBeNull();
  });

  it('creates building footprint first and distributes rooms, corridors, and desks strictly inside the footprint', () => {
    // 1. Direct layout engine fits rooms, central corridor, and desks strictly inside a given footprint
    const customFootprint = createDefaultBuildingFootprint(32, 20, 25);
    expect(customFootprint.width).toBe(800);
    expect(customFootprint.height).toBe(500);

    let seq = 0;
    const autoResult = buildAutoRoomLayout(6, 12, (prefix) => `${prefix}-${++seq}`, {
      footprint: customFootprint,
      includeCorridor: true,
    });
    expect(autoResult.footprint).toEqual(customFootprint);
    expect(autoResult.rooms.length).toBeGreaterThanOrEqual(7); // 6 offices + central corridor
    expect(autoResult.desks).toHaveLength(12);

    const fpRight = customFootprint.x + customFootprint.width;
    const fpBottom = customFootprint.y + customFootprint.height;
    for (const room of autoResult.rooms) {
      expect(room.x).toBeGreaterThanOrEqual(customFootprint.x);
      expect(room.y).toBeGreaterThanOrEqual(customFootprint.y);
      expect(room.x + room.width).toBeLessThanOrEqual(fpRight + 0.5);
      expect(room.y + room.height).toBeLessThanOrEqual(fpBottom + 0.5);
    }
    for (const desk of autoResult.desks) {
      expect(desk.x).toBeGreaterThanOrEqual(customFootprint.x);
      expect(desk.y).toBeGreaterThanOrEqual(customFootprint.y);
      expect(desk.x + desk.width).toBeLessThanOrEqual(fpRight + 0.5);
      expect(desk.y + desk.height).toBeLessThanOrEqual(fpBottom + 0.5);
    }

    const envelope = computeFootprintEnvelopeForRooms(autoResult.rooms, 12);
    expect(envelope.width).toBeGreaterThan(0);
    expect(envelope.height).toBeGreaterThan(0);

    // 2. Store action: creating a new building initializes its footprint slab, and generating rooms places them on top of it
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى التوسعة الجديدة', 'B3', 1);
    const createdFloorId = usePlannerStore.getState().activeSiteId;
    const createdFloor = usePlannerStore
      .getState()
      .sites.find((s) => s.id === createdFloorId)!;
    expect(createdFloor.buildingFootprint).toBeTruthy();

    usePlannerStore.getState().createBuildingFootprint(36, 22);
    const sizedFloor = usePlannerStore.getState().sites.find((s) => s.id === createdFloor.id)!;
    expect(sizedFloor.buildingFootprint?.width).toBe(36 * sizedFloor.pixelsPerMeter);
    expect(sizedFloor.buildingFootprint?.height).toBe(22 * sizedFloor.pixelsPerMeter);

    usePlannerStore.getState().generateRoomsOnActiveFloor(4, 8);
    const populatedFloor = usePlannerStore.getState().sites.find((s) => s.id === createdFloor.id)!;
    const fp = populatedFloor.buildingFootprint!;
    expect(populatedFloor.rooms.length).toBeGreaterThanOrEqual(4);
    expect(populatedFloor.desks).toHaveLength(8);
    for (const room of populatedFloor.rooms) {
      expect(room.x).toBeGreaterThanOrEqual(fp.x);
      expect(room.y).toBeGreaterThanOrEqual(fp.y);
      expect(room.x + room.width).toBeLessThanOrEqual(fp.x + fp.width + 0.5);
      expect(room.y + room.height).toBeLessThanOrEqual(fp.y + fp.height + 0.5);
    }
  });

  it('builds 3D exterior-only buildings on Entity Map reflecting real floorplan details dynamically as elements are added', () => {
    const subFacility = {
      id: 'sub-3d-test',
      name: 'مبنى الابتكار',
      code: 'B3D',
      floorsCount: 2,
    };

    // 1. Minimal/empty floorplan (no footprint, no doors/windows/rooftop units yet)
    const emptyFloor: SiteFloorPlan = {
      id: 'fl-3d-1',
      subFacilityId: subFacility.id,
      floorNumber: 1,
      siteCode: 'B3D-F1',
      name: 'الدور الأرضي',
      plannedRoomsCount: 0,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      buildingFootprint: null,
      rooms: [],
      desks: [],
      walls: [],
      elements: [],
      cables: [],
      buildingSymbols: [],
    };

    const emptyStyle = resolveBuildingGraphicStyle(subFacility, [emptyFloor], []);
    const emptyModel = buildEntityMap3DBuildingModel({
      subFacility,
      floors: [emptyFloor],
      resolvedStyle: emptyStyle,
      preset: BUILDING_GRAPHIC_PRESETS[emptyStyle],
      isHub: false,
    });
    expect(emptyModel.hasFootprint).toBe(false);
    expect(emptyModel.hasBuiltDetails).toBe(false);
    expect(emptyModel.doorsCount).toBe(0);
    expect(emptyModel.windowsCount).toBe(0);
    expect(emptyModel.hvacCount).toBe(0);
    expect(emptyModel.hasBulkhead).toBe(false);
    expect(emptyModel.stories).toHaveLength(1);
    expect(emptyModel.roofBoxes).toHaveLength(0);
    expect(emptyModel.plinthTop).toHaveLength(4);
    expect(emptyModel.roofFace).toHaveLength(4);

    // 2. Populated 2-story blueprint with footprint, rooms, exterior doors, windows, elevator penthouse, HVAC, and fiber ODF
    const fp = createDefaultBuildingFootprint(34, 20, 25);
    const groundFloor: SiteFloorPlan = {
      ...emptyFloor,
      buildingFootprint: fp,
      rooms: [
        { id: 'r1', name: 'الاستقبال', x: fp.x + 20, y: fp.y + 20, width: 320, height: 180 },
        { id: 'r2', name: 'العمليات', x: fp.x + 360, y: fp.y + 20, width: 340, height: 180 },
      ],
      elements: [
        { id: 'odf-1', type: 'fiber', name: 'ODF-1', x: fp.x + 80, y: fp.y + 80, cableType: 'SMF_OS2' },
      ],
      buildingSymbols: [
        {
          id: 'sym-door',
          symbolType: 'door_double',
          name: 'مدخل رئيسي',
          x: fp.x + fp.width * 0.5,
          y: fp.y + fp.height - 6,
          width: 44,
          height: 18,
          rotationDeg: 0,
        },
        {
          id: 'sym-win1',
          symbolType: 'window',
          name: 'نافذة 1',
          x: fp.x + 140,
          y: fp.y + fp.height - 4,
          width: 36,
          height: 10,
          rotationDeg: 0,
        },
        {
          id: 'sym-win2',
          symbolType: 'window',
          name: 'نافذة 2',
          x: fp.x + fp.width - 4,
          y: fp.y + 180,
          width: 36,
          height: 10,
          rotationDeg: 90,
        },
        {
          id: 'sym-elev',
          symbolType: 'elevator',
          name: 'مصعد',
          x: fp.x + 220,
          y: fp.y + 200,
          width: 48,
          height: 48,
          rotationDeg: 0,
        },
        {
          id: 'sym-hvac',
          symbolType: 'hvac_unit',
          name: 'تكييف مركزي',
          x: fp.x + 520,
          y: fp.y + 220,
          width: 46,
          height: 36,
          rotationDeg: 0,
        },
      ],
    };
    const firstFloor: SiteFloorPlan = {
      ...emptyFloor,
      id: 'fl-3d-2',
      floorNumber: 2,
      siteCode: 'B3D-F2',
      name: 'الدور الأول',
      buildingFootprint: fp,
      rooms: [
        { id: 'r3', name: 'الإدارة', x: fp.x + 20, y: fp.y + 20, width: 320, height: 180 },
      ],
      buildingSymbols: [
        {
          id: 'sym-win3',
          symbolType: 'window',
          name: 'نافذة دور 2',
          x: fp.x + 200,
          y: fp.y + fp.height - 4,
          width: 36,
          height: 10,
          rotationDeg: 0,
        },
      ],
    };

    const builtStyle = resolveBuildingGraphicStyle(
      subFacility,
      [groundFloor, firstFloor],
      groundFloor.elements.map((element) => ({ element }))
    );
    const builtModel = buildEntityMap3DBuildingModel({
      subFacility,
      floors: [groundFloor, firstFloor],
      resolvedStyle: builtStyle,
      preset: BUILDING_GRAPHIC_PRESETS[builtStyle],
      isHub: true,
    });

    expect(builtModel.hasFootprint).toBe(true);
    expect(builtModel.hasBuiltDetails).toBe(true);
    expect(builtModel.footprintWidthM).toBeCloseTo(34, 1);
    expect(builtModel.footprintDepthM).toBeCloseTo(20, 1);
    expect(builtModel.roomsCount).toBe(3);
    expect(builtModel.doorsCount).toBe(1);
    expect(builtModel.windowsCount).toBe(3);
    expect(builtModel.hvacCount).toBe(1);
    expect(builtModel.hasBulkhead).toBe(true);
    expect(builtModel.hasFiberMast).toBe(true);
    expect(builtModel.fiberMast).toBeTruthy();
    expect(builtModel.stories).toHaveLength(2);
    expect(builtModel.stories[0].features.some((f) => f.kind === 'door_double')).toBe(true);
    expect(builtModel.stories[0].features.some((f) => f.kind === 'window')).toBe(true);
    expect(builtModel.stories[1].features.some((f) => f.kind === 'window')).toBe(true);
    expect(builtModel.roofBoxes.some((b) => b.kind === 'penthouse')).toBe(true);
    expect(builtModel.roofBoxes.some((b) => b.kind === 'hvac')).toBe(true);
    // Taller 2-story building has higher apex (more negative topApexY) than 1-story empty building
    expect(builtModel.topApexY).toBeLessThan(emptyModel.topApexY);
  });

  it('supports realistic Rack Cabinet, Switch, and Enterprise Server hardware across 2D, BOM, and 2.5D Isometric views', () => {
    // 1. Hardware visual classification & chassis metrics
    expect(isRealisticHardwareType('rack')).toBe(true);
    expect(isRealisticHardwareType('switch')).toBe(true);
    expect(isRealisticHardwareType('server')).toBe(true);
    expect(isRealisticHardwareType('wallJack')).toBe(false);

    expect(resolveHardwareVisualKind({ type: 'rack', name: 'MDF-RACK-01' })).toBe('rack');
    expect(resolveHardwareVisualKind({ type: 'switch', name: 'SW-CORE-01' })).toBe('switch');
    expect(resolveHardwareVisualKind({ type: 'server', name: 'SRV-01' })).toBe('server');
    // Legacy server placed as rack still resolves to realistic Server artwork
    expect(
      resolveHardwareVisualKind({
        type: 'rack',
        name: 'سيرفر التطبيقات الرئيسي',
        modelName: 'PowerEdge R750xs',
      })
    ).toBe('server');

    expect(getHardwareChassisMetrics('rack').height).toBeGreaterThan(getHardwareChassisMetrics('rack').width);
    expect(getHardwareChassisMetrics('switch').width).toBeGreaterThan(getHardwareChassisMetrics('switch').height * 2);
    expect(getHardwareChassisMetrics('server').width).toBeGreaterThan(getHardwareChassisMetrics('server').height);

    // 2. On 2D blueprint overview zoom, all equipment stays clean schematic CAD dots (realistic graphics live in 2.5D Isometric only)
    for (const hwType of ['rack', 'switch', 'server'] as const) {
      const overviewMode = resolveElementDisplayMode({
        scale: 0.3,
        stageScale: 0.85,
        isSelected: false,
        elementType: hwType,
      });
      expect(overviewMode.renderAsDot).toBe(true);
      const selectedMode = resolveElementDisplayMode({
        scale: 0.3,
        stageScale: 0.85,
        isSelected: true,
        elementType: hwType,
      });
      expect(selectedMode.renderAsDot).toBe(false);
    }

    // 3. Store adds Enterprise Server with real hardware metadata and BOM counts it cleanly
    usePlannerStore.getState().resetDemoWorkspace();
    const srvId = usePlannerStore.getState().addElement('server', 420, 260);
    const activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const srvEl = activeSite.elements.find((e) => e.id === srvId)!;
    expect(srvEl.type).toBe('server');
    expect(srvEl.name).toMatch(/^SRV-/);
    expect(srvEl.serverUnits).toBe(2);
    expect(srvEl.manufacturer).toContain('Dell');
    expect(isElementLabelVisible(srvEl, false)).toBe(true);

    const bom = generateBomReport(activeSite);
    expect(bom.lineItems.some((item) => item.id === 'bom-servers' && item.quantity === 1)).toBe(true);

    // 4. 2.5D Isometric view projects realistic front faceplate polygons and LEDs onto Rack, Switch, and Server
    const isoScene = buildIsometricBuildingScene([activeSite], { rotationDeg: 25 });
    const isoEquip = isoScene.floors[0].equipment;
    const isoRack = isoEquip.find((e) => e.element.type === 'rack')!;
    const isoSwitch = isoEquip.find((e) => e.element.type === 'switch')!;
    const isoServer = isoEquip.find((e) => e.element.type === 'server')!;

    expect((isoRack.detailPolygons?.length ?? 0)).toBeGreaterThanOrEqual(5);
    expect((isoRack.detailDots?.length ?? 0)).toBeGreaterThanOrEqual(4);
    expect((isoSwitch.detailPolygons?.length ?? 0)).toBeGreaterThanOrEqual(4);
    expect((isoSwitch.detailDots?.length ?? 0)).toBeGreaterThanOrEqual(4);
    expect((isoServer.detailPolygons?.length ?? 0)).toBeGreaterThanOrEqual(8);
    expect((isoServer.detailDots?.length ?? 0)).toBeGreaterThanOrEqual(4);
  });

  it('includes HPE Aruba 48-Port switch in catalog and aligns upper floors with Floor 1 structural footprint underlay', () => {
    // 1. HPE Aruba 48-Port Switch (PoE+ and Non-PoE) exist in catalog and place with 48 ports + SW-ARUBA48 naming
    const catalog = toDeviceCatalogEntries();
    const aruba48Poe = catalog.find((c) => c.id === 'sw-aruba-48p');
    const aruba48NonPoe = catalog.find((c) => c.id === 'sw-aruba-48p-nonpoe');
    expect(aruba48Poe).toBeTruthy();
    expect(aruba48Poe?.manufacturer).toBe('HPE Aruba');
    expect(aruba48Poe?.defaultPorts).toBe(48);
    expect(aruba48Poe?.defaultIsPoe).toBe(true);
    expect(aruba48Poe?.partNumber).toBe('JL675A');
    expect(aruba48NonPoe?.defaultPorts).toBe(48);
    expect(aruba48NonPoe?.defaultIsPoe).toBe(false);

    usePlannerStore.getState().resetDemoWorkspace();
    const arubaElId = usePlannerStore.getState().addElementFromCatalog('sw-aruba-48p', 360, 220);
    const groundSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const placedAruba = groundSite.elements.find((e) => e.id === arubaElId)!;
    expect(placedAruba.type).toBe('switch');
    expect(placedAruba.ports).toBe(48);
    expect(placedAruba.isPoe).toBe(true);
    expect(placedAruba.manufacturer).toBe('HPE Aruba');
    expect(placedAruba.name).toMatch(/^SW-ARUBA48-/);

    // 2. Floor 1 structural underlay detection & upper-floor footprint alignment
    const allSites = usePlannerStore.getState().sites;
    const floor1 = allSites.find((s) => s.subFacilityId === 'subfac-main' && s.floorNumber === 1)!;
    const floor2 = allSites.find((s) => s.subFacilityId === 'subfac-main' && s.floorNumber === 2)!;

    // Ground floor has no lower reference floor; upper floor resolves to Ground Floor (Floor 1)
    expect(findReferenceBaseFloor(floor1, allSites)).toBeNull();
    const refForFloor2 = findReferenceBaseFloor(floor2, allSites);
    expect(refForFloor2?.id).toBe(floor1.id);

    // Customize Floor 1 footprint to 38m × 22m, then verify:
    // (a) syncFootprintFromBaseFloor copies exact Floor 1 footprint onto Floor 2
    // (b) addSite (adding Floor 3) automatically inherits Floor 1's exact footprint
    usePlannerStore.getState().switchSite(floor1.id);
    usePlannerStore.getState().createBuildingFootprint(38, 22);
    const updatedF1 = usePlannerStore.getState().sites.find((s) => s.id === floor1.id)!;
    const f1Fp = resolveFloorStructuralFootprint(updatedF1)!;
    expect(f1Fp.width).toBe(38 * updatedF1.pixelsPerMeter);
    expect(f1Fp.height).toBe(22 * updatedF1.pixelsPerMeter);

    usePlannerStore.getState().switchSite(floor2.id);
    expect(usePlannerStore.getState().layers.showBaseFloorUnderlay).toBe(true);
    expect(usePlannerStore.getState().syncFootprintFromBaseFloor()).toBe(true);
    const syncedF2 = usePlannerStore.getState().sites.find((s) => s.id === floor2.id)!;
    expect(syncedF2.buildingFootprint?.x).toBe(f1Fp.x);
    expect(syncedF2.buildingFootprint?.y).toBe(f1Fp.y);
    expect(syncedF2.buildingFootprint?.width).toBe(f1Fp.width);
    expect(syncedF2.buildingFootprint?.height).toBe(f1Fp.height);

    // Adding a brand new Floor 3 inherits Floor 1's exact structural footprint automatically
    usePlannerStore.getState().addSite('الدور الثاني', 'B1-F3', false);
    const addedF3 = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(addedF3.floorNumber).toBe(3);
    expect(addedF3.buildingFootprint?.x).toBe(f1Fp.x);
    expect(addedF3.buildingFootprint?.y).toBe(f1Fp.y);
    expect(addedF3.buildingFootprint?.width).toBe(f1Fp.width);
    expect(addedF3.buildingFootprint?.height).toBe(f1Fp.height);
    expect(findReferenceBaseFloor(addedF3, usePlannerStore.getState().sites)?.id).toBe(floor1.id);
  });

  it('moves all points, desks, symbols, annotations, and cable waypoints when dragging a room or the entire building with 1-step Undo', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى السحب الجماعي', 'DRAG', 1);
    const floorId = usePlannerStore.getState().activeSiteId;
    usePlannerStore.getState().createBuildingFootprint(32, 20);

    // Create Room A (left) and Room B (right) inside the building footprint
    const roomAId = usePlannerStore.getState().addRoom({
      x: 260,
      y: 200,
      width: 220,
      height: 180,
      name: 'غرفة الشبكات',
    });
    const roomBId = usePlannerStore.getState().addRoom({
      x: 540,
      y: 200,
      width: 220,
      height: 180,
      name: 'غرفة الاجتماعات',
    });

    // Add network elements inside Room A (including a wallJack right on Room A's right wall) and outside in Room B
    const swA = usePlannerStore.getState().addElement('switch', 310, 250);
    const jackOnWallA = usePlannerStore.getState().addElement('wallJack', 480, 290); // right on Room A border (x=260+220=480)
    const apInB = usePlannerStore.getState().addElement('wifiAp', 640, 290);

    // Add a desk, door symbol, annotation, and cable with waypoint inside Room A, plus a wall on the floor
    const deskA = usePlannerStore.getState().addDesk(360, 310, roomAId);
    const doorA = usePlannerStore.getState().addBuildingSymbol('door_single', 360, 380);
    const noteA = usePlannerStore.getState().addAnnotation('note', 340, 230);
    usePlannerStore.getState().autoConnectCable(jackOnWallA, swA);
    const cabAId = usePlannerStore
      .getState()
      .sites.find((s) => s.id === floorId)!
      .cables.find((c) => c.targetElementId === jackOnWallA)!.id;
    usePlannerStore.getState().updateCableWaypoints(cabAId, [{ x: 395, y: 270 }], false);
    usePlannerStore.getState().addWall(260, 180, 760, 180);
    const wallId = usePlannerStore.getState().sites.find((s) => s.id === floorId)!.walls[0].id;

    // 1. Drag Room A by (+60, +40): all Room A items move together, Room B & apInB stay put!
    const beforeRoomDrag = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    const membershipA = collectRoomMoveMembership(beforeRoomDrag, roomAId);
    expect(membershipA.elementIds).toContain(swA);
    expect(membershipA.elementIds).toContain(jackOnWallA);
    expect(membershipA.elementIds).not.toContain(apInB);
    expect(membershipA.deskIds).toContain(deskA);
    expect(membershipA.symbolIds).toContain(doorA);
    expect(membershipA.annotationIds).toContain(noteA);
    expect(membershipA.cableWaypointIndices[cabAId]).toEqual([0]);

    // Pure helper sanity check
    const pureShifted = translateRoomWithMembership(beforeRoomDrag, membershipA, 60, 40);
    expect(pureShifted.elements.find((e) => e.id === jackOnWallA)?.x).toBe(540);

    // Incremental drag + commit via store (mirrors Konva onDragMove + onDragEnd)
    usePlannerStore.getState().moveRoomWithContents(roomAId, 25, 15, membershipA, false);
    usePlannerStore.getState().moveRoomWithContents(roomAId, 35, 25, membershipA, false);
    usePlannerStore.getState().commitRoomMoveWithContents(roomAId, 60, 40, membershipA);

    const afterRoomDrag = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    expect(afterRoomDrag.rooms.find((r) => r.id === roomAId)?.x).toBe(320);
    expect(afterRoomDrag.rooms.find((r) => r.id === roomAId)?.y).toBe(240);
    expect(afterRoomDrag.elements.find((e) => e.id === swA)).toMatchObject({ x: 370, y: 290 });
    expect(afterRoomDrag.elements.find((e) => e.id === jackOnWallA)).toMatchObject({ x: 540, y: 330 });
    expect(afterRoomDrag.desks.find((d) => d.id === deskA)).toMatchObject({ x: 420, y: 350 });
    expect((afterRoomDrag.buildingSymbols ?? []).find((s) => s.id === doorA)).toMatchObject({ x: 420, y: 420 });
    expect((afterRoomDrag.annotations ?? []).find((a) => a.id === noteA)).toMatchObject({ x: 400, y: 270 });
    expect(afterRoomDrag.cables.find((c) => c.id === cabAId)?.waypoints[0]).toEqual({ x: 455, y: 310 });
    // Room B and its Wi-Fi AP were untouched
    expect(afterRoomDrag.rooms.find((r) => r.id === roomBId)?.x).toBe(540);
    expect(afterRoomDrag.elements.find((e) => e.id === apInB)).toMatchObject({ x: 640, y: 290 });

    // Single Undo restores Room A AND every moved point/desk/symbol/waypoint atomically!
    usePlannerStore.getState().undo();
    const afterUndoRoom = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    expect(afterUndoRoom.rooms.find((r) => r.id === roomAId)).toMatchObject({ x: 260, y: 200 });
    expect(afterUndoRoom.elements.find((e) => e.id === swA)).toMatchObject({ x: 310, y: 250 });
    expect(afterUndoRoom.elements.find((e) => e.id === jackOnWallA)).toMatchObject({ x: 480, y: 290 });
    expect(afterUndoRoom.cables.find((c) => c.id === cabAId)?.waypoints[0]).toEqual({ x: 395, y: 270 });

    // 2. Drag the ENTIRE building by (+80, -30): footprint, BOTH rooms, ALL points, desks, walls, symbols, waypoints move together!
    const beforeBldgDrag = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    const origFpX = beforeBldgDrag.buildingFootprint!.x;
    const origFpY = beforeBldgDrag.buildingFootprint!.y;
    expect(translateEntireBuildingFloor(beforeBldgDrag, 80, -30).buildingFootprint?.x).toBe(origFpX + 80);

    usePlannerStore.getState().moveEntireBuilding(30, -10, false);
    usePlannerStore.getState().moveEntireBuilding(50, -20, false);
    usePlannerStore.getState().commitEntireBuildingMove(80, -30);

    const afterBldgDrag = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    expect(afterBldgDrag.buildingFootprint).toMatchObject({ x: origFpX + 80, y: origFpY - 30 });
    expect(afterBldgDrag.rooms.find((r) => r.id === roomAId)).toMatchObject({ x: 340, y: 170 });
    expect(afterBldgDrag.rooms.find((r) => r.id === roomBId)).toMatchObject({ x: 620, y: 170 });
    expect(afterBldgDrag.elements.find((e) => e.id === swA)).toMatchObject({ x: 390, y: 220 });
    expect(afterBldgDrag.elements.find((e) => e.id === apInB)).toMatchObject({ x: 720, y: 260 });
    expect(afterBldgDrag.walls.find((w) => w.id === wallId)).toMatchObject({
      x1: 340,
      y1: 150,
      x2: 840,
      y2: 150,
    });
    expect(afterBldgDrag.cables.find((c) => c.id === cabAId)?.waypoints[0]).toEqual({ x: 475, y: 240 });

    // Single Undo reverts the entire building move cleanly
    usePlannerStore.getState().undo();
    const afterUndoBldg = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    expect(afterUndoBldg.buildingFootprint).toMatchObject({ x: origFpX, y: origFpY });
    expect(afterUndoBldg.rooms.find((r) => r.id === roomBId)).toMatchObject({ x: 540, y: 200 });
    expect(afterUndoBldg.elements.find((e) => e.id === apInB)).toMatchObject({ x: 640, y: 290 });
  });

  it('reorders floors within a building and color-codes departments in 2D engineering floorplan only', () => {
    // 1. Floor Reordering when floors were built out of order
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الإدارات', 'ADM', 3);
    const subId = usePlannerStore.getState().activeSubFacilityId;
    const initialFloors = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    expect(initialFloors).toHaveLength(3);
    const [f1, f2, f3] = initialFloors;

    // Give Floor 3 a custom name ("دور الإدارة العليا") and place a room on it, then move it down to Ground Floor (1)
    usePlannerStore.getState().switchSite(f3.id);
    usePlannerStore.getState().updateActiveSiteMeta({ name: 'دور الإدارة العليا' });
    const rIt = usePlannerStore.getState().addRoom({
      x: 220,
      y: 200,
      width: 200,
      height: 150,
      name: 'مكتب تقنية المعلومات 1',
    });
    const rIt2 = usePlannerStore.getState().addRoom({
      x: 440,
      y: 200,
      width: 200,
      height: 150,
      name: 'مكتب تقنية المعلومات 2',
    });
    const rHr = usePlannerStore.getState().addRoom({
      x: 660,
      y: 200,
      width: 200,
      height: 150,
      name: 'مكتب الموارد البشرية',
    });

    // Move f3 down twice: 3 -> 2 -> 1
    expect(usePlannerStore.getState().reorderFloor(f3.id, 'down')).toBe(true);
    expect(usePlannerStore.getState().reorderFloor(f3.id, 'down')).toBe(true);
    // Already at bottom -> cannot move further down
    expect(usePlannerStore.getState().reorderFloor(f3.id, 'down')).toBe(false);

    const reordered = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(reordered.map((f) => f.id)).toEqual([f3.id, f1.id, f2.id]);
    expect(reordered.map((f) => f.floorNumber)).toEqual([1, 2, 3]);
    // Custom name preserved on f3 while default auto-names shifted cleanly on f1 and f2
    expect(reordered[0].name).toBe('دور الإدارة العليا');
    expect(reordered[1].name).toBe('الدور الأول');
    expect(reordered[2].name).toBe('الدور الثاني');

    // Move f1 up to position 3 directly via reorderBuildingFloors
    expect(
      usePlannerStore
        .getState()
        .reorderBuildingFloors(subId, [f3.id, f2.id, f1.id], { renameDefaultFloorNames: true })
    ).toBe(true);
    const reordered2 = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(reordered2.map((f) => f.id)).toEqual([f3.id, f2.id, f1.id]);

    // 2. Department color-coding in 2D Engineering Floorplan ONLY
    expect(DEPARTMENT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(8);
    usePlannerStore.getState().switchSite(f3.id);
    usePlannerStore.getState().setRoomsDepartment([rIt, rIt2], 'تقنية المعلومات', '#0284c7');
    usePlannerStore.getState().setRoomsDepartment([rHr], 'الموارد البشرية', '#059669');

    const deptFloor = usePlannerStore.getState().sites.find((s) => s.id === f3.id)!;
    const roomItObj = deptFloor.rooms.find((r) => r.id === rIt)!;
    const roomHrObj = deptFloor.rooms.find((r) => r.id === rHr)!;
    const itTheme = resolveRoomDepartmentTheme(roomItObj)!;
    const hrTheme = resolveRoomDepartmentTheme(roomHrObj)!;

    expect(itTheme.color).toBe('#0284c7');
    expect(itTheme.departmentName).toBe('تقنية المعلومات');
    expect(hrTheme.color).toBe('#059669');
    expect(hrTheme.solidFill).not.toBe(itTheme.solidFill);

    const legend = extractFloorDepartmentsLegend(deptFloor.rooms);
    expect(legend).toHaveLength(2);
    expect(legend.find((l) => l.departmentName === 'تقنية المعلومات')?.roomsCount).toBe(2);
    expect(legend.find((l) => l.departmentName === 'الموارد البشرية')?.roomsCount).toBe(1);

    // Confirm 2.5D Isometric view does NOT apply department colors (uses neutral architectural porcelain flooring!)
    const isoScene = buildIsometricBuildingScene([deptFloor]);
    const isoHrRoom = isoScene.floors[0].rooms.find((r) => r.room.id === rHr)!;
    expect(isoHrRoom.floorFill).toBe('#faf7f2');
    expect(isoHrRoom.floorFill).not.toBe(hrTheme.solidFill);
    expect(isoHrRoom.floorStroke).not.toBe(hrTheme.color);

    // Undo restores previous department color assignment cleanly
    usePlannerStore.getState().undo();
    const afterUndoDept = usePlannerStore.getState().sites.find((s) => s.id === f3.id)!;
    expect(afterUndoDept.rooms.find((r) => r.id === rHr)?.departmentColor).toBeUndefined();
  });

  it('draws exterior master site plan buildings and site features, links them live to the Interactive 3D Map, and transitions cleanly to the interior floorplan', () => {
    // 1. Exterior drag-to-draw geometry normalization
    const dragBox = normalizeExteriorDragBox({ x: 302, y: 204 }, { x: 482, y: 314 }, 5);
    expect(dragBox.x).toBe(300);
    expect(dragBox.y).toBe(205);
    expect(dragBox.width).toBe(180);
    expect(dragBox.height).toBe(110);
    expect(dragBox.widthM).toBeCloseTo(36, 1);
    expect(dragBox.depthM).toBeCloseTo(22, 1);

    // 2. Drawing a building on the Exterior Master Plan creates SubFacility at (mapX, mapY)
    //    AND auto-initializes its interior buildingFootprint with exact matching exterior dimensions
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().setActivePage('entityMap');
    const newSubId = usePlannerStore.getState().addBuildingFromExteriorPlan({
      name: 'مبنى التدريب الجديد',
      code: 'TRN',
      floorsCount: 2,
      mapX: dragBox.centerX,
      mapY: dragBox.centerY,
      exteriorWidthM: dragBox.widthM,
      exteriorDepthM: dragBox.depthM,
    });

    const stateAfterDraw = usePlannerStore.getState();
    const drawnSub = stateAfterDraw.subFacilities.find((s) => s.id === newSubId)!;
    expect(drawnSub).toBeTruthy();
    expect(drawnSub.mapX).toBe(dragBox.centerX);
    expect(drawnSub.mapY).toBe(dragBox.centerY);
    expect(drawnSub.exteriorWidthM).toBe(36);
    expect(drawnSub.exteriorDepthM).toBe(22);

    const drawnFloors = stateAfterDraw.sites.filter((s) => s.subFacilityId === newSubId);
    expect(drawnFloors).toHaveLength(2);
    // Interior buildingFootprint matches drawn exterior dimensions (36m × 22m at 25px/m = 900×550px)
    expect(drawnFloors[0].buildingFootprint?.width).toBe(36 * drawnFloors[0].pixelsPerMeter);
    expect(drawnFloors[0].buildingFootprint?.height).toBe(22 * drawnFloors[0].pixelsPerMeter);

    // 3. Interactive 3D Map model & 2D Exterior rect reflect the drawn exterior dimensions immediately
    const style = resolveBuildingGraphicStyle(drawnSub, drawnFloors, []);
    const model3D = buildEntityMap3DBuildingModel({
      subFacility: drawnSub,
      floors: drawnFloors,
      resolvedStyle: style,
      preset: BUILDING_GRAPHIC_PRESETS[style],
      isHub: false,
    });
    expect(model3D.hasFootprint).toBe(true);
    expect(model3D.footprintWidthM).toBe(36);
    expect(model3D.footprintDepthM).toBe(22);

    const extRect = computeBuildingExteriorRect({
      centerX: drawnSub.mapX!,
      centerY: drawnSub.mapY!,
      subFacility: drawnSub,
      model3D,
      ppm: 5,
    });
    expect(extRect.width).toBe(180);
    expect(extRect.height).toBe(110);

    // 4. Updating exterior building dimensions resizes interior buildingFootprint live
    usePlannerStore.getState().updateBuildingExteriorDimensions(newSubId, {
      exteriorWidthM: 40,
      exteriorDepthM: 24,
      syncInteriorFootprint: true,
    });
    const resizedFloor = usePlannerStore
      .getState()
      .sites.find((s) => s.subFacilityId === newSubId && s.floorNumber === 1)!;
    expect(resizedFloor.buildingFootprint?.width).toBe(40 * resizedFloor.pixelsPerMeter);
    expect(resizedFloor.buildingFootprint?.height).toBe(24 * resizedFloor.pixelsPerMeter);

    // 5. Drawing exterior site plan features (perimeter fence, road, gate, fiber manhole)
    //    stores them on facility.exteriorSitePlan and sorts them cleanly for both 2D & Interactive 3D Map
    const mhId = usePlannerStore.getState().addExteriorSiteElement({
      kind: 'manhole',
      name: 'MH-01',
      x: 500,
      y: 340,
      width: 26,
      height: 26,
    });
    const perimId = usePlannerStore.getState().addExteriorSiteElement({
      kind: 'perimeter',
      name: 'سور الكيان',
      x: 60,
      y: 60,
      width: 1400,
      height: 840,
    });
    const roadId = usePlannerStore.getState().addExteriorSiteElement({
      kind: 'road',
      name: 'الطريق الرئيسي',
      x: 100,
      y: 440,
      width: 1300,
      height: 60,
    });
    const extEls = usePlannerStore.getState().facility.exteriorSitePlan?.elements ?? [];
    expect(extEls).toHaveLength(3);
    const sorted = sortExteriorElementsForRender(extEls);
    expect(sorted.map((e) => e.id)).toEqual([perimId, roadId, mhId]);

    usePlannerStore.getState().updateExteriorSiteElement(roadId, { name: 'الشارع الشرقي' });
    expect(
      usePlannerStore
        .getState()
        .facility.exteriorSitePlan?.elements.find((e) => e.id === roadId)?.name
    ).toBe('الشارع الشرقي');
    usePlannerStore.getState().deleteExteriorSiteElement(mhId);
    expect(usePlannerStore.getState().facility.exteriorSitePlan?.elements).toHaveLength(2);

    // 6. Transition directly from Exterior Plan / Interactive Map -> Building Interior Floorplan
    usePlannerStore.getState().enterBuildingInteriorPlan(newSubId, '2d');
    const afterEnter = usePlannerStore.getState();
    expect(afterEnter.activePage).toBe('canvas');
    expect(afterEnter.activeSubFacilityId).toBe(newSubId);
    expect(afterEnter.activeSiteId).toBe(drawnFloors[0].id);
    expect(afterEnter.floorplanViewMode).toBe('2d');
  });

  it('clamps all dropdown menus strictly inside viewport bounds horizontally and vertically', () => {
    // 1. Trigger near far-LEFT edge with right-aligned preference (would previously overflow off left edge!)
    const leftEdgePos = computeViewportSafeMenuPosition({
      triggerRect: { left: 20, right: 90, top: 44, bottom: 74 },
      menuWidth: 288,
      menuHeight: 360,
      viewportWidth: 1280,
      viewportHeight: 720,
      preferredAlign: 'right',
    });
    expect(leftEdgePos.left).toBe(8);
    expect(leftEdgePos.left + 288).toBeLessThanOrEqual(1280 - 8);
    expect(leftEdgePos.top).toBe(80);
    expect(leftEdgePos.top + leftEdgePos.maxHeight).toBeLessThanOrEqual(720);

    // 2. Trigger near far-RIGHT edge with left-aligned preference -> clamped inside right edge
    const rightEdgePos = computeViewportSafeMenuPosition({
      triggerRect: { left: 1180, right: 1265, top: 44, bottom: 74 },
      menuWidth: 288,
      menuHeight: 300,
      viewportWidth: 1280,
      viewportHeight: 720,
      preferredAlign: 'left',
    });
    expect(rightEdgePos.left + 288).toBeLessThanOrEqual(1280 - 8);
    expect(rightEdgePos.left).toBeGreaterThanOrEqual(8);

    // 3. Tall menu (e.g. floorOps = 650px) on a shorter screen (680px) gets safe scrollable maxHeight inside screen
    const tallMenuPos = computeViewportSafeMenuPosition({
      triggerRect: { left: 950, right: 1060, top: 52, bottom: 82 },
      menuWidth: 288,
      menuHeight: 650,
      viewportWidth: 1280,
      viewportHeight: 680,
      preferredAlign: 'right',
    });
    expect(tallMenuPos.placement).toBe('bottom');
    expect(tallMenuPos.top + tallMenuPos.maxHeight).toBeLessThanOrEqual(680 - 8);
    expect(tallMenuPos.maxHeight).toBeGreaterThan(500);
  });

  it('publishes a newly drawn exterior building plan (L-shape & rect) simultaneously into the Interactive Map and 2.5D Isometric views', () => {
    const baseSub = {
      id: 'sub-existing-1',
      name: 'المبنى القائم',
      code: 'B1',
      floorsCount: 1,
      mapX: 280,
      mapY: 230,
      campusX: 0,
      campusY: 0,
      exteriorWidthM: 20,
      exteriorDepthM: 14,
    };
    const baseFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-existing-f1',
      subFacilityId: baseSub.id,
      floorNumber: 1,
      rooms: [],
      elements: [],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [],
      buildingFootprint: createDefaultBuildingFootprint(25),
    };

    usePlannerStore.setState({
      subFacilities: [baseSub],
      sites: [baseFloor],
      activeSubFacilityId: baseSub.id,
      activeSiteId: baseFloor.id,
      activePage: 'exteriorPlan',
      floorplanViewMode: '2d',
    });

    // 1. Publish a 3-floor L-shape exterior building with doors, windows, elevator, HVAC & fiber entry -> jump to 2.5D
    const lOutline = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 200 },
      { x: 300, y: 200 },
      { x: 300, y: 400 },
      { x: 0, y: 400 },
    ];
    const lSubId = usePlannerStore.getState().publishExteriorBuildingPlan({
      name: 'مبنى الإدارة الجديد',
      code: 'HQ2',
      floorsCount: 3,
      buildingGraphicStyle: 'mid_rise',
      pixelsPerMeter: 25,
      footprint: {
        x: 200,
        y: 120,
        width: 600,
        height: 400,
        name: 'مسطح مبنى الإدارة الجديد',
        outlinePoints: lOutline,
      },
      exteriorSymbols: [
        {
          symbolType: 'door_double',
          name: 'المدخل الرئيسي',
          x: 350,
          y: 520,
          width: 48,
          height: 16,
          rotationDeg: 0,
        },
        {
          symbolType: 'window',
          name: 'نافذة واجهة',
          x: 420,
          y: 120,
          width: 42,
          height: 12,
          rotationDeg: 0,
        },
        {
          symbolType: 'elevator',
          name: 'مصعد رئيسي',
          x: 260,
          y: 200,
          width: 48,
          height: 48,
          rotationDeg: 0,
        },
        {
          symbolType: 'hvac_unit',
          name: 'وحدة تكييف مركزي',
          x: 450,
          y: 200,
          width: 52,
          height: 36,
          rotationDeg: 0,
        },
      ],
      includeFiberEntryPoint: { x: 245, y: 165 },
      destination: 'iso25d',
    });

    const afterL = usePlannerStore.getState();
    expect(afterL.activePage).toBe('canvas');
    expect(afterL.floorplanViewMode).toBe('iso25d');
    expect(afterL.activeSubFacilityId).toBe(lSubId);

    const createdSub = afterL.subFacilities.find((sf) => sf.id === lSubId)!;
    expect(createdSub).toBeDefined();
    expect(createdSub.exteriorWidthM).toBe(24);
    expect(createdSub.exteriorDepthM).toBe(16);
    expect(createdSub.floorsCount).toBe(3);
    // Must not collide with existing building on Interactive Map (280, 230)
    expect(
      Math.hypot((createdSub.mapX ?? 0) - baseSub.mapX, (createdSub.mapY ?? 0) - baseSub.mapY)
    ).toBeGreaterThanOrEqual(190);

    const createdFloors = afterL.sites.filter((s) => s.subFacilityId === lSubId);
    expect(createdFloors).toHaveLength(3);
    // Every floor has the 6-vertex L-shape footprint & 6 extruded perimeter walls for 2.5D
    createdFloors.forEach((fl) => {
      expect(fl.buildingFootprint?.outlinePoints).toHaveLength(6);
      expect(fl.walls).toHaveLength(6);
    });
    // Ground floor has fiber ODF entry + main door; roof floor has HVAC
    expect(createdFloors[0].elements.some((el) => el.type === 'fiber' && el.fiberRole === 'odf')).toBe(
      true
    );
    expect(createdFloors[0].buildingSymbols?.some((sym) => sym.symbolType === 'door_double')).toBe(
      true
    );
    expect(createdFloors[2].buildingSymbols?.some((sym) => sym.symbolType === 'hvac_unit')).toBe(
      true
    );

    // 2. Verify 2.5D Single-Building Isometric Scene & 2.5D Campus Master Scene
    const isoSingle = buildIsometricBuildingScene(createdFloors, { allSites: afterL.sites });
    expect(isoSingle.floors).toHaveLength(3);
    expect(isoSingle.floors[0].slabTop).toHaveLength(6);
    expect(isoSingle.floors[0].walls).toHaveLength(6);

    const isoCampus = buildIsometricCampusScene({
      subFacilities: afterL.subFacilities,
      sites: afterL.sites,
    });
    const campusEntry = isoCampus.buildings.find((b) => b.subFacility.id === lSubId);
    expect(campusEntry).toBeDefined();
    expect(campusEntry?.floors).toHaveLength(3);

    // 3. Verify Interactive Map Graph & 3D Exterior Building Model reflect the new building & exterior details
    const mapGraph = buildEntityMapGraph({
      subFacilities: afterL.subFacilities,
      sites: afterL.sites,
    });
    const mapNode = mapGraph.buildings.find((b) => b.subFacility.id === lSubId)!;
    expect(mapNode).toBeDefined();
    const model3d = buildEntityMap3DBuildingModel({
      subFacility: createdSub,
      floors: createdFloors,
      resolvedStyle: mapNode.resolvedStyle,
      preset: BUILDING_GRAPHIC_PRESETS[mapNode.resolvedStyle],
      isHub: mapNode.isHub,
    });
    expect(model3d.stories).toHaveLength(3);
    expect(model3d.hasFootprint).toBe(true);
    expect(model3d.hasBuiltDetails).toBe(true);
    expect(model3d.hasFiberMast).toBe(true);
    expect(model3d.hasBulkhead).toBe(true);
    expect(model3d.hvacCount).toBeGreaterThanOrEqual(1);
    expect(model3d.doorsCount).toBeGreaterThanOrEqual(1);
    expect(model3d.windowsCount).toBeGreaterThanOrEqual(1);

    // 4. Publish a second rectangular building with destination 'entityMap' -> switches cleanly to Interactive Map
    const rectSubId = usePlannerStore.getState().publishExteriorBuildingPlan({
      name: 'ملحق الصيانة',
      code: 'MNT',
      floorsCount: 1,
      pixelsPerMeter: 25,
      footprint: {
        x: 240,
        y: 180,
        width: 400,
        height: 250,
        name: 'مسطح ملحق الصيانة',
      },
      destination: 'entityMap',
    });
    const afterRect = usePlannerStore.getState();
    expect(afterRect.activePage).toBe('entityMap');
    const rectSub = afterRect.subFacilities.find((sf) => sf.id === rectSubId)!;
    expect(rectSub).toBeDefined();
    expect(
      Math.hypot((rectSub.mapX ?? 0) - (createdSub.mapX ?? 0), (rectSub.mapY ?? 0) - (createdSub.mapY ?? 0))
    ).toBeGreaterThanOrEqual(190);

    // 5. Publish & jump directly inside building interior (canvas2d) -> opens 2D interior with tools palette visible
    usePlannerStore.setState({ showPaletteSidebar: false });
    const interiorSubId = usePlannerStore.getState().publishExteriorBuildingPlan({
      name: 'مبنى المختبرات',
      code: 'LAB',
      floorsCount: 2,
      pixelsPerMeter: 25,
      footprint: {
        x: 200,
        y: 160,
        width: 500,
        height: 300,
        name: 'مسطح مبنى المختبرات',
      },
      destination: 'canvas2d',
    });
    const afterInterior = usePlannerStore.getState();
    expect(afterInterior.activePage).toBe('canvas');
    expect(afterInterior.floorplanViewMode).toBe('2d');
    expect(afterInterior.activeSubFacilityId).toBe(interiorSubId);
    expect(afterInterior.showPaletteSidebar).toBe(true);
  });

  it('automatically elevates a room drawn on top of another room to appear as a partial 2nd floor across 2D, 2.5D Isometric, and 3D Entity Map', () => {
    const sub = {
      id: 'sub-partial-2f',
      name: 'مبنى متعدد الأجزاء',
      code: 'P2F',
      floorsCount: 1,
    };
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-p2f-f1',
      subFacilityId: sub.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      buildingFootprint: { x: 100, y: 100, width: 700, height: 400, name: 'مسطح المبنى' },
    };

    usePlannerStore.setState({
      subFacilities: [sub],
      sites: [floor],
      activeSubFacilityId: sub.id,
      activeSiteId: floor.id,
    });

    // 1. Draw two ground-floor rooms side by side -> both stay at elevationLevel 0
    const groundLeftId = usePlannerStore.getState().addRoom({
      name: 'صالة الاستقبال',
      x: 120,
      y: 120,
      width: 280,
      height: 220,
    });
    const groundRightId = usePlannerStore.getState().addRoom({
      name: 'المستودع',
      x: 420,
      y: 120,
      width: 260,
      height: 220,
    });
    const afterGround = usePlannerStore.getState().sites[0];
    expect(getRoomElevationLevel(afterGround.rooms.find((r) => r.id === groundLeftId))).toBe(0);
    expect(getRoomElevationLevel(afterGround.rooms.find((r) => r.id === groundRightId))).toBe(0);

    // 2. Draw a room directly on top of the right-hand room -> auto-elevates to elevationLevel 1 (partial 2nd floor!)
    const upperRoomId = usePlannerStore.getState().addRoom({
      name: 'مكتب المدير العلوي',
      x: 430,
      y: 130,
      width: 220,
      height: 190,
    });
    const afterUpper = usePlannerStore.getState().sites[0];
    const upperRoom = afterUpper.rooms.find((r) => r.id === upperRoomId)!;
    expect(getRoomElevationLevel(upperRoom)).toBe(1);
    expect(
      detectStackedRoomElevationLevel(
        { x: 440, y: 140, width: 180, height: 150, zoneKind: 'room' },
        afterUpper.rooms
      )
    ).toBe(2);

    // 3. Place an element inside the upper room vs ground room -> point elevation resolves accurately
    expect(resolvePointRoomElevationLevel({ x: 500, y: 200 }, afterUpper.rooms)).toBe(1);
    expect(resolvePointRoomElevationLevel({ x: 200, y: 200 }, afterUpper.rooms)).toBe(0);

    const swGroundId = usePlannerStore.getState().addElement('switch', 200, 200);
    const jackUpperId = usePlannerStore.getState().addElement('wallJack', 500, 200);

    const latestSite = usePlannerStore.getState().sites[0];

    // 4. Verify 2.5D Isometric Scene renders the upper room physically ABOVE the ground room with a 3D slab & elevated equipment
    const isoScene = buildIsometricBuildingScene([latestSite], { wallHeight: 36 });
    const isoRooms = isoScene.floors[0].rooms;
    const isoGround = isoRooms.find((r) => r.room.id === groundRightId)!;
    const isoUpper = isoRooms.find((r) => r.room.id === upperRoomId)!;
    expect(isoGround.elevationLevel).toBe(0);
    expect(isoUpper.elevationLevel).toBe(1);
    expect(isoUpper.upperSlabSideQuads?.length).toBe(4);
    expect(isoUpper.upperBadgeLabel).toContain('الدور الثاني');
    // Screen Y decreases as 3D Z rises -> upper room label is strictly higher on screen than ground room below it
    expect(isoUpper.labelPoint.y).toBeLessThan(isoGround.labelPoint.y - 25);

    const isoEqUpper = isoScene.floors[0].equipment.find(
      (eq) => eq.element.id === jackUpperId
    )!;
    const isoEqGround = isoScene.floors[0].equipment.find(
      (eq) => eq.element.id === swGroundId
    )!;
    expect(isoEqUpper.elevationLevel).toBe(1);
    expect(isoEqGround.elevationLevel).toBe(0);

    // 5. Verify 3D Interactive Entity Map model pops up a stepped partial 2nd-floor volume on that portion of the roof
    const model3d = buildEntityMap3DBuildingModel({
      subFacility: sub,
      floors: [latestSite],
      resolvedStyle: 'mid_rise',
      preset: BUILDING_GRAPHIC_PRESETS.mid_rise,
      isHub: false,
    });
    expect(model3d.partialUpperRoomsCount).toBe(1);
    expect(model3d.roofBoxes.some((rb) => rb.kind === 'partial_story')).toBe(true);
    expect(model3d.detailSummaryAr).toContain('دور ثانٍ جزئي');

    // 6. User can also manually demote or promote elevationLevel via updateRoom
    usePlannerStore.getState().updateRoom(upperRoomId, { elevationLevel: undefined });
    expect(
      getRoomElevationLevel(
        usePlannerStore.getState().sites[0].rooms.find((r) => r.id === upperRoomId)
      )
    ).toBe(0);
  });

  it('keeps tools, equipment, symbols, desks, and annotations strictly bound to Room 1 when Room 2 is drawn above Room 1 and moved', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-bound-ownership',
      floorNumber: 1,
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      sites: [floor],
      activeSiteId: floor.id,
    });

    // 1. Draw Room 1 and add network equipment, building symbol (door/HVAC), desk, and annotation inside Room 1
    const room1Id = usePlannerStore.getState().addRoom({
      name: 'غرفة 1',
      x: 200,
      y: 200,
      width: 280,
      height: 220,
    });
    const r1SwId = usePlannerStore.getState().addElement('switch', 260, 260);
    const r1JackId = usePlannerStore.getState().addElement('wallJack', 380, 340);
    const r1DoorId = usePlannerStore.getState().addBuildingSymbol('door_single', 300, 415);
    const r1DeskId = usePlannerStore.getState().addDesk(320, 300);
    const r1AnnId = usePlannerStore.getState().addAnnotation('note', 250, 350);
    usePlannerStore.getState().autoConnectCable(r1JackId, r1SwId);

    const beforeRoom2 = usePlannerStore.getState().sites[0];
    expect(beforeRoom2.elements.find((e) => e.id === r1SwId)?.roomId).toBe(room1Id);
    expect(beforeRoom2.elements.find((e) => e.id === r1JackId)?.roomId).toBe(room1Id);
    expect(beforeRoom2.buildingSymbols?.find((s) => s.id === r1DoorId)?.roomId).toBe(room1Id);
    expect(beforeRoom2.desks.find((d) => d.id === r1DeskId)?.roomId).toBe(room1Id);
    expect(beforeRoom2.annotations?.find((a) => a.id === r1AnnId)?.roomId).toBe(room1Id);

    // 2. Draw Room 2 directly on top of Room 1 (elevated partial 2nd floor) and add Room 2's own items
    const room2Id = usePlannerStore.getState().addRoom({
      name: 'غرفة 2',
      x: 210,
      y: 210,
      width: 250,
      height: 200,
    });
    const r2ApId = usePlannerStore.getState().addElement('wifiAp', 310, 290);
    const r2HvacId = usePlannerStore.getState().addBuildingSymbol('hvac_unit', 350, 270);

    const withBoth = usePlannerStore.getState().sites[0];
    expect(withBoth.elements.find((e) => e.id === r2ApId)?.roomId).toBe(room2Id);
    expect(withBoth.buildingSymbols?.find((s) => s.id === r2HvacId)?.roomId).toBe(room2Id);

    // 2.5D Isometric respects strict roomId: Room 1 switch stays at level 0 while Room 2 AP rises to level 1!
    const iso = buildIsometricBuildingScene([withBoth], { wallHeight: 36 });
    expect(iso.floors[0].equipment.find((eq) => eq.element.id === r1SwId)?.elevationLevel).toBe(0);
    expect(iso.floors[0].equipment.find((eq) => eq.element.id === r2ApId)?.elevationLevel).toBe(1);

    // 3. Move Room 2 by (+180, +90): ONLY Room 2's items move; Room 1's items stay 100% untouched!
    const r2Membership = collectRoomMoveMembership(withBoth, room2Id);
    expect(r2Membership.elementIds).toEqual([r2ApId]);
    expect(r2Membership.symbolIds).toEqual([r2HvacId]);
    expect(r2Membership.deskIds).toEqual([]);
    expect(r2Membership.annotationIds).toEqual([]);

    usePlannerStore.getState().moveRoomWithContents(room2Id, 180, 90, r2Membership, false);
    usePlannerStore.getState().commitRoomMoveWithContents(room2Id, 180, 90, r2Membership);

    const afterMoveR2 = usePlannerStore.getState().sites[0];
    // Room 2 and its own items moved by (+180, +90)
    expect(afterMoveR2.rooms.find((r) => r.id === room2Id)?.x).toBe(390);
    expect(afterMoveR2.elements.find((e) => e.id === r2ApId)).toMatchObject({ x: 490, y: 380 });
    expect(afterMoveR2.buildingSymbols?.find((s) => s.id === r2HvacId)).toMatchObject({
      x: 530,
      y: 360,
    });
    // ALL of Room 1's items stayed strictly inside Room 1 at their original coordinates!
    expect(afterMoveR2.elements.find((e) => e.id === r1SwId)).toMatchObject({ x: 260, y: 260 });
    expect(afterMoveR2.elements.find((e) => e.id === r1JackId)).toMatchObject({ x: 380, y: 340 });
    expect(afterMoveR2.buildingSymbols?.find((s) => s.id === r1DoorId)).toMatchObject({
      x: 300,
      y: 420,
    });
    expect(afterMoveR2.desks.find((d) => d.id === r1DeskId)).toMatchObject({ x: 320, y: 300 });
    expect(afterMoveR2.annotations?.find((a) => a.id === r1AnnId)).toMatchObject({
      x: 250,
      y: 350,
    });

    // 4. Now move Room 1 by (-40, -30): Room 1's items move with Room 1, Room 2's items stay put!
    const r1Membership = collectRoomMoveMembership(afterMoveR2, room1Id);
    expect(r1Membership.elementIds.sort()).toEqual([r1JackId, r1SwId].sort());
    expect(r1Membership.symbolIds).toEqual([r1DoorId]);
    expect(r1Membership.deskIds).toEqual([r1DeskId]);
    expect(r1Membership.annotationIds).toEqual([r1AnnId]);

    usePlannerStore.getState().moveRoomWithContents(room1Id, -40, -30, r1Membership, false);
    const afterMoveR1 = usePlannerStore.getState().sites[0];
    expect(afterMoveR1.elements.find((e) => e.id === r1SwId)).toMatchObject({ x: 220, y: 230 });
    expect(afterMoveR1.buildingSymbols?.find((s) => s.id === r1DoorId)).toMatchObject({
      x: 260,
      y: 390,
    });
    expect(afterMoveR1.elements.find((e) => e.id === r2ApId)).toMatchObject({ x: 490, y: 380 });
  });

  it('keeps a Ground-Floor staircase (الدرج) strictly underneath an Upper-Floor room built above it in 2D strata, drag membership, and 2.5D Isometric 3D steps', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-stairs-under-upper-room',
      floorNumber: 1,
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      sites: [floor],
      activeSiteId: floor.id,
    });

    // 1. Place a staircase (الدرج) on the open Ground Floor (outside any room)
    const stairsId = usePlannerStore.getState().addBuildingSymbol('staircase', 315, 275);
    // And draw a Ground-Floor room next to/overlapping the lobby, plus an Upper-Floor room built directly ABOVE the staircase
    const groundRoomId = usePlannerStore.getState().addRoom({
      name: 'صالة الدور الأرضي',
      x: 180,
      y: 180,
      width: 260,
      height: 200,
    });
    // Now build Room 2 (Upper Floor / الدور الأول العلوي) directly on top of the staircase & ground room
    const upperRoomId = usePlannerStore.getState().addRoom({
      name: 'غرفة الدور الأول',
      x: 200,
      y: 190,
      width: 230,
      height: 170,
    });
    // Place an upper-floor door inside the upper room
    const upperDoorId = usePlannerStore.getState().addBuildingSymbol('door_single', 310, 355);

    const latest = usePlannerStore.getState().sites[0];
    const stairs = latest.buildingSymbols!.find((s) => s.id === stairsId)!;
    const upperDoor = latest.buildingSymbols!.find((s) => s.id === upperDoorId)!;
    const upperRoom = latest.rooms.find((r) => r.id === upperRoomId)!;

    expect(getRoomElevationLevel(latest.rooms.find((r) => r.id === groundRoomId))).toBe(0);
    expect(getRoomElevationLevel(upperRoom)).toBe(1);

    // Ground-Floor staircase MUST stay strictly at stratum 0 (underneath the upper-floor room!), NOT elevated to 1
    expect(resolveElementRoomElevationLevel(stairs, latest.rooms)).toBe(0);
    // Upper-Floor door placed inside Upper Room sits on stratum 1
    expect(resolveElementRoomElevationLevel(upperDoor, latest.rooms)).toBe(1);

    // Moving the Upper-Floor room MUST NOT move the Ground-Floor staircase underneath it!
    const upperMembership = collectRoomMoveMembership(latest, upperRoomId);
    expect(upperMembership.symbolIds).not.toContain(stairsId);
    expect(upperMembership.symbolIds).toContain(upperDoorId);

    // 2.5D Isometric View projects the Ground-Floor staircase as a 6-step 3D staircase on stratum 0 strictly BELOW Upper Room (stratum 1)!
    const iso = buildIsometricBuildingScene([latest], { wallHeight: 36 });
    const isoStairs = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === stairsId)!;
    const isoUpperDoor = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === upperDoorId)!;
    const isoUpperRoom = iso.floors[0].rooms.find((r) => r.room.id === upperRoomId)!;
    expect(isoStairs).toBeDefined();
    expect(isoStairs.elevationLevel).toBe(0);
    expect(isoStairs.prisms).toHaveLength(12); // 12 crisp ascending 3D monolithic steps
    expect(isoUpperRoom.elevationLevel).toBe(1);
    expect(isoUpperDoor.elevationLevel).toBe(1);
    // In isometric screen coords, higher Y = lower 3D Z -> Ground-Floor stairs sit physically below Upper Room floor
    expect(isoStairs.labelPoint.y).toBeGreaterThan(isoUpperRoom.labelPoint.y);
    const stairBaseMaxY = Math.max(
      ...isoStairs.prisms.flatMap((p) => p.sideFaces.flatMap((sf) => sf.points.map((pt) => pt.y)))
    );
    expect(stairBaseMaxY).toBeGreaterThan(isoUpperRoom.labelPoint.y + 30);
  });

  it('deletes a mistakenly added building cleanly (including cross-building links) and stacks 2.5D floors flush with zero slab overhang', () => {
    const subA = { id: 'sub-keep', name: 'المبنى الرئيسي', code: 'MAIN', floorsCount: 2 };
    const subB = { id: 'sub-mistake', name: 'مبنى مضاف بالخطأ', code: 'ERR', floorsCount: 1 };
    const fpRect = { x: 200, y: 150, width: 400, height: 250, name: 'مسطح المبنى' };

    const flA1: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-a1',
      subFacilityId: subA.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      buildingFootprint: fpRect,
      rooms: [{ id: 'rm-a1', name: 'غرفة 1', x: 200, y: 150, width: 400, height: 250 }],
      elements: [{ id: 'sw-main', type: 'switch', name: 'SW-MAIN', x: 250, y: 200, ports: 24 }],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [],
    };
    const flA2: SiteFloorPlan = {
      ...flA1,
      id: 'fl-a2',
      floorNumber: 2,
      name: 'الدور الأول',
      rooms: [{ id: 'rm-a2', name: 'غرفة 2', x: 200, y: 150, width: 400, height: 250 }],
      elements: [],
    };
    const flB1: SiteFloorPlan = {
      ...flA1,
      id: 'fl-b1',
      subFacilityId: subB.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      rooms: [],
      elements: [{ id: 'sw-err', type: 'switch', name: 'SW-ERR', x: 300, y: 200, ports: 24 }],
    };

    // Add a cross-building link from subB into subA
    flA1.cables = [
      {
        id: 'cab-cross-err',
        sourceSwitchId: 'sw-err',
        targetElementId: 'sw-main',
        waypoints: [],
        cableType: 'SMF_OS2',
        interBuildingMeters: 50,
      },
    ];
    flA1.elements[0].connectedSwitchId = 'sw-err';
    flA1.elements[0].connectedSwitchIds = ['sw-err'];

    usePlannerStore.setState({
      subFacilities: [subA, subB],
      sites: [flA1, flA2, flB1],
      activeSubFacilityId: subB.id,
      activeSiteId: flB1.id,
    });

    // 1. Delete mistakenly added building subB -> switches back to subA & scrubs cross-building cable
    usePlannerStore.getState().deleteSubFacility(subB.id);
    const afterDel = usePlannerStore.getState();
    expect(afterDel.subFacilities).toHaveLength(1);
    expect(afterDel.subFacilities[0].id).toBe(subA.id);
    expect(afterDel.activeSubFacilityId).toBe(subA.id);
    expect(afterDel.sites.every((s) => s.subFacilityId === subA.id)).toBe(true);
    const remainingFlA1 = afterDel.sites.find((s) => s.id === flA1.id)!;
    expect(remainingFlA1.cables).toHaveLength(0);
    expect(remainingFlA1.elements[0].connectedSwitchId).toBeUndefined();

    // Guard: cannot delete the last remaining building
    usePlannerStore.getState().deleteSubFacility(subA.id);
    expect(usePlannerStore.getState().subFacilities).toHaveLength(1);

    // 2. Verify 2.5D Isometric building stacks Floor 2 flush directly on top of Floor 1 with ZERO overhang!
    const isoFlush = buildIsometricBuildingScene([flA1, flA2], {
      rotationDeg: 0,
      wallHeight: 36,
      slabThickness: 8,
    });
    expect(isoFlush.floors).toHaveLength(2);
    // Floor 2 sits flush at exact wallHeight + slabThickness (44), NOT floating at 140!
    expect(isoFlush.floors[0].baseZ).toBe(0);
    expect(isoFlush.floors[1].baseZ).toBe(44);
    // Zero slab overhang: Floor 1 slab top corners match the exact building footprint/room outer corners (0px margin!)
    expect(isoFlush.floors[0].slabTop[0].x).toBeCloseTo(isoFlush.floors[0].rooms[0].floorPolygon[0].x, 1);
    expect(isoFlush.floors[0].slabTop[2].x).toBeCloseTo(isoFlush.floors[0].rooms[0].floorPolygon[2].x, 1);
    expect(isoFlush.floors[0].slabTop[0].y).toBeCloseTo(isoFlush.floors[0].rooms[0].floorPolygon[0].y + 1, 1);
  });

  it('renders realistic 3D architectural building symbols (doors, elevated glazed windows, handrailed stairs, elevators, HVAC, panels, and MEP) in 2.5D Isometric view', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-arch-25d',
      floorNumber: 1,
      rooms: [{ id: 'rm-main', name: 'القاعة الرئيسية', x: 100, y: 100, width: 600, height: 360 }],
      elements: [],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [
        { id: 'sym-d1', symbolType: 'door_single', name: 'باب مفرد', x: 200, y: 460, width: 34, height: 18, rotationDeg: 0 },
        { id: 'sym-d2', symbolType: 'door_double', name: 'المدخل الرئيسي', x: 360, y: 460, width: 52, height: 22, rotationDeg: 0 },
        { id: 'sym-win', symbolType: 'window', name: 'نافذة واجهة', x: 520, y: 460, width: 46, height: 14, rotationDeg: 0 },
        { id: 'sym-st', symbolType: 'staircase', name: 'الدرج الرئيسي', x: 180, y: 200, width: 70, height: 42, rotationDeg: 0 },
        { id: 'sym-sp', symbolType: 'spiral_staircase', name: 'درج حلزوني', x: 180, y: 270, width: 64, height: 64, rotationDeg: 0 },
        { id: 'sym-el', symbolType: 'elevator', name: 'المصعد', x: 300, y: 200, width: 48, height: 48, rotationDeg: 0 },
        { id: 'sym-hv', symbolType: 'hvac_unit', name: 'تكييف مركزي', x: 420, y: 200, width: 52, height: 36, rotationDeg: 0 },
        { id: 'sym-db', symbolType: 'electrical_panel', name: 'لوحة كهرباء', x: 540, y: 200, width: 32, height: 16, rotationDeg: 0 },
        { id: 'sym-col', symbolType: 'column', name: 'عمود', x: 250, y: 310, width: 22, height: 22, rotationDeg: 0 },
        { id: 'sym-ris', symbolType: 'riser_shaft', name: 'منور كيابل', x: 350, y: 310, width: 32, height: 32, rotationDeg: 0 },
        { id: 'sym-fir', symbolType: 'fire_safety', name: 'صندوق حريق', x: 450, y: 310, width: 28, height: 16, rotationDeg: 0 },
        { id: 'sym-gnd', symbolType: 'grounding_point', name: 'تأريض', x: 530, y: 310, width: 24, height: 20, rotationDeg: 0 },
        { id: 'sym-wc', symbolType: 'restroom', name: 'دورة مياه', x: 610, y: 310, width: 52, height: 44, rotationDeg: 0 },
      ],
    };

    const scene = buildIsometricBuildingScene([floor], { rotationDeg: 0, wallHeight: 36 });
    const syms = scene.floors[0].buildingSymbols;
    expect(syms).toHaveLength(13);

    const byId = (id: string) => syms.find((s) => s.symbol.id === id)!;

    // 1. Single & double doors have hollow 3D jambs + header + threshold + swung-open 3D leaf(s), moldings/glass, brass handles, and floor swing arc
    expect(byId('sym-d1').prisms.length).toBeGreaterThanOrEqual(5);
    expect(byId('sym-d1').detailPolygons?.length).toBeGreaterThanOrEqual(3);
    expect(byId('sym-d1').detailDots?.length).toBe(1);
    expect(byId('sym-d1').detailLines?.length).toBeGreaterThanOrEqual(1);

    expect(byId('sym-d2').prisms.length).toBeGreaterThanOrEqual(6);
    expect(byId('sym-d2').detailPolygons?.length).toBeGreaterThanOrEqual(4); // recessed panels + glazed vision panes
    expect(byId('sym-d2').detailDots?.length).toBe(2); // twin brass lever handles

    // 2. Window is elevated above floor with protruding sill + hollow 3D jambs/mullion/lintel + double-glazed panes + transom bar
    const winSym = byId('sym-win');
    expect(winSym.prisms.length).toBeGreaterThanOrEqual(5); // sill ledge + jambs + mullion + lintel header
    expect(winSym.detailPolygons?.length).toBeGreaterThanOrEqual(4); // sky panes + specular glare + valance
    expect(winSym.detailLines?.length).toBeGreaterThanOrEqual(1); // transom bar

    // 3. Staircase has 12 crisp monolithic steps + smooth diagonal cheeks + glass balustrades + handrails/nosings
    expect(byId('sym-st').prisms).toHaveLength(12);
    expect(byId('sym-st').detailPolygons?.length).toBeGreaterThanOrEqual(4); // shadow + monolithic cheeks + glass balustrades
    expect(byId('sym-st').detailLines?.length).toBeGreaterThanOrEqual(20); // nosings + balusters + handrails

    // 3b. Spiral staircase has bolted flange + cylindrical multi-segment steel pole + 14 true 3D wedge steps + balusters/guard cables/helical handrail + finial
    expect(byId('sym-sp').prisms.length).toBeGreaterThanOrEqual(17);
    expect(byId('sym-sp').detailPolygons?.length).toBeGreaterThanOrEqual(1); // circular contact shadow
    expect(byId('sym-sp').detailLines?.length).toBeGreaterThanOrEqual(28); // nosings + 14 balusters + guard cables + helical handrail
    expect(byId('sym-sp').detailDots?.length).toBe(1);

    // 4. Elevator has granite shaft + metallic louvered rooftop penthouse, brushed-steel sliding double doors, LED floor indicator & hall call panel
    expect(byId('sym-el').prisms).toHaveLength(2);
    expect(byId('sym-el').detailPolygons?.length).toBeGreaterThanOrEqual(8);
    expect(byId('sym-el').detailDots?.length).toBeGreaterThanOrEqual(4);

    // 5. HVAC has concrete pad + rubber feet + condenser cabinet + cylindrical fan shroud(s) + blades + side coil louvers & disconnect
    expect(byId('sym-hv').prisms.length).toBeGreaterThanOrEqual(7);
    expect(byId('sym-hv').detailPolygons?.length).toBeGreaterThanOrEqual(2);
    expect(byId('sym-hv').detailLines?.length).toBeGreaterThanOrEqual(10);
    expect(byId('sym-hv').detailDots?.length).toBeGreaterThanOrEqual(2);

    // 6. Electrical panel has 3-phase LEDs + breakers + EMT conduits; Column has 4 architectural parts; Riser has cable ladder + 3 conduits; Fire has strobe + reel; Grounding has porcelain standoffs + copper busbar
    expect(byId('sym-db').detailDots?.length).toBe(3);
    expect(byId('sym-db').detailPolygons?.length).toBeGreaterThanOrEqual(5);
    expect(byId('sym-col').prisms).toHaveLength(4);
    expect(byId('sym-ris').detailLines?.length).toBeGreaterThanOrEqual(9);
    expect(byId('sym-fir').prisms.length).toBeGreaterThanOrEqual(2);
    expect(byId('sym-fir').detailDots?.length).toBeGreaterThanOrEqual(2);
    expect(byId('sym-gnd').prisms.length).toBeGreaterThanOrEqual(4);
    expect(byId('sym-gnd').detailDots?.length).toBe(3);
    expect(byId('sym-wc').prisms.length).toBeGreaterThanOrEqual(7);
    expect(byId('sym-wc').detailPolygons?.length).toBeGreaterThanOrEqual(6);
    expect(byId('sym-wc').detailLines?.length).toBeGreaterThanOrEqual(6);
    expect(byId('sym-wc').detailDots?.length).toBeGreaterThanOrEqual(2);
  });

  it('mounts switches physically inside their host rack cabinet at vertical U-slots and routes cables into the rack in 2.5D Isometric view', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-rack-mount-25d',
      floorNumber: 1,
      rooms: [{ id: 'rm-srv', name: 'غرفة السيرفر', x: 100, y: 100, width: 420, height: 280 }],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'rk-main', type: 'rack', name: 'MDF-RACK-01', x: 200, y: 200, rackUnits: 42, roomId: 'rm-srv' },
        // Switch 1 explicitly linked via rackId (even placed beside rack in 2D)
        { id: 'sw-1', type: 'switch', name: 'SW-CORE-01', x: 290, y: 210, ports: 48, rackId: 'rk-main', roomId: 'rm-srv' },
        // Switch 2 in same room without explicit rackId -> auto-mounts in the room's rack!
        { id: 'sw-2', type: 'switch', name: 'SW-ACCESS-02', x: 250, y: 240, ports: 24, roomId: 'rm-srv' },
        // Wall jack wired to sw-1
        { id: 'jk-1', type: 'wallJack', name: 'J-01', x: 460, y: 320, connectedSwitchId: 'sw-1', roomId: 'rm-srv' },
      ],
      cables: [
        { id: 'cab-sw1-jk1', sourceSwitchId: 'sw-1', targetElementId: 'jk-1', waypoints: [], cableType: 'Cat6' },
      ],
    };

    const scene = buildIsometricBuildingScene([floor], { rotationDeg: 0, wallHeight: 36 });
    const equip = scene.floors[0].equipment;
    const isoRack = equip.find((e) => e.element.id === 'rk-main')!;
    const isoSw1 = equip.find((e) => e.element.id === 'sw-1')!;
    const isoSw2 = equip.find((e) => e.element.id === 'sw-2')!;

    expect(isoRack.mountedDeviceCount).toBe(2);
    expect(isoSw1.mountedInRackId).toBe('rk-main');
    expect(isoSw2.mountedInRackId).toBe('rk-main');
    expect(isoSw1.rackSlotIndex).toBe(0);
    expect(isoSw2.rackSlotIndex).toBe(1);

    // Both switches share the exact X screen center of the rack cabinet and sit inside its vertical Z bounds!
    expect(isoSw1.baseCenter.x).toBeCloseTo(isoRack.baseCenter.x, 1);
    expect(isoSw2.baseCenter.x).toBeCloseTo(isoRack.baseCenter.x, 1);
    // Slot 0 sits above Slot 1 (smaller screen Y = higher Z), and both sit strictly between rack base and rack top!
    expect(isoSw1.topCenter.y).toBeLessThan(isoSw2.topCenter.y);
    expect(isoSw1.topCenter.y).toBeGreaterThan(isoRack.topCenter.y);
    expect(isoSw2.baseCenter.y).toBeLessThan(isoRack.baseCenter.y);

    // Painter's order: rack chassis renders BEFORE its mounted switches so switches are visible inside the cabinet
    const rackIdx = equip.findIndex((e) => e.element.id === 'rk-main');
    const sw1Idx = equip.findIndex((e) => e.element.id === 'sw-1');
    const sw2Idx = equip.findIndex((e) => e.element.id === 'sw-2');
    expect(sw1Idx).toBeGreaterThan(rackIdx);
    expect(sw2Idx).toBeGreaterThan(rackIdx);

    // Cable starts cleanly inside the rack cabinet (same X as rack center), NOT at old 2D sw-1 offset!
    const isoCab = scene.floors[0].cables.find((c) => c.cable.id === 'cab-sw1-jk1')!;
    expect(isoCab.points[0].x).toBeCloseTo(isoRack.baseCenter.x, 1);
  });

  it('deletes a building cleanly during entity editing via updateFacility and deleteSubFacility while preserving remaining building metadata and cleaning cross-building links', () => {
    const subs: SubFacility[] = [
      {
        id: 'sub-keep',
        name: 'المبنى الإداري',
        code: 'B1',
        floorsCount: 1,
        mapX: 420,
        mapY: 310,
        exteriorWidthM: 32,
        exteriorDepthM: 20,
      },
      {
        id: 'sub-drop',
        name: 'المبنى المؤقت',
        code: 'B2',
        floorsCount: 1,
        mapX: 900,
        mapY: 310,
        exteriorWidthM: 18,
        exteriorDepthM: 14,
      },
    ];

    const flKeep: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-keep-1',
      subFacilityId: 'sub-keep',
      floorNumber: 1,
      elements: [
        { id: 'sw-keep', type: 'switch', name: 'SW-KEEP', x: 180, y: 180, ports: 24, connectedSwitchId: 'sw-drop', connectedSwitchIds: ['sw-drop'] },
      ],
      cables: [
        {
          id: 'cab-cross',
          sourceSwitchId: 'sw-drop',
          targetElementId: 'sw-keep',
          waypoints: [],
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 45,
        },
      ],
    };

    const flDrop: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-drop-1',
      subFacilityId: 'sub-drop',
      floorNumber: 1,
      elements: [
        { id: 'sw-drop', type: 'switch', name: 'SW-DROP', x: 200, y: 200, ports: 24 },
      ],
      cables: [],
    };

    usePlannerStore.setState({
      facility: { ...defaultDemoFacility, facilitiesCount: 2, totalFloors: 2 },
      subFacilities: subs,
      activeSubFacilityId: 'sub-drop',
      sites: [flKeep, flDrop],
      activeSiteId: 'fl-drop-1',
      isFacilityModalOpen: true,
      facilityModalMode: 'edit',
    });

    // Save entity edit with sub-drop removed
    usePlannerStore.getState().updateFacility(
      { facilityName: 'المجمع المحدّث' },
      [{ id: 'sub-keep', name: 'المبنى الإداري الرئيسي', code: 'B1', floorsCount: 1 }]
    );

    const after = usePlannerStore.getState();
    expect(after.subFacilities).toHaveLength(1);
    expect(after.subFacilities[0].id).toBe('sub-keep');
    // Existing spatial/exterior metadata must be preserved across entity edits!
    expect(after.subFacilities[0].mapX).toBe(420);
    expect(after.subFacilities[0].exteriorWidthM).toBe(32);
    expect(after.sites).toHaveLength(1);
    expect(after.activeSubFacilityId).toBe('sub-keep');
    expect(after.activeSiteId).toBe('fl-keep-1');
    // Dangling cross-building cable and connectedSwitchId to deleted building must be cleaned up
    expect(after.sites[0].cables).toHaveLength(0);
    expect(after.sites[0].elements[0].connectedSwitchId).toBeUndefined();
    expect(after.sites[0].elements[0].connectedSwitchIds).toEqual([]);

    // Last remaining building cannot be deleted
    usePlannerStore.getState().deleteSubFacility('sub-keep');
    expect(usePlannerStore.getState().subFacilities).toHaveLength(1);
  });

  it('never loses buildingFootprint across platform updates/reloads by restoring cached polygons, reconstructing legacy slabs, and honoring explicit removal', () => {
    const cachedLShape = {
      x: 150,
      y: 120,
      width: 500,
      height: 360,
      name: 'مسطح حرف L',
      outlinePoints: [
        { x: 0, y: 0 },
        { x: 500, y: 0 },
        { x: 500, y: 180 },
        { x: 240, y: 180 },
        { x: 240, y: 360 },
        { x: 0, y: 360 },
      ],
    };

    const subs: SubFacility[] = [
      { id: 'sub-a', name: 'مبنى أ', code: 'A', floorsCount: 2, exteriorWidthM: 28, exteriorDepthM: 18 },
      { id: 'sub-b', name: 'مبنى ب', code: 'B', floorsCount: 1, exteriorWidthM: 20, exteriorDepthM: 14 },
    ];

    const serverSitesWithMissingFp: SiteFloorPlan[] = [
      // 1. Floor whose footprint was dropped by an unmigrated server -> restored from local backup cache
      {
        ...createDemoSite(),
        id: 'fl-cached',
        subFacilityId: 'sub-a',
        floorNumber: 1,
        floorplanUrl: null,
        buildingFootprint: null,
        rooms: [],
      },
      // 2. Sibling floor with no cache -> inherits cached L-shape from sibling floor in sub-a
      {
        ...createDemoSite(),
        id: 'fl-sibling',
        subFacilityId: 'sub-a',
        floorNumber: 2,
        floorplanUrl: null,
        buildingFootprint: null,
        rooms: [],
      },
      // 3. Legacy floor with drawn rooms and no cache -> reconstructed tightly around rooms
      {
        ...createDemoSite(),
        id: 'fl-legacy-rooms',
        subFacilityId: 'sub-b',
        floorNumber: 1,
        floorplanUrl: null,
        buildingFootprint: null,
        rooms: [{ id: 'rm-leg-1', name: 'صالة', x: 200, y: 180, width: 320, height: 220 }],
      },
      // 4. Floor where user explicitly removed buildingFootprint -> stays null
      {
        ...createDemoSite(),
        id: 'fl-removed',
        subFacilityId: 'sub-b',
        floorNumber: 2,
        floorplanUrl: null,
        buildingFootprint: null,
        rooms: [],
      },
    ];

    const restored = restoreMissingBuildingFootprints(serverSitesWithMissingFp, subs, {
      footprints: { 'fl-cached': cachedLShape },
      removedIds: ['fl-removed'],
    });

    expect(restored.recoveredAny).toBe(true);
    expect(restored.sites.find((s) => s.id === 'fl-cached')?.buildingFootprint).toEqual(cachedLShape);
    expect(restored.sites.find((s) => s.id === 'fl-sibling')?.buildingFootprint).toEqual(cachedLShape);
    const legacyFp = restored.sites.find((s) => s.id === 'fl-legacy-rooms')?.buildingFootprint;
    expect(legacyFp).toBeTruthy();
    expect(legacyFp!.width).toBeGreaterThanOrEqual(320);
    expect(legacyFp!.height).toBeGreaterThanOrEqual(220);
    expect(restored.sites.find((s) => s.id === 'fl-removed')?.buildingFootprint).toBeNull();
  });

  it('reorders building numbers manually and syncs B1..BN codes cleanly', () => {
    const subs: SubFacility[] = [
      { id: 'sub-n1', name: 'المبنى الجنوبي', code: 'B1', floorsCount: 1, mapX: 300, mapY: 450 },
      { id: 'sub-n2', name: 'المبنى الشمالي الشرقي', code: 'B2', floorsCount: 1, mapX: 900, mapY: 200 },
      { id: 'sub-n3', name: 'المبنى الشمالي الغربي', code: 'B3', floorsCount: 1, mapX: 350, mapY: 200 },
    ];
    const floors: SiteFloorPlan[] = subs.map((s, idx) => ({
      ...createDemoSite(),
      id: `fl-num-${idx + 1}`,
      subFacilityId: s.id,
      floorNumber: 1,
      floorplanUrl: null,
    }));

    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: subs,
      sites: floors,
      activeSubFacilityId: 'sub-n1',
      activeSiteId: 'fl-num-1',
    });

    const moved = usePlannerStore
      .getState()
      .moveSubFacilityNumber('sub-n3', 1, { syncDefaultCodes: true, syncSlotPositions: false });
    expect(moved).toBe(true);
    expect(usePlannerStore.getState().subFacilities.map((s) => s.id)).toEqual([
      'sub-n3',
      'sub-n1',
      'sub-n2',
    ]);
    expect(usePlannerStore.getState().subFacilities.map((s) => s.code)).toEqual([
      'B1',
      'B2',
      'B3',
    ]);
  });

  it('gives every newly added floor (via addSite or updateFacility) the exact same footprint area, polygon shape, and scale as the other floor', () => {
    const lOutline = [
      { x: 0, y: 0 },
      { x: 520, y: 0 },
      { x: 520, y: 240 },
      { x: 260, y: 240 },
      { x: 260, y: 400 },
      { x: 0, y: 400 },
    ];
    const groundFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-inh-1',
      subFacilityId: 'sub-inh-1',
      floorNumber: 1,
      floorplanUrl: null,
      pixelsPerMeter: 20,
      buildingFootprint: {
        x: 220,
        y: 160,
        width: 520,
        height: 400,
        name: 'مسطح مبنى L',
        outlinePoints: lOutline,
      },
      rooms: [],
    };
    const sub: SubFacility = {
      id: 'sub-inh-1',
      name: 'المبنى الرئيسي',
      code: 'B1',
      floorsCount: 1,
    };

    usePlannerStore.setState({
      facility: { ...defaultDemoFacility, facilitiesCount: 1, totalFloors: 1 },
      subFacilities: [sub],
      activeSubFacilityId: sub.id,
      sites: [groundFloor],
      activeSiteId: groundFloor.id,
    });

    // 1. Add Floor 2 via addSite -> inherits exact width, height, x, y, outlinePoints, and pixelsPerMeter
    usePlannerStore.getState().addSite('الدور الأول', 'B1-F1', false);
    const fl2 = usePlannerStore.getState().sites.find((s) => s.floorNumber === 2)!;
    expect(fl2.pixelsPerMeter).toBe(20);
    expect(fl2.buildingFootprint).toEqual(groundFloor.buildingFootprint);

    // 2. Add Floor 3 via updateFacility (increasing floorsCount to 3) -> also inherits exact same area & polygon!
    usePlannerStore.getState().updateFacility(
      {},
      [{ id: sub.id, name: sub.name, code: sub.code, floorsCount: 3 }]
    );
    const fl3 = usePlannerStore.getState().sites.find((s) => s.floorNumber === 3)!;
    expect(fl3.pixelsPerMeter).toBe(20);
    expect(fl3.buildingFootprint).toEqual(groundFloor.buildingFootprint);

    // 3. When existing floor has NO explicit buildingFootprint (only drawn rooms), new floor matches exact room bounding area (0 extra padding!)
    const roomsOnlyFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-rmonly-1',
      subFacilityId: 'sub-rmonly',
      floorNumber: 1,
      floorplanUrl: null,
      pixelsPerMeter: 25,
      buildingFootprint: null,
      rooms: [
        { id: 'r1', name: 'غرفة 1', x: 200, y: 150, width: 200, height: 180 },
        { id: 'r2', name: 'غرفة 2', x: 400, y: 150, width: 160, height: 180 },
      ],
      walls: [],
    };
    usePlannerStore.setState({
      subFacilities: [{ id: 'sub-rmonly', name: 'مبنى الغرف', code: 'R1', floorsCount: 1 }],
      activeSubFacilityId: 'sub-rmonly',
      sites: [roomsOnlyFloor],
      activeSiteId: roomsOnlyFloor.id,
    });
    usePlannerStore.getState().addSite('الدور الأول', 'R1-F1', false);
    const flRm2 = usePlannerStore.getState().sites.find((s) => s.floorNumber === 2)!;
    expect(flRm2.buildingFootprint?.x).toBe(200);
    expect(flRm2.buildingFootprint?.y).toBe(150);
    expect(flRm2.buildingFootprint?.width).toBe(360);
    expect(flRm2.buildingFootprint?.height).toBe(180);
  });

  it('orients 2.5D staircase and spiral staircase climbing steps strictly along their 2D arrow rotationDeg (0°, 90°, 180°, 270°, 45°)', () => {
    const makeFloorWithStair = (symbolType: 'staircase' | 'spiral_staircase', rotationDeg: number): SiteFloorPlan => ({
      ...createDemoSite(),
      id: `fl-stair-${symbolType}-${rotationDeg}`,
      floorNumber: 1,
      rooms: [{ id: 'rm-1', name: 'البهو', x: 100, y: 100, width: 400, height: 300 }],
      elements: [],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [
        {
          id: 'st-dir',
          symbolType,
          name: 'درج',
          x: 300,
          y: 250,
          width: 96,
          height: 60,
          rotationDeg,
        },
      ],
    });

    const getTopStepCenter = (rotationDeg: number) => {
      const scene = buildIsometricBuildingScene([makeFloorWithStair('staircase', rotationDeg)], {
        rotationDeg: 0,
        wallHeight: 36,
      });
      const sym = scene.floors[0].buildingSymbols[0];
      const topStep = sym.prisms.find((p) => p.topFill === '#e0e7ff')!;
      const cx = topStep.topFace.reduce((a, p) => a + p.x, 0) / topStep.topFace.length;
      const cy = topStep.topFace.reduce((a, p) => a + p.y, 0) / topStep.topFace.length;
      return { cx, cy, prismsCount: sym.prisms.length, linesCount: sym.detailLines?.length ?? 0 };
    };

    const s0 = getTopStepCenter(0);
    const s180 = getTopStepCenter(180);
    const s90 = getTopStepCenter(90);
    const s270 = getTopStepCenter(270);
    const s45 = getTopStepCenter(45);

    expect(s0.prismsCount).toBe(12);
    expect(s180.prismsCount).toBe(12);
    expect(s90.prismsCount).toBe(12);
    expect(s270.prismsCount).toBe(12);
    expect(s45.prismsCount).toBe(12);
    expect(s45.linesCount).toBeGreaterThanOrEqual(20);

    // At iso rotation 0°, +X projects to larger screen X, while -X (180°) projects to smaller screen X!
    expect(s0.cx).toBeGreaterThan(s180.cx + 20);
    // +Y (90°) projects to smaller screen X / larger screen Y compared to -Y (270°)!
    expect(s90.cx).toBeLessThan(s270.cx - 20);
    expect(s90.cy).toBeGreaterThan(s270.cy + 10);

    // Spiral staircase rotates its ascending true-3D radial wedge steps when rotationDeg changes
    const sp0 = buildIsometricBuildingScene([makeFloorWithStair('spiral_staircase', 0)], {
      rotationDeg: 0,
      wallHeight: 36,
    }).floors[0].buildingSymbols[0];
    const sp180 = buildIsometricBuildingScene([makeFloorWithStair('spiral_staircase', 180)], {
      rotationDeg: 0,
      wallHeight: 36,
    }).floors[0].buildingSymbols[0];
    const topStep0 = sp0.prisms.find((p) => p.topFill === '#e0e7ff')!;
    const topStep180 = sp180.prisms.find((p) => p.topFill === '#e0e7ff')!;
    expect(topStep0.topFace[1].x).not.toBeCloseTo(topStep180.topFace[1].x, 0);
  });

  it('keeps buildingFootprint flush at exact building boundaries (0px margin) as floor for rooms and ceiling slab for ground floor', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الحدود الدقيقة', 'BND', 2);
    const activeSubId = usePlannerStore.getState().activeSubFacilityId;
    const fl1Id = usePlannerStore.getState().activeSiteId;

    // 1. Fresh blank floor starts with autoFitToBounds = true; drawing 2 rooms immediately fits footprint flush (0px margin)
    usePlannerStore.getState().addRoom({ name: 'غرفة 1', x: 200, y: 180, width: 180, height: 140 });
    usePlannerStore.getState().addRoom({ name: 'غرفة 2', x: 380, y: 180, width: 160, height: 160 });

    const fl1AfterDraw = usePlannerStore.getState().sites.find((s) => s.id === fl1Id)!;
    expect(fl1AfterDraw.buildingFootprint).toMatchObject({
      x: 200,
      y: 180,
      width: 340,
      height: 160,
      autoFitToBounds: true,
    });

    // 2. Manual oversized footprint expands if a room extends outside, and fitBuildingFootprintToBounds(true) snaps ALL floors flush!
    usePlannerStore.getState().createBuildingFootprint(32, 20);
    const oversized = usePlannerStore.getState().sites.find((s) => s.id === fl1Id)!;
    expect(oversized.buildingFootprint!.width).toBeGreaterThan(340);

    expect(usePlannerStore.getState().fitBuildingFootprintToBounds(true)).toBe(true);
    const buildingFloors = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === activeSubId)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    expect(buildingFloors).toHaveLength(2);
    // Ground floor (floor under rooms) AND Upper floor (ceiling of ground floor / floor for upper rooms) share exact flush bounds!
    expect(buildingFloors[0].buildingFootprint).toMatchObject({
      x: 200,
      y: 180,
      width: 340,
      height: 160,
    });
    expect(buildingFloors[1].buildingFootprint).toMatchObject({
      x: 200,
      y: 180,
      width: 340,
      height: 160,
    });

    // 3. 2.5D Isometric renders flush L-shaped floor & ceiling slabs (6 vertices, empty bottom-left step removed!) with zero overhang
    const iso = buildIsometricBuildingScene(buildingFloors, { rotationDeg: 0, wallHeight: 36 });
    expect(iso.floors).toHaveLength(2);
    expect(iso.floors[0].slabTop).toHaveLength(6);
    expect(iso.floors[1].slabTop).toHaveLength(6);
    // Identical horizontal X coordinates on Ground Floor slab & Upper Floor ceiling/floor slab!
    expect(iso.floors[0].slabTop[0].x).toBeCloseTo(iso.floors[1].slabTop[0].x, 1);
    expect(iso.floors[0].slabTop[2].x).toBeCloseTo(iso.floors[1].slabTop[2].x, 1);
  });

  it('recovers unsynced auto-save workspace checkpoints across platform updates/reloads while ignoring synced or other-entity checkpoints', () => {
    const baseFloor = createDemoSite();
    const serverWorkspace = {
      entityId: 'ent-live-1',
      facility: { ...defaultDemoFacility, facilityName: 'المقر قبل التحديث' },
      subFacilities: [{ id: 'sub-1', name: 'مبنى 1', code: 'B1', floorsCount: 1 }],
      activeSubFacilityId: 'sub-1',
      sites: [baseFloor],
      activeSiteId: baseFloor.id,
      layers: {
        showWifiCoverage: true,
        showCableLengths: true,
        showGrid: true,
        showFloorplan: true,
      },
      snapToGrid: true,
    };

    const updatedFloor: SiteFloorPlan = {
      ...baseFloor,
      rooms: [
        ...baseFloor.rooms,
        { id: 'rm-unsaved', name: 'غرفة محفوظة تلقائياً', x: 300, y: 200, width: 180, height: 140 },
      ],
    };

    // 1. Unsynced checkpoint for same entity (e.g. reload happened 50ms after an action) -> recovered immediately!
    const res1 = resolveWorkspaceWithAutoSaveCheckpoint(serverWorkspace, {
      entityId: 'ent-live-1',
      savedAtMs: Date.now(),
      syncedToServer: false,
      needsFullEntitySync: true,
      facility: {
        ...serverWorkspace.facility,
        facilityName: 'المقر بعد الحفظ التلقائي',
        exteriorSitePlan: {
          pixelsPerMeter: 5,
          elements: [
            { id: 'rd-1', kind: 'road', name: 'شارع', x: 100, y: 100, width: 400, height: 40 },
          ],
        },
      },
      subFacilities: [{ id: 'sub-1', name: 'مبنى 1', code: 'B1', floorsCount: 1, mapX: 420, mapY: 280 }],
      activeSubFacilityId: 'sub-1',
      sites: [updatedFloor],
      activeSiteId: updatedFloor.id,
      layers: serverWorkspace.layers,
      snapToGrid: true,
    });
    expect(res1.recoveredFromCheckpoint).toBe(true);
    expect(res1.needsFullEntitySync).toBe(true);
    expect(res1.workspace.facility.facilityName).toBe('المقر بعد الحفظ التلقائي');
    expect(res1.workspace.facility.exteriorSitePlan?.elements).toHaveLength(1);
    expect(res1.workspace.subFacilities[0].mapX).toBe(420);
    expect(res1.workspace.sites[0].rooms.some((r) => r.id === 'rm-unsaved')).toBe(true);

    // 2. Already-synced checkpoint -> uses authoritative server workspace directly
    const res2 = resolveWorkspaceWithAutoSaveCheckpoint(serverWorkspace, {
      entityId: 'ent-live-1',
      savedAtMs: Date.now(),
      syncedToServer: true,
      needsFullEntitySync: false,
      facility: { ...serverWorkspace.facility, facilityName: 'نسخة قديمة' },
      subFacilities: serverWorkspace.subFacilities,
      activeSubFacilityId: 'sub-1',
      sites: [updatedFloor],
      activeSiteId: updatedFloor.id,
      layers: serverWorkspace.layers,
      snapToGrid: true,
    });
    expect(res2.recoveredFromCheckpoint).toBe(false);
    expect(res2.workspace.facility.facilityName).toBe('المقر قبل التحديث');

    // 3. Unsynced checkpoint belonging to a DIFFERENT entity -> never leaks into active entity!
    const res3 = resolveWorkspaceWithAutoSaveCheckpoint(serverWorkspace, {
      entityId: 'ent-other-99',
      savedAtMs: Date.now(),
      syncedToServer: false,
      needsFullEntitySync: true,
      facility: { ...serverWorkspace.facility, facilityName: 'كيان آخر' },
      subFacilities: serverWorkspace.subFacilities,
      activeSubFacilityId: 'sub-1',
      sites: [updatedFloor],
      activeSiteId: updatedFloor.id,
      layers: serverWorkspace.layers,
      snapToGrid: true,
    });
    expect(res3.recoveredFromCheckpoint).toBe(false);
    expect(res3.workspace.facility.facilityName).toBe('المقر قبل التحديث');
  });

  it('auto-reorders buildings sequentially (B1 - B2 - B3) and moves physical slot positions when building number changes', () => {
    // 1. Pure sequence parsing & auto-reordering helpers (English, lowercase, bare digit, Arabic-Indic digit)
    expect(parseBuildingSequenceCode('b3')).toEqual({ prefix: 'B', seqNumber: 3 });
    expect(parseBuildingSequenceCode('١')).toEqual({ prefix: 'B', seqNumber: 1 });
    expect(parseBuildingSequenceCode('HQ')).toEqual({ prefix: 'HQ', seqNumber: null });

    const initialDrafts = [
      { id: 'b1', name: 'المبنى الإداري', code: 'B1' },
      { id: 'b2', name: 'المبنى التقني', code: 'B2' },
      { id: 'b3', name: 'المبنى الطبي', code: 'B3' },
    ];
    // Changing B3 -> b1 automatically moves المبنى الطبي to slot #1 and shifts the rest to B1 - B2 - B3
    const edited = applyEditedCodeSequenceReorder(initialDrafts, 2, 'b1');
    expect(edited.didReorder).toBe(true);
    expect(edited.movedToIndex).toBe(0);
    expect(edited.items.map((x) => `${x.id}:${x.code}`)).toEqual(['b3:B1', 'b1:B2', 'b2:B3']);

    // Moving #1 -> #3 shifts sequence cleanly to B1 - B2 - B3
    const shifted = reorderBuildingsBySequenceNumber(edited.items, 0, 3, true);
    expect(shifted.map((x) => `${x.id}:${x.code}`)).toEqual(['b1:B1', 'b2:B2', 'b3:B3']);

    // 2. Store reorderSubFacilities & updateFacility transfer physical slot positions (mapX/Y, campusX/Y)
    const subs: SubFacility[] = [
      {
        id: 'sub-seq-1',
        name: 'المبنى الأول',
        code: 'B1',
        floorsCount: 1,
        mapX: 300,
        mapY: 250,
        campusX: 200,
        campusY: 200,
      },
      {
        id: 'sub-seq-2',
        name: 'المبنى الثاني',
        code: 'B2',
        floorsCount: 1,
        mapX: 700,
        mapY: 250,
        campusX: 600,
        campusY: 200,
      },
      {
        id: 'sub-seq-3',
        name: 'المبنى الثالث',
        code: 'B3',
        floorsCount: 1,
        mapX: 1100,
        mapY: 250,
        campusX: 1000,
        campusY: 200,
      },
    ];
    const floors: SiteFloorPlan[] = subs.map((s, idx) => ({
      ...createDemoSite(),
      id: `fl-seq-${idx + 1}`,
      subFacilityId: s.id,
      floorNumber: 1,
      floorplanUrl: null,
    }));

    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: subs,
      sites: floors,
      activeSubFacilityId: 'sub-seq-1',
      activeSiteId: 'fl-seq-1',
    });

    // Move B3 -> #1 (default syncSlotPositions: true) -> sub-seq-3 becomes B1 AND physically moves to Slot #1 (mapX=300)!
    const changed = usePlannerStore
      .getState()
      .moveSubFacilityNumber('sub-seq-3', 1, { syncDefaultCodes: true });
    expect(changed).toBe(true);
    const afterMove = usePlannerStore.getState().subFacilities;
    expect(afterMove.map((s) => `${s.id}:${s.code}`)).toEqual([
      'sub-seq-3:B1',
      'sub-seq-1:B2',
      'sub-seq-2:B3',
    ]);
    expect(afterMove[0]).toMatchObject({ id: 'sub-seq-3', mapX: 300, campusX: 200 });
    expect(afterMove[1]).toMatchObject({ id: 'sub-seq-1', mapX: 700, campusX: 600 });
    expect(afterMove[2]).toMatchObject({ id: 'sub-seq-2', mapX: 1100, campusX: 1000 });

    // 3. Editing a building's code directly in updateFacility (changing sub-seq-2 from B3 -> B1) auto-reorders & swaps positions!
    usePlannerStore.getState().updateFacility(
      { facilityName: 'الكيان بعد الترقيم التسلسلي' },
      [
        { id: 'sub-seq-3', name: 'المبنى الثالث', code: 'B1', floorsCount: 1 },
        { id: 'sub-seq-1', name: 'المبنى الأول', code: 'B2', floorsCount: 1 },
        { id: 'sub-seq-2', name: 'المبنى الثاني', code: 'B1', floorsCount: 1 },
      ]
    );
    const afterUpdate = usePlannerStore.getState().subFacilities;
    expect(afterUpdate.map((s) => `${s.id}:${s.code}`)).toEqual([
      'sub-seq-2:B1',
      'sub-seq-3:B2',
      'sub-seq-1:B3',
    ]);
    expect(afterUpdate[0]).toMatchObject({ id: 'sub-seq-2', mapX: 300, campusX: 200 });
    expect(afterUpdate[1]).toMatchObject({ id: 'sub-seq-3', mapX: 700, campusX: 600 });
    expect(afterUpdate[2]).toMatchObject({ id: 'sub-seq-1', mapX: 1100, campusX: 1000 });
  });

  it('places cross-building connection points strictly outside the building footprint and determines exact distance and compass direction between the two points', () => {
    const subA: SubFacility = {
      id: 'sub-ext-a',
      name: 'المبنى الرئيسي',
      code: 'B1',
      floorsCount: 1,
      mapX: 300,
      mapY: 300,
    };
    // Building B sits 200px (40m) East and 150px (30m) North of Building A (at 5px/m) -> exact distance = 50m, bearing A->B ≈ 53° (شمال شرق)
    const subB: SubFacility = {
      id: 'sub-ext-b',
      name: 'المبنى الفرعي',
      code: 'B2',
      floorsCount: 1,
      mapX: 500,
      mapY: 150,
    };

    const floorA: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-ext-a',
      subFacilityId: subA.id,
      floorNumber: 1,
      floorplanUrl: null,
      buildingFootprint: { x: 200, y: 160, width: 400, height: 280 },
      rooms: [{ id: 'rm-a1', name: 'غرفة السيرفر', x: 220, y: 180, width: 160, height: 120 }],
      elements: [
        { id: 'sw-ext-a', type: 'switch', name: 'SW-A1', x: 280, y: 240, ports: 24 },
      ],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [],
    };
    const floorB: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-ext-b',
      subFacilityId: subB.id,
      floorNumber: 1,
      floorplanUrl: null,
      buildingFootprint: { x: 200, y: 160, width: 400, height: 280 },
      rooms: [{ id: 'rm-b1', name: 'غرفة الاتصالات', x: 240, y: 200, width: 140, height: 110 }],
      elements: [
        { id: 'sw-ext-b', type: 'switch', name: 'SW-B1', x: 300, y: 250, ports: 24 },
      ],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [],
    };

    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [subA, subB],
      sites: [floorA, floorB],
      activeSubFacilityId: subA.id,
      activeSiteId: floorA.id,
    });

    // 1. Connect SW-A1 (Building A) to SW-B1 (Building B) -> auto-computes 50m distance, ~53° NE direction, and exterior anchor STRICTLY outside [200..600] x [160..440]!
    usePlannerStore.getState().autoConnectCable('sw-ext-a', 'sw-ext-b');
    const siteAAfter = usePlannerStore.getState().sites.find((s) => s.id === floorA.id)!;
    expect(siteAAfter.cables).toHaveLength(1);
    const link = siteAAfter.cables[0];
    expect(link.interBuildingMeters).toBe(50);
    expect(link.interBuildingDirectionDeg).toBe(53);
    expect(link.exteriorEntryPoint).toBeDefined();

    const anchor1 = resolveCableAnchor(
      link,
      siteAAfter.elements,
      siteAAfter,
      usePlannerStore.getState().sites,
      usePlannerStore.getState().subFacilities
    )!;
    expect(anchor1.isCrossBuilding).toBe(true);
    expect(anchor1.isExteriorAnchor).toBe(true);
    expect(anchor1.interBuildingMeters).toBe(50);
    expect(anchor1.interBuildingDirectionDeg).toBe(53);
    expect(anchor1.interBuildingDirectionLabelAr).toBe('شمال شرق');
    expect(anchor1.interBuildingDirectionArrow).toBe('↗');
    // Strictly outside Building A's footprint ([200..600] x [160..440])!
    const outsideNE =
      anchor1.sourceAnchorPoint.x < 200 ||
      anchor1.sourceAnchorPoint.x > 600 ||
      anchor1.sourceAnchorPoint.y < 160 ||
      anchor1.sourceAnchorPoint.y > 440;
    expect(outsideNE).toBe(true);
    expect(anchor1.sourceAnchorPoint.x).toBeGreaterThan(600);
    expect(anchor1.sourceAnchorPoint.y).toBeLessThan(300);

    // 2. Changing compass direction to North (0°) moves the exterior point strictly above the North wall (y < 160)!
    usePlannerStore.getState().updateCableMeta(link.id, {
      interBuildingDirectionDeg: 0,
      interBuildingMeters: 72,
    });
    const siteANorth = usePlannerStore.getState().sites.find((s) => s.id === floorA.id)!;
    const anchorNorth = resolveCableAnchor(
      siteANorth.cables[0],
      siteANorth.elements,
      siteANorth,
      usePlannerStore.getState().sites,
      usePlannerStore.getState().subFacilities
    )!;
    expect(anchorNorth.interBuildingDirectionDeg).toBe(0);
    expect(anchorNorth.interBuildingDirectionLabelAr).toBe('شمال');
    expect(anchorNorth.interBuildingDirectionArrow).toBe('↑');
    expect(anchorNorth.interBuildingMeters).toBe(72);
    expect(anchorNorth.sourceAnchorPoint.y).toBeLessThan(160);

    // 3. Attempting to drag exteriorEntryPoint INSIDE the building automatically pushes it strictly outside & updates bearing!
    usePlannerStore.getState().updateCableMeta(link.id, {
      exteriorEntryPoint: { x: 390, y: 380 }, // inside building, south of center (400, 300)
    });
    const siteASouth = usePlannerStore.getState().sites.find((s) => s.id === floorA.id)!;
    const updatedCable = siteASouth.cables[0];
    expect(updatedCable.exteriorEntryPoint!.y).toBeGreaterThanOrEqual(440 + 36);
    expect(updatedCable.interBuildingDirectionDeg).toBeGreaterThanOrEqual(170);
    expect(updatedCable.interBuildingDirectionDeg).toBeLessThanOrEqual(200);
  });

  it('builds rooms with smart door placement, adjusts door wall/offset/width/swing, projects pointer drags across walls, and renders in 2.5D', () => {
    const corridor: FloorRoom = {
      id: 'rm-corridor-1',
      name: 'الممر الرئيسي',
      x: 100,
      y: 300,
      width: 600,
      height: 80,
      zoneKind: 'corridor',
    };

    // 1. Smart door side automatically faces the adjacent corridor
    expect(
      resolveSmartRoomDoorSide({ x: 140, y: 120, width: 200, height: 180 }, [corridor], 'auto')
    ).toBe('bottom');
    expect(
      resolveSmartRoomDoorSide({ x: 140, y: 380, width: 200, height: 180 }, [corridor], 'auto')
    ).toBe('top');
    expect(
      resolveSmartRoomDoorSide({ x: 140, y: 120, width: 200, height: 180 }, [corridor], 'right')
    ).toBe('right');
    expect(
      resolveSmartRoomDoorSide({ x: 140, y: 120, width: 200, height: 180 }, [corridor], 'none')
    ).toBeNull();

    // 2. Room door geometry computes wall opening, clamped corner bounds, and single/double swing arcs
    const baseDoor = createDefaultRoomDoor('bottom', 0.5, 'single');
    const geom = computeRoomDoorGeometry({ width: 200, height: 160, door: baseDoor }, 25)!;
    expect(geom.openingStart.y).toBe(160);
    expect(geom.openingEnd.y).toBe(160);
    expect(geom.center).toEqual({ x: 100, y: 160 });
    expect(geom.widthPx).toBeCloseTo(22.5, 1);
    expect(geom.arcs).toHaveLength(1);
    expect(geom.arcs[0].leafEnd.y).toBeLessThan(160); // inward swing goes inside the room (y < 160)

    const doubleGeom = computeRoomDoorGeometry(
      { width: 200, height: 160, door: { ...baseDoor, kind: 'double', widthMeters: 1.6, swing: 'outward' } },
      25
    )!;
    expect(doubleGeom.arcs).toHaveLength(2);
    expect(doubleGeom.arcs[0].leafEnd.y).toBeGreaterThan(160); // outward swing goes outside (y > 160)

    // 3. Dragging the door opening onto another wall snaps cleanly to that wall with accurate offsetRatio
    const draggedRight = projectPointerToRoomWallDoor(
      { width: 200, height: 160 },
      { x: 196, y: 40 },
      baseDoor,
      25
    );
    expect(draggedRight.side).toBe('right');
    expect(draggedRight.offsetRatio).toBeCloseTo(0.25, 2);

    const draggedTop = projectPointerToRoomWallDoor(
      { width: 200, height: 160 },
      { x: 150, y: 4 },
      draggedRight,
      25
    );
    expect(draggedTop.side).toBe('top');
    expect(draggedTop.offsetRatio).toBeCloseTo(0.75, 2);

    // 4. Store addRoom + updateRoom persist door edits and 2.5D Isometric renders the integrated door
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-door-test',
      subFacilityId: 'sub-door-1',
      floorNumber: 1,
      floorplanUrl: null,
      rooms: [corridor],
      elements: [],
      cables: [],
      walls: [],
      desks: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-door-1', name: 'مبنى الأبواب', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-door-1',
      activeSiteId: floor.id,
    });

    const roomId = usePlannerStore.getState().addRoom({
      name: 'غرفة المدير',
      x: 150,
      y: 120,
      width: 200,
      height: 180,
      door: createDefaultRoomDoor('bottom', 0.5, 'single'),
    });
    usePlannerStore.getState().updateRoom(roomId, {
      door: { side: 'left', offsetRatio: 0.3, widthMeters: 1.2, swing: 'outward', hinge: 'end', kind: 'single' },
    });

    const updatedSite = usePlannerStore.getState().sites.find((s) => s.id === floor.id)!;
    const savedRoom = updatedSite.rooms.find((r) => r.id === roomId)!;
    expect(savedRoom.door).toEqual({
      side: 'left',
      offsetRatio: 0.3,
      widthMeters: 1.2,
      swing: 'outward',
      hinge: 'end',
      kind: 'single',
    });

    const isoScene = buildIsometricBuildingScene([updatedSite], {
      allSites: [updatedSite],
      rotationDeg: 0,
    });
    expect(
      isoScene.floors[0].buildingSymbols.some(
        (sym) => sym.symbol.id === `room-door-${roomId}` && sym.symbol.symbolType === 'door_single'
      )
    ).toBe(true);
  });

  it('deletes an accidentally added floor cleanly via deleteSite or reducing floorsCount in updateFacility, re-indexing floors and cleaning dangling links', () => {
    const sub: SubFacility = {
      id: 'sub-del-fl',
      name: 'المبنى الرئيسي',
      code: 'B1',
      floorsCount: 2,
    };
    const fl1: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-del-1',
      subFacilityId: sub.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      siteCode: 'B1-F1',
      floorplanUrl: null,
      elements: [{ id: 'sw-f1', type: 'switch', name: 'SW-F1', x: 200, y: 200, ports: 24 }],
      cables: [],
    };
    const fl2: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-del-2',
      subFacilityId: sub.id,
      floorNumber: 2,
      name: 'الدور الأول',
      siteCode: 'B1-F2',
      floorplanUrl: null,
      elements: [{ id: 'sw-f2', type: 'switch', name: 'SW-F2', x: 200, y: 200, ports: 24 }],
      cables: [],
    };
    const fl3: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-del-3',
      subFacilityId: sub.id,
      floorNumber: 3,
      name: 'الدور الثاني',
      siteCode: 'B1-F3',
      floorplanUrl: null,
      elements: [
        {
          id: 'sw-f3',
          type: 'switch',
          name: 'SW-F3',
          x: 200,
          y: 200,
          ports: 24,
          connectedSwitchId: 'sw-f2',
          connectedSwitchIds: ['sw-f2'],
        },
      ],
      cables: [
        {
          id: 'cab-f2-f3',
          sourceSwitchId: 'sw-f2',
          targetElementId: 'sw-f3',
          waypoints: [],
          cableType: 'Cat6A',
        },
      ],
    };

    usePlannerStore.setState({
      facility: { ...defaultDemoFacility, facilitiesCount: 1, totalFloors: 3 },
      subFacilities: [{ ...sub, floorsCount: 3 }],
      sites: [fl1, fl2, fl3],
      activeSubFacilityId: sub.id,
      activeSiteId: fl2.id,
    });

    // 1. Delete middle floor (fl2) via deleteSite -> re-indexes fl3 to floorNumber=2 & cleans dangling cable on fl3!
    const deletedMiddle = usePlannerStore.getState().deleteSite(fl2.id);
    expect(deletedMiddle).toBe(true);
    let st = usePlannerStore.getState();
    expect(st.sites.map((s) => `${s.id}:${s.floorNumber}`)).toEqual(['fl-del-1:1', 'fl-del-3:2']);
    expect(st.subFacilities[0].floorsCount).toBe(2);
    expect(st.facility.totalFloors).toBe(2);
    expect(st.activeSiteId).toBe(fl1.id);
    const updatedFl3 = st.sites.find((s) => s.id === fl3.id)!;
    expect(updatedFl3.cables).toHaveLength(0);
    expect(updatedFl3.elements[0].connectedSwitchId).toBeUndefined();
    expect(updatedFl3.elements[0].connectedSwitchIds).toEqual([]);

    // 2. Add an accidental floor via addSite, then reduce floorsCount from 3 -> 1 via updateFacility
    usePlannerStore.getState().addSite('دور مضاف بالخطأ', 'B1-ERR', false);
    expect(usePlannerStore.getState().sites).toHaveLength(3);

    usePlannerStore.getState().updateFacility(
      { facilityName: 'المبنى بعد تقليل الأدوار' },
      [{ id: sub.id, name: sub.name, code: sub.code, floorsCount: 1 }]
    );
    st = usePlannerStore.getState();
    expect(st.sites).toHaveLength(1);
    expect(st.sites[0].id).toBe(fl1.id);
    expect(st.subFacilities[0].floorsCount).toBe(1);
    expect(st.facility.totalFloors).toBe(1);

    // 3. Cannot delete the sole remaining floor in the building
    expect(usePlannerStore.getState().deleteSite(fl1.id)).toBe(false);
    expect(usePlannerStore.getState().sites).toHaveLength(1);
  });

  it('supports multiple staircase types and paths (straight, L, U, stairwell, spiral), multi-floor climb span, directions, and 2.5D/3D projection', () => {
    // 1. All 8 architectural stair shapes are registered in presets & recognized by helper
    expect(STAIR_TYPE_OPTIONS_AR.map((o) => o.symbolType)).toEqual([
      'staircase',
      'staircase_l',
      'staircase_u',
      'staircase_three_flight',
      'staircase_winder_u',
      'staircase_curved',
      'stairwell',
      'spiral_staircase',
    ]);
    for (const opt of STAIR_TYPE_OPTIONS_AR) {
      expect(isStairSymbolType(opt.symbolType)).toBe(true);
      expect(BUILDING_SYMBOL_PRESETS.some((p) => p.symbolType === opt.symbolType)).toBe(true);
    }
    expect(formatStairSpanBadge(3, 'up')).toBe('↑ 3 طوابق');
    expect(formatStairClimbTargetSummary(1, 3, 'up')).toContain('3 طوابق');

    // 2. Adding a stairwell on floor 1 of a 4-floor building auto-sets hasStairwellWalls=true & climbs 3 floors
    const sub: SubFacility = { id: 'sub-st', name: 'برج المكاتب', code: 'B1', floorsCount: 4 };
    const floors: SiteFloorPlan[] = [1, 2, 3, 4].map((n) => ({
      ...createDemoSite(),
      id: `fl-st-${n}`,
      subFacilityId: sub.id,
      floorNumber: n,
      name: `دور ${n}`,
      siteCode: `B1-F${n}`,
      floorplanUrl: null,
      buildingSymbols: [],
      rooms: [],
      elements: [],
      cables: [],
      walls: [],
      desks: [],
    }));
    usePlannerStore.setState({
      facility: { ...defaultDemoFacility, facilitiesCount: 1, totalFloors: 4 },
      subFacilities: [sub],
      sites: floors,
      activeSubFacilityId: sub.id,
      activeSiteId: floors[0].id,
    });

    const swId = usePlannerStore.getState().addBuildingSymbol('stairwell', 300, 260);
    const lId = usePlannerStore.getState().addBuildingSymbol('staircase_l', 460, 260);
    const uId = usePlannerStore.getState().addBuildingSymbol('staircase_u', 620, 260);

    let fl1 = usePlannerStore.getState().sites[0];
    const addedWell = fl1.buildingSymbols!.find((s) => s.id === swId)!;
    expect(addedWell.hasStairwellWalls).toBe(true);
    expect(addedWell.stairFloorsSpan).toBe(3);

    // Update L-stair to 2 floors, ccw turn, diagonal 45°, both directions
    usePlannerStore.getState().updateBuildingSymbol(lId, {
      stairFloorsSpan: 2,
      stairTurnDirection: 'ccw',
      stairTravelDirection: 'both',
      rotationDeg: 45,
    });
    usePlannerStore.getState().updateBuildingSymbol(uId, {
      stairFloorsSpan: 1,
      stairTurnDirection: 'cw',
      rotationDeg: 180,
    });

    fl1 = usePlannerStore.getState().sites[0];

    // 3. 2.5D Isometric builds real 3D prisms for stairwell (3 floors) higher than U-stair (1 floor) & L-stair (2 floors)!
    const iso = buildIsometricBuildingScene([fl1], { allSites: [fl1], rotationDeg: 0 });
    const isoWell = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === swId)!;
    const isoL = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === lId)!;
    const isoU = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === uId)!;

    expect(isoWell.prisms.length).toBeGreaterThan(isoU.prisms.length);
    expect(isoL.prisms.length).toBeGreaterThanOrEqual(18); // 2 stories * (4 + 1 + 4) steps/landings
    // Multi-floor stairwell label sits higher (smaller screen Y) than 1-floor U-stair
    expect(isoWell.labelPoint.y).toBeLessThan(isoU.labelPoint.y);
  });

  it('provisions a newly built room with N wall boxes/faceplates avoiding the door, routes conduit cables from switch, exposes library presets, and counts wall back-boxes & patch cords in BOM', () => {
    // 1. All 4 new Wall Box / Faceplate / Patch Cord kits exist in device catalog presets
    const expectedIds = [
      'wallbox-faceplate-single',
      'wallbox-faceplate-dual',
      'faceplate-patchcord-3m',
      'wallbox-conduit-prep',
    ];
    for (const id of expectedIds) {
      expect(DEVICE_CATALOG_PRESETS.some((p) => p.id === id && p.type === 'wallJack')).toBe(true);
    }

    // 2. Wall outlet placement places all outlets inside room perimeter walls while avoiding the door opening
    const testRoom: FloorRoom = {
      id: 'rm-prov-check',
      name: 'مكتب المالية',
      x: 300,
      y: 200,
      width: 240,
      height: 180,
      door: createDefaultRoomDoor('bottom', 0.5, 'single'),
    };
    const placements = computeRoomWallOutletPositions(testRoom, 6, 25);
    expect(placements).toHaveLength(6);
    for (const pl of placements) {
      expect(pl.x).toBeGreaterThanOrEqual(testRoom.x);
      expect(pl.x).toBeLessThanOrEqual(testRoom.x + testRoom.width);
      expect(pl.y).toBeGreaterThanOrEqual(testRoom.y);
      expect(pl.y).toBeLessThanOrEqual(testRoom.y + testRoom.height);
      // Never overlaps bottom doorway center (x=420, y=380)
      if (pl.wallSide === 'bottom') {
        expect(Math.abs(pl.x - (testRoom.x + testRoom.width / 2))).toBeGreaterThan(18);
      }
    }
    const conduitPts = computeRoomOutletConduitPath({ x: 120, y: 120 }, placements[0], testRoom, 0);
    expect(conduitPts.length).toBeGreaterThanOrEqual(1);

    // 3. Atomic store action provisionRoomWithNetworkPoints creates room + 4 dual wall-boxes + 4 conduit cables + BOM items
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-prov-1',
      subFacilityId: 'sub-prov-1',
      floorNumber: 1,
      floorplanUrl: null,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'sw-prov-main', type: 'switch', name: 'SW-MAIN', x: 120, y: 140, ports: 24, isPoe: true, poeBudgetWatts: 370 },
      ],
      cables: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-prov-1', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-prov-1',
      activeSiteId: floor.id,
    });

    const result = usePlannerStore.getState().provisionRoomWithNetworkPoints({
      room: {
        name: 'غرفة العمليات',
        x: 300,
        y: 200,
        width: 240,
        height: 180,
        door: createDefaultRoomDoor('bottom', 0.5, 'single'),
      },
      networkPointsCount: 4,
      outletPresetId: 'wallbox-faceplate-dual',
      sourceSwitchId: 'sw-prov-main',
      cableType: 'Cat6',
      extensionMethod: 'conduit_wall',
      autoRouteCables: true,
    });

    expect(result.createdElementIds).toHaveLength(4);
    expect(result.createdCableIds).toHaveLength(4);

    const updatedSite = usePlannerStore.getState().sites.find((s) => s.id === floor.id)!;
    expect(updatedSite.rooms.some((r) => r.id === result.roomId)).toBe(true);
    const createdJacks = updatedSite.elements.filter((e) => e.roomId === result.roomId);
    expect(createdJacks).toHaveLength(4);
    expect(createdJacks.every((j) => j.jackVariant === 'dual' && j.partNumber === 'WB-FP2-PC6')).toBe(true);
    expect(updatedSite.cables).toHaveLength(4);
    expect(updatedSite.cables.every((c) => c.extensionMethod === 'conduit_wall')).toBe(true);

    // 4. BOM counts wall back-boxes (4), faceplates (4), keystones (8), and patch cords (8)
    const bom = generateBomReport(updatedSite, undefined, undefined, [updatedSite]);
    expect(bom.lineItems.find((i) => i.id === 'bom-wall-backboxes')?.quantity).toBe(4);
    expect(bom.lineItems.find((i) => i.id === 'bom-faceplates')?.quantity).toBe(4);
    expect(bom.lineItems.find((i) => i.id === 'bom-keystones')?.quantity).toBe(8);
    expect(bom.lineItems.find((i) => i.id === 'bom-patch-cords')?.quantity).toBe(8);
  });

  it('snaps doors and windows flush and parallel onto room walls, architectural walls (including diagonal), and building perimeters to create clear passages', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-door-snap',
      subFacilityId: 'sub-door-snap',
      floorNumber: 1,
      floorplanUrl: null,
      rooms: [
        { id: 'rm-snap-1', name: 'غرفة 1', x: 200, y: 150, width: 240, height: 180 },
      ],
      walls: [
        { id: 'w-diag-1', x1: 600, y1: 150, x2: 720, y2: 270 }, // 45° diagonal wall
      ],
      desks: [],
      elements: [],
      cables: [],
      annotations: [],
      buildingSymbols: [],
    };

    // 1. Vertical left room wall (x=200) -> snaps x=200, rotationDeg=90 (parallel to vertical wall, swinging inward)
    const leftSnap = snapDoorOrWindowToNearestWall(floor, { x: 214, y: 240 }, 42, 48);
    expect(leftSnap.snapped).toBe(true);
    expect(leftSnap.x).toBe(200);
    expect(leftSnap.rotationDeg).toBe(90);

    // 2. Vertical right room wall (x=440) -> snaps x=440, rotationDeg=270
    const rightSnap = snapDoorOrWindowToNearestWall(floor, { x: 430, y: 240 }, 42, 48);
    expect(rightSnap.snapped).toBe(true);
    expect(rightSnap.x).toBe(440);
    expect(rightSnap.rotationDeg).toBe(270);

    // 3. Horizontal top room wall (y=150) -> snaps y=150, rotationDeg=180
    const topSnap = snapDoorOrWindowToNearestWall(floor, { x: 320, y: 162 }, 42, 48);
    expect(topSnap.snapped).toBe(true);
    expect(topSnap.y).toBe(150);
    expect(topSnap.rotationDeg).toBe(180);

    // 4. Horizontal bottom room wall (y=330) -> snaps y=330, rotationDeg=0
    const botSnap = snapDoorOrWindowToNearestWall(floor, { x: 320, y: 318 }, 42, 48);
    expect(botSnap.snapped).toBe(true);
    expect(botSnap.y).toBe(330);
    expect(botSnap.rotationDeg).toBe(0);

    // 5. Diagonal architectural wall (45°) -> snaps flush and rotates 45° parallel!
    const diagSnap = snapDoorOrWindowToNearestWall(floor, { x: 660, y: 215 }, 42, 48);
    expect(diagSnap.snapped).toBe(true);
    expect(diagSnap.rotationDeg).toBe(45);

    // 6. Store addBuildingSymbol('door_single', ...) near vertical right wall auto-aligns parallel to the wall!
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-door-snap', name: 'المبنى', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-door-snap',
      activeSiteId: floor.id,
    });
    const doorId = usePlannerStore.getState().addBuildingSymbol('door_single', 432, 240);
    const placed = usePlannerStore
      .getState()
      .sites[0].buildingSymbols!.find((s) => s.id === doorId)!;
    expect(placed.x).toBe(440);
    expect(placed.y).toBe(240);
    expect(placed.rotationDeg).toBe(270);
  });

  it('applies comfortable line spacing to room labels, multi-line pills, and canvas/PDF annotations to prevent vertical text overlap', () => {
    // 1. Line-height normalization defaults & safe clamping
    expect(normalizeTextLineHeight(undefined)).toBe(DEFAULT_LABEL_LINE_HEIGHT);
    expect(normalizeTextLineHeight(0.5)).toBe(1.1);
    expect(normalizeTextLineHeight(4.0)).toBe(2.4);
    expect(normalizeTextLineHeight(1.75)).toBe(1.75);

    // 2. Room label layout expands cleanly with lineHeight and preserves subtitle separation
    const compactRoom = computeRoomLabelLayout({
      roomWidth: 160,
      roomHeight: 150,
      title: 'غرفة التحكم والمراقبة الأمنية الرئيسية',
      subtitle: '4.0×3.8m (15.2m²)',
      fontSize: 13,
      lineHeight: 1.3,
    });
    const airyRoom = computeRoomLabelLayout({
      roomWidth: 160,
      roomHeight: 150,
      title: 'غرفة التحكم والمراقبة الأمنية الرئيسية',
      subtitle: '4.0×3.8m (15.2m²)',
      fontSize: 13,
      lineHeight: 1.9,
    });
    expect(airyRoom.lineHeight).toBe(1.9);
    expect(airyRoom.titleBlockH).toBeGreaterThan(compactRoom.titleBlockH);
    expect(airyRoom.localH).toBeGreaterThan(compactRoom.localH);
    expect(airyRoom.subtitleGap).toBeGreaterThanOrEqual(4);

    // 3. Multi-line pill badges expand vertically with lineHeight
    const singleLinePill = computeTextPillSize('سويتش رئيسي', 10);
    const multiLinePill = computeTextPillSize('سويتش رئيسي\nالدور الأرضي', 10, undefined, 'bold', 42, 16, 1.7);
    expect(multiLinePill.height).toBeGreaterThan(singleLinePill.height);

    // 4. Store annotations initialize with comfortable default lineHeight and support edit + Undo
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-line-height-test',
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-lh', name: 'المبنى', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-lh',
      activeSiteId: floor.id,
      past: [],
      future: [],
    });

    const annId = usePlannerStore.getState().addAnnotation('note', 300, 260);
    const created = usePlannerStore.getState().sites[0].annotations!.find((a) => a.id === annId)!;
    expect(created.lineHeight).toBe(DEFAULT_ANNOTATION_LINE_HEIGHT);

    usePlannerStore.getState().updateAnnotation(annId, { lineHeight: 1.95 }, true);
    expect(
      usePlannerStore.getState().sites[0].annotations!.find((a) => a.id === annId)?.lineHeight
    ).toBe(1.95);

    usePlannerStore.getState().undo();
    expect(
      usePlannerStore.getState().sites[0].annotations!.find((a) => a.id === annId)?.lineHeight
    ).toBe(DEFAULT_ANNOTATION_LINE_HEIGHT);

    // 5. PDF/PNG vector annotation renderer spaces lines by fontSize * lineHeight (never <= fontSize)
    const renderedYs: number[] = [];
    const mockCtx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      textAlign: 'center',
      textBaseline: 'middle',
      direction: 'rtl',
      save() { },
      restore() { },
      translate() { },
      rotate() { },
      beginPath() { },
      moveTo() { },
      lineTo() { },
      quadraticCurveTo() { },
      closePath() { },
      fill() { },
      stroke() { },
      fillRect() { },
      measureText(txt: string) {
        return { width: txt.length * 7 };
      },
      fillText(_txt: string, _x: number, y: number) {
        renderedYs.push(y);
      },
    } as unknown as CanvasRenderingContext2D;

    drawAnnotationVector(mockCtx, {
      id: 'ann-vec-1',
      kind: 'text',
      text: 'السطر الأول من الملاحظة\nالسطر الثاني من الملاحظة',
      x: 200,
      y: 200,
      width: 240,
      height: 110,
      fontSize: 14,
      lineHeight: 1.8,
    });
    expect(renderedYs).toHaveLength(2);
    expect(renderedYs[1] - renderedYs[0]).toBeCloseTo(14 * 1.8, 2);
  });

  it('supports Ctrl/Cmd multi-selection across elements, rooms, symbols, annotations, and walls with group move, align, duplicate, bulk delete, and 1-step Undo', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-multiselect-test',
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-ms', name: 'المبنى', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-ms',
      activeSiteId: floor.id,
      past: [],
      future: [],
    });

    const swId = usePlannerStore.getState().addElement('switch', 180, 140);
    const apId = usePlannerStore.getState().addElement('wifiAp', 340, 220);
    const annId = usePlannerStore.getState().addAnnotation('text', 500, 180);
    const symId = usePlannerStore.getState().addBuildingSymbol('hvac_unit', 620, 260);
    usePlannerStore.getState().addWall(120, 320, 280, 320);
    const wallId = usePlannerStore.getState().sites[0].walls[0].id;

    // 1. Select first item normally, then Ctrl/Cmd-toggle multiple items of same & different kinds
    usePlannerStore.getState().setSelectedElement(swId);
    usePlannerStore.getState().toggleItemSelection('element', apId);
    usePlannerStore.getState().toggleItemSelection('annotation', annId);
    usePlannerStore.getState().toggleItemSelection('buildingSymbol', symId);
    usePlannerStore.getState().toggleItemSelection('wall', wallId);

    let sel = getSelectionSets(usePlannerStore.getState());
    expect(sel.elementIds).toEqual([swId, apId]);
    expect(sel.annotationIds).toEqual([annId]);
    expect(sel.buildingSymbolIds).toEqual([symId]);
    expect(sel.wallIds).toEqual([wallId]);
    expect(sel.totalCount).toBe(5);

    // 2. Toggle one item off without losing the remaining 4 selected items
    usePlannerStore.getState().toggleItemSelection('wall', wallId);
    sel = getSelectionSets(usePlannerStore.getState());
    expect(sel.wallIds).toEqual([]);
    expect(sel.totalCount).toBe(4);

    // 3. Move all 4 selected items together (+40, +25) and verify 1-step Undo restores all of them
    usePlannerStore.getState().moveSelectedItems(40, 25, true);
    let active = usePlannerStore.getState().sites[0];
    expect(active.elements.find((e) => e.id === swId)).toMatchObject({ x: 220, y: 165 });
    expect(active.elements.find((e) => e.id === apId)).toMatchObject({ x: 380, y: 245 });
    expect(active.annotations?.find((a) => a.id === annId)).toMatchObject({ x: 540, y: 205 });
    expect(active.buildingSymbols?.find((b) => b.id === symId)).toMatchObject({ x: 660, y: 285 });

    usePlannerStore.getState().undo();
    active = usePlannerStore.getState().sites[0];
    expect(active.elements.find((e) => e.id === swId)).toMatchObject({ x: 180, y: 140 });
    expect(active.elements.find((e) => e.id === apId)).toMatchObject({ x: 340, y: 220 });
    expect(active.annotations?.find((a) => a.id === annId)).toMatchObject({ x: 500, y: 180 });

    // 4. Re-select 2 elements + 1 annotation, align horizontally (centerY), duplicate, then bulk delete!
    usePlannerStore.getState().setSelectedElement(swId);
    usePlannerStore.getState().toggleItemSelection('element', apId);
    usePlannerStore.getState().toggleItemSelection('annotation', annId);
    usePlannerStore.getState().alignSelectedItems('centerY');
    active = usePlannerStore.getState().sites[0];
    const alignedY = active.elements.find((e) => e.id === swId)!.y;
    expect(active.elements.find((e) => e.id === apId)!.y).toBe(alignedY);
    expect(active.annotations?.find((a) => a.id === annId)!.y).toBe(alignedY);

    // Duplicate all 3 selected items -> count grows from 2 elements / 1 annotation to 4 elements / 2 annotations
    usePlannerStore.getState().duplicateSelectedItems();
    active = usePlannerStore.getState().sites[0];
    expect(active.elements).toHaveLength(4);
    expect(active.annotations).toHaveLength(2);
    expect(getSelectionSets(usePlannerStore.getState()).totalCount).toBe(3);

    // Bulk delete removes all 3 newly selected clones in ONE atomic Undo step!
    usePlannerStore.getState().deleteSelected();
    active = usePlannerStore.getState().sites[0];
    expect(active.elements).toHaveLength(2);
    expect(active.annotations).toHaveLength(1);
    expect(getSelectionSets(usePlannerStore.getState()).totalCount).toBe(0);

    // Clear selection helper works cleanly
    usePlannerStore.getState().setSelectedElement(swId);
    usePlannerStore.getState().toggleItemSelection('buildingSymbol', symId);
    usePlannerStore.getState().clearSelection();
    expect(getSelectionSets(usePlannerStore.getState()).totalCount).toBe(0);
  });

  it('pins multi-story floor slabs strictly floor-over-floor, renders corridors as flat floor with zero raised walls, and aligns handles strictly onto merged polygon shapes', () => {
    const sharedFp = {
      x: 200,
      y: 160,
      width: 500,
      height: 360,
      name: 'مسطح البناء',
    };
    const floor1: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-pin-1',
      subFacilityId: 'sub-pin',
      floorNumber: 1,
      name: 'الدور الأرضي',
      buildingFootprint: sharedFp,
      rooms: [
        { id: 'rm-office', name: 'مكتب 1', x: 210, y: 170, width: 200, height: 150 },
        { id: 'rm-hall', name: 'الممر الرئيسي', x: 210, y: 330, width: 460, height: 80, zoneKind: 'corridor' },
      ],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    const floor2: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-pin-2',
      subFacilityId: 'sub-pin',
      floorNumber: 2,
      name: 'الدور الأول',
      buildingFootprint: { ...sharedFp },
      // Even with a smaller single room on Floor 2, Floor 2's slab stays pinned directly over Floor 1!
      rooms: [{ id: 'rm-f2', name: 'قاعة الدور الثاني', x: 220, y: 180, width: 180, height: 140 }],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };

    // 1. Multi-story 2.5D Isometric stacks Floor 2 slab strictly directly above Floor 1 slab (identical X coords!)
    const iso = buildIsometricBuildingScene([floor1, floor2], { wallHeight: 34 });
    expect(iso.floors).toHaveLength(2);
    const f1SlabTop = iso.floors[0].slabTop;
    const f2SlabTop = iso.floors[1].slabTop;
    expect(f1SlabTop).toHaveLength(f2SlabTop.length);
    for (let i = 0; i < f1SlabTop.length; i += 1) {
      expect(f2SlabTop[i].x).toBeCloseTo(f1SlabTop[i].x, 2);
      expect(f2SlabTop[i].y).toBeLessThan(f1SlabTop[i].y);
    }

    // 2. Corridors render strictly as flat floor with ZERO protruding/raised walls, while normal rooms have walls!
    const isoCorridor = iso.floors[0].rooms.find((r) => r.room.id === 'rm-hall')!;
    const isoOffice = iso.floors[0].rooms.find((r) => r.room.id === 'rm-office')!;
    expect(isoCorridor.wallQuads).toHaveLength(0);
    expect(isoOffice.wallQuads.length).toBeGreaterThanOrEqual(4);

    // 3. Moving building via store keeps ALL sibling floors of the building locked together
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-pin', name: 'المبنى', code: 'B1', floorsCount: 2 }],
      sites: [floor1, floor2],
      activeSubFacilityId: 'sub-pin',
      activeSiteId: floor1.id,
      past: [],
      future: [],
    });
    usePlannerStore.getState().moveEntireBuilding(40, 20, true);
    const movedSites = usePlannerStore.getState().sites;
    expect(movedSites[0].buildingFootprint?.x).toBe(240);
    expect(movedSites[1].buildingFootprint?.x).toBe(240);
    expect(movedSites[0].buildingFootprint?.y).toBe(180);
    expect(movedSites[1].buildingFootprint?.y).toBe(180);

    // 4. Merged L-shaped room handles sit strictly ON the merged polygon perimeter (ZERO floating corner handle in empty top-right notch!)
    const lRoom = {
      id: 'rm-l-merged',
      name: 'ممر L مدمج',
      x: 100,
      y: 100,
      width: 300,
      height: 220,
      outlinePoints: [
        { x: 0, y: 0 },
        { x: 140, y: 0 },
        { x: 140, y: 120 },
        { x: 300, y: 120 },
        { x: 300, y: 220 },
        { x: 0, y: 220 },
      ],
    };
    const polyHandles = getPolygonRoomHandles(lRoom);
    const vertexHandles = polyHandles.filter((h) => h.kind === 'vertex');
    const edgeHandles = polyHandles.filter((h) => h.kind === 'edge');
    expect(vertexHandles).toHaveLength(6);
    expect(edgeHandles).toHaveLength(6);
    // Empty outer bounding-box top-right corner (400, 100) MUST NOT have any floating handle!
    expect(
      polyHandles.some((h) => Math.abs(h.x - 400) < 1 && Math.abs(h.y - 100) < 1)
    ).toBe(false);
    // Inner notch corner (240, 220) MUST have a vertex handle!
    expect(
      vertexHandles.some((h) => Math.abs(h.x - 240) < 1 && Math.abs(h.y - 220) < 1)
    ).toBe(true);

    // 5. Dragging an edge segment slides that exact wall cleanly & dragging inner notch vertex commits 1-step Undo!
    const afterEdgeDrag = computePolygonEdgeDrag(lRoom, 2, { x: 240, y: 190 }); // Horizontal shelf edge y: 220 -> 190
    expect(afterEdgeDrag.outlinePoints[2].y).toBe(90);
    expect(afterEdgeDrag.outlinePoints[3].y).toBe(90);

    const afterNotchMove = computePolygonVertexDrag(lRoom, 2, { x: 270, y: 200 });
    expect(afterNotchMove.width).toBe(300);
    expect(afterNotchMove.height).toBe(220);
    expect(afterNotchMove.outlinePoints[2]).toEqual({ x: 170, y: 100 });

    // commitRoomGeometry records Undo even when outer width/height stayed identical and only outlinePoints changed
    usePlannerStore.setState({
      sites: [{ ...floor1, rooms: [lRoom] }],
      activeSiteId: floor1.id,
      past: [],
      future: [],
    });
    usePlannerStore.getState().commitRoomGeometry(
      lRoom.id,
      { x: lRoom.x, y: lRoom.y, width: lRoom.width, height: lRoom.height, outlinePoints: lRoom.outlinePoints },
      afterNotchMove
    );
    expect(usePlannerStore.getState().sites[0].rooms[0].outlinePoints?.[2]).toEqual({ x: 170, y: 100 });
    usePlannerStore.getState().undo();
    expect(usePlannerStore.getState().sites[0].rooms[0].outlinePoints?.[2]).toEqual({ x: 140, y: 120 });
  });

  it('supports shrinking rooms, corridors, and footprints down to 1m minimum, matches drawn corridor area, and strictly pins manually entered dimensions', () => {
    // 1. Building footprint allows exact shrinking down to 1m x 1m (25x25px at 25 px/m) and pins autoFitToBounds=false
    const tinyFp = createDefaultBuildingFootprint(1, 1, 25);
    expect(tinyFp.width).toBe(25);
    expect(tinyFp.height).toBe(25);
    expect(tinyFp.autoFitToBounds).toBe(false);

    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-1m-pin-test',
      pixelsPerMeter: 25,
      buildingFootprint: createDefaultBuildingFootprint(12, 8, 25), // exact 300x200px manual footprint
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-1m', name: 'المبنى', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-1m',
      activeSiteId: floor.id,
      past: [],
      future: [],
    });

    // 2. Adding a narrow 1.2m x 6.0m corridor (30x150px) preserves its exact drawn area AND leaves manual footprint strictly pinned!
    const corrId = usePlannerStore.getState().addRoom({
      name: 'ممر 1.2م',
      x: 420,
      y: 260,
      width: 30,
      height: 150,
      zoneKind: 'corridor',
    });
    let current = usePlannerStore.getState().sites[0];
    const corr = current.rooms.find((r) => r.id === corrId)!;
    expect(corr.width).toBe(30);
    expect(corr.height).toBe(150);
    expect(current.buildingFootprint?.width).toBe(300);
    expect(current.buildingFootprint?.height).toBe(200);

    // 3. Resizing down to exact 1m (25px) via computeResizedBox and locking manually entered room dimensions
    const shrunk = computeResizedBox(
      { x: corr.x, y: corr.y, width: corr.width, height: corr.height },
      'e',
      { x: corr.x + 10, y: corr.y + 75 },
      25,
      25
    );
    expect(shrunk.width).toBe(25); // exact 1.0m minimum!

    usePlannerStore.getState().updateRoom(corrId, { width: 25, height: 25, dimensionsLocked: true }, true);
    current = usePlannerStore.getState().sites[0];
    const pinnedCorr = current.rooms.find((r) => r.id === corrId)!;
    expect(pinnedCorr.width).toBe(25);
    expect(pinnedCorr.height).toBe(25);
    expect(pinnedCorr.dimensionsLocked).toBe(true);
  });

  it('supports printing the Entity Map (خريطة الكيان) as a standalone scope or embedded page and renders buildings, exterior props, and inter-building links onto Canvas', () => {
    // 1. Scope catalog exposes entityMap cleanly
    const entityMapOpt = BLUEPRINT_PRINT_SCOPE_OPTIONS.find((o) => o.id === 'entityMap');
    expect(entityMapOpt).toBeDefined();
    expect(entityMapOpt?.labelAr).toContain('خريطة الكيان');

    // 2. Store printJobConfig accepts entityMap scope and includeEntityMap attachment
    usePlannerStore.getState().setPrintModalOpen(true, {
      scope: 'entityMap',
      includeEntityMap: true,
    });
    expect(usePlannerStore.getState().isPrintModalOpen).toBe(true);
    expect(usePlannerStore.getState().printJobConfig.scope).toBe('entityMap');
    expect(usePlannerStore.getState().printJobConfig.includeEntityMap).toBe(true);
    usePlannerStore.getState().setPrintModalOpen(false);

    // 3. sortAndFilterBlueprints handles scope === 'entityMap' cleanly
    const subA: SubFacility = {
      id: 'sub-em-a',
      name: 'المبنى الرئيسي',
      code: 'HQ',
      floorsCount: 2,
      mapX: 420,
      mapY: 360,
      exteriorWidthM: 28,
      exteriorDepthM: 18,
    };
    const subB: SubFacility = {
      id: 'sub-em-b',
      name: 'مبنى العيادات',
      code: 'CL',
      floorsCount: 1,
      mapX: 980,
      mapY: 420,
      exteriorWidthM: 22,
      exteriorDepthM: 14,
    };
    const floorA: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-em-a',
      subFacilityId: subA.id,
      floorNumber: 1,
      elements: [
        { id: 'el-em-sw1', type: 'fiber', name: 'ODF-HQ', x: 300, y: 260 },
      ],
      cables: [
        {
          id: 'cab-em-1',
          sourceSwitchId: 'el-em-sw1',
          targetElementId: 'el-em-sw2',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 85,
          waypoints: [],
        },
      ],
    };
    const floorB: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-em-b',
      subFacilityId: subB.id,
      floorNumber: 1,
      elements: [
        { id: 'el-em-sw2', type: 'switch', name: 'SW-CL', x: 340, y: 260, ports: 24 },
      ],
      cables: [],
    };
    const facilityWithExterior: FacilityProfile = {
      ...defaultDemoFacility,
      facilityName: 'مجمع الكيان الطبي',
      siteCode: 'MED-01',
      exteriorSitePlan: {
        pixelsPerMeter: 5,
        elements: [
          { id: 'ext-p', kind: 'perimeter', name: 'سور الكيان', x: 60, y: 60, width: 1280, height: 700 },
          { id: 'ext-r', kind: 'road', name: 'طريق رئيسي', x: 100, y: 600, width: 1200, height: 60 },
          { id: 'ext-pk', kind: 'parking', name: 'مواقف الموظفين', x: 140, y: 480, width: 180, height: 80 },
          { id: 'ext-g', kind: 'green_zone', name: 'ساحة خضراء', x: 650, y: 180, width: 140, height: 90 },
          { id: 'ext-gt', kind: 'gate', name: 'البوابة الشمالية', x: 660, y: 50, width: 80, height: 24 },
          { id: 'ext-mh', kind: 'manhole', name: 'MH-01', x: 700, y: 410, width: 26, height: 26 },
        ],
      },
    };

    expect(
      sortAndFilterBlueprints({
        sites: [floorA, floorB],
        subFacilities: [subA, subB],
        activeSiteId: floorA.id,
        scope: 'entityMap',
      })
    ).toEqual([]);

    // 4. drawEntityMapIntoBox renders buildings, exterior site plan, compass, and fiber links without throwing
    const drawnTexts: string[] = [];
    let curveCount = 0;
    const mockCtx = {
      save: () => { },
      restore: () => { },
      beginPath: () => { },
      closePath: () => { },
      rect: () => { },
      clip: () => { },
      fillRect: () => { },
      strokeRect: () => { },
      translate: () => { },
      scale: () => { },
      rotate: () => { },
      moveTo: () => { },
      lineTo: () => { },
      quadraticCurveTo: () => {
        curveCount += 1;
      },
      arc: () => { },
      fill: () => { },
      stroke: () => { },
      setLineDash: () => { },
      drawImage: () => { },
      measureText: (txt: string) => ({ width: txt.length * 7 }),
      fillText: (txt: string) => {
        drawnTexts.push(txt);
      },
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      globalAlpha: 1,
      font: '12px Arial',
      direction: 'rtl',
      textAlign: 'center',
    } as unknown as CanvasRenderingContext2D;

    drawEntityMapIntoBox(
      mockCtx,
      {
        facility: facilityWithExterior,
        subFacilities: [subA, subB],
        sites: [floorA, floorB],
        showCableLengths: true,
      },
      { x: 0, y: 0, w: 2100, h: 1220 }
    );

    expect(curveCount).toBeGreaterThanOrEqual(2); // halo + primary curve for inter-building link
    expect(drawnTexts.some((t) => t.includes('المبنى الرئيسي') && t.includes('HQ'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('مبنى العيادات') && t.includes('CL'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('طريق رئيسي'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('MH-01'))).toBe(true);
    expect(drawnTexts.some((t) => t === 'N')).toBe(true);
  });

  it('generates Fiber Extensions & Connected Destinations, Switch-to-Switch Links, and Per-Room Network Points/Meters reports with RTL Excel and CSV exports', () => {
    const subHQ: SubFacility = {
      id: 'sub-rpt-hq',
      name: 'المبنى الإداري الرئيسي',
      code: 'HQ',
      floorsCount: 1,
    };
    const subClinic: SubFacility = {
      id: 'sub-rpt-cl',
      name: 'مبنى العيادات الخارجية',
      code: 'CL',
      floorsCount: 1,
    };

    const floorHQ: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-rpt-hq1',
      subFacilityId: subHQ.id,
      floorNumber: 1,
      name: 'الدور الأرضي - الإدارة',
      siteCode: 'HQ-F1',
      pixelsPerMeter: 25,
      rooms: [
        { id: 'rm-hq-srv', name: 'غرفة السيرفرات', x: 100, y: 100, width: 200, height: 150 },
        { id: 'rm-hq-off', name: 'مكتب المحاسبة', x: 320, y: 100, width: 250, height: 150 },
      ],
      elements: [
        { id: 'sw-hq-core', type: 'switch', name: 'SW-CORE-01', x: 150, y: 150, ports: 48, roomId: 'rm-hq-srv' },
        { id: 'sw-hq-acc', type: 'switch', name: 'SW-ACC-01', x: 360, y: 140, ports: 24, roomId: 'rm-hq-off' },
        { id: 'wj-hq-1', type: 'wallJack', name: 'WJ-01', x: 420, y: 150, jackVariant: 'dual', roomId: 'rm-hq-off' },
        { id: 'wj-hq-2', type: 'wallJack', name: 'WJ-02', x: 480, y: 150, jackVariant: 'single', roomId: 'rm-hq-off' },
        { id: 'ap-hq-1', type: 'wifiAp', name: 'AP-ACC-01', x: 450, y: 200, roomId: 'rm-hq-off' },
        { id: 'pc-hq-1', type: 'computer', name: 'PC-ACC-01', x: 520, y: 180, roomId: 'rm-hq-off' },
      ],
      cables: [
        // Switch-to-Switch fiber link within HQ
        {
          id: 'cab-sw-sw-intra',
          sourceSwitchId: 'sw-hq-core',
          targetElementId: 'sw-hq-acc',
          cableType: 'MMF_OM4',
          extensionMethod: 'indoor_tray',
          waypoints: [],
        },
        // Copper cables into مكتب المحاسبة
        {
          id: 'cab-wj-1',
          sourceSwitchId: 'sw-hq-acc',
          targetElementId: 'wj-hq-1',
          cableType: 'Cat6',
          extensionMethod: 'conduit_wall',
          waypoints: [],
        },
        {
          id: 'cab-ap-1',
          sourceSwitchId: 'sw-hq-acc',
          targetElementId: 'ap-hq-1',
          cableType: 'Cat6A',
          extensionMethod: 'indoor_tray',
          waypoints: [],
        },
      ],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };

    const floorClinic: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-rpt-cl1',
      subFacilityId: subClinic.id,
      floorNumber: 1,
      name: 'الدور الأرضي - العيادات',
      siteCode: 'CL-F1',
      pixelsPerMeter: 25,
      rooms: [
        { id: 'rm-cl-net', name: 'غرفة اتصالات العيادات', x: 100, y: 100, width: 200, height: 150 },
        { id: 'rm-cl-1', name: 'عيادة الباطنية', x: 320, y: 100, width: 220, height: 150 },
      ],
      elements: [
        { id: 'sw-cl-1', type: 'switch', name: 'SW-CL-01', x: 160, y: 160, ports: 24, roomId: 'rm-cl-net' },
        { id: 'wj-cl-1', type: 'wallJack', name: 'WJ-CL-01', x: 420, y: 160, jackVariant: 'dual', roomId: 'rm-cl-1' },
      ],
      cables: [
        // Cross-building Fiber Switch-to-Switch uplink from HQ Core Switch -> Clinic Switch!
        {
          id: 'cab-fiber-hq-cl',
          sourceSwitchId: 'sw-hq-core',
          targetElementId: 'sw-cl-1',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 120,
          waypoints: [],
        },
        {
          id: 'cab-cl-wj-1',
          sourceSwitchId: 'sw-cl-1',
          targetElementId: 'wj-cl-1',
          cableType: 'Cat6',
          extensionMethod: 'conduit_wall',
          waypoints: [],
        },
      ],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };

    const report = buildComprehensiveEntityReport({
      facility: {
        ...defaultDemoFacility,
        organizationName: 'وزارة الصحة',
        facilityName: 'مجمع النور الطبي',
        siteCode: 'MED-99',
      },
      subFacilities: [subHQ, subClinic],
      sites: [floorHQ, floorClinic],
    });

    // 1. Fiber Extensions & Connected Destinations Report
    expect(report.fiberExtensions).toHaveLength(2);
    const crossFiber = report.fiberExtensions.find((f) => f.cableId === 'cab-fiber-hq-cl');
    expect(crossFiber).toBeDefined();
    expect(crossFiber?.sourceSiteName).toBe('المبنى الإداري الرئيسي');
    expect(crossFiber?.destinationEntityName).toBe('مبنى العيادات الخارجية');
    expect(crossFiber?.destinationRoomName).toBe('غرفة اتصالات العيادات');
    expect(crossFiber?.connectionScope).toBe('cross_building');
    expect(crossFiber?.interBuildingMeters).toBe(120);
    expect(crossFiber?.totalMeters).toBeGreaterThan(120);

    expect(report.fiberDestinations.length).toBe(2);
    const clinicDest = report.fiberDestinations.find(
      (d) => d.destinationSubFacilityId === subClinic.id
    );
    expect(clinicDest).toBeDefined();
    expect(clinicDest?.destinationEntityName).toBe('مبنى العيادات الخارجية');
    expect(clinicDest?.connectedFromSites).toContain('المبنى الإداري الرئيسي');
    expect(clinicDest?.destinationRooms).toContain('غرفة اتصالات العيادات');
    expect(clinicDest?.fiberLinksCount).toBe(1);

    // 2. Switch-to-Switch Interconnection Report
    expect(report.switchToSwitchLinks).toHaveLength(2);
    const crossSw = report.switchToSwitchLinks.find((s) => s.cableId === 'cab-fiber-hq-cl');
    expect(crossSw).toMatchObject({
      sourceSwitchName: 'SW-CORE-01',
      sourceSwitchPorts: 48,
      targetSwitchName: 'SW-CL-01',
      targetSwitchPorts: 24,
      connectionScope: 'cross_building',
      isFiber: true,
    });

    // 3. Per-Room Network Points & Extended Meters Data Table
    const accRoom = report.roomNetworkBreakdowns.find((r) => r.roomId === 'rm-hq-off');
    expect(accRoom).toBeDefined();
    expect(accRoom?.wallJacksCount).toBe(2);
    expect(accRoom?.keystonePortsCount).toBe(3); // 1 dual (2) + 1 single (1)
    expect(accRoom?.wifiApsCount).toBe(1);
    expect(accRoom?.computersCount).toBe(1);
    expect(accRoom?.switchesCount).toBe(1);
    expect(accRoom?.totalNetworkPoints).toBe(5); // 3 RJ45 + 1 Wi-Fi + 1 PC
    expect(accRoom?.cablesCount).toBe(3); // switch uplink + wallJack + Wi-Fi AP
    expect(accRoom?.totalCableMeters).toBeGreaterThan(0);
    expect(accRoom?.pointsSummaryAr).toContain('2 مخرج جداري (3 RJ45)');
    expect(accRoom?.pointsSummaryAr).toContain('1 Wi-Fi');

    // Sum of room cable meters equals overall report total cable meters (within rounding tolerance)
    const roomsMetersSum = report.roomNetworkBreakdowns.reduce((s, r) => s + r.totalCableMeters, 0);
    expect(Math.abs(roomsMetersSum - report.totalCableMeters)).toBeLessThan(0.5);

    // 4. Multi-Sheet RTL Excel XML Export & CSV Export
    const excelXml = comprehensiveReportToExcelXml(report);
    expect(excelXml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(excelXml).toContain('ss:Name="بيانات الجهات والمباني"');
    expect(excelXml).toContain('ss:Name="الغرف والنقاط والأمتار"');
    expect(excelXml).toContain('ss:Name="تمديدات الألياف والجهات"');
    expect(excelXml).toContain('ss:Name="اتصال سويتش بسويتش"');
    expect(excelXml).toContain('مكتب المحاسبة');
    expect(excelXml).toContain('مبنى العيادات الخارجية');
    expect(excelXml).toContain('SW-CORE-01');
    expect(excelXml).toContain('SW-CL-01');

    const csv = comprehensiveReportToCsv(report);
    expect(csv).toContain('الجهات والمباني التي تم توصيل الألياف البصرية إليها');
    expect(csv).toContain('تقرير اتصال سويتش بسويتش آخر');
    expect(csv).toContain('جدول بيانات الجهات والغرف وعدد النقاط الشبكية والأمتار الممددة');
    expect(csv).toContain('مكتب المحاسبة');
  });

  it('includes expanded computers, printers, and switches in the library and instantly recognizes scanned devices with exact model, specs, and IP address', async () => {
    const catalog = toDeviceCatalogEntries();
    const computers = catalog.filter((c) => c.type === 'computer');
    const printers = catalog.filter((c) => c.type === 'printer');
    const switches = catalog.filter((c) => c.type === 'switch');

    expect(computers.length).toBeGreaterThanOrEqual(15);
    expect(printers.length).toBeGreaterThanOrEqual(14);
    expect(switches.length).toBeGreaterThanOrEqual(20);

    // Instant client-side recognition across laptops, plotters, barcode printers, A3 MFPs, and switches
    const laptopMatch = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Dell Technologies',
        deviceCategory: 'computer',
        hostname: 'LAPTOP-FIN-01',
        detectedDetails: 'Windows (RDP/SMB) • Latitude 5440',
        isGateway: false,
      },
      catalog
    );
    expect(laptopMatch.entry?.id).toBe('pc-dell-latitude-5440');
    expect(laptopMatch.confidence).toBe('exact');

    const zebraMatch = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Zebra (Printer)',
        deviceCategory: 'printer',
        hostname: 'ZEBRA-LAB-02',
        detectedDetails: 'طابعة شبكية — Zebra ZD421 (RAW-Print:9100)',
        isGateway: false,
      },
      catalog
    );
    expect(zebraMatch.entry?.id).toBe('prt-zebra-zd421-barcode');
    expect(zebraMatch.confidence).toBe('exact');

    const plotterMatch = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Hewlett Packard (HP Printer)',
        deviceCategory: 'printer',
        hostname: 'PLOTTER-ENG',
        detectedDetails: 'طابعة شبكية — HP DesignJet T650 (RAW-Print:9100)',
        isGateway: false,
      },
      catalog
    );
    expect(plotterMatch.entry?.id).toBe('prt-hp-designjet-t650');

    const swMatch = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Cisco Systems',
        deviceCategory: 'switch',
        hostname: 'SW-DIST-01',
        detectedDetails: 'سويتش شبكة — Cisco Catalyst 9300 48P',
        isGateway: false,
      },
      catalog
    );
    expect(swMatch.entry?.id).toBe('sw-cisco-9300-48p');
    expect(swMatch.confidence).toBe('exact');

    // Placing a discovered device onto a floor automatically populates IP, MAC, manufacturer, model, and specs
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-scan-place-test',
      rooms: [{ id: 'rm-scan-1', name: 'مختبر التحاليل', x: 120, y: 120, width: 220, height: 160 }],
      elements: [],
      cables: [],
      desks: [],
      walls: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-scan-1', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-scan-1',
      activeSiteId: floor.id,
      deviceCatalog: catalog,
    });

    const placedId = await usePlannerStore.getState().placeDiscoveredDeviceOnFloor(
      {
        id: 'dev-test-zebra',
        scanId: 'scan-1',
        ipAddress: '10.20.30.88',
        macAddress: 'ac:3f:a4:11:22:33',
        hostname: 'ZEBRA-LAB-02',
        vendor: 'Zebra (Printer)',
        interfaceName: 'en0',
        deviceCategory: 'printer',
        detectedDetails: 'طابعة شبكية — Zebra ZD421 (RAW-Print:9100)',
        isGateway: false,
        isLocalHost: false,
        isWired: true,
        rttMs: 1.1,
        hops: 0,
        discoveredAt: new Date().toISOString(),
      },
      { floorId: floor.id, roomId: 'rm-scan-1' }
    );

    expect(placedId).toBeTruthy();
    const placedEl = usePlannerStore
      .getState()
      .sites[0].elements.find((e) => e.id === placedId);
    expect(placedEl).toBeDefined();
    expect(placedEl?.type).toBe('printer');
    expect(placedEl?.ipAddress).toBe('10.20.30.88');
    expect(placedEl?.serialOrMac).toBe('ac:3f:a4:11:22:33');
    expect(placedEl?.manufacturer).toBe('Zebra');
    expect(placedEl?.modelName).toContain('ZD421');
    expect(placedEl?.roomId).toBe('rm-scan-1');
  });

  it('pins newly built rooms at their exact placed coordinates across saves/reloads and treats every component as an independent piece when moving a room', () => {
    const baseFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-pin-piece-1',
      pixelsPerMeter: 25,
      buildingFootprint: createDefaultBuildingFootprint(30, 20, 25),
      rooms: [],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-pin-1', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 1 }],
      sites: [baseFloor],
      activeSubFacilityId: 'sub-pin-1',
      activeSiteId: baseFloor.id,
      past: [],
      future: [],
    });

    // 1. Building a room at exact off-center coordinates (145, 130) keeps it strictly pinned there
    const { roomId, createdElementIds } = usePlannerStore
      .getState()
      .provisionRoomWithNetworkPoints({
        room: { name: 'غرفة الإدارة', x: 145, y: 130, width: 200, height: 150 },
        networkPointsCount: 2,
      });
    const deskId = usePlannerStore.getState().addDesk(210, 190, roomId);
    const symId = usePlannerStore.getState().addBuildingSymbol('hvac_unit', 260, 175);

    const beforeMoveSite = usePlannerStore.getState().sites[0];
    const builtRoom = beforeMoveSite.rooms.find((r) => r.id === roomId)!;
    expect(builtRoom.x).toBe(145);
    expect(builtRoom.y).toBe(130);

    const outletBefore = beforeMoveSite.elements.find((e) => e.id === createdElementIds[0])!;
    const deskBefore = beforeMoveSite.desks.find((d) => d.id === deskId)!;
    const symBefore = (beforeMoveSite.buildingSymbols ?? []).find((s) => s.id === symId)!;

    // 2. Loading workspace snapshot does NOT auto-recenter or shift the placed room away from (145, 130)
    usePlannerStore.getState().loadWorkspaceSnapshot({
      entityId: 'ent-pin-1',
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-pin-1', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 1 }],
      activeSubFacilityId: 'sub-pin-1',
      sites: [beforeMoveSite],
      activeSiteId: baseFloor.id,
      layers: usePlannerStore.getState().layers,
      snapToGrid: true,
    });
    const afterLoadRoom = usePlannerStore.getState().sites[0].rooms.find((r) => r.id === roomId)!;
    expect(afterLoadRoom.x).toBe(145);
    expect(afterLoadRoom.y).toBe(130);

    // 3. Moving ONLY the room piece (commitRoomGeometry) moves the room and leaves EVERY component inside fixed in place!
    usePlannerStore.getState().commitRoomGeometry(
      roomId,
      { x: 145, y: 130, width: 200, height: 150 },
      { x: 245, y: 210, width: 200, height: 150 }
    );
    const afterRoomMove = usePlannerStore.getState().sites[0];
    expect(afterRoomMove.rooms.find((r) => r.id === roomId)).toMatchObject({ x: 245, y: 210 });
    expect(afterRoomMove.elements.find((e) => e.id === outletBefore.id)).toMatchObject({
      x: outletBefore.x,
      y: outletBefore.y,
    });
    expect(afterRoomMove.desks.find((d) => d.id === deskBefore.id)).toMatchObject({
      x: deskBefore.x,
      y: deskBefore.y,
    });
    expect((afterRoomMove.buildingSymbols ?? []).find((s) => s.id === symBefore.id)).toMatchObject({
      x: symBefore.x,
      y: symBefore.y,
    });

    // 4. Locking room position (positionLocked: true) blocks group movement of that room piece
    usePlannerStore.getState().updateRoom(roomId, { positionLocked: true }, true);
    usePlannerStore.getState().setSelectedRoom(roomId);
    usePlannerStore.getState().moveSelectedItems(50, 50, true);
    expect(usePlannerStore.getState().sites[0].rooms.find((r) => r.id === roomId)).toMatchObject({
      x: 245,
      y: 210,
      positionLocked: true,
    });
  });

  it('counts building accessories (staircases, elevators, etc.) as floor-area pieces deducted from the building footprint slab and includes them in building bounds', () => {
    // 1. Structural accessories consume area; wall openings (doors/windows) do not
    expect(isAreaConsumingBuildingSymbolType('staircase')).toBe(true);
    expect(isAreaConsumingBuildingSymbolType('stairwell')).toBe(true);
    expect(isAreaConsumingBuildingSymbolType('elevator')).toBe(true);
    expect(isAreaConsumingBuildingSymbolType('restroom')).toBe(true);
    expect(isAreaConsumingBuildingSymbolType('door_single')).toBe(false);
    expect(isAreaConsumingBuildingSymbolType('window')).toBe(false);

    const ppm = 25;
    // 10m x 10m = 100 m² building slab
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-acc-area-1',
      pixelsPerMeter: ppm,
      buildingFootprint: { x: 100, y: 100, width: 250, height: 250, autoFitToBounds: false },
      rooms: [
        // 8m x 5m = 40 m² room
        { id: 'rm-acc-1', name: 'قاعة رئيسية', x: 100, y: 100, width: 200, height: 125 },
      ],
      buildingSymbols: [
        // 4m x 3m = 12 m² staircase piece
        { id: 'sym-stair', symbolType: 'staircase', name: 'درج رئيسي', x: 150, y: 270, width: 100, height: 75, rotationDeg: 0 },
        // 2m x 2m = 4 m² elevator piece
        { id: 'sym-lift', symbolType: 'elevator', name: 'مصعد', x: 240, y: 270, width: 50, height: 50, rotationDeg: 0 },
        // Wall-mounted door (0 m² floor deduction)
        { id: 'sym-door', symbolType: 'door_single', name: 'باب', x: 100, y: 160, width: 44, height: 44, rotationDeg: 0 },
      ],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
      annotations: [],
    };

    expect(getBuildingSymbolAreaSqMeters(floor.buildingSymbols![0], ppm)).toBeCloseTo(12, 3);
    expect(getBuildingSymbolAreaSqMeters(floor.buildingSymbols![1], ppm)).toBeCloseTo(4, 3);
    expect(getBuildingSymbolAreaSqMeters(floor.buildingSymbols![2], ppm)).toBe(0);

    const summary = computeFloorAreaSummary(floor);
    expect(summary.footprintAreaM2).toBeCloseTo(100, 3);
    expect(summary.roomsAreaM2).toBeCloseTo(40, 3);
    expect(summary.accessoriesCount).toBe(2);
    expect(summary.accessoriesAreaM2).toBeCloseTo(16, 3);
    expect(summary.totalUsedAreaM2).toBeCloseTo(56, 3);
    expect(summary.remainingFootprintAreaM2).toBeCloseTo(44, 3);
    expect(summary.overFootprintAreaM2).toBe(0);
    expect(summary.utilizationPercent).toBe(56);

    // 2. Auto-fit building bounds strictly enclose staircases & elevators as building pieces
    const autoFloor: SiteFloorPlan = {
      ...floor,
      buildingFootprint: { x: 100, y: 100, width: 200, height: 125, autoFitToBounds: true },
    };
    const syncedFp = resolveFloorStructuralFootprint({ ...autoFloor, buildingFootprint: undefined });
    expect(syncedFp).not.toBeNull();
    // Staircase bottom edge is 270 + 75/2 = 307.5 -> rounded bounds must extend past 307!
    expect(syncedFp!.y + syncedFp!.height).toBeGreaterThanOrEqual(307);
  });

  it('enforces per-floor plan lock (lockedSiteIds) independently per floor so locking one plan blocks edits/deletions/copies on THAT plan only while still allowing creating new floor plans and editing other unlocked plans', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const initialSite = usePlannerStore.getState().sites[0];
    const secondSiteId = usePlannerStore.getState().sites[1].id;
    const roomId = usePlannerStore.getState().addRoom({
      name: 'غرفة محمية',
      x: 200,
      y: 200,
      width: 150,
      height: 120,
    });
    const elId = usePlannerStore.getState().addElement('switch', 260, 260);
    usePlannerStore.getState().setToolMode('drawRoom');
    expect(usePlannerStore.getState().toolMode).toBe('drawRoom');

    // 1. Lock ONLY the active floor (initialSite) -> resets drawing tool back to select
    usePlannerStore.getState().togglePlanLocked();
    expect(usePlannerStore.getState().isPlanLocked).toBe(true);
    expect(usePlannerStore.getState().isSiteLocked(initialSite.id)).toBe(true);
    expect(usePlannerStore.getState().isSiteLocked(secondSiteId)).toBe(false);
    expect(usePlannerStore.getState().toolMode).toBe('select');

    // 2. Switching to drawing tools while on the locked floor is blocked
    usePlannerStore.getState().setToolMode('drawWall');
    expect(usePlannerStore.getState().toolMode).toBe('select');

    // 3. Adding items, moving, updating, duplicating, copying, pasting, deleting, undoing on THIS locked floor are ALL blocked
    const beforeSite = usePlannerStore.getState().sites.find((s) => s.id === initialSite.id)!;
    const beforeRoomsCount = beforeSite.rooms.length;
    const beforeElementsCount = beforeSite.elements.length;
    const beforeSitesCount = usePlannerStore.getState().sites.length;

    expect(
      usePlannerStore
        .getState()
        .addRoom({ name: 'غرفة بالخطأ', x: 50, y: 50, width: 100, height: 100 })
    ).toBe('');
    expect(usePlannerStore.getState().addElement('computer', 300, 300)).toBe('');
    expect(usePlannerStore.getState().addAnnotation('text', 300, 300)).toBe('');
    expect(usePlannerStore.getState().addBuildingSymbol('staircase', 300, 300)).toBe('');

    usePlannerStore.getState().setSelectedRoom(roomId);
    expect(usePlannerStore.getState().selectedRoomId).toBe(roomId); // Selection for inspection still works!

    usePlannerStore.getState().moveSelectedItems(80, 60, true);
    usePlannerStore.getState().updateRoom(roomId, { name: 'تعديل بالخطأ', x: 500 }, true);
    usePlannerStore.getState().duplicateSelectedItems();
    expect(usePlannerStore.getState().copyActiveFloorPlan()).toBe(false);
    expect(usePlannerStore.getState().pasteCopiedFloorPlanToActive()).toBe(false);
    expect(usePlannerStore.getState().cloneActiveFloorToTarget()).toBeNull();
    usePlannerStore.getState().deleteSelected();
    expect(usePlannerStore.getState().deleteSite(initialSite.id)).toBe(false);
    usePlannerStore.getState().undo();

    const afterLockedSite = usePlannerStore.getState().sites.find((s) => s.id === initialSite.id)!;
    expect(afterLockedSite.rooms).toHaveLength(beforeRoomsCount);
    expect(afterLockedSite.elements).toHaveLength(beforeElementsCount);
    expect(afterLockedSite.rooms.find((r) => r.id === roomId)).toMatchObject({
      name: 'غرفة محمية',
      x: 200,
      y: 200,
    });
    expect(afterLockedSite.elements.find((e) => e.id === elId)).toBeDefined();

    // 4. CRITICAL: Creating a NEW floor plan while initialSite is locked MUST SUCCEED and start UNLOCKED!
    usePlannerStore.getState().addSite('الدور الثاني', 'B1-F2', false);
    expect(usePlannerStore.getState().sites).toHaveLength(beforeSitesCount + 1);
    const newlyCreatedId = usePlannerStore.getState().activeSiteId;
    expect(newlyCreatedId).not.toBe(initialSite.id);
    expect(usePlannerStore.getState().isPlanLocked).toBe(false);
    expect(usePlannerStore.getState().isSiteLocked(newlyCreatedId)).toBe(false);
    expect(usePlannerStore.getState().isSiteLocked(initialSite.id)).toBe(true);

    // Can immediately draw & edit on the newly created unlocked floor plan!
    const newFloorRoomId = usePlannerStore.getState().addRoom({
      name: 'غرفة في الدور الجديد',
      x: 160,
      y: 160,
      width: 140,
      height: 110,
    });
    expect(newFloorRoomId).toBeTruthy();

    // Cloning FROM the unlocked new floor INTO the locked initialSite must still be blocked!
    expect(usePlannerStore.getState().cloneActiveFloorToTarget(initialSite.id)).toBeNull();

    // Deleting the unlocked new floor succeeds, while deleting locked initialSite remains blocked!
    expect(usePlannerStore.getState().deleteSite(initialSite.id)).toBe(false);
    expect(usePlannerStore.getState().deleteSite(newlyCreatedId)).toBe(true);

    // 5. Switching to unlocked secondSiteId gives isPlanLocked === false; switching back to initialSite restores isPlanLocked === true!
    usePlannerStore.getState().switchSite(secondSiteId);
    expect(usePlannerStore.getState().activeSiteId).toBe(secondSiteId);
    expect(usePlannerStore.getState().isPlanLocked).toBe(false);

    usePlannerStore.getState().switchSite(initialSite.id);
    expect(usePlannerStore.getState().isPlanLocked).toBe(true);

    // Read-only layer toggle still works while locked
    const prevGrid = usePlannerStore.getState().layers.showGrid;
    usePlannerStore.getState().toggleLayer('showGrid');
    expect(usePlannerStore.getState().layers.showGrid).toBe(!prevGrid);

    // 6. Unlocking initialSite restores editing cleanly
    usePlannerStore.getState().togglePlanLocked();
    expect(usePlannerStore.getState().isPlanLocked).toBe(false);
    expect(usePlannerStore.getState().isSiteLocked(initialSite.id)).toBe(false);
    usePlannerStore.getState().updateRoom(roomId, { x: 240, y: 230 }, true);
    expect(
      usePlannerStore
        .getState()
        .sites.find((s) => s.id === initialSite.id)!
        .rooms.find((r) => r.id === roomId)
    ).toMatchObject({ x: 240, y: 230 });
  });

  it('automatically orders building floors architecturally (Basement -> GF -> Mezzanine -> Upper Floors -> Roof) even when built out of order', () => {
    // 1. Unit classification checks (Arabic, English, Arabic-Indic numerals, and building code prefixes like B1-GF)
    expect(classifyArchitecturalFloor('البدروم الثاني', 'B1-B2')).toMatchObject({
      category: 'basement',
      rank: -2,
      shortBadge: 'B2',
    });
    expect(classifyArchitecturalFloor('بدروم', 'B1-B1')).toMatchObject({
      category: 'basement',
      rank: -1,
      shortBadge: 'B1',
    });
    expect(classifyArchitecturalFloor('قبو ٢', 'B1-B2')).toMatchObject({
      category: 'basement',
      rank: -2,
      shortBadge: 'B2',
    });
    expect(classifyArchitecturalFloor('الدور الأرضي', 'B1-GF')).toMatchObject({
      category: 'ground',
      rank: 0,
      shortBadge: 'GF',
    });
    expect(classifyArchitecturalFloor('الدور الارضي', 'B2-GF')).toMatchObject({
      category: 'ground',
      rank: 0,
      shortBadge: 'GF',
    });
    expect(classifyArchitecturalFloor('الميزانين', 'B1-MZ')).toMatchObject({
      category: 'mezzanine',
      rank: 0.5,
      shortBadge: 'MZ',
    });
    expect(classifyArchitecturalFloor('الدور الأول', 'B2-F1')).toMatchObject({
      category: 'upper',
      rank: 1,
      shortBadge: 'F1',
    });
    expect(classifyArchitecturalFloor('السطح', 'B1-RF')).toMatchObject({
      category: 'roof',
      rank: 1001,
      shortBadge: 'RF',
    });
    expect(suggestFloorCodeSuffix('بدروم')).toBe('B1');
    expect(suggestFloorCodeSuffix('الدور الأرضي')).toBe('GF');
    expect(suggestFloorCodeSuffix('الدور الثاني')).toBe('F2');

    // 2. User scenario: Build First Floor (الدور الأول) first, then add Ground Floor (الدور الأرضي GF),
    //    then add Basement (بدروم) -> Basement becomes #1, GF becomes #2, First Floor becomes #3!
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الاختبار', 'TST', 1);
    const subId = usePlannerStore.getState().activeSubFacilityId;
    const firstBuiltId = usePlannerStore.getState().activeSiteId;

    // Rename initial floor to "الدور الأول" (TST-F1) and place a room on it to verify content stays attached
    usePlannerStore.getState().updateActiveSiteMeta({ name: 'الدور الأول', siteCode: 'TST-F1' });
    const f1RoomId = usePlannerStore.getState().addRoom({
      name: 'مكتب الدور الأول',
      x: 180,
      y: 180,
      width: 140,
      height: 110,
    });

    // Now add Ground Floor (الدور الأرضي GF) AFTER building First Floor
    usePlannerStore.getState().addSite('الدور الأرضي', 'TST-GF', false);
    const afterAddingGf = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(afterAddingGf.map((f) => f.name)).toEqual(['الدور الأرضي', 'الدور الأول']);
    expect(afterAddingGf.map((f) => f.floorNumber)).toEqual([1, 2]);
    expect(afterAddingGf.map((f, i) => getFloorShortBadge(f, i))).toEqual(['GF', 'F1']);
    expect(afterAddingGf[1].id).toBe(firstBuiltId);
    expect(afterAddingGf[1].rooms.some((r) => r.id === f1RoomId)).toBe(true);

    // Now add Basement (بدروم) -> becomes FIRST in the building plan, followed by GF then F1!
    usePlannerStore.getState().addSite('بدروم', 'TST-B1', false);
    const afterAddingBasement = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(afterAddingBasement.map((f) => f.name)).toEqual([
      'بدروم',
      'الدور الأرضي',
      'الدور الأول',
    ]);
    expect(afterAddingBasement.map((f) => f.floorNumber)).toEqual([1, 2, 3]);
    expect(afterAddingBasement.map((f, i) => getFloorShortBadge(f, i))).toEqual([
      'B1',
      'GF',
      'F1',
    ]);

    // Add Roof (السطح), Second Basement (البدروم الثاني), and Mezzanine (الميزانين) in scrambled order
    usePlannerStore.getState().addSite('السطح', 'TST-RF', false);
    usePlannerStore.getState().addSite('البدروم الثاني', 'TST-B2', false);
    usePlannerStore.getState().addSite('الميزانين', 'TST-MZ', false);

    const fullOrder = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(fullOrder.map((f, i) => getFloorShortBadge(f, i))).toEqual([
      'B2',
      'B1',
      'GF',
      'MZ',
      'F1',
      'RF',
    ]);
    expect(fullOrder.map((f) => f.floorNumber)).toEqual([1, 2, 3, 4, 5, 6]);

    // Already sorted -> sortBuildingFloorsArchitecturally returns false
    expect(usePlannerStore.getState().sortBuildingFloorsArchitecturally(subId)).toBe(false);

    // Manually scramble with reorderFloor, then auto-sort restores canonical order cleanly!
    const b2Id = fullOrder[0].id;
    expect(
      usePlannerStore.getState().reorderFloor(b2Id, 'up', { renameDefaultFloorNames: false })
    ).toBe(true);
    const scrambled = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(scrambled[0].name).toBe('بدروم');
    expect(scrambled[1].name).toBe('البدروم الثاني');

    expect(usePlannerStore.getState().sortBuildingFloorsArchitecturally(subId)).toBe(true);
    const restored = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId);
    expect(restored.map((f, i) => getFloorShortBadge(f, i))).toEqual([
      'B2',
      'B1',
      'GF',
      'MZ',
      'F1',
      'RF',
    ]);

    // Pure sort helper check
    const sortedPure = sortFloorsArchitecturally([
      { id: 'u2', name: 'الدور الثاني', siteCode: 'B1-F2', floorNumber: 1 },
      { id: 'u1', name: 'الدور الأول', siteCode: 'B1-F1', floorNumber: 2 },
      { id: 'gf', name: 'الدور الأرضي', siteCode: 'B1-GF', floorNumber: 3 },
      { id: 'bs', name: 'القبو', siteCode: 'B1-B1', floorNumber: 4 },
    ]);
    expect(sortedPure.map((x) => x.id)).toEqual(['bs', 'gf', 'u1', 'u2']);
  });

  it('supports isometric 2.5D blueprint printing scope, projections, target resolution, and vector canvas rendering', () => {
    // 1. BLUEPRINT_PRINT_SCOPE_OPTIONS exposes dedicated 'isometric' scope
    const isoOpt = BLUEPRINT_PRINT_SCOPE_OPTIONS.find((o) => o.id === 'isometric');
    expect(isoOpt).toBeDefined();
    expect(isoOpt!.labelAr).toContain('أيزومتري');

    // 2. Store printJobConfig stores isometric scope, projection mode, and camera/wall settings
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().setPrintJobConfig({
      scope: 'isometric',
      printProjection: 'both',
      includeIsometricView: true,
      isometricConfig: {
        isoScope: 'building',
        rotationDeg: 45,
        wallHeight: 36,
        wallOpacity: 0.5,
        floorGap: 55,
        cableRoutingMode: 'wall',
        showLabels: true,
        showCables: true,
      },
    });
    const savedCfg = usePlannerStore.getState().printJobConfig;
    expect(savedCfg.scope).toBe('isometric');
    expect(savedCfg.printProjection).toBe('both');
    expect(savedCfg.includeIsometricView).toBe(true);
    expect(savedCfg.isometricConfig).toMatchObject({
      isoScope: 'building',
      rotationDeg: 45,
      floorGap: 55,
    });

    // 3. sortAndFilterBlueprints treats 'isometric' as a standalone diagram scope
    const state = usePlannerStore.getState();
    expect(
      sortAndFilterBlueprints({
        sites: state.sites,
        subFacilities: state.subFacilities,
        activeSiteId: state.activeSiteId,
        scope: 'isometric',
      })
    ).toEqual([]);

    // 4. resolveIsometricPrintConfig normalizes bounds cleanly
    expect(
      resolveIsometricPrintConfig({ rotationDeg: 405, wallHeight: 120, floorGap: -10 })
    ).toMatchObject({
      rotationDeg: 45,
      wallHeight: 64,
      floorGap: 0,
    });

    // 5. resolveIsometricPrintTarget resolves building, activeFloor, campus, and explicitFloors
    const bldTarget = resolveIsometricPrintTarget({
      sites: state.sites,
      subFacilities: state.subFacilities,
      activeSiteId: state.activeSiteId,
      targetBuildingId: 'subfac-main',
      config: { isoScope: 'building', rotationDeg: 45 },
    });
    expect(bldTarget.isoScope).toBe('building');
    expect(bldTarget.targetFloors.length).toBeGreaterThanOrEqual(2);
    expect(bldTarget.titleAr).toContain('أيزومتري 2.5D');

    const floorTarget = resolveIsometricPrintTarget({
      sites: state.sites,
      subFacilities: state.subFacilities,
      activeSiteId: state.activeSiteId,
      config: { isoScope: 'activeFloor' },
    });
    expect(floorTarget.isoScope).toBe('activeFloor');
    expect(floorTarget.targetFloors).toHaveLength(1);

    const campusTarget = resolveIsometricPrintTarget({
      sites: state.sites,
      subFacilities: state.subFacilities,
      activeSiteId: state.activeSiteId,
      config: { isoScope: 'campus' },
    });
    expect(campusTarget.isoScope).toBe('campus');
    expect(campusTarget.targetFloors.length).toBe(state.sites.length);

    // 6. drawIsometricBlueprintIntoBox renders building, activeFloor, and campus scenes cleanly on Canvas 2D
    const drawOps: string[] = [];
    const mockCtx = {
      save: () => drawOps.push('save'),
      restore: () => drawOps.push('restore'),
      beginPath: () => { },
      closePath: () => { },
      rect: () => { },
      clip: () => { },
      moveTo: () => { },
      lineTo: () => { },
      quadraticCurveTo: () => { },
      arc: () => { },
      fill: () => drawOps.push('fill'),
      stroke: () => drawOps.push('stroke'),
      fillRect: () => { },
      strokeRect: () => { },
      translate: () => { },
      scale: () => { },
      rotate: () => { },
      setLineDash: () => { },
      fillText: () => drawOps.push('text'),
      strokeText: () => { },
      measureText: (txt: string) => ({ width: txt.length * 7 }),
      createLinearGradient: () => ({ addColorStop: () => { } }),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      font: '',
      direction: 'rtl',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    const buildingRes = drawIsometricBlueprintIntoBox(
      mockCtx,
      {
        sites: state.sites,
        subFacilities: state.subFacilities,
        activeSiteId: state.activeSiteId,
        targetBuildingId: 'subfac-main',
        config: {
          isoScope: 'building',
          rotationDeg: 45,
          wallHeight: 36,
          floorGap: 55,
          cableRoutingMode: 'wall',
          showLabels: true,
          showCables: true,
        },
      },
      { x: 0, y: 0, w: 2100, h: 1220 }
    );
    expect(buildingRes.sceneBounds).not.toBeNull();
    expect(buildingRes.sceneBounds!.width).toBeGreaterThan(0);
    expect(buildingRes.sceneBounds!.height).toBeGreaterThan(0);
    expect(drawOps.filter((op) => op === 'fill').length).toBeGreaterThan(10);
    expect(drawOps.filter((op) => op === 'text').length).toBeGreaterThan(2);

    const campusRes = drawIsometricBlueprintIntoBox(
      mockCtx,
      {
        sites: state.sites,
        subFacilities: state.subFacilities,
        activeSiteId: state.activeSiteId,
        config: { isoScope: 'campus', rotationDeg: 135, floorGap: 0 },
      },
      { x: 0, y: 0, w: 2100, h: 1220 }
    );
    expect(campusRes.sceneBounds).not.toBeNull();
    expect(campusRes.sceneBounds!.width).toBeGreaterThan(0);

    const previewRes = drawIsometricBlueprintIntoBox(
      mockCtx,
      {
        sites: state.sites,
        subFacilities: state.subFacilities,
        activeSiteId: state.activeSiteId,
        config: { isoScope: 'activeFloor', rotationDeg: 0 },
        compactPreview: true,
      },
      { x: 0, y: 0, w: 520, h: 270 }
    );
    expect(previewRes.sceneBounds).not.toBeNull();
  });

  it('matches discovered devices strictly by real vendor and OS family without falsely labeling Windows/Linux/mobile/unknown devices as Apple', async () => {
    const catalog = toDeviceCatalogEntries();

    // 1. Unknown-OUI Windows PC never matches Apple
    const winUnknown = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Intel Corporate',
        deviceCategory: 'computer',
        detectedOs: 'Windows (RDP/SMB)',
        osFamily: 'windows',
        hostname: 'DESKTOP-HR-01',
        detectedDetails: 'Windows (RDP/SMB) [RDP:3389, SMB:445]',
        isGateway: false,
      },
      catalog
    );
    expect(winUnknown.entry).toBeNull();

    // 2. Stale non-manual Apple fallback from older DB row is rejected for a non-Apple Windows PC
    const staleAppleCleanup = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Realtek Semiconductor',
        deviceCategory: 'computer',
        detectedOs: 'Windows (TTL=128)',
        osFamily: 'windows',
        hostname: 'PC-RECEPTION',
        detectedDetails: 'Windows (TTL=128)',
        catalogEntryId: 'pc-apple-imac-24',
        catalogManualOverride: false,
        isGateway: false,
      },
      catalog
    );
    expect(staleAppleCleanup.entry).toBeNull();

    // 3. Explicit manual override IS respected
    const manualOverride = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'Realtek Semiconductor',
        deviceCategory: 'computer',
        detectedOs: 'Windows (TTL=128)',
        osFamily: 'windows',
        hostname: 'PC-RECEPTION',
        catalogEntryId: 'pc-hp-elitedesk-800-g9',
        catalogManualOverride: true,
        isGateway: false,
      },
      catalog
    );
    expect(manualOverride.entry?.id).toBe('pc-hp-elitedesk-800-g9');

    // 4. Ubuntu Linux workstation matches Linux preset (never Apple)
    const linuxMatch = matchDiscoveredDeviceToCatalog(
      {
        vendor: 'غير معروف (OUI غير مسجل)',
        deviceCategory: 'computer',
        detectedOs: 'Ubuntu Linux',
        osFamily: 'linux',
        hostname: 'ubuntu-dev-01',
        detectedDetails: 'Ubuntu Linux [SSH:22]',
        isGateway: false,
      },
      catalog
    );
    expect(linuxMatch.entry?.id).toBe('pc-linux-ubuntu-workstation');
    expect(['exact', 'vendor_type', 'os_category']).toContain(linuxMatch.confidence);

    // 5. Mobile phones (iOS / Android) and IP cameras never falsely match MacBooks/PCs
    expect(
      matchDiscoveredDeviceToCatalog(
        {
          vendor: 'Apple',
          deviceCategory: 'mobile',
          detectedOs: 'iOS / iPadOS',
          osFamily: 'ios',
          hostname: 'iPhone-15.local',
          isGateway: false,
        },
        catalog
      ).entry
    ).toBeNull();
    expect(
      matchDiscoveredDeviceToCatalog(
        {
          vendor: 'Samsung Electronics',
          deviceCategory: 'mobile',
          detectedOs: 'Android',
          osFamily: 'android',
          hostname: 'Galaxy-S24',
          isGateway: false,
        },
        catalog
      ).entry
    ).toBeNull();

    // 6. Placing a non-catalog Windows PC preserves real detected OS, vendor, and hardware model
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-os-place-test',
      rooms: [{ id: 'rm-os-1', name: 'مكتب المالية', x: 100, y: 100, width: 240, height: 180 }],
      elements: [],
      cables: [],
      desks: [],
      walls: [],
    };
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-os-1', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-os-1',
      activeSiteId: floor.id,
      lockedSiteIds: [],
      isPlanLocked: false,
      deviceCatalog: catalog,
    });

    const placedWinId = await usePlannerStore.getState().placeDiscoveredDeviceOnFloor(
      {
        id: 'dev-win-pc-1',
        scanId: 'scan-os-1',
        ipAddress: '192.168.1.44',
        macAddress: '00:1b:21:aa:bb:cc',
        hostname: 'DESKTOP-FIN-01',
        vendor: 'Intel Corporate',
        interfaceName: 'en0',
        deviceCategory: 'computer',
        detectedOs: 'Windows (RDP/SMB)',
        osFamily: 'windows',
        ttl: 128,
        hardwareModel: 'Custom Intel Workstation',
        detectedDetails: 'Windows (RDP/SMB) [RDP:3389, SMB:445]',
        isGateway: false,
        isLocalHost: false,
        isWired: true,
        rttMs: 1.5,
        hops: 0,
        discoveredAt: new Date().toISOString(),
      },
      { floorId: floor.id, roomId: 'rm-os-1' }
    );

    const placedWin = usePlannerStore
      .getState()
      .sites[0].elements.find((e) => e.id === placedWinId);
    expect(placedWin).toBeDefined();
    expect(placedWin?.type).toBe('computer');
    expect(placedWin?.manufacturer).toBe('Intel Corporate');
    expect(placedWin?.modelName).toBe('Custom Intel Workstation');
    expect(placedWin?.computerSpecs?.os).toBe('Windows (RDP/SMB)');
    expect(placedWin?.ipAddress).toBe('192.168.1.44');
  });

  it('resolves discovered computer building, floor, room, desk, and exact in-building location for distance calculation and precise floorplan placement', async () => {
    const subMain = { id: 'sub-loc-b1', name: 'المبنى الإداري', code: 'B1', floorsCount: 1 };
    const subAnnex = { id: 'sub-loc-b2', name: 'مبنى المختبرات', code: 'B2', floorsCount: 1 };
    const floorB1: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-loc-b1-gf',
      subFacilityId: subMain.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-b1-1', name: 'مكتب المدير', x: 100, y: 100, width: 200, height: 150 }],
      desks: [],
      elements: [{ id: 'rk-b1', type: 'rack', name: 'RACK-B1', x: 100, y: 100 }],
      cables: [],
      walls: [],
    };
    const floorB2: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-loc-b2-f1',
      subFacilityId: subAnnex.id,
      floorNumber: 2,
      name: 'الدور الأول',
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-b2-lab', name: 'مختبر الحاسب', x: 150, y: 120, width: 260, height: 180 }],
      desks: [
        {
          id: 'dk-b2-3',
          roomId: 'rm-b2-lab',
          name: 'مكتب المحلل 3',
          x: 240,
          y: 180,
          width: 60,
          height: 40,
          rotationDeg: 0,
          requiredJacks: 2,
        },
      ],
      elements: [{ id: 'rk-b2', type: 'rack', name: 'RACK-B2', x: 120, y: 200 }],
      cables: [],
      walls: [],
    };

    const devInB2: DiscoveredNetworkDevice = {
      id: 'dev-b2-pc',
      scanId: 'scan-loc-1',
      ipAddress: '10.40.2.15',
      macAddress: '18:03:73:22:33:44',
      hostname: 'PC-LAB-03',
      vendor: 'Dell Technologies',
      interfaceName: 'en0',
      deviceCategory: 'computer',
      detectedOs: 'Windows (RDP/SMB)',
      osFamily: 'windows',
      assignedBuildingId: subAnnex.id,
      assignedFloorId: floorB2.id,
      assignedRoomId: 'rm-b2-lab',
      assignedDeskId: 'dk-b2-3',
      assignedLocation: 'زاوية المختبر بجانب النافذة',
      isGateway: false,
      isLocalHost: false,
      isWired: true,
      rttMs: 1.2,
      hops: 0,
      discoveredAt: new Date().toISOString(),
    };

    const loc = computeDeviceLocationAndDistance(devInB2, [floorB1, floorB2], [subMain, subAnnex]);
    expect(loc.isMapped).toBe(true);
    expect(loc.buildingId).toBe(subAnnex.id);
    expect(loc.subFacilityName).toBe('مبنى المختبرات');
    expect(loc.floorName).toBe('الدور الأول');
    expect(loc.roomName).toBe('مختبر الحاسب');
    expect(loc.deskName).toBe('مكتب المحلل 3');
    expect(loc.locationNote).toBe('زاوية المختبر بجانب النافذة');
    // Desk center is (270, 200), rack is (120, 200) -> 150px / 25px/m = 6.0m
    expect(loc.directMeters).toBe(6);

    // Building + locationNote alone (before selecting a room) also counts as mapped
    const buildingOnlyLoc = computeDeviceLocationAndDistance(
      {
        ...devInB2,
        assignedFloorId: null,
        assignedRoomId: null,
        assignedDeskId: null,
        assignedLocation: 'كاونتر الاستقبال الرئيسي',
      },
      [floorB1, floorB2],
      [subMain, subAnnex]
    );
    expect(buildingOnlyLoc.isMapped).toBe(true);
    expect(buildingOnlyLoc.subFacilityName).toBe('مبنى المختبرات');
    expect(buildingOnlyLoc.locationNote).toBe('كاونتر الاستقبال الرئيسي');

    // Placing onto floor places directly onto the selected desk center (270, 200) with location note
    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [subMain, subAnnex],
      sites: [floorB1, floorB2],
      activeSubFacilityId: subMain.id,
      activeSiteId: floorB1.id,
      lockedSiteIds: [],
      isPlanLocked: false,
      deviceCatalog: toDeviceCatalogEntries(),
    });
    const placedId = await usePlannerStore.getState().placeDiscoveredDeviceOnFloor(devInB2, {
      buildingId: subAnnex.id,
      floorId: floorB2.id,
      roomId: 'rm-b2-lab',
      deskId: 'dk-b2-3',
      locationNote: 'زاوية المختبر بجانب النافذة',
    });
    expect(placedId).toBeTruthy();
    const placedOnB2 = usePlannerStore
      .getState()
      .sites.find((s) => s.id === floorB2.id)
      ?.elements.find((e) => e.id === placedId);
    expect(placedOnB2).toBeDefined();
    expect(placedOnB2?.x).toBe(270);
    expect(placedOnB2?.y).toBe(200);
    expect(placedOnB2?.roomId).toBe('rm-b2-lab');
    expect(placedOnB2?.specsSummary).toContain('زاوية المختبر بجانب النافذة');
  });

  it('automatically links newly added or moved computers and printers to available wall jacks in the same room without double-counting switch ports', async () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-room-patch-test',
      pixelsPerMeter: 25,
      rooms: [
        { id: 'rm-a', name: 'مكتب المحاسبة', x: 100, y: 100, width: 240, height: 180 },
        { id: 'rm-b', name: 'مكتب الطباعة', x: 400, y: 100, width: 220, height: 180 },
      ],
      desks: [],
      elements: [
        { id: 'sw-main', type: 'switch', name: 'SW-01', x: 60, y: 60, ports: 24, isPoe: true },
        {
          id: 'jack-a1',
          type: 'wallJack',
          name: 'HQ-R1-P01',
          x: 115,
          y: 150,
          roomId: 'rm-a',
          jackVariant: 'single',
          connectedSwitchId: 'sw-main',
        },
        {
          id: 'jack-a2',
          type: 'wallJack',
          name: 'HQ-R1-P02',
          x: 325,
          y: 150,
          roomId: 'rm-a',
          jackVariant: 'single',
          connectedSwitchId: 'sw-main',
        },
        {
          id: 'jack-b-dual',
          type: 'wallJack',
          name: 'HQ-R1-P03',
          x: 420,
          y: 150,
          roomId: 'rm-b',
          jackVariant: 'dual',
          connectedSwitchId: 'sw-main',
        },
      ],
      cables: [
        {
          id: 'cab-a1',
          sourceSwitchId: 'sw-main',
          targetElementId: 'jack-a1',
          waypoints: [],
          cableType: 'Cat6A',
        },
        {
          id: 'cab-a2',
          sourceSwitchId: 'sw-main',
          targetElementId: 'jack-a2',
          waypoints: [],
          cableType: 'Cat6A',
        },
        {
          id: 'cab-b1',
          sourceSwitchId: 'sw-main',
          targetElementId: 'jack-b-dual',
          waypoints: [],
          cableType: 'Cat6',
        },
      ],
      walls: [],
    };

    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-patch', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-patch',
      activeSiteId: floor.id,
      lockedSiteIds: [],
      isPlanLocked: false,
      activeCableType: 'Cat6',
      deviceCatalog: toDeviceCatalogEntries(),
      past: [],
      future: [],
    });

    // 1. Adding a computer inside Room A near jack-a1 auto-links to jack-a1 with direct_patch & inherits Cat6A
    const pc1Id = usePlannerStore.getState().addElement('computer', 160, 170);
    let site = usePlannerStore.getState().sites[0];
    const pc1 = site.elements.find((e) => e.id === pc1Id)!;
    const pc1Cable = site.cables.find((c) => c.targetElementId === pc1Id)!;
    expect(pc1.connectedSwitchId).toBe('jack-a1');
    expect(pc1Cable).toBeDefined();
    expect(pc1Cable.sourceSwitchId).toBe('jack-a1');
    expect(pc1Cable.extensionMethod).toBe('direct_patch');
    expect(pc1Cable.cableType).toBe('Cat6A');
    expect(pc1Cable.waypoints).toEqual([]);

    // 2. Adding a printer in Room A (even close to jack-a1!) prefers FREE jack-a2 instead of full jack-a1
    const prt1Id = usePlannerStore.getState().addElement('printer', 175, 180);
    site = usePlannerStore.getState().sites[0];
    const prt1 = site.elements.find((e) => e.id === prt1Id)!;
    const prt1Cable = site.cables.find((c) => c.targetElementId === prt1Id)!;
    expect(prt1.connectedSwitchId).toBe('jack-a2');
    expect(prt1Cable.sourceSwitchId).toBe('jack-a2');
    expect(prt1Cable.extensionMethod).toBe('direct_patch');

    // Switch SW-01 port count remains strictly 4 (1 + 1 + 2 from the 3 wall jacks — no double counting!)
    const swStats = getSwitchPowerAndPorts(
      site.elements.find((e) => e.id === 'sw-main')!,
      site.elements,
      site.cables
    );
    expect(swStats.usedPorts).toBe(4);

    // 3. Dual RJ45 jack in Room B cleanly accepts both a computer (via catalog) and a printer (via scan placement)
    const pcBId = usePlannerStore.getState().addElementFromCatalog('pc-dell-optiplex-7010', 470, 180);
    const prtBId = await usePlannerStore.getState().placeDiscoveredDeviceOnFloor(
      {
        id: 'dev-prt-room-b',
        scanId: 'scan-b',
        ipAddress: '10.10.1.90',
        macAddress: '00:11:0a:11:22:33',
        hostname: 'PRT-ROOM-B',
        vendor: 'Hewlett Packard (HP Printer)',
        interfaceName: 'en0',
        deviceCategory: 'printer',
        detectedDetails: 'LaserJet Pro M404dn',
        isGateway: false,
        isLocalHost: false,
        isWired: true,
        rttMs: 1.0,
        hops: 0,
        discoveredAt: new Date().toISOString(),
      },
      { floorId: floor.id, roomId: 'rm-b' }
    );
    site = usePlannerStore.getState().sites[0];
    expect(site.elements.find((e) => e.id === pcBId)?.connectedSwitchId).toBe('jack-b-dual');
    expect(site.elements.find((e) => e.id === prtBId)?.connectedSwitchId).toBe('jack-b-dual');
    const dualUsage = getWallJackPortUsage(
      site.elements.find((e) => e.id === 'jack-b-dual')!,
      site
    );
    expect(dualUsage.used).toBe(2);
    expect(dualUsage.capacity).toBe(2);
    expect(dualUsage.available).toBe(0);

    // 4. Computer added outside all rooms is NOT linked to any room wall jack
    const outsidePcId = usePlannerStore.getState().addElement('computer', 760, 420);
    site = usePlannerStore.getState().sites[0];
    expect(site.elements.find((e) => e.id === outsidePcId)?.connectedSwitchId).toBeUndefined();
    expect(site.cables.find((c) => c.targetElementId === outsidePcId)).toBeUndefined();
    expect(findBestRoomWallJackForEndpoint({ x: 760, y: 420 }, site)).toBeNull();

    // 5. Moving that outside computer into Room B auto-links it to Room B's jack
    usePlannerStore.getState().commitElementPosition(outsidePcId, 760, 420, 500, 190);
    site = usePlannerStore.getState().sites[0];
    expect(site.elements.find((e) => e.id === outsidePcId)?.connectedSwitchId).toBe('jack-b-dual');
    expect(site.cables.find((c) => c.targetElementId === outsidePcId)?.sourceSwitchId).toBe(
      'jack-b-dual'
    );

    // 6. Moving pc1 from Room A into Room B re-patches it from jack-a1 to jack-b-dual
    usePlannerStore.getState().commitElementPosition(pc1Id, 160, 170, 520, 210);
    site = usePlannerStore.getState().sites[0];
    expect(site.elements.find((e) => e.id === pc1Id)?.connectedSwitchId).toBe('jack-b-dual');
    expect(site.cables.find((c) => c.targetElementId === pc1Id)?.sourceSwitchId).toBe(
      'jack-b-dual'
    );

    // 7. Single undo step cleanly removes newly added computer + its auto-created patch cord together
    const pcUndoId = usePlannerStore.getState().addElement('computer', 160, 170);
    site = usePlannerStore.getState().sites[0];
    expect(site.elements.some((e) => e.id === pcUndoId)).toBe(true);
    expect(site.cables.some((c) => c.targetElementId === pcUndoId)).toBe(true);
    usePlannerStore.getState().undo();
    site = usePlannerStore.getState().sites[0];
    expect(site.elements.some((e) => e.id === pcUndoId)).toBe(false);
    expect(site.cables.some((c) => c.targetElementId === pcUndoId)).toBe(false);
  });

  it('converts colors to print-calibrated CMYK (FOGRA39 TIL <= 300%, K-only text) and builds true DeviceCMYK PDF binaries with crop marks and Internal Report Agent drafting/review/approval', async () => {
    // 1. Print-calibrated CMYK conversion
    const white = rgbToCmyk(255, 255, 255);
    expect(white).toEqual({ c: 0, m: 0, y: 0, k: 0, totalInk: 0 });

    // Near-black Arabic text must print on K-only plate (zero CMY registration blur)
    const crispText = rgbToCmyk(15, 15, 15);
    expect(crispText.c).toBe(0);
    expect(crispText.m).toBe(0);
    expect(crispText.y).toBe(0);
    expect(crispText.k).toBeGreaterThanOrEqual(90);

    // Rich dark navy theme color respects FOGRA39 Total Ink Limit <= 300%
    const navy = hexToCmyk('#0f2a52');
    expect(navy.totalInk).toBeLessThanOrEqual(300);
    expect(navy.c).toBeGreaterThan(50);

    // RGBA -> CMYK buffer conversion
    const sampleRgba = new Uint8ClampedArray([
      255, 255, 255, 255, // white -> 0,0,0,0
      10, 10, 10, 255, // crisp black text -> 0,0,0,K
      15, 42, 82, 255, // navy
      0, 0, 0, 0, // transparent over white -> 0,0,0,0
    ]);
    const cmykBuf = rgbaBufferToCmykBuffer(sampleRgba);
    expect(cmykBuf.length).toBe(16);
    expect(Array.from(cmykBuf.slice(0, 4))).toEqual([0, 0, 0, 0]);
    expect(cmykBuf[4]).toBe(0);
    expect(cmykBuf[5]).toBe(0);
    expect(cmykBuf[6]).toBe(0);
    expect(cmykBuf[7]).toBeGreaterThan(230);
    expect(Array.from(cmykBuf.slice(12, 16))).toEqual([0, 0, 0, 0]);

    // 2. True DeviceCMYK PDF 1.4 binary generation (Portrait + Landscape + Crop Marks/BleedBox)
    const compressed = await compressZlibDeflate(cmykBuf);
    expect(compressed.length).toBeGreaterThan(6);
    const portraitPts = getPdfPagePoints('A4', 'portrait');
    const landscapePts = getPdfPagePoints('A4', 'landscape');
    expect(portraitPts.widthPt).toBeCloseTo(595.28, 1);
    expect(landscapePts.widthPt).toBeCloseTo(841.89, 1);

    const pdfBytes = assembleCmykPagesToPdf(
      [
        {
          width: 2,
          height: 2,
          pageWidthPt: portraitPts.widthPt,
          pageHeightPt: portraitPts.heightPt,
          compressedCmykBytes: compressed,
        },
      ],
      {
        title: 'تقرير هندسي معتمد',
        author: 'فريق الشبكات',
        includeCropMarksAndBleed: true,
      }
    );
    const pdfAscii = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfAscii.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfAscii).toContain('/ColorSpace /DeviceCMYK');
    expect(pdfAscii).toContain('/Filter /FlateDecode');
    expect(pdfAscii).toContain('/OutputIntent');
    expect(pdfAscii).toContain('/S /GTS_PDFX');
    expect(pdfAscii).toContain('FOGRA39');
    expect(pdfAscii).toContain('/TrimBox');
    expect(pdfAscii).toContain('/BleedBox');
    expect(pdfAscii).toContain('0 0 0 1 K');
    expect(pdfAscii).toContain('%%EOF');

    // Page number formatting modes
    expect(formatReportPageNumber(2, 12, 'arabic_slash')).toBe('٢ / ١٢');
    expect(formatReportPageNumber(2, 12, 'latin_slash')).toBe('2 / 12');
    expect(formatReportPageNumber(2, 12, 'arabic_word')).toBe('صفحة ٢ من ١٢');
    expect(formatReportPageNumber(2, 12, 'number_only')).toBe('٢');

    // 3. Report Templates, Skills & Internal Report Writing/Review/Approval Agent
    expect(REPORT_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    expect(PROFESSIONAL_REPORT_SKILLS.length).toBeGreaterThanOrEqual(5);

    const demoSite = createDemoSite();
    const subs: SubFacility[] = [{ id: demoSite.subFacilityId || 'subfac-main', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 }];
    const ctx = { facility: defaultDemoFacility, subFacilities: subs, sites: [demoSite] };

    // Start with an intentionally flawed config (RGB, no draft, no blueprints, informal word "رنج", bad font sizes)
    const flawedCfg = {
      ...createDefaultReportWizardConfig(defaultDemoFacility, [demoSite]),
      reportTitle: 'تقرير رنج',
      colorProfile: 'rgb_screen' as const,
      selectedFloorIds: [],
      bodySizePt: 7,
      sections: [],
    };

    const initialReview = reviewReportWithAgent(flawedCfg, ctx);
    expect(initialReview.readyForApproval).toBe(false);
    expect(initialReview.score).toBeLessThan(75);
    expect(initialReview.issues.some((i) => i.autoFixAction === 'generate_draft')).toBe(true);
    expect(initialReview.issues.some((i) => i.autoFixAction === 'include_blueprints')).toBe(true);
    expect(initialReview.issues.some((i) => i.autoFixAction === 'enable_cmyk')).toBe(true);
    expect(initialReview.issues.some((i) => i.autoFixAction === 'clean_terminology')).toBe(true);

    // Internal Agent command: auto-fix all issues & generate real draft sections
    const afterFix = handleInternalAgentCommand('أصلح الملاحظات', flawedCfg, ctx);
    expect(afterFix.nextConfig.colorProfile).toBe('cmyk_fogra39');
    expect(afterFix.nextConfig.selectedFloorIds).toContain(demoSite.id);
    expect(afterFix.nextConfig.sections.length).toBeGreaterThanOrEqual(3);
    expect(afterFix.nextConfig.reportTitle).not.toContain('رنج');
    expect(afterFix.nextConfig.reportTitle).toContain('نطاق IP');
    expect(afterFix.review.readyForApproval).toBe(true);
    expect(afterFix.review.score).toBeGreaterThanOrEqual(85);

    // Internal Agent command: approve report formally
    const afterApprove = handleInternalAgentCommand('اعتمد التقرير', afterFix.nextConfig, ctx);
    expect(afterApprove.nextConfig.approvalStatus).toBe('approved');
    expect(afterApprove.nextConfig.approvedAtIso).toBeTruthy();

    // Direct draft generation & cover rendering sanity check on mock canvas
    const draft = generateReportDraftWithAgent(afterApprove.nextConfig, ctx);
    expect(draft.some((s) => s.skillId === 'exec-summary')).toBe(true);
    const cleaned = applyAgentAutoFix(flawedCfg, 'clean_terminology', ctx);
    expect(cleaned.reportTitle).toContain('نطاق IP');

    const drawOps: string[] = [];
    const mockCtx = {
      save: () => { },
      restore: () => { },
      beginPath: () => { },
      closePath: () => { },
      moveTo: () => { },
      lineTo: () => { },
      quadraticCurveTo: () => { },
      arcTo: () => { },
      rect: () => { },
      fillRect: () => drawOps.push('fillRect'),
      strokeRect: () => drawOps.push('strokeRect'),
      fill: () => drawOps.push('fill'),
      stroke: () => drawOps.push('stroke'),
      fillText: () => drawOps.push('text'),
      measureText: (txt: string) => ({ width: txt.length * 7 }),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      direction: 'rtl',
      textAlign: 'right',
      textBaseline: 'top',
    } as unknown as CanvasRenderingContext2D;

    const compReport = buildComprehensiveEntityReport({
      facility: defaultDemoFacility,
      subFacilities: subs,
      sites: [demoSite],
    });
    drawReportCoverOnCanvas(mockCtx, 792, 1120, afterApprove.nextConfig, compReport, null);
    expect(drawOps.filter((o) => o === 'text').length).toBeGreaterThan(5);
  });

  it('adds report logos with transparent backgrounds: preserves native alpha, strips solid white edges while keeping interior white details, and draws zero opaque box behind logo on dark/split covers', () => {
    const demoSite = createDemoSite();
    const defaultCfg = createDefaultReportWizardConfig(defaultDemoFacility, [demoSite]);
    expect(defaultCfg.logoTransparentBg).toBe(true);

    // Helper to create a WxH RGBA image filled with a color
    const makeRgba = (w: number, h: number, r: number, g: number, b: number, a: number) => {
      const buf = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        buf[i * 4] = r;
        buf[i * 4 + 1] = g;
        buf[i * 4 + 2] = b;
        buf[i * 4 + 3] = a;
      }
      return buf;
    };
    const setPx = (buf: Uint8ClampedArray, w: number, x: number, y: number, r: number, g: number, b: number, a: number) => {
      const off = (y * w + x) * 4;
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
      buf[off + 3] = a;
    };
    const alphaAt = (buf: Uint8ClampedArray, w: number, x: number, y: number) => buf[(y * w + x) * 4 + 3];

    // Case 1: Already transparent PNG with white emblem in center -> untouched (white emblem preserved)
    const transparentLogo = makeRgba(16, 16, 0, 0, 0, 0);
    for (let y = 5; y <= 10; y++) {
      for (let x = 5; x <= 10; x++) {
        setPx(transparentLogo, 16, x, y, 255, 255, 255, 255);
      }
    }
    const res1 = stripSolidBackgroundFromRgba(transparentLogo, 16, 16);
    expect(res1.alreadyTransparent).toBe(true);
    expect(res1.modified).toBe(false);
    expect(alphaAt(transparentLogo, 16, 0, 0)).toBe(0);
    expect(alphaAt(transparentLogo, 16, 7, 7)).toBe(255);

    // Case 2: Solid white JPG background with a dark ring emblem and an ENCLOSED white center ->
    // outer white becomes alpha=0, dark ring and enclosed interior white remain alpha=255
    const whiteBgLogo = makeRgba(20, 20, 255, 255, 255, 255);
    for (let y = 4; y <= 15; y++) {
      for (let x = 4; x <= 15; x++) {
        const isRingBorder = x <= 6 || x >= 13 || y <= 6 || y >= 13;
        if (isRingBorder) {
          setPx(whiteBgLogo, 20, x, y, 15, 42, 82, 255);
        }
      }
    }
    const res2 = stripSolidBackgroundFromRgba(whiteBgLogo, 20, 20, { tolerance: 38 });
    expect(res2.alreadyTransparent).toBe(false);
    expect(res2.modified).toBe(true);
    expect(alphaAt(whiteBgLogo, 20, 0, 0)).toBe(0); // outer white stripped
    expect(alphaAt(whiteBgLogo, 20, 2, 10)).toBe(0); // outer white stripped
    expect(alphaAt(whiteBgLogo, 20, 5, 10)).toBe(255); // dark ring preserved
    expect(alphaAt(whiteBgLogo, 20, 10, 10)).toBe(255); // enclosed interior white preserved!
    expect(res2.contentBounds).toEqual({ minX: 4, minY: 4, maxX: 15, maxY: 15 });

    // Case 3: Intentional solid colored square badge -> protected by default, stripped only when stripAnyCornerColor=true
    const blueBadge = makeRgba(16, 16, 29, 78, 216, 255);
    for (let y = 5; y <= 10; y++) {
      for (let x = 5; x <= 10; x++) {
        setPx(blueBadge, 16, x, y, 255, 255, 255, 255);
      }
    }
    const res3Default = stripSolidBackgroundFromRgba(blueBadge, 16, 16);
    expect(res3Default.modified).toBe(false);
    expect(alphaAt(blueBadge, 16, 0, 0)).toBe(255);

    const res3ForceColor = stripSolidBackgroundFromRgba(blueBadge, 16, 16, {
      stripAnyCornerColor: true,
    });
    expect(res3ForceColor.modified).toBe(true);
    expect(alphaAt(blueBadge, 16, 0, 0)).toBe(0);
    expect(alphaAt(blueBadge, 16, 8, 8)).toBe(255);

    // Case 4: Cover renderer on dark_blueprint & modern_split draws logo directly with ZERO white backdrop box
    const fillStylesAtFill: string[] = [];
    let drawImageCalls = 0;
    const mockLogoCtx = {
      save: () => { },
      restore: () => { },
      beginPath: () => { },
      closePath: () => { },
      moveTo: () => { },
      lineTo: () => { },
      quadraticCurveTo: () => { },
      arcTo: () => { },
      rect: () => { },
      fillRect: () => { },
      strokeRect: () => { },
      fill: function (this: { fillStyle: string }) {
        fillStylesAtFill.push(String(this.fillStyle));
      },
      stroke: () => { },
      fillText: () => { },
      drawImage: () => {
        drawImageCalls++;
      },
      measureText: (txt: string) => ({ width: txt.length * 7 }),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      direction: 'rtl',
      textAlign: 'right',
      textBaseline: 'top',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
    } as unknown as CanvasRenderingContext2D;

    const fakeLogoImg = {
      naturalWidth: 240,
      naturalHeight: 120,
      width: 240,
      height: 120,
    } as unknown as HTMLImageElement;
    const subs: SubFacility[] = [
      { id: demoSite.subFacilityId || 'subfac-main', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 },
    ];
    const compReport = buildComprehensiveEntityReport({
      facility: defaultDemoFacility,
      subFacilities: subs,
      sites: [demoSite],
    });

    for (const coverStyle of ['dark_blueprint', 'modern_split'] as const) {
      fillStylesAtFill.length = 0;
      drawImageCalls = 0;
      drawReportCoverOnCanvas(
        mockLogoCtx,
        792,
        1120,
        { ...defaultCfg, coverStyle },
        compReport,
        fakeLogoImg
      );
      expect(drawImageCalls).toBe(1);
      expect(fillStylesAtFill).not.toContain('rgba(255,255,255,0.95)');
    }
  });

  it('houses switches inside racks with electrical PDU power only and blocks direct network/data cables to or from racks', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const activeId = usePlannerStore.getState().activeSiteId;

    // Clear demo elements to test from a clean floor
    usePlannerStore.setState((s) => ({
      sites: s.sites.map((fl) =>
        fl.id === activeId ? { ...fl, elements: [], cables: [], rooms: [] } : fl
      ),
    }));

    // 1. Add Rack + Switch -> Switch auto-mounts INSIDE Rack with AC PDU power only (zero data cables)
    const rack1Id = usePlannerStore.getState().addElement('rack', 200, 200);
    const sw1Id = usePlannerStore.getState().addElement('switch', 240, 210);
    const jack1Id = usePlannerStore.getState().addElement('wallJack', 500, 260);
    const ap1Id = usePlannerStore.getState().addElement('wifiAp', 520, 340);

    let site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    const rack1 = site.elements.find((e) => e.id === rack1Id)!;
    const sw1 = site.elements.find((e) => e.id === sw1Id)!;
    const jack1 = site.elements.find((e) => e.id === jack1Id)!;

    expect(sw1.rackId).toBe(rack1Id);
    expect(sw1.rackPowerSource).toBe('rack_pdu');
    expect(site.cables).toHaveLength(0);

    // 2. Network cable rules strictly reject Rack as either source or target
    expect(isNetworkCableAllowedBetween(rack1, jack1)).toBe(false);
    expect(isNetworkCableAllowedBetween(sw1, rack1)).toBe(false);
    expect(isNetworkCableAllowedBetween(sw1, jack1)).toBe(true);

    // Default connectable sources exclude Racks
    const defaultSources = getBuildingConnectableSources(site, usePlannerStore.getState().sites);
    expect(defaultSources.some((o) => o.element.id === rack1Id)).toBe(false);
    expect(defaultSources.some((o) => o.element.id === sw1Id)).toBe(true);

    // Attempting to start/finish/auto-connect/update a network cable to/from Rack is blocked
    usePlannerStore.getState().startCableFromSwitch(rack1Id);
    expect(usePlannerStore.getState().cableDraft).toBeNull();

    usePlannerStore.getState().startCableFromSwitch(sw1Id);
    usePlannerStore.getState().finishCableAtElement(rack1Id);
    expect(usePlannerStore.getState().cableDraft).toBeNull();

    usePlannerStore.getState().autoConnectCable(jack1Id, rack1Id);
    usePlannerStore.getState().autoConnectCable(sw1Id, rack1Id);
    usePlannerStore.getState().autoConnectCable(ap1Id, rack1Id);
    usePlannerStore.getState().updateElement(jack1Id, { connectedSwitchId: rack1Id });

    site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    expect(site.cables).toHaveLength(0);
    expect(site.elements.find((e) => e.id === jack1Id)?.connectedSwitchId).toBeUndefined();

    // 3. Connecting Wall Jack & AP to the SWITCH inside the Rack succeeds & updates Rack PDU power load
    usePlannerStore.getState().autoConnectCable(jack1Id, sw1Id);
    usePlannerStore.getState().autoConnectCable(ap1Id, sw1Id);
    site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    expect(site.cables).toHaveLength(2);
    expect(site.cables.every((c) => c.sourceSwitchId === sw1Id)).toBe(true);

    const pduSummary = computeRackPowerSummary(
      site.elements.find((e) => e.id === rack1Id)!,
      site.elements,
      site.cables
    );
    expect(pduSummary.mountedSwitches).toHaveLength(1);
    expect(pduSummary.pduUsedOutlets).toBe(1);
    // 24P switch chassis (~35W) + 15W AP PoE = 50W electrical AC load from Rack PDU
    expect(pduSummary.totalElectricalWatts).toBe(50);

    // 4. Dragging Switch onto a second Rack mounts it inside Rack 2 via PDU power
    const rack2Id = usePlannerStore.getState().addElement('rack', 700, 200);
    usePlannerStore.getState().commitElementPosition(sw1Id, 240, 210, 710, 205);
    site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    expect(site.elements.find((e) => e.id === sw1Id)?.rackId).toBe(rack2Id);
    expect(site.elements.find((e) => e.id === sw1Id)?.rackPowerSource).toBe('rack_pdu');

    // 5. Legacy project sanitizer converts Switch<->Rack data cables into PDU mounts and re-homes WallJack->Rack cables to the Rack's Switch
    const legacySite: SiteFloorPlan = {
      ...site,
      id: 'fl-legacy-rack',
      elements: [
        { id: 'rk-leg', type: 'rack', name: 'MDF-OLD', x: 100, y: 100, rackUnits: 24 },
        { id: 'sw-leg', type: 'switch', name: 'SW-OLD', x: 140, y: 100, ports: 24, connectedSwitchId: 'rk-leg' },
        { id: 'jk-leg', type: 'wallJack', name: 'J-01', x: 320, y: 140, connectedSwitchId: 'rk-leg' },
      ],
      cables: [
        { id: 'c-sw-rk', sourceSwitchId: 'rk-leg', targetElementId: 'sw-leg', waypoints: [], cableType: 'Cat6' },
        { id: 'c-jk-rk', sourceSwitchId: 'rk-leg', targetElementId: 'jk-leg', waypoints: [], cableType: 'Cat6' },
      ],
    };
    const cleanedSites = sanitizeRackDataCablesAcrossSites([legacySite]);
    const cleaned = cleanedSites[0];
    const cleanedSw = cleaned.elements.find((e) => e.id === 'sw-leg')!;
    const cleanedJk = cleaned.elements.find((e) => e.id === 'jk-leg')!;
    expect(cleanedSw.rackId).toBe('rk-leg');
    expect(cleanedSw.rackPowerSource).toBe('rack_pdu');
    expect(cleanedSw.connectedSwitchId).toBeUndefined();
    expect(cleaned.cables.some((c) => c.sourceSwitchId === 'rk-leg' || c.targetElementId === 'rk-leg')).toBe(false);
    expect(cleaned.cables).toHaveLength(1);
    expect(cleaned.cables[0].sourceSwitchId).toBe('sw-leg');
    expect(cleaned.cables[0].targetElementId).toBe('jk-leg');
    expect(cleanedJk.connectedSwitchId).toBe('sw-leg');
  });

  it('supports floor-standing cabinets and elevated wall-mounted cabinets, and mounts servers physically inside racks in store, BOM, and 2.5D Isometric view', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const activeId = usePlannerStore.getState().activeSiteId;

    usePlannerStore.setState((s) => ({
      sites: s.sites.map((fl) =>
        fl.id === activeId ? { ...fl, elements: [], cables: [], rooms: [] } : fl
      ),
    }));

    // 1. Add a Wall-Mounted Cabinet (12U) and a Floor-Standing Cabinet (42U)
    const wallRackId = usePlannerStore.getState().addElement('rack', 160, 160, {
      rackMountType: 'wall_mounted',
      rackUnits: 12,
    });
    const floorRackId = usePlannerStore.getState().addElement('rack', 320, 160, {
      rackMountType: 'floor_standing',
      rackUnits: 42,
    });

    // 2. Add a Server (placed closer to wallRack, yet still prefers Floor-Standing Cabinet!) + Switch inside Floor Cabinet
    const srvId = usePlannerStore.getState().addElement('server', 200, 180);
    const swId = usePlannerStore.getState().addElement('switch', 340, 175);

    let site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    const wallRack = site.elements.find((e) => e.id === wallRackId)!;
    const floorRack = site.elements.find((e) => e.id === floorRackId)!;
    const srv = site.elements.find((e) => e.id === srvId)!;
    const sw = site.elements.find((e) => e.id === swId)!;

    expect(resolveRackMountType(wallRack)).toBe('wall_mounted');
    expect(wallRack.rackUnits).toBe(12);
    expect(resolveRackMountType(floorRack)).toBe('floor_standing');
    expect(floorRack.rackUnits).toBe(42);

    // Server mounts inside the Floor-Standing Cabinet via PDU power only
    expect(srv.rackId).toBe(floorRackId);
    expect(srv.serverFormFactor).toBe('rackmount');
    expect(srv.rackPowerSource).toBe('rack_pdu');
    expect(sw.rackId).toBe(floorRackId);

    // 3. Switching a rack from floor_standing to wall_mounted automatically adapts its rackUnits to valid wall-mount range
    const tempRackId = usePlannerStore.getState().addElement('rack', 520, 160, {
      rackMountType: 'floor_standing',
      rackUnits: 42,
    });
    usePlannerStore.getState().updateElement(tempRackId, { rackMountType: 'wall_mounted' });
    site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    const switchedRack = site.elements.find((e) => e.id === tempRackId)!;
    expect(switchedRack.rackMountType).toBe('wall_mounted');
    expect(switchedRack.rackUnits).toBe(12);

    // Remove temp rack before BOM & 2.5D check
    usePlannerStore.setState((s) => ({
      sites: s.sites.map((fl) =>
        fl.id === activeId
          ? { ...fl, elements: fl.elements.filter((e) => e.id !== tempRackId) }
          : fl
      ),
    }));
    site = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;

    // 4. BOM separates Floor-Standing Cabinets and Wall-Mounted Cabinets cleanly
    const bom = generateBomReport(site);
    const floorRackBom = bom.lineItems.find((li) => li.id === 'bom-racks-floor');
    const wallRackBom = bom.lineItems.find((li) => li.id === 'bom-racks-wall');
    expect(floorRackBom?.quantity).toBe(1);
    expect(wallRackBom?.quantity).toBe(1);

    // 5. 2.5D Isometric mounts BOTH Switch AND Server physically inside the Floor-Standing Cabinet
    //    and renders the Wall-Mounted Cabinet elevated above the floor!
    const isoScene = buildIsometricBuildingScene([site], {
      allSites: [site],
      wallHeight: 38,
      rotationDeg: 0,
    });
    const equip = isoScene.floors[0].equipment;
    const isoFloorRack = equip.find((e) => e.element.id === floorRackId)!;
    const isoWallRack = equip.find((e) => e.element.id === wallRackId)!;
    const isoSw = equip.find((e) => e.element.id === swId)!;
    const isoSrv = equip.find((e) => e.element.id === srvId)!;

    expect(isoFloorRack.rackMountType).toBe('floor_standing');
    expect(isoWallRack.rackMountType).toBe('wall_mounted');
    expect(isoFloorRack.mountedSwitchesCount).toBe(1);
    expect(isoFloorRack.mountedServersCount).toBe(1);
    expect(isoFloorRack.mountedDeviceCount).toBe(2);

    // Both Switch & Server mount inside the Floor Cabinet (Switch above Server, both strictly inside cabinet bounds)
    expect(isoSw.mountedInRackId).toBe(floorRackId);
    expect(isoSrv.mountedInRackId).toBe(floorRackId);
    expect(isoSw.rackSlotIndex).toBe(0);
    expect(isoSrv.rackSlotIndex).toBe(1);
    expect(isoSw.baseCenter.x).toBeCloseTo(isoFloorRack.baseCenter.x, 1);
    expect(isoSrv.baseCenter.x).toBeCloseTo(isoFloorRack.baseCenter.x, 1);
    expect(isoSw.topCenter.y).toBeLessThan(isoSrv.topCenter.y);
    expect(isoSrv.baseCenter.y).toBeLessThanOrEqual(isoFloorRack.baseCenter.y);
    expect(isoSw.topCenter.y).toBeGreaterThanOrEqual(isoFloorRack.topCenter.y);

    // Painter's order: rack chassis renders before BOTH switch and server so both appear inside the glass door
    const rackIdx = equip.findIndex((e) => e.element.id === floorRackId);
    expect(equip.findIndex((e) => e.element.id === swId)).toBeGreaterThan(rackIdx);
    expect(equip.findIndex((e) => e.element.id === srvId)).toBeGreaterThan(rackIdx);

    // Wall-mounted cabinet is elevated up on the wall (smaller baseCenter.y than floor cabinet at same Y when comparing height above floor)
    const wallRackHeightPx = isoWallRack.baseCenter.y - isoWallRack.topCenter.y;
    const floorRackHeightPx = isoFloorRack.baseCenter.y - isoFloorRack.topCenter.y;
    expect(wallRackHeightPx).toBeLessThan(floorRackHeightPx);
  });

  it('drags a room together with ALL points (bound, unbound, or stale-roomId), desks, building accessories, interior walls, annotations, and cable waypoints in single drag and multi-select/arrow moves', () => {
    const baseFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-room-drag-all',
      pixelsPerMeter: 25,
      rooms: [
        { id: 'rm-a', name: 'غرفة أ', x: 100, y: 100, width: 220, height: 180 },
        { id: 'rm-b', name: 'غرفة ب', x: 320, y: 100, width: 200, height: 180 },
      ],
      elements: [
        // Bound wall jack inside rm-a
        { id: 'jk-bound', type: 'wallJack', name: 'J-01', x: 130, y: 112, roomId: 'rm-a' },
        // Unbound wall jack inside rm-a (no roomId, like legacy/real project rooms)
        { id: 'jk-unbound', type: 'wallJack', name: 'J-02', x: 200, y: 274 },
        // Stale-roomId orphaned point sitting inside rm-a while stale roomId points to far-away rm-b
        { id: 'pc-orphan', type: 'computer', name: 'PC-01', x: 180, y: 190, roomId: 'rm-b' },
        // Switch in rm-b right near shared wall (strictly inside rm-b) -> MUST NOT move when rm-a moves!
        { id: 'sw-b', type: 'switch', name: 'SW-B', x: 334, y: 150, ports: 24, roomId: 'rm-b' },
      ],
      desks: [
        { id: 'dsk-a', name: 'مكتب 1', x: 150, y: 160, width: 44, height: 24, rotationDeg: 0, requiredJacks: 2 },
      ],
      buildingSymbols: [
        { id: 'door-a', symbolType: 'door_single', name: 'باب', x: 210, y: 280, width: 32, height: 32, rotationDeg: 0 },
        { id: 'hvac-a', symbolType: 'hvac_unit', name: 'تكييف', x: 140, y: 220, width: 28, height: 28, rotationDeg: 0 },
        { id: 'win-b', symbolType: 'window', name: 'نافذة ب', x: 420, y: 100, width: 36, height: 10, rotationDeg: 0, roomId: 'rm-b' },
      ],
      annotations: [
        { id: 'ann-a', kind: 'text', text: 'ملاحظة أ', x: 160, y: 130, width: 80, height: 24 },
      ],
      walls: [
        // Interior partition wall strictly inside rm-a
        { id: 'wall-in-a', x1: 210, y1: 110, x2: 210, y2: 260 },
        // Exterior long wall spanning outside rm-a -> MUST NOT move
        { id: 'wall-outer', x1: 80, y1: 80, x2: 560, y2: 80 },
      ],
      cables: [
        // Cable from sw-b (outside rm-a) to jk-bound (inside rm-a) with one interior waypoint and one exterior waypoint
        {
          id: 'cab-a',
          sourceSwitchId: 'sw-b',
          targetElementId: 'jk-bound',
          cableType: 'Cat6',
          waypoints: [
            { x: 334, y: 112 }, // outside rm-a (in rm-b) -> stays put
            { x: 240, y: 112 }, // inside rm-a -> moves with rm-a!
          ],
        },
      ],
    };

    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-drag', name: 'المبنى', code: 'B1', floorsCount: 1 }],
      sites: [baseFloor],
      activeSubFacilityId: 'sub-drag',
      activeSiteId: baseFloor.id,
      past: [],
      future: [],
    });

    // 1. Single-room drag of rm-a by (+50, +30)
    const membershipA = collectRoomMoveMembership(baseFloor, 'rm-a');
    expect(membershipA.elementIds).toEqual(expect.arrayContaining(['jk-bound', 'jk-unbound', 'pc-orphan']));
    expect(membershipA.elementIds).not.toContain('sw-b');
    expect(membershipA.deskIds).toContain('dsk-a');
    expect(membershipA.symbolIds).toEqual(expect.arrayContaining(['door-a', 'hvac-a']));
    expect(membershipA.symbolIds).not.toContain('win-b');
    expect(membershipA.annotationIds).toContain('ann-a');
    expect(membershipA.wallIds).toContain('wall-in-a');
    expect(membershipA.wallIds).not.toContain('wall-outer');
    expect(membershipA.cableWaypointIndices['cab-a']).toEqual([1]);

    usePlannerStore.getState().moveRoomWithContents('rm-a', 20, 10, membershipA, false);
    usePlannerStore.getState().moveRoomWithContents('rm-a', 30, 20, membershipA, false);
    usePlannerStore.getState().commitRoomMoveWithContents('rm-a', 50, 30, membershipA);

    let after = usePlannerStore.getState().sites[0];
    expect(after.rooms.find((r) => r.id === 'rm-a')).toMatchObject({ x: 150, y: 130 });
    expect(after.elements.find((e) => e.id === 'jk-bound')).toMatchObject({ x: 180, y: 142, roomId: 'rm-a' });
    expect(after.elements.find((e) => e.id === 'jk-unbound')).toMatchObject({ x: 250, y: 304, roomId: 'rm-a' });
    expect(after.elements.find((e) => e.id === 'pc-orphan')).toMatchObject({ x: 230, y: 220, roomId: 'rm-a' });
    expect(after.desks.find((d) => d.id === 'dsk-a')).toMatchObject({ x: 200, y: 190, roomId: 'rm-a' });
    expect((after.buildingSymbols ?? []).find((s) => s.id === 'door-a')).toMatchObject({ x: 260, y: 310, roomId: 'rm-a' });
    expect((after.buildingSymbols ?? []).find((s) => s.id === 'hvac-a')).toMatchObject({ x: 190, y: 250, roomId: 'rm-a' });
    expect((after.annotations ?? []).find((a) => a.id === 'ann-a')).toMatchObject({ x: 210, y: 160, roomId: 'rm-a' });
    expect(after.walls.find((w) => w.id === 'wall-in-a')).toMatchObject({ x1: 260, y1: 140, x2: 260, y2: 290 });
    expect(after.walls.find((w) => w.id === 'wall-outer')).toMatchObject({ x1: 80, y1: 80, x2: 560, y2: 80 });
    expect(after.cables[0].waypoints[0]).toEqual({ x: 334, y: 112 });
    expect(after.cables[0].waypoints[1]).toEqual({ x: 290, y: 142 });
    // Neighboring Room B's switch & window stayed completely fixed
    expect(after.elements.find((e) => e.id === 'sw-b')).toMatchObject({ x: 334, y: 150 });
    expect((after.buildingSymbols ?? []).find((s) => s.id === 'win-b')).toMatchObject({ x: 420, y: 100 });

    // Single Undo restores Room A AND all its points, walls, accessories, and waypoints atomically!
    usePlannerStore.getState().undo();
    after = usePlannerStore.getState().sites[0];
    expect(after.rooms.find((r) => r.id === 'rm-a')).toMatchObject({ x: 100, y: 100 });
    expect(after.elements.find((e) => e.id === 'jk-unbound')).toMatchObject({ x: 200, y: 274 });
    expect(after.walls.find((w) => w.id === 'wall-in-a')).toMatchObject({ x1: 210, y1: 110, x2: 210, y2: 260 });

    // 2. Multi-select / arrow-key moveSelectedItems on room A (even with jk-bound also selected) moves all room A items ONCE!
    usePlannerStore.getState().setSelectedRoom('rm-a');
    usePlannerStore.getState().toggleItemSelection('element', 'jk-bound');
    usePlannerStore.getState().moveSelectedItems(40, -20, true);

    after = usePlannerStore.getState().sites[0];
    expect(after.rooms.find((r) => r.id === 'rm-a')).toMatchObject({ x: 140, y: 80 });
    expect(after.elements.find((e) => e.id === 'jk-bound')).toMatchObject({ x: 170, y: 92 }); // moved ONCE (+40, -20), NOT twice!
    expect(after.elements.find((e) => e.id === 'jk-unbound')).toMatchObject({ x: 240, y: 254 });
    expect((after.buildingSymbols ?? []).find((s) => s.id === 'door-a')).toMatchObject({ x: 250, y: 260 });
    expect(after.walls.find((w) => w.id === 'wall-in-a')).toMatchObject({ x1: 250, y1: 90, x2: 250, y2: 240 });
    expect(after.elements.find((e) => e.id === 'sw-b')).toMatchObject({ x: 334, y: 150 });
  });

  it('fixes building slab sizing (no 1160x720 truncation) and models distinct Building Area vs Outdoor Parking Open Space across 2D, 2.5D, and exports', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الخدمات والمواقف', 'BP', 1);
    const groundSiteId = usePlannerStore.getState().activeSiteId;
    const ppm = usePlannerStore.getState().sites.find((s) => s.id === groundSiteId)!.pixelsPerMeter;

    // 1. Large slab (60m x 40m) must NOT be silently clamped to 1160x720px!
    usePlannerStore.getState().createBuildingFootprint(60, 40);
    const largeFloor = usePlannerStore.getState().sites.find((s) => s.id === groundSiteId)!;
    expect(largeFloor.buildingFootprint?.width).toBe(60 * ppm);
    expect(largeFloor.buildingFootprint?.height).toBe(40 * ppm);

    // 2. Define distinct Building Area (30m x 18m = 540 m²) + Front Parking Open Space (12m depth = 360 m²)
    const frontParking = createDefaultOpenSpaceConfig({
      enabled: true,
      kind: 'parking',
      placement: 'front',
      frontMeters: 12,
    });
    usePlannerStore.getState().createBuildingFootprint(30, 18, { openSpace: frontParking });
    const siteWithParking = usePlannerStore.getState().sites.find((s) => s.id === groundSiteId)!;
    const fp = siteWithParking.buildingFootprint!;
    expect(fp.width).toBe(30 * ppm);
    expect(fp.height).toBe(18 * ppm);

    const osGeom = resolveSiteOpenSpaceGeometry(fp, ppm)!;
    expect(osGeom).toBeTruthy();
    expect(osGeom.buildingAreaM2).toBeCloseTo(540, 1);
    expect(osGeom.openSpaceAreaM2).toBeCloseTo(360, 1);
    expect(osGeom.totalPlotAreaM2).toBeCloseTo(900, 1);
    expect(osGeom.buildingCoveragePercent).toBeCloseTo(60, 1);
    expect(osGeom.openSpacePercent).toBeCloseTo(40, 1);
    expect(osGeom.parkingSpotsCount).toBeGreaterThanOrEqual(10);
    expect(osGeom.stalls.length).toBe(osGeom.computedParkingSpots);
    // Every parking stall must lie strictly inside the outdoor front parking zone and outside the building!
    for (const stall of osGeom.stalls) {
      expect(stall.y).toBeGreaterThanOrEqual(fp.y + fp.height - 0.5);
      expect(stall.y + stall.height).toBeLessThanOrEqual(
        osGeom.totalPlotRect.y + osGeom.totalPlotRect.height + 0.5
      );
      expect(stall.x).toBeGreaterThanOrEqual(osGeom.totalPlotRect.x - 0.5);
      expect(stall.x + stall.width).toBeLessThanOrEqual(
        osGeom.totalPlotRect.x + osGeom.totalPlotRect.width + 0.5
      );
    }

    // Bi-directional area -> depth helper
    expect(computeOpenSpaceDepthFromArea(450, 30, 18, 'front')).toBeCloseTo(15, 1);

    // 3. Floor area summary reports both building utilization AND outdoor parking metrics cleanly
    usePlannerStore.getState().generateRoomsOnActiveFloor(4, 6);
    const populatedGround = usePlannerStore.getState().sites.find((s) => s.id === groundSiteId)!;
    const summary = computeFloorAreaSummary(populatedGround);
    expect(summary.footprintAreaM2).toBeCloseTo(540, 1);
    expect(summary.openSpaceAreaM2).toBeCloseTo(360, 1);
    expect(summary.totalPlotAreaM2).toBeCloseTo(900, 1);
    expect(summary.parkingSpotsCount).toBe(osGeom.parkingSpotsCount);
    expect(summary.hasOpenSpace).toBe(true);
    expect(summary.openSpaceKind).toBe('parking');

    // 4. Print/PDF content bounds enclose the entire parking lot so it never gets cropped
    const exportBounds = getFloorContentBounds(populatedGround, 20)!;
    expect(exportBounds.y + exportBounds.height).toBeGreaterThanOrEqual(
      osGeom.totalPlotRect.y + osGeom.totalPlotRect.height
    );

    // 5. Adding Floor 2 inherits the exact building slab WITHOUT floating ground-floor parking!
    const subId = populatedGround.subFacilityId!;
    usePlannerStore.getState().addSite('الدور الثاني', 'F2', false);
    const allBuildingFloors = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    expect(allBuildingFloors).toHaveLength(2);
    expect(allBuildingFloors[0].buildingFootprint?.openSpace?.enabled).toBe(true);
    expect(allBuildingFloors[1].buildingFootprint?.width).toBe(populatedGround.buildingFootprint?.width);
    expect(allBuildingFloors[1].buildingFootprint?.openSpace).toBeUndefined();

    // Fitting ground floor slab to rooms preserves its outdoor parking config without copying it to Floor 2
    usePlannerStore.getState().switchSite(groundSiteId);
    usePlannerStore.getState().fitBuildingFootprintToBounds(true);
    const afterFitFloors = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === subId)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    expect(afterFitFloors[0].buildingFootprint?.openSpace?.enabled).toBe(true);
    expect(afterFitFloors[1].buildingFootprint?.openSpace).toBeUndefined();

    // 6. 2.5D Isometric scene projects the outdoor parking lot ONLY on ground level (floorIndex === 0)
    const iso = buildIsometricBuildingScene(afterFitFloors, { rotationDeg: 0 });
    expect(iso.floors[0].openSpace).toBeTruthy();
    expect(iso.floors[0].openSpace!.polygon).toHaveLength(4);
    expect(iso.floors[0].openSpace!.stallLines.length).toBeGreaterThan(0);
    expect(iso.floors[1].openSpace).toBeUndefined();

    // 7. 4-side surrounding open space partitions totalPlotRect \ buildingRect with exact area accounting
    const surroundingGeom = resolveSiteOpenSpaceGeometry(
      {
        x: 200,
        y: 200,
        width: 30 * ppm,
        height: 18 * ppm,
        openSpace: {
          enabled: true,
          kind: 'parking',
          placement: 'surrounding',
          frontMeters: 12,
          backMeters: 6,
          rightMeters: 6,
          leftMeters: 6,
        },
      },
      ppm
    )!;
    expect(surroundingGeom.totalPlotWidthM).toBeCloseTo(42, 1);
    expect(surroundingGeom.totalPlotHeightM).toBeCloseTo(36, 1);
    expect(surroundingGeom.totalPlotAreaM2).toBeCloseTo(1512, 1);
    expect(surroundingGeom.openSpaceAreaM2).toBeCloseTo(972, 1);
    const zoneAreaSum = surroundingGeom.zones.reduce((acc, z) => acc + z.areaM2, 0);
    expect(zoneAreaSum).toBeCloseTo(surroundingGeom.openSpaceAreaM2, 1);
  });

  it('moves ALL building accessories added in a room when dragging the room — including orphaned elevationLevel, touching-room stale roomId, corridor/open-space overlaps, and flush/wall-mounted accessories', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'site-acc-drag',
      floorNumber: 1,
      rooms: [
        // Broad open space drawn FIRST (index 0) and touching corridor (index 1)
        { id: 'rm-space', name: 'مساحة مفتوحة', x: 80, y: 80, width: 520, height: 340, zoneKind: 'space' },
        { id: 'rm-corr', name: 'الممر الرئيسي', x: 100, y: 300, width: 420, height: 60, zoneKind: 'corridor' },
        // Concrete office Room B (touching Room C on right at x=300 and corridor on bottom at y=300)
        { id: 'rm-office', name: 'مكتب الخدمات', x: 100, y: 100, width: 200, height: 200 },
        // Neighboring concrete Room C
        { id: 'rm-neighbor', name: 'مكتب مجاور', x: 300, y: 100, width: 200, height: 200 },
      ],
      desks: [],
      elements: [
        // Wall jack on the shared bottom wall between rm-office and rm-corr (should belong to rm-office!)
        { id: 'jk-shared-corr', type: 'wallJack', name: 'J-01', x: 200, y: 300 },
      ],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [
        // 1. Orphaned stale elevationLevel=1 inside ground-level rm-office (no level-1 room exists!)
        { id: 'sym-stale-elev', symbolType: 'staircase', name: 'درج داخلي', x: 180, y: 180, width: 70, height: 60, rotationDeg: 0, elevationLevel: 1 },
        // 2. Stale roomId pointing to touching neighbor rm-neighbor, yet physically strictly inside rm-office (10px inside shared wall!)
        { id: 'sym-stale-neighbor', symbolType: 'hvac_unit', name: 'مكيف سبليت', x: 290, y: 180, width: 44, height: 24, rotationDeg: 0, roomId: 'rm-neighbor', elevationLevel: 0 },
        // 3. Double door placed flush on top wall of rm-office with swing extending outward (center 22px above wall > 18px)
        { id: 'sym-flush-door', symbolType: 'door_double', name: 'باب مزدوج', x: 200, y: 78, width: 76, height: 48, rotationDeg: 0 },
        // 4. Unbound restroom inside rm-office overlapping rm-space (must belong to rm-office, NOT rm-space!)
        { id: 'sym-in-space-overlap', symbolType: 'restroom', name: 'دورة مياه', x: 150, y: 240, width: 64, height: 54, rotationDeg: 0 },
        // 5. Restroom genuinely inside rm-neighbor (must NOT move when dragging rm-office!)
        { id: 'sym-neighbor-only', symbolType: 'restroom', name: 'دورة مياه المجاور', x: 420, y: 200, width: 64, height: 54, rotationDeg: 0, roomId: 'rm-neighbor', elevationLevel: 0 },
        // 6. Exterior staircase sitting mostly outside rm-office on the left (only ~20% edge touch -> must NOT be stolen!)
        { id: 'sym-outside-stair', symbolType: 'staircase_u', name: 'درج خارجي', x: 66, y: 200, width: 100, height: 80, rotationDeg: 0 },
      ],
    };

    usePlannerStore.setState({
      facility: defaultDemoFacility,
      subFacilities: [{ id: 'sub-acc', name: 'المبنى', code: 'BA', floorsCount: 1 }],
      sites: [floor],
      activeSubFacilityId: 'sub-acc',
      activeSiteId: floor.id,
      past: [],
      future: [],
    });

    const membership = collectRoomMoveMembership(floor, 'rm-office');
    expect(membership.symbolIds).toEqual(
      expect.arrayContaining([
        'sym-stale-elev',
        'sym-stale-neighbor',
        'sym-flush-door',
        'sym-in-space-overlap',
      ])
    );
    expect(membership.symbolIds).not.toContain('sym-neighbor-only');
    expect(membership.symbolIds).not.toContain('sym-outside-stair');
    expect(membership.elementIds).toContain('jk-shared-corr');

    // Drag rm-office by (+60, +40) and commit
    usePlannerStore.getState().moveRoomWithContents('rm-office', 60, 40, membership, false);
    usePlannerStore.getState().commitRoomMoveWithContents('rm-office', 60, 40, membership);

    const moved = usePlannerStore.getState().sites[0];
    expect(moved.rooms.find((r) => r.id === 'rm-office')).toMatchObject({ x: 160, y: 140 });
    expect(moved.buildingSymbols?.find((s) => s.id === 'sym-stale-elev')).toMatchObject({
      x: 240,
      y: 220,
      roomId: 'rm-office',
      elevationLevel: 0, // stale elevation healed!
    });
    expect(moved.buildingSymbols?.find((s) => s.id === 'sym-stale-neighbor')).toMatchObject({
      x: 350,
      y: 220,
      roomId: 'rm-office',
    });
    expect(moved.buildingSymbols?.find((s) => s.id === 'sym-flush-door')).toMatchObject({
      x: 260,
      y: 118,
      roomId: 'rm-office',
    });
    expect(moved.buildingSymbols?.find((s) => s.id === 'sym-in-space-overlap')).toMatchObject({
      x: 210,
      y: 280,
      roomId: 'rm-office',
    });
    expect(moved.elements.find((e) => e.id === 'jk-shared-corr')).toMatchObject({
      x: 260,
      y: 340,
      roomId: 'rm-office',
    });
    // Neighbor & outside accessories stayed completely untouched
    expect(moved.buildingSymbols?.find((s) => s.id === 'sym-neighbor-only')).toMatchObject({
      x: 420,
      y: 200,
    });
    expect(moved.buildingSymbols?.find((s) => s.id === 'sym-outside-stair')).toMatchObject({
      x: 66,
      y: 200,
    });

    // Adding an accessory outside then moving it into rm-neighbor via updateBuildingSymbol rebinds roomId cleanly
    const addedPanelId = usePlannerStore.getState().addBuildingSymbol('electrical_panel', 700, 500);
    expect(
      usePlannerStore.getState().sites[0].buildingSymbols?.find((s) => s.id === addedPanelId)?.roomId
    ).toBeUndefined();
    usePlannerStore.getState().updateBuildingSymbol(addedPanelId, { x: 400, y: 160 }, true);
    const rebound = usePlannerStore
      .getState()
      .sites[0]
      .buildingSymbols?.find((s) => s.id === addedPanelId)!;
    expect(rebound.roomId).toBe('rm-neighbor');

    const neighborMem = collectRoomMoveMembership(usePlannerStore.getState().sites[0], 'rm-neighbor');
    expect(neighborMem.symbolIds).toContain(addedPanelId);
  });

  it('prevents floating windows and modals from overlapping each other or covering the selected work area', () => {
    // 1. Smart floating details card avoids Top HUD, Bottom Dock, AND the selected room/item being edited
    const containerW = 1000;
    const containerH = 680;
    const topInset = 64;
    const bottomInset = 76;
    const cardW = 350;
    const cardH = 260;

    // Selected room sits in the bottom-right corner + bottom-left dock occupies bottom-left
    const selectedRoomRect = { x: 620, y: 360, width: 320, height: 220 };
    const bottomLeftLegendRect = { x: 12, y: 480, width: 320, height: 110 };

    const placement = pickNonOverlappingDockCorner({
      containerWidth: containerW,
      containerHeight: containerH,
      cardWidth: cardW,
      cardHeight: cardH,
      topInset,
      bottomInset,
      leftInset: 12,
      rightInset: 12,
      avoidRects: [selectedRoomRect, bottomLeftLegendRect],
      preferredCorner: 'bottom-right',
    });

    // Must NOT stay in bottom-right (over the selected room) or bottom-left (over the legend)!
    expect(placement.corner).not.toBe('bottom-right');
    expect(placement.corner).not.toBe('bottom-left');
    expect(placement.overlapAreaPx2).toBe(0);
    // Strictly inside safe HUD bounds (never overlaps Top HUD or Bottom Dock)
    expect(placement.y).toBeGreaterThanOrEqual(topInset);
    expect(placement.y + Math.min(cardH, placement.maxHeight)).toBeLessThanOrEqual(
      containerH - bottomInset + 1
    );
    expect(
      computeRectIntersectionArea(
        { x: placement.x, y: placement.y, width: cardW, height: cardH },
        selectedRoomRect
      )
    ).toBe(0);

    // 2. Manual drag clamping never lets a floating card drift over the Top HUD or Bottom Dock
    const clampedUp = clampFloatingWindowToSafeArea({
      baseX: 638,
      baseY: 344,
      dx: 0,
      dy: -500,
      cardWidth: cardW,
      cardHeight: cardH,
      containerWidth: containerW,
      containerHeight: containerH,
      topInset,
      bottomInset,
      leftInset: 12,
      rightInset: 12,
    });
    expect(344 + clampedUp.y).toBe(topInset);

    const clampedDown = clampFloatingWindowToSafeArea({
      baseX: 638,
      baseY: 344,
      dx: 0,
      dy: 500,
      cardWidth: cardW,
      cardHeight: cardH,
      containerWidth: containerW,
      containerHeight: containerH,
      topInset,
      bottomInset,
      leftInset: 12,
      rightInset: 12,
    });
    expect(344 + clampedDown.y + cardH).toBe(containerH - bottomInset);

    // 3. Global Single-Active-Modal Exclusivity: opening any modal closes every other modal so zero modals stack!
    const countOpenModals = () => {
      const s = usePlannerStore.getState();
      return (
        Number(s.isBomModalOpen) +
        Number(s.isEntityReportModalOpen) +
        Number(s.isPrintModalOpen) +
        Number(s.isFacilityModalOpen) +
        Number(s.isAdminPanelOpen) +
        Number(Boolean(s.inspectedSpecTarget))
      );
    };

    usePlannerStore.getState().setBomModalOpen(true);
    expect(countOpenModals()).toBe(1);
    expect(usePlannerStore.getState().isBomModalOpen).toBe(true);

    usePlannerStore.getState().setPrintModalOpen(true);
    expect(countOpenModals()).toBe(1);
    expect(usePlannerStore.getState().isPrintModalOpen).toBe(true);
    expect(usePlannerStore.getState().isBomModalOpen).toBe(false);

    usePlannerStore.getState().setInspectedSpecTarget({ kind: 'element', elementId: 'el-1' });
    expect(countOpenModals()).toBe(1);
    expect(usePlannerStore.getState().inspectedSpecTarget).toEqual({
      kind: 'element',
      elementId: 'el-1',
    });
    expect(usePlannerStore.getState().isPrintModalOpen).toBe(false);

    usePlannerStore.getState().openFacilityModal('edit');
    expect(countOpenModals()).toBe(1);
    expect(usePlannerStore.getState().isFacilityModalOpen).toBe(true);
    expect(usePlannerStore.getState().inspectedSpecTarget).toBeNull();

    usePlannerStore.getState().setEntityReportModalOpen(true);
    expect(countOpenModals()).toBe(1);
    expect(usePlannerStore.getState().isEntityReportModalOpen).toBe(true);
    expect(usePlannerStore.getState().isFacilityModalOpen).toBe(false);

    usePlannerStore.getState().setAdminPanelOpen(true);
    expect(countOpenModals()).toBe(1);
    expect(usePlannerStore.getState().isAdminPanelOpen).toBe(true);
    expect(usePlannerStore.getState().isEntityReportModalOpen).toBe(false);

    // Switching workspace page or calling closeAllModals dismisses every open modal cleanly
    usePlannerStore.getState().setActivePage('entityMap');
    expect(countOpenModals()).toBe(0);
    usePlannerStore.getState().setBomModalOpen(true);
    usePlannerStore.getState().closeAllModals();
    expect(countOpenModals()).toBe(0);
  });

  it('upgrades 2.5D Isometric building inspection with architectural wall materials, floor tiles, real doorway wall cutouts, detailed restrooms, and interior wall-hugging cable trunking', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-realistic-25d',
      floorNumber: 1,
      rooms: [
        {
          id: 'rm-office',
          name: 'مكتب المدير التنفيذي',
          x: 60,
          y: 60,
          width: 300,
          height: 220,
          door: { side: 'bottom', offsetRatio: 0.5, widthMeters: 1.0, swing: 'inward', kind: 'single' },
        },
        {
          id: 'rm-srv',
          name: 'غرفة السيرفر والاتصالات',
          x: 380,
          y: 60,
          width: 240,
          height: 220,
        },
        {
          id: 'rm-corridor',
          name: 'ممر الدور الرئيسي',
          zoneKind: 'corridor',
          x: 60,
          y: 280,
          width: 560,
          height: 80,
        },
        {
          id: 'rm-wc',
          name: 'دورة مياه الموظفين',
          x: 640,
          y: 60,
          width: 180,
          height: 160,
        },
      ],
      walls: [
        { id: 'w-free', x1: 640, y1: 240, x2: 820, y2: 240 },
      ],
      desks: [],
      annotations: [],
      buildingSymbols: [
        {
          id: 'sym-win-office',
          symbolType: 'window',
          name: 'نافذة المكتب',
          x: 160,
          y: 60,
          width: 64,
          height: 14,
          rotationDeg: 0,
          roomId: 'rm-office',
        },
        {
          id: 'sym-wc-full',
          symbolType: 'restroom',
          name: 'تجهيز دورة المياه',
          x: 660,
          y: 80,
          width: 120,
          height: 90,
          rotationDeg: 0,
          roomId: 'rm-wc',
        },
      ],
      elements: [
        { id: 'sw-room', type: 'switch', name: 'SW-OFF-01', x: 100, y: 100, roomId: 'rm-office' },
        { id: 'wj-opp', type: 'wallJack', name: 'RJ45-01', x: 325, y: 245, roomId: 'rm-office' },
        { id: 'pc-near', type: 'computer', name: 'PC-EXEC-01', x: 255, y: 245, roomId: 'rm-office' },
      ],
      cables: [
        {
          id: 'cab-room-wall-run',
          sourceSwitchId: 'sw-room',
          targetElementId: 'wj-opp',
          cableType: 'Cat6A',
          color: '#2563eb',
          waypoints: [],
        },
        {
          id: 'cab-dado-patch',
          sourceSwitchId: 'wj-opp',
          targetElementId: 'pc-near',
          cableType: 'Cat6',
          color: '#10b981',
          waypoints: [],
        },
      ],
    };

    // 1. All 4 wall material themes apply distinct realistic wall finishes, solid caps, and baseboards
    const themeWallFills = new Set<string>();
    (Object.keys(ISO_WALL_MATERIAL_THEMES) as IsoWallMaterialTheme[]).forEach((themeKey) => {
      const themedScene = buildIsometricBuildingScene([floor], {
        rotationDeg: 0,
        wallHeight: 38,
        cableRoutingMode: 'wall',
        wallMaterial: themeKey,
      });
      const fl = themedScene.floors[0];
      const offRoom = fl.rooms.find((r) => r.room.id === 'rm-office')!;
      expect(offRoom.wallQuads.length).toBeGreaterThanOrEqual(4);
      expect(offRoom.wallCapQuads?.length).toBeGreaterThanOrEqual(4);
      expect(offRoom.wallDetailQuads?.length).toBeGreaterThanOrEqual(4);
      themeWallFills.add(offRoom.wallQuads[0].fill);

      // Standalone wall also gets solid coping cap + baseboard trim matching the selected wall theme
      expect(fl.walls[0].capQuad).toBeDefined();
      expect(fl.walls[0].baseboardQuad).toBeDefined();
      expect([
        ISO_WALL_MATERIAL_THEMES[themeKey].sunlitFill,
        ISO_WALL_MATERIAL_THEMES[themeKey].shadedFill,
      ]).toContain(fl.walls[0].quad.fill);
    });
    expect(themeWallFills.size).toBe(4);

    // 2. Real doorway & window cutouts split pierced room walls into piers + lintel headers
    const scene = buildIsometricBuildingScene([floor], {
      rotationDeg: 0,
      wallHeight: 38,
      cableRoutingMode: 'wall',
      wallMaterial: 'modern_gypsum',
    });
    const fl = scene.floors[0];
    const officeRoom = fl.rooms.find((r) => r.room.id === 'rm-office')!;
    const srvRoom = fl.rooms.find((r) => r.room.id === 'rm-srv')!;
    const corrRoom = fl.rooms.find((r) => r.room.id === 'rm-corridor')!;
    const wcRoom = fl.rooms.find((r) => r.room.id === 'rm-wc')!;

    // Office room has both a bottom doorway cutout and a top window cutout -> significantly more than 4 unpierced wall quads!
    expect(officeRoom.wallQuads.length).toBeGreaterThan(6);

    // 3. Per-zone architectural floor material & true perspective floor tile grids
    expect(officeRoom.floorMaterial).toBe('wood_parquet');
    expect(srvRoom.floorMaterial).toBe('raised_server');
    expect(corrRoom.floorMaterial).toBe('corridor_stone');
    expect(wcRoom.floorMaterial).toBe('restroom_ceramic');
    expect(officeRoom.floorTileLines?.length).toBeGreaterThanOrEqual(4);
    expect(srvRoom.floorTileLines?.length).toBeGreaterThanOrEqual(6);
    expect(corrRoom.floorTileLines?.length).toBeGreaterThanOrEqual(4);
    expect(wcRoom.floorTileLines?.length).toBeGreaterThanOrEqual(6);
    // Restroom walls receive glossy ceramic wet-zone dado panels in addition to baseboards
    expect(wcRoom.wallDetailQuads?.length).toBeGreaterThanOrEqual(8);

    // 4. Upgraded 3D virtual room door & multi-stall 3D restroom interior fixtures
    const virtualDoor = fl.buildingSymbols.find((s) => s.symbol.id === 'room-door-rm-office')!;
    expect(virtualDoor).toBeDefined();
    expect(virtualDoor.prisms.length).toBeGreaterThanOrEqual(5);
    expect(virtualDoor.detailDots?.length).toBe(1);

    const wcSym = fl.buildingSymbols.find((s) => s.symbol.id === 'sym-wc-full')!;
    expect(wcSym).toBeDefined();
    expect(wcSym.prisms.length).toBeGreaterThanOrEqual(10); // wide restroom renders 2 WC stalls + partitions + vanity + wet wall + floor plinth
    expect(wcSym.detailPolygons?.length).toBeGreaterThanOrEqual(8); // mirror, sinks, toilet basins, dado band
    expect(wcSym.detailLines?.length).toBeGreaterThanOrEqual(8); // full ceramic tile grid

    // 5. Same-room cables hug room interior perimeter walls with realistic PVC/aluminum trunking, shadows, junction elbows & vertical conduit drops
    const wallRunCable = fl.cables.find((c) => c.cable.id === 'cab-room-wall-run')!;
    expect(wallRunCable).toBeDefined();
    expect(wallRunCable.wallMounted).toBe(true);
    expect(wallRunCable.points.length).toBeGreaterThanOrEqual(5); // rises to wall -> traces 2 walls around corner -> drops to opposite wallJack
    expect(wallRunCable.trunkingSegments?.length).toBeGreaterThanOrEqual(2);
    expect(wallRunCable.junctionNodes?.length).toBeGreaterThanOrEqual(1);
    expect(wallRunCable.wallShadowPoints?.length).toBeGreaterThanOrEqual(3);
    expect(wallRunCable.dropSegments?.length).toBe(2);

    // Verify wall-hugging route stays far away from room center (does NOT cut diagonally across the room!)
    const roomCenterIso = officeRoom.labelPoint;
    const minDistToCenter = Math.min(
      ...wallRunCable.points.map((p) => Math.hypot(p.x - roomCenterIso.x, p.y - roomCenterIso.y))
    );
    expect(minDistToCenter).toBeGreaterThan(20);

    // Dado-height short patch cord (wallJack -> computer) rides smoothly at lower dado trunking rail right out of the wallJack
    const dadoCable = fl.cables.find((c) => c.cable.id === 'cab-dado-patch')!;
    expect(dadoCable).toBeDefined();
    expect(dadoCable.wallMounted).toBe(true);
    expect(dadoCable.trunkingSegments?.length).toBeGreaterThanOrEqual(1);
    expect(dadoCable.dropSegments?.length).toBeGreaterThanOrEqual(1);

    // 6. Isometric print config preserves chosen wall material cleanly
    const printCfg = resolveIsometricPrintConfig({ wallMaterial: 'warm_stone' });
    expect(printCfg.wallMaterial).toBe('warm_stone');
  });

  it('builds hyper-realistic 2.5D staircases (straight, L, U, fire stairwell, cylindrical spiral) with depth-sorted glass balustrades and realistic MEP accessories', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-hyper-realistic-accessories',
      floorNumber: 1,
      rooms: [{ id: 'rm-hall', name: 'البهو المركزي', x: 40, y: 40, width: 820, height: 420 }],
      walls: [],
      desks: [],
      annotations: [],
      elements: [],
      cables: [],
      buildingSymbols: [
        { id: 'st-straight', symbolType: 'staircase', name: 'درج مستقيم', x: 120, y: 120, width: 104, height: 60, rotationDeg: 0 },
        { id: 'st-l', symbolType: 'staircase_l', name: 'درج زاوية L', x: 280, y: 130, width: 96, height: 96, rotationDeg: 0 },
        { id: 'st-u', symbolType: 'staircase_u', name: 'درج مزدوج U', x: 440, y: 130, width: 112, height: 86, rotationDeg: 0 },
        { id: 'st-well', symbolType: 'stairwell', name: 'بيت الدرج', x: 620, y: 130, width: 124, height: 96, rotationDeg: 0 },
        { id: 'st-spiral', symbolType: 'spiral_staircase', name: 'درج حلزوني', x: 770, y: 130, width: 78, height: 78, rotationDeg: 0 },
        { id: 'hvac-twin', symbolType: 'hvac_unit', name: 'تشيلر مزدوج', x: 150, y: 310, width: 84, height: 48, rotationDeg: 15 },
        { id: 'elev-main', symbolType: 'elevator', name: 'مصعد رئيسي', x: 300, y: 310, width: 64, height: 64, rotationDeg: 0 },
        { id: 'riser-tel', symbolType: 'riser_shaft', name: 'منور ألياف', x: 420, y: 310, width: 42, height: 42, rotationDeg: 0 },
        { id: 'fire-cab', symbolType: 'fire_safety', name: 'كبينة حريق', x: 520, y: 310, width: 34, height: 20, rotationDeg: 0 },
        { id: 'db-main', symbolType: 'electrical_panel', name: 'لوحة كهرباء MDB', x: 610, y: 310, width: 38, height: 22, rotationDeg: 0 },
        { id: 'gnd-bar', symbolType: 'grounding_point', name: 'نقطة تأريض', x: 700, y: 310, width: 32, height: 26, rotationDeg: 0 },
      ],
    };

    const scene = buildIsometricBuildingScene([floor], { rotationDeg: 0, wallHeight: 40 });
    const byId = (id: string) => scene.floors[0].buildingSymbols.find((s) => s.symbol.id === id)!;

    // 1. Straight staircase: 12 monolithic steps + BOTH back & front glass balustrades/cheeks + handrails
    const straight = byId('st-straight');
    expect(straight.prisms).toHaveLength(12);
    expect(straight.detailPolygons?.some((p) => p.layer === 'back')).toBe(true);
    expect(straight.detailPolygons?.some((p) => p.layer !== 'back')).toBe(true);
    expect(straight.detailLines?.some((l) => l.layer === 'back')).toBe(true);
    expect(straight.detailLines?.some((l) => l.layer !== 'back')).toBe(true);

    // 2. L-staircase: 6 + 6 steps + cantilevered corner landing + structural corner pier + wrap-around balustrades
    const lStair = byId('st-l');
    expect(lStair.prisms.length).toBeGreaterThanOrEqual(14);
    expect(lStair.detailPolygons?.length).toBeGreaterThanOrEqual(8);
    expect(lStair.detailLines?.length).toBeGreaterThanOrEqual(30);

    // 3. U-staircase: 6 + 6 steps + intermediate landing + 2 rear support piers + wrap-around glass balustrades
    const uStair = byId('st-u');
    expect(uStair.prisms.length).toBeGreaterThanOrEqual(15);
    expect(uStair.detailPolygons?.length).toBeGreaterThanOrEqual(8);
    expect(uStair.detailLines?.length).toBeGreaterThanOrEqual(30);

    // 4. Fire Stairwell (بيت الدرج): U-flights + concrete shaft core walls + 3D fire-door frame + glowing emerald EXIT sign
    const stairwell = byId('st-well');
    expect(stairwell.prisms.length).toBeGreaterThanOrEqual(21);
    expect(stairwell.detailPolygons?.some((p) => p.fill === '#10b981')).toBe(true);

    // 5. Spiral staircase: circular floor flange + 8-sided cylindrical column + 14 true 3D wedge prisms + twin guard cables & helical handrail
    const spiral = byId('st-spiral');
    expect(spiral.prisms.length).toBeGreaterThanOrEqual(17);
    expect(spiral.prisms.some((p) => p.topFace.length >= 8)).toBe(true); // cylindrical column/flange!
    expect(spiral.detailLines?.length).toBeGreaterThanOrEqual(30);

    // 6. Wide twin-fan HVAC chiller: concrete pad + 4 rubber feet + cabinet + 2 cylindrical fan shrouds
    const hvac = byId('hvac-twin');
    expect(hvac.prisms.length).toBeGreaterThanOrEqual(8);
    expect(hvac.detailDots?.length).toBeGreaterThanOrEqual(3); // 2 fan hubs + red disconnect knob

    // 7. Elevator: metallic rooftop penthouse + brushed doors + overhead indicator + hall-call panel
    const elev = byId('elev-main');
    expect(elev.prisms).toHaveLength(2);
    expect(elev.detailPolygons?.length).toBeGreaterThanOrEqual(8);
    expect(elev.detailDots?.length).toBeGreaterThanOrEqual(4);

    // 8. Telecom Riser Shaft: firestop collar + cable ladder rails/rungs + 3 clamped vertical conduits + access door
    const riser = byId('riser-tel');
    expect(riser.detailPolygons?.some((p) => p.fill === '#ea580c')).toBe(true);
    expect(riser.detailLines?.length).toBeGreaterThanOrEqual(9);

    // 9. Fire Cabinet + top alarm strobe + reel & extinguisher; MDB Panel + DIN breakers & EMT conduits; Earthing Copper Bar + standoffs
    expect(byId('fire-cab').prisms.length).toBeGreaterThanOrEqual(2);
    expect(byId('db-main').detailLines?.length).toBeGreaterThanOrEqual(11);
    expect(byId('gnd-bar').prisms.length).toBeGreaterThanOrEqual(4);
  });

  it('supports 8 architectural staircase shapes (including 3-flight, 180° winder, free-span curved), material finishes, railing styles, central core shafts, multi-story fire stairwells, and Blondel design calculator', () => {
    const floor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-stair-studio',
      floorNumber: 1,
      rooms: [{ id: 'rm-atrium', name: 'بهو المبنى', x: 30, y: 30, width: 900, height: 480 }],
      walls: [],
      desks: [],
      annotations: [],
      elements: [],
      cables: [],
      buildingSymbols: [
        {
          id: 'st-3f',
          symbolType: 'staircase_three_flight',
          name: 'درج 3 قلبات مع مصعد',
          x: 150,
          y: 140,
          width: 124,
          height: 112,
          rotationDeg: 0,
          stairHasCentralCore: true,
          stairMaterial: 'marble_glass',
          stairRailingStyle: 'glass',
        },
        {
          id: 'st-winder',
          symbolType: 'staircase_winder_u',
          name: 'درج مروحي 180°',
          x: 340,
          y: 140,
          width: 110,
          height: 90,
          rotationDeg: 0,
          stairMaterial: 'concrete_modern',
          stairRailingStyle: 'none',
        },
        {
          id: 'st-curved',
          symbolType: 'staircase_curved',
          name: 'درج مقوّس حر',
          x: 530,
          y: 140,
          width: 108,
          height: 102,
          rotationDeg: 0,
          stairMaterial: 'oak_steel',
          stairRailingStyle: 'glass',
        },
        {
          id: 'st-l-core',
          symbolType: 'staircase_l',
          name: 'درج زاوية L حول قلب خرساني',
          x: 720,
          y: 140,
          width: 104,
          height: 104,
          rotationDeg: 0,
          stairHasCentralCore: true,
          stairMaterial: 'concrete_modern',
          stairRailingStyle: 'solid_wall',
        },
        {
          id: 'st-well-3fl',
          symbolType: 'stairwell',
          name: 'بيت درج طوارئ 3 طوابق',
          x: 240,
          y: 340,
          width: 124,
          height: 96,
          rotationDeg: 0,
          stairFloorsSpan: 3,
          stairMaterial: 'industrial_steel',
          stairRailingStyle: 'pickets',
        },
      ],
    };

    const scene = buildIsometricBuildingScene([floor], { rotationDeg: 0, wallHeight: 38 });
    const byId = (id: string) => scene.floors[0].buildingSymbols.find((s) => s.symbol.id === id)!;

    // 1. Three-flight staircase with central hollow core renders all 3 flights + 2 landings + hollow core shaft opening
    const st3f = byId('st-3f');
    expect(st3f.prisms.length).toBeGreaterThanOrEqual(19);
    expect(st3f.detailPolygons?.some((p) => p.fill === '#334155')).toBe(true); // hollow core shaft cavity

    // 2. 180° radial winder staircase with exposed sculptural 'none' railing has zero handrail lines while retaining steps & monolithic cheeks
    const stWinder = byId('st-winder');
    expect(stWinder.prisms.length).toBeGreaterThanOrEqual(16);
    expect(stWinder.detailPolygons?.some((p) => p.points.length >= 8)).toBe(true); // sawtooth monolithic concrete cheek!

    // 3. Free-span curved staircase WITHOUT central pole renders sweeping 3D radial treads + curved glass balustrades
    const stCurved = byId('st-curved');
    expect(stCurved.prisms.length).toBeGreaterThanOrEqual(15);
    expect(stCurved.detailPolygons?.some((p) => p.fill === '#e0f2fe')).toBe(true); // curved glass balustrade

    // 4. L-staircase with central core + solid concrete parapet railing
    const stLCore = byId('st-l-core');
    expect(stLCore.prisms.length).toBeGreaterThanOrEqual(16);
    expect(stLCore.detailPolygons?.some((p) => p.fill === '#334155')).toBe(true);

    // 5. Multi-story (3-floor) emergency stairwell renders 3 emerald EXIT signs (one per story) + ground red fire hose cabinet!
    const stWell3 = byId('st-well-3fl');
    const exitSigns = stWell3.detailPolygons?.filter((p) => p.fill === '#10b981') ?? [];
    expect(exitSigns).toHaveLength(3);
    expect(stWell3.detailPolygons?.some((p) => p.fill === '#dc2626')).toBe(true);

    // 6. All 4 material finishes & all 4 railing styles are available
    expect(STAIR_MATERIAL_OPTIONS_AR).toHaveLength(4);
    expect(STAIR_RAILING_OPTIONS_AR).toHaveLength(4);

    // 7. Architectural Blondel Stair Design Calculator (2R + T) evaluates ergonomic compliance accurately
    const optimalSpecs = computeStaircaseDesignSpecs(
      { symbolType: 'staircase', width: 120, height: 35, stairStepCount: 18 },
      25,
      3.2
    );
    expect(optimalSpecs.stepsPerFloor).toBe(18);
    expect(optimalSpecs.riserHeightCm).toBeCloseTo(17.8, 1);
    expect(optimalSpecs.treadDepthCm).toBeGreaterThan(25);
    expect(optimalSpecs.blondelValueCm).toBeGreaterThanOrEqual(60);
    expect(optimalSpecs.blondelValueCm).toBeLessThanOrEqual(66);
    expect(optimalSpecs.blondelStatus).toBe('optimal');

    const steepSpecs = computeStaircaseDesignSpecs(
      { symbolType: 'staircase', width: 65, height: 30, stairStepCount: 10 },
      25,
      3.4
    );
    expect(steepSpecs.blondelStatus).toBe('steep');
    expect(steepSpecs.riserHeightCm).toBeGreaterThan(30);
  });

  it('supports adding multiple doors/exits to a single room and inter-room connecting doors across shared walls in store, 2D, 2.5D cutouts, and outlet placement', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    const store = usePlannerStore.getState();

    // Build two touching rooms sharing a vertical wall at x = 360 (Room A on left, Room B on right)
    const roomAId = store.addRoom({
      name: 'غرفة الاجتماعات',
      x: 100,
      y: 100,
      width: 260,
      height: 200,
      door: createDefaultRoomDoor('bottom', 0.5, 'single', { label: 'مدخل رئيسي' }),
    });
    const roomBId = store.addRoom({
      name: 'مكتب السكرتارية',
      x: 360,
      y: 120,
      width: 200,
      height: 160,
      door: createDefaultRoomDoor('bottom', 0.5, 'single'),
    });

    const getRooms = () =>
      usePlannerStore
        .getState()
        .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!.rooms;

    const roomA = getRooms().find((r) => r.id === roomAId)!;
    const roomB = getRooms().find((r) => r.id === roomBId)!;

    // 1. Detects the exact touching shared wall between Room A (right) and Room B (left)
    const sharedWallsA = findAdjacentRoomSharedWalls(roomA, [roomA, roomB]);
    expect(sharedWallsA).toHaveLength(1);
    expect(sharedWallsA[0]).toMatchObject({
      neighborRoomId: roomBId,
      neighborRoomName: 'مكتب السكرتارية',
      side: 'right',
      alreadyConnected: false,
    });
    expect(sharedWallsA[0].offsetRatio).toBeCloseTo(0.5, 1);

    // 2. Adding a 2nd door via smart picker connects directly onto the shared wall with Room B!
    const door2 = pickNextSmartRoomDoor(roomA, [roomA, roomB]);
    expect(door2.side).toBe('right');
    expect(door2.connectedRoomId).toBe(roomBId);

    // Add Door 2 (inter-room) AND Door 3 (secondary opposite top exit) to Room A
    const existing1 = getRoomDoors(roomA);
    const afterDoor2List = [...existing1, door2];
    store.updateRoom(roomAId, buildRoomDoorsUpdate(afterDoor2List));

    const roomAAfter2 = getRooms().find((r) => r.id === roomAId)!;
    const door3 = pickNextSmartRoomDoor(roomAAfter2, getRooms());
    expect(door3.side).toBe('top'); // automatically picks opposite exit wall without colliding!
    store.updateRoom(roomAId, buildRoomDoorsUpdate([...afterDoor2List, door3]));

    const roomAFinal = getRooms().find((r) => r.id === roomAId)!;
    expect(getRoomDoors(roomAFinal)).toHaveLength(3);
    expect(roomAFinal.door?.side).toBe('bottom'); // legacy primary door stays synced with doors[0]
    expect(computeRoomDoorsGeometry(roomAFinal, 25)).toHaveLength(3);

    // Shared wall detector now reports Room A <-> Room B as connected!
    const sharedAfter = findAdjacentRoomSharedWalls(roomAFinal, getRooms());
    expect(sharedAfter[0].alreadyConnected).toBe(true);

    // 3. Adding a 4th & 5th door continues smoothly without stacking on top of existing doors
    const door4 = pickNextSmartRoomDoor(roomAFinal, getRooms());
    expect(door4.side).toBe('left');
    store.updateRoom(roomAId, buildRoomDoorsUpdate([...getRoomDoors(roomAFinal), door4]));
    const roomA4 = getRooms().find((r) => r.id === roomAId)!;
    const door5 = pickNextSmartRoomDoor(roomA4, getRooms());
    expect(Math.abs(door5.offsetRatio - 0.5)).toBeGreaterThanOrEqual(0.2); // staggered cleanly away from middle!

    // 4. Deleting Door #1 promotes Door #2 to primary cleanly without losing remaining doors
    const trimmed = getRoomDoors(roomAFinal).slice(1);
    store.updateRoom(roomAId, buildRoomDoorsUpdate(trimmed));
    const roomATrimmed = getRooms().find((r) => r.id === roomAId)!;
    expect(getRoomDoors(roomATrimmed)).toHaveLength(2);
    expect(roomATrimmed.door?.side).toBe('right');

    // Restore 3 doors for 2.5D & outlet verification
    store.updateRoom(roomAId, buildRoomDoorsUpdate([...existing1, door2, door3]));
    const activeSiteNow = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const roomA3 = activeSiteNow.rooms.find((r) => r.id === roomAId)!;

    // 5. 2.5D Isometric projection builds virtual 3D doors for ALL 3 doors of Room A + carves real pass-through
    //    cutouts in BOTH Room A's right wall AND Room B's touching left wall!
    expect(buildVirtualRoomDoorSymbols(roomA3, activeSiteNow.pixelsPerMeter)).toHaveLength(3);
    const isoScene = buildIsometricBuildingScene([activeSiteNow], { rotationDeg: 0, wallHeight: 38 });
    const isoFl = isoScene.floors[0];
    const roomADoorSyms = isoFl.buildingSymbols.filter((s) => s.symbol.id.startsWith(`room-door-${roomAId}`));
    expect(roomADoorSyms).toHaveLength(3);
    // Room B has its own bottom door PLUS Room A's shared connecting door piercing Room B's left wall -> > 6 wall quads!
    const isoRoomB = isoFl.rooms.find((r) => r.room.id === roomBId)!;
    expect(isoRoomB.wallQuads.length).toBeGreaterThan(6);

    // 6. Auto-placed RJ45 wall outlets avoid ALL 3 doors on Room A!
    const outlets = computeRoomWallOutletPositions(roomA3, 6, activeSiteNow.pixelsPerMeter);
    const allDoorGeoms = computeRoomDoorsGeometry(roomA3, activeSiteNow.pixelsPerMeter);
    expect(outlets).toHaveLength(6);
    for (const out of outlets) {
      for (const dg of allDoorGeoms) {
        const distToDoorCenter = Math.hypot(
          out.x - (roomA3.x + dg.center.x),
          out.y - (roomA3.y + dg.center.y)
        );
        expect(distToDoorCenter).toBeGreaterThan(10);
      }
    }
  });

  it('keeps dropped building accessories, staircases, and pieces strictly pinned at their exact drop position across floor/building/view/page switches, reloads, and positionLocked protection', () => {
    const store = usePlannerStore.getState();
    store.resetDemoWorkspace();

    // Switch to Floor 2 (empty upper story) and drop an off-center staircase, elevator, and switch
    const initState = usePlannerStore.getState();
    const groundFloor = initState.sites.find((s) => s.subFacilityId === 'subfac-main' && (s.floorNumber ?? 1) === 1)!;
    const upperFloor = initState.sites.find((s) => s.subFacilityId === 'subfac-main' && (s.floorNumber ?? 1) === 2)!;
    const otherBuilding = initState.subFacilities.find((sf) => sf.id !== 'subfac-main')!;

    store.switchSite(upperFloor.id);

    // 1. Drop staircase, elevator, restroom, network element, and annotation at exact off-center drop coordinates
    const stairId = store.addBuildingSymbol('staircase_u', 873, 194);
    const curvedStairId = store.addBuildingSymbol('staircase_curved', 217, 512);
    const elevId = store.addBuildingSymbol('elevator', 945, 428);
    const hvacId = store.addBuildingSymbol('hvac_unit', 164, 148);
    const swId = store.addElement('switch', 810, 260);
    const annId = store.addAnnotation('note', 760, 140);

    const getUpperFloor = () =>
      usePlannerStore.getState().sites.find((s) => s.id === upperFloor.id)!;

    const assertExactDropCoords = () => {
      const fl = getUpperFloor();
      const st = (fl.buildingSymbols ?? []).find((b) => b.id === stairId)!;
      const cst = (fl.buildingSymbols ?? []).find((b) => b.id === curvedStairId)!;
      const elv = (fl.buildingSymbols ?? []).find((b) => b.id === elevId)!;
      const hvac = (fl.buildingSymbols ?? []).find((b) => b.id === hvacId)!;
      const sw = fl.elements.find((e) => e.id === swId)!;
      const ann = (fl.annotations ?? []).find((a) => a.id === annId)!;

      expect(st).toBeDefined();
      expect(st.x).toBe(873);
      expect(st.y).toBe(194);
      expect(cst.x).toBe(217);
      expect(cst.y).toBe(512);
      expect(elv.x).toBe(945);
      expect(elv.y).toBe(428);
      expect(hvac.x).toBe(164);
      expect(hvac.y).toBe(148);
      expect(sw.x).toBe(810);
      expect(sw.y).toBe(260);
      expect(ann.x).toBe(760);
      expect(ann.y).toBe(140);
    };

    assertExactDropCoords();

    // 2. Navigate across views (2D -> 2.5D -> 2D), pages (campus, entityMap, reportWizard -> canvas),
    //    floors (upper -> ground -> upper), and buildings (main -> support -> main)
    store.setFloorplanViewMode('iso25d');
    store.setFloorplanViewMode('2d');
    store.setActivePage('campus');
    store.setActivePage('entityMap');
    store.setActivePage('reportWizard');
    store.setActivePage('canvas');
    store.switchSite(groundFloor.id);
    store.switchSubFacility(otherBuilding.id);
    store.switchSubFacility('subfac-main');
    store.switchSite(upperFloor.id);

    assertExactDropCoords();

    // 3. Exit & reload workspace via loadWorkspaceSnapshot (simulating full refresh/re-entry)
    const snapBeforeReload = usePlannerStore.getState();
    store.loadWorkspaceSnapshot({
      entityId: snapBeforeReload.activeEntityId ?? 'ent-pin-test',
      facility: snapBeforeReload.facility,
      subFacilities: snapBeforeReload.subFacilities,
      activeSubFacilityId: snapBeforeReload.activeSubFacilityId,
      sites: structuredClone(snapBeforeReload.sites),
      activeSiteId: upperFloor.id,
      layers: snapBeforeReload.layers,
      snapToGrid: snapBeforeReload.snapToGrid,
    });

    assertExactDropCoords();

    // 4. Pin/lock the staircase and switch (`positionLocked: true`) -> immune to programmatic drag,
    //    multi-select shift, room drag membership, and even explicit floor recentering
    const roomAroundStairId = store.addRoom({
      name: 'صالة الدرج',
      x: 780,
      y: 120,
      width: 200,
      height: 180,
      zoneKind: 'lobby',
    });
    store.updateBuildingSymbol(stairId, { positionLocked: true }, true);
    store.updateElement(swId, { positionLocked: true }, true);
    store.updateAnnotation(annId, { positionLocked: true }, true);

    // Non-positional edits (rename, material, railing) still work while locked
    store.updateBuildingSymbol(stairId, {
      name: 'درج رئيسي مثبت',
      stairMaterial: 'oak_steel',
      x: 100, // blocked while positionLocked!
      y: 100, // blocked while positionLocked!
    });
    const stAfterEdit = (getUpperFloor().buildingSymbols ?? []).find((b) => b.id === stairId)!;
    expect(stAfterEdit.name).toBe('درج رئيسي مثبت');
    expect(stAfterEdit.stairMaterial).toBe('oak_steel');
    expect(stAfterEdit.x).toBe(873);
    expect(stAfterEdit.y).toBe(194);

    // commitBuildingSymbolGeometry / commitElementPosition cannot shift locked items
    store.commitBuildingSymbolGeometry(
      stairId,
      { x: 873, y: 194, width: stAfterEdit.width, height: stAfterEdit.height },
      { x: 400, y: 400, width: stAfterEdit.width, height: stAfterEdit.height }
    );
    store.commitElementPosition(swId, 810, 260, 420, 420);

    // Dragging the enclosing room leaves locked staircase, locked switch & locked annotation strictly in place,
    // while an unlocked accessory inside that same room still moves together with the room!
    const unlockedColId = store.addBuildingSymbol('column', 920, 220);
    store.moveRoomWithContents(roomAroundStairId, 60, 45);
    const colMoved = (getUpperFloor().buildingSymbols ?? []).find((b) => b.id === unlockedColId)!;
    expect(colMoved.x).toBe(980);
    expect(colMoved.y).toBe(265);

    // Multi-select move skips locked pieces
    store.setSelectedBuildingSymbol(stairId);
    store.toggleItemSelection('element', swId);
    store.toggleItemSelection('annotation', annId);
    store.moveSelectedItems(90, -50, true);

    // Even explicit alignBuildingFloorsCenter skips any floor containing pinned pieces
    store.alignBuildingFloorsCenter();

    assertExactDropCoords();

    // 5. Explicitly unlocking allows intentional repositioning again
    store.updateBuildingSymbol(stairId, { positionLocked: false }, true);
    store.updateBuildingSymbol(stairId, { x: 890, y: 210 }, true);
    const stUnlocked = (getUpperFloor().buildingSymbols ?? []).find((b) => b.id === stairId)!;
    expect(stUnlocked.x).toBe(890);
    expect(stUnlocked.y).toBe(210);
  });

  it('builds restrooms like architectural rooms with 4 full-height perimeter walls, carved entry doorway & swung door, wall snapping, and restroom room zone support', () => {
    const store = usePlannerStore.getState();
    store.resetDemoWorkspace();

    // 1. Adding a restroom building symbol defaults to full room walls + integrated doorway
    const wcId = store.addBuildingSymbol('restroom', 500, 320);
    const site1 = usePlannerStore.getState().sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const wcSym = (site1.buildingSymbols ?? []).find((b) => b.id === wcId)!;
    expect(wcSym).toBeDefined();
    expect(wcSym.hasRestroomWalls).toBe(true);
    expect(wcSym.restroomDoorSide).toBe('bottom');
    expect(wcSym.restroomDoorSwing).toBe('inward');
    expect(wcSym.width).toBeGreaterThanOrEqual(80);
    expect(wcSym.height).toBeGreaterThanOrEqual(64);

    // 2. Enclosed restroom perimeter walls participate in door/window wall snapping just like real rooms
    const winSnap = snapDoorOrWindowToNearestWall(
      { ...site1, rooms: [], walls: [], buildingFootprint: null },
      { x: wcSym.x, y: wcSym.y - wcSym.height / 2 - 4 },
      36,
      24
    );
    expect(winSnap.snapped).toBe(true);
    expect(Math.abs(winSnap.y - (wcSym.y - wcSym.height / 2))).toBeLessThanOrEqual(1);

    // 3. 2.5D Isometric restroom builds 4 full-height perimeter walls + doorway piers + lintel + 3D frame + swung door leaf
    const walledFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-wc-room-walls',
      floorNumber: 1,
      rooms: [
        {
          id: 'rm-zone-wc',
          name: 'مرفق صحي A',
          zoneKind: 'restroom',
          x: 80,
          y: 80,
          width: 140,
          height: 110,
        },
      ],
      walls: [],
      desks: [],
      annotations: [],
      elements: [],
      cables: [],
      buildingSymbols: [
        {
          id: 'wc-walled-bottom',
          symbolType: 'restroom',
          name: 'دورة مياه رئيسية',
          x: 340,
          y: 160,
          width: 96,
          height: 76,
          rotationDeg: 0,
          hasRestroomWalls: true,
          restroomDoorSide: 'bottom',
          restroomDoorSwing: 'inward',
        },
        {
          id: 'wc-walled-right',
          symbolType: 'restroom',
          name: 'دورة مياه جانبية',
          x: 520,
          y: 160,
          width: 96,
          height: 76,
          rotationDeg: 0,
          hasRestroomWalls: true,
          restroomDoorSide: 'right',
          restroomDoorSwing: 'outward',
        },
        {
          id: 'wc-fixtures-only',
          symbolType: 'restroom',
          name: 'تجهيزات بدون جدران',
          x: 700,
          y: 160,
          width: 96,
          height: 76,
          rotationDeg: 0,
          hasRestroomWalls: false,
        },
      ],
    };

    const isoScene = buildIsometricBuildingScene([walledFloor], {
      rotationDeg: 0,
      wallHeight: 38,
      wallMaterial: 'warm_stone',
    });
    const isoFl = isoScene.floors[0];

    // Room with zoneKind='restroom' gets ceramic floor tiles, solid room walls & wet-zone dado regardless of name!
    const zoneWcSpec = getRoomZoneSpec('restroom');
    expect(zoneWcSpec.strokeColor).toBe('#000000');
    const isoZoneRoom = isoFl.rooms.find((r) => r.room.id === 'rm-zone-wc')!;
    expect(isoZoneRoom.floorMaterial).toBe('restroom_ceramic');
    expect(isoZoneRoom.wallQuads.length).toBeGreaterThanOrEqual(4);
    expect(isoZoneRoom.wallDetailQuads?.length).toBeGreaterThanOrEqual(8);

    // Walled restroom symbol has significantly more structural prisms (4 perimeter walls + lintel + door jambs + door leaf)
    // than fixtures-only mode, AND adopts the building's active wall material palette (`warm_stone` cap '#785c42')!
    const isoWalledBottom = isoFl.buildingSymbols.find((s) => s.symbol.id === 'wc-walled-bottom')!;
    const isoWalledRight = isoFl.buildingSymbols.find((s) => s.symbol.id === 'wc-walled-right')!;
    const isoFixturesOnly = isoFl.buildingSymbols.find((s) => s.symbol.id === 'wc-fixtures-only')!;

    expect(isoWalledBottom.prisms.length).toBeGreaterThanOrEqual(isoFixturesOnly.prisms.length + 7);
    expect(isoWalledRight.prisms.length).toBeGreaterThanOrEqual(isoFixturesOnly.prisms.length + 7);
    expect(isoWalledBottom.prisms.some((p) => p.topFill === '#785c42')).toBe(true); // matches warm_stone room wall cap!
    expect(isoWalledBottom.detailLines?.some((l) => Boolean(l.dash))).toBe(true); // 3D doorway floor swing arc
  });

  it('auto-creates, synchronizes, inherits on new floors, and cleans up elevators & staircases across all floors of multi-story buildings (2D & 2.5D)', () => {
    const store = usePlannerStore.getState();
    store.resetDemoWorkspace();

    // Add a 3rd floor to main building ('subfac-main') so we have 3 stories (Ground, Floor 1, Floor 2)
    // while keeping 'subfac-support' as a separate building to verify strict building isolation.
    store.addSite('الدور الثاني', 'F2', false);
    const getMainFloors = () =>
      usePlannerStore
        .getState()
        .sites.filter((s) => s.subFacilityId === 'subfac-main')
        .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));
    const getSupportFloors = () =>
      usePlannerStore.getState().sites.filter((s) => s.subFacilityId === 'subfac-support');

    expect(getMainFloors()).toHaveLength(3);
    const [flGround, flMid, flTop] = getMainFloors();

    // Switch to Ground floor and add 1 elevator + 1 U-shaped staircase -> must auto-populate ALL 3 floors!
    store.switchSite(flGround.id);
    const elevId = store.addBuildingSymbol('elevator', 420, 290);
    const stairId = store.addBuildingSymbol('staircase_u', 580, 290);

    const floorsAfterAdd = getMainFloors();
    const groundElev = (floorsAfterAdd[0].buildingSymbols ?? []).find((b) => b.id === elevId)!;
    const groundStair = (floorsAfterAdd[0].buildingSymbols ?? []).find((b) => b.id === stairId)!;
    expect(groundElev.verticalCoreGroupId).toBeTruthy();
    expect(groundStair.verticalCoreGroupId).toBeTruthy();
    expect(groundElev.syncAcrossBuildingFloors).toBe(true);
    expect(groundStair.syncAcrossBuildingFloors).toBe(true);

    // Every single floor of 'subfac-main' has matching synced copies at exact same coordinates
    for (const fl of floorsAfterAdd) {
      const flElev = (fl.buildingSymbols ?? []).find(
        (b) => b.verticalCoreGroupId === groundElev.verticalCoreGroupId
      );
      const flStair = (fl.buildingSymbols ?? []).find(
        (b) => b.verticalCoreGroupId === groundStair.verticalCoreGroupId
      );
      expect(flElev).toBeDefined();
      expect(flElev!.x).toBe(420);
      expect(flElev!.y).toBe(290);
      expect(flStair).toBeDefined();
      expect(flStair!.x).toBe(580);
      expect(flStair!.y).toBe(290);
    }

    // Automatic per-floor circulation directions: Ground='up', Middle='both', Top='down'
    const stairDirs = floorsAfterAdd.map(
      (fl) =>
        (fl.buildingSymbols ?? []).find(
          (b) => b.verticalCoreGroupId === groundStair.verticalCoreGroupId
        )!.stairTravelDirection
    );
    expect(stairDirs).toEqual(['up', 'both', 'down']);

    // Other building ('subfac-support') must NOT receive copies from 'subfac-main'
    expect(
      getSupportFloors().some((sf) =>
        (sf.buildingSymbols ?? []).some(
          (b) =>
            b.verticalCoreGroupId === groundElev.verticalCoreGroupId ||
            b.verticalCoreGroupId === groundStair.verticalCoreGroupId
        )
      )
    ).toBe(false);

    // 2. Updating position, rotation, shape, or material on Ground floor updates ALL 3 floors in lockstep
    store.updateBuildingSymbol(elevId, { x: 460, y: 315, rotationDeg: 90 });
    store.updateBuildingSymbol(stairId, {
      symbolType: 'staircase_three_flight',
      stairMaterial: 'oak_steel',
      width: 120,
      height: 102,
    });
    for (const fl of getMainFloors()) {
      const e = (fl.buildingSymbols ?? []).find(
        (b) => b.verticalCoreGroupId === groundElev.verticalCoreGroupId
      )!;
      const s = (fl.buildingSymbols ?? []).find(
        (b) => b.verticalCoreGroupId === groundStair.verticalCoreGroupId
      )!;
      expect(e.x).toBe(460);
      expect(e.y).toBe(315);
      expect(e.rotationDeg).toBe(90);
      expect(s.symbolType).toBe('staircase_three_flight');
      expect(s.stairMaterial).toBe('oak_steel');
      expect(s.width).toBe(120);
      expect(s.height).toBe(102);
    }

    // 3. Adding a new 4th floor ('الدور الثالث') automatically inherits BOTH the elevator & staircase
    //    and refreshes travel directions to ['up', 'both', 'both', 'down']!
    store.addSite('الدور الثالث', 'F3', false);
    const floors4 = getMainFloors();
    expect(floors4).toHaveLength(4);
    const stairDirs4 = floors4.map(
      (fl) =>
        (fl.buildingSymbols ?? []).find(
          (b) => b.verticalCoreGroupId === groundStair.verticalCoreGroupId
        )!.stairTravelDirection
    );
    expect(stairDirs4).toEqual(['up', 'both', 'both', 'down']);
    const topElev4 = (floors4[3].buildingSymbols ?? []).find(
      (b) => b.verticalCoreGroupId === groundElev.verticalCoreGroupId
    )!;
    expect(topElev4.x).toBe(460);
    expect(topElev4.y).toBe(315);

    // 4. 2.5D Isometric multi-story rendering: continuous elevator shaft (penthouse ONLY on top floor!)
    //    and clean top-floor stair arrival well (no flight poking above roof!)
    const isoMulti = buildIsometricBuildingScene(floors4, { wallHeight: 36, rotationDeg: 0 });
    expect(isoMulti.floors).toHaveLength(4);
    const isoGroundElev = isoMulti.floors[0].buildingSymbols.find(
      (s) => s.symbol.verticalCoreGroupId === groundElev.verticalCoreGroupId
    )!;
    const isoTopElev = isoMulti.floors[3].buildingSymbols.find(
      (s) => s.symbol.verticalCoreGroupId === groundElev.verticalCoreGroupId
    )!;
    expect(isoTopElev.prisms.length).toBe(isoGroundElev.prisms.length + 1); // rooftop mechanical penthouse cap only on top story!

    const isoGroundStair = isoMulti.floors[0].buildingSymbols.find(
      (s) => s.symbol.verticalCoreGroupId === groundStair.verticalCoreGroupId
    )!;
    const isoTopStair = isoMulti.floors[3].buildingSymbols.find(
      (s) => s.symbol.verticalCoreGroupId === groundStair.verticalCoreGroupId
    )!;
    // Lower floors climb full multi-step flights; top floor renders compact arrival curb & safety guardrails
    expect(isoGroundStair.prisms.length).toBeGreaterThan(isoTopStair.prisms.length);

    // 5. Deleting the synced elevator on one floor removes its linked shaft copies across ALL floors
    store.switchSite(flMid.id);
    const midElev = (
      usePlannerStore
        .getState()
        .sites.find((s) => s.id === flMid.id)!
        .buildingSymbols ?? []
    ).find((b) => b.verticalCoreGroupId === groundElev.verticalCoreGroupId)!;
    store.setSelectedBuildingSymbol(midElev.id);
    store.deleteSelected();

    for (const fl of getMainFloors()) {
      expect(
        (fl.buildingSymbols ?? []).some(
          (b) => b.verticalCoreGroupId === groundElev.verticalCoreGroupId
        )
      ).toBe(false);
      // Synced staircase remains intact on all 4 floors
      expect(
        (fl.buildingSymbols ?? []).some(
          (b) => b.verticalCoreGroupId === groundStair.verticalCoreGroupId
        )
      ).toBe(true);
    }

    // Verify top floor reference still exists cleanly
    expect(flTop.id).toBeTruthy();
  });

  it('shrinks label pill width, height, and default font size cleanly for small equipment & building accessory labels', () => {
    // 1. Compact defaults & small font floor (down to 3.5px instead of being stuck at 8px!)
    expect(DEFAULT_ITEM_LABEL_FONT_SIZE).toBeLessThanOrEqual(7.5);
    expect(MIN_LABEL_FONT_SIZE).toBeLessThanOrEqual(4);

    // 2. Pill card dimensions shrink proportionally for small font sizes (< 9px) instead of staying stuck at 42x16
    const normalPill = computeTextPillSize('SW-01', 10);
    const defaultCompactPill = computeTextPillSize('SW-01', DEFAULT_ITEM_LABEL_FONT_SIZE);
    const microPill = computeTextPillSize('SW-01', 4.5);

    expect(defaultCompactPill.width).toBeLessThan(normalPill.width);
    expect(defaultCompactPill.height).toBeLessThan(normalPill.height);
    expect(microPill.width).toBeLessThan(defaultCompactPill.width);
    expect(microPill.height).toBeLessThan(defaultCompactPill.height);
    expect(microPill.height).toBeLessThanOrEqual(10);

    // Arabic building accessory label also scales down cleanly without bloated empty box
    const arNormal = computeTextPillSize('دورة مياه', 10);
    const arSmall = computeTextPillSize('دورة مياه', 5);
    expect(arSmall.width).toBeLessThan(arNormal.width);
    expect(arSmall.height).toBeLessThan(arNormal.height);

    // 3. Store persists small fontSize (e.g. 4.5px) on both NetworkElement and BuildingSymbol labels
    const store = usePlannerStore.getState();
    store.resetDemoWorkspace();
    const swId = store.addElement('switch', 320, 240);
    const hvacId = store.addBuildingSymbol('hvac_unit', 420, 240);
    store.updateElement(swId, { labelStyle: { visible: true, fontSize: 4.5 } }, true);
    store.updateBuildingSymbol(hvacId, { labelStyle: { visible: true, fontSize: 5 } }, true);

    const active = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(active.elements.find((e) => e.id === swId)?.labelStyle?.fontSize).toBe(4.5);
    expect((active.buildingSymbols ?? []).find((b) => b.id === hvacId)?.labelStyle?.fontSize).toBe(5);
  });

  it('adds gypsum partitions (wall & enclosure styles in 2D/2.5D/wall-snap) and converts built rooms into any building accessory with undo and reverse conversion', () => {
    const store = usePlannerStore.getState();
    store.resetDemoWorkspace();

    // 1. Adding gypsum_partition directly from library defaults to linear full-height gypsum wall
    const wallGypId = store.addBuildingSymbol('gypsum_partition', 350, 260);
    let activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const wallGyp = (activeSite.buildingSymbols ?? []).find((b) => b.id === wallGypId)!;
    expect(wallGyp).toBeDefined();
    expect(wallGyp.gypsumLayout).toBe('wall');
    expect(wallGyp.gypsumStyle).toBe('full_height');

    // Wall snapping snaps a door flush onto a gypsum partition wall
    const snapOnGyp = snapDoorOrWindowToNearestWall(
      { ...activeSite, rooms: [], walls: [], buildingFootprint: null },
      { x: 350, y: 264 },
      36,
      20
    );
    expect(snapOnGyp.snapped).toBe(true);
    expect(snapOnGyp.y).toBe(260);

    // 2. Build a room with an interior switch and right-side door, then convert the room to 'gypsum_partition'
    const rmId = store.addRoom({
      name: 'مكتب الدعم الفني',
      x: 500,
      y: 200,
      width: 180,
      height: 120,
      door: createDefaultRoomDoor('right', 0.5, 'single', { swing: 'inward' }),
    });
    const innerSwId = store.addElement('switch', 590, 260);

    const convertedGypId = store.convertRoomToBuildingSymbol(rmId, 'gypsum_partition');
    expect(convertedGypId).toBeTruthy();

    activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(activeSite.rooms.some((r) => r.id === rmId)).toBe(false);
    const convertedGyp = (activeSite.buildingSymbols ?? []).find((b) => b.id === convertedGypId)!;
    expect(convertedGyp).toBeDefined();
    expect(convertedGyp.symbolType).toBe('gypsum_partition');
    expect(convertedGyp.gypsumLayout).toBe('enclosure');
    expect(convertedGyp.name).toBe('مكتب الدعم الفني');
    expect(convertedGyp.x).toBe(590);
    expect(convertedGyp.y).toBe(260);
    expect(convertedGyp.width).toBe(180);
    expect(convertedGyp.height).toBe(120);
    expect(convertedGyp.restroomDoorSide).toBe('right');

    // Interior switch stays strictly at (590, 260) without being deleted or moved, with stale roomId cleared
    const innerSw = activeSite.elements.find((e) => e.id === innerSwId)!;
    expect(innerSw.x).toBe(590);
    expect(innerSw.y).toBe(260);
    expect(innerSw.roomId).toBeUndefined();

    // 3. Undo restores the original room cleanly, then re-converting to 'elevator' auto-syncs across all building floors!
    store.undo();
    activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(activeSite.rooms.some((r) => r.id === rmId)).toBe(true);

    const elevFromRoomId = store.convertRoomToBuildingSymbol(rmId, 'elevator');
    const mainFloors = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === 'subfac-main');
    const groundElev = (mainFloors[0].buildingSymbols ?? []).find((b) => b.id === elevFromRoomId)!;
    expect(groundElev.verticalCoreGroupId).toBeTruthy();
    expect(
      mainFloors.every((fl) =>
        (fl.buildingSymbols ?? []).some(
          (b) => b.verticalCoreGroupId === groundElev.verticalCoreGroupId
        )
      )
    ).toBe(true);

    // 4. Reverse conversion: convert a gypsum enclosure back into a standard FloorRoom cleanly
    const rmBackSource = store.addRoom({ name: 'قاعة تدريب', x: 100, y: 400, width: 140, height: 100 });
    const gypEncId = store.convertRoomToBuildingSymbol(rmBackSource, 'gypsum_partition');
    const backRoomId = store.convertBuildingSymbolToRoom(gypEncId);
    activeSite = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const restoredRoom = activeSite.rooms.find((r) => r.id === backRoomId)!;
    expect(restoredRoom).toBeDefined();
    expect(restoredRoom.width).toBe(140);
    expect(restoredRoom.height).toBe(100);

    // 5. 2.5D Isometric projection renders wall, half-height, and glass-top gypsum enclosures with 3D prisms
    const gypFloor: SiteFloorPlan = {
      ...createDemoSite(),
      id: 'fl-gyp-25d',
      rooms: [],
      walls: [],
      desks: [],
      annotations: [],
      elements: [],
      cables: [],
      buildingSymbols: [
        {
          id: 'gyp-wall-1',
          symbolType: 'gypsum_partition',
          name: 'فاصل خطي',
          x: 200,
          y: 160,
          width: 110,
          height: 14,
          rotationDeg: 0,
          gypsumLayout: 'wall',
          gypsumStyle: 'full_height',
        },
        {
          id: 'gyp-enc-glass',
          symbolType: 'gypsum_partition',
          name: 'مكتب جبس وزجاج',
          x: 420,
          y: 220,
          width: 140,
          height: 100,
          rotationDeg: 0,
          gypsumLayout: 'enclosure',
          gypsumStyle: 'glass_top',
          restroomDoorSide: 'bottom',
        },
      ],
    };
    const isoGyp = buildIsometricBuildingScene([gypFloor], { wallHeight: 36, rotationDeg: 0 });
    const isoWall = isoGyp.floors[0].buildingSymbols.find((s) => s.symbol.id === 'gyp-wall-1')!;
    const isoEnc = isoGyp.floors[0].buildingSymbols.find((s) => s.symbol.id === 'gyp-enc-glass')!;
    expect(isoWall.prisms.length).toBeGreaterThanOrEqual(3); // floor track + gypsum body + top track
    expect(isoEnc.prisms.length).toBeGreaterThanOrEqual(16); // 4 walled gypsum + upper glass transom + door jambs + door leaf
    expect(isoEnc.prisms.some((p) => p.topFill === '#7dd3fc')).toBe(true); // upper glass panel
  });

  it('supports single-story attached building extension wings with connected corridors/rooms, separate area accounting, upper-floor isolation, 2.5D slabs, and 3D wings', () => {
    const store = usePlannerStore.getState();
    store.resetDemoWorkspace();

    const groundFloorId = usePlannerStore.getState().activeSiteId;
    store.createBuildingFootprint(24, 16);

    // 1. Add a single-story attached extension wing on the right side with an auto-built connecting corridor + 3 rooms
    const extId = store.addBuildingExtension({
      name: 'الجزء المستحدث الشرقي',
      attachSide: 'right',
      widthMeters: 10,
      depthMeters: 8,
      alignment: 'center',
      storiesCount: 1,
      singleStoryOnly: true,
      connectedToMainBuilding: true,
      populateLayout: { roomsCount: 3, includeCorridor: true },
    });
    expect(extId).toBeTruthy();

    let gf = usePlannerStore.getState().sites.find((s) => s.id === groundFloorId)!;
    const ext = (gf.buildingExtensions ?? []).find((e) => e.id === extId)!;
    expect(ext).toBeDefined();
    expect(ext.storiesCount).toBe(1);
    expect(ext.singleStoryOnly).toBe(true);
    // Flush attachment (0px gap against main footprint right edge)
    expect(ext.x).toBe(Math.round(gf.buildingFootprint!.x + gf.buildingFootprint!.width));

    // Verify shared-wall connecting passage opening is computed on the seam between main building & extension
    const passage = computeExtensionSharedPassageSegment(
      ext,
      gf.buildingFootprint,
      gf.pixelsPerMeter
    );
    expect(passage).not.toBeNull();
    expect(passage!.orientation).toBe('vertical');
    expect(passage!.midX).toBe(ext.x);

    // Verify connecting corridor + 3 rooms exist inside the extension wing and belong to extId
    const extRooms = gf.rooms.filter(
      (r) => resolveRoomExtensionWingId(r, gf.buildingExtensions, gf.buildingFootprint) === extId
    );
    expect(extRooms.length).toBe(4); // 1 connecting corridor + 3 rooms
    const extCorridor = extRooms.find((r) => r.zoneKind === 'corridor')!;
    expect(extCorridor).toBeDefined();
    expect(extCorridor.x).toBe(ext.x); // touches shared wall directly into main building!

    // 2. Verify independent area accounting: extension rooms do NOT trigger overflow on main building footprint
    const areaSummary = computeFloorAreaSummary(gf);
    expect(areaSummary.extensionsCount).toBe(1);
    expect(areaSummary.extensionsAreaM2).toBeCloseTo(80, 1);
    expect(areaSummary.extensionRoomsCount).toBe(4);
    expect(areaSummary.extensionRoomsAreaM2).toBeCloseTo(80, 1);
    expect(areaSummary.combinedBuiltAreaM2).toBeCloseTo(areaSummary.footprintAreaM2 + 80, 1);

    const extUsage = computeExtensionWingAreaUsage(
      ext,
      gf.rooms,
      gf.buildingSymbols,
      gf.pixelsPerMeter,
      gf.buildingFootprint
    );
    expect(extUsage.roomsCount).toBe(4);
    expect(extUsage.utilizationPercent).toBeGreaterThanOrEqual(95);

    // 3. Place a switch in main building and a wallJack inside the extension, connect cable seamlessly
    const mainSwId = store.addElement(
      'switch',
      gf.buildingFootprint!.x + gf.buildingFootprint!.width - 40,
      gf.buildingFootprint!.y + gf.buildingFootprint!.height / 2
    );
    const extJackId = store.addElement('wallJack', ext.x + ext.width / 2, ext.y + ext.height / 2);
    store.autoConnectCable(mainSwId, extJackId);

    // 4. Verify cloning Ground Floor -> First Floor STRICTLY EXCLUDES the single-story extension & its rooms/elements/cables
    const mainSubId = gf.subFacilityId;
    const siblingFloor1 = usePlannerStore
      .getState()
      .sites.find((s) => s.subFacilityId === mainSubId && s.id !== groundFloorId)!;
    expect(siblingFloor1).toBeDefined();

    const clonedTargetId = store.cloneActiveFloorToTarget(siblingFloor1.id);
    expect(clonedTargetId).toBe(siblingFloor1.id);

    const f1AfterClone = usePlannerStore.getState().sites.find((s) => s.id === siblingFloor1.id)!;
    expect(f1AfterClone.buildingExtensions ?? []).toHaveLength(0);
    expect(f1AfterClone.rooms.some((r) => r.name.includes('ملحق') || r.name.includes('الجزء المستحدث'))).toBe(
      false
    );
    // Main building switch was cloned, but extension wallJack & cable to extension were strictly excluded!
    expect(f1AfterClone.elements.some((el) => el.type === 'switch')).toBe(true);
    expect(
      f1AfterClone.elements.some((el) => isPointInExtensionWing(el.x, el.y, ext, 2))
    ).toBe(false);
    const gfAfterCable = usePlannerStore.getState().sites.find((s) => s.id === groundFloorId)!;
    expect(f1AfterClone.cables.length).toBeLessThan(gfAfterCable.cables.length);

    // 5. Switch back to Ground Floor & verify adding a new upper floor (Floor 2) does NOT inherit buildingExtensions
    store.switchSite(groundFloorId);
    store.addSite('الدور الثاني', 'B1-F2', false);
    const f2 = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect(f2.buildingExtensions ?? []).toHaveLength(0);
    expect(f2.buildingFootprint?.width).toBe(gf.buildingFootprint?.width);

    // 6. Verify 1-click createExtensionFromRooms converts an existing drawn room outside the building into a single-story extension
    store.switchSite(groundFloorId);
    const standaloneRoomId = store.addRoom({
      name: 'قاعة استقبال مستحدثة',
      x: gf.buildingFootprint!.x - 160,
      y: gf.buildingFootprint!.y + 40,
      width: 160,
      height: 120,
    });
    const wrappedExtId = store.createExtensionFromRooms([standaloneRoomId], 'ملحق الاستقبال الغربي');
    expect(wrappedExtId).toBeTruthy();
    gf = usePlannerStore.getState().sites.find((s) => s.id === groundFloorId)!;
    const wrappedExt = (gf.buildingExtensions ?? []).find((e) => e.id === wrappedExtId)!;
    expect(wrappedExt).toBeDefined();
    expect(wrappedExt.attachSide).toBe('left');
    expect(wrappedExt.storiesCount).toBe(1);
    expect(gf.rooms.find((r) => r.id === standaloneRoomId)?.extensionWingId).toBe(wrappedExtId);

    // 7. Verify 2.5D Isometric scene renders extensionSlabs ONLY on Ground Floor (and keeps upper floor slabs main-only)
    const buildingFloors = usePlannerStore
      .getState()
      .sites.filter((s) => s.subFacilityId === mainSubId);
    const isoScene = buildIsometricBuildingScene(buildingFloors, { wallHeight: 36, rotationDeg: 0 });
    expect(isoScene.floors[0].extensionSlabs?.length).toBe(2);
    expect(isoScene.floors[0].extensionSlabs?.[0].roofRimPolygon?.length).toBe(4);
    expect(isoScene.floors[1].extensionSlabs ?? []).toHaveLength(0);
  });

  it('includes the complete chronological HP network printer catalog ordered strictly from oldest model (1993) to newest model (2024+)', () => {
    // 1. Verify comprehensive HP network printer coverage & unique IDs
    expect(HP_NETWORK_PRINTER_PRESETS.length).toBeGreaterThanOrEqual(80);
    const ids = new Set(HP_NETWORK_PRINTER_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(HP_NETWORK_PRINTER_PRESETS.length);

    // Every HP printer has releaseYear, partNumber, and Hewlett Packard (HP) manufacturer
    for (const prt of HP_NETWORK_PRINTER_PRESETS) {
      expect(prt.manufacturer).toBe('Hewlett Packard (HP)');
      expect(prt.partNumber.trim().length).toBeGreaterThanOrEqual(4);
      expect(prt.printerSpecs?.releaseYear).toBeGreaterThanOrEqual(1993);
      expect(prt.printerSpecs?.releaseYear).toBeLessThanOrEqual(2026);
    }

    // 2. Verify strictly non-decreasing chronological order (oldest -> newest) across all printers in toDeviceCatalogEntries()
    const allCatalog = toDeviceCatalogEntries();
    const allPrinters = allCatalog.filter((c) => c.type === 'printer' || c.baseElementType === 'printer');
    const hpPrinters = allPrinters.filter((c) => c.manufacturer === 'Hewlett Packard (HP)');
    expect(hpPrinters.length).toBe(HP_NETWORK_PRINTER_PRESETS.length);
    expect(hpPrinters[0].id).toBe('prt-hp-lj-4m');
    expect(hpPrinters[0].printerSpecs?.releaseYear).toBe(1993);
    expect(hpPrinters[hpPrinters.length - 1].printerSpecs?.releaseYear).toBeGreaterThanOrEqual(2024);

    for (let i = 1; i < allPrinters.length; i += 1) {
      const prevYear = allPrinters[i - 1].printerSpecs?.releaseYear ?? 9999;
      const currYear = allPrinters[i].printerSpecs?.releaseYear ?? 9999;
      expect(currYear).toBeGreaterThanOrEqual(prevYear);
    }

    // 3. Verify key historical & latest HP network printer generations are present
    const expectedIds = [
      'prt-hp-lj-4m',
      'prt-hp-lj-4000n',
      'prt-hp-lj-4250n',
      'prt-hp-lj-p2055dn',
      'prt-hp-lj-p3015dn',
      'prt-hp-lj-m401dn',
      'prt-hp-lj-m402dn',
      'prt-hp-laserjet-m404dn',
      'prt-hp-color-m479fdw',
      'prt-hp-enterprise-m611dn',
      'prt-hp-designjet-t650',
      'prt-hp-lj-4003dn',
      'prt-hp-lj-4103fdn',
      'prt-hp-clj-e87750dn',
      'prt-hp-clj-5700dn',
      'prt-hp-clj-6800dn',
      'prt-hp-ojp-9130b',
      'prt-hp-dj-t850',
      'prt-hp-clj-3203dw',
      'prt-hp-clj-4303fdw',
      'prt-hp-dj-xl3800',
    ];
    for (const id of expectedIds) {
      expect(allPrinters.some((p) => p.id === id)).toBe(true);
    }

    // 4. Verify sortCatalogEntriesChronologically restores oldest -> newest even from reversed/shuffled input
    const reversedCatalog = [...allCatalog].reverse();
    const resorted = sortCatalogEntriesChronologically(reversedCatalog);
    const resortedPrinters = resorted.filter((c) => c.type === 'printer' || c.baseElementType === 'printer');
    expect(resortedPrinters[0].id).toBe('prt-hp-lj-4m');
    for (let i = 1; i < resortedPrinters.length; i += 1) {
      expect(resortedPrinters[i].printerSpecs?.releaseYear ?? 9999).toBeGreaterThanOrEqual(
        resortedPrinters[i - 1].printerSpecs?.releaseYear ?? 9999
      );
    }

    // 5. Verify network discovery catalog matching picks exact HP network printer models
    const match4003 = matchDiscoveredDeviceToCatalog(
      {
        hostname: 'NPI-HP-4003DN',
        vendor: 'HP Inc.',
        deviceCategory: 'printer',
        hardwareModel: 'HP LaserJet Pro 4003dn',
        detectedDetails: 'HP LaserJet Pro 4003dn Network Printer',
        isGateway: false,
      },
      allCatalog
    );
    expect(match4003.entry?.id).toBe('prt-hp-lj-4003dn');
    expect(match4003.confidence).toBe('exact');
  });

  it('filters network scan devices by CIDR, IP interval, Arabic numerals, prefix, or saved range label and generates per-range device type reports (CSV & Excel)', () => {
    const savedRanges = [
      { label: 'نطاق الإدارة الرئيسي', fromIp: '192.168.10.0/24', toIp: '' },
      { label: 'نطاق الطابعات والمختبرات', fromIp: '10.20.5.1', toIp: '10.20.5.100' },
    ];

    const catalog = toDeviceCatalogEntries();
    const subMain: SubFacility = {
      id: 'sub-net-1',
      name: 'المبنى الإداري',
      code: 'ADM',
      floorsCount: 2,
    };
    const floor1: SiteFloorPlan = {
      id: 'fl-net-1',
      subFacilityId: subMain.id,
      floorNumber: 1,
      siteCode: 'ADM-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-it', name: 'غرفة تقنية المعلومات', x: 100, y: 100, width: 200, height: 150 }],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [],
      cables: [],
    };

    const baseDeviceMeta = {
      scanId: 'scan-test-1',
      interfaceName: 'en0',
      isLocalHost: false,
      isWired: true,
      hops: 1,
      discoveredAt: '2026-12-15T12:00:00.000Z',
    };

    const sampleDevices: DiscoveredNetworkDevice[] = [
      {
        ...baseDeviceMeta,
        id: 'dev-rtr-1',
        ipAddress: '192.168.10.1',
        macAddress: '00:11:22:33:44:01',
        hostname: 'CORE-GW-01',
        vendor: 'Cisco Systems',
        deviceCategory: 'router',
        osFamily: 'network_os',
        detectedOs: 'Cisco IOS XE',
        isGateway: true,
        rttMs: 1.2,
        deviceStatus: 'active',
        subnetRange: '192.168.10.0/24',
        assignedBuildingId: subMain.id,
        assignedFloorId: floor1.id,
        assignedRoomId: 'rm-it',
      },
      {
        ...baseDeviceMeta,
        id: 'dev-pc-1',
        ipAddress: '192.168.10.25',
        macAddress: '00:11:22:33:44:25',
        hostname: 'ADM-WS-01',
        vendor: 'Dell Inc.',
        hardwareModel: 'Dell OptiPlex 7010',
        deviceCategory: 'computer',
        osFamily: 'windows',
        detectedOs: 'Windows 11 Pro',
        isGateway: false,
        rttMs: 3.4,
        deviceStatus: 'active',
        subnetRange: '192.168.10.0/24',
        assignedBuildingId: subMain.id,
        assignedFloorId: floor1.id,
        assignedRoomId: 'rm-it',
      },
      {
        ...baseDeviceMeta,
        id: 'dev-prt-1',
        ipAddress: '192.168.10.40',
        macAddress: '00:11:22:33:44:40',
        hostname: 'NPI-HP-4003DN',
        vendor: 'HP Inc.',
        hardwareModel: 'HP LaserJet Pro 4003dn',
        detectedDetails: 'HP LaserJet Pro 4003dn Network Printer',
        deviceCategory: 'printer',
        osFamily: 'printer_fw',
        detectedOs: 'HP FutureSmart',
        isGateway: false,
        rttMs: null,
        deviceStatus: 'silent_idle',
        subnetRange: '192.168.10.0/24',
      },
      {
        ...baseDeviceMeta,
        id: 'dev-sw-2',
        ipAddress: '10.20.5.10',
        macAddress: 'AA:BB:CC:DD:EE:10',
        hostname: 'LAB-SW-01',
        vendor: 'Aruba Networks',
        deviceCategory: 'switch',
        osFamily: 'network_os',
        detectedOs: 'ArubaOS-CX',
        isGateway: false,
        rttMs: 2.1,
        deviceStatus: 'active',
        subnetRange: '10.20.5.1-10.20.5.100',
      },
      {
        ...baseDeviceMeta,
        id: 'dev-cam-2',
        ipAddress: '10.20.5.55',
        macAddress: 'AA:BB:CC:DD:EE:55',
        hostname: 'CAM-GATE-01',
        vendor: 'Hikvision',
        deviceCategory: 'camera',
        osFamily: 'embedded',
        detectedOs: 'Embedded Linux',
        isGateway: false,
        rttMs: null,
        deviceStatus: 'offline_dormant',
        subnetRange: '10.20.5.1-10.20.5.100',
      },
    ];

    // 1. CIDR parsing & matching (standard & Arabic-Indic digits)
    const cidrFilter = parseIpRangeSearchFilter('192.168.10.0/24');
    expect(cidrFilter.mode).toBe('cidr');
    const arabicCidrFilter = parseIpRangeSearchFilter('١٩٢.١٦٨.١٠.٠/٢٤');
    expect(arabicCidrFilter.mode).toBe('cidr');
    expect(arabicCidrFilter.fromInt).toBe(cidrFilter.fromInt);
    expect(arabicCidrFilter.toInt).toBe(cidrFilter.toInt);
    expect(sampleDevices.filter((d) => matchesIpRangeSearchQuery(d, cidrFilter, savedRanges))).toHaveLength(3);

    // 2. Explicit interval parsing & matching (short suffix + Arabic connector "إلى")
    const shortInterval = parseIpRangeSearchFilter('10.20.5.1-20');
    expect(shortInterval.mode).toBe('interval');
    expect(sampleDevices.filter((d) => matchesIpRangeSearchQuery(d, shortInterval, savedRanges)).map((d) => d.ipAddress)).toEqual([
      '10.20.5.10',
    ]);
    const arabicInterval = parseIpRangeSearchFilter('10.20.5.1 إلى 10.20.5.60');
    expect(arabicInterval.mode).toBe('interval');
    expect(sampleDevices.filter((d) => matchesIpRangeSearchQuery(d, arabicInterval, savedRanges))).toHaveLength(2);

    // 3. Exact single IP matching
    const exactFilter = parseIpRangeSearchFilter('192.168.10.40');
    expect(exactFilter.mode).toBe('exact_ip');
    expect(sampleDevices.filter((d) => matchesIpRangeSearchQuery(d, exactFilter, savedRanges)).map((d) => d.id)).toEqual([
      'dev-prt-1',
    ]);

    // 4. Partial IP prefix & saved range label matching
    const prefixFilter = parseIpRangeSearchFilter('10.20.5.');
    expect(prefixFilter.mode).toBe('prefix_or_text');
    expect(sampleDevices.filter((d) => matchesIpRangeSearchQuery(d, prefixFilter, savedRanges))).toHaveLength(2);

    const labelFilter = parseIpRangeSearchFilter('نطاق الإدارة');
    expect(labelFilter.mode).toBe('prefix_or_text');
    expect(sampleDevices.filter((d) => matchesIpRangeSearchQuery(d, labelFilter, savedRanges))).toHaveLength(3);

    // 5. Build structured per-IP-range reports and verify totals, numeric sorting, category counts, and locations
    const bundle = buildNetworkRangeReports({
      devices: sampleDevices,
      facility: defaultDemoFacility,
      scan: null,
      deviceCatalog: catalog,
      subFacilities: [subMain],
      sites: [floor1],
      savedIpRanges: savedRanges,
      searchFilterLabel: 'جميع النطاقات',
    });

    expect(bundle.totalRangesCount).toBe(2);
    expect(bundle.totalDevicesCount).toBe(5);
    expect(bundle.totalActiveCount).toBe(3);
    expect(bundle.totalSilentCount).toBe(1);
    expect(bundle.totalDormantCount).toBe(1);
    expect(bundle.overallCategoryCounts.router).toBe(1);
    expect(bundle.overallCategoryCounts.computer).toBe(1);
    expect(bundle.overallCategoryCounts.printer).toBe(1);
    expect(bundle.overallCategoryCounts.switch).toBe(1);
    expect(bundle.overallCategoryCounts.camera).toBe(1);

    // Numerically sorted: 10.20.5.* comes before 192.168.10.*
    expect(bundle.rangeReports[0].rangeKey).toBe('10.20.5.1-10.20.5.100');
    expect(bundle.rangeReports[0].rangeLabel).toContain('نطاق الطابعات والمختبرات');
    expect(bundle.rangeReports[0].totalDevices).toBe(2);
    expect(bundle.rangeReports[0].categoryCounts.switch).toBe(1);
    expect(bundle.rangeReports[0].categoryCounts.camera).toBe(1);
    expect(bundle.rangeReports[0].activeCount).toBe(1);
    expect(bundle.rangeReports[0].dormantCount).toBe(1);

    expect(bundle.rangeReports[1].rangeKey).toBe('192.168.10.0/24');
    expect(bundle.rangeReports[1].rangeLabel).toContain('نطاق الإدارة الرئيسي');
    expect(bundle.rangeReports[1].totalDevices).toBe(3);
    expect(bundle.rangeReports[1].categoryCounts.router).toBe(1);
    expect(bundle.rangeReports[1].categoryCounts.computer).toBe(1);
    expect(bundle.rangeReports[1].categoryCounts.printer).toBe(1);
    expect(bundle.rangeReports[1].firstIp).toBe('192.168.10.1');
    expect(bundle.rangeReports[1].lastIp).toBe('192.168.10.40');
    expect(bundle.rangeReports[1].devices[0].locationDisplay).toContain('المبنى الإداري');
    expect(bundle.rangeReports[1].devices[0].locationDisplay).toContain('غرفة تقنية المعلومات');

    // 6. Export CSV & Excel HTML for all ranges and for a single isolated IP range
    const csvAll = networkRangeReportToCsv(bundle);
    expect(csvAll.startsWith('\uFEFF')).toBe(true);
    expect(csvAll).toContain('192.168.10.0/24');
    expect(csvAll).toContain('10.20.5.1-10.20.5.100');
    expect(csvAll).toContain('طابعة شبكية');

    const csvSingle = networkRangeReportToCsv(bundle, '192.168.10.0/24');
    expect(csvSingle).toContain('192.168.10.0/24');
    expect(csvSingle).toContain('192.168.10.40');
    expect(csvSingle).not.toContain('10.20.5.10');

    const excelSingle = networkRangeReportToExcelHtml(bundle, '10.20.5.1-10.20.5.100');
    expect(excelSingle).toContain('dir="rtl"');
    expect(excelSingle).toContain('10.20.5.1-10.20.5.100');
    expect(excelSingle).toContain('CAM-GATE-01');
    expect(excelSingle).not.toContain('192.168.10.25');
  });

  it('defines and tests network points with number, coding, and location from both the engineering floorplan and network testing workflows', async () => {
    // 1. Point number normalization & coding formats (including Arabic-Indic digits)
    expect(normalizePointNumber('٧')).toBe('07');
    expect(normalizePointNumber('P12')).toBe('12');
    expect(normalizePointNumber('5a')).toBe('05A');
    expect(parseNetworkPointNumberFromCode('ADM-GF-R1-P09')).toBe('09');

    expect(
      buildNetworkPointCode({
        format: 'standard',
        siteCode: 'ADM-GF',
        rackCode: 'R1',
        pointNumber: '4',
      })
    ).toBe('ADM-GF-R1-P04');
    expect(
      buildNetworkPointCode({
        format: 'detailed',
        buildingCode: 'B1',
        floorBadge: 'GF',
        rackCode: 'R2',
        patchPanelCode: 'PP1-04',
        pointNumber: '١٤',
      })
    ).toBe('B1-GF-R2-PP1-P14');
    expect(
      buildNetworkPointCode({
        format: 'rack_port',
        rackCode: 'R3',
        pointNumber: '2',
      })
    ).toBe('R3-P02');
    expect(
      buildNetworkPointCode({
        format: 'custom',
        pointNumber: '1',
        customCode: 'NET-SEC-99',
      })
    ).toBe('NET-SEC-99');

    // 2. Setup workspace with 2 floors, switch, room, wallJack, and a discovered network device
    usePlannerStore.getState().resetDemoWorkspace();
    const initState = usePlannerStore.getState();
    const gf = initState.sites[0];
    const f1 = initState.sites[1];
    expect(gf).toBeDefined();
    expect(f1).toBeDefined();

    // Ensure modal exclusivity when opening NetworkPointTestModal
    usePlannerStore.getState().setBomModalOpen(true);
    expect(usePlannerStore.getState().isBomModalOpen).toBe(true);
    usePlannerStore.getState().setNetworkPointTestTarget({
      source: 'floorplan',
      siteId: gf.id,
    });
    expect(usePlannerStore.getState().isBomModalOpen).toBe(false);
    expect(usePlannerStore.getState().networkPointTestTarget?.source).toBe('floorplan');

    // 3. Define/test an existing wallJack from the Engineering Floorplan
    const addedRoomId = usePlannerStore.getState().addRoom({
      name: 'غرفة تقنية المعلومات',
      x: 180,
      y: 160,
      width: 240,
      height: 180,
    });
    const gfReady = usePlannerStore.getState().sites.find((s) => s.id === gf.id)!;
    const existingJack = gfReady.elements.find((e) => e.type === 'wallJack')!;
    const floorSwitch = gfReady.elements.find((e) => e.type === 'switch')!;
    const firstRoom = gfReady.rooms.find((r) => r.id === addedRoomId)!;
    expect(existingJack).toBeDefined();
    expect(firstRoom).toBeDefined();

    const floorUpdate = await usePlannerStore.getState().saveNetworkPointDefinition({
      elementId: existingJack.id,
      sourceSiteId: gf.id,
      targetSiteId: gf.id,
      buildingId: gf.subFacilityId ?? null,
      roomId: firstRoom.id,
      pointNumber: '٠٧',
      pointCode: 'M1-GF-R1-P07',
      pointCodeFormat: 'detailed',
      pointLocation: 'الجدار الشمالي — خلف مكتب الاستقبال',
      jackVariant: 'dual',
      patchPanelPort: 'PP1-07',
      switchPort: 'Gi1/0/7',
      vlanId: 'VLAN 10',
      connectedSwitchId: floorSwitch?.id ?? null,
      autoConnectCable: true,
      ipAddress: '192.168.10.25',
      pointTest: {
        status: 'passed',
        testedAt: '2026-12-15T14:00:00.000Z',
        testedFrom: 'floorplan',
        targetHost: '192.168.10.25',
        remoteAddress: '192.168.10.25',
        pingSucceeded: true,
        rttMs: 2.4,
        linkSpeedMbps: '1000 Mbps (1G)',
        notes: 'اختبار Fluke ناجح',
      },
    });

    expect(floorUpdate).not.toBeNull();
    expect(floorUpdate?.created).toBe(false);
    expect(floorUpdate?.pointNumber).toBe('07');
    expect(floorUpdate?.pointCode).toBe('M1-GF-R1-P07');

    const gfAfterEdit = usePlannerStore.getState().sites.find((s) => s.id === gf.id)!;
    const editedJack = gfAfterEdit.elements.find((e) => e.id === existingJack.id)!;
    expect(editedJack.name).toBe('M1-GF-R1-P07');
    expect(editedJack.pointNumber).toBe('07');
    expect(editedJack.pointCode).toBe('M1-GF-R1-P07');
    expect(editedJack.pointLocation).toBe('الجدار الشمالي — خلف مكتب الاستقبال');
    expect(editedJack.patchPanelPort).toBe('PP1-07');
    expect(editedJack.switchPort).toBe('Gi1/0/7');
    expect(editedJack.vlanId).toBe('VLAN 10');
    expect(editedJack.jackVariant).toBe('dual');
    expect(editedJack.pointTest?.status).toBe('passed');
    expect(editedJack.pointTest?.testedFrom).toBe('floorplan');

    // Duplicate code detector catches M1-GF-R1-P07 for new points, but excludes existingJack itself
    expect(
      findDuplicatePointCodes(
        usePlannerStore.getState().sites,
        usePlannerStore.getState().subFacilities,
        'M1-GF-R1-P07'
      )
    ).toHaveLength(1);
    expect(
      findDuplicatePointCodes(
        usePlannerStore.getState().sites,
        usePlannerStore.getState().subFacilities,
        'M1-GF-R1-P07',
        existingJack.id
      )
    ).toHaveLength(0);

    // 4. Create & define a NEW wallJack directly from Network Testing linked to a discovered device
    const testScanDev: DiscoveredNetworkDevice = {
      id: 'dev-pt-test-1',
      scanId: 'scan-pt-1',
      ipAddress: '192.168.10.88',
      macAddress: 'AA:BB:CC:11:22:88',
      hostname: 'OFFICE-PC-88',
      vendor: 'Dell Inc.',
      interfaceName: 'en0',
      subnetRange: '192.168.10.0/24',
      deviceCategory: 'computer',
      osFamily: 'windows',
      detectedOs: 'Windows 11',
      isGateway: false,
      isLocalHost: false,
      isWired: true,
      rttMs: 1.8,
      hops: 1,
      deviceStatus: 'active',
      discoveredAt: '2026-12-15T14:05:00.000Z',
    };
    usePlannerStore.setState({
      latestNetworkScan: {
        id: 'scan-pt-1',
        triggerType: 'manual',
        interfaceName: 'en0',
        subnetCidr: '192.168.10.0/24',
        gatewayIp: '192.168.10.1',
        gatewayMac: '00:11:22:33:44:55',
        localIp: '192.168.10.10',
        devicesCount: 1,
        startedAt: '2026-12-15T14:04:00.000Z',
        completedAt: '2026-12-15T14:05:00.000Z',
        devices: [testScanDev],
      },
    });

    const nextSuggested = suggestNextPointNumber(gfAfterEdit);
    expect(nextSuggested).not.toBe('07');

    const netCreated = await usePlannerStore.getState().saveNetworkPointDefinition({
      targetSiteId: gf.id,
      buildingId: gf.subFacilityId ?? null,
      roomId: firstRoom.id,
      pointNumber: nextSuggested,
      pointCode: `M1-GF-R1-P${nextSuggested}`,
      pointCodeFormat: 'standard',
      pointLocation: 'الجدار الشرقي — بجانب مكتب المحاسبة',
      jackVariant: 'single',
      patchPanelPort: `PP1-${nextSuggested}`,
      switchPort: 'Gi1/0/18',
      connectedSwitchId: floorSwitch?.id ?? null,
      autoConnectCable: true,
      ipAddress: '192.168.10.88',
      serialOrMac: 'AA:BB:CC:11:22:88',
      linkedDiscoveredDeviceId: testScanDev.id,
      pointTest: {
        status: 'passed',
        testedAt: '2026-12-15T14:06:00.000Z',
        testedFrom: 'network_test',
        targetHost: '192.168.10.88',
        remoteAddress: '192.168.10.88',
        pingSucceeded: true,
        rttMs: 1.8,
      },
    });

    expect(netCreated).not.toBeNull();
    expect(netCreated?.created).toBe(true);

    const gfAfterCreate = usePlannerStore.getState().sites.find((s) => s.id === gf.id)!;
    const createdJack = gfAfterCreate.elements.find((e) => e.id === netCreated!.elementId)!;
    expect(createdJack).toBeDefined();
    expect(createdJack.type).toBe('wallJack');
    expect(createdJack.roomId).toBe(firstRoom.id);
    expect(createdJack.linkedDiscoveredDeviceId).toBe(testScanDev.id);
    expect(createdJack.pointTest?.testedFrom).toBe('network_test');
    // Auto-cable created between switch and newly defined point
    if (floorSwitch) {
      expect(
        gfAfterCreate.cables.some(
          (c) => c.sourceSwitchId === floorSwitch.id && c.targetElementId === createdJack.id
        )
      ).toBe(true);
    }
    // Discovered device was synchronized with point code & location
    const syncedDev = usePlannerStore
      .getState()
      .latestNetworkScan?.devices.find((d) => d.id === testScanDev.id)!;
    expect(syncedDev.assignedFloorId).toBe(gf.id);
    expect(syncedDev.assignedRoomId).toBe(firstRoom.id);
    expect(syncedDev.assignedLocation).toContain(netCreated!.pointCode);
    expect(syncedDev.matchedElementId).toBe(createdJack.id);

    // 5. Location summary & faceplate label card text helpers
    const locSummary = resolveNetworkPointLocationSummary({
      subFacility: usePlannerStore.getState().subFacilities[0],
      floor: gfAfterCreate,
      room: firstRoom,
      pointLocation: createdJack.pointLocation,
    });
    expect(locSummary).toContain(firstRoom.name);
    expect(locSummary).toContain('الجدار الشرقي');
    const cardText = buildNetworkPointLabelCardText({
      pointNumber: createdJack.pointNumber!,
      pointCode: createdJack.pointCode!,
      locationSummary: locSummary,
      patchPanelPort: createdJack.patchPanelPort,
      switchPort: createdJack.switchPort,
      ipAddress: createdJack.ipAddress,
      testStatus: 'passed',
    });
    expect(cardText).toContain(createdJack.pointCode!);
    expect(cardText).toContain('ناجحة وتعمل بكفاءة');

    // 6. Per-floor lock prevents saving a point onto a locked floor
    usePlannerStore.getState().setPlanLocked(true, f1.id);
    const lockedAttempt = await usePlannerStore.getState().saveNetworkPointDefinition({
      targetSiteId: f1.id,
      pointNumber: '99',
      pointCode: 'LOCKED-P99',
      pointCodeFormat: 'custom',
      jackVariant: 'single',
    });
    expect(lockedAttempt).toBeNull();
    usePlannerStore.getState().setPlanLocked(false, f1.id);
  });

  it('avoids redundant multi-MB localStorage serialization in markAutoSaveCheckpointSynced and syncSitesFootprintsToBackupCache', () => {
    const storeMap = new Map<string, string>();
    let fullCheckpointWrites = 0;
    let footprintWrites = 0;
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (k === 'netplan-autosave-checkpoint-v1') fullCheckpointWrites += 1;
        if (k === 'netplan-building-footprints-v1') footprintWrites += 1;
        storeMap.set(k, v);
      },
      removeItem: (k: string) => {
        storeMap.delete(k);
      },
      clear: () => storeMap.clear(),
      key: (idx: number) => Array.from(storeMap.keys())[idx] ?? null,
      get length() {
        return storeMap.size;
      },
    };
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { localStorage: mockStorage };

    try {
      const demoSite = createDemoSite();
      // 1. Write full checkpoint once (unsynced)
      writeAutoSaveCheckpoint({
        entityId: 'ent-perf-1',
        savedAtMs: 1000,
        syncedToServer: false,
        needsFullEntitySync: true,
        facility: defaultDemoFacility,
        subFacilities: [],
        activeSubFacilityId: 'sub-1',
        sites: [demoSite],
        activeSiteId: demoSite.id,
        layers: {
          showWifiCoverage: true,
          showCableLengths: true,
          showRoomDimensions: true,
          showWallLengths: false,
          showScaleHud: true,
          showGrid: true,
          showFloorplan: true,
          showElementLabels: false,
          showBaseFloorUnderlay: true,
        },
        snapToGrid: true,
      });
      expect(fullCheckpointWrites).toBe(1);
      expect(readAutoSaveCheckpoint()?.syncedToServer).toBe(false);

      // 2. Marking synced updates ONLY the tiny sync flag (0 re-writes of full multi-MB checkpoint!)
      markAutoSaveCheckpointSynced('ent-perf-1');
      expect(fullCheckpointWrites).toBe(1);
      const afterSync = readAutoSaveCheckpoint();
      expect(afterSync?.syncedToServer).toBe(true);
      expect(afterSync?.needsFullEntitySync).toBe(false);

      // 3. Footprint backup cache writes once for a new footprint, then 0 times when unchanged across drags/edits
      const fpSite: SiteFloorPlan = {
        ...demoSite,
        id: 'site-fp-perf-1',
        buildingFootprint: createDefaultBuildingFootprint(30, 18, 25),
      };
      syncSitesFootprintsToBackupCache([fpSite]);
      expect(footprintWrites).toBe(1);
      // Repeated sync with same footprint reference (e.g. moving an element on that floor) => 0 localStorage writes!
      syncSitesFootprintsToBackupCache([{ ...fpSite, elements: [...fpSite.elements] }]);
      syncSitesFootprintsToBackupCache([{ ...fpSite, rooms: [...fpSite.rooms] }]);
      expect(footprintWrites).toBe(1);
      // Changing the actual footprint triggers exactly 1 write
      syncSitesFootprintsToBackupCache([
        {
          ...fpSite,
          buildingFootprint: createDefaultBuildingFootprint(40, 22, 25),
        },
      ]);
      expect(footprintWrites).toBe(2);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('tracks workspaceReady boot gate across loadWorkspaceSnapshot so setup modal never flashes before workspace hydration', () => {
    // Simulate boot state before server workspace finishes loading
    usePlannerStore.setState({
      workspaceReady: false,
      bootError: 'تعذر الاتصال مؤقتاً',
      hasCompletedSetup: false,
    });
    expect(usePlannerStore.getState().workspaceReady).toBe(false);

    // 1. Hydrating a real persisted workspace marks workspaceReady=true, hasCompletedSetup=true, and clears bootError
    const demoSite = createDemoSite();
    usePlannerStore.getState().loadWorkspaceSnapshot({
      entityId: 'ent-boot-1',
      facility: defaultDemoFacility,
      subFacilities: [
        { id: 'subfac-main', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 1 },
      ],
      activeSubFacilityId: 'subfac-main',
      sites: [demoSite],
      activeSiteId: demoSite.id,
      layers: usePlannerStore.getState().layers,
      snapToGrid: true,
    });
    expect(usePlannerStore.getState().workspaceReady).toBe(true);
    expect(usePlannerStore.getState().hasCompletedSetup).toBe(true);
    expect(usePlannerStore.getState().bootError).toBeNull();
    expect(usePlannerStore.getState().activeEntityId).toBe('ent-boot-1');

    // 2. Hydrating null workspace (truly empty DB) still sets workspaceReady=true with hasCompletedSetup=false
    usePlannerStore.setState({ workspaceReady: false });
    usePlannerStore.getState().loadWorkspaceSnapshot(null);
    expect(usePlannerStore.getState().workspaceReady).toBe(true);
    expect(usePlannerStore.getState().hasCompletedSetup).toBe(false);
    expect(usePlannerStore.getState().activeEntityId).toBeNull();

    // Restore clean ready demo state for any subsequent assertions
    usePlannerStore.getState().resetDemoWorkspace();
  });

  it('deletes a scanned IP range cleanly via store.deleteScannedIpRange and updates devicesCount', async () => {
    usePlannerStore.setState({
      latestNetworkScan: {
        id: 'scan-del-range-1',
        triggerType: 'manual_range',
        interfaceName: 'en0',
        subnetCidr: '10.10.1.0/24 + 10.10.2.0/24',
        gatewayIp: '10.10.1.1',
        gatewayMac: null,
        localIp: '10.10.1.5',
        devicesCount: 3,
        ranges: [
          { label: 'رئيسي', fromIp: '10.10.1.0/24', toIp: '10.10.1.254' },
          { label: 'فرعي', fromIp: '10.10.2.0/24', toIp: '10.10.2.254' },
        ],
        startedAt: '2026-06-01T00:00:00.000Z',
        completedAt: '2026-06-01T00:00:05.000Z',
        devices: [
          {
            id: 'd1',
            scanId: 'scan-del-range-1',
            ipAddress: '10.10.1.10',
            macAddress: '00:11:22:33:44:10',
            hostname: 'pc-1',
            vendor: 'Dell',
            interfaceName: 'en0',
            subnetRange: '10.10.1.0/24',
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 1,
            hops: 0,
            catalogEntryId: null,
            matchedElementId: null,
            assignedRoomId: null,
            assignedFloorId: null,
            notes: '',
            discoveredAt: '2026-06-01T00:00:05.000Z',
          },
          {
            id: 'd2',
            scanId: 'scan-del-range-1',
            ipAddress: '10.10.2.20',
            macAddress: '00:11:22:33:44:20',
            hostname: 'pc-2',
            vendor: 'HP',
            interfaceName: 'en0',
            subnetRange: '10.10.2.0/24',
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 2,
            hops: 0,
            catalogEntryId: null,
            matchedElementId: null,
            assignedRoomId: null,
            assignedFloorId: null,
            notes: '',
            discoveredAt: '2026-06-01T00:00:05.000Z',
          },
          {
            id: 'd3',
            scanId: 'scan-del-range-1',
            ipAddress: '10.10.2.21',
            macAddress: '00:11:22:33:44:21',
            hostname: 'prt-2',
            vendor: 'HP',
            interfaceName: 'en0',
            subnetRange: '10.10.2.0/24',
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 2,
            hops: 0,
            catalogEntryId: null,
            matchedElementId: null,
            assignedRoomId: null,
            assignedFloorId: null,
            notes: '',
            discoveredAt: '2026-06-01T00:00:05.000Z',
          },
        ],
      },
    });

    const deletedCount = await usePlannerStore.getState().deleteScannedIpRange('10.10.2.0/24');
    expect(deletedCount).toBe(2);
    const after = usePlannerStore.getState().latestNetworkScan!;
    expect(after.devicesCount).toBe(1);
    expect(after.devices.map((d) => d.ipAddress)).toEqual(['10.10.1.10']);
    expect(after.ranges).toHaveLength(1);
    expect(after.ranges?.[0].fromIp).toBe('10.10.1.0/24');
  });

  it('builds angled-facade buildings (corner chamfer, double chamfer, slanted, angled bay), clips auto rooms inside the diagonal facade, and extrudes in 2.5D', () => {
    // 1. Exact geometric & area verification for all 4 angled facade styles
    const corner45 = analyzeAngledFacade(30, 18, {
      shape: 'corner_chamfer',
      facadeSide: 'front',
      corner: 'right',
      cutWidthMeters: 6,
      cutDepthMeters: 6,
    });
    expect(corner45.isAngled).toBe(true);
    expect(corner45.outlinePoints).toHaveLength(5);
    expect(corner45.primaryAngleDeg).toBeCloseTo(45, 1);
    expect(corner45.primaryDiagonalMeters).toBeCloseTo(8.5, 1);
    expect(corner45.netAreaM2).toBeCloseTo(522, 1); // 30*18 - (6*6/2) = 522 m²
    expect(corner45.cutAreaM2).toBeCloseTo(18, 1);

    const doubleChamfer = analyzeAngledFacade(30, 18, {
      shape: 'double_chamfer',
      facadeSide: 'front',
      cutWidthMeters: 5,
      cutDepthMeters: 5,
    });
    expect(doubleChamfer.outlinePoints).toHaveLength(6);
    expect(doubleChamfer.angledSegments).toHaveLength(2);
    expect(doubleChamfer.netAreaM2).toBeCloseTo(515, 1); // 540 - 2*(5*5/2) = 515 m²

    const slanted = analyzeAngledFacade(30, 18, {
      shape: 'slanted_facade',
      facadeSide: 'front',
      corner: 'right',
      cutWidthMeters: 6,
      cutDepthMeters: 6,
    });
    expect(slanted.outlinePoints).toHaveLength(4);
    expect(slanted.angledSegments).toHaveLength(1);
    expect(slanted.netAreaM2).toBeCloseTo(450, 1); // 540 - (30*6/2) = 450 m²

    const bayOutward = analyzeAngledFacade(30, 18, {
      shape: 'angled_bay',
      facadeSide: 'front',
      cutWidthMeters: 6,
      cutDepthMeters: 4,
      bayDirection: 'outward',
    });
    expect(bayOutward.outlinePoints).toHaveLength(5);
    expect(bayOutward.angledSegments).toHaveLength(2);
    expect(bayOutward.netAreaM2).toBeCloseTo(480, 1); // 540 - (30*4/2) = 480 m²

    // Works cleanly on every perimeter side (front, back, right, left)
    for (const side of ['front', 'back', 'right', 'left'] as const) {
      const pts = buildAngledFacadeOutlinePoints(750, 450, 25, {
        shape: 'corner_chamfer',
        facadeSide: side,
        corner: 'right',
        cutWidthMeters: 6,
        cutDepthMeters: 6,
      });
      expect(pts).toHaveLength(5);
    }

    // Quick angle helper computes exact depth for 45° and 30°
    expect(
      computeCutDepthForAngleDeg(45, 30, 18, {
        shape: 'corner_chamfer',
        facadeSide: 'front',
        cutWidthMeters: 6,
      })
    ).toBeCloseTo(6, 1);

    // 2. Store createBuildingFootprint with angledFacade + applyToAllFloors propagates across sibling floors
    usePlannerStore.getState().resetDemoWorkspace();
    const angledCfg = {
      shape: 'corner_chamfer' as const,
      facadeSide: 'front' as const,
      corner: 'right' as const,
      cutWidthMeters: 6,
      cutDepthMeters: 6,
    };
    usePlannerStore.getState().createBuildingFootprint(30, 18, {
      angledFacade: angledCfg,
      applyToAllFloors: true,
    });
    const stAfterFp = usePlannerStore.getState();
    const activeFl = stAfterFp.sites.find((s) => s.id === stAfterFp.activeSiteId)!;
    const siblingFloors = stAfterFp.sites.filter(
      (s) => s.subFacilityId === activeFl.subFacilityId
    );
    expect(siblingFloors.length).toBeGreaterThanOrEqual(2);
    for (const fl of siblingFloors) {
      expect(fl.buildingFootprint?.angledFacade?.shape).toBe('corner_chamfer');
      expect(fl.buildingFootprint?.outlinePoints).toHaveLength(5);
    }
    expect(computeFloorAreaSummary(activeFl).footprintAreaM2).toBeCloseTo(522, 1);

    // 3. Auto room layout clips corner rooms smoothly inside the angled facade polygon
    const fpAngled = createDefaultBuildingFootprint(30, 18, 25, { angledFacade: angledCfg });
    let seq = 0;
    const autoAngled = buildAutoRoomLayout(6, 12, (p) => `${p}-${++seq}`, {
      footprint: fpAngled,
      includeCorridor: true,
    });
    const fpWorldPoly = getFootprintWorldPolygon(fpAngled);
    expect(autoAngled.rooms.some((r) => Boolean(r.outlinePoints && r.outlinePoints.length >= 4))).toBe(
      true
    );
    for (const room of autoAngled.rooms) {
      const poly = getRoomFloorPolygon(room);
      for (const v of poly) {
        expect(isPointInPolygon(v.x, v.y, fpWorldPoly)).toBe(true);
      }
    }

    // 4. Adding a brand-new building with an angled facade creates all floors with that angled footprint
    usePlannerStore.getState().addSubFacility('مبنى الواجهة المائلة', 'BA', 2, 'auto', {
      widthMeters: 28,
      heightMeters: 16,
      angledFacade: {
        shape: 'double_chamfer',
        facadeSide: 'front',
        cutWidthMeters: 5,
        cutDepthMeters: 5,
      },
    });
    const afterSub = usePlannerStore.getState();
    const newBld = afterSub.subFacilities.find((sf) => sf.code === 'BA')!;
    const newBldFloors = afterSub.sites.filter((s) => s.subFacilityId === newBld.id);
    expect(newBldFloors).toHaveLength(2);
    expect(newBldFloors[0].buildingFootprint?.angledFacade?.shape).toBe('double_chamfer');
    expect(newBldFloors[0].buildingFootprint?.outlinePoints).toHaveLength(6);
    expect(newBldFloors[1].buildingFootprint?.outlinePoints).toHaveLength(6);

    // 5. 2.5D Isometric projection extrudes the 6-vertex angled building slab cleanly
    const isoScene = buildIsometricBuildingScene(newBldFloors, { rotationDeg: 25 });
    expect(isoScene.floors).toHaveLength(2);
    expect(isoScene.floors[0].slabTop).toHaveLength(6);
    expect(isoScene.floors[0].slabSideQuads).toHaveLength(6);

    // 6. Room properties: applying angled facade directly onto a room updates outlinePoints, net area, cloning, and 2.5D walls
    usePlannerStore.getState().resetDemoWorkspace();
    const roomId = usePlannerStore.getState().addRoom({
      name: 'مكتب الزاوية',
      x: 100,
      y: 100,
      width: 200,
      height: 150,
    }); // 8m x 6m = 48m² at 25 ppm
    const roomAngledCfg = {
      shape: 'corner_chamfer' as const,
      facadeSide: 'front' as const,
      corner: 'right' as const,
      cutWidthMeters: 2,
      cutDepthMeters: 2,
    };
    const roomPts = buildAngledFacadeOutlinePoints(200, 150, 25, roomAngledCfg)!;
    expect(roomPts).toHaveLength(5);
    usePlannerStore.getState().updateRoom(roomId, {
      angledFacade: roomAngledCfg,
      outlinePoints: roomPts,
    });
    const siteWithAngledRoom = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const angledRoom = siteWithAngledRoom.rooms.find((r) => r.id === roomId)!;
    expect(angledRoom.angledFacade?.shape).toBe('corner_chamfer');
    expect(angledRoom.outlinePoints).toHaveLength(5);
    expect(getRoomAreaSqMeters(angledRoom, 25)).toBeCloseTo(46, 1); // 8*6 - (2*2/2) = 46 m²

    // 2.5D isometric view renders 5-vertex angled room polygon cleanly
    const isoRoomScene = buildIsometricBuildingScene([siteWithAngledRoom], { rotationDeg: 25 });
    const isoAngledRoom = isoRoomScene.floors[0].rooms.find((rm) => rm.room.id === roomId)!;
    expect(isoAngledRoom.floorPolygon).toHaveLength(5);

    // Clearing angled facade restores clean 48m² rectangular room
    usePlannerStore.getState().updateRoom(roomId, {
      angledFacade: null,
      outlinePoints: undefined,
    });
    const restoredRectRoom = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!
      .rooms.find((r) => r.id === roomId)!;
    expect(restoredRectRoom.angledFacade).toBeNull();
    expect(restoredRectRoom.outlinePoints).toBeUndefined();
    expect(getRoomAreaSqMeters(restoredRectRoom, 25)).toBeCloseTo(48, 1);
  });

  it('replaces old room boundaries cleanly on angle edits, wall openings, removed edges, recessed cutouts, vertex split/delete, doors, cloning, and 2.5D', () => {
    // 1. Removing a wall edge & carving a passage opening splits solidSegments with zero stroke across openings
    const baseRoom: FloorRoom = {
      id: 'rm-bnd-1',
      name: 'صالة مفتوحة',
      x: 100,
      y: 100,
      width: 200, // 8m at 25 ppm
      height: 150, // 6m at 25 ppm
      openWallEdges: [2], // bottom wall removed completely
      wallOpenings: [
        { id: 'op-top', edgeIndex: 0, offsetRatio: 0.5, widthMeters: 2, kind: 'passage' },
        { id: 'op-win', edgeIndex: 1, offsetRatio: 0.5, widthMeters: 1.5, kind: 'window' },
      ],
    };
    const geom = computeRoomBoundaryGeometry(baseRoom, 25);
    expect(geom.hasCustomBoundaryEdits).toBe(true);
    expect(geom.removedEdges).toHaveLength(1);
    expect(geom.removedEdges[0].edgeIndex).toBe(2);
    // Edge 2 is completely omitted from solidSegments!
    expect(geom.solidSegments.some((s) => s.edgeIndex === 2)).toBe(false);
    // Edge 0 (top, 200px) with 2m (50px) centered opening splits into [0..75] and [125..200]
    const edge0Segs = geom.solidSegments.filter((s) => s.edgeIndex === 0);
    expect(edge0Segs).toHaveLength(2);
    expect(edge0Segs[0].a).toEqual({ x: 0, y: 0 });
    expect(edge0Segs[0].b).toEqual({ x: 75, y: 0 });
    expect(edge0Segs[1].a).toEqual({ x: 125, y: 0 });
    expect(edge0Segs[1].b).toEqual({ x: 200, y: 0 });
    expect(geom.openingGaps).toHaveLength(2);
    expect(geom.openingGaps[0].a).toEqual({ x: 75, y: 0 });
    expect(geom.openingGaps[0].b).toEqual({ x: 125, y: 0 });
    // Edge 3 (left) remains intact as a single solid segment
    expect(geom.solidSegments.filter((s) => s.edgeIndex === 3)).toHaveLength(1);

    // 2. Recessed boundary cutout/notch replaces the straight wall with an 8-vertex indented polygon on every side
    for (const side of ['front', 'back', 'right', 'left'] as const) {
      const notch = buildRecessedNotchBoundary(200, 150, 25, {
        side,
        position: 'center',
        widthMeters: 2,
        depthMeters: 1.5,
      });
      expect(notch.outlinePoints).toHaveLength(8);
      expect(notch.notchBackEdgeIndex).toBeGreaterThanOrEqual(0);
      expect(notch.notchBackEdgeIndex).toBeLessThan(8);
    }

    // 3. Splitting an edge inserts midpoint vertex & shifts openWallEdges/wallOpenings accurately
    const splitPatch = splitRoomBoundaryEdge(baseRoom, 0);
    expect(splitPatch.outlinePoints).toHaveLength(5);
    expect(splitPatch.outlinePoints![1]).toEqual({ x: 100, y: 0 });
    // Previous open edge 2 shifts to index 3; window opening on edge 1 shifts to index 2
    expect(splitPatch.openWallEdges).toEqual([3]);
    expect(splitPatch.wallOpenings?.find((o) => o.id === 'op-win')?.edgeIndex).toBe(2);

    // Deleting a vertex removes dead bounds, re-normalizes (x, y, width, height), and prunes invalid indices
    const delPatch = deleteRoomBoundaryVertex(
      {
        ...baseRoom,
        outlinePoints: [
          { x: 0, y: 0 },
          { x: 200, y: 0 },
          { x: 200, y: 100 },
          { x: 150, y: 150 },
          { x: 0, y: 150 },
        ],
        openWallEdges: [4],
      },
      2
    );
    expect(delPatch).not.toBeNull();
    expect(delPatch!.outlinePoints).toHaveLength(4);
    expect(delPatch!.openWallEdges).toEqual([]); // index 4 pruned cleanly

    // Refuses to delete below 3 vertices
    expect(
      deleteRoomBoundaryVertex(
        {
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          outlinePoints: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 50, y: 100 },
          ],
        },
        0
      )
    ).toBeNull();

    // 4. Polygon-aware door snapping: door near chamfered corner snaps onto the diagonal wall, never floating in empty space
    const chamferPts = buildAngledFacadeOutlinePoints(200, 150, 25, {
      shape: 'corner_chamfer',
      facadeSide: 'front',
      corner: 'right',
      cutWidthMeters: 3, // 75px -> bottom right cut from (200,75) to (125,150)
      cutDepthMeters: 3,
    })!;
    const snappedDoor = computeSingleRoomDoorGeometry(
      { width: 200, height: 150, outlinePoints: chamferPts },
      {
        id: 'd-diag',
        side: 'bottom',
        offsetRatio: 0.9, // raw x=180, y=150 -> outside cut corner, closest edge is diagonal (200,75)-(125,150)
        widthMeters: 0.9,
        swing: 'inward',
        hinge: 'start',
        kind: 'single',
      },
      25
    );
    // On diagonal line x + y = 275 (from (200,75) to (125,150)): both opening endpoints must satisfy x + y ≈ 275!
    expect(snappedDoor.openingStart.x + snappedDoor.openingStart.y).toBeCloseTo(275, 0);
    expect(snappedDoor.openingEnd.x + snappedDoor.openingEnd.y).toBeCloseTo(275, 0);
    expect(snappedDoor.center.y).toBeLessThan(150);

    // 5. 2.5D Isometric projection genuinely omits openWallEdges and splits passage wall openings
    usePlannerStore.getState().resetDemoWorkspace();
    const activeId = usePlannerStore.getState().activeSiteId;
    const closedRoomId = usePlannerStore.getState().addRoom({
      name: 'غرفة مغلقة',
      x: 80,
      y: 80,
      width: 150,
      height: 120,
    });
    const openRoomId = usePlannerStore.getState().addRoom({
      name: 'غرفة بفتحة وإزالة حد',
      x: 280,
      y: 80,
      width: 160,
      height: 120,
    });
    usePlannerStore.getState().updateRoom(openRoomId, {
      openWallEdges: [2],
      wallOpenings: [{ id: 'op-iso-1', edgeIndex: 0, offsetRatio: 0.5, widthMeters: 1.8, kind: 'passage' }],
    });
    const siteIso = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    const iso = buildIsometricBuildingScene([siteIso], { rotationDeg: 25, wallHeight: 40 });
    const isoClosed = iso.floors[0].rooms.find((r) => r.room.id === closedRoomId)!;
    const isoOpen = iso.floors[0].rooms.find((r) => r.room.id === openRoomId)!;
    // Closed 4-edge room: 4 wall panels + 4 wall caps
    expect(isoClosed.wallQuads).toHaveLength(4);
    expect(isoClosed.wallCapQuads).toHaveLength(4);
    // Open room: edge 2 removed (0 panels), edge 0 split by passage into 2 panels + 2 caps, edges 1 & 3 intact -> 4 panels, 4 caps total
    expect(isoOpen.wallQuads).toHaveLength(4);
    expect(isoOpen.wallCapQuads).toHaveLength(4);
    // If edge 0 had NO opening and only edge 2 were removed, it drops strictly to 3 wall panels & 3 caps
    usePlannerStore.getState().updateRoom(openRoomId, { wallOpenings: [] });
    const siteIsoNoOpening = usePlannerStore.getState().sites.find((s) => s.id === activeId)!;
    const isoOnlyRemoved = buildIsometricBuildingScene([siteIsoNoOpening], {
      rotationDeg: 25,
      wallHeight: 40,
    }).floors[0].rooms.find((r) => r.room.id === openRoomId)!;
    expect(isoOnlyRemoved.wallQuads).toHaveLength(3);
    expect(isoOnlyRemoved.wallCapQuads).toHaveLength(3);

    // 6. Floor cloning preserves openWallEdges & wallOpenings cleanly
    usePlannerStore.getState().updateRoom(openRoomId, {
      openWallEdges: [2],
      wallOpenings: [{ id: 'op-clone', edgeIndex: 0, offsetRatio: 0.4, widthMeters: 1.5, kind: 'arch' }],
    });
    const clonedTargetId = usePlannerStore.getState().cloneActiveFloorToTarget();
    expect(clonedTargetId).toBeTruthy();
    const clonedSite = usePlannerStore.getState().sites.find((s) => s.id === clonedTargetId)!;
    const clonedOpenRoom = clonedSite.rooms.find((r) => r.name === 'غرفة بفتحة وإزالة حد')!;
    expect(clonedOpenRoom.openWallEdges).toEqual([2]);
    expect(clonedOpenRoom.wallOpenings).toHaveLength(1);
    expect(clonedOpenRoom.wallOpenings?.[0].kind).toBe('arch');
  });

  it('orients doors and building accessories inward along angled building/room walls and auto-realigns them when an angle is created', () => {
    // 1. Exact ray-casting inward rotation on convex chamfer AND concave inward V-bay (never flips outward!)
    const chamferLocal = buildAngledFacadeOutlinePoints(500, 300, 25, {
      shape: 'corner_chamfer',
      facadeSide: 'front',
      corner: 'right',
      cutWidthMeters: 4, // 100px -> diagonal from (500,200) to (400,300)
      cutDepthMeters: 4,
    })!;
    const diagEdgeIdx = chamferLocal.findIndex((p, i) => {
      const nxt = chamferLocal[(i + 1) % chamferLocal.length];
      return Math.abs(nxt.x - p.x) > 1 && Math.abs(nxt.y - p.y) > 1;
    });
    expect(diagEdgeIdx).toBeGreaterThanOrEqual(0);
    const dA = chamferLocal[diagEdgeIdx];
    const dB = chamferLocal[(diagEdgeIdx + 1) % chamferLocal.length];
    const inwardChamfer = computePolygonEdgeInwardRotationDeg(dA, dB, chamferLocal, false);
    // For bottom-right 45° chamfer, local -Y swing (+sin(r), -cos(r)) must point UP-LEFT (-0.707, -0.707) => 315°!
    expect(inwardChamfer.rotationDeg).toBe(315);
    const rad315 = (inwardChamfer.rotationDeg * Math.PI) / 180;
    const midC = { x: (dA.x + dB.x) / 2, y: (dA.y + dB.y) / 2 };
    expect(
      isPointStrictlyInPolygon(midC.x + Math.sin(rad315) * 4, midC.y - Math.cos(rad315) * 4, chamferLocal)
    ).toBe(true);

    // Concave inward V-bay: BOTH angled V-edges must swing strictly inside the building!
    const inwardBay = buildAngledFacadeOutlinePoints(500, 300, 25, {
      shape: 'angled_bay',
      facadeSide: 'front',
      cutWidthMeters: 6,
      cutDepthMeters: 4,
      bayDirection: 'inward',
    })!;
    for (let i = 0; i < inwardBay.length; i += 1) {
      const a = inwardBay[i];
      const b = inwardBay[(i + 1) % inwardBay.length];
      if (Math.abs(b.x - a.x) < 1 || Math.abs(b.y - a.y) < 1) continue;
      const res = computePolygonEdgeInwardRotationDeg(a, b, inwardBay, false);
      const r = (res.rotationDeg * Math.PI) / 180;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      expect(isPointStrictlyInPolygon(mx + Math.sin(r) * 4, my - Math.cos(r) * 4, inwardBay)).toBe(true);
    }

    // 2. Creating an angled facade on an existing building auto-realigns exterior door & corner electrical panel onto the diagonal wall!
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الزاوية والأبواب', 'ANGD', 1);
    usePlannerStore.getState().createBuildingFootprint(20, 12, { applyToAllFloors: true }); // 500×300 px at 25 ppm
    const flBefore = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const fp0 = flBefore.buildingFootprint!;

    // Place a front-right exterior double door on the old rectangular bottom wall near right corner (x = fp0.x + 460, y = fp0.y + 300)
    const extDoorId = usePlannerStore
      .getState()
      .addBuildingSymbol('door_double', fp0.x + 460, fp0.y + fp0.height);
    // Place an electrical panel tucked inside the bottom-right corner that gets cut away
    const panelId = usePlannerStore
      .getState()
      .addBuildingSymbol('electrical_panel', fp0.x + 480, fp0.y + fp0.height - 15);

    const doorBefore = usePlannerStore
      .getState()
      .sites.find((s) => s.id === flBefore.id)!
      .buildingSymbols!.find((s) => s.id === extDoorId)!;
    expect(doorBefore.rotationDeg).toBe(0);

    // Apply a 45° front-right corner chamfer to the building!
    usePlannerStore.getState().createBuildingFootprint(20, 12, {
      applyToAllFloors: true,
      angledFacade: {
        shape: 'corner_chamfer',
        facadeSide: 'front',
        corner: 'right',
        cutWidthMeters: 4,
        cutDepthMeters: 4,
      },
    });

    const flAfter = usePlannerStore
      .getState()
      .sites.find((s) => s.id === flBefore.id)!;
    const doorAfter = flAfter.buildingSymbols!.find((s) => s.id === extDoorId)!;
    const panelAfter = flAfter.buildingSymbols!.find((s) => s.id === panelId)!;
    // Door automatically moved onto the 45° diagonal edge and rotated to 315° (swinging inward into building)!
    expect(doorAfter.rotationDeg).toBe(315);
    expect(doorAfter.y).toBeLessThan(fp0.y + fp0.height);
    // Electrical panel was pulled safely inside against the diagonal wall and rotated to 315°!
    expect(panelAfter.rotationDeg).toBe(315);

    // 3. Snap helper aligns wall-backed MEP accessory flush inside diagonal wall & skips openWallEdges
    const snapPanel = snapAccessoryToNearestWall(
      flAfter,
      { x: fp0.x + 455, y: fp0.y + 255 },
      28,
      20,
      'fire_safety',
      48
    );
    expect(snapPanel.snapped).toBe(true);
    expect(snapPanel.rotationDeg).toBe(315);

    // 4. Integrated room door dragged onto a diagonal wall updates edgeIndex & virtual 2.5D door uses exact 315° angle!
    const angledRoom: FloorRoom = {
      id: 'rm-diag-door',
      name: 'مكتب ركني',
      x: 100,
      y: 100,
      width: 200,
      height: 150,
      outlinePoints: buildAngledFacadeOutlinePoints(200, 150, 25, {
        shape: 'corner_chamfer',
        facadeSide: 'front',
        corner: 'right',
        cutWidthMeters: 3, // diagonal from (200,75) to (125,150) -> edgeIndex 2
        cutDepthMeters: 3,
      }),
      door: { id: 'd1', side: 'bottom', offsetRatio: 0.5, widthMeters: 0.9, swing: 'inward', hinge: 'start', kind: 'single' },
    };
    const draggedDoor = projectPointerToRoomWallDoor(
      angledRoom,
      { x: 165, y: 115 }, // right on diagonal edge
      angledRoom.door!,
      25
    );
    expect(draggedDoor.edgeIndex).toBe(2);
    const virtualSymbols = buildVirtualRoomDoorSymbols(
      { ...angledRoom, door: draggedDoor, doors: [draggedDoor] },
      25
    );
    expect(virtualSymbols).toHaveLength(1);
    expect(virtualSymbols[0].rotationDeg).toBe(315);

    // Outward swing flips cleanly by 180° to 135°
    const outwardVirtual = buildVirtualRoomDoorSymbols(
      { ...angledRoom, door: { ...draggedDoor, swing: 'outward' }, doors: [{ ...draggedDoor, swing: 'outward' }] },
      25
    );
    expect(outwardVirtual[0].rotationDeg).toBe(135);
  });

  it('removes empty parts of buildingFootprint so slab appears ONLY where built structure exists (L/U/angled/courtyard/disconnected wings)', () => {
    // 1. L-shaped rooms inside an oversized manual 30x18m footprint: trimming removes empty quadrant completely!
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى بدون فراغ', 'TRIM', 1);
    usePlannerStore.getState().createBuildingFootprint(30, 18); // 540 m² oversized manual slab
    const floorId = usePlannerStore.getState().activeSiteId;

    // Build 3 rooms forming an L-shape (each 4m×4m = 100×100px = 16 m² => total 48 m², bottom-right 16 m² is EMPTY!)
    usePlannerStore.getState().addRoom({ name: 'غرفة 1', x: 200, y: 200, width: 100, height: 100 });
    usePlannerStore.getState().addRoom({ name: 'غرفة 2', x: 300, y: 200, width: 100, height: 100 });
    usePlannerStore.getState().addRoom({ name: 'غرفة 3', x: 200, y: 300, width: 100, height: 100 });

    const beforeTrimArea = computeFloorAreaSummary(
      usePlannerStore.getState().sites.find((s) => s.id === floorId)!
    );
    expect(beforeTrimArea.remainingFootprintAreaM2).toBeGreaterThan(400);

    // Click «إزالة الجزء الفارغ من المسطح» (`fitBuildingFootprintToBounds`)
    expect(usePlannerStore.getState().fitBuildingFootprintToBounds(true)).toBe(true);
    const flTrimmedL = usePlannerStore.getState().sites.find((s) => s.id === floorId)!;
    expect(flTrimmedL.buildingFootprint?.outlinePoints).toHaveLength(6); // exact 6-vertex L-polygon!
    const afterTrimArea = computeFloorAreaSummary(flTrimmedL);
    expect(afterTrimArea.footprintAreaM2).toBeCloseTo(48, 1); // 3 × 16 m², NOT 64 m²!
    expect(afterTrimArea.remainingFootprintAreaM2).toBeCloseTo(0, 1);

    // 2. O-shaped ring of 4 rooms surrounding an empty central courtyard -> cuts out `outlineHoles`!
    const ringFloor: SiteFloorPlan = {
      ...flTrimmedL,
      buildingFootprint: null,
      buildingSymbols: [],
      walls: [],
      rooms: [
        { id: 'n', name: 'شمال', x: 100, y: 100, width: 300, height: 100 }, // 12×4 = 48 m²
        { id: 's', name: 'جنوب', x: 100, y: 300, width: 300, height: 100 }, // 12×4 = 48 m²
        { id: 'w', name: 'غرب', x: 100, y: 200, width: 100, height: 100 },  // 4×4 = 16 m²
        { id: 'e', name: 'شرق', x: 300, y: 200, width: 100, height: 100 },  // 4×4 = 16 m²
      ],
    };
    const ringFp = computeBuiltOnlyFootprint(ringFloor)!;
    expect(ringFp.outlineHoles).toHaveLength(1);
    expect(ringFp.outlineHoles![0]).toHaveLength(4);
    const ringArea = computeFloorAreaSummary({ ...ringFloor, buildingFootprint: ringFp });
    // Total outer = 12×12 = 144 m², minus 4×4 = 16 m² empty central courtyard => exact 128 m²!
    expect(ringArea.footprintAreaM2).toBeCloseTo(128, 1);
    expect(ringArea.remainingFootprintAreaM2).toBeCloseTo(0, 1);
    const isoRing = buildIsometricBuildingScene([{ ...ringFloor, buildingFootprint: ringFp }], {
      rotationDeg: 25,
    });
    expect(isoRing.floors[0].slabHoles).toHaveLength(1);

    // 3. Two disconnected built wings with an empty 150px gap between them -> `outlinePolygons` (2 separate islands, ZERO slab in gap!)
    const splitFloor: SiteFloorPlan = {
      ...ringFloor,
      rooms: [
        { id: 'w1', name: 'جناح أ', x: 100, y: 100, width: 100, height: 100 }, // 16 m²
        { id: 'w2', name: 'جناح ب', x: 350, y: 100, width: 100, height: 100 }, // 16 m²
      ],
    };
    const splitFp = computeBuiltOnlyFootprint(splitFloor)!;
    expect(splitFp.outlinePolygons).toHaveLength(2);
    const splitArea = computeFloorAreaSummary({ ...splitFloor, buildingFootprint: splitFp });
    expect(splitArea.footprintAreaM2).toBeCloseTo(32, 1); // 16 + 16 m², ZERO gap area counted!
    const isoSplit = buildIsometricBuildingScene([{ ...splitFloor, buildingFootprint: splitFp }], {
      rotationDeg: 25,
    });
    expect(isoSplit.floors[0].extraSlabs).toHaveLength(1);

    // 4. Angled corner room -> footprint removes the empty cut-out corner triangle (5 vertices!)
    const angledUnion = computePlanarPolygonsUnion([
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      [
        { x: 100, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 50 },
        { x: 150, y: 100 },
        { x: 100, y: 100 },
      ],
    ]);
    expect(angledUnion.outerPolygons).toHaveLength(1);
    expect(angledUnion.outerPolygons[0]).toHaveLength(5);
    expect(angledUnion.holes).toHaveLength(0);

    // 5. 2.5D Isometric view automatically strips oversized empty manual footprint slab around built rooms
    // (exact scenario: 2 rectangular halls + 1 triangular angled entrance inside a giant 30×18m slab!)
    const screenshotSite: SiteFloorPlan = {
      ...ringFloor,
      buildingFootprint: {
        x: 100,
        y: 80,
        width: 750, // huge oversized 30m slab protruding way outside the rooms!
        height: 450, // huge oversized 18m slab
        name: 'مسطح البناء',
        autoFitToBounds: false,
      },
      rooms: [
        { id: 'hall-1', name: 'صالة الاستقبال', x: 200, y: 100, width: 200, height: 150 },
        { id: 'hall-2', name: 'صالة الضيافة', x: 400, y: 100, width: 200, height: 150 },
        {
          id: 'tri-ent',
          name: 'مدخل مثلث',
          x: 400,
          y: 250,
          width: 200,
          height: 150,
          outlinePoints: [
            { x: 0, y: 0 },
            { x: 200, y: 0 },
            { x: 0, y: 150 },
          ],
        },
      ],
    };
    const isoNoExcess = buildIsometricBuildingScene([screenshotSite], { rotationDeg: 25, wallHeight: 36 });
    // Exact 6-vertex union of (صالة الاستقبال + صالة الضيافة + المدخل المثلث) — ZERO protruding rectangular slab!
    expect(isoNoExcess.floors[0].slabTop).toHaveLength(6);
    expect(isoNoExcess.floors[0].slabSideQuads).toHaveLength(6);
  });

  it('connects switches feeding one another inside the same rack cabinet (direct patch, feeder direction reversal, port accounting, 2.5D vertical patch cord, and report)', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الربط الداخلي', 'IRK', 1);
    const store = usePlannerStore.getState();

    // Place 1 cabinet and 2 switches mounted INSIDE that exact same cabinet (even at identical coordinates!)
    const rackId = store.addElement('rack', 320, 220, {
      name: 'MDF-RACK-01',
      rackMountType: 'floor_standing',
      rackUnits: 42,
    });
    const sw1Id = usePlannerStore.getState().addElement('switch', 320, 220, {
      name: 'SW-CORE-01',
      rackId,
      ports: 24,
      isPoe: true,
    });
    const sw2Id = usePlannerStore.getState().addElement('switch', 320, 220, {
      name: 'SW-ACCESS-02',
      rackId,
      ports: 24,
      isPoe: true,
    });

    // 1. Connect SW-CORE-01 feeding SW-ACCESS-02 via autoConnectCable
    usePlannerStore.getState().autoConnectCable(sw2Id, sw1Id, { cableType: 'Cat6A' });

    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const sw1 = site.elements.find((e) => e.id === sw1Id)!;
    const sw2 = site.elements.find((e) => e.id === sw2Id)!;
    expect(isSameRackSwitchFeedLink(sw1, sw2)).toBe(true);

    const intraLinks = getIntraRackSwitchFeedLinks(rackId, site.elements, site.cables);
    expect(intraLinks).toHaveLength(1);
    expect(intraLinks[0].feederSwitch.id).toBe(sw1Id);
    expect(intraLinks[0].fedSwitch.id).toBe(sw2Id);
    expect(intraLinks[0].cable.extensionMethod).toBe('direct_patch');
    expect(intraLinks[0].cable.waypoints.length).toBeGreaterThanOrEqual(2); // visible side-patch arc in 2D!

    const anchor = resolveCableAnchor(intraLinks[0].cable, site.elements, site, usePlannerStore.getState().sites)!;
    expect(anchor.isSameRack).toBe(true);
    expect(anchor.sharedRackId).toBe(rackId);
    const pts = getCableFullPoints(intraLinks[0].cable, site.elements, site, usePlannerStore.getState().sites);
    const metrics = calculateCableMetrics(
      pts,
      site.pixelsPerMeter,
      1.15,
      intraLinks[0].cable.cableType,
      anchor.verticalMeters,
      0,
      false,
      Boolean(anchor.isSameRack)
    );
    expect(metrics.horizontalMeters).toBeGreaterThanOrEqual(0.5);
    expect(metrics.totalMeters).toBeGreaterThan(0.5);

    // 2. Port accounting: BOTH feeder switch (SW-1) and fed switch (SW-2) consume 1 uplink port!
    const sw1Stats = getSwitchPowerAndPorts(sw1, site.elements, site.cables);
    const sw2Stats = getSwitchPowerAndPorts(sw2, site.elements, site.cables);
    expect(sw1Stats.usedPorts).toBe(1);
    expect(sw2Stats.usedPorts).toBe(1);
    // 3. 2.5D Isometric routes intra-rack link as a clean 4-point vertical front patch cord (NOT wall trunking!)
    const iso = buildIsometricBuildingScene([site], {
      rotationDeg: 25,
      wallHeight: 36,
      cableRoutingMode: 'wall',
    });
    const isoPatch = iso.floors[0].cables.find((c) => c.cable.id === intraLinks[0].cable.id)!;
    expect(isoPatch).toBeDefined();
    expect(isoPatch.isSameRackPatch).toBe(true);
    expect(isoPatch.wallMounted).toBe(false);
    expect(isoPatch.trunkingSegments).toBeUndefined();
    expect(isoPatch.points).toHaveLength(4);

    // 4. Comprehensive Entity Report classifies the link cleanly as "داخل نفس الكابينة (MDF-RACK-01)"
    const state = usePlannerStore.getState();
    const report = buildComprehensiveEntityReport({
      facility: state.facility,
      subFacilities: state.subFacilities,
      sites: [site],
    });
    const repLink = report.switchToSwitchLinks.find((l) => l.cableId === intraLinks[0].cable.id)!;
    expect(repLink).toBeDefined();
    expect(repLink.sourceSwitchName).toBe('SW-CORE-01');
    expect(repLink.targetSwitchName).toBe('SW-ACCESS-02');
    expect(repLink.connectionScopeLabelAr).toContain('داخل نفس الكابينة');
    expect(repLink.connectionScopeLabelAr).toContain('MDF-RACK-01');
    expect(repLink.totalMeters).toBeGreaterThanOrEqual(0.5);

    // 5. Reversing feeder direction swaps SW-CORE-01 -> SW-ACCESS-02 to SW-ACCESS-02 -> SW-CORE-01 cleanly!
    expect(usePlannerStore.getState().reverseCableDirection(intraLinks[0].cable.id)).toBe(true);
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const reversedLinks = getIntraRackSwitchFeedLinks(rackId, site.elements, site.cables);
    expect(reversedLinks).toHaveLength(1);
    expect(reversedLinks[0].feederSwitch.id).toBe(sw2Id);
    expect(reversedLinks[0].fedSwitch.id).toBe(sw1Id);
    expect(site.elements.find((e) => e.id === sw1Id)?.connectedSwitchId).toBe(sw2Id);
    expect(site.elements.find((e) => e.id === sw2Id)?.connectedSwitchId).toBeUndefined();

    // 6. Canvas drawCable finishCableAtElement between two switches in the same rack also uses direct_patch!
    const sw3Id = usePlannerStore.getState().addElement('switch', 320, 220, {
      name: 'SW-ACCESS-03',
      rackId,
      ports: 24,
    });
    usePlannerStore.getState().startCableFromSwitch(sw2Id);
    usePlannerStore.getState().finishCableAtElement(sw3Id);
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const sw3Cable = site.cables.find((c) => c.targetElementId === sw3Id)!;
    expect(sw3Cable.sourceSwitchId).toBe(sw2Id);
    expect(sw3Cable.extensionMethod).toBe('direct_patch');
    expect(sw3Cable.waypoints.length).toBeGreaterThanOrEqual(2);
  });

  it('dynamically syncs Report Studio sections, metrics, architectural additions, and newly drawn floors with live engineering changes while preserving user-edited & custom sections', () => {
    const baseSite = createDemoSite();
    const subs: SubFacility[] = [
      { id: baseSite.subFacilityId || 'subfac-main', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 },
    ];
    const baseCtx = { facility: defaultDemoFacility, subFacilities: subs, sites: [baseSite] };

    // Initial default config + first sync
    const initCfg = createDefaultReportWizardConfig(defaultDemoFacility, [baseSite]);
    expect(initCfg.autoSyncWithEngineering).toBe(true);
    const firstSync = syncReportConfigWithEngineering(initCfg, baseCtx);
    expect(firstSync.changed).toBe(true);
    expect(firstSync.nextConfig.sections.length).toBeGreaterThanOrEqual(4);
    const fp1 = computeEngineeringReportFingerprint(baseCtx);
    expect(firstSync.nextConfig.lastSyncedFingerprint).toBe(fp1);

    // User manually edits section 2 (tia-compliance) AND adds a custom section
    const userEditedCfg = {
      ...firstSync.nextConfig,
      sections: [
        ...firstSync.nextConfig.sections.map((s) =>
          s.id === 'sec-tia-compliance'
            ? { ...s, content: 'ملاحظة المهندس الخاصة المحفوظة يدوياً.', userEdited: true }
            : s
        ),
        {
          id: 'sec-custom-user-note',
          title: 'ملاحظات إدارية خاصة',
          content: 'بند تعاقدي مخصص يجب عدم مسحه عند التحديث التلقائي.',
          skillId: 'editorial-qa',
          updatedAtIso: new Date().toISOString(),
          isCustom: true,
          userEdited: true,
        },
      ],
    };

    // Now simulate engineering floorplan additions:
    // 1) Add a single-story building extension, angled facade, staircase, gypsum partition, server, and same-rack switch feed
    const rackId = baseSite.elements.find((e) => e.type === 'rack')?.id ?? 'rack-sync-1';
    const existingSw = baseSite.elements.find((e) => e.type === 'switch');
    const swFeederId = existingSw?.id ?? 'sw-sync-1';
    const updatedFloor1: SiteFloorPlan = {
      ...baseSite,
      buildingFootprint: baseSite.buildingFootprint
        ? {
          ...baseSite.buildingFootprint,
          angledFacade: {
            shape: 'corner_chamfer',
            facadeSide: 'front',
            corner: 'right',
            cutWidthMeters: 3,
            cutDepthMeters: 3,
          },
        }
        : undefined,
      buildingExtensions: [
        {
          id: 'ext-wing-1',
          name: 'الجزء المستحدث الشرقي',
          x: 780,
          y: 120,
          width: 240,
          height: 180,
          attachSide: 'right',
          storiesCount: 1,
          singleStoryOnly: true,
          connectedToMainBuilding: true,
        },
      ],
      rooms: [
        ...baseSite.rooms,
        {
          id: 'room-ext-new',
          name: 'قاعة استقبال الملحق',
          x: 790,
          y: 130,
          width: 200,
          height: 140,
          extensionWingId: 'ext-wing-1',
        },
      ],
      elements: [
        ...baseSite.elements.map((e) =>
          e.id === swFeederId ? { ...e, rackId } : e
        ),
        {
          id: 'srv-sync-1',
          type: 'server',
          name: 'SRV-CORE-01',
          x: 240,
          y: 180,
          rackId,
        },
        {
          id: 'sw-sync-2',
          type: 'switch',
          name: 'SW-ACCESS-INTRA',
          x: 240,
          y: 180,
          rackId,
          ports: 24,
          isPoe: true,
          connectedSwitchId: swFeederId,
        },
      ],
      cables: [
        ...baseSite.cables,
        {
          id: 'cbl-intra-sync-1',
          sourceSwitchId: swFeederId,
          targetElementId: 'sw-sync-2',
          cableType: 'Cat6A',
          extensionMethod: 'direct_patch',
          waypoints: [
            { x: 260, y: 180 },
            { x: 260, y: 200 },
          ],
        },
      ],
      buildingSymbols: [
        ...(baseSite.buildingSymbols ?? []),
        {
          id: 'sym-stair-1',
          symbolType: 'staircase_u',
          name: 'الدرج الرئيسي',
          x: 320,
          y: 140,
          width: 110,
          height: 90,
          rotationDeg: 0,
        },
        {
          id: 'sym-gyp-1',
          symbolType: 'gypsum_partition',
          name: 'فاصل جبسي 1',
          x: 450,
          y: 220,
          width: 120,
          height: 16,
          rotationDeg: 0,
        },
      ],
    };

    // 2) Add a brand-new drawn second floor
    const newFloor2: SiteFloorPlan = {
      id: 'site-floor-2-new',
      subFacilityId: baseSite.subFacilityId || 'subfac-main',
      floorNumber: 2,
      siteCode: 'HQ-F2',
      name: 'الدور الأول (جديد)',
      plannedRoomsCount: 2,
      plannedDesksCount: 4,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [
        {
          id: 'room-f2-1',
          name: 'مكتب الإدارة العليا',
          x: 100,
          y: 100,
          width: 250,
          height: 180,
        },
      ],
      desks: [],
      elements: [],
      cables: [],
      walls: [],
    };

    const updatedCtx = {
      facility: defaultDemoFacility,
      subFacilities: subs,
      sites: [updatedFloor1, newFloor2],
    };

    const fp2 = computeEngineeringReportFingerprint(updatedCtx);
    expect(fp2).not.toBe(fp1);

    const additions = extractEngineeringAdditionsSummary(updatedCtx);
    expect(additions.serversCount).toBe(1);
    expect(additions.sameRackSwitchLinksCount).toBe(1);
    expect(additions.extensionsCount).toBe(1);
    expect(additions.staircasesCount).toBe(1);
    expect(additions.gypsumPartitionsCount).toBe(1);
    expect(additions.hasArchitecturalHighlights).toBe(true);

    const metrics = buildReportMetricsSnapshot(updatedCtx);
    expect(metrics.serversCount).toBe(1);
    expect(metrics.extensionsCount).toBe(1);
    expect(metrics.sameRackSwitchLinksCount).toBe(1);
    expect(metrics.drawnFloorsCount).toBe(2);

    // Sync updates Report Studio automatically!
    const secondSync = syncReportConfigWithEngineering(userEditedCfg, updatedCtx);
    expect(secondSync.changed).toBe(true);
    expect(secondSync.addedFloorIds).toEqual(['site-floor-2-new']);
    expect(secondSync.nextConfig.selectedFloorIds).toContain('site-floor-2-new');
    expect(secondSync.nextConfig.lastSyncedFingerprint).toBe(fp2);

    // Auto-generated sections reflect all new engineering additions
    const execSec = secondSync.nextConfig.sections.find((s) => s.id === 'sec-exec-summary')!;
    expect(execSec.content).toContain('خادم/سيرفر');
    expect(execSec.content).toContain('ملحق بدور واحد');
    const fiberSec = secondSync.nextConfig.sections.find((s) => s.id === 'sec-fiber-backbone')!;
    expect(fiberSec.content).toContain('داخل نفس الكابينة');
    const archSec = secondSync.nextConfig.sections.find((s) => s.id === 'sec-architecture-additions')!;
    expect(archSec).toBeDefined();
    expect(archSec.content).toContain('الجزء المستحدث الشرقي');
    expect(archSec.content).toContain('فاصل جبسي');
    expect(archSec.content).toContain('درج/سلم معماري');

    // Manually edited section & custom section are strictly preserved!
    const preservedEdited = secondSync.nextConfig.sections.find((s) => s.id === 'sec-tia-compliance')!;
    expect(preservedEdited.content).toBe('ملاحظة المهندس الخاصة المحفوظة يدوياً.');
    expect(preservedEdited.userEdited).toBe(true);
    const preservedCustom = secondSync.nextConfig.sections.find((s) => s.id === 'sec-custom-user-note')!;
    expect(preservedCustom).toBeDefined();
    expect(preservedCustom.content).toBe('بند تعاقدي مخصص يجب عدم مسحه عند التحديث التلقائي.');

    // Re-running sync without further floorplan changes is idempotent (changed === false)
    const thirdSync = syncReportConfigWithEngineering(secondSync.nextConfig, updatedCtx);
    expect(thirdSync.changed).toBe(false);
  });

  it('fixes linking with switches from another building or same building: directional feeding from active floor, cross-floor/cross-building reversal, updateCableMeta source transitions, and endpoint cross-building links', () => {
    usePlannerStore.getState().resetDemoWorkspace();

    // Create Building A (2 floors) and Building B (1 floor)
    usePlannerStore.getState().addSubFacility('مبنى الإدارة A', 'BLDA', 2);
    usePlannerStore.getState().addSubFacility('مبنى الملحق B', 'BLDB', 1);

    let state = usePlannerStore.getState();
    const subA = state.subFacilities.find((sf) => sf.code === 'BLDA')!;
    const subB = state.subFacilities.find((sf) => sf.code === 'BLDB')!;
    const floorA1 = state.sites.find((s) => s.subFacilityId === subA.id && (s.floorNumber ?? 1) === 1)!;
    const floorA2 = state.sites.find((s) => s.subFacilityId === subA.id && s.floorNumber === 2)!;
    const floorB1 = state.sites.find((s) => s.subFacilityId === subB.id)!;

    // Place SW-A1 on Floor A1, SW-A2 on Floor A2, SW-B1 + JACK-B1 on Floor B1
    usePlannerStore.getState().switchSite(floorA1.id);
    const swA1Id = usePlannerStore.getState().addElement('switch', 260, 220, { name: 'SW-A1-CORE', ports: 48, isPoe: true });
    usePlannerStore.getState().switchSite(floorA2.id);
    const swA2Id = usePlannerStore.getState().addElement('switch', 280, 240, { name: 'SW-A2-IDF', ports: 24, isPoe: true });
    usePlannerStore.getState().switchSite(floorB1.id);
    const swB1Id = usePlannerStore.getState().addElement('switch', 340, 260, { name: 'SW-B1-IDF', ports: 24, isPoe: true });
    const jackB1Id = usePlannerStore.getState().addElement('wallJack', 480, 320, { name: 'B1-P01' });

    // 1. Standing on Building A Floor 1 (activeSite = floorA1):
    //    Connect SW-A1 -> feeds -> SW-A2 (same building, different floor!)
    //    AND SW-A1 -> feeds -> SW-B1 (another building!) directly via autoConnectCable!
    usePlannerStore.getState().switchSite(floorA1.id);
    usePlannerStore.getState().autoConnectCable(swA2Id, swA1Id, {
      cableType: 'MMF_OM4',
      extensionMethod: 'riser_vertical',
    });
    usePlannerStore.getState().autoConnectCable(swB1Id, swA1Id, {
      cableType: 'SMF_OS2',
      extensionMethod: 'underground_duct',
      interBuildingMeters: 65,
      interBuildingDirectionDeg: 90,
    });

    state = usePlannerStore.getState();
    const updatedA2 = state.sites.find((s) => s.id === floorA2.id)!;
    const updatedB1 = state.sites.find((s) => s.id === floorB1.id)!;

    // Cross-floor link stored on floorA2 with SW-A1 feeding SW-A2!
    const crossFloorCable = updatedA2.cables.find(
      (c) => c.sourceSwitchId === swA1Id && c.targetElementId === swA2Id
    )!;
    expect(crossFloorCable).toBeDefined();
    expect(crossFloorCable.extensionMethod).toBe('riser_vertical');
    expect(updatedA2.elements.find((e) => e.id === swA2Id)?.connectedSwitchId).toBe(swA1Id);
    const cfAnchor = resolveCableAnchor(crossFloorCable, updatedA2.elements, updatedA2, state.sites, state.subFacilities)!;
    expect(cfAnchor.isCrossFloor).toBe(true);
    expect(cfAnchor.isCrossBuilding).toBe(false);

    // Cross-building link stored on floorB1 with SW-A1 feeding SW-B1!
    const crossBldCable = updatedB1.cables.find(
      (c) => c.sourceSwitchId === swA1Id && c.targetElementId === swB1Id
    )!;
    expect(crossBldCable).toBeDefined();
    expect(crossBldCable.interBuildingMeters).toBe(65);
    expect(crossBldCable.interBuildingDirectionDeg).toBe(90);
    expect(crossBldCable.exteriorEntryPoint).toBeDefined();
    expect(updatedB1.elements.find((e) => e.id === swB1Id)?.connectedSwitchId).toBe(swA1Id);
    const cbAnchor = resolveCableAnchor(crossBldCable, updatedB1.elements, updatedB1, state.sites, state.subFacilities)!;
    expect(cbAnchor.isCrossBuilding).toBe(true);
    expect(cbAnchor.interBuildingMeters).toBe(65);

    // 2. Reversing a CROSS-BUILDING cable moves ownership cleanly from floorB1 -> floorA1 & flips direction!
    expect(usePlannerStore.getState().reverseCableDirection(crossBldCable.id)).toBe(true);
    state = usePlannerStore.getState();
    const a1AfterRev = state.sites.find((s) => s.id === floorA1.id)!;
    const b1AfterRev = state.sites.find((s) => s.id === floorB1.id)!;
    expect(b1AfterRev.cables.some((c) => c.id === crossBldCable.id)).toBe(false);
    const revCrossBld = a1AfterRev.cables.find((c) => c.id === crossBldCable.id)!;
    expect(revCrossBld).toBeDefined();
    expect(revCrossBld.sourceSwitchId).toBe(swB1Id);
    expect(revCrossBld.targetElementId).toBe(swA1Id);
    expect(revCrossBld.interBuildingMeters).toBe(65);
    expect(revCrossBld.interBuildingDirectionDeg).toBe(270); // flipped 90 + 180
    expect(a1AfterRev.elements.find((e) => e.id === swA1Id)?.connectedSwitchId).toBe(swB1Id);
    expect(b1AfterRev.elements.find((e) => e.id === swB1Id)?.connectedSwitchId).toBeUndefined();

    // 3. Reversing a CROSS-FLOOR (same building) cable moves ownership cleanly from floorA2 -> floorA1!
    expect(usePlannerStore.getState().reverseCableDirection(crossFloorCable.id)).toBe(true);
    state = usePlannerStore.getState();
    const a1AfterCfRev = state.sites.find((s) => s.id === floorA1.id)!;
    const a2AfterCfRev = state.sites.find((s) => s.id === floorA2.id)!;
    expect(a2AfterCfRev.cables.some((c) => c.id === crossFloorCable.id)).toBe(false);
    const revCrossFloor = a1AfterCfRev.cables.find((c) => c.id === crossFloorCable.id)!;
    expect(revCrossFloor).toBeDefined();
    expect(revCrossFloor.sourceSwitchId).toBe(swA2Id);
    expect(revCrossFloor.targetElementId).toBe(swA1Id);

    // 4. Endpoint (Wall Jack in Building B) connects to SW-A1 (Building A) then switches to SW-B1 (same building):
    //    cross-building metadata is populated cleanly, then cleared when switching back to same-building!
    usePlannerStore.getState().switchSite(floorB1.id);
    usePlannerStore.getState().autoConnectCable(jackB1Id, swA1Id, {
      cableType: 'Cat6A',
      interBuildingMeters: 42,
    });
    state = usePlannerStore.getState();
    const b1JackCross = state.sites
      .find((s) => s.id === floorB1.id)!
      .cables.find((c) => c.targetElementId === jackB1Id)!;
    expect(b1JackCross.sourceSwitchId).toBe(swA1Id);
    expect(b1JackCross.interBuildingMeters).toBe(42);
    expect(b1JackCross.exteriorEntryPoint).toBeDefined();

    // Switch JACK-B1 back to local switch SW-B1 via updateCableMeta -> stale cross-building geometry cleared!
    usePlannerStore.getState().updateCableMeta(b1JackCross.id, {
      sourceSwitchId: swB1Id,
      extensionMethod: 'indoor_tray',
    });
    state = usePlannerStore.getState();
    const b1JackLocal = state.sites
      .find((s) => s.id === floorB1.id)!
      .cables.find((c) => c.id === b1JackCross.id)!;
    expect(b1JackLocal.sourceSwitchId).toBe(swB1Id);
    expect(b1JackLocal.interBuildingMeters).toBeUndefined();
    expect(b1JackLocal.interBuildingDirectionDeg).toBeUndefined();
    expect(b1JackLocal.exteriorEntryPoint).toBeUndefined();
  });

  it('builds walls in corridors, closes corridor ends flush, divides rooms magnetically, splits rooms by wall, and projects solid/partition/glass walls in 2.5D', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى الجدران والممرات', 'WLC', 1);

    // Create a horizontal corridor (x: 100..500, y: 200..255 -> non-grid 55px height!) and an office room (x: 100..350, y: 50..200)
    const corrId = usePlannerStore.getState().addRoom({
      name: 'الممر الرئيسي',
      x: 100,
      y: 200,
      width: 400,
      height: 55,
      zoneKind: 'corridor',
    });
    const officeId = usePlannerStore.getState().addRoom({
      name: 'مكتب العمليات',
      x: 100,
      y: 50,
      width: 250,
      height: 150,
      zoneKind: 'room',
    });

    // Place 2 network points inside office: one in left half (x=150), one in right half (x=300)
    const elLeftId = usePlannerStore.getState().addElement('wallJack', 150, 120, { name: 'OFF-L1' });
    const elRightId = usePlannerStore.getState().addElement('wallJack', 300, 120, { name: 'OFF-R1' });

    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const corridor = site.rooms.find((r) => r.id === corrId)!;
    const office = site.rooms.find((r) => r.id === officeId)!;

    // 1. Magnetic snapping to corridor corner (500, 200) + ortho-edge snap to corridor bottom end (500, 255)
    const startSnap = snapWallPointToArchitecture(
      { x: 494, y: 205 },
      { rooms: site.rooms, walls: site.walls, archSnap: true, orthoSnap: true, gridSize: 20 }
    );
    expect(startSnap.snapKind).toBe('corner');
    expect(startSnap.point).toEqual({ x: 500, y: 200 });

    const endSnap = snapWallPointToArchitecture(
      { x: 503, y: 251 },
      {
        rooms: site.rooms,
        walls: site.walls,
        startPoint: startSnap.point,
        archSnap: true,
        orthoSnap: true,
        gridSize: 20,
      }
    );
    expect(endSnap.point).toEqual({ x: 500, y: 255 }); // exact flush corridor end (55px, NOT off-by-5 on 20px grid!)
    expect(endSnap.axisAligned).toBe('vertical');

    // 2. Exact corridor end-wall builder closes the right end of corridor flush
    const endSeg = computeCorridorEndWallSegment(corridor, 'right');
    expect(endSeg).toEqual({ x1: 500, y1: 200, x2: 500, y2: 255 });
    const corrEndWallId = usePlannerStore
      .getState()
      .addWall(endSeg.x1, endSeg.y1, endSeg.x2, endSeg.y2, {
        wallKind: 'solid',
        roomId: corridor.id,
      });

    // 3. Draw a short partition wall inside the office, then auto-extend flush to office top/bottom walls!
    const shortDivWallId = usePlannerStore
      .getState()
      .addWall(225, 80, 228, 170, { wallKind: 'partition' });
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const shortWall = site.walls.find((w) => w.id === shortDivWallId)!;
    const extended = extendWallToEnclosingRoomBounds(shortWall, site.rooms)!;
    expect(extended).not.toBeNull();
    expect(extended.y1).toBe(50);
    expect(extended.y2).toBe(200);
    expect(extended.roomId).toBe(office.id);

    // Straighten & resize helpers work cleanly
    const straight = straightenWallEndpoints(shortWall, 'vertical');
    expect(straight.x1).toBe(straight.x2);
    const resized = resizeWallEndpointsToMeters({ x1: 100, y1: 100, x2: 200, y2: 100 }, 6, 25);
    expect(resized.x2).toBe(250);

    // 4. Add a glass wall in the corridor & verify 2.5D Isometric projects solid + glass + partition cleanly
    const corrGlassId = usePlannerStore.getState().addWall(300, 200, 300, 255, {
      wallKind: 'glass',
      roomId: corridor.id,
    });
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const iso = buildIsometricBuildingScene([site], { rotationDeg: 25, wallHeight: 36 });
    const isoCorrEnd = iso.floors[0].walls.find((w) => w.id === corrEndWallId)!;
    const isoCorrGlass = iso.floors[0].walls.find((w) => w.id === corrGlassId)!;
    expect(isoCorrEnd).toBeDefined();
    expect(isoCorrGlass).toBeDefined();
    expect(isoCorrGlass.quad.opacity).toBeLessThan(0.7); // translucent glass wall in 2.5D!

    // 5. Room divider wall & 1-click splitRoomByWall divides "مكتب العمليات" into 2 rooms and reassigns points cleanly!
    const divSeg = computeRoomDividerWallSegment(office, 'vertical', 0.5);
    expect(divSeg).toEqual({ x1: 225, y1: 50, x2: 225, y2: 200 });
    usePlannerStore.getState().updateWallEndpoints(shortDivWallId, divSeg, true);
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const splittable = findSplittableRoomForWall(
      site.walls.find((w) => w.id === shortDivWallId)!,
      site.rooms,
      site.pixelsPerMeter
    );
    expect(splittable?.targetRoom.id).toBe(office.id);
    expect(splittable?.axis).toBe('vertical');

    expect(usePlannerStore.getState().splitRoomByWall(shortDivWallId)).toBe(true);
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const splitA = site.rooms.find((r) => r.name === 'مكتب العمليات (1)')!;
    const splitB = site.rooms.find((r) => r.name === 'مكتب العمليات (2)')!;
    expect(splitA).toBeDefined();
    expect(splitB).toBeDefined();
    expect(splitA.width + splitB.width).toBe(250);
    expect(site.elements.find((e) => e.id === elLeftId)?.roomId).toBe(splitA.id);
    expect(site.elements.find((e) => e.id === elRightId)?.roomId).toBe(splitB.id);
    // Corridor end wall and glass wall remain untouched!
    expect(site.walls.some((w) => w.id === corrEndWallId)).toBe(true);
    expect(site.walls.some((w) => w.id === corrGlassId)).toBe(true);
  });

  it('extracts live floorplan metrics, supports print_blank & digital modes, and issues tamper-evident SHA-256 Digital Seals for Site Handover Forms', () => {
    // 1. Verify RFC 6234 SHA-256 accuracy against NIST vector ("abc")
    expect(sha256HexSync('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );

    const subFacilities = [
      { id: 'sf-hq', name: 'المقر الرئيسي', code: 'HQ', floorsCount: 1 },
      { id: 'sf-annex', name: 'المبنى الملحق', code: 'ANX', floorsCount: 1 },
    ];
    const facility = {
      ...defaultDemoFacility,
      organizationName: 'هيئة التطوير الرقمي',
      facilityName: 'مجمع المقر الرئيسي',
      siteCode: 'DGA',
      city: 'الرياض',
      contactEngineer: 'م. خالد العتيبي',
    };

    const floorHq: SiteFloorPlan = {
      id: 'fl-hq-gf',
      subFacilityId: 'sf-hq',
      floorNumber: 1,
      siteCode: 'HQ-GF',
      name: 'الدور الأرضي - الرئيسي',
      plannedRoomsCount: 3,
      plannedDesksCount: 4,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [
        { id: 'rm-dir', name: 'مكتب المدير', x: 50, y: 50, width: 200, height: 150 },
        { id: 'rm-fin', name: 'مكتب المالية', x: 260, y: 50, width: 200, height: 150 },
        { id: 'rm-empty', name: 'مستودع فارغ', x: 470, y: 50, width: 150, height: 150 },
        {
          id: 'rm-corr',
          name: 'الممر الرئيسي',
          x: 50,
          y: 200,
          width: 570,
          height: 60,
          zoneKind: 'corridor',
        },
      ],
      desks: [],
      walls: [],
      elements: [
        { id: 'rk-1', type: 'rack', name: 'MDF-RACK-01', x: 70, y: 70, rackUnits: 42 },
        {
          id: 'sw-1',
          type: 'switch',
          name: 'SW-CORE-01',
          x: 75,
          y: 75,
          rackId: 'rk-1',
          ports: 48,
          isPoe: true,
        },
        {
          id: 'wj-1',
          type: 'wallJack',
          name: 'P-01',
          x: 120,
          y: 120,
          roomId: 'rm-dir',
          jackVariant: 'dual',
        },
        {
          id: 'wj-2',
          type: 'wallJack',
          name: 'P-02',
          x: 320,
          y: 120,
          roomId: 'rm-fin',
          jackVariant: 'single',
        },
        {
          id: 'ap-corr',
          type: 'wifiAp',
          name: 'AP-CORR-01',
          x: 200,
          y: 230,
          roomId: 'rm-corr',
        },
      ],
      cables: [],
    };

    const floorAnnex: SiteFloorPlan = {
      id: 'fl-anx-gf',
      subFacilityId: 'sf-annex',
      floorNumber: 1,
      siteCode: 'ANX-GF',
      name: 'الدور الأرضي - الملحق',
      plannedRoomsCount: 1,
      plannedDesksCount: 2,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-anx-1', name: 'مكتب الخدمات', x: 80, y: 80, width: 200, height: 150 }],
      desks: [],
      walls: [],
      elements: [
        { id: 'rk-2', type: 'rack', name: 'IDF-RACK-02', x: 90, y: 90, rackUnits: 12 },
        {
          id: 'sw-2',
          type: 'switch',
          name: 'SW-ANX-01',
          x: 95,
          y: 95,
          rackId: 'rk-2',
          ports: 24,
          isPoe: true,
          connectedSwitchId: 'sw-1',
        },
        {
          id: 'wj-3',
          type: 'wallJack',
          name: 'ANX-P01',
          x: 160,
          y: 140,
          roomId: 'rm-anx-1',
          jackVariant: 'single',
        },
      ],
      cables: [
        {
          id: 'cbl-fib-1',
          sourceSwitchId: 'sw-1',
          targetElementId: 'sw-2',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 75,
          waypoints: [
            { x: 95, y: 95 },
            { x: 145, y: 95 },
          ],
        },
      ],
    };

    const ctx = {
      entityId: 'ent-dga-1',
      facility,
      subFacilities,
      sites: [floorHq, floorAnnex],
    };

    // 2. Verify extracted live floorplan metrics
    const metrics = extractSiteHandoverPlanMetrics(ctx);
    expect(metrics.beneficiaryEntity).toBe('هيئة التطوير الرقمي');
    expect(metrics.linkedSitesCount).toBe(2);
    expect(metrics.plannedWallJacksCount).toBe(3);
    expect(metrics.plannedWifiApsCount).toBe(1);
    expect(metrics.plannedNetworkPointsCount).toBe(4);
    expect(metrics.plannedSwitchesCount).toBe(2);
    expect(metrics.plannedRacksCount).toBe(2);
    // Only rm-dir, rm-fin, rm-anx-1 have points (rm-empty has 0 points, rm-corr is corridor)
    expect(metrics.plannedBeneficiaryOfficesCount).toBe(3);
    expect(metrics.hasFiberExtension).toBe(true);
    expect(metrics.fiberMeters).toBeGreaterThanOrEqual(75);

    // 3. Print-blank mode leaves field actuals/status empty & provides generous handwriting lines
    const blankForm = createDefaultSiteHandoverForm(ctx, {
      fillMode: 'print_blank',
      logoOverride: 'data:image/png;base64,iVBORw0KGgo=',
    });
    expect(blankForm.fillMode).toBe('print_blank');
    expect(blankForm.pointsOperationalStatus).toBe('unselected');
    expect(blankForm.handwritingLinesCount).toBe(6);
    expect(blankForm.digitalSeal).toBeNull();
    expect(blankForm.fieldChecks.every((fc) => fc.actualValue === '' && fc.matched === 'pending')).toBe(
      true
    );
    expect(blankForm.logoDataUrl).toBe('data:image/png;base64,iVBORw0KGgo=');

    // 4. Digital-filled mode + Floorplan sync preserves user notes & signatures
    const digitalForm = createDefaultSiteHandoverForm(ctx, {
      fillMode: 'digital_filled',
      technicianName: 'م. خالد العتيبي',
    });
    digitalForm.directorName = 'أ. سعد الدوسري';
    digitalForm.beneficiaryNotes = 'تم استلام جميع النقاط بحالة ممتازة ومطابقة للمخطط.';
    digitalForm.pointsOperationalStatus = 'working';

    const updatedCtx = {
      ...ctx,
      sites: [
        {
          ...floorHq,
          elements: [
            ...floorHq.elements,
            { id: 'wj-4', type: 'wallJack' as const, name: 'P-03', x: 520, y: 120, roomId: 'rm-empty' },
          ],
        },
        floorAnnex,
      ],
    };
    const synced = syncHandoverFormWithFloorplan(digitalForm, updatedCtx);
    expect(synced.plannedNetworkPointsCount).toBe(5);
    expect(synced.plannedBeneficiaryOfficesCount).toBe(4);
    expect(synced.directorName).toBe('أ. سعد الدوسري');
    expect(synced.beneficiaryNotes).toContain('تم استلام جميع النقاط');

    // 5. Generate & verify cryptographic Digital Seal (including empty issuer fallback & tamper detection)
    const seal = generateHandoverDigitalSeal(synced, '', '2026-12-18T09:00:00.000Z');
    expect(seal.sealCode).toMatch(/^NP-SEAL-DGA-20261218-[A-F0-9]{6}$/);
    expect(seal.integrityHash).toMatch(/^[a-f0-9]{64}$/);
    expect(seal.issuedByUser).toBe('م. خالد العتيبي');

    const sealedForm = { ...synced, digitalSeal: seal };
    expect(verifyHandoverDigitalSeal(sealedForm)).toMatchObject({ hasSeal: true, valid: true });

    // Tampering with operational status, notes, or director name invalidates the seal immediately
    expect(
      verifyHandoverDigitalSeal({ ...sealedForm, pointsOperationalStatus: 'not_working' }).valid
    ).toBe(false);
    expect(
      verifyHandoverDigitalSeal({ ...sealedForm, beneficiaryNotes: 'ملاحظة معدلة' }).valid
    ).toBe(false);
    expect(
      verifyHandoverDigitalSeal({ ...sealedForm, directorName: 'اسم مختلف' }).valid
    ).toBe(false);
  });

  it('supports doorless gypsum rooms, multi-workzone gypsum privacy screens in 2D/2.5D/wall-snap, and computes all 6 Site Key Legend metrics accurately', () => {
    usePlannerStore.getState().resetDemoWorkspace();
    usePlannerStore.getState().addSubFacility('مبنى التطوير الهندسي', 'ENG', 1);
    const store = usePlannerStore.getState();

    // 1. Add a Gypsum Room WITHOUT a door (غرفة جبس بدون باب)
    const doorlessGypId = store.addBuildingSymbol('gypsum_partition', 260, 220, {
      name: 'غرفة جبس بدون باب',
      width: 140,
      height: 110,
      gypsumLayout: 'enclosure',
      gypsumDoorMode: 'none',
      gypsumStyle: 'full_height',
    });

    // 2. Add a Gypsum Workzone Divider Screen (ساتر/حاجز يفصل إلى 4 مناطق عمل)
    const screenGypId = usePlannerStore.getState().addBuildingSymbol('gypsum_partition', 520, 220, {
      name: 'ساتر مناطق عمل',
      width: 220,
      height: 100,
      gypsumLayout: 'divider_screen',
      gypsumDividerShape: 'bays',
      gypsumWorkZonesCount: 4,
      gypsumStyle: 'half_height',
    });

    let site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    const doorlessGyp = (site.buildingSymbols ?? []).find((b) => b.id === doorlessGypId)!;
    const screenGyp = (site.buildingSymbols ?? []).find((b) => b.id === screenGypId)!;

    expect(resolveGypsumConfig(doorlessGyp)).toMatchObject({
      layout: 'enclosure',
      doorMode: 'none',
      style: 'full_height',
    });
    expect(resolveGypsumConfig(screenGyp)).toMatchObject({
      layout: 'divider_screen',
      dividerShape: 'bays',
      workZonesCount: 4,
      style: 'half_height',
    });

    // Divider geometry creates 1 spine + 5 perpendicular partitions = 6 segments and 4 numbered zones
    const baysGeom = buildGypsumDividerGeometry(220, 100, 'bays', 4);
    expect(baysGeom.segments).toHaveLength(6);
    expect(baysGeom.zones).toHaveLength(4);
    expect(baysGeom.zones.map((z) => z.labelAr)).toContain('منطقة 1');
    expect(baysGeom.zones.map((z) => z.labelAr)).toContain('منطقة 4');

    const crossGeom = buildGypsumDividerGeometry(160, 160, 'cross', 4);
    expect(crossGeom.segments).toHaveLength(2);
    expect(crossGeom.zones).toHaveLength(4);

    // 3. Compare 2.5D Isometric prisms across doorMode: 'none' vs 'open_entry' vs 'door', and 'divider_screen'
    const isoCompareSite: SiteFloorPlan = {
      ...site,
      buildingSymbols: [
        { ...doorlessGyp, id: 'g-none', gypsumDoorMode: 'none' },
        { ...doorlessGyp, id: 'g-open', x: 430, gypsumDoorMode: 'open_entry' },
        { ...doorlessGyp, id: 'g-door', x: 600, gypsumDoorMode: 'door' },
        screenGyp,
      ],
    };
    const iso = buildIsometricBuildingScene([isoCompareSite], { rotationDeg: 25, wallHeight: 36 });
    const isoNone = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === 'g-none')!;
    const isoOpen = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === 'g-open')!;
    const isoDoor = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === 'g-door')!;
    const isoScreen = iso.floors[0].buildingSymbols.find((s) => s.symbol.id === screenGypId)!;
    // Closed room without door has 4 clean solid walls (4*3 = 12 prisms); open_entry adds jambs+header without leaf; door adds 1 extra leaf prism!
    expect(isoNone.prisms.length).toBeLessThan(isoOpen.prisms.length);
    expect(isoOpen.prisms.length).toBe(isoDoor.prisms.length - 1);
    expect(isoScreen.prisms.length).toBeGreaterThanOrEqual(6 * 3); // 6 segments * (track+body+cap) + posts

    // 4. Wall snapping detects divider screen walls as snap targets
    const snapOnDivider = snapDoorOrWindowToNearestWall(site, { x: 520, y: 175 }, 32, 40);
    expect(snapOnDivider.snapped).toBe(true);

    // 5. Converting a doorless standard room to gypsum_partition preserves gypsumDoorMode: 'none'
    const rmNoDoorId = usePlannerStore.getState().addRoom({
      name: 'غرفة اجتماعات بدون باب',
      x: 80,
      y: 360,
      width: 140,
      height: 100,
      door: null,
      doors: [],
    });
    const convertedId = usePlannerStore.getState().convertRoomToBuildingSymbol(rmNoDoorId, 'gypsum_partition');
    site = usePlannerStore
      .getState()
      .sites.find((s) => s.id === usePlannerStore.getState().activeSiteId)!;
    expect((site.buildingSymbols ?? []).find((b) => b.id === convertedId)?.gypsumDoorMode).toBe('none');

    // 6. Verify point-in-gypsum-enclosure + all 6 Site Key Legend metrics (لوحة مفاتيح الموقع)
    expect(isPointInsideGypsumEnclosure(260, 220, doorlessGyp)).toBe(true);
    expect(isPointInsideGypsumEnclosure(50, 50, doorlessGyp)).toBe(false);

    const legendSubFacilities = [
      { id: 'sf-main', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 },
      { id: 'sf-br', name: 'المبنى الفرعي', code: 'BR', floorsCount: 1 },
    ];
    const mainFloor: SiteFloorPlan = {
      id: 'fl-leg-main',
      subFacilityId: 'sf-main',
      floorNumber: 1,
      siteCode: 'HQ-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 4,
      plannedDesksCount: 4,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [
        { id: 'r-1', name: 'مكتب 1', x: 40, y: 40, width: 150, height: 120 },
        { id: 'r-2', name: 'مكتب 2 (فارغ)', x: 200, y: 40, width: 150, height: 120 },
        { id: 'r-corr', name: 'ممر', x: 40, y: 170, width: 450, height: 50, zoneKind: 'corridor' },
        { id: 'r-wc', name: 'دورة مياه', x: 500, y: 40, width: 90, height: 90, zoneKind: 'restroom' },
      ],
      desks: [],
      walls: [],
      buildingSymbols: [
        // Enclosed gypsum room counts as a room in the site key!
        {
          id: 'gyp-rm-1',
          symbolType: 'gypsum_partition',
          name: 'غرفة جبس الاستقبال',
          x: 420,
          y: 100,
          width: 120,
          height: 100,
          rotationDeg: 0,
          gypsumLayout: 'enclosure',
          gypsumDoorMode: 'none',
        },
        // Workzone divider screen is NOT an enclosed room so it must NOT inflate totalRoomsCount!
        {
          id: 'gyp-scr-1',
          symbolType: 'gypsum_partition',
          name: 'ساتر عمل',
          x: 260,
          y: 260,
          width: 160,
          height: 80,
          rotationDeg: 0,
          gypsumLayout: 'divider_screen',
          gypsumDividerShape: 'bays',
          gypsumWorkZonesCount: 3,
        },
      ],
      elements: [
        { id: 'rk-leg-1', type: 'rack', name: 'MDF-01', x: 60, y: 60, rackUnits: 42 },
        { id: 'sw-leg-1', type: 'switch', name: 'SW-01', x: 65, y: 65, rackId: 'rk-leg-1', ports: 24 },
        { id: 'wj-leg-1', type: 'wallJack', name: 'P-01', x: 100, y: 90, roomId: 'r-1', jackVariant: 'dual' },
        { id: 'wj-leg-2', type: 'wallJack', name: 'P-02', x: 130, y: 90, roomId: 'r-1', jackVariant: 'single' },
        // Network point established inside the enclosed doorless gypsum room
        { id: 'wj-leg-gyp', type: 'wallJack', name: 'P-GYP', x: 420, y: 100, jackVariant: 'single' },
        // Wi-Fi AP in corridor (counts in totalNetworkPointsCount, NOT in roomNetworkPointsCount)
        { id: 'ap-leg-corr', type: 'wifiAp', name: 'AP-CORR', x: 200, y: 195, roomId: 'r-corr' },
      ],
      cables: [],
    };
    const branchFloor: SiteFloorPlan = {
      id: 'fl-leg-br',
      subFacilityId: 'sf-br',
      floorNumber: 1,
      siteCode: 'BR-GF',
      name: 'الدور الأرضي - الفرعي',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [{ id: 'r-br-1', name: 'مكتب الفرع', x: 50, y: 50, width: 140, height: 120 }],
      desks: [],
      walls: [],
      elements: [
        { id: 'sw-leg-br', type: 'switch', name: 'SW-BR', x: 80, y: 80, ports: 24, connectedSwitchId: 'sw-leg-1' },
      ],
      cables: [
        {
          id: 'cbl-leg-fib',
          sourceSwitchId: 'sw-leg-1',
          targetElementId: 'sw-leg-br',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 60,
          waypoints: [{ x: 80, y: 80 }, { x: 120, y: 80 }],
        },
      ],
    };

    const siteStats = computeSiteKeyLegendStats(
      mainFloor,
      [mainFloor, branchFloor],
      legendSubFacilities,
      'site'
    );
    // 2 standard rooms (r-1, r-2) + 1 enclosed gypsum room (gyp-rm-1) = 3 total rooms (excludes corridor, restroom, & divider screen)
    expect(siteStats.totalRoomsCount).toBe(3);
    // r-1 + gyp-rm-1 have points => 2 beneficiary rooms
    expect(siteStats.beneficiaryRoomsCount).toBe(2);
    // 2 points in r-1 + 1 point in gyp-rm-1 = 3 points established in rooms (corridor AP excluded from room points)
    expect(siteStats.roomNetworkPointsCount).toBe(3);
    expect(siteStats.totalNetworkPointsCount).toBe(4);
    expect(siteStats.racksCount).toBe(1);
    expect(siteStats.switchesCount).toBe(1);
    // Cross-building fiber cable linked to sw-leg-1 is detected automatically on main site!
    expect(siteStats.hasFiberConnected).toBe(true);
    expect(siteStats.fiberMeters).toBeGreaterThanOrEqual(60);

    // Site without any fiber links reports hasFiberConnected === false
    const noFiberStats = computeSiteKeyLegendStats(mainFloor, [mainFloor], legendSubFacilities, 'floor');
    expect(noFiberStats.hasFiberConnected).toBe(false);

    // Layer toggle for showSiteLegend defaults to true and toggles cleanly
    expect(usePlannerStore.getState().layers.showSiteLegend ?? true).toBe(true);
    usePlannerStore.getState().toggleLayer('showSiteLegend');
    expect(usePlannerStore.getState().layers.showSiteLegend).toBe(false);
    usePlannerStore.getState().toggleLayer('showSiteLegend');
    expect(usePlannerStore.getState().layers.showSiteLegend).toBe(true);
  });

  it('issues independent Site Handover Forms per site/building and enforces strict single-window modal exclusivity (zero stacked windows)', () => {
    const subFacilities = [
      { id: 'sf-hq', name: 'المقر الرئيسي', code: 'HQ', floorsCount: 1 },
      { id: 'sf-anx', name: 'المبنى الملحق', code: 'ANX', floorsCount: 1 },
    ];
    const facility = {
      ...defaultDemoFacility,
      organizationName: 'هيئة المشاريع الهندسية',
      facilityName: 'مجمع الهيئة',
      siteCode: 'EPA',
    };
    const floorHq: SiteFloorPlan = {
      id: 'fl-ps-hq',
      subFacilityId: 'sf-hq',
      floorNumber: 1,
      siteCode: 'HQ-GF',
      name: 'الدور الأرضي - الرئيسي',
      plannedRoomsCount: 2,
      plannedDesksCount: 2,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [
        { id: 'rm-hq-1', name: 'مكتب الإدارة', x: 50, y: 50, width: 160, height: 120 },
        { id: 'rm-hq-2', name: 'مكتب الشبكات', x: 220, y: 50, width: 160, height: 120 },
      ],
      desks: [],
      walls: [],
      elements: [
        { id: 'rk-ps-hq', type: 'rack', name: 'MDF-HQ', x: 70, y: 70, rackUnits: 42 },
        { id: 'sw-ps-hq', type: 'switch', name: 'SW-HQ', x: 75, y: 75, rackId: 'rk-ps-hq', ports: 48 },
        { id: 'wj-ps-hq-1', type: 'wallJack', name: 'HQ-P1', x: 110, y: 90, roomId: 'rm-hq-1' },
        { id: 'wj-ps-hq-2', type: 'wallJack', name: 'HQ-P2', x: 280, y: 90, roomId: 'rm-hq-2' },
        { id: 'ap-ps-hq-1', type: 'wifiAp', name: 'HQ-AP1', x: 290, y: 120, roomId: 'rm-hq-2' },
      ],
      cables: [],
    };
    const floorAnx: SiteFloorPlan = {
      id: 'fl-ps-anx',
      subFacilityId: 'sf-anx',
      floorNumber: 1,
      siteCode: 'ANX-GF',
      name: 'الدور الأرضي - الملحق',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [{ id: 'rm-anx-1', name: 'مكتب الاستقبال', x: 60, y: 60, width: 180, height: 120 }],
      desks: [],
      walls: [],
      elements: [
        { id: 'rk-ps-anx', type: 'rack', name: 'IDF-ANX', x: 75, y: 75, rackUnits: 12 },
        {
          id: 'sw-ps-anx',
          type: 'switch',
          name: 'SW-ANX',
          x: 80,
          y: 80,
          rackId: 'rk-ps-anx',
          ports: 24,
          connectedSwitchId: 'sw-ps-hq',
        },
        { id: 'wj-ps-anx-1', type: 'wallJack', name: 'ANX-P1', x: 140, y: 110, roomId: 'rm-anx-1' },
      ],
      cables: [
        {
          id: 'cbl-ps-fib',
          sourceSwitchId: 'sw-ps-hq',
          targetElementId: 'sw-ps-anx',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 90,
          waypoints: [
            { x: 80, y: 80 },
            { x: 130, y: 80 },
          ],
        },
      ],
    };

    // 1. Per-site handover forms split counts cleanly per building while both recognize the shared cross-building fiber link
    const forms = createPerSiteHandoverForms(
      { entityId: 'ent-epa', facility, subFacilities, sites: [floorHq, floorAnx] },
      { fillMode: 'digital_filled', technicianName: 'م. عمر' }
    );
    expect(forms).toHaveLength(2);

    const hqForm = forms.find((f) => f.subFacilityId === 'sf-hq')!;
    const anxForm = forms.find((f) => f.subFacilityId === 'sf-anx')!;
    expect(hqForm.siteName).toBe('المقر الرئيسي');
    expect(hqForm.siteCode).toBe('HQ');
    expect(hqForm.formNumber).toMatch(/^SH-HQ-/);
    expect(hqForm.plannedNetworkPointsCount).toBe(3);
    expect(hqForm.plannedSwitchesCount).toBe(1);
    expect(hqForm.plannedRacksCount).toBe(1);
    expect(hqForm.plannedBeneficiaryOfficesCount).toBe(2);
    expect(hqForm.hasFiberExtension).toBe(true);
    expect(hqForm.linkedSitesCount).toBe(2);

    expect(anxForm.siteName).toBe('المبنى الملحق');
    expect(anxForm.siteCode).toBe('ANX');
    expect(anxForm.formNumber).toMatch(/^SH-ANX-/);
    expect(anxForm.plannedNetworkPointsCount).toBe(1);
    expect(anxForm.plannedSwitchesCount).toBe(1);
    expect(anxForm.plannedRacksCount).toBe(1);
    expect(anxForm.plannedBeneficiaryOfficesCount).toBe(1);
    expect(anxForm.hasFiberExtension).toBe(true);
    expect(anxForm.engineeringFingerprint).not.toBe(hqForm.engineeringFingerprint);

    // 2. Strict Single-Window Modal Coordinator: NO two modals (global or local) can ever coexist!
    const store = usePlannerStore.getState();
    store.closeAllModals();

    store.setBomModalOpen(true);
    expect(usePlannerStore.getState().isBomModalOpen).toBe(true);

    // Opening a local modal immediately closes any open global modal
    store.setActiveLocalModal('toolbar:newSite');
    expect(usePlannerStore.getState().isBomModalOpen).toBe(false);
    expect(usePlannerStore.getState().activeLocalModalId).toBe('toolbar:newSite');

    // Opening another local modal atomically replaces the first local modal
    store.setActiveLocalModal('canvas:newRoom');
    expect(usePlannerStore.getState().activeLocalModalId).toBe('canvas:newRoom');

    // Opening ANY global modal immediately closes the active local modal
    store.setPrintModalOpen(true);
    expect(usePlannerStore.getState().isPrintModalOpen).toBe(true);
    expect(usePlannerStore.getState().activeLocalModalId).toBeNull();

    // Switching pages closes all global & local modals cleanly
    store.setActiveLocalModal('network:rangeReport');
    expect(usePlannerStore.getState().activeLocalModalId).toBe('network:rangeReport');
    store.setActivePage('siteHandover');
    expect(usePlannerStore.getState().activeLocalModalId).toBeNull();
    expect(usePlannerStore.getState().isPrintModalOpen).toBe(false);
    store.setActivePage('canvas');
  });

  it('detects feeding source (يتغذّى من) and fed destinations (يُغذّي) automatically across buildings, floors, and external entities in Site Key Legend', () => {
    const subFacilities = [
      {
        id: 'sf-hq',
        name: 'المبنى الرئيسي',
        code: 'HQ',
        floorsCount: 2,
        fedFromExternal: 'مركز البيانات الوزاري',
      },
      { id: 'sf-dist', name: 'مبنى الطوارئ', code: 'EMR', floorsCount: 1 },
      {
        id: 'sf-gate',
        name: 'مبنى البوابة',
        code: 'GT',
        floorsCount: 1,
        feedsExternal: 'غرفة الحراسة الخارجية',
      },
    ];

    const hqGf: SiteFloorPlan = {
      id: 'fl-feed-hq-gf',
      subFacilityId: 'sf-hq',
      floorNumber: 1,
      siteCode: 'HQ-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [{ id: 'sw-hq-gf', type: 'switch', name: 'CORE-HQ', x: 100, y: 100, ports: 48 }],
      cables: [],
    };
    const hqF1: SiteFloorPlan = {
      id: 'fl-feed-hq-f1',
      subFacilityId: 'sf-hq',
      floorNumber: 2,
      siteCode: 'HQ-F1',
      name: 'الدور الأول',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [
        { id: 'sw-hq-f1', type: 'switch', name: 'SW-HQ-F1', x: 120, y: 100, ports: 24, connectedSwitchId: 'sw-hq-gf' },
      ],
      cables: [
        {
          id: 'cbl-hq-riser',
          sourceSwitchId: 'sw-hq-gf',
          targetElementId: 'sw-hq-f1',
          cableType: 'MMF_OM4',
          extensionMethod: 'riser_vertical',
          waypoints: [{ x: 100, y: 100 }, { x: 120, y: 100 }],
        },
      ],
    };
    const distGf: SiteFloorPlan = {
      id: 'fl-feed-dist',
      subFacilityId: 'sf-dist',
      floorNumber: 1,
      siteCode: 'EMR-GF',
      name: 'الدور الأرضي - الطوارئ',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [
        { id: 'sw-dist', type: 'switch', name: 'SW-EMR', x: 100, y: 100, ports: 24, connectedSwitchId: 'sw-hq-gf' },
      ],
      cables: [
        {
          id: 'cbl-hq-to-dist',
          sourceSwitchId: 'sw-hq-gf',
          targetElementId: 'sw-dist',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 80,
          waypoints: [{ x: 100, y: 100 }, { x: 150, y: 100 }],
        },
      ],
    };
    const gateGf: SiteFloorPlan = {
      id: 'fl-feed-gate',
      subFacilityId: 'sf-gate',
      floorNumber: 1,
      siteCode: 'GT-GF',
      name: 'الدور الأرضي - البوابة',
      plannedRoomsCount: 1,
      plannedDesksCount: 1,
      floorplanUrl: null,
      floorplanOpacity: 0.4,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      elements: [
        { id: 'sw-gate', type: 'switch', name: 'SW-GT', x: 100, y: 100, ports: 24, connectedSwitchId: 'sw-dist' },
      ],
      cables: [
        {
          id: 'cbl-dist-to-gate',
          sourceSwitchId: 'sw-dist',
          targetElementId: 'sw-gate',
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 55,
          waypoints: [{ x: 100, y: 100 }, { x: 140, y: 100 }],
        },
      ],
    };
    const allSites = [hqGf, hqF1, distGf, gateGf];

    // 1. HQ site: fed from external "مركز البيانات الوزاري", feeds "مبنى الطوارئ (EMR)"
    const hqStats = computeSiteKeyLegendStats(hqGf, allSites, subFacilities, 'site');
    expect(hqStats.fedFromEntities).toEqual(['مركز البيانات الوزاري']);
    expect(hqStats.feedsEntities).toEqual(['مبنى الطوارئ (EMR)']);
    expect(hqStats.feedingSummaryAr).toContain('يتغذّى من: مركز البيانات الوزاري');
    expect(hqStats.feedingSummaryAr).toContain('يُغذّي: مبنى الطوارئ (EMR)');

    // 2. Distribution site (EMR): daisy-chain — BOTH fed from HQ AND feeds Gate!
    const distStats = computeSiteKeyLegendStats(distGf, allSites, subFacilities, 'site');
    expect(distStats.fedFromEntities).toEqual(['المبنى الرئيسي (HQ)']);
    expect(distStats.feedsEntities).toEqual(['مبنى البوابة (GT)']);

    // 3. Gate site: fed from EMR + feeds external "غرفة الحراسة الخارجية"
    const gateStats = computeSiteKeyLegendStats(gateGf, allSites, subFacilities, 'site');
    expect(gateStats.fedFromEntities).toEqual(['مبنى الطوارئ (EMR)']);
    expect(gateStats.feedsEntities).toEqual(['غرفة الحراسة الخارجية']);

    // 4. Floor scope on HQ Floor 1 detects cross-floor feed from "الدور الأرضي"
    const hqF1Stats = computeSiteKeyLegendStats(hqF1, allSites, subFacilities, 'floor');
    expect(hqF1Stats.fedFromEntities).toContain('الدور الأرضي');

    // 5. Entity scope summarizes inter-building feeding topology
    const entityStats = computeSiteKeyLegendStats(hqGf, allSites, subFacilities, 'entity');
    expect(entityStats.fedFromEntities).toContain('مركز البيانات الوزاري');
    expect(entityStats.feedsEntities).toContain('المبنى الرئيسي ← مبنى الطوارئ');
    expect(entityStats.feedsEntities).toContain('مبنى الطوارئ ← مبنى البوابة');

    // 6. Blueprint print layout reserves a dedicated bottom-right CAD legend box BESIDE the drawing (zero overlap!)
    const fullBox = { x: 0, y: 0, w: 2100, h: 1220 };
    const { drawingBox, legendBox } = computeBlueprintWithSiteLegendLayout(fullBox, true);
    expect(legendBox).not.toBeNull();
    expect(legendBox!.x).toBeGreaterThanOrEqual(drawingBox.x + drawingBox.w); // strictly beside drawing, zero overlap!
    expect(legendBox!.y + legendBox!.h).toBeGreaterThan(fullBox.h * 0.95); // anchored at the bottom side!
    expect(legendBox!.y).toBeGreaterThan(fullBox.h * 0.4); // sits in bottom portion beside drawing!

    // Disabled or tiny thumbnail skips side legend cleanly
    expect(computeBlueprintWithSiteLegendLayout(fullBox, false).legendBox).toBeNull();
    expect(computeBlueprintWithSiteLegendLayout({ x: 0, y: 0, w: 420, h: 260 }, true).legendBox).toBeNull();

    // Verify drawSiteKeyLegendOnCanvas paints all key metrics & feeding entities cleanly
    const drawnTexts: string[] = [];
    const mockCtx = {
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      rect: () => {},
      arcTo: () => {},
      arc: () => {},
      clip: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      setLineDash: () => {},
      measureText: (t: string) => ({ width: t.length * 6.5 }),
      fillText: (t: string) => drawnTexts.push(t),
      direction: 'rtl',
      textAlign: 'right',
      textBaseline: 'middle',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '',
      shadowColor: '',
      shadowBlur: 0,
      shadowOffsetY: 0,
    } as unknown as CanvasRenderingContext2D;

    drawSiteKeyLegendOnCanvas(mockCtx, distStats, legendBox!);
    expect(drawnTexts).toContain('لوحة مفاتيح الموقع');
    expect(drawnTexts).toContain('إجمالي عدد الغرف');
    expect(drawnTexts).toContain('الغرف المستفيدة من الشبكة');
    expect(drawnTexts).toContain('النقاط المؤسسة في الغرف');
    expect(drawnTexts).toContain('عدد الكبائن في الموقع');
    expect(drawnTexts).toContain('عدد السويتشات');
    expect(drawnTexts).toContain('هل تم توصيل ألياف');
    expect(drawnTexts.some((t) => t.includes('المبنى الرئيسي (HQ)'))).toBe(true);
    expect(drawnTexts.some((t) => t.includes('مبنى البوابة (GT)'))).toBe(true);
  });
});