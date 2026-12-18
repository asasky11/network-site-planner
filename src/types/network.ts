export type RackMountType = 'wall_mounted' | 'floor_standing';

export type RackUnitSize = 6 | 9 | 12 | 15 | 18 | 24 | 32 | 42 | 47;

export type ElementType =
  | 'rack'
  | 'switch'
  | 'server'
  | 'wallJack'
  | 'wifiAp'
  | 'computer'
  | 'printer'
  | 'fiber';

export type CableType =
  | 'Cat5'
  | 'Cat5e'
  | 'Cat6'
  | 'Cat6A'
  | 'Cat7'
  | 'Cat7A'
  | 'Cat8'
  | 'Cat8_2'
  | 'SMF_OS1'
  | 'SMF_OS2'
  | 'MMF_OM1'
  | 'MMF_OM2'
  | 'MMF_OM3'
  | 'MMF_OM4'
  | 'MMF_OM5'
  | 'FIBER_ARMORED'
  | 'FIBER_FTTH'
  | 'FIBER_MPO'
  | 'FIBER_ADSS';

export type CableExtensionMethod =
  | 'indoor_tray'
  | 'conduit_wall'
  | 'riser_vertical'
  | 'underground_duct'
  | 'aerial_messenger'
  | 'direct_patch';

export type FiberConnectorType = 'LC' | 'SC' | 'ST' | 'FC' | 'MPO/MTP';

export type FiberNodeRole =
  | 'termination'
  | 'odf'
  | 'splice_box'
  | 'ont_converter'
  | 'trunk_mpo'
  | 'armored_drop'
  | 'aerial_adss';

export interface ComputerSpecs {
  cpu?: string;
  ramGb?: number;
  storage?: string;
  os?: string;
  nicSpeed?: string;
}

export interface PrinterSpecs {
  /** Official release / launch year for chronological oldest-to-newest ordering (e.g. 1993..2025) */
  releaseYear?: number;
  printTech?: string;
  isColor?: boolean;
  hasDuplexScanner?: boolean;
  protocols?: string;
  nicSpeed?: string;
}

export type DiscoveredDeviceCategory =
  | 'computer'
  | 'printer'
  | 'router'
  | 'switch'
  | 'wifiAp'
  | 'server'
  | 'mobile'
  | 'camera'
  | 'unknown';

export type DiscoveredOsFamily =
  | 'windows'
  | 'macos'
  | 'linux'
  | 'ios'
  | 'android'
  | 'network_os'
  | 'printer_fw'
  | 'embedded'
  | 'unknown';

export type ScanMode = 'fast' | 'deep';

export type DiscoveredDeviceStatus = 'active' | 'silent_idle' | 'offline_dormant';

export type ToolMode = 'select' | 'drawRoom' | 'drawCorridor' | 'drawWall' | 'drawCable' | 'calibrate';

export type FloorCreationMethod = 'autoLayout' | 'blank';

export type FacilityType =
  | 'مقر إداري'
  | 'مستشفى / مركز صحي'
  | 'منشأة تعليمية'
  | 'مستودع / مصنع'
  | 'مركز تجاري'
  | 'مبنى حكومي'
  | 'أخرى';

export type BuildingGraphicStyle =
  | 'auto'
  | 'core_hub'
  | 'high_rise'
  | 'mid_rise'
  | 'low_rise'
  | 'annex_hall';

export type CampusViewMode = 'graphic25d' | 'schematic2d';

export type EntityMapDistributionMode = 'hub_spoke' | 'boulevard' | 'ring' | 'grid';

export type ExteriorSiteElementKind =
  | 'perimeter'
  | 'road'
  | 'parking'
  | 'green_zone'
  | 'gate'
  | 'manhole'
  | 'pole';

export interface ExteriorSiteElement {
  id: string;
  kind: ExteriorSiteElementKind;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg?: number;
  notes?: string;
}

export interface ExteriorSitePlan {
  /** Scale of the exterior master site plan canvas (default 5 px per real meter) */
  pixelsPerMeter: number;
  /** Architectural & civil exterior elements drawn around buildings (fences, roads, parking, gates, manholes) */
  elements: ExteriorSiteElement[];
}

export interface SubFacility {
  id: string;
  name: string;
  code: string;
  floorsCount: number;
  notes?: string;
  buildingGraphicStyle?: BuildingGraphicStyle;
  campusX?: number;
  campusY?: number;
  campusWidth?: number;
  campusHeight?: number;
  mapX?: number;
  mapY?: number;
  /** Real-world exterior footprint width (meters) drawn on the Exterior Master Plan */
  exteriorWidthM?: number;
  /** Real-world exterior footprint depth (meters) drawn on the Exterior Master Plan */
  exteriorDepthM?: number;
  /** Optional exterior orientation angle (degrees) on the Exterior Master Plan */
  exteriorRotationDeg?: number;
  /** Optional external entity/site feeding this site (الجهة الخارجية التي يتغذّى منها الموقع) */
  fedFromExternal?: string;
  /** Optional external entity/site fed by this site (الجهة الخارجية التي يُغذّيها الموقع) */
  feedsExternal?: string;
}

export interface FacilityProfile {
  organizationName: string;
  facilityName: string;
  siteCode: string;
  facilityType: FacilityType;
  facilitiesCount?: number;
  totalFloors: number;
  city: string;
  address: string;
  contactEngineer: string;
  contactPhone: string;
  referenceNumber: string;
  notes: string;
  creationMethod: FloorCreationMethod;
  createdAtIso: string;
  entityMapUrl?: string | null;
  entityMapOpacity?: number;
  /** Drawn Exterior Master Site Plan linked directly with the Interactive 3D Entity Map */
  exteriorSitePlan?: ExteriorSitePlan | null;
}

export type TextOrientation = 'horizontal' | 'vertical';

export type RoomZoneKind = 'room' | 'space' | 'corridor' | 'entrance' | 'lobby' | 'restroom';

export type RoomMergeMode = 'exact' | 'bounding';

export type RoomDoorSide = 'top' | 'bottom' | 'left' | 'right';
export type RoomDoorSwing = 'inward' | 'outward';
export type RoomDoorHinge = 'start' | 'end';
export type RoomWallOpeningKind = 'passage' | 'arch' | 'window';

export interface RoomWallOpening {
  id: string;
  /** Perimeter edge index along the room's boundary vertices (0 = top edge on a standard rectangle) */
  edgeIndex: number;
  /** Normalized center position along that boundary edge (0.05..0.95) */
  offsetRatio: number;
  /** Width of the opening in real meters */
  widthMeters: number;
  /** Full floor-to-ceiling open gap ('passage'), doorway archway ('arch'), or window cutout ('window') */
  kind: RoomWallOpeningKind;
  /** Optional descriptive Arabic label */
  label?: string;
}

