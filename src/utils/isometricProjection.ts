import {
  DEFAULT_INTER_BUILDING_METERS,
  getCableExtensionSpec,
  getCableTypeSpec,
  resolveDefaultExtensionMethod,
} from '../data/fiberCatalog';
import {
  BuildingFootprint,
  BuildingSymbol,
  CableExtensionMethod,
  CableLink,
  FloorRoom,
  NetworkElement,
  Point,
  RackMountType,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import { resolveRackMountType } from './rackPower';
import { resolveWallKindSpec } from './wallDrawing';
import { buildVirtualRoomDoorSymbols } from './roomDoor';
import { computeRoomBoundaryGeometry } from './roomBoundary';
import {
  computeBuiltOnlyFootprint,
  getFootprintLocalHoles,
  getFootprintLocalOuterPolygons,
} from './footprintTrim';
import { resolveSiteOpenSpaceGeometry } from './sitePlotSpace';
import {
  DEFAULT_EXTENSION_ACCENT,
  isSingleStoryExtension,
  resolveRoomExtensionWingId,
  resolveSymbolExtensionWingId,
} from './buildingExtensions';
import {
  buildRealisticIsoBuildingSymbol,
  IsoBuildingSymbolDetailPoly,
  IsoBuildingSymbolDot,
  IsoBuildingSymbolGeometry,
  IsoBuildingSymbolLine,
  IsoBuildingSymbolPrism,
} from './isoBuildingSymbols';

export type {
  IsoBuildingSymbolDetailPoly,
  IsoBuildingSymbolDot,
  IsoBuildingSymbolGeometry,
  IsoBuildingSymbolLine,
  IsoBuildingSymbolPrism,
};
import {
  BUILDING_GRAPHIC_PRESETS,
  getDefaultBuildingCampusPosition,
  resolveBuildingGraphicStyle,
  ResolvedBuildingGraphicStyle,
} from './campusLayout';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  getCableFullPoints,
  getCableRouteColor,
  getFloorIntrinsicBounds,
  resolveCableAnchor,
} from './geometry';
import { roundDecimal } from './numberFormat';
import { resolveHardwareVisualKind } from './hardwareVisuals';
import {
  getRoomElevationLabelAr,
  getRoomElevationLevel,
  resolveElementRoomElevationLevel,
} from './roomLayout';

export type IsoRotationAngle = number;
export type IsoCableRoutingMode = 'wall' | 'floor';
export type IsoWallMaterialTheme = 'modern_gypsum' | 'concrete' | 'warm_stone' | 'glass_office';
export type IsoFloorMaterialKind =
  | 'office_tile'
  | 'wood_parquet'
  | 'corridor_stone'
  | 'raised_server'
  | 'restroom_ceramic';

export interface IsoWallThemeSpec {
  id: IsoWallMaterialTheme;
  labelAr: string;
  sunlitFill: string;
  shadedFill: string;
  capFill: string;
  stroke: string;
  baseboardFill: string;
  defaultOpacity: number;
}

export const ISO_WALL_MATERIAL_THEMES: Record<IsoWallMaterialTheme, IsoWallThemeSpec> = {
  modern_gypsum: {
    id: 'modern_gypsum',
    labelAr: 'جبس حديث',
    sunlitFill: '#f5f1e8',
    shadedFill: '#e4ddd2',
    capFill: '#475569',
    stroke: '#475569',
    baseboardFill: '#94a3b8',
    defaultOpacity: 0.86,
  },
  concrete: {
    id: 'concrete',
    labelAr: 'خرسانة معمارية',
    sunlitFill: '#dfe5ec',
    shadedFill: '#c5d0dc',
    capFill: '#334155',
    stroke: '#334155',
    baseboardFill: '#64748b',
    defaultOpacity: 0.88,
  },
  warm_stone: {
    id: 'warm_stone',
    labelAr: 'حجر وخشب دافئ',
    sunlitFill: '#efe4d4',
    shadedFill: '#dccab2',
    capFill: '#785c42',
    stroke: '#6b4f36',
    baseboardFill: '#8b6f4e',
    defaultOpacity: 0.88,
  },
  glass_office: {
    id: 'glass_office',
    labelAr: 'قواطع زجاجية',
    sunlitFill: '#e0f2fe',
    shadedFill: '#bae6fd',
    capFill: '#0369a1',
    stroke: '#0284c7',
    baseboardFill: '#475569',
    defaultOpacity: 0.56,
  },
};

export interface IsoBuildOptions {
  /** Continuous camera rotation angle in degrees (0..360) around the building/campus centroid */
  rotationDeg?: IsoRotationAngle;
  /** Extruded wall height in world units (0 = flat slabs, 28 = cutaway, 56 = full walls) */
  wallHeight?: number;
  /** Vertical Z gap between stacked floors in exploded multi-story building view */
  floorSpacing?: number;
  /** Thickness of each concrete floor slab */
  slabThickness?: number;
  /** Whether intra-floor cables run along upper wall trunking with vertical drops down to outlets */
  cableRoutingMode?: IsoCableRoutingMode;
  /** Architectural wall & interior material finish theme */
  wallMaterial?: IsoWallMaterialTheme;
  /** Optional allSites reference so cross-floor & cross-building cables resolve accurately */
  allSites?: readonly SiteFloorPlan[];
}

export interface IsoQuad {
  points: Point[];
  fill: string;
  stroke: string;
  strokeWidth?: number;
  opacity?: number;
  depth: number;
}

export interface IsoFloorTileLine {
  points: [Point, Point];
  stroke: string;
  opacity?: number;
}

export interface IsoRoomGeometry {
  room: FloorRoom;
  floorId: string;
  floorIndex: number;
  /** Partial upper-floor stacking level (0 = ground/base floor, 1 = partial 2nd floor on top of lower room) */
  elevationLevel: number;
  /** 3D concrete mezzanine/upper-floor slab side faces rendered beneath elevated rooms (elevationLevel >= 1) */
  upperSlabSideQuads?: IsoQuad[];
  /** Optional Arabic badge label shown on elevated partial-story rooms (e.g. '⬆ الدور الثاني (+1)') */
  upperBadgeLabel?: string;
  floorMaterial: IsoFloorMaterialKind;
  floorPolygon: Point[];
  floorFill: string;
  floorStroke: string;
  /** True perspective-projected floor tile / parquet / raised-floor grid lines */
  floorTileLines?: IsoFloorTileLine[];
  wallQuads: IsoQuad[];
  /** Architectural baseboard skirting & wet-zone ceramic dado trim quads along room walls */
  wallDetailQuads?: IsoQuad[];
  /** Solid top wall-thickness coping caps along the top edge of room walls */
  wallCapQuads?: IsoQuad[];
  labelPoint: Point;
  depth: number;
}

export interface IsoWallGeometry {
  id: string;
  floorId: string;
  elevationLevel?: number;
  quad: IsoQuad;
  capQuad?: IsoQuad;
  baseboardQuad?: IsoQuad;
}

export interface IsoEquipmentGeometry {
  element: NetworkElement;
  floorId: string;
  floorIndex: number;
  /** Room elevation level on which this equipment sits (0 = base floor, 1+ = elevated room) */
  elevationLevel: number;
  baseCenter: Point;
  topCenter: Point;
  topFace: Point[];
  sideFaces: Array<{ points: Point[]; fill: string }>;
  /** Projected realistic hardware front-panel/top-panel polygons (rack units, ports, drive bays, LCD) */
  detailPolygons?: Array<{ points: Point[]; fill: string; stroke?: string; opacity?: number }>;
  /** Projected realistic hardware LEDs (green/cyan/amber status indicators) */
  detailDots?: Array<{ x: number; y: number; r: number; fill: string }>;
  topFill: string;
  stroke: string;
  depth: number;
  /** True when the element is a compact wall-mounted outlet box */
  isCompactOutlet: boolean;
  /** Set when a switch or server is mounted physically inside a host rack cabinet in 2.5D */
  mountedInRackId?: string;
  /** Display name of the host rack cabinet */
  mountedRackName?: string;
  /** 0-based vertical U-slot index inside the host rack cabinet */
  rackSlotIndex?: number;
  /** Number of switches & servers mounted inside this rack cabinet (set on rack elements) */
  mountedDeviceCount?: number;
  /** Number of switches mounted inside this rack cabinet */
  mountedSwitchesCount?: number;
  /** Number of servers mounted inside this rack cabinet */
  mountedServersCount?: number;
  /** Cabinet mounting style on rack elements ('wall_mounted' elevated on wall vs 'floor_standing' floor cabinet) */
  rackMountType?: RackMountType;
}

export interface IsoCableGeometry {
  cable: CableLink;
  floorId: string;
  /** Highest room elevation level traversed by this intra-floor cable (0 = base floor, 1+ = elevated room) */
  elevationLevel?: number;
  points: Point[];
  color: string;
  isFiber: boolean;
  isCrossFloor: boolean;
  isCrossBuilding: boolean;
  /** True when this cable is a short vertical intra-rack patch cord connecting two devices mounted inside the same cabinet */
  isSameRackPatch?: boolean;
  wallMounted: boolean;
  /** Wall-mounted PVC/metallic trunking segments riding strictly along room interior walls */
  trunkingSegments?: Array<[Point, Point]>;
  /** 90° wall corner junction elbows & vertical conduit tee points */
  junctionNodes?: Point[];
  /** Subtle wall-contact drop shadow polyline projected slightly below the wall trunking */
  wallShadowPoints?: Point[];
  verticalSegment?: [Point, Point];
  dropSegments?: Array<[Point, Point]>;
  remoteLabel?: string;
}

export interface IsoOpenSpaceGeometry {
  polygon: Point[];
  fillColor: string;
  borderColor: string;
  stripeColor: string;
  stallLines: Array<[Point, Point]>;
  driveLaneLines: Array<[Point, Point]>;
  badgePoint: Point;
  badgeText: string;
  badgeBg: string;
  badgeBorder: string;
}

export interface IsoExtensionSlabGeometry {
  id: string;
  name: string;
  storiesCount: number;
  singleStoryOnly: boolean;
  accentColor: string;
  slabTop: Point[];
  slabSideQuads: Array<{ points: Point[]; fill: string; stroke: string }>;
  /** Subtle elevated parapet rim outline at top of single-story walls when viewed alongside upper floors */
  roofRimPolygon?: Point[];
  badgePoint: Point;
  badgeText: string;
}

export interface IsoFloorLayer {
  site: SiteFloorPlan;
  floorIndex: number;
  baseZ: number;
  slabTop: Point[];
  slabSideQuads: Array<{ points: Point[]; fill: string; stroke: string }>;
  /** Additional disconnected built slab islands when empty space between wings was removed */
  extraSlabs?: Array<{
    slabTop: Point[];
    slabSideQuads: Array<{ points: Point[]; fill: string; stroke: string }>;
  }>;
  /** Projected interior empty courtyard/atrium cutout holes removed from this floor's concrete slab */
  slabHoles?: Point[][];
  /** Attached single-story extension / annex wing slabs owned by this floor */
  extensionSlabs?: IsoExtensionSlabGeometry[];
  /** Ground-level outdoor open space / parking lot apron (rendered only on floorIndex === 0) */
  openSpace?: IsoOpenSpaceGeometry;
  floorBadgePoint: Point;
  rooms: IsoRoomGeometry[];
  walls: IsoWallGeometry[];
  buildingSymbols: IsoBuildingSymbolGeometry[];
  equipment: IsoEquipmentGeometry[];
  cables: IsoCableGeometry[];
}

export interface IsoBuildingScene {
  origin: Point;
  rotationDeg: number;
  wallHeight: number;
  floorSpacing: number;
  slabThickness: number;
  cableRoutingMode: IsoCableRoutingMode;
  floors: IsoFloorLayer[];
  crossFloorCables: IsoCableGeometry[];
  bounds: { x: number; y: number; width: number; height: number };
}

export interface IsoCampusBuildingEntry {
  subFacility: SubFacility;
  resolvedStyle: ResolvedBuildingGraphicStyle;
  headerColor: string;
  roofColor: string;
  badgeLabel: string;
  /** World offset applied to this building's local floor coordinates on the master site plan */
  worldOffset: Point;
  /** Projected center of the building's base footprint for focusing/zooming straight inside */
  projectedCenter: Point;
  /** Projected rooftop title anchor */
  titleAnchor: Point;
  /** Projected ground plinth polygon on the master site */
  plinthPolygon: Point[];
  floors: IsoFloorLayer[];
  crossFloorCables: IsoCableGeometry[];
  depth: number;
  bounds: { x: number; y: number; width: number; height: number };
}

export interface IsoCampusOutdoorLink {
  cable: CableLink;
  sourceSubId: string;
  targetSubId: string;
  sourceBuildingName: string;
  targetBuildingName: string;
  sourceElementName: string;
  targetElementName: string;
  points: Point[];
  manholePoints: Point[];
  color: string;
  isFiber: boolean;
  extensionMethod: CableExtensionMethod;
  shortLabel: string;
  totalMeters: number;
  exceedsLimit: boolean;
}