export interface RoomDoorOpening {
  /** Optional unique ID for multi-door rooms (e.g. exit 1, exit 2, inter-room connecting door) */
  id?: string;
  /** Which perimeter wall of the room hosts the door opening */
  side: RoomDoorSide;
  /** Optional explicit boundary edge index for polygon/angled rooms (0..vertices.length-1) */
  edgeIndex?: number;
  /** Normalized center position along that wall (0 = start edge, 0.5 = middle, 1 = end edge) */
  offsetRatio: number;
  /** Opening width in real meters (default 0.9m for single, 1.5m for double) */
  widthMeters?: number;
  /** Door swing direction relative to the room interior */
  swing?: RoomDoorSwing;
  /** Hinge side along the opening ('start' = left/top jamb, 'end' = right/bottom jamb) */
  hinge?: RoomDoorHinge;
  /** Single-leaf or double-leaf door */
  kind?: 'single' | 'double';
  /** Optional descriptive label (e.g. 'مدخل رئيسي', 'مخرج طوارئ', 'باب متصل مع المكتب') */
  label?: string;
  /** Optional adjacent room ID when this door connects directly through a shared wall to another room */
  connectedRoomId?: string;
}

export interface CanvasLabelStyle {
  visible?: boolean;
  offsetX?: number;
  offsetY?: number;
  fontFamily?: string;
  fontSize?: number;
  /** Line-height multiplier for multi-line labels (e.g. 1.4 - 2.0) */
  lineHeight?: number;
  orientation?: TextOrientation;
  fillColor?: string;
  textColor?: string;
  borderColor?: string;
}

export interface FloorRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zoneKind?: RoomZoneKind;
  /** Partial upper-floor / mezzanine elevation level on the same plan (0 = current floor, 1 = 2nd floor above lower room, 2 = +2, etc.) */
  elevationLevel?: number;
  departmentName?: string;
  departmentColor?: string;
  outlinePoints?: Point[];
  /** Optional parametric angled-facade definition (واجهة بها زاوية) driving this room's `outlinePoints` */
  angledFacade?: BuildingAngledFacadeConfig | null;
  /** Perimeter edge indices completely removed / left open (حدود مفتوحة / بدون جدار) */
  openWallEdges?: number[];
  /** Architectural wall openings carved directly out of room boundary edges (فتحات جدارية بإزالة الحدّ) */
  wallOpenings?: RoomWallOpening[];
  /** Primary integrated room door opening (synced automatically with `doors[0]` for backward compatibility) */
  door?: RoomDoorOpening | null;
  /** All integrated door openings on this room (supports multiple exits & inter-room connecting doors) */
  doors?: RoomDoorOpening[];
  /** When true, locks manually entered dimensions against accidental canvas resize drags */
  dimensionsLocked?: boolean;
  /** When true, locks the room strictly at its placed position against dragging */
  positionLocked?: boolean;
  /**
   * Optional ID of an attached single-story extension wing (`BuildingExtensionWing`) that owns this room/corridor.
   * When set, this room/corridor sits outside the main multi-story building mass (single-story annex/extension),
   * does not expand or overflow the main building footprint, and is excluded when cloning to upper floors.
   */
  extensionWingId?: string;
  labelStyle?: CanvasLabelStyle;
}

export interface EmployeeDesk {
  id: string;
  name: string;
  roomId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg: number;
  requiredJacks: 1 | 2;
  /** When true, locks the desk strictly at its placed position against dragging */
  positionLocked?: boolean;
  labelStyle?: CanvasLabelStyle;
}

export interface Point {
  x: number;
  y: number;
}

export interface NetworkElement {
  id: string;
  type: ElementType;
  name: string;
  x: number;
  y: number;
  /** Owning room ID on the floorplan so items stay strictly bound to their room even when rooms stack vertically */
  roomId?: string;
  /** Explicit floor stratum (0 = ground/current floor, 1+ = partial upper floor) preserved even outside rooms */
  elevationLevel?: number;
  scale?: number;
  rotationDeg?: number;
  /** When true, locks the element strictly at its placed position against dragging */
  positionLocked?: boolean;
  labelStyle?: CanvasLabelStyle;

  // Manufacturer & Hardware Metadata
  manufacturer?: string;
  modelName?: string;
  partNumber?: string;
  serialOrMac?: string;
  ipAddress?: string;
  specsSummary?: string;
  warrantyYears?: number;

  // Rack fields (physical enclosure housing switches/servers + AC PDU power strip ONLY)
  rackCode?: string;
  /** Cabinet installation style: elevated wall-mounted box vs floor-standing cabinet enclosure */
  rackMountType?: RackMountType;
  rackUnits?: RackUnitSize;
  pduOutletsCount?: number;
  pduCapacityWatts?: number;

  // Server fields (when type === 'server')
  serverUnits?: 1 | 2 | 4;
  serverFormFactor?: 'rackmount' | 'tower';

  // Switch & rack-mounted hardware fields
  ports?: 24 | 48;
  isPoe?: boolean;
  poeBudgetWatts?: number;
  /** Host Rack/Cabinet ID — device is physically mounted inside this Rack and connected via AC Power (PDU) ONLY */
  rackId?: string;
  /** Electrical supply method inside the host Rack (power-only link, never network data) */
  rackPowerSource?: 'rack_pdu' | 'ups_pdu' | 'direct_ac';
  /** Optional PDU power outlet label inside the cabinet (e.g. PDU-01) */
  rackPowerOutlet?: string;
  /** Optional U-slot number inside the host cabinet */
  rackUnitSlot?: number;
  /** Estimated AC chassis power draw (Watts) from the Rack PDU */
  chassisPowerWatts?: number;

  // Data Wall Jack fields
  jackVariant?: 'single' | 'dual';
  /** Sequential point/drop number (e.g. "01", "12", "105") */
  pointNumber?: string;
  /** Structured faceplate/cable coding (e.g. "ADM-GF-R1-P01"), synced with `name` */
  pointCode?: string;
  /** Coding template used to format `pointCode` */
  pointCodeFormat?: NetworkPointCodeFormat;
  /** Optional Patch Panel & port label (e.g. "PP1-04") */
  patchPanelPort?: string;
  /** Optional Switch port identifier (e.g. "Gi1/0/12") */
  switchPort?: string;
  /** Optional VLAN label / ID (e.g. "VLAN 10") */
  vlanId?: string;
  /** Detailed physical wall/installation location description */
  pointLocation?: string;
  /** Optional associated desk ID on the floorplan */
  assignedDeskId?: string;
  /** Optional discovered device ID linked from Network Scan / Testing */
  linkedDiscoveredDeviceId?: string;
  /** Latest connectivity / field test record for this network point */
  pointTest?: NetworkPointTestRecord;

  // Wi-Fi Access Point fields
  powerWatts?: number;
  coverageRadiusMeters?: number;

  // Computer & Network Printer structured specs
  computerSpecs?: ComputerSpecs;
  printerSpecs?: PrinterSpecs;

  // Fiber Optics fields (when type === 'fiber')
  fiberRole?: FiberNodeRole;
  cableType?: CableType;
  fiberCoreCount?: number;
  fiberConnector?: FiberConnectorType;

  // Shared link to Switch (for Wall Jack, Wi-Fi AP, Computer, Printer, Fiber)
  connectedSwitchId?: string;
  // Multiple connected Switch / Fiber / Rack IDs (for Switch, Fiber, Rack multi-uplink & trunking)
  connectedSwitchIds?: string[];
}