export interface IsoCampusScene {
  origin: Point;
  rotationDeg: number;
  wallHeight: number;
  floorSpacing: number;
  cableRoutingMode: IsoCableRoutingMode;
  siteGroundPolygon: Point[];
  siteGridLines: Array<[Point, Point]>;
  buildings: IsoCampusBuildingEntry[];
  outdoorLinks: IsoCampusOutdoorLink[];
  bounds: { x: number; y: number; width: number; height: number };
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

export function normalizeRotationDeg(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Math.round(mod * 10) / 10;
}

function rotateAroundOrigin(
  x: number,
  y: number,
  origin: Point,
  rotationDeg: number
): { rx: number; ry: number } {
  const dx = x - origin.x;
  const dy = y - origin.y;
  const norm = normalizeRotationDeg(rotationDeg);
  if (norm === 0) return { rx: dx, ry: dy };
  if (norm === 90) return { rx: -dy, ry: dx };
  if (norm === 180) return { rx: -dx, ry: -dy };
  if (norm === 270) return { rx: dy, ry: -dx };
  const rad = (norm * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  return {
    rx: dx * cosA - dy * sinA,
    ry: dx * sinA + dy * cosA,
  };
}

function projectRotated(rx: number, ry: number, z: number): Point {
  return {
    x: Number(((rx - ry) * COS30).toFixed(2)),
    y: Number(((rx + ry) * SIN30 - z).toFixed(2)),
  };
}

/**
 * Projects a 3D world point `(x, y, z)` into crisp 2.5D Isometric 2D screen coordinates
 * at any continuous 360° camera rotation angle.
 */
export function projectIsoPoint(
  x: number,
  y: number,
  z: number,
  origin: Point,
  rotationDeg: number = 0
): Point {
  const { rx, ry } = rotateAroundOrigin(x, y, origin, rotationDeg);
  return projectRotated(rx, ry, z);
}

export function isoDepthScore(
  x: number,
  y: number,
  origin: Point,
  rotationDeg: number = 0
): number {
  const { rx, ry } = rotateAroundOrigin(x, y, origin, rotationDeg);
  return rx + ry;
}

function getRoomOutlineWorldPoints(room: FloorRoom, offset: Point = { x: 0, y: 0 }): Point[] {
  if (room.outlinePoints && room.outlinePoints.length >= 3) {
    return room.outlinePoints.map((pt) => ({
      x: room.x + pt.x + offset.x,
      y: room.y + pt.y + offset.y,
    }));
  }
  return [
    { x: room.x + offset.x, y: room.y + offset.y },
    { x: room.x + room.width + offset.x, y: room.y + offset.y },
    { x: room.x + room.width + offset.x, y: room.y + room.height + offset.y },
    { x: room.x + offset.x, y: room.y + room.height + offset.y },
  ];
}

/**
 * Builds the visible front-facing vertical faces of a clockwise/CCW rectangular box
 * at any continuous 360° rotation angle using true outward normal visibility testing.
 */
function buildRotatedBoxFaces(params: {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  zBottom: number;
  zTop: number;
  origin: Point;
  rotationDeg: number;
  lightFill: string;
  darkFill: string;
  stroke: string;
}): {
  topFace: Point[];
  sideFaces: Array<{ points: Point[]; fill: string; stroke: string }>;
  depth: number;
} {
  const { x0, y0, x1, y1, zBottom, zTop, origin, rotationDeg, lightFill, darkFill, stroke } = params;
  // Clockwise corners in standard screen Y-down coordinates: NW -> NE -> SE -> SW
  const cornersWorld: Point[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  const cornersRot = cornersWorld.map((c) => rotateAroundOrigin(c.x, c.y, origin, rotationDeg));
  const topFace = cornersRot.map((c) => projectRotated(c.rx, c.ry, zTop));
  const botFace = cornersRot.map((c) => projectRotated(c.rx, c.ry, zBottom));

  const sideFaces: Array<{ points: Point[]; fill: string; stroke: string; order: number }> = [];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const a = cornersRot[i];
    const b = cornersRot[j];
    // For clockwise polygon in Y-down space, outward normal of edge (a -> b) is (dy, -dx)
    const edx = b.rx - a.rx;
    const edy = b.ry - a.ry;
    const len = Math.hypot(edx, edy) || 1;
    const nx = edy / len;
    const ny = -edx / len;
    // Camera looks from (+1, +1) direction in rotated space -> front-facing iff nx + ny > 0
    if (nx + ny > 0.02) {
      // Sunlit side faces more toward +X vs +Y
      const isSunlit = nx > ny;
      sideFaces.push({
        points: [topFace[i], topFace[j], botFace[j], botFace[i]],
        fill: isSunlit ? lightFill : darkFill,
        stroke,
        order: (a.rx + a.ry + b.rx + b.ry) / 2,
      });
    }
  }
  sideFaces.sort((a, b) => a.order - b.order);

  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const centerRot = rotateAroundOrigin(cx, cy, origin, rotationDeg);

  return {
    topFace,
    sideFaces: sideFaces.map(({ points, fill, stroke: st }) => ({ points, fill, stroke: st })),
    depth: centerRot.rx + centerRot.ry + zBottom * 0.01,
  };
}

/**
 * Architecturally realistic 3D proportions (25px ≈ 1m):
 * - Wall Jack (RJ45 outlet box): compact ~12cm wall-mounted faceplate (halfW=2.6, height=4.2) at baseboard height
 * - Rack: full-height 42U cabinet
 * - Switch / Fiber ODF: compact rack/wall mounted hardware units
 */
const EQUIPMENT_ISO_THEME: Record<
  NetworkElement['type'],
  {
    topFill: string;
    leftFill: string;
    rightFill: string;
    stroke: string;
    halfW: number;
    halfD: number;
    height: number;
    zLift: number;
    zOffsetRatio?: number;
  }
> = {
  rack: {
    topFill: '#334155',
    leftFill: '#1e293b',
    rightFill: '#0f172a',
    stroke: '#020617',
    halfW: 10.5,
    halfD: 9.5,
    height: 36,
    zLift: 1,
  },
  switch: {
    topFill: '#475569',
    leftFill: '#1e293b',
    rightFill: '#0f172a',
    stroke: '#020617',
    halfW: 10.5,
    halfD: 6.2,
    height: 6.0,
    zLift: 13,
  },
  server: {
    topFill: '#64748b',
    leftFill: '#334155',
    rightFill: '#1e293b',
    stroke: '#020617',
    halfW: 10.0,
    halfD: 11.5,
    height: 11.5,
    zLift: 4,
  },
  fiber: {
    topFill: '#fbbf24',
    leftFill: '#d97706',
    rightFill: '#b45309',
    stroke: '#78350f',
    halfW: 6.8,
    halfD: 5.2,
    height: 14,
    zLift: 10,
  },
  wifiAp: {
    topFill: '#60a5fa',
    leftFill: '#2563eb',
    rightFill: '#1d4ed8',
    stroke: '#1e3a8a',
    halfW: 4.8,
    halfD: 4.8,
    height: 2.6,
    zLift: 2,
    zOffsetRatio: 0.78,
  },
  wallJack: {
    topFill: '#ecfdf5',
    leftFill: '#10b981',
    rightFill: '#047857',
    stroke: '#064e3b',
    halfW: 2.6,
    halfD: 2.0,
    height: 4.2,
    zLift: 5,
  },
  computer: {
    topFill: '#2dd4bf',
    leftFill: '#0d9488',
    rightFill: '#0f766e',
    stroke: '#134e4a',
    halfW: 5.5,
    halfD: 4.5,
    height: 8.5,
    zLift: 10,
  },
  printer: {
    topFill: '#fdba74',
    leftFill: '#ea580c',
    rightFill: '#c2410c',
    stroke: '#7c2d12',
    halfW: 6.0,
    halfD: 5.0,
    height: 7.5,
    zLift: 9,
  },
};

function bilerpIsoQuad(quad: Point[], u: number, v: number): Point {
  const [tl, tr, br, bl] = quad;
  const topX = tl.x + (tr.x - tl.x) * u;
  const topY = tl.y + (tr.y - tl.y) * u;
  const botX = bl.x + (br.x - bl.x) * u;
  const botY = bl.y + (br.y - bl.y) * u;
  return {
    x: Number((topX + (botX - topX) * v).toFixed(2)),
    y: Number((topY + (botY - topY) * v).toFixed(2)),
  };
}

function projectSubQuad(quad: Point[], u0: number, v0: number, u1: number, v1: number): Point[] {
  return [
    bilerpIsoQuad(quad, u0, v0),
    bilerpIsoQuad(quad, u1, v0),
    bilerpIsoQuad(quad, u1, v1),
    bilerpIsoQuad(quad, u0, v1),
  ];
}

function resolveIsoRackBoxDimensions(
  rack: NetworkElement,
  wallHeight: number,
  mountedList: readonly NetworkElement[]
): {
  mountType: RackMountType;
  zLift: number;
  halfW: number;
  halfD: number;
  height: number;
} {
  const mountType = resolveRackMountType(rack);
  const unitWeight = mountedList.reduce(
    (acc, dev) =>
      acc + (dev.type === 'server' ? Math.max(1.4, (dev.serverUnits ?? 2) * 0.72) : 1),
    0
  );
  if (mountType === 'wall_mounted') {
    return {
      mountType,
      zLift: Math.max(12, Math.round(wallHeight * 0.44)),
      halfW: 9.2,
      halfD: 6.4,
      height: Math.max(19, Math.min(28, 15 + unitWeight * 4.0)),
    };
  }
  const baseH = (rack.rackUnits ?? 24) >= 42 ? 40 : 34;
  return {
    mountType,
    zLift: 0,
    halfW: 11.2,
    halfD: 10.6,
    height: Math.max(baseH, 20 + unitWeight * 5.2),
  };
}

function buildHardwareIsoFaceDetails(
  effectiveKind: NetworkElement['type'],
  sideFaces: Array<{ points: Point[]; fill: string }>,
  topFace: Point[],
  rackMountType?: RackMountType
): {
  detailPolygons: Array<{ points: Point[]; fill: string; stroke?: string; opacity?: number }>;
  detailDots: Array<{ x: number; y: number; r: number; fill: string }>;
} {
  const detailPolygons: Array<{ points: Point[]; fill: string; stroke?: string; opacity?: number }> = [];
  const detailDots: Array<{ x: number; y: number; r: number; fill: string }> = [];
  if (sideFaces.length === 0 || topFace.length < 4) {
    return { detailPolygons, detailDots };
  }

  // Pick the widest visible front face for the realistic faceplate
  const frontFace = [...sideFaces].sort(
    (a, b) =>
      Math.hypot(b.points[1].x - b.points[0].x, b.points[1].y - b.points[0].y) -
      Math.hypot(a.points[1].x - a.points[0].x, a.points[1].y - a.points[0].y)
  )[0].points;

  if (effectiveKind === 'rack') {
    const isWallMount = rackMountType === 'wall_mounted';
    // Top roof cooling louver plate
    detailPolygons.push({
      points: projectSubQuad(topFace, 0.16, 0.18, 0.84, 0.82),
      fill: '#1e293b',
      stroke: '#475569',
    });
    if (isWallMount) {
      // Rear steel wall-mounting bracket flanges visible along upper/rear rim
      detailPolygons.push({
        points: projectSubQuad(topFace, 0.04, 0.02, 0.96, 0.13),
        fill: '#94a3b8',
        stroke: '#334155',
      });
      // Compact smoked glass wall-cabinet door
      detailPolygons.push({
        points: projectSubQuad(frontFace, 0.1, 0.1, 0.9, 0.9),
        fill: '#020617',
        stroke: '#64748b',
      });
      // Wall-mount interior rails + PDU strip
      const wallSlots = [
        { v0: 0.18, v1: 0.34, fill: '#1e293b', led: '#38bdf8' },
        { v0: 0.42, v1: 0.58, fill: '#334155', led: '#22c55e' },
        { v0: 0.68, v1: 0.82, fill: '#0f172a', led: '#f59e0b' }, // AC PDU bar
      ];
      for (const u of wallSlots) {
        detailPolygons.push({
          points: projectSubQuad(frontFace, 0.16, u.v0, 0.84, u.v1),
          fill: u.fill,
          stroke: '#64748b',
        });
        const ledPt = bilerpIsoQuad(frontFace, 0.78, (u.v0 + u.v1) / 2);
        detailDots.push({ x: ledPt.x, y: ledPt.y, r: 0.9, fill: u.led });
      }
    } else {
      // Floor-standing cabinet enclosure: dark heavy steel base plinth & leveling feet
      detailPolygons.push({
        points: projectSubQuad(frontFace, 0.03, 0.91, 0.97, 0.99),
        fill: '#020617',
        stroke: '#334155',
      });
      // Smoked glass recessed full-height cabinet door frame
      detailPolygons.push({
        points: projectSubQuad(frontFace, 0.09, 0.06, 0.91, 0.89),
        fill: '#020617',
        stroke: '#475569',
      });
      // Mounted U-units inside the floor cabinet (switches, servers & bottom UPS/PDU)
      const rackUnits = [
        { v0: 0.11, v1: 0.2, fill: '#1e293b', led: '#38bdf8' }, // 1U Fiber ODF
        { v0: 0.23, v1: 0.33, fill: '#334155', led: '#22c55e' }, // 1U Core Switch
        { v0: 0.36, v1: 0.42, fill: '#0f172a', led: '' },        // Cable Manager
        { v0: 0.46, v1: 0.64, fill: '#1e293b', led: '#38bdf8' }, // 2U Rack Server
        { v0: 0.68, v1: 0.86, fill: '#111827', led: '#f59e0b' }, // Bottom UPS + PDU
      ];
      for (const u of rackUnits) {
        detailPolygons.push({
          points: projectSubQuad(frontFace, 0.15, u.v0, 0.85, u.v1),
          fill: u.fill,
          stroke: '#64748b',
        });
        if (u.led) {
          const ledPt = bilerpIsoQuad(frontFace, 0.78, (u.v0 + u.v1) / 2);
          detailDots.push({ x: ledPt.x, y: ledPt.y, r: 0.95, fill: u.led });
          const ledPt2 = bilerpIsoQuad(frontFace, 0.68, (u.v0 + u.v1) / 2);
          detailDots.push({ x: ledPt2.x, y: ledPt2.y, r: 0.8, fill: '#22c55e' });
        }
      }
      // Chrome vertical cabinet door handle
      detailPolygons.push({
        points: projectSubQuad(frontFace, 0.86, 0.38, 0.91, 0.6),
        fill: '#cbd5e1',
      });
    }
  } else if (effectiveKind === 'switch') {
    // Top subtle vent strip
    detailPolygons.push({
      points: projectSubQuad(topFace, 0.12, 0.22, 0.88, 0.78),
      fill: '#334155',
      stroke: '#64748b',
    });
    // Recessed dark front port bezel
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.06, 0.18, 0.94, 0.86),
      fill: '#020617',
      stroke: '#64748b',
    });
    // RJ45 port blocks + SFP uplink bay
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.18, 0.3, 0.72, 0.76),
      fill: '#1e293b',
      stroke: '#475569',
    });
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.76, 0.26, 0.91, 0.78),
      fill: '#475569',
      stroke: '#94a3b8',
    });
    // Glowing port & system LEDs
    [0.11, 0.26, 0.38, 0.5, 0.62, 0.83].forEach((u, idx) => {
      const pt = bilerpIsoQuad(frontFace, u, 0.52);
      detailDots.push({
        x: pt.x,
        y: pt.y,
        r: idx === 0 ? 0.95 : 0.7,
        fill: idx === 5 ? '#38bdf8' : idx % 2 === 0 ? '#22c55e' : '#f59e0b',
      });
    });
  } else if (effectiveKind === 'server') {
    // Brushed top metallic lid seam
    detailPolygons.push({
      points: projectSubQuad(topFace, 0.08, 0.12, 0.92, 0.88),
      fill: '#475569',
      stroke: '#94a3b8',
    });
    // Recessed dark drive bay bezel
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.06, 0.14, 0.94, 0.88),
      fill: '#020617',
      stroke: '#64748b',
    });
    // 4×2 Hot-swap drive sled blocks
    [0.1, 0.26, 0.42, 0.58].forEach((u, col) => {
      detailPolygons.push({
        points: projectSubQuad(frontFace, u, 0.2, u + 0.13, 0.5),
        fill: '#1e293b',
        stroke: '#64748b',
      });
      detailPolygons.push({
        points: projectSubQuad(frontFace, u, 0.55, u + 0.13, 0.83),
        fill: '#1e293b',
        stroke: '#64748b',
      });
      const ledTop = bilerpIsoQuad(frontFace, u + 0.09, 0.35);
      detailDots.push({ x: ledTop.x, y: ledTop.y, r: 0.72, fill: col % 2 === 0 ? '#22c55e' : '#38bdf8' });
    });
    // Right backlit blue diagnostic LCD + emerald power button
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.74, 0.22, 0.91, 0.48),
      fill: '#0284c7',
      stroke: '#38bdf8',
    });
    const pwrPt = bilerpIsoQuad(frontFace, 0.82, 0.7);
    detailDots.push({ x: pwrPt.x, y: pwrPt.y, r: 1.0, fill: '#22c55e' });
  } else if (effectiveKind === 'fiber') {
    // Fiber ODF front coupler bar with SC/LC blue & yellow ports
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.08, 0.18, 0.92, 0.82),
      fill: '#0f172a',
      stroke: '#fbbf24',
    });
    [0.18, 0.34, 0.5, 0.66, 0.82].forEach((u, idx) => {
      const pt = bilerpIsoQuad(frontFace, u, 0.5);
      detailDots.push({ x: pt.x, y: pt.y, r: 0.85, fill: idx < 3 ? '#38bdf8' : '#facc15' });
    });
  } else if (effectiveKind === 'computer') {
    // Realistic monitor display screen on front face + power indicator
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.1, 0.14, 0.9, 0.76),
      fill: '#0f172a',
      stroke: '#38bdf8',
    });
    const pwrPt = bilerpIsoQuad(frontFace, 0.82, 0.86);
    detailDots.push({ x: pwrPt.x, y: pwrPt.y, r: 0.65, fill: '#22c55e' });
  } else if (effectiveKind === 'printer') {
    // Paper output tray + status indicator
    detailPolygons.push({
      points: projectSubQuad(topFace, 0.18, 0.2, 0.82, 0.78),
      fill: '#ffffff',
      stroke: '#94a3b8',
    });
    detailPolygons.push({
      points: projectSubQuad(frontFace, 0.14, 0.54, 0.86, 0.84),
      fill: '#f8fafc',
      stroke: '#94a3b8',
    });
    const ledPt = bilerpIsoQuad(frontFace, 0.82, 0.3);
    detailDots.push({ x: ledPt.x, y: ledPt.y, r: 0.75, fill: '#22c55e' });
  } else if (effectiveKind === 'wifiAp') {
    // Enterprise ceiling AP status ring LED on top face
    const centerPt = bilerpIsoQuad(topFace, 0.5, 0.5);
    detailDots.push({ x: centerPt.x, y: centerPt.y, r: 1.1, fill: '#38bdf8' });
  }

  return { detailPolygons, detailDots };
}

function getEquipmentAttachZ(el: NetworkElement | undefined, wallHeight: number): number {
  if (!el) return 6;
  const theme = EQUIPMENT_ISO_THEME[el.type];
  const baseLift = theme.zOffsetRatio ? Math.round(wallHeight * theme.zOffsetRatio) : theme.zLift;
  return baseLift + theme.height;
}

const SERVER_ROOM_NAME_REGEX = /سيرفر|خادم|خوادم|شبك|اتصالات|داتا|mdf|idf|server|rack|data/i;
const WC_ROOM_NAME_REGEX = /حمام|حمامات|دورة\s*مياه|دورات\s*مياه|مغاسل|w\.?c|toilet|restroom|bath/i;
const EXECUTIVE_WOOD_ROOM_REGEX = /مدير|اجتماعات|قاعة|مسرح|مجلس|vip|executive|conference|hall/i;
const STONE_LOBBY_ROOM_REGEX = /ممر|مدخل|صالة|استقبال|بهو|لوبي|corridor|lobby|entrance/i;