export interface CableLink {
  id: string;
  sourceSwitchId: string;
  targetElementId: string;
  waypoints: Point[];
  campusWaypoints?: Point[];
  cableType: CableType;
  extensionMethod?: CableExtensionMethod;
  interBuildingMeters?: number;
  /** Compass bearing in degrees (0°=North, 90°=East, 180°=South, 270°=West) from this building toward the remote building */
  interBuildingDirectionDeg?: number;
  /** Custom exterior connection/demarcation point positioned strictly outside the building footprint on the 2D floor plan */
  exteriorEntryPoint?: Point;
  color?: string;
  labelStyle?: CanvasLabelStyle;
}

export type ArchitecturalWallKind = 'solid' | 'partition' | 'glass';

export interface ArchitecturalWall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Structural wall style: masonry/concrete ('solid'), interior room divider ('partition'), or glazed ('glass') */
  wallKind?: ArchitecturalWallKind;
  /** Wall thickness in centimeters (default: 15cm solid, 10cm partition, 8cm glass) */
  thicknessCm?: number;
  /** Optional owning room/corridor ID when built inside or across a room/corridor */
  roomId?: string;
  /** Explicit floor stratum (0 = ground/current floor, 1+ = partial upper floor) */
  elevationLevel?: number;
  labelStyle?: CanvasLabelStyle;
}

export type AnnotationKind = 'text' | 'callout' | 'note';

export interface CanvasAnnotation {
  id: string;
  kind: AnnotationKind;
  title?: string;
  text: string;
  x: number;
  y: number;
  /** Owning room ID so annotations stay strictly bound to their room when rooms overlap/stack */
  roomId?: string;
  /** Explicit floor stratum (0 = ground/current floor, 1+ = partial upper floor) */
  elevationLevel?: number;
  width: number;
  height: number;
  rotationDeg?: number;
  /** When true, locks the annotation strictly at its placed position against dragging */
  positionLocked?: boolean;
  fontFamily?: string;
  fontSize?: number;
  /** Line-height multiplier to prevent vertical text crowding (default 1.6) */
  lineHeight?: number;
  orientation?: TextOrientation;
  textColor?: string;
  fillColor?: string;
  borderColor?: string;
  calloutTailDir?: 'bottom' | 'top' | 'left' | 'right';
}

export type BuildingSymbolType =
  | 'door_single'
  | 'door_double'
  | 'window'
  | 'staircase'
  | 'staircase_l'
  | 'staircase_u'
  | 'staircase_three_flight'
  | 'staircase_winder_u'
  | 'staircase_curved'
  | 'stairwell'
  | 'spiral_staircase'
  | 'elevator'
  | 'column'
  | 'riser_shaft'
  | 'electrical_panel'
  | 'grounding_point'
  | 'hvac_unit'
  | 'fire_safety'
  | 'restroom'
  | 'gypsum_partition';

export type GypsumPartitionStyle = 'full_height' | 'half_height' | 'glass_top';
export type GypsumPartitionLayout = 'wall' | 'enclosure' | 'divider_screen';
export type GypsumDoorMode = 'door' | 'open_entry' | 'none';
export type GypsumDividerShape = 'straight' | 'l_shape' | 't_shape' | 'cross' | 'bays';

export type StairPathDirection = 'cw' | 'ccw';
export type StairTravelDirection = 'up' | 'down' | 'both';
export type StairMaterialFinish =
  | 'concrete_modern'
  | 'marble_glass'
  | 'oak_steel'
  | 'industrial_steel';
export type StairRailingStyle = 'glass' | 'pickets' | 'solid_wall' | 'none';

export interface BuildingSymbol {
  id: string;
  symbolType: BuildingSymbolType;
  name: string;
  x: number;
  y: number;
  /** Owning room ID so doors/exits/accessories stay strictly bound to their room when rooms overlap/stack */
  roomId?: string;
  /** Explicit floor stratum (0 = ground/current floor, 1+ = partial upper floor) so ground stairs stay below upper rooms */
  elevationLevel?: number;
  width: number;
  height: number;
  rotationDeg: number;
  /** How many floors/stories a staircase or stairwell climbs (default 1 = single story climb) */
  stairFloorsSpan?: number;
  /** Turn/winding direction for L-shaped, U-shaped, stairwell, winder, curved, and spiral stairs ('cw' = clockwise/right, 'ccw' = counter-clockwise/left) */
  stairTurnDirection?: StairPathDirection;
  /** Travel direction indicator along the stair path ('up', 'down', or 'both') */
  stairTravelDirection?: StairTravelDirection;
  /** Wrap staircase in enclosed structural stairwell walls (بيت درج مغلق) */
  hasStairwellWalls?: boolean;
  /** Architectural material finish for staircases (default: 'concrete_modern' for stairwell, 'marble_glass' for interior stairs) */
  stairMaterial?: StairMaterialFinish;
  /** Balustrade / handrail style on staircases ('glass', 'pickets', 'solid_wall', 'none') */
  stairRailingStyle?: StairRailingStyle;
  /** Custom steps count per story (optional — defaults automatically per stair shape) */
  stairStepCount?: number;
  /** Include a hollow central concrete/elevator structural core inside L, U, or Three-Flight staircases */
  stairHasCentralCore?: boolean;
  /** Enclose a restroom symbol in full structural room walls + integrated doorway matching FloorRoom (default true) */
  hasRestroomWalls?: boolean;
  /** Perimeter wall side hosting the restroom's integrated entry doorway (default 'bottom') */
  restroomDoorSide?: RoomDoorSide;
  /** Swing direction of the restroom entry door leaf (default 'inward') */
  restroomDoorSwing?: 'inward' | 'outward';
  /** Gypsum board partition architectural style: full-height drywall, half-height office cubicle, or drywall + upper glass transom */
  gypsumStyle?: GypsumPartitionStyle;
  /** Gypsum partition geometry mode: linear divider wall ('wall'), enclosed room ('enclosure'), or multi-workzone privacy screen ('divider_screen') */
  gypsumLayout?: GypsumPartitionLayout;
  /** Doorway configuration for enclosed gypsum rooms: integrated swinging door ('door'), open entrance without door leaf ('open_entry'), or fully enclosed room without door ('none') */
  gypsumDoorMode?: GypsumDoorMode;
  /** Screen/barrier shape when gypsumLayout is 'divider_screen' (separating workspace into multiple work zones) */
  gypsumDividerShape?: GypsumDividerShape;
  /** Number of work zones (2..6) separated by a multi-bay gypsum workzone divider screen */
  gypsumWorkZonesCount?: number;
  /** Shared vertical shaft/core group ID linking an elevator or staircase across ALL floors of a multi-story building */
  verticalCoreGroupId?: string;
  /** When true (default for elevators & staircases in multi-story buildings), geometry, style & deletion stay synced across every floor of the building */
  syncAcrossBuildingFloors?: boolean;
  /** When true, locks the building accessory/staircase strictly at its dropped position against dragging or accidental moves */
  positionLocked?: boolean;
  labelStyle?: CanvasLabelStyle;
}

export interface LayerVisibility {
  showWifiCoverage: boolean;
  showCableLengths: boolean;
  showRoomDimensions?: boolean;
  showWallLengths?: boolean;
  showScaleHud?: boolean;
  showSiteLegend?: boolean;
  showGrid: boolean;
  showFloorplan: boolean;
  showElementLabels?: boolean;
  showBaseFloorUnderlay?: boolean;
}

export type OpenSpaceKind = 'parking' | 'yard' | 'garden' | 'loading';

export type OpenSpacePlacement = 'front' | 'back' | 'right' | 'left' | 'surrounding';

export interface BuildingOpenSpaceConfig {
  enabled: boolean;
  /** Usage type of the outdoor open space (default: 'parking' — مواقف سيارات) */
  kind: OpenSpaceKind;
  /** Optional custom title shown on canvas & print exports */
  label?: string;
  /** Placement of the outdoor open space relative to the built-up building footprint */
  placement: OpenSpacePlacement;
  /** Front setback / outdoor depth in meters (south / bottom +Y side) */
  frontMeters: number;
  /** Back setback / outdoor depth in meters (north / top -Y side) */
  backMeters: number;
  /** Right setback / outdoor depth in meters (east / right +X side) */
  rightMeters: number;
  /** Left setback / outdoor depth in meters (west / left -X side) */
  leftMeters: number;
  /** Standard parking stall width in meters (default 2.5m) */
  parkingStallWidthM?: number;
  /** Standard parking stall length/depth in meters (default 5.0m) */
  parkingStallLengthM?: number;
  /** Optional manual override for parking spot count; auto-calculated when null/undefined */
  manualParkingSpots?: number | null;
}

export type BuildingFacadeShape =
  | 'rectangular'
  | 'corner_chamfer'
  | 'double_chamfer'
  | 'slanted_facade'
  | 'angled_bay';

export type BuildingFacadeSide = 'front' | 'back' | 'right' | 'left';
export type BuildingFacadeCorner = 'right' | 'left';
export type BuildingAngledBayDirection = 'outward' | 'inward';

export interface BuildingAngledFacadeConfig {
  /** Selected architectural facade shape */
  shape: BuildingFacadeShape;
  /** Building perimeter side carrying the angled facade (default: 'front' = south/+Y) */
  facadeSide: BuildingFacadeSide;
  /** Which corner/side carries the diagonal cut for single chamfer or slanted facade */
  corner?: BuildingFacadeCorner;
  /** Width of the angled cut along the facade span in meters */
  cutWidthMeters: number;
  /** Depth of the angled cut/projection perpendicular to the facade in meters */
  cutDepthMeters: number;
  /** For 'angled_bay' (central V-angle facade): outward peak vs inward recessed entrance */
  bayDirection?: BuildingAngledBayDirection;
}

export interface BuildingFootprint {
  x: number;
  y: number;
  width: number;
  height: number;
  name?: string;
  outlinePoints?: Point[];
  /** When the trimmed built footprint has 2+ disconnected built regions (empty space removed between them), each region's local polygon vertices relative to (x, y) */
  outlinePolygons?: Point[][];
  /** Interior empty courtyard/atrium holes (local to x, y) removed from the footprint slab */
  outlineHoles?: Point[][];
  /** Optional parametric angled-facade definition (واجهة بها زاوية) driving `outlinePoints` */
  angledFacade?: BuildingAngledFacadeConfig | null;
  /** When true, automatically stays flush (0px margin) with the exact outer boundary of drawn rooms & walls */
  autoFitToBounds?: boolean;
  /** Outdoor open space / parking lot attached to this building slab (مساحة الفضاء ومواقف السيارات) */
  openSpace?: BuildingOpenSpaceConfig | null;
}

export type BuildingExtensionSide = 'right' | 'left' | 'front' | 'back';
export type BuildingExtensionAlignment = 'start' | 'center' | 'end' | 'custom';

export interface BuildingExtensionWing {
  id: string;
  /** Display title (e.g. 'الجزء المستحدث (دور واحد)', 'ملحق شرقي') */
  name: string;
  /** Canvas top-left X coordinate (typically attached flush to main building perimeter) */
  x: number;
  /** Canvas top-left Y coordinate */
  y: number;
  /** Width in canvas pixels */
  width: number;
  /** Height / depth in canvas pixels */
  height: number;
  /** Side of the main multi-story building that this extension wing attaches to */
  attachSide: BuildingExtensionSide;
  /** Alignment along the attached main-building edge */
  alignment?: BuildingExtensionAlignment;
  /** Offset along the attached wall edge in meters (relative to center when alignment='custom' or fine-tuned) */
  edgeOffsetMeters?: number;
  /** Number of stories for this extension wing (default 1 = single-story only; never extends into upper floors) */
  storiesCount: number;
  /** When true (default), strictly confined to a single story and excluded from upper-floor cloning/extrusions */
  singleStoryOnly?: boolean;
  /** When true (default), renders an architectural passage/corridor connection linking directly to the main building */
  connectedToMainBuilding?: boolean;
  /** Width in meters of the shared-wall passage / corridor opening connecting into the main building (default 2.4m) */
  connectorWidthMeters?: number;
  /** Optional custom architectural accent color */
  accentColor?: string;
  /** When true, prevents accidental dragging/resizing of the extension slab */
  positionLocked?: boolean;
}

export interface SiteFloorPlan {
  id: string;
  subFacilityId?: string;
  floorNumber?: number;
  siteCode: string;
  name: string;
  /** Optional per-floor lock flag to prevent accidental edits, moves, copies, or deletion on this floor plan only */
  isLocked?: boolean;
  plannedRoomsCount: number;
  plannedDesksCount: number;
  floorplanUrl: string | null;
  floorplanOpacity: number;
  pixelsPerMeter: number;
  buildingFootprint?: BuildingFootprint | null;
  /** Attached single-story extension / annex wings outside the main multi-story mass (الأجزاء المستحدثة والملاحق المرتبطة بالمبنى) */
  buildingExtensions?: BuildingExtensionWing[];
  rooms: FloorRoom[];
  desks: EmployeeDesk[];
  elements: NetworkElement[];
  cables: CableLink[];
  walls: ArchitecturalWall[];
  annotations?: CanvasAnnotation[];
  buildingSymbols?: BuildingSymbol[];
}

export interface SwitchPowerAndPorts {
  switchId: string;
  usedWatts: number;
  budgetWatts: number;
  isOverPoeBudget: boolean;
  usedPorts: number;
  totalPorts: number;
  isOverPortCapacity: boolean;
  connectedDeviceIds: string[];
}

export interface RackPatchPanelRecommendation {
  rackId: string;
  rackName: string;
  terminatedPorts: number;
  patchPanels24: number;
  patchPanels48: number;
}

export interface BomLineItem {
  id: string;
  category: string;
  itemName: string;
  spec: string;
  quantity: number;
  unit: string;
  notes?: string;
}