function resolveRoomFloorMaterial(room: FloorRoom): {
  kind: IsoFloorMaterialKind;
  fill: string;
  stroke: string;
  tileStroke: string;
  tileOpacity: number;
  pitchPx: number;
  parquetOnlyX?: boolean;
} {
  if (room.zoneKind === 'restroom' || WC_ROOM_NAME_REGEX.test(room.name)) {
    return {
      kind: 'restroom_ceramic',
      fill: '#ecfeff',
      stroke: '#0891b2',
      tileStroke: '#a5f3fc',
      tileOpacity: 0.9,
      pitchPx: 14,
    };
  }
  if (SERVER_ROOM_NAME_REGEX.test(room.name)) {
    return {
      kind: 'raised_server',
      fill: '#e6effa',
      stroke: '#2563eb',
      tileStroke: '#93c5fd',
      tileOpacity: 0.72,
      pitchPx: 18,
    };
  }
  if (
    room.zoneKind === 'corridor' ||
    room.zoneKind === 'lobby' ||
    room.zoneKind === 'space' ||
    STONE_LOBBY_ROOM_REGEX.test(room.name)
  ) {
    return {
      kind: 'corridor_stone',
      fill: '#eef2f6',
      stroke: '#94a3b8',
      tileStroke: '#cbd5e1',
      tileOpacity: 0.78,
      pitchPx: 30,
    };
  }
  if (EXECUTIVE_WOOD_ROOM_REGEX.test(room.name)) {
    return {
      kind: 'wood_parquet',
      fill: '#f6ecde',
      stroke: '#a17b54',
      tileStroke: '#dec9ae',
      tileOpacity: 0.85,
      pitchPx: 13,
      parquetOnlyX: true,
    };
  }
  return {
    kind: 'office_tile',
    fill: '#faf7f2',
    stroke: '#64748b',
    tileStroke: '#e6dfd4',
    tileOpacity: 0.86,
    pitchPx: 26,
  };
}

function clipAxisLineToPolygon(
  poly: readonly Point[],
  axis: 'x' | 'y',
  coord: number
): Array<[Point, Point]> {
  const crossings: number[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (axis === 'x') {
      if ((a.x <= coord && b.x > coord) || (b.x <= coord && a.x > coord)) {
        const t = (coord - a.x) / (b.x - a.x);
        crossings.push(a.y + t * (b.y - a.y));
      }
    } else {
      if ((a.y <= coord && b.y > coord) || (b.y <= coord && a.y > coord)) {
        const t = (coord - a.y) / (b.y - a.y);
        crossings.push(a.x + t * (b.x - a.x));
      }
    }
  }
  crossings.sort((m, n) => m - n);
  const segs: Array<[Point, Point]> = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const c0 = crossings[i];
    const c1 = crossings[i + 1];
    if (c1 - c0 < 4) continue;
    if (axis === 'x') {
      segs.push([{ x: coord, y: c0 }, { x: coord, y: c1 }]);
    } else {
      segs.push([{ x: c0, y: coord }, { x: c1, y: coord }]);
    }
  }
  return segs;
}

function buildIsoRoomFloorTileLines(params: {
  room: FloorRoom;
  outline: readonly Point[];
  roomBaseZ: number;
  origin: Point;
  rotationDeg: number;
  pitchPx: number;
  stroke: string;
  opacity: number;
  parquetOnlyX?: boolean;
}): IsoFloorTileLine[] {
  const { outline, roomBaseZ, origin, rotationDeg, stroke, opacity, parquetOnlyX } = params;
  if (outline.length < 3) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of outline) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX < 18 || spanY < 18) return [];

  const maxLinesPerAxis = 16;
  const stepX = Math.max(params.pitchPx, spanX / maxLinesPerAxis);
  const stepY = Math.max(params.pitchPx, spanY / maxLinesPerAxis);
  const tileZ = roomBaseZ + 0.15;
  const lines: IsoFloorTileLine[] = [];

  for (let x = minX + stepX; x < maxX - 2; x += stepX) {
    const segs = clipAxisLineToPolygon(outline, 'x', x);
    for (const [p0, p1] of segs) {
      lines.push({
        points: [
          projectIsoPoint(p0.x, p0.y, tileZ, origin, rotationDeg),
          projectIsoPoint(p1.x, p1.y, tileZ, origin, rotationDeg),
        ],
        stroke,
        opacity,
      });
    }
  }

  if (!parquetOnlyX) {
    for (let y = minY + stepY; y < maxY - 2; y += stepY) {
      const segs = clipAxisLineToPolygon(outline, 'y', y);
      for (const [p0, p1] of segs) {
        lines.push({
          points: [
            projectIsoPoint(p0.x, p0.y, tileZ, origin, rotationDeg),
            projectIsoPoint(p1.x, p1.y, tileZ, origin, rotationDeg),
          ],
          stroke,
          opacity,
        });
      }
    }
  }

  return lines;
}

interface WallOpeningCutout {
  t0: number;
  t1: number;
  zBot: number;
  zTop: number;
  isDoor: boolean;
}

function collectWallSegmentOpenings(
  pA: Point,
  pB: Point,
  effectiveWallH: number,
  openings: ReadonlyArray<{ x: number; y: number; width: number; isDoor: boolean; level: number }>,
  roomLevel: number
): WallOpeningCutout[] {
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const len = Math.hypot(dx, dy);
  if (len < 16 || effectiveWallH < 12) return [];
  const lenSq = len * len;
  const raw: WallOpeningCutout[] = [];

  for (const op of openings) {
    if (op.level !== roomLevel) continue;
    const t = ((op.x - pA.x) * dx + (op.y - pA.y) * dy) / lenSq;
    if (t < 0.02 || t > 0.98) continue;
    const projX = pA.x + dx * t;
    const projY = pA.y + dy * t;
    const dist = Math.hypot(op.x - projX, op.y - projY);
    if (dist > 11) continue;
    const halfSpanT = Math.min(0.45, Math.max(10, op.width * 0.5) / len);
    const t0 = Math.max(0.02, t - halfSpanT);
    const t1 = Math.min(0.98, t + halfSpanT);
    if (t1 - t0 < 0.04) continue;
    raw.push({
      t0,
      t1,
      zBot: op.isDoor ? 0 : Math.max(6, Math.round(effectiveWallH * 0.28)),
      zTop: op.isDoor
        ? Math.max(18, Math.round(effectiveWallH * 0.8))
        : Math.max(16, Math.round(effectiveWallH * 0.85)),
      isDoor: op.isDoor,
    });
  }

  if (raw.length <= 1) return raw;
  raw.sort((a, b) => a.t0 - b.t0);
  const merged: WallOpeningCutout[] = [raw[0]];
  for (let i = 1; i < raw.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = raw[i];
    if (curr.t0 <= prev.t1 + 0.01 && curr.isDoor === prev.isDoor) {
      prev.t1 = Math.max(prev.t1, curr.t1);
    } else if (curr.t0 > prev.t1) {
      merged.push(curr);
    }
  }
  return merged;
}

function isFiberCableType(cableType: CableLink['cableType']): boolean {
  return (
    cableType !== 'Cat5' &&
    cableType !== 'Cat5e' &&
    cableType !== 'Cat6' &&
    cableType !== 'Cat6A' &&
    cableType !== 'Cat7' &&
    cableType !== 'Cat7A' &&
    cableType !== 'Cat8' &&
    cableType !== 'Cat8_2'
  );
}

interface WallProjectionResult {
  point: Point;
  edgeIndex: number;
  edgeT: number;
  dist: number;
}

function getInsetRoomWallPolygon(room: FloorRoom, insetPx: number): Point[] {
  const base =
    room.outlinePoints && room.outlinePoints.length >= 3
      ? room.outlinePoints.map((p) => ({ x: room.x + p.x, y: room.y + p.y }))
      : [
          { x: room.x, y: room.y },
          { x: room.x + room.width, y: room.y },
          { x: room.x + room.width, y: room.y + room.height },
          { x: room.x, y: room.y + room.height },
        ];
  if (insetPx <= 0 || room.width < insetPx * 3 || room.height < insetPx * 3) return base;
  if (!room.outlinePoints || room.outlinePoints.length < 3) {
    return [
      { x: room.x + insetPx, y: room.y + insetPx },
      { x: room.x + room.width - insetPx, y: room.y + insetPx },
      { x: room.x + room.width - insetPx, y: room.y + room.height - insetPx },
      { x: room.x + insetPx, y: room.y + room.height - insetPx },
    ];
  }
  // Gently pull polygon vertices inward toward centroid so trunking stays on the interior wall surface
  const cx = base.reduce((acc, p) => acc + p.x, 0) / base.length;
  const cy = base.reduce((acc, p) => acc + p.y, 0) / base.length;
  return base.map((p) => {
    const vx = cx - p.x;
    const vy = cy - p.y;
    const len = Math.hypot(vx, vy) || 1;
    const shift = Math.min(insetPx, len * 0.25);
    return { x: p.x + (vx / len) * shift, y: p.y + (vy / len) * shift };
  });
}

function projectPointOntoRoomPolygon(
  pt: Point,
  poly: readonly Point[]
): WallProjectionResult {
  let best: WallProjectionResult = { point: pt, edgeIndex: 0, edgeT: 0, dist: Infinity };
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const dist = Math.hypot(pt.x - px, pt.y - py);
    if (dist < best.dist) {
      best = { point: { x: px, y: py }, edgeIndex: i, edgeT: t, dist };
    }
  }
  return best;
}

function polylineLength(pts: readonly Point[]): number {
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i += 1) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return total;
}

function dedupeSequentialPoints(pts: readonly Point[], eps = 1.2): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > eps) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Traces the shortest path strictly along a room's interior perimeter walls between two wall projections.
 */
function traceShortestRoomWallPath(
  poly: readonly Point[],
  start: WallProjectionResult,
  end: WallProjectionResult
): Point[] {
  const n = poly.length;
  if (n < 3) return [start.point, end.point];
  if (start.edgeIndex === end.edgeIndex) {
    return dedupeSequentialPoints([start.point, end.point]);
  }

  // Forward (CW) walk along polygon edges
  const fwd: Point[] = [start.point];
  let idx = (start.edgeIndex + 1) % n;
  for (let guard = 0; guard < n; guard += 1) {
    fwd.push(poly[idx]);
    if (idx === end.edgeIndex) break;
    idx = (idx + 1) % n;
  }
  fwd.push(end.point);

  // Backward (CCW) walk along polygon edges
  const bwd: Point[] = [start.point];
  idx = start.edgeIndex;
  for (let guard = 0; guard < n; guard += 1) {
    bwd.push(poly[idx]);
    const prevEdge = (idx - 1 + n) % n;
    if (prevEdge === end.edgeIndex) break;
    idx = prevEdge;
  }
  bwd.push(end.point);

  const cleanFwd = dedupeSequentialPoints(fwd);
  const cleanBwd = dedupeSequentialPoints(bwd);
  return polylineLength(cleanFwd) <= polylineLength(cleanBwd) ? cleanFwd : cleanBwd;
}

function findShiftedRoomForPoint(
  pt: Point,
  shiftedRooms: readonly FloorRoom[],
  preferredRoomId?: string
): FloorRoom | null {
  const within = (r: FloorRoom, margin: number) =>
    pt.x >= r.x - margin &&
    pt.x <= r.x + r.width + margin &&
    pt.y >= r.y - margin &&
    pt.y <= r.y + r.height + margin;

  if (preferredRoomId) {
    const pref = shiftedRooms.find((r) => r.id === preferredRoomId);
    if (pref && pref.zoneKind !== 'corridor' && within(pref, 18)) return pref;
  }
  // Prefer concrete rooms (with walls!) over wall-less corridors
  const candidates = shiftedRooms.filter((r) => r.zoneKind !== 'corridor' && within(r, 12));
  if (candidates.length > 0) {
    candidates.sort((a, b) => a.width * a.height - b.width * b.height);
    return candidates[0];
  }
  return null;
}

export interface WallRoutedWorldPath {
  points: Point[];
  /** Indices of consecutive segments `[i, i+1]` that ride directly along an architectural wall */
  wallSegmentIndices: number[];
  /** True when the cable actually traced room perimeter walls */
  routedOnRoomWalls: boolean;
}

/**
 * Routes cables realistically along the interior perimeter walls of rooms (ترنك جداري واقعي)
 * instead of cutting diagonally across the open middle of a room:
 * - Same-room cable: projects both endpoints onto the room's interior walls and traces the
 *   shortest wall perimeter path around room corners.
 * - Cross-room direct cable: exits source room along its perimeter wall, routes orthogonally,
 *   and enters target room along its perimeter wall directly to the target wall outlet/device.
 * - Explicit user waypoints: preserves user path while snapping near-wall points flush onto walls.
 */
function buildWallHuggingWorldPath(
  pts: Point[],
  shiftedRooms: readonly FloorRoom[],
  sourceRoomId?: string,
  targetRoomId?: string
): WallRoutedWorldPath {
  if (pts.length < 2) {
    return { points: pts, wallSegmentIndices: [], routedOnRoomWalls: false };
  }
  const a = pts[0];
  const b = pts[pts.length - 1];
  const wallInset = 2.0;

  const srcRoom = findShiftedRoomForPoint(a, shiftedRooms, sourceRoomId);
  const dstRoom = findShiftedRoomForPoint(b, shiftedRooms, targetRoomId);

  // Case 1: Both endpoints inside the SAME walled room (and direct or purely intra-room waypoints)
  if (
    srcRoom &&
    dstRoom &&
    srcRoom.id === dstRoom.id &&
    (pts.length === 2 ||
      pts.every(
        (p) =>
          p.x >= srcRoom.x - 16 &&
          p.x <= srcRoom.x + srcRoom.width + 16 &&
          p.y >= srcRoom.y - 16 &&
          p.y <= srcRoom.y + srcRoom.height + 16
      ))
  ) {
    const poly = getInsetRoomWallPolygon(srcRoom, wallInset);
    const wA = projectPointOntoRoomPolygon(a, poly);
    const wB = projectPointOntoRoomPolygon(b, poly);
    const wallRun = traceShortestRoomWallPath(poly, wA, wB);

    const assembled: Point[] = [];
    const wallSegIdxs: number[] = [];
    if (wA.dist > 5) {
      assembled.push(a);
    }
    const wallStartIdx = assembled.length;
    for (const wp of wallRun) {
      const last = assembled[assembled.length - 1];
      if (!last || Math.hypot(wp.x - last.x, wp.y - last.y) > 1.0) {
        assembled.push(wp);
      }
    }
    const wallEndIdx = assembled.length - 1;
    for (let i = wallStartIdx; i < wallEndIdx; i += 1) {
      wallSegIdxs.push(i);
    }
    if (wB.dist > 5) {
      const last = assembled[assembled.length - 1];
      if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 1.0) {
        assembled.push(b);
      }
    }
    return {
      points: assembled.length >= 2 ? assembled : pts,
      wallSegmentIndices: wallSegIdxs,
      routedOnRoomWalls: wallSegIdxs.length > 0,
    };
  }

  // Case 2: Direct 2-point cable across different rooms or from corridor into a room
  if (pts.length === 2) {
    const assembled: Point[] = [];
    const wallSegIdxs: number[] = [];
    const pushSeg = (segPts: readonly Point[], isWall: boolean) => {
      for (const pt of segPts) {
        const last = assembled[assembled.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 1.2) {
          const prevIdx = assembled.length - 1;
          assembled.push(pt);
          if (isWall && prevIdx >= 0) {
            wallSegIdxs.push(prevIdx);
          }
        }
      }
    };

    let midStart = a;
    if (srcRoom) {
      const polyA = getInsetRoomWallPolygon(srcRoom, wallInset);
      const wA = projectPointOntoRoomPolygon(a, polyA);
      const exitA = projectPointOntoRoomPolygon(b, polyA);
      const runA = traceShortestRoomWallPath(polyA, wA, exitA);
      if (wA.dist > 5) pushSeg([a], false);
      pushSeg(runA, true);
      midStart = exitA.point;
    } else {
      pushSeg([a], false);
    }

    let midEnd = b;
    let dstWallRun: Point[] = [];
    let dstNeedsEndStub = false;
    if (dstRoom) {
      const polyB = getInsetRoomWallPolygon(dstRoom, wallInset);
      const entryB = projectPointOntoRoomPolygon(midStart, polyB);
      const wB = projectPointOntoRoomPolygon(b, polyB);
      dstWallRun = traceShortestRoomWallPath(polyB, entryB, wB);
      midEnd = entryB.point;
      dstNeedsEndStub = wB.dist > 5;
    }

    // Orthogonal bridge between rooms (hugs closest room wall alignment)
    const bridgeDx = Math.abs(midEnd.x - midStart.x);
    const bridgeDy = Math.abs(midEnd.y - midStart.y);
    if (bridgeDx >= 6 && bridgeDy >= 6) {
      const cand1: Point = { x: midStart.x, y: midEnd.y };
      const cand2: Point = { x: midEnd.x, y: midStart.y };
      const minWallDist = (pt: Point): number => {
        let best = Infinity;
        for (const r of shiftedRooms) {
          best = Math.min(
            best,
            Math.abs(pt.x - r.x),
            Math.abs(pt.x - (r.x + r.width)),
            Math.abs(pt.y - r.y),
            Math.abs(pt.y - (r.y + r.height))
          );
        }
        return best;
      };
      const bend = minWallDist(cand1) <= minWallDist(cand2) ? cand1 : cand2;
      pushSeg([bend, midEnd], true);
    } else if (Math.hypot(midEnd.x - midStart.x, midEnd.y - midStart.y) > 2) {
      pushSeg([midEnd], true);
    }

    if (dstWallRun.length > 0) {
      pushSeg(dstWallRun, true);
      if (dstNeedsEndStub) pushSeg([b], false);
    } else if (!dstRoom) {
      pushSeg([b], false);
    }

    return {
      points: assembled.length >= 2 ? assembled : pts,
      wallSegmentIndices: wallSegIdxs,
      routedOnRoomWalls: wallSegIdxs.length > 0,
    };
  }

  // Case 3: Multi-waypoint user-drawn cable — preserve user waypoints while snapping near-wall vertices flush onto walls
  const snappedPts = pts.map((p, idx) => {
    const room = findShiftedRoomForPoint(
      p,
      shiftedRooms,
      idx === 0 ? sourceRoomId : idx === pts.length - 1 ? targetRoomId : undefined
    );
    if (!room) return p;
    const poly = getInsetRoomWallPolygon(room, wallInset);
    const proj = projectPointOntoRoomPolygon(p, poly);
    return proj.dist <= 16 ? proj.point : p;
  });
  const wallSegIdxs: number[] = [];
  for (let i = 0; i + 1 < snappedPts.length; i += 1) {
    wallSegIdxs.push(i);
  }
  return {
    points: dedupeSequentialPoints(snappedPts, 0.8),
    wallSegmentIndices: wallSegIdxs,
    routedOnRoomWalls: true,
  };
}