export interface BomReport {
  siteName: string;
  siteCode: string;
  subFacilityName?: string;
  facility?: FacilityProfile;
  generatedAtIso: string;
  totalCableMeters: number;
  cableRolls305m: number;
  totalCopperMeters?: number;
  totalFiberMeters?: number;
  singleModeFiberMeters?: number;
  multiModeFiberMeters?: number;
  otherFiberMeters?: number;
  fiberNodesCount?: number;
  overLimitCablesCount: number;
  overPoeSwitchesCount: number;
  totalSwitches: number;
  totalWallJacks: number;
  faceplatesCount: number;
  keystoneJacksCount: number;
  wifiAp15wCount: number;
  wifiAp30wCount: number;
  racksCount: number;
  patchPanels24Total: number;
  patchPanels48Total: number;
  rackRecommendations: RackPatchPanelRecommendation[];
  lineItems: BomLineItem[];
}

export type UserRole = 'admin' | 'user';

export type PermissionCode =
  | 'facility:create'
  | 'facility:edit'
  | 'facility:delete'
  | 'workspace:design'
  | 'bom:view'
  | 'catalog:manage'
  | 'network:scan'
  | 'users:manage';

export type WorkspacePage =
  | 'canvas'
  | 'exteriorPlan'
  | 'entityMap'
  | 'campus'
  | 'catalog'
  | 'networkScan'
  | 'reportWizard'
  | 'siteHandover';

export type SpecInspectionTarget =
  | { kind: 'element'; elementId: string }
  | { kind: 'catalog'; catalogId: string }
  | { kind: 'discovered'; deviceId: string };

export interface DeviceTypeRecord {
  code: string;
  label: string;
  baseElementType: ElementType;
  isSystem?: boolean;
}

export interface DeviceCatalogEntry {
  id: string;
  type: string;
  baseElementType: ElementType;
  manufacturer: string;
  modelName: string;
  partNumber: string;
  specsSummary: string;
  warrantyYears?: number;
  defaultPorts?: 24 | 48;
  defaultIsPoe?: boolean;
  defaultPoeBudgetWatts?: number;
  defaultRackUnits?: RackUnitSize;
  defaultRackMountType?: RackMountType;
  defaultJackVariant?: 'single' | 'dual';
  defaultPowerWatts?: number;
  defaultCoverageRadiusMeters?: number;
  computerSpecs?: ComputerSpecs;
  printerSpecs?: PrinterSpecs;
}

export interface IpRangeInput {
  id?: string;
  label?: string;
  fromIp: string;
  toIp: string;
  enabled?: boolean;
}

export interface RangeOverlapEntry {
  kind:
    | 'exact_duplicate'
    | 'contained_in'
    | 'partial_overlap'
    | 'saved_range_overlap'
    | 'nic_subnet_overlap'
    | 'route_subnet_overlap';
  sourceLabel: string;
  targetLabel: string;
  overlapFromIp: string;
  overlapToIp: string;
  overlapCount: number;
  severity: 'error' | 'warning' | 'info';
  messageAr: string;
}

export interface DiscoveredAdjacentSubnet {
  cidr: string;
  networkIp: string;
  gatewayOrIface: string;
  source: 'nic' | 'os_route' | 'arp_neighbor' | 'scanned_range';
  relation: 'overlaps_entered' | 'local_connected' | 'adjacent_discovered';
  overlapWithRange?: string;
  activeHostsCount: number;
  scannedAutomatically: boolean;
}

export interface MacMultiIpConflict {
  macAddress: string;
  vendor: string;
  ipAddresses: string[];
  subnets: string[];
  warningAr: string;
}

export interface NetworkOverlapAnalysis {
  enteredRangesCount: number;
  totalEnteredIps: number;
  uniqueIpsCount: number;
  overlappingIpsCount: number;
  firstIp: string | null;
  lastIp: string | null;
  spanCovered: boolean;
  rangeOverlaps: RangeOverlapEntry[];
  discoveredAdjacentSubnets: DiscoveredAdjacentSubnet[];
  macMultiIpConflicts: MacMultiIpConflict[];
  overlappingDeviceIps: string[];
  summaryText: string;
}

export interface NetworkInterfaceAddress {
  ipAddress: string;
  netmask?: string;
  cidr?: string;
}

export interface NetworkInterfaceStatus {
  name: string;
  hardwarePort: string;
  isWired: boolean;
  connected: boolean;
  ipAddress?: string;
  netmask?: string;
  cidr?: string;
  ipAddresses?: NetworkInterfaceAddress[];
  macAddress?: string;
}

export interface DiscoveredNetworkDevice {
  id: string;
  scanId: string;
  ipAddress: string;
  macAddress: string;
  hostname: string;
  vendor: string;
  interfaceName: string;
  subnetRange?: string;
  deviceCategory?: DiscoveredDeviceCategory;
  detectedOs?: string;
  osFamily?: DiscoveredOsFamily;
  ttl?: number | null;
  hardwareModel?: string;
  detectedServices?: string[];
  detectedDetails?: string;
  deviceStatus?: DiscoveredDeviceStatus;
  discoveryMethod?: string;
  isGateway: boolean;
  isLocalHost: boolean;
  isWired: boolean;
  rttMs: number | null;
  hops: number | null;
  catalogEntryId?: string | null;
  catalogManualOverride?: boolean;
  matchedElementId?: string | null;
  assignedBuildingId?: string | null;
  assignedRoomId?: string | null;
  assignedFloorId?: string | null;
  assignedDeskId?: string | null;
  assignedLocation?: string;
  recognizedModel?: string;
  recognizedManufacturer?: string;
  recognitionConfidence?: 'exact' | 'vendor_type' | 'os_category' | 'category_fallback';
  notes?: string;
  discoveredAt: string;
}

export interface NetworkScanSession {
  id: string;
  triggerType: 'auto_wired' | 'manual' | 'manual_range';
  scanMode?: ScanMode;
  scannedIpsCount?: number;
  interfaceName: string;
  subnetCidr: string;
  gatewayIp: string | null;
  gatewayMac: string | null;
  localIp: string | null;
  devicesCount: number;
  ranges?: IpRangeInput[];
  overlapAnalysis?: NetworkOverlapAnalysis | null;
  startedAt: string;
  completedAt: string;
  devices: DiscoveredNetworkDevice[];
}

export interface RemoteHostTraceHop {
  hop: number;
  address: string;
  rttMs: number | null;
}

export interface RemoteHostTestResult {
  computerName: string;
  remoteAddress: string;
  remotePort: number | null;
  nameResolutionSucceeded: boolean;
  nameResolutionResults: string[];
  reverseDnsHostname?: string;
  interfaceAlias: string;
  interfaceName: string;
  sourceAddress: string;
  nextHop: string;
  pingSucceeded: boolean;
  rttMs: number | null;
  ttl: number | null;
  hops: number | null;
  tcpTestSucceeded: boolean | null;
  tcpConnectMs: number | null;
  tcpError?: string;
  traceRoute: RemoteHostTraceHop[];
  errorMessage?: string;
  testedAt: string;
  detailedOutput: string;
}

// ==================== Professional Report Studio Wizard & Internal Agent ====================

export type ReportTemplateId =
  | 'executive_engineering'
  | 'infrastructure_fiber'
  | 'bom_costing'
  | 'network_audit'
  | 'leadership_brief';

export type ReportOrientation = 'portrait' | 'landscape';
export type ReportPageSize = 'A4' | 'A3';

export type ReportCoverStyleId =
  | 'executive_band'
  | 'dark_blueprint'
  | 'ministerial_frame'
  | 'modern_split'
  | 'minimal_print';

export type ReportColorThemeId =
  | 'official_navy'
  | 'corporate_emerald'
  | 'executive_burgundy'
  | 'engineering_slate'
  | 'technical_teal';

export type ReportPageNumberPosition =
  | 'bottom-center'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-center'
  | 'top-left'
  | 'top-right';

export type ReportPageNumberFormat =
  | 'arabic_slash'
  | 'latin_slash'
  | 'arabic_word'
  | 'number_only';

export type ReportFontFamilyId =
  | 'IBM Plex Sans Arabic'
  | 'Cairo'
  | 'Tajawal'
  | 'Almarai'
  | 'Amiri'
  | 'Noto Kufi Arabic';

export type ReportTableStyleId =
  | 'executive_striped'
  | 'bordered_grid'
  | 'minimal_lines'
  | 'modern_cards'
  | 'dense_audit';

export type ReportStatsStyleId = 'cards' | 'compact_bar' | 'none';
export type ReportColorProfile = 'cmyk_fogra39' | 'rgb_screen';
export type ReportApprovalStatus = 'draft' | 'in_review' | 'changes_requested' | 'approved';

export interface ReportDraftSection {
  id: string;
  title: string;
  content: string;
  skillId: string;
  updatedAtIso: string;
  /** True when the user manually edited this section's title/content; preserved during automatic engineering sync */
  userEdited?: boolean;
  /** True for custom user-added sections (e.g. sec-custom-* or manually added risk section) */
  isCustom?: boolean;
}

export interface ReportReviewIssue {
  id: string;
  severity: 'critical' | 'warning' | 'suggestion';
  pillar: 'identity' | 'engineering' | 'blueprints' | 'editorial_print';
  title: string;
  detail: string;
  autoFixAction?:
    | 'fill_identity'
    | 'fix_typography'
    | 'enable_cmyk'
    | 'include_blueprints'
    | 'generate_draft'
    | 'clean_terminology'
    | 'add_risk_section';
}

export interface ReportReviewResult {
  score: number;
  pillarScores: {
    identity: number;
    engineering: number;
    blueprints: number;
    editorialPrint: number;
  };
  summaryAr: string;
  issues: ReportReviewIssue[];
  reviewedAtIso: string;
  readyForApproval: boolean;
}

export interface ReportAgentMessage {
  id: string;
  role: 'agent' | 'user';
  text: string;
  timestampIso: string;
}

export interface ReportWizardConfig {
  // Step 1: Template & Orientation
  templateId: ReportTemplateId;
  orientation: ReportOrientation;
  pageSize: ReportPageSize;
  // Step 2: Cover & Color Theme
  coverStyle: ReportCoverStyleId;
  colorTheme: ReportColorThemeId;
  showCoverGridMotif: boolean;
  // Step 3: Organization Logo & Title Metadata
  logoDataUrl: string | null;
  logoPosition: 'right' | 'center' | 'left';
  logoScale: number;
  logoTransparentBg?: boolean;
  logoBgTolerance?: number;
  logoStripAnyCornerColor?: boolean;
  reportTitle: string;
  reportSubtitle: string;
  organizationName: string;
  preparedBy: string;
  approvedBy: string;
  referenceNumber: string;
  issueDate: string;
  classification: 'رسمي' | 'داخلي' | 'سري' | 'عام';
  // Step 4: Page Numbering & Header/Footer
  showPageNumbers: boolean;
  excludeCoverPageNumber: boolean;
  pageNumberPosition: ReportPageNumberPosition;
  pageNumberFormat: ReportPageNumberFormat;
  showRunningHeader: boolean;
  showRunningFooter: boolean;
  // Step 5: Typography
  fontFamily: ReportFontFamilyId;
  coverTitleSizePt: number;
  headingSizePt: number;
  subheadingSizePt: number;
  bodySizePt: number;
  lineHeight: number;
  // Step 6 & 7: Blueprints, Tables, Statistics & Print Export
  tableStyle: ReportTableStyleId;
  statsStyle: ReportStatsStyleId;
  showCableChart: boolean;
  showBuildingsChart: boolean;
  showDevicesChart: boolean;
  includeExecutiveSections: boolean;
  includeBuildingsTable: boolean;
  includeRoomsPointsTable: boolean;
  includeFiberSwitchesTable: boolean;
  includeBomTable: boolean;
  includeNetworkScanTable: boolean;
  selectedFloorIds: string[];
  includeEntityMap: boolean;
  includeIsometricView: boolean;
  includeBlueprintDataCard: boolean;
  colorProfile: ReportColorProfile;
  includeCropMarksAndBleed: boolean;
  // Internal Writing & Review Agent + Approval Workflow
  activeSkillIds: string[];
  customSkillInstructions: string;
  sections: ReportDraftSection[];
  approvalStatus: ReportApprovalStatus;
  approvedAtIso?: string | null;
  approvalNotes: string;
  // Live Engineering Floorplan Sync State
  autoSyncWithEngineering?: boolean;
  lastSyncedFingerprint?: string;
  lastSyncedAtIso?: string;
  /** Floor IDs already known to Report Studio so newly drawn floors are auto-selected without re-checking unchecked floors */
  knownFloorIds?: string[];
}

export interface ExportedReportMetricsSnapshot {
  buildingsCount: number;
  floorsCount: number;
  drawnFloorsCount: number;
  roomsCount: number;
  extensionsCount: number;
  accessoriesCount: number;
  networkPointsCount: number;
  racksCount: number;
  switchesCount: number;
  serversCount: number;
  endpointsCount: number;
  cablesCount: number;
  copperMeters: number;
  fiberMeters: number;
  sameRackSwitchLinksCount: number;
  discoveredDevicesCount: number;
}

export interface ExportedReportArchiveEntry {
  id: string;
  entityId: string | null;
  reportTitle: string;
  reportSubtitle: string;
  organizationName: string;
  facilityName: string;
  siteCode: string;
  referenceNumber: string;
  templateId: ReportTemplateId;
  orientation: ReportOrientation;
  pageSize: ReportPageSize;
  colorProfile: ReportColorProfile;
  colorSpace: 'DeviceCMYK' | 'DeviceRGB';
  fileName: string;
  pageCount: number;
  byteLength: number;
  approvalStatus: ReportApprovalStatus;
  reviewScore: number;
  exportedBy: string;
  exportedAt: string;
  engineeringFingerprint: string;
  metricsSnapshot: ExportedReportMetricsSnapshot;
  configSnapshot: ReportWizardConfig;
}

export type HandoverPointsOperationalStatus = 'unselected' | 'working' | 'not_working';

export type HandoverFieldCheckKey = 'points' | 'switches' | 'racks' | 'offices' | 'fiber';

export interface HandoverFieldCheckItem {
  key: HandoverFieldCheckKey;
  labelAr: string;
  plannedValue: number;
  plannedDetailAr?: string;
  actualValue: string;
  matched: 'pending' | 'matched' | 'mismatch';
  notes: string;
}