function buildFloorLayersForBuilding(params: {
  sortedFloors: readonly SiteFloorPlan[];
  allSites: readonly SiteFloorPlan[];
  origin: Point;
  worldOffset: Point;
  rotationDeg: number;
  wallHeight: number;
  floorSpacing: number;
  slabThickness: number;
  cableRoutingMode: IsoCableRoutingMode;
  wallMaterial: IsoWallMaterialTheme;
  includePt: (p: Point) => void;
}): {
  floors: IsoFloorLayer[];
  crossFloorCables: IsoCableGeometry[];
  envWorld: { minX: number; minY: number; maxX: number; maxY: number };
} {
  const {
    sortedFloors,
    allSites,
    origin,
    worldOffset,
    rotationDeg,
    wallHeight,
    floorSpacing,
    slabThickness,
    cableRoutingMode,
    wallMaterial,
    includePt,
  } = params;
  const wallTheme = ISO_WALL_MATERIAL_THEMES[wallMaterial] ?? ISO_WALL_MATERIAL_THEMES.modern_gypsum;

  // Derive exact built-only 3D slab footprint for the building so the 2.5D concrete floor slab
  // NEVER protrudes outside built rooms into empty space, while multi-story floors stay pinned floor-over-floor!
  const hasAnyBuiltRooms = sortedFloors.some((fl) => fl.rooms.length > 0);
  const sharedBuiltFootprint: BuildingFootprint | null = (() => {
    if (!hasAnyBuiltRooms) return null;
    if (sortedFloors.length === 1) {
      return computeBuiltOnlyFootprint(sortedFloors[0]);
    }
    // Multi-story building: union main-building rooms/structure across all stories so every story
    // stacks strictly floor-over-floor (acting as exact ceiling of the floor below) with ZERO empty excess slab!
    const combinedMainRooms: FloorRoom[] = [];
    const combinedMainSymbols: BuildingSymbol[] = [];
    const combinedWalls: SiteFloorPlan['walls'] = [];
    for (const fl of sortedFloors) {
      const exts = fl.buildingExtensions ?? [];
      for (const r of fl.rooms) {
        if (exts.length > 0 && resolveRoomExtensionWingId(r, exts, fl.buildingFootprint) !== null) {
          continue;
        }
        combinedMainRooms.push(r);
      }
      for (const sym of fl.buildingSymbols ?? []) {
        if (
          sym.symbolType === 'door_single' ||
          sym.symbolType === 'door_double' ||
          sym.symbolType === 'window'
        ) {
          continue;
        }
        if (
          exts.length > 0 &&
          resolveSymbolExtensionWingId(sym, exts, fl.buildingFootprint, fl.rooms) !== null
        ) {
          continue;
        }
        combinedMainSymbols.push(sym);
      }
      combinedWalls.push(...fl.walls);
    }
    const base = sortedFloors[0];
    return computeBuiltOnlyFootprint({
      ...base,
      rooms: combinedMainRooms,
      buildingSymbols: combinedMainSymbols,
      walls: combinedWalls,
      buildingExtensions: [],
    });
  })();

  const referenceFootprint =
    sharedBuiltFootprint ??
    sortedFloors.find((fl) => Boolean(fl.buildingFootprint))?.buildingFootprint ??
    null;

  // Compute tight structural shell bounds from actual built regions (ZERO excess empty footprint overhang!)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const fl of sortedFloors) {
    const effectiveFp = sharedBuiltFootprint ?? fl.buildingFootprint;
    if (effectiveFp) {
      minX = Math.min(minX, effectiveFp.x);
      minY = Math.min(minY, effectiveFp.y);
      maxX = Math.max(maxX, effectiveFp.x + effectiveFp.width);
      maxY = Math.max(maxY, effectiveFp.y + effectiveFp.height);
    }
    for (const r of fl.rooms) {
      // Exclude rooms strictly inside a single-story extension wing so upper stories never extrude over a 1-story annex
      const singleExts = (fl.buildingExtensions ?? []).filter((e) => isSingleStoryExtension(e));
      if (
        singleExts.length > 0 &&
        resolveRoomExtensionWingId(r, singleExts, fl.buildingFootprint) !== null
      ) {
        continue;
      }
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
    }
    for (const w of fl.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxX = Math.max(maxX, w.x1, w.x2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
  }

  // Fallback to general intrinsic bounds only if building has no footprint/rooms/walls yet
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    for (const fl of sortedFloors) {
      const b = getFloorIntrinsicBounds(fl);
      if (b) {
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = 280;
    minY = 180;
    maxX = 880;
    maxY = 540;
  }

  // Zero overhang padding: floor slabs sit flush with building perimeter walls (no protruding skirt outside the building!)
  const envMinX = minX + worldOffset.x;
  const envMinY = minY + worldOffset.y;
  const envMaxX = maxX + worldOffset.x;
  const envMaxY = maxY + worldOffset.y;

  const floorBaseZById = new Map<string, number>();
  sortedFloors.forEach((fl, idx) => {
    floorBaseZById.set(fl.id, idx * floorSpacing);
  });

  const floors: IsoFloorLayer[] = [];
  const crossFloorCables: IsoCableGeometry[] = [];
  const includePts = (pts: readonly Point[]) => pts.forEach(includePt);

  // Pin multi-floor concrete slabs strictly floor-over-floor: every story shares the exact
  // building footprint envelope so Floor 2, Floor 3, etc. stack directly aligned over Floor 1!
  const isMultiStory = sortedFloors.length > 1;
  const pinnedBaseFp = referenceFootprint;

  sortedFloors.forEach((site, floorIndex) => {
    const baseZ = floorIndex * floorSpacing;

    // 1. True Rotated 3D Concrete Floor / Ceiling Slab — strictly hugging ONLY the built structure!
    // Populated buildings always use their exact built-only polygon(s) (zero empty protruding slab),
    // stacked strictly floor-over-floor across stories; empty exterior-only buildings preserve their
    // explicit exterior/angled footprint!
    const activeFp =
      sharedBuiltFootprint ??
      (isMultiStory
        ? pinnedBaseFp ?? site.buildingFootprint
        : site.buildingFootprint ?? referenceFootprint) ??
      null;
    const fpOuterPolys =
      activeFp &&
      (sharedBuiltFootprint !== null ||
        (activeFp.outlinePolygons && activeFp.outlinePolygons.length > 0) ||
        (activeFp.outlinePoints && activeFp.outlinePoints.length >= 3))
        ? getFootprintLocalOuterPolygons(activeFp)
        : null;
    const fpHolePolys = activeFp ? getFootprintLocalHoles(activeFp) : [];
    const floorOwnBounds = (() => {
      if (activeFp) {
        return {
          x0: activeFp.x + worldOffset.x,
          y0: activeFp.y + worldOffset.y,
          x1: activeFp.x + activeFp.width + worldOffset.x,
          y1: activeFp.y + activeFp.height + worldOffset.y,
        };
      }
      if (isMultiStory) {
        return { x0: envMinX, y0: envMinY, x1: envMaxX, y1: envMaxY };
      }
      let fMinX = Infinity;
      let fMinY = Infinity;
      let fMaxX = -Infinity;
      let fMaxY = -Infinity;
      for (const r of site.rooms) {
        const singleExts = (site.buildingExtensions ?? []).filter((e) => isSingleStoryExtension(e));
        if (
          singleExts.length > 0 &&
          resolveRoomExtensionWingId(r, singleExts, site.buildingFootprint) !== null
        ) {
          continue;
        }
        fMinX = Math.min(fMinX, r.x);
        fMinY = Math.min(fMinY, r.y);
        fMaxX = Math.max(fMaxX, r.x + r.width);
        fMaxY = Math.max(fMaxY, r.y + r.height);
      }
      for (const w of site.walls) {
        fMinX = Math.min(fMinX, w.x1, w.x2);
        fMinY = Math.min(fMinY, w.y1, w.y2);
        fMaxX = Math.max(fMaxX, w.x1, w.x2);
        fMaxY = Math.max(fMaxY, w.y1, w.y2);
      }
      if (Number.isFinite(fMinX) && Number.isFinite(fMaxX)) {
        return {
          x0: fMinX + worldOffset.x,
          y0: fMinY + worldOffset.y,
          x1: fMaxX + worldOffset.x,
          y1: fMaxY + worldOffset.y,
        };
      }
      return { x0: envMinX, y0: envMinY, x1: envMaxX, y1: envMaxY };
    })();

    const projectSlabPolygon = (localPoly: readonly Point[]) => {
      const worldPoly = localPoly.map((pt) => ({
        x: (activeFp?.x ?? 0) + pt.x + worldOffset.x,
        y: (activeFp?.y ?? 0) + pt.y + worldOffset.y,
      }));
      const rotPoly = worldPoly.map((c) => rotateAroundOrigin(c.x, c.y, origin, rotationDeg));
      const topFace = rotPoly.map((c) => projectRotated(c.rx, c.ry, baseZ));
      const botFace = rotPoly.map((c) => projectRotated(c.rx, c.ry, baseZ - slabThickness));
      const sideFaces: Array<{ points: Point[]; fill: string; stroke: string; order: number }> = [];
      for (let i = 0; i < rotPoly.length; i += 1) {
        const j = (i + 1) % rotPoly.length;
        const a = rotPoly[i];
        const b = rotPoly[j];
        const isSunlit = Math.abs(b.rx - a.rx) >= Math.abs(b.ry - a.ry);
        sideFaces.push({
          points: [topFace[i], topFace[j], botFace[j], botFace[i]],
          fill: isSunlit ? '#cbd5e1' : '#94a3b8',
          stroke: '#475569',
          order: (a.rx + a.ry + b.rx + b.ry) / 2,
        });
      }
      sideFaces.sort((a, b) => a.order - b.order);
      return {
        topFace,
        sideFaces: sideFaces.map(({ points, fill, stroke }) => ({ points, fill, stroke })),
      };
    };

    const slabBox =
      activeFp && fpOuterPolys && fpOuterPolys.length > 0
        ? projectSlabPolygon(fpOuterPolys[0])
        : buildRotatedBoxFaces({
            x0: floorOwnBounds.x0,
            y0: floorOwnBounds.y0,
            x1: floorOwnBounds.x1,
            y1: floorOwnBounds.y1,
            zBottom: baseZ - slabThickness,
            zTop: baseZ,
            origin,
            rotationDeg,
            lightFill: '#cbd5e1',
            darkFill: '#94a3b8',
            stroke: '#475569',
          });
    const extraSlabs: Array<{
      slabTop: Point[];
      slabSideQuads: Array<{ points: Point[]; fill: string; stroke: string }>;
    }> = [];
    if (activeFp && fpOuterPolys && fpOuterPolys.length > 1) {
      for (let pi = 1; pi < fpOuterPolys.length; pi += 1) {
        const sub = projectSlabPolygon(fpOuterPolys[pi]);
        includePts(sub.topFace);
        sub.sideFaces.forEach((sf) => includePts(sf.points));
        extraSlabs.push({ slabTop: sub.topFace, slabSideQuads: sub.sideFaces });
      }
    }
    const slabHoles: Point[][] = [];
    if (activeFp && fpHolePolys.length > 0) {
      for (const hPoly of fpHolePolys) {
        const projH = projectSlabPolygon(hPoly);
        slabHoles.push(projH.topFace);
        projH.sideFaces.forEach((sf) => {
          includePts(sf.points);
          slabBox.sideFaces.push(sf);
        });
      }
    }
    const floorBadgePoint = projectIsoPoint(
      envMaxX + 8,
      envMinY + 8,
      baseZ + 6,
      origin,
      rotationDeg
    );
    includePts(slabBox.topFace);
    slabBox.sideFaces.forEach((sf) => includePts(sf.points));
    includePt(floorBadgePoint);

    // 1.5. Attached Single-Story Extension / Annex Wing Concrete Slabs (strictly on the floor that owns them)
    const extensionSlabs: IsoExtensionSlabGeometry[] = [];
    for (const ext of site.buildingExtensions ?? []) {
      const accent = ext.accentColor || DEFAULT_EXTENSION_ACCENT;
      const singleOnly = isSingleStoryExtension(ext);
      const ex0 = ext.x + worldOffset.x;
      const ey0 = ext.y + worldOffset.y;
      const ex1 = ext.x + ext.width + worldOffset.x;
      const ey1 = ext.y + ext.height + worldOffset.y;
      const extSlab = buildRotatedBoxFaces({
        x0: ex0,
        y0: ey0,
        x1: ex1,
        y1: ey1,
        zBottom: baseZ - slabThickness,
        zTop: baseZ,
        origin,
        rotationDeg,
        lightFill: '#99f6e4',
        darkFill: '#5eead4',
        stroke: '#0f766e',
      });
      includePts(extSlab.topFace);
      extSlab.sideFaces.forEach((sf) => includePts(sf.points));

      let roofRimPolygon: Point[] | undefined;
      if (isMultiStory && singleOnly && wallHeight > 2) {
        const roofZ = baseZ + wallHeight + 1.5;
        roofRimPolygon = [
          projectIsoPoint(ex0, ey0, roofZ, origin, rotationDeg),
          projectIsoPoint(ex1, ey0, roofZ, origin, rotationDeg),
          projectIsoPoint(ex1, ey1, roofZ, origin, rotationDeg),
          projectIsoPoint(ex0, ey1, roofZ, origin, rotationDeg),
        ];
        includePts(roofRimPolygon);
      }

      const badgeX =
        ext.attachSide === 'right'
          ? ex1 + 6
          : ext.attachSide === 'left'
          ? ex0 - 6
          : (ex0 + ex1) / 2;
      const badgeY =
        ext.attachSide === 'front'
          ? ey1 + 6
          : ext.attachSide === 'back'
          ? ey0 - 6
          : (ey0 + ey1) / 2;
      const badgePt = projectIsoPoint(badgeX, badgeY, baseZ + 6, origin, rotationDeg);
      includePt(badgePt);

      extensionSlabs.push({
        id: ext.id,
        name: ext.name,
        storiesCount: ext.storiesCount || 1,
        singleStoryOnly: singleOnly,
        accentColor: accent,
        slabTop: extSlab.topFace,
        slabSideQuads: extSlab.sideFaces,
        ...(roofRimPolygon ? { roofRimPolygon } : {}),
        badgePoint: badgePt,
        badgeText: `${ext.name} (${singleOnly ? 'دور واحد فقط' : `${ext.storiesCount} أدوار`})`,
      });
    }

    // Vertical step for partial upper-floor rooms built on top of lower rooms (appears as partial 2nd floor!)
    const upperSlabThickness = 8;
    const upperLevelStepZ = Math.max(wallHeight + upperSlabThickness, 38);

    // Pre-collect ALL integrated room doors (multiple exits + inter-room connectors) + building symbol doors/windows so walls carve REAL pass-through openings!
    const integratedRoomDoorSymbols: BuildingSymbol[] = site.rooms.flatMap((room) =>
      buildVirtualRoomDoorSymbols(room, site.pixelsPerMeter)
    );

    const floorWallOpenings = [...(site.buildingSymbols ?? []), ...integratedRoomDoorSymbols]
      .filter(
        (sym) =>
          sym.symbolType === 'door_single' ||
          sym.symbolType === 'door_double' ||
          sym.symbolType === 'window'
      )
      .map((sym) => ({
        x: sym.x + worldOffset.x,
        y: sym.y + worldOffset.y,
        width: Math.max(18, Math.max(sym.width || 32, sym.height || 18)),
        isDoor: sym.symbolType === 'door_single' || sym.symbolType === 'door_double',
        level: resolveElementRoomElevationLevel(sym, site.rooms),
      }));

    // 2. Extruded Architectural Rooms & Corridors (Realistic Floor Tile Grids + Thick Walls + Door/Window Cutouts + Baseboards)
    const rooms: IsoRoomGeometry[] = site.rooms.map((room) => {
      const outline = getRoomOutlineWorldPoints(room, worldOffset);
      const isCorridor = room.zoneKind === 'corridor';
      const isServerRoom = SERVER_ROOM_NAME_REGEX.test(room.name);
      const isWcRoom = room.zoneKind === 'restroom' || WC_ROOM_NAME_REGEX.test(room.name);
      const elevationLevel = getRoomElevationLevel(room);
      const isElevated = elevationLevel > 0;
      const roomBaseZ = baseZ + (isCorridor ? 0.5 : 1) + elevationLevel * upperLevelStepZ;
      // Corridors render strictly as a flat architectural floor walkway with ZERO raised protruding walls!
      const effectiveWallH = isCorridor ? 0 : wallHeight;
      const floorSpec = resolveRoomFloorMaterial(room);

      const floorPolygon = outline.map((pt) =>
        projectIsoPoint(pt.x, pt.y, roomBaseZ, origin, rotationDeg)
      );
      includePts(floorPolygon);

      // Perspective-projected floor tiles / wood parquet / raised floor / ceramic mosaic grid
      const floorTileLines = buildIsoRoomFloorTileLines({
        room,
        outline,
        roomBaseZ,
        origin,
        rotationDeg,
        pitchPx: floorSpec.pitchPx,
        stroke: floorSpec.tileStroke,
        opacity: floorSpec.tileOpacity,
        parquetOnlyX: floorSpec.parquetOnlyX,
      });

      // Concrete 2nd-floor slab thickness edges underneath elevated rooms so they visibly sit ON TOP of lower rooms
      let upperSlabSideQuads: IsoQuad[] | undefined;
      if (isElevated) {
        const slabSides: IsoQuad[] = [];
        const slabBotZ = roomBaseZ - upperSlabThickness;
        for (let i = 0; i < outline.length; i += 1) {
          const pA = outline[i];
          const pB = outline[(i + 1) % outline.length];
          const rA = rotateAroundOrigin(pA.x, pA.y, origin, rotationDeg);
          const rB = rotateAroundOrigin(pB.x, pB.y, origin, rotationDeg);
          const isSunlit = Math.abs(rB.rx - rA.rx) >= Math.abs(rB.ry - rA.ry);
          const quadPts = [
            projectRotated(rA.rx, rA.ry, slabBotZ),
            projectRotated(rB.rx, rB.ry, slabBotZ),
            projectRotated(rB.rx, rB.ry, roomBaseZ),
            projectRotated(rA.rx, rA.ry, roomBaseZ),
          ];
          includePts(quadPts);
          slabSides.push({
            points: quadPts,
            fill: isSunlit ? '#a5b4fc' : '#6366f1',
            stroke: '#312e81',
            strokeWidth: 1.15,
            opacity: 0.96,
            depth: (rA.rx + rA.ry + rB.rx + rB.ry) / 2,
          });
        }
        slabSides.sort((a, b) => a.depth - b.depth);
        upperSlabSideQuads = slabSides;
      }

      const wallQuads: IsoQuad[] = [];
      const wallDetailQuads: IsoQuad[] = [];
      const wallCapQuads: IsoQuad[] = [];
      if (effectiveWallH > 1) {
        const cxRoom = outline.reduce((acc, p) => acc + p.x, 0) / outline.length;
        const cyRoom = outline.reduce((acc, p) => acc + p.y, 0) / outline.length;
        const wallCapThick = 2.8;
        const baseboardH = Math.min(3.6, effectiveWallH * 0.14);

        const pushWallPanel = (
          qA: Point,
          qB: Point,
          z0: number,
          z1: number,
          fillColor: string,
          strokeColor: string,
          opacityVal: number,
          targetArr: IsoQuad[],
          sw = 0.95
        ) => {
          if (z1 - z0 < 0.8) return;
          const rA = rotateAroundOrigin(qA.x, qA.y, origin, rotationDeg);
          const rB = rotateAroundOrigin(qB.x, qB.y, origin, rotationDeg);
          const quadPts = [
            projectRotated(rA.rx, rA.ry, z0),
            projectRotated(rB.rx, rB.ry, z0),
            projectRotated(rB.rx, rB.ry, z1),
            projectRotated(rA.rx, rA.ry, z1),
          ];
          includePts(quadPts);
          targetArr.push({
            points: quadPts,
            fill: fillColor,
            stroke: strokeColor,
            strokeWidth: sw,
            opacity: opacityVal,
            depth: (rA.rx + rA.ry + rB.rx + rB.ry) / 2,
          });
        };

        const openWallEdgeSet = new Set(room.openWallEdges ?? []);
        const roomBoundaryForIso =
          (room.wallOpenings && room.wallOpenings.length > 0) || openWallEdgeSet.size > 0
            ? computeRoomBoundaryGeometry(room, site.pixelsPerMeter || 25)
            : null;

        for (let i = 0; i < outline.length; i += 1) {
          if (openWallEdgeSet.has(i)) {
            // Completely removed/open boundary wall — omit 3D wall panel, baseboard, and crown cap!
            continue;
          }
          const pA = outline[i];
          const pB = outline[(i + 1) % outline.length];
          const rA = rotateAroundOrigin(pA.x, pA.y, origin, rotationDeg);
          const rB = rotateAroundOrigin(pB.x, pB.y, origin, rotationDeg);
          const edx = rB.rx - rA.rx;
          const edy = rB.ry - rA.ry;
          const isSunlitFace = Math.abs(edx) >= Math.abs(edy);
          const fill = isWcRoom
            ? isSunlitFace
              ? '#e0f2fe'
              : '#bae6fd'
            : isServerRoom
            ? isSunlitFace
              ? '#dce8f7'
              : '#c3d6ee'
            : isElevated
            ? isSunlitFace
              ? '#eef2ff'
              : '#d5dcff'
            : isSunlitFace
            ? wallTheme.sunlitFill
            : wallTheme.shadedFill;
          const stroke = isWcRoom
            ? '#0369a1'
            : isServerRoom
            ? '#1d4ed8'
            : isElevated
            ? '#4338ca'
            : wallTheme.stroke;
          const capFill = isWcRoom
            ? '#0284c7'
            : isServerRoom
            ? '#1e40af'
            : isElevated
            ? '#4338ca'
            : wallTheme.capFill;
          const baseboardFill = isWcRoom
            ? '#0891b2'
            : isServerRoom
            ? '#3b82f6'
            : wallTheme.baseboardFill;
          const wallOpacityVal = isElevated ? 0.84 : wallTheme.defaultOpacity;

          const lerpSeg = (t: number): Point => ({
            x: pA.x + (pB.x - pA.x) * t,
            y: pA.y + (pB.y - pA.y) * t,
          });

          // Carve authentic doorway, window, and user-defined wall openings directly out of the extruded wall surface
          const baseOpenings = collectWallSegmentOpenings(
            pA,
            pB,
            effectiveWallH,
            floorWallOpenings,
            elevationLevel
          );
          const customEdgeGaps = roomBoundaryForIso
            ? roomBoundaryForIso.openingGaps.filter((g) => g.edgeIndex === i)
            : [];
          const customIntervals = customEdgeGaps.map((g) => ({
            t0: g.t0,
            t1: g.t1,
            zBot: g.kind === 'window' ? effectiveWallH * 0.34 : 0,
            zTop:
              g.kind === 'passage'
                ? effectiveWallH + 2
                : g.kind === 'arch'
                ? effectiveWallH * 0.84
                : effectiveWallH * 0.82,
            isDoor: g.kind !== 'window',
          }));
          const rawCombined = [...baseOpenings, ...customIntervals].sort((a, b) => a.t0 - b.t0);
          const openings: typeof rawCombined = [];
          for (const op of rawCombined) {
            const prev = openings[openings.length - 1];
            if (!prev || op.t0 > prev.t1 + 0.005) {
              openings.push({ ...op });
            } else {
              prev.t1 = Math.max(prev.t1, op.t1);
              prev.zBot = Math.min(prev.zBot, op.zBot);
              prev.zTop = Math.max(prev.zTop, op.zTop);
              prev.isDoor = prev.isDoor || op.isDoor;
            }
          }
          let cursorT = 0;
          for (const op of openings) {
            if (op.t0 > cursorT + 0.01) {
              const s0 = lerpSeg(cursorT);
              const s1 = lerpSeg(op.t0);
              pushWallPanel(s0, s1, roomBaseZ, roomBaseZ + effectiveWallH, fill, stroke, wallOpacityVal, wallQuads, isElevated ? 1.15 : 0.95);
              pushWallPanel(s0, s1, roomBaseZ, roomBaseZ + baseboardH, baseboardFill, stroke, 0.72, wallDetailQuads, 0.45);
              if (isWcRoom) {
                pushWallPanel(s0, s1, roomBaseZ + baseboardH, roomBaseZ + effectiveWallH * 0.55, '#bae6fd', '#0891b2', 0.45, wallDetailQuads, 0.5);
              }
            }
            const o0 = lerpSeg(op.t0);
            const o1 = lerpSeg(op.t1);
            // Window sill wall below opening
            if (!op.isDoor && op.zBot > 1) {
              pushWallPanel(o0, o1, roomBaseZ, roomBaseZ + op.zBot, fill, stroke, wallOpacityVal, wallQuads, 0.85);
              pushWallPanel(o0, o1, roomBaseZ, roomBaseZ + baseboardH, baseboardFill, stroke, 0.72, wallDetailQuads, 0.45);
            }
            // Door/window structural lintel header above opening
            if (op.zTop < effectiveWallH - 1) {
              pushWallPanel(o0, o1, roomBaseZ + op.zTop, roomBaseZ + effectiveWallH, fill, stroke, wallOpacityVal, wallQuads, 0.85);
            }
            cursorT = op.t1;
          }
          if (cursorT < 0.99) {
            const s0 = lerpSeg(cursorT);
            const s1 = lerpSeg(1);
            pushWallPanel(s0, s1, roomBaseZ, roomBaseZ + effectiveWallH, fill, stroke, wallOpacityVal, wallQuads, isElevated ? 1.15 : 0.95);
            pushWallPanel(s0, s1, roomBaseZ, roomBaseZ + baseboardH, baseboardFill, stroke, 0.72, wallDetailQuads, 0.45);
            if (isWcRoom) {
              pushWallPanel(s0, s1, roomBaseZ + baseboardH, roomBaseZ + effectiveWallH * 0.55, '#bae6fd', '#0891b2', 0.45, wallDetailQuads, 0.5);
            }
          }

          // Top architectural wall thickness coping cap ribbon along wall crown (split around full-height passage openings)
          const segDx = pB.x - pA.x;
          const segDy = pB.y - pA.y;
          const segLen = Math.hypot(segDx, segDy);
          if (segLen > 6) {
            let nx = -segDy / segLen;
            let ny = segDx / segLen;
            const midX = (pA.x + pB.x) / 2;
            const midY = (pA.y + pB.y) / 2;
            if (nx * (cxRoom - midX) + ny * (cyRoom - midY) < 0) {
              nx = -nx;
              ny = -ny;
            }
            const topZ = roomBaseZ + effectiveWallH;
            const fullCutIntervals = openings.filter((op) => op.zTop >= effectiveWallH - 0.5);
            const capSpans: Array<[number, number]> = [];
            let capCursor = 0;
            for (const fc of fullCutIntervals) {
              if (fc.t0 > capCursor + 0.01) capSpans.push([capCursor, fc.t0]);
              capCursor = Math.max(capCursor, fc.t1);
            }
            if (capCursor < 0.99) capSpans.push([capCursor, 1]);

            for (const [ct0, ct1] of capSpans) {
              const cA = lerpSeg(ct0);
              const cB = lerpSeg(ct1);
              const capPts = [
                projectIsoPoint(cA.x, cA.y, topZ, origin, rotationDeg),
                projectIsoPoint(cB.x, cB.y, topZ, origin, rotationDeg),
                projectIsoPoint(cB.x + nx * wallCapThick, cB.y + ny * wallCapThick, topZ, origin, rotationDeg),
                projectIsoPoint(cA.x + nx * wallCapThick, cA.y + ny * wallCapThick, topZ, origin, rotationDeg),
              ];
              includePts(capPts);
              wallCapQuads.push({
                points: capPts,
                fill: capFill,
                stroke,
                strokeWidth: 0.65,
                opacity: 0.9,
                depth: (rA.rx + rA.ry + rB.rx + rB.ry) / 2 + 0.5,
              });
            }
          }
        }
        wallQuads.sort((a, b) => a.depth - b.depth);
        wallDetailQuads.sort((a, b) => a.depth - b.depth);
        wallCapQuads.sort((a, b) => a.depth - b.depth);
      }

      const cx = room.x + room.width / 2 + worldOffset.x;
      const cy = room.y + room.height / 2 + worldOffset.y;
      const labelPoint = projectIsoPoint(cx, cy, roomBaseZ + 3, origin, rotationDeg);

      return {
        room,
        floorId: site.id,
        floorIndex,
        elevationLevel,
        upperSlabSideQuads,
        upperBadgeLabel: isElevated
          ? `⬆ ${getRoomElevationLabelAr(elevationLevel, site.floorNumber ?? floorIndex + 1)}`
          : undefined,
        floorMaterial: floorSpec.kind,
        floorPolygon,
        floorFill: isElevated && !isWcRoom && !isServerRoom ? '#f5f3ff' : floorSpec.fill,
        floorStroke: isElevated && !isWcRoom && !isServerRoom ? '#4f46e5' : floorSpec.stroke,
        ...(floorTileLines.length > 0 ? { floorTileLines } : {}),
        wallQuads,
        ...(wallDetailQuads.length > 0 ? { wallDetailQuads } : {}),
        ...(wallCapQuads.length > 0 ? { wallCapQuads } : {}),
        labelPoint,
        depth: isoDepthScore(cx, cy, origin, rotationDeg),
      };
    });
    rooms.sort((a, b) => a.elevationLevel - b.elevationLevel || a.depth - b.depth);

    // 3. Standalone Architectural Walls (stratum-aware, styled by wallKind: solid / partition / glass)
    const walls: IsoWallGeometry[] = [];
    if (wallHeight > 1) {
      for (const w of site.walls) {
        const wallElev = Math.max(0, Math.floor(w.elevationLevel ?? 0));
        const wallBaseZ = baseZ + wallElev * upperLevelStepZ + 1;
        const kindSpec = resolveWallKindSpec(w);
        const isGlassWall = w.wallKind === 'glass';
        const isPartitionWall = w.wallKind === 'partition';
        const wx1 = w.x1 + worldOffset.x;
        const wy1 = w.y1 + worldOffset.y;
        const wx2 = w.x2 + worldOffset.x;
        const wy2 = w.y2 + worldOffset.y;
        const rA = rotateAroundOrigin(wx1, wy1, origin, rotationDeg);
        const rB = rotateAroundOrigin(wx2, wy2, origin, rotationDeg);
        const isSunlit = Math.abs(rB.rx - rA.rx) >= Math.abs(rB.ry - rA.ry);
        const quadPts = [
          projectRotated(rA.rx, rA.ry, wallBaseZ),
          projectRotated(rB.rx, rB.ry, wallBaseZ),
          projectRotated(rB.rx, rB.ry, wallBaseZ + wallHeight),
          projectRotated(rA.rx, rA.ry, wallBaseZ + wallHeight),
        ];
        includePts(quadPts);
        const wallLen = Math.hypot(wx2 - wx1, wy2 - wy1) || 1;
        const capThick = isGlassWall ? 1.6 : isPartitionWall ? 2.0 : 2.8;
        const nx = (-(wy2 - wy1) / wallLen) * capThick;
        const ny = ((wx2 - wx1) / wallLen) * capThick;
        const topZ = wallBaseZ + wallHeight;
        const capPts = [
          projectIsoPoint(wx1 - nx / 2, wy1 - ny / 2, topZ, origin, rotationDeg),
          projectIsoPoint(wx2 - nx / 2, wy2 - ny / 2, topZ, origin, rotationDeg),
          projectIsoPoint(wx2 + nx / 2, wy2 + ny / 2, topZ, origin, rotationDeg),
          projectIsoPoint(wx1 + nx / 2, wy1 + ny / 2, topZ, origin, rotationDeg),
        ];
        const baseH = Math.min(3.6, wallHeight * 0.14);
        const baseboardPts = [
          projectRotated(rA.rx, rA.ry, wallBaseZ),
          projectRotated(rB.rx, rB.ry, wallBaseZ),
          projectRotated(rB.rx, rB.ry, wallBaseZ + baseH),
          projectRotated(rA.rx, rA.ry, wallBaseZ + baseH),
        ];
        const wallDepth = (rA.rx + rA.ry + rB.rx + rB.ry) / 2;
        walls.push({
          id: w.id,
          floorId: site.id,
          elevationLevel: wallElev,
          quad: {
            points: quadPts,
            fill: isGlassWall
              ? isSunlit
                ? kindSpec.fill25dSunlit
                : kindSpec.fill25dShaded
              : isPartitionWall
              ? isSunlit
                ? kindSpec.fill25dSunlit
                : kindSpec.fill25dShaded
              : isSunlit
              ? wallTheme.sunlitFill
              : wallTheme.shadedFill,
            stroke: isGlassWall ? '#0284c7' : wallTheme.stroke,
            strokeWidth: isGlassWall ? 1.15 : 1.05,
            opacity: isGlassWall ? kindSpec.opacity25d : wallTheme.defaultOpacity,
            depth: wallDepth,
          },
          capQuad: {
            points: capPts,
            fill: isGlassWall ? '#38bdf8' : isPartitionWall ? kindSpec.capFill25d : wallTheme.capFill,
            stroke: isGlassWall ? '#0369a1' : wallTheme.stroke,
            strokeWidth: 0.7,
            opacity: isGlassWall ? 0.85 : 0.92,
            depth: wallDepth + 0.5,
          },
          baseboardQuad: {
            points: baseboardPts,
            fill: isGlassWall ? '#0369a1' : wallTheme.baseboardFill,
            stroke: isGlassWall ? '#0369a1' : wallTheme.stroke,
            strokeWidth: 0.5,
            opacity: isGlassWall ? 0.85 : 0.75,
            depth: wallDepth + 0.2,
          },
        });
      }
      walls.sort((a, b) => a.quad.depth - b.quad.depth);
    }

    // 3.5. Realistic 3D Architectural Building Symbols (Doors, Glazed Windows, Handrailed Stairs, Elevators, HVAC, Restrooms, MEP)
    // Placed strictly on their own floor stratum (elevationLevel) so Ground-Floor stairs sit physically BELOW Upper-Floor rooms!
    const symProjectionCtx = {
      origin,
      rotationDeg,
      projectPoint: (x: number, y: number, z: number) =>
        projectIsoPoint(x, y, z, origin, rotationDeg),
      depthScore: (x: number, y: number) => isoDepthScore(x, y, origin, rotationDeg),
      buildBox: (boxParams: {
        x0: number;
        y0: number;
        x1: number;
        y1: number;
        zBottom: number;
        zTop: number;
        lightFill: string;
        darkFill: string;
        stroke: string;
      }) =>
        buildRotatedBoxFaces({
          ...boxParams,
          origin,
          rotationDeg,
        }),
      includePt,
      wallTheme: {
        sunlitFill: wallTheme.sunlitFill,
        shadedFill: wallTheme.shadedFill,
        capFill: wallTheme.capFill,
        stroke: wallTheme.stroke,
        baseboardFill: wallTheme.baseboardFill,
        defaultOpacity: wallTheme.defaultOpacity,
      },
    };

    const buildingSymbols: IsoBuildingSymbolGeometry[] = [
      ...(site.buildingSymbols ?? []),
      ...integratedRoomDoorSymbols,
    ].map((sym) => {
      const symLevel = resolveElementRoomElevationLevel(sym, site.rooms);
      const symBaseZ = baseZ + 1 + symLevel * upperLevelStepZ;
      const coreGroupId =
        sym.verticalCoreGroupId && sym.syncAcrossBuildingFloors !== false
          ? sym.verticalCoreGroupId
          : undefined;
      const hasUpperSyncedCore = Boolean(
        coreGroupId &&
          sortedFloors
            .slice(floorIndex + 1)
            .some((upperFl) =>
              (upperFl.buildingSymbols ?? []).some(
                (b) => b.verticalCoreGroupId === coreGroupId && b.syncAcrossBuildingFloors !== false
              )
            )
      );
      const hasLowerSyncedCore = Boolean(
        coreGroupId &&
          sortedFloors
            .slice(0, floorIndex)
            .some((lowerFl) =>
              (lowerFl.buildingSymbols ?? []).some(
                (b) => b.verticalCoreGroupId === coreGroupId && b.syncAcrossBuildingFloors !== false
              )
            )
      );
      return buildRealisticIsoBuildingSymbol({
        sym,
        floorId: site.id,
        floorIndex,
        elevationLevel: symLevel,
        symBaseZ,
        wallHeight,
        storySpacing: floorSpacing,
        hasUpperSyncedCore,
        hasLowerSyncedCore,
        worldOffset,
        ctx: symProjectionCtx,
      });
    });
    buildingSymbols.sort((a, b) => a.elevationLevel - b.elevationLevel || a.depth - b.depth);

    // 4. Realistic 3D Isometric Network Equipment (BOTH Switches & Servers mounted INSIDE their host Rack Cabinets!)
    const racksOnFloor = site.elements.filter((el) => el.type === 'rack');
    const mountedHostByElId = new Map<string, NetworkElement>();
    const mountedElementsByRackId = new Map<string, NetworkElement[]>();

    for (const el of site.elements) {
      const isRackMountable =
        el.type === 'switch' ||
        (el.type === 'server' && el.serverFormFactor !== 'tower');
      if (!isRackMountable || racksOnFloor.length === 0) continue;
      let hostRack = el.rackId ? racksOnFloor.find((rk) => rk.id === el.rackId) : undefined;
      if (!hostRack) {
        const elLvl = resolveElementRoomElevationLevel(el, site.rooms);
        const candidates = racksOnFloor.filter((rk) => {
          const rkLvl = resolveElementRoomElevationLevel(rk, site.rooms);
          if (rkLvl !== elLvl) return false;
          const sameRoom = Boolean(el.roomId && rk.roomId && el.roomId === rk.roomId);
          const dist = Math.hypot(el.x - rk.x, el.y - rk.y);
          return sameRoom || dist <= (el.type === 'server' ? 220 : 140);
        });
        if (candidates.length > 0) {
          // For servers, prefer Floor-Standing Cabinet enclosures over Wall-Mounted boxes first
          candidates.sort((a, b) => {
            if (el.type === 'server') {
              const aFloor = resolveRackMountType(a) === 'floor_standing' ? 0 : 1;
              const bFloor = resolveRackMountType(b) === 'floor_standing' ? 0 : 1;
              if (aFloor !== bFloor) return aFloor - bFloor;
            }
            return Math.hypot(el.x - a.x, el.y - a.y) - Math.hypot(el.x - b.x, el.y - b.y);
          });
          hostRack = candidates[0];
        } else if (el.type === 'server') {
          // Rackmount servers always belong inside a cabinet when one exists on the floor
          hostRack =
            racksOnFloor.find((rk) => resolveRackMountType(rk) === 'floor_standing') ??
            racksOnFloor[0];
        }
      }
      if (hostRack) {
        mountedHostByElId.set(el.id, hostRack);
        const list = mountedElementsByRackId.get(hostRack.id) ?? [];
        list.push(el);
        mountedElementsByRackId.set(hostRack.id, list);
      }
    }

    // Order devices cleanly inside each rack: Switches (top network bays) above Servers (lower heavy bays)
    for (const [rkId, list] of mountedElementsByRackId.entries()) {
      const switchesInRk = list.filter((d) => d.type === 'switch');
      const serversInRk = list.filter((d) => d.type === 'server');
      mountedElementsByRackId.set(rkId, [...switchesInRk, ...serversInRk]);
    }

    // Pre-compute each Rack's exact 3D box metrics (Wall-Mounted elevated vs Floor-Standing cabinet)
    const rackBoxDimsById = new Map<
      string,
      ReturnType<typeof resolveIsoRackBoxDimensions>
    >();
    for (const rk of racksOnFloor) {
      rackBoxDimsById.set(
        rk.id,
        resolveIsoRackBoxDimensions(rk, wallHeight, mountedElementsByRackId.get(rk.id) ?? [])
      );
    }

    // Track 3D anchor position for every element (mounted switches & servers anchor INSIDE their host rack!)
    const isoElementAnchor = new Map<
      string,
      { x: number; y: number; attachZ: number; level: number }
    >();
    const rackDepthById = new Map<string, number>();

    // First pass: compute rack cabinet depth scores so mounted switches & servers sort cleanly in front of rack interior
    for (const rk of racksOnFloor) {
      const rx = rk.x + worldOffset.x;
      const ry = rk.y + worldOffset.y;
      rackDepthById.set(rk.id, isoDepthScore(rx, ry, origin, rotationDeg));
    }

    const equipment: IsoEquipmentGeometry[] = site.elements.map((el) => {
      const hwKind = resolveHardwareVisualKind(el);
      const effectiveThemeKey: NetworkElement['type'] = hwKind ?? el.type;
      const theme = EQUIPMENT_ISO_THEME[effectiveThemeKey];
      const hostRack = mountedHostByElId.get(el.id);

      if (hostRack) {
        // Mount this Switch or Server physically INSIDE its host Rack Cabinet at its dedicated U-slot!
        const slotList = mountedElementsByRackId.get(hostRack.id) ?? [el];
        const slotIndex = Math.max(
          0,
          slotList.findIndex((item) => item.id === el.id)
        );
        const slotCount = slotList.length;
        const hostDims =
          rackBoxDimsById.get(hostRack.id) ??
          resolveIsoRackBoxDimensions(hostRack, wallHeight, slotList);
        const hostLevel = resolveElementRoomElevationLevel(hostRack, site.rooms);
        const hostBaseZ = baseZ + hostLevel * upperLevelStepZ;
        const bayBottomZ = hostDims.zLift + (hostDims.mountType === 'wall_mounted' ? 3.5 : 7.5);
        const bayTopZ = hostDims.zLift + hostDims.height - 3.2;
        const baySpan = Math.max(8, bayTopZ - bayBottomZ);

        // Weighted vertical slot allocation so 2U/4U servers are proportionally taller than 1U switches
        const weights = slotList.map((d) =>
          d.type === 'server' ? Math.max(1.4, (d.serverUnits ?? 2) * 0.72) : 1
        );
        const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
        const weightBefore = weights.slice(0, slotIndex).reduce((a, b) => a + b, 0);
        const myWeight = weights[slotIndex] ?? 1;
        const slotSpan = (myWeight / totalWeight) * baySpan;
        const gapZ = Math.min(1.0, slotSpan * 0.16);
        const zTop = bayTopZ - (weightBefore / totalWeight) * baySpan;
        const zBottom = Math.max(bayBottomZ, zTop - Math.max(2.6, slotSpan - gapZ));

        const ex = hostRack.x + worldOffset.x;
        const ey = hostRack.y + worldOffset.y;
        const insetHalfW = Math.max(5.2, hostDims.halfW - 1.3);
        const insetHalfD = Math.max(4.4, hostDims.halfD - 1.1);

        const box = buildRotatedBoxFaces({
          x0: ex - insetHalfW,
          y0: ey - insetHalfD,
          x1: ex + insetHalfW,
          y1: ey + insetHalfD,
          zBottom: hostBaseZ + zBottom,
          zTop: hostBaseZ + zTop,
          origin,
          rotationDeg,
          lightFill: theme.leftFill,
          darkFill: theme.rightFill,
          stroke: theme.stroke,
        });
        const baseCenter = projectIsoPoint(ex, ey, hostBaseZ + zBottom, origin, rotationDeg);
        const topCenter = projectIsoPoint(ex, ey, hostBaseZ + zTop, origin, rotationDeg);
        includePts(box.topFace);
        box.sideFaces.forEach((sf) => includePts(sf.points));
        const hwDetails = buildHardwareIsoFaceDetails(
          el.type === 'server' ? 'server' : 'switch',
          box.sideFaces,
          box.topFace
        );

        isoElementAnchor.set(el.id, {
          x: ex,
          y: ey,
          attachZ: hostBaseZ + (zBottom + zTop) / 2,
          level: hostLevel,
        });

        const hostDepth = rackDepthById.get(hostRack.id) ?? box.depth;
        return {
          element: el,
          floorId: site.id,
          floorIndex,
          elevationLevel: hostLevel,
          baseCenter,
          topCenter,
          topFace: box.topFace,
          sideFaces: box.sideFaces.map(({ points, fill }) => ({ points, fill })),
          detailPolygons: hwDetails.detailPolygons,
          detailDots: hwDetails.detailDots,
          topFill: theme.topFill,
          stroke: theme.stroke,
          // Sort mounted devices directly AFTER their host rack chassis so they appear cleanly INSIDE the glass door!
          depth: hostDepth + 0.02 + (slotCount - slotIndex) * 0.002,
          isCompactOutlet: false,
          mountedInRackId: hostRack.id,
          mountedRackName: hostRack.name,
          rackSlotIndex: slotIndex,
        };
      }

      const rackDims = el.type === 'rack' ? rackBoxDimsById.get(el.id) : undefined;
      const mountedInThisRack =
        el.type === 'rack' ? mountedElementsByRackId.get(el.id) ?? [] : [];
      const mountedCount = mountedInThisRack.length;
      const mountedSwitchesCount = mountedInThisRack.filter((d) => d.type === 'switch').length;
      const mountedServersCount = mountedInThisRack.filter((d) => d.type === 'server').length;
      const zLift = rackDims
        ? rackDims.zLift
        : theme.zOffsetRatio
        ? Math.max(4, Math.round(wallHeight * theme.zOffsetRatio))
        : theme.zLift;
      const effectiveHeight = rackDims ? rackDims.height : theme.height;
      const effHalfW = rackDims ? rackDims.halfW : theme.halfW;
      const effHalfD = rackDims ? rackDims.halfD : theme.halfD;
      const elElevationLevel = resolveElementRoomElevationLevel(el, site.rooms);
      const elBaseZ = baseZ + elElevationLevel * upperLevelStepZ;
      const ex = el.x + worldOffset.x;
      const ey = el.y + worldOffset.y;
      const box = buildRotatedBoxFaces({
        x0: ex - effHalfW,
        y0: ey - effHalfD,
        x1: ex + effHalfW,
        y1: ey + effHalfD,
        zBottom: elBaseZ + zLift,
        zTop: elBaseZ + zLift + effectiveHeight,
        origin,
        rotationDeg,
        lightFill: theme.leftFill,
        darkFill: theme.rightFill,
        stroke: theme.stroke,
      });
      const baseCenter = projectIsoPoint(ex, ey, elBaseZ + zLift, origin, rotationDeg);
      const topCenter = projectIsoPoint(
        ex,
        ey,
        elBaseZ + zLift + effectiveHeight,
        origin,
        rotationDeg
      );
      includePts(box.topFace);
      box.sideFaces.forEach((sf) => includePts(sf.points));
      const hwDetails =
        effectiveThemeKey !== 'wallJack'
          ? buildHardwareIsoFaceDetails(
              effectiveThemeKey,
              box.sideFaces,
              box.topFace,
              rackDims?.mountType
            )
          : undefined;

      isoElementAnchor.set(el.id, {
        x: ex,
        y: ey,
        attachZ: elBaseZ + zLift + effectiveHeight * 0.55,
        level: elElevationLevel,
      });

      return {
        element: el,
        floorId: site.id,
        floorIndex,
        elevationLevel: elElevationLevel,
        baseCenter,
        topCenter,
        topFace: box.topFace,
        sideFaces: box.sideFaces.map(({ points, fill }) => ({ points, fill })),
        detailPolygons: hwDetails?.detailPolygons,
        detailDots: hwDetails?.detailDots,
        topFill: theme.topFill,
        stroke: theme.stroke,
        depth: el.type === 'rack' ? rackDepthById.get(el.id) ?? box.depth : box.depth,
        isCompactOutlet: el.type === 'wallJack',
        ...(mountedCount > 0 ? { mountedDeviceCount: mountedCount } : {}),
        ...(mountedSwitchesCount > 0 ? { mountedSwitchesCount } : {}),
        ...(mountedServersCount > 0 ? { mountedServersCount } : {}),
        ...(rackDims ? { rackMountType: rackDims.mountType } : {}),
      };
    });
    equipment.sort((a, b) => a.elevationLevel - b.elevationLevel || a.depth - b.depth);

    // 5. Realistic Wall-Mounted Cable Trunking (ترنك جداري على جدران الغرفة) + Vertical Wall Drops & Cross-Floor Risers
    const useWallTrunking = cableRoutingMode === 'wall' && wallHeight >= 10;
    const highWallTrayOffsetZ = useWallTrunking
      ? Math.max(10, Math.round(wallHeight * 0.78))
      : 4;
    const dadoWallTrayOffsetZ = useWallTrunking
      ? Math.max(8, Math.round(wallHeight * 0.34))
      : 4;
    const shiftedSiteRooms: FloorRoom[] = site.rooms.map((r) => ({
      ...r,
      x: r.x + worldOffset.x,
      y: r.y + worldOffset.y,
    }));

    const cables: IsoCableGeometry[] = [];
    const sameRackPatchCountByRackId = new Map<string, number>();
    site.cables.forEach((cable, cIdx) => {
      const anchor = resolveCableAnchor(cable, site.elements, site, allSites);
      const rawWorldPts = getCableFullPoints(cable, site.elements, site, allSites);
      if (rawWorldPts.length < 2) return;

      const offsetWorldPts = rawWorldPts.map((p) => ({
        x: p.x + worldOffset.x,
        y: p.y + worldOffset.y,
      }));
      const color = getCableRouteColor(cable, cIdx, site.cables);
      const isFiber = isFiberCableType(cable.cableType);
      const isCrossFloor = Boolean(anchor?.isCrossFloor && !anchor.isCrossBuilding);
      const isCrossBuilding = Boolean(anchor?.isCrossBuilding);
      const targetEl = anchor?.targetElement;
      const sourceEl = anchor?.sourceElement;
      const isShortEndpointPatch =
        sourceEl?.type === 'wallJack' &&
        (targetEl?.type === 'computer' || targetEl?.type === 'printer');
      const wallTrayOffsetZ = isShortEndpointPatch ? dadoWallTrayOffsetZ : highWallTrayOffsetZ;

      // Snap cable endpoints directly into the host rack cabinet whenever source/target switch is mounted inside a rack!
      const srcMountedAnchor = sourceEl && !isCrossFloor && !isCrossBuilding
        ? isoElementAnchor.get(sourceEl.id)
        : undefined;
      const dstMountedAnchor = targetEl ? isoElementAnchor.get(targetEl.id) : undefined;
      if (srcMountedAnchor && offsetWorldPts.length >= 2) {
        offsetWorldPts[0] = { x: srcMountedAnchor.x, y: srcMountedAnchor.y };
      }
      if (dstMountedAnchor && offsetWorldPts.length >= 2) {
        offsetWorldPts[offsetWorldPts.length - 1] = {
          x: dstMountedAnchor.x,
          y: dstMountedAnchor.y,
        };
      }

      const isSameRackPatch = Boolean(
        !isCrossFloor &&
          !isCrossBuilding &&
          sourceEl?.rackId &&
          targetEl?.rackId &&
          sourceEl.rackId === targetEl.rackId &&
          srcMountedAnchor &&
          dstMountedAnchor
      );

      if (isSameRackPatch && sourceEl?.rackId && srcMountedAnchor && dstMountedAnchor) {
        // Realistic short front vertical intra-rack patch cord between U-slots inside the exact same cabinet
        // (NEVER shoots up to the room ceiling tray or across room walls!)
        const rackId = sourceEl.rackId;
        const patchIdx = sameRackPatchCountByRackId.get(rackId) ?? 0;
        sameRackPatchCountByRackId.set(rackId, patchIdx + 1);
        const rackDims = rackBoxDimsById.get(rackId);
        const halfW = rackDims?.halfW ?? 14;
        const halfD = rackDims?.halfD ?? 12;
        const stagger = 3.2 + patchIdx * 2.4;
        const portX = srcMountedAnchor.x + halfW * 0.62;
        const portY = srcMountedAnchor.y + halfD * 0.72;
        const channelX = srcMountedAnchor.x + halfW + stagger;
        const channelY = srcMountedAnchor.y + halfD + stagger * 0.65;
        const zSrc = srcMountedAnchor.attachZ;
        const zDst =
          Math.abs(dstMountedAnchor.attachZ - zSrc) < 1.5
            ? zSrc - 3.5
            : dstMountedAnchor.attachZ;
        const patchPts = [
          projectIsoPoint(portX, portY, zSrc, origin, rotationDeg),
          projectIsoPoint(channelX, channelY, zSrc, origin, rotationDeg),
          projectIsoPoint(channelX, channelY, zDst, origin, rotationDeg),
          projectIsoPoint(portX, portY, zDst, origin, rotationDeg),
        ];
        includePts(patchPts);
        cables.push({
          cable,
          floorId: site.id,
          elevationLevel: Math.max(srcMountedAnchor.level, dstMountedAnchor.level),
          points: patchPts,
          color,
          isFiber,
          isCrossFloor: false,
          isCrossBuilding: false,
          isSameRackPatch: true,
          wallMounted: false,
        });
        return;
      }

      if (isCrossFloor && anchor?.sourceFloor && floorBaseZById.has(anchor.sourceFloor.id)) {
        const srcBaseZ = floorBaseZById.get(anchor.sourceFloor.id)!;
        const srcEl = anchor.sourceElement;
        const srcFloorRacks = anchor.sourceFloor.elements.filter((e) => e.type === 'rack');
        const srcHostRack =
          (srcEl.type === 'switch' || srcEl.type === 'server') && srcEl.rackId
            ? srcFloorRacks.find((rk) => rk.id === srcEl.rackId)
            : undefined;
        const srcWorldX = (srcHostRack ? srcHostRack.x : srcEl.x) + worldOffset.x;
        const srcWorldY = (srcHostRack ? srcHostRack.y : srcEl.y) + worldOffset.y;
        const riserXY = offsetWorldPts[0];
        const srcAttachZ = srcBaseZ + getEquipmentAttachZ(srcEl, wallHeight);
        const srcTrayZ = srcBaseZ + wallTrayOffsetZ;
        const dstTrayZ = baseZ + wallTrayOffsetZ;
        const dstAttachZ =
          dstMountedAnchor?.attachZ ?? baseZ + getEquipmentAttachZ(targetEl, wallHeight);

        const srcPt = projectIsoPoint(srcWorldX, srcWorldY, srcAttachZ, origin, rotationDeg);
        const srcWallRisePt = projectIsoPoint(srcWorldX, srcWorldY, srcTrayZ, origin, rotationDeg);
        const riserSrcFloorPt = projectIsoPoint(
          riserXY.x,
          riserXY.y,
          srcTrayZ,
          origin,
          rotationDeg
        );
        const riserDstFloorPt = projectIsoPoint(
          riserXY.x,
          riserXY.y,
          dstTrayZ,
          origin,
          rotationDeg
        );

        const dstRouted = useWallTrunking
          ? buildWallHuggingWorldPath(offsetWorldPts, shiftedSiteRooms, undefined, targetEl?.roomId)
          : { points: offsetWorldPts, wallSegmentIndices: [], routedOnRoomWalls: false };
        const dstRunWorld = dstRouted.points;
        const dstTrayPts = dstRunWorld
          .slice(1)
          .map((p) => projectIsoPoint(p.x, p.y, dstTrayZ, origin, rotationDeg));
        const dstEndWorld = dstRunWorld[dstRunWorld.length - 1];
        const dstDropPt = projectIsoPoint(
          dstEndWorld.x,
          dstEndWorld.y,
          dstAttachZ,
          origin,
          rotationDeg
        );

        const full3DPts = useWallTrunking
          ? [srcPt, srcWallRisePt, riserSrcFloorPt, riserDstFloorPt, ...dstTrayPts, dstDropPt]
          : [srcPt, riserSrcFloorPt, riserDstFloorPt, ...dstTrayPts];

        const trunkingSegments: Array<[Point, Point]> = [];
        if (useWallTrunking && dstTrayPts.length > 0) {
          trunkingSegments.push([riserDstFloorPt, dstTrayPts[0]]);
          for (let i = 0; i + 1 < dstTrayPts.length; i += 1) {
            trunkingSegments.push([dstTrayPts[i], dstTrayPts[i + 1]]);
          }
        }

        includePts(full3DPts);
        crossFloorCables.push({
          cable,
          floorId: site.id,
          points: full3DPts,
          color,
          isFiber,
          isCrossFloor: true,
          isCrossBuilding: false,
          wallMounted: useWallTrunking,
          ...(trunkingSegments.length > 0 ? { trunkingSegments } : {}),
          ...(useWallTrunking && dstTrayPts.length > 0 ? { junctionNodes: dstTrayPts } : {}),
          verticalSegment: [riserSrcFloorPt, riserDstFloorPt],
          dropSegments:
            useWallTrunking && dstTrayPts.length > 0
              ? [[dstTrayPts[dstTrayPts.length - 1], dstDropPt]]
              : undefined,
        });
      } else {
        const routedResult = useWallTrunking
          ? buildWallHuggingWorldPath(
              offsetWorldPts,
              shiftedSiteRooms,
              sourceEl?.roomId,
              targetEl?.roomId
            )
          : { points: offsetWorldPts, wallSegmentIndices: [], routedOnRoomWalls: false };
        const routedWorld = routedResult.points;
        const srcElLevel =
          srcMountedAnchor?.level ??
          (sourceEl ? resolveElementRoomElevationLevel(sourceEl, site.rooms) : 0);
        const dstElLevel =
          dstMountedAnchor?.level ??
          (targetEl ? resolveElementRoomElevationLevel(targetEl, site.rooms) : 0);
        const cableLevel = Math.max(srcElLevel, dstElLevel);
        const trayZ = baseZ + cableLevel * upperLevelStepZ + wallTrayOffsetZ;
        const srcAttachZ =
          srcMountedAnchor?.attachZ ??
          baseZ + srcElLevel * upperLevelStepZ + getEquipmentAttachZ(sourceEl, wallHeight);
        const dstAttachZ =
          dstMountedAnchor?.attachZ ??
          baseZ + dstElLevel * upperLevelStepZ + getEquipmentAttachZ(targetEl, wallHeight);

        const projected: Point[] = [];
        const dropSegments: Array<[Point, Point]> = [];
        const trunkingSegments: Array<[Point, Point]> = [];
        const junctionNodes: Point[] = [];
        const wallShadowPoints: Point[] = [];

        if (useWallTrunking) {
          const first = routedWorld[0];
          const last = routedWorld[routedWorld.length - 1];
          const srcBasePt = projectIsoPoint(first.x, first.y, srcAttachZ, origin, rotationDeg);
          const srcTrayPt = projectIsoPoint(first.x, first.y, trayZ, origin, rotationDeg);
          if (Math.abs(trayZ - srcAttachZ) > 2) {
            projected.push(srcBasePt);
            dropSegments.push([srcBasePt, srcTrayPt]);
          }
          const trayProjected: Point[] = [];
          for (const p of routedWorld) {
            const tp = projectIsoPoint(p.x, p.y, trayZ, origin, rotationDeg);
            projected.push(tp);
            trayProjected.push(tp);
            wallShadowPoints.push(projectIsoPoint(p.x, p.y, Math.max(baseZ + 1, trayZ - 2.4), origin, rotationDeg));
          }
          const wallSegSet = new Set(routedResult.wallSegmentIndices);
          for (let i = 0; i + 1 < trayProjected.length; i += 1) {
            if (wallSegSet.size === 0 || wallSegSet.has(i)) {
              trunkingSegments.push([trayProjected[i], trayProjected[i + 1]]);
            }
          }
          // Record 90° wall corners & conduit entry elbows
          for (let i = 0; i < trayProjected.length; i += 1) {
            if (i === 0 || i === trayProjected.length - 1 || wallSegSet.has(i) || wallSegSet.has(i - 1)) {
              junctionNodes.push(trayProjected[i]);
            }
          }

          const dstTrayPt = projected[projected.length - 1];
          const dstBasePt = projectIsoPoint(last.x, last.y, dstAttachZ, origin, rotationDeg);
          if (Math.abs(trayZ - dstAttachZ) > 2) {
            projected.push(dstBasePt);
            dropSegments.push([dstTrayPt, dstBasePt]);
          }
        } else {
          const floorRunZ = baseZ + cableLevel * upperLevelStepZ + 4;
          for (const p of routedWorld) {
            projected.push(projectIsoPoint(p.x, p.y, floorRunZ, origin, rotationDeg));
          }
        }

        includePts(projected);
        cables.push({
          cable,
          floorId: site.id,
          elevationLevel: cableLevel,
          points: projected,
          color,
          isFiber,
          isCrossFloor,
          isCrossBuilding,
          wallMounted: useWallTrunking,
          ...(trunkingSegments.length > 0 ? { trunkingSegments } : {}),
          ...(junctionNodes.length > 0 ? { junctionNodes } : {}),
          ...(wallShadowPoints.length >= 2 ? { wallShadowPoints } : {}),
          dropSegments: dropSegments.length > 0 ? dropSegments : undefined,
          remoteLabel:
            isCrossBuilding && anchor?.sourceElement
              ? `⇄ ${anchor.sourceElement.name}`
              : undefined,
        });
      }
    });

    // Ground-level Outdoor Open Space / Parking Lot apron (strictly on floorIndex === 0 so it never floats on upper stories)
    let openSpaceIso: IsoOpenSpaceGeometry | undefined;
    if (floorIndex === 0 && activeFp?.openSpace?.enabled) {
      const osGeom = resolveSiteOpenSpaceGeometry(activeFp, site.pixelsPerMeter);
      if (osGeom) {
        const groundZ = baseZ - slabThickness;
        const projGroundPt = (wx: number, wy: number, zOffset = 0): Point => {
          const r = rotateAroundOrigin(wx + worldOffset.x, wy + worldOffset.y, origin, rotationDeg);
          return projectRotated(r.rx, r.ry, groundZ + zOffset);
        };
        const tr = osGeom.totalPlotRect;
        const polygon = [
          projGroundPt(tr.x, tr.y),
          projGroundPt(tr.x + tr.width, tr.y),
          projGroundPt(tr.x + tr.width, tr.y + tr.height),
          projGroundPt(tr.x, tr.y + tr.height),
        ];
        includePts(polygon);

        const stallLines: Array<[Point, Point]> = [];
        for (const st of osGeom.stalls) {
          const p0 = projGroundPt(st.x, st.y, 0.5);
          const p1 = projGroundPt(st.x + st.width, st.y, 0.5);
          const p2 = projGroundPt(st.x + st.width, st.y + st.height, 0.5);
          const p3 = projGroundPt(st.x, st.y + st.height, 0.5);
          stallLines.push([p0, p1], [p1, p2], [p2, p3], [p3, p0]);
        }

        const driveLaneLines: Array<[Point, Point]> = osGeom.driveLanes.map((lane) => [
          projGroundPt(lane.x1, lane.y1, 0.5),
          projGroundPt(lane.x2, lane.y2, 0.5),
        ]);

        const pz = osGeom.primaryZone ?? {
          x: tr.x,
          y: tr.y,
          width: tr.width,
          height: tr.height,
        };
        const badgePoint = projGroundPt(pz.x + pz.width / 2, pz.y + pz.height / 2, 1.5);

        openSpaceIso = {
          polygon,
          fillColor: osGeom.kindMeta.fillColor,
          borderColor: osGeom.kindMeta.borderColor,
          stripeColor: osGeom.kindMeta.stripeColor,
          stallLines,
          driveLaneLines,
          badgePoint,
          badgeText: osGeom.badgeTitle,
          badgeBg: osGeom.kindMeta.badgeBg,
          badgeBorder: osGeom.kindMeta.badgeBorder,
        };
      }
    }

    floors.push({
      site,
      floorIndex,
      baseZ,
      slabTop: slabBox.topFace,
      slabSideQuads: slabBox.sideFaces,
      ...(extraSlabs.length > 0 ? { extraSlabs } : {}),
      ...(slabHoles.length > 0 ? { slabHoles } : {}),
      ...(extensionSlabs.length > 0 ? { extensionSlabs } : {}),
      ...(openSpaceIso ? { openSpace: openSpaceIso } : {}),
      floorBadgePoint,
      rooms,
      walls,
      buildingSymbols,
      equipment,
      cables,
    });
  });

  return {
    floors,
    crossFloorCables,
    envWorld: { minX: envMinX, minY: envMinY, maxX: envMaxX, maxY: envMaxY },
  };
}

/**
 * Converts one or more 2D Engineering Floorplans of a single building into a complete
 * 2.5D Isometric Building Scene supporting continuous 360° rotation, realistic wall-mounted
 * network outlets, and wall-routed cables with vertical drops & cross-floor risers.
 */
export function buildIsometricBuildingScene(
  targetFloors: readonly SiteFloorPlan[],
  options: IsoBuildOptions = {}
): IsoBuildingScene {
  const rotationDeg = normalizeRotationDeg(options.rotationDeg ?? 0);
  const wallHeight = Math.max(0, Math.min(90, options.wallHeight ?? 36));
  const slabThickness = Math.max(4, Math.min(24, options.slabThickness ?? 8));
  const flushStoryHeight = Math.max(20, wallHeight + slabThickness);
  const floorSpacing = Math.max(
    flushStoryHeight,
    Math.min(260, options.floorSpacing ?? flushStoryHeight)
  );
  const cableRoutingMode: IsoCableRoutingMode = options.cableRoutingMode ?? 'wall';
  const wallMaterial: IsoWallMaterialTheme = options.wallMaterial ?? 'modern_gypsum';
  const allSites = options.allSites ?? targetFloors;

  const sortedFloors = [...targetFloors].sort(
    (a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1)
  );

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const fl of sortedFloors) {
    const b = getFloorIntrinsicBounds(fl);
    if (b) {
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 280;
    minY = 180;
    maxX = 880;
    maxY = 540;
  }
  const origin: Point = {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
  };

  let bMinX = Infinity;
  let bMinY = Infinity;
  let bMaxX = -Infinity;
  let bMaxY = -Infinity;
  const includePt = (p: Point) => {
    if (p.x < bMinX) bMinX = p.x;
    if (p.y < bMinY) bMinY = p.y;
    if (p.x > bMaxX) bMaxX = p.x;
    if (p.y > bMaxY) bMaxY = p.y;
  };

  const built = buildFloorLayersForBuilding({
    sortedFloors,
    allSites,
    origin,
    worldOffset: { x: 0, y: 0 },
    rotationDeg,
    wallHeight,
    floorSpacing,
    slabThickness,
    cableRoutingMode,
    wallMaterial,
    includePt,
  });

  if (!Number.isFinite(bMinX)) {
    bMinX = -400;
    bMinY = -300;
    bMaxX = 400;
    bMaxY = 300;
  }

  const pad = 80;
  return {
    origin,
    rotationDeg,
    wallHeight,
    floorSpacing,
    slabThickness,
    cableRoutingMode,
    floors: built.floors,
    crossFloorCables: built.crossFloorCables,
    bounds: {
      x: bMinX - pad,
      y: bMinY - pad,
      width: Math.max(400, bMaxX - bMinX + pad * 2),
      height: Math.max(300, bMaxY - bMinY + pad * 2),
    },
  };
}

/**
 * Builds the Master Site Plan (المخطط العام للمباني ومواقعها) in true 2.5D Isometric view:
 * renders ALL buildings (`subFacilities`) at their campus positions converted directly from
 * their actual engineering floorplans, connected by outdoor inter-building fiber/copper links.
 */
export function buildIsometricCampusScene(params: {
  subFacilities: readonly SubFacility[];
  sites: readonly SiteFloorPlan[];
  options?: IsoBuildOptions;
}): IsoCampusScene {
  const { subFacilities, sites } = params;
  const options = params.options ?? {};
  const rotationDeg = normalizeRotationDeg(options.rotationDeg ?? 0);
  const wallHeight = Math.max(0, Math.min(90, options.wallHeight ?? 34));
  const slabThickness = Math.max(4, Math.min(24, options.slabThickness ?? 8));
  const flushStoryHeight = Math.max(20, wallHeight + slabThickness);
  const floorSpacing = Math.max(
    flushStoryHeight,
    Math.min(240, options.floorSpacing ?? flushStoryHeight)
  );
  const cableRoutingMode: IsoCableRoutingMode = options.cableRoutingMode ?? 'wall';

  // Compute each building's local footprint & non-overlapping master site offset derived from its campus position
  const CAMPUS_WORLD_SCALE = 2.6;
  const total = subFacilities.length;

  interface PlacedBuildingMeta {
    sub: SubFacility;
    bFloors: SiteFloorPlan[];
    localCenter: Point;
    worldOffset: Point;
    campusAnchor: Point;
    resolvedStyle: ResolvedBuildingGraphicStyle;
  }

  const placed: PlacedBuildingMeta[] = subFacilities.map((sub, idx) => {
    const bFloors = sites
      .filter((s) => s.subFacilityId === sub.id)
      .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));

    let lMinX = Infinity;
    let lMinY = Infinity;
    let lMaxX = -Infinity;
    let lMaxY = -Infinity;
    const allEls: Array<{ element: NetworkElement }> = [];
    for (const fl of bFloors) {
      const b = getFloorIntrinsicBounds(fl);
      if (b) {
        lMinX = Math.min(lMinX, b.minX);
        lMinY = Math.min(lMinY, b.minY);
        lMaxX = Math.max(lMaxX, b.maxX);
        lMaxY = Math.max(lMaxY, b.maxY);
      }
      for (const el of fl.elements) {
        if (el.type === 'switch' || el.type === 'fiber' || el.type === 'rack') {
          allEls.push({ element: el });
        }
      }
    }
    if (!Number.isFinite(lMinX)) {
      lMinX = 320;
      lMinY = 200;
      lMaxX = 820;
      lMaxY = 520;
    }
    const localCenter: Point = {
      x: (lMinX + lMaxX) / 2,
      y: (lMinY + lMaxY) / 2,
    };

    const fallbackPos = getDefaultBuildingCampusPosition(idx, total);
    const cx =
      typeof sub.campusX === 'number' && Number.isFinite(sub.campusX)
        ? sub.campusX
        : fallbackPos.x;
    const cy =
      typeof sub.campusY === 'number' && Number.isFinite(sub.campusY)
        ? sub.campusY
        : fallbackPos.y;
    const campusAnchor: Point = {
      x: cx * CAMPUS_WORLD_SCALE,
      y: cy * CAMPUS_WORLD_SCALE,
    };
    const worldOffset: Point = {
      x: campusAnchor.x - localCenter.x,
      y: campusAnchor.y - localCenter.y,
    };

    return {
      sub,
      bFloors,
      localCenter,
      worldOffset,
      campusAnchor,
      resolvedStyle: resolveBuildingGraphicStyle(sub, bFloors, allEls),
    };
  });

  // Compute master campus centroid in world XY space
  let siteMinX = Infinity;
  let siteMinY = Infinity;
  let siteMaxX = -Infinity;
  let siteMaxY = -Infinity;

  placed.forEach((p) => {
    siteMinX = Math.min(siteMinX, p.campusAnchor.x - 420);
    siteMinY = Math.min(siteMinY, p.campusAnchor.y - 320);
    siteMaxX = Math.max(siteMaxX, p.campusAnchor.x + 420);
    siteMaxY = Math.max(siteMaxY, p.campusAnchor.y + 320);
  });
  if (!Number.isFinite(siteMinX)) {
    siteMinX = -600;
    siteMinY = -400;
    siteMaxX = 600;
    siteMaxY = 400;
  }

  const origin: Point = {
    x: (siteMinX + siteMaxX) / 2,
    y: (siteMinY + siteMaxY) / 2,
  };

  let bMinX = Infinity;
  let bMinY = Infinity;
  let bMaxX = -Infinity;
  let bMaxY = -Infinity;
  const includePt = (p: Point) => {
    if (p.x < bMinX) bMinX = p.x;
    if (p.y < bMinY) bMinY = p.y;
    if (p.x > bMaxX) bMaxX = p.x;
    if (p.y > bMaxY) bMaxY = p.y;
  };

  // Build every building in world space
  const buildings: IsoCampusBuildingEntry[] = [];
  const elementWorldPosById = new Map<
    string,
    { x: number; y: number; z: number; subId: string; buildingName: string; element: NetworkElement }
  >();
  let actualWorldMinX = Infinity;
  let actualWorldMinY = Infinity;
  let actualWorldMaxX = -Infinity;
  let actualWorldMaxY = -Infinity;

  placed.forEach((p) => {
    const preset = BUILDING_GRAPHIC_PRESETS[p.resolvedStyle];
    let localBMinX = Infinity;
    let localBMinY = Infinity;
    let localBMaxX = -Infinity;
    let localBMaxY = -Infinity;
    const includeLocal = (pt: Point) => {
      includePt(pt);
      if (pt.x < localBMinX) localBMinX = pt.x;
      if (pt.y < localBMinY) localBMinY = pt.y;
      if (pt.x > localBMaxX) localBMaxX = pt.x;
      if (pt.y > localBMaxY) localBMaxY = pt.y;
    };

    const built = buildFloorLayersForBuilding({
      sortedFloors: p.bFloors,
      allSites: sites,
      origin,
      worldOffset: p.worldOffset,
      rotationDeg,
      wallHeight,
      floorSpacing,
      slabThickness,
      cableRoutingMode,
      wallMaterial: options.wallMaterial ?? 'modern_gypsum',
      includePt: includeLocal,
    });

    const { minX, minY, maxX, maxY } = built.envWorld;
    actualWorldMinX = Math.min(actualWorldMinX, minX);
    actualWorldMinY = Math.min(actualWorldMinY, minY);
    actualWorldMaxX = Math.max(actualWorldMaxX, maxX);
    actualWorldMaxY = Math.max(actualWorldMaxY, maxY);

    // Record world 3D position for every element so outdoor inter-building cables connect cleanly
    built.floors.forEach((fl) => {
      fl.site.elements.forEach((el) => {
        elementWorldPosById.set(el.id, {
          x: el.x + p.worldOffset.x,
          y: el.y + p.worldOffset.y,
          z: fl.baseZ + getEquipmentAttachZ(el, wallHeight),
          subId: p.sub.id,
          buildingName: p.sub.name,
          element: el,
        });
      });
    });

    const plinthPad = 24;
    const plinthPolygon = [
      projectIsoPoint(minX - plinthPad, minY - plinthPad, -slabThickness - 2, origin, rotationDeg),
      projectIsoPoint(maxX + plinthPad, minY - plinthPad, -slabThickness - 2, origin, rotationDeg),
      projectIsoPoint(maxX + plinthPad, maxY + plinthPad, -slabThickness - 2, origin, rotationDeg),
      projectIsoPoint(minX - plinthPad, maxY + plinthPad, -slabThickness - 2, origin, rotationDeg),
    ];
    plinthPolygon.forEach(includeLocal);

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const topZ = Math.max(1, built.floors.length - 1) * floorSpacing + wallHeight + 28;
    const projectedCenter = projectIsoPoint(centerX, centerY, 0, origin, rotationDeg);
    const titleAnchor = projectIsoPoint(centerX, centerY, topZ, origin, rotationDeg);
    includeLocal(titleAnchor);

    buildings.push({
      subFacility: p.sub,
      resolvedStyle: p.resolvedStyle,
      headerColor: preset.headerFill,
      roofColor: preset.roofFill,
      badgeLabel: `${p.sub.name} [${p.sub.code}]`,
      worldOffset: p.worldOffset,
      projectedCenter,
      titleAnchor,
      plinthPolygon,
      floors: built.floors,
      crossFloorCables: built.crossFloorCables,
      depth: isoDepthScore(centerX, centerY, origin, rotationDeg),
      bounds: {
        x: localBMinX - 40,
        y: localBMinY - 40,
        width: Math.max(240, localBMaxX - localBMinX + 80),
        height: Math.max(180, localBMaxY - localBMinY + 80),
      },
    });
  });

  // Sort buildings back-to-front by camera depth so overlapping buildings stack cleanly at any 360° angle
  buildings.sort((a, b) => a.depth - b.depth);

  // Master Site Ground Plane & Engineering Grid
  if (!Number.isFinite(actualWorldMinX)) {
    actualWorldMinX = -600;
    actualWorldMinY = -400;
    actualWorldMaxX = 600;
    actualWorldMaxY = 400;
  }
  const sitePad = 180;
  const gMinX = Math.floor((actualWorldMinX - sitePad) / 100) * 100;
  const gMinY = Math.floor((actualWorldMinY - sitePad) / 100) * 100;
  const gMaxX = Math.ceil((actualWorldMaxX + sitePad) / 100) * 100;
  const gMaxY = Math.ceil((actualWorldMaxY + sitePad) / 100) * 100;
  const groundZ = -slabThickness - 4;

  const siteGroundPolygon = [
    projectIsoPoint(gMinX, gMinY, groundZ, origin, rotationDeg),
    projectIsoPoint(gMaxX, gMinY, groundZ, origin, rotationDeg),
    projectIsoPoint(gMaxX, gMaxY, groundZ, origin, rotationDeg),
    projectIsoPoint(gMinX, gMaxY, groundZ, origin, rotationDeg),
  ];
  siteGroundPolygon.forEach(includePt);

  const siteGridLines: Array<[Point, Point]> = [];
  const gridStep = Math.max(140, Math.round(Math.max(gMaxX - gMinX, gMaxY - gMinY) / 16));
  for (let gx = gMinX; gx <= gMaxX; gx += gridStep) {
    siteGridLines.push([
      projectIsoPoint(gx, gMinY, groundZ, origin, rotationDeg),
      projectIsoPoint(gx, gMaxY, groundZ, origin, rotationDeg),
    ]);
  }
  for (let gy = gMinY; gy <= gMaxY; gy += gridStep) {
    siteGridLines.push([
      projectIsoPoint(gMinX, gy, groundZ, origin, rotationDeg),
      projectIsoPoint(gMaxX, gy, groundZ, origin, rotationDeg),
    ]);
  }

  // Outdoor Inter-Building Links across the Master Site Ground
  const outdoorLinks: IsoCampusOutdoorLink[] = [];
  let linkIdx = 0;
  for (const floor of sites) {
    for (const cable of floor.cables) {
      const srcInfo = elementWorldPosById.get(cable.sourceSwitchId);
      const dstInfo = elementWorldPosById.get(cable.targetElementId);
      if (!srcInfo || !dstInfo) continue;
      if (srcInfo.subId === dstInfo.subId) continue;

      const anchor = resolveCableAnchor(cable, floor.elements, floor, sites);
      const indoorPts = getCableFullPoints(cable, floor.elements, floor, sites);
      const metrics = calculateCableMetrics(
        indoorPts,
        floor.pixelsPerMeter,
        CABLE_SLACK_MULTIPLIER,
        cable.cableType,
        anchor?.verticalMeters ?? 0,
        anchor?.interBuildingMeters ?? DEFAULT_INTER_BUILDING_METERS,
        true
      );
      const cableSpec = getCableTypeSpec(cable.cableType);
      const extMethod =
        cable.extensionMethod ??
        resolveDefaultExtensionMethod(cableSpec.type, true, Boolean(anchor?.isCrossFloor));
      const extSpec = getCableExtensionSpec(extMethod);
      const routeColor = getCableRouteColor(cable, linkIdx, floor.cables);

      const cableZ = extMethod === 'aerial_messenger' ? wallHeight + 18 : groundZ + 3;
      const srcPt = projectIsoPoint(srcInfo.x, srcInfo.y, srcInfo.z, origin, rotationDeg);
      const srcExitPt = projectIsoPoint(srcInfo.x, srcInfo.y, cableZ, origin, rotationDeg);
      const dstEnterPt = projectIsoPoint(dstInfo.x, dstInfo.y, cableZ, origin, rotationDeg);
      const dstPt = projectIsoPoint(dstInfo.x, dstInfo.y, dstInfo.z, origin, rotationDeg);

      const manholePoints: Point[] = (cable.campusWaypoints ?? []).map((wp) =>
        projectIsoPoint(
          wp.x * CAMPUS_WORLD_SCALE,
          wp.y * CAMPUS_WORLD_SCALE,
          cableZ,
          origin,
          rotationDeg
        )
      );

      // Add a crisp orthogonal trench route on ground if no explicit manholes exist
      const midPts: Point[] =
        manholePoints.length > 0
          ? manholePoints
          : [
              projectIsoPoint(
                (srcInfo.x + dstInfo.x) / 2,
                srcInfo.y,
                cableZ,
                origin,
                rotationDeg
              ),
              projectIsoPoint(
                (srcInfo.x + dstInfo.x) / 2,
                dstInfo.y,
                cableZ,
                origin,
                rotationDeg
              ),
            ];

      const fullPoints = [srcPt, srcExitPt, ...midPts, dstEnterPt, dstPt];
      fullPoints.forEach(includePt);

      outdoorLinks.push({
        cable,
        sourceSubId: srcInfo.subId,
        targetSubId: dstInfo.subId,
        sourceBuildingName: srcInfo.buildingName,
        targetBuildingName: dstInfo.buildingName,
        sourceElementName: srcInfo.element.name,
        targetElementName: dstInfo.element.name,
        points: fullPoints,
        manholePoints,
        color: routeColor,
        isFiber: cableSpec.isFiber,
        extensionMethod: extMethod,
        shortLabel: `${cableSpec.shortCode} • ${extSpec.shortLabelAr} • ${roundDecimal(metrics.totalMeters, 1)}م`,
        totalMeters: roundDecimal(metrics.totalMeters, 1),
        exceedsLimit: metrics.exceedsCat6Limit,
      });
      linkIdx += 1;
    }
  }

  if (!Number.isFinite(bMinX)) {
    bMinX = -500;
    bMinY = -400;
    bMaxX = 500;
    bMaxY = 400;
  }

  const pad = 100;
  return {
    origin,
    rotationDeg,
    wallHeight,
    floorSpacing,
    cableRoutingMode,
    siteGroundPolygon,
    siteGridLines,
    buildings,
    outdoorLinks,
    bounds: {
      x: bMinX - pad,
      y: bMinY - pad,
      width: Math.max(500, bMaxX - bMinX + pad * 2),
      height: Math.max(360, bMaxY - bMinY + pad * 2),
    },
  };
}