export interface HandoverDigitalSeal {
  sealCode: string;
  integrityHash: string;
  issuedAtIso: string;
  issuedByUser: string;
  beneficiaryEntity: string;
  technicianName: string;
  directorName: string;
  engineeringFingerprint: string;
}

export interface SiteHandoverFormRecord {
  id: string;
  entityId: string | null;
  /** Target sub-facility / building ID when issued for a specific site (null = entity-wide summary) */
  subFacilityId?: string | null;
  formNumber: string;
  surveyDate: string;
  fillMode: 'print_blank' | 'digital_filled';
  beneficiaryEntity: string;
  siteName: string;
  siteCode: string;
  city: string;
  linkedSitesCount: number;
  linkedSitesSummary: string;
  plannedNetworkPointsCount: number;
  plannedWallJacksCount: number;
  plannedKeystonePortsCount: number;
  plannedWifiApsCount: number;
  plannedSwitchesCount: number;
  plannedRacksCount: number;
  plannedBeneficiaryOfficesCount: number;
  hasFiberExtension: boolean;
  fiberMeters: number;
  fiberLinksCount: number;
  fieldChecks: HandoverFieldCheckItem[];
  pointsOperationalStatus: HandoverPointsOperationalStatus;
  beneficiaryNotes: string;
  handwritingLinesCount: number;
  directorName: string;
  directorTitle: string;
  directorSignatureDate: string;
  technicianName: string;
  technicianTitle: string;
  technicianSignatureDate: string;
  logoDataUrl: string | null;
  digitalSeal: HandoverDigitalSeal | null;
  engineeringFingerprint: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  roleDisplayName: string;
  isActive: boolean;
  permissions: PermissionCode[];
  createdAt: string;
}

export interface SavedEntitySummary {
  id: string;
  organizationName: string;
  facilityName: string;
  siteCode: string;
  facilityType: FacilityType;
  facilitiesCount: number;
  totalFloors: number;
  city: string;
  isActiveWorkspace: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedEntityReportRow {
  id: string;
  organizationName: string;
  facilityName: string;
  siteCode: string;
  facilityType: FacilityType;
  city: string;
  isActiveWorkspace: boolean;
  sitesCount: number;
  floorsCount: number;
  roomsCount: number;
  elementsCount: number;
  switchesCount: number;
  racksCount: number;
  wallJacksCount: number;
  wifiApsCount: number;
  cablesCount: number;
  copperMeters: number;
  fiberMeters: number;
  totalCableMeters: number;
  updatedAt: string;
}

export interface EntityCablingByTypeSummary {
  cableType: CableType;
  labelAr: string;
  shortCode: string;
  isFiber: boolean;
  count: number;
  horizontalMeters: number;
  verticalMeters: number;
  interBuildingMeters: number;
  totalMeters: number;
  overLimitCount: number;
}

export interface EntityCablingByExtensionSummary {
  method: CableExtensionMethod;
  labelAr: string;
  shortLabelAr: string;
  count: number;
  totalMeters: number;
  interBuildingMeters: number;
}

export interface EntityInterBuildingLinkSummary {
  cableId: string;
  sourceName: string;
  sourceSiteName: string;
  sourceFloorName: string;
  targetName: string;
  targetSiteName: string;
  targetFloorName: string;
  cableType: CableType;
  cableTypeLabel: string;
  extensionMethod: CableExtensionMethod;
  extensionMethodLabel: string;
  horizontalMeters: number;
  verticalMeters: number;
  interBuildingMeters: number;
  totalMeters: number;
  exceedsLimit: boolean;
}

export interface EntitySiteBreakdownSummary {
  subFacilityId: string;
  siteName: string;
  siteCode: string;
  floorsCount: number;
  roomsCount: number;
  desksCount: number;
  racksCount: number;
  switchesCount: number;
  wallJacksCount: number;
  keystoneJacksCount: number;
  wifiApsCount: number;
  computersCount: number;
  printersCount: number;
  fiberNodesCount: number;
  totalElementsCount: number;
  cablesCount: number;
  sameFloorCablesCount: number;
  crossFloorCablesCount: number;
  crossBuildingCablesCount: number;
  copperMeters: number;
  fiberMeters: number;
  totalCableMeters: number;
  cableRolls305m: number;
  overLimitCablesCount: number;
  overPoeSwitchesCount: number;
}

export type ReportConnectionScope = 'same_floor' | 'cross_floor' | 'cross_building';

export interface EntityFiberExtensionRow {
  cableId: string;
  sourceSiteName: string;
  sourceSiteCode: string;
  sourceFloorName: string;
  sourceRoomName: string;
  sourceElementName: string;
  sourceElementType: ElementType;
  destinationEntityName: string;
  destinationSiteCode: string;
  destinationFloorName: string;
  destinationRoomName: string;
  destinationElementName: string;
  destinationElementType: ElementType;
  connectionScope: ReportConnectionScope;
  connectionScopeLabelAr: string;
  cableType: CableType;
  cableTypeLabel: string;
  shortCode: string;
  extensionMethod: CableExtensionMethod;
  extensionMethodLabel: string;
  horizontalMeters: number;
  verticalMeters: number;
  interBuildingMeters: number;
  totalMeters: number;
  exceedsLimit: boolean;
}

export interface EntityFiberDestinationSummary {
  destinationSubFacilityId: string;
  organizationName: string;
  destinationEntityName: string;
  destinationSiteCode: string;
  connectedFromSites: string[];
  destinationRooms: string[];
  fiberLinksCount: number;
  fiberNodesCount: number;
  cableTypesUsed: string[];
  interBuildingFiberMeters: number;
  totalFiberMeters: number;
}

export interface EntitySwitchToSwitchLinkRow {
  cableId: string;
  sourceSwitchId: string;
  sourceSwitchName: string;
  sourceSiteName: string;
  sourceSiteCode: string;
  sourceFloorName: string;
  sourceRoomName: string;
  sourceSwitchPorts: number;
  targetSwitchId: string;
  targetSwitchName: string;
  targetSiteName: string;
  targetSiteCode: string;
  targetFloorName: string;
  targetRoomName: string;
  targetSwitchPorts: number;
  connectionScope: ReportConnectionScope;
  connectionScopeLabelAr: string;
  cableType: CableType;
  cableTypeLabel: string;
  shortCode: string;
  isFiber: boolean;
  extensionMethod: CableExtensionMethod;
  extensionMethodLabel: string;
  horizontalMeters: number;
  verticalMeters: number;
  interBuildingMeters: number;
  totalMeters: number;
  exceedsLimit: boolean;
}

export interface EntityRoomNetworkRow {
  rowKey: string;
  organizationName: string;
  facilityName: string;
  subFacilityId: string;
  siteName: string;
  siteCode: string;
  floorId: string;
  floorName: string;
  floorCode: string;
  roomId: string | null;
  roomName: string;
  roomZoneLabel: string;
  roomAreaSqM: number;
  wallJacksCount: number;
  keystonePortsCount: number;
  wifiApsCount: number;
  fiberNodesCount: number;
  computersCount: number;
  printersCount: number;
  serversCount: number;
  switchesCount: number;
  racksCount: number;
  totalNetworkPoints: number;
  cablesCount: number;
  copperMeters: number;
  fiberMeters: number;
  totalCableMeters: number;
  pointsSummaryAr: string;
}

export interface ComprehensiveEntityReport {
  entityId?: string | null;
  facility: FacilityProfile;
  generatedAtIso: string;
  sitesCount: number;
  floorsCount: number;
  roomsCount: number;
  desksCount: number;
  totalElementsCount: number;
  racksCount: number;
  switchesCount: number;
  wallJacksCount: number;
  keystoneJacksCount: number;
  wifiApsCount: number;
  computersCount: number;
  printersCount: number;
  fiberNodesCount: number;
  totalCablesCount: number;
  sameFloorCablesCount: number;
  crossFloorCablesCount: number;
  crossBuildingCablesCount: number;
  totalHorizontalMeters: number;
  totalVerticalMeters: number;
  totalInterBuildingMeters: number;
  totalCopperMeters: number;
  totalFiberMeters: number;
  totalCableMeters: number;
  cableRolls305m: number;
  overLimitCablesCount: number;
  overPoeSwitchesCount: number;
  siteBreakdowns: EntitySiteBreakdownSummary[];
  cablingByType: EntityCablingByTypeSummary[];
  cablingByExtension: EntityCablingByExtensionSummary[];
  crossBuildingLinks: EntityInterBuildingLinkSummary[];
  fiberExtensions: EntityFiberExtensionRow[];
  fiberDestinations: EntityFiberDestinationSummary[];
  switchToSwitchLinks: EntitySwitchToSwitchLinkRow[];
  roomNetworkBreakdowns: EntityRoomNetworkRow[];
  bomReport: BomReport;
}

export interface RoleDefinition {
  id: number;
  name: UserRole;
  displayName: string;
  description: string;
  permissions: PermissionCode[];
}

export interface PermissionDefinition {
  code: PermissionCode;
  label: string;
}

export interface AuditLogEntry {
  id: number;
  userId: string | null;
  username: string;
  action: string;
  details: string;
  createdAt: string;
}

export type BlueprintPrintScope =
  | 'floor'
  | 'building'
  | 'entity'
  | 'isometric'
  | 'campus'
  | 'entityMap';

export type BlueprintPrintProjection = '2d' | 'iso25d' | 'both';
export type BlueprintIsometricScope = 'building' | 'activeFloor' | 'campus';

export interface BlueprintIsometricPrintConfig {
  isoScope: BlueprintIsometricScope;
  rotationDeg: number;
  wallHeight: number;
  wallOpacity: number;
  floorGap: number;
  cableRoutingMode: 'wall' | 'floor';
  wallMaterial?: 'modern_gypsum' | 'concrete' | 'warm_stone' | 'glass_office';
  showLabels: boolean;
  showCables: boolean;
}

export type BlueprintSortMode =
  | 'building_floor_asc'
  | 'building_floor_desc'
  | 'active_first'
  | 'name_asc'
  | 'code_asc'
  | 'cables_desc'
  | 'elements_desc'
  | 'custom';

export interface BlueprintPrintJobConfig {
  scope: BlueprintPrintScope;
  targetBuildingId?: string;
  sortMode: BlueprintSortMode;
  orderedSiteIds?: string[];
  skipEmptyFloors?: boolean;
  printProjection?: BlueprintPrintProjection;
  includeIsometricView?: boolean;
  isometricConfig?: BlueprintIsometricPrintConfig;
  includeCampusDiagram?: boolean;
  includeEntityMap?: boolean;
  campusPlacement?: 'first' | 'last';
  includeBomTable?: boolean;
  includeEntitySummaryCover?: boolean;
  showFloorKpiBar?: boolean;
}

// ==================== Network Point Testing & Identification ====================

export type NetworkPointTestStatus = 'untested' | 'passed' | 'warning' | 'failed';

export type NetworkPointCodeFormat = 'standard' | 'detailed' | 'rack_port' | 'custom';

export interface NetworkPointTestRecord {
  status: NetworkPointTestStatus;
  testedAt: string;
  testedFrom: 'floorplan' | 'network_test';
  targetHost?: string;
  remoteAddress?: string;
  pingSucceeded?: boolean | null;
  rttMs?: number | null;
  ttl?: number | null;
  tcpPort?: number | null;
  tcpTestSucceeded?: boolean | null;
  interfaceAlias?: string;
  sourceAddress?: string;
  nextHop?: string;
  linkSpeedMbps?: string;
  testedBy?: string;
  notes?: string;
}

export interface NetworkPointTestModalTarget {
  /** Which workflow opened the modal: Engineering Floorplan or Network Testing */
  source: 'floorplan' | 'network_test';
  /** Existing wallJack element ID to edit/test (if known) */
  elementId?: string | null;
  /** Site/floor ID containing the element (or pre-selected floor) */
  siteId?: string | null;
  /** Optional pre-selected building ID */
  buildingId?: string | null;
  /** Optional pre-selected room ID */
  roomId?: string | null;
  /** Optional discovered device from Network Scan being tested */
  discoveredDeviceId?: string | null;
  /** Optional live remote host test result (Test-NetConnection) just completed */
  initialRemoteTest?: RemoteHostTestResult | null;
  /** Optional prefilled target host/IP to test inside the modal */
  initialTargetHost?: string | null;
}

export interface SaveNetworkPointDefinitionPayload {
  /** Existing wallJack ID to update, or null/undefined to create a new wallJack on the floorplan */
  elementId?: string | null;
  /** Source floor ID when editing an existing wallJack (used if relocating across floors) */
  sourceSiteId?: string | null;
  /** Target floor ID where this network point resides */
  targetSiteId: string;
  /** Optional target building ID */
  buildingId?: string | null;
  /** Optional room ID on target floor */
  roomId?: string | null;
  /** Optional desk ID on target floor */
  deskId?: string | null;
  /** Point number (e.g. "01", "14") */
  pointNumber: string;
  /** Structured point code (e.g. "ADM-GF-R1-P01") — also written to `element.name` */
  pointCode: string;
  /** Coding template format */
  pointCodeFormat: NetworkPointCodeFormat;
  /** Physical installation location description */
  pointLocation?: string;
  /** Single or Dual RJ45 outlet */
  jackVariant: 'single' | 'dual';
  /** Optional Patch Panel port */
  patchPanelPort?: string;
  /** Optional Switch port */
  switchPort?: string;
  /** Optional VLAN */
  vlanId?: string;
  /** Optional connected Switch ID (on same or sibling floor) */
  connectedSwitchId?: string | null;
  /** Whether to auto-create cable link to connectedSwitchId if none exists */
  autoConnectCable?: boolean;
  /** Optional IP address observed on this point */
  ipAddress?: string;
  /** Optional MAC address observed on this point */
  serialOrMac?: string;
  /** Optional linked discovered device ID to synchronize location & notes */
  linkedDiscoveredDeviceId?: string | null;
  /** Optional test record to store on the point */
  pointTest?: NetworkPointTestRecord | null;
}


