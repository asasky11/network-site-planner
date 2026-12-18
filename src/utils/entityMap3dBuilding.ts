import { Point, SiteFloorPlan, SubFacility } from '../types/network';
import { isStairSymbolType } from './staircase';
import { BuildingGraphicPreset, ResolvedBuildingGraphicStyle } from './campusLayout';
import { getRoomElevationLevel } from './roomLayout';

export interface EntityMap3DFacadeFeature {
  kind: 'door' | 'door_double' | 'window' | 'room_bay';
  face: 'left' | 'right';
  quad: Point[];
  canopy?: Point[];
}

export interface EntityMap3DStory {
  floorId: string;
  floorNumber: number;
  floorName: string;
  hasDrawnRooms: boolean;
  leftWall: Point[];
  rightWall: Point[];
  features: EntityMap3DFacadeFeature[];
}

export interface EntityMap3DRoofBox {
  kind: 'penthouse' | 'hvac' | 'partial_story';
  topFace: Point[];
  leftFace: Point[];
  rightFace: Point[];
}

export interface EntityMap3DBuildingModel {
  subFacilityId: string;
  hasFootprint: boolean;
  hasBuiltDetails: boolean;
  footprintWidthM: number;
  footprintDepthM: number;
  roomsCount: number;
  partialUpperRoomsCount: number;
  doorsCount: number;
  windowsCount: number;
  hvacCount: number;
  hasBulkhead: boolean;
  hasFiberMast: boolean;
  detailSummaryAr: string;
  /** Soft isometric ground shadow polygon in local coordinates centered at (0, 0) */
  shadowPolygon: Point[];
  /** Concrete base plinth slab in local coordinates */
  plinthTop: Point[];
  plinthLeft: Point[];
  plinthRight: Point[];
  /** Stacked 3D exterior floor stories from Ground Floor to Top Floor */
  stories: EntityMap3DStory[];
  /** Top 3D roof face polygon */
  roofFace: Point[];
  /** Real rooftop structures derived from elevator/staircase/hvac symbols in the floorplan */
  roofBoxes: EntityMap3DRoofBox[];
  /** Optional telecom mast points [base, top] if building has fiber/core equipment */
  fiberMast?: [Point, Point];
  /** Ground-level Exterior Fiber/Network Entry Demarcation Box center in local coordinates */
  entryDemarcPoint: Point;
  /** Local Y of the top-most roof apex for placing hub badges */
  topApexY: number;
  /** Local Y of the bottom-most plinth corner for placing the building nameplate */
  bottomApexY: number;
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

function isoLocal(x: number, y: number, z: number): Point {
  return {
    x: Number(((x - y) * COS30).toFixed(2)),
    y: Number(((x + y) * SIN30 - z).toFixed(2)),
  };
}

function makeMiniPrism(
  cx: number,
  cy: number,
  baseZ: number,
  halfW: number,
  halfD: number,
  height: number
): { topFace: Point[]; leftFace: Point[]; rightFace: Point[] } {
  const x0 = cx - halfW;
  const x1 = cx + halfW;
  const y0 = cy - halfD;
  const y1 = cy + halfD;
  const z0 = baseZ;
  const z1 = baseZ + height;
  const tNW = isoLocal(x0, y0, z1);
  const tNE = isoLocal(x1, y0, z1);
  const tSE = isoLocal(x1, y1, z1);
  const tSW = isoLocal(x0, y1, z1);
  const bNE = isoLocal(x1, y0, z0);
  const bSE = isoLocal(x1, y1, z0);
  const bSW = isoLocal(x0, y1, z0);
  return {
    topFace: [tNW, tNE, tSE, tSW],
    leftFace: [tSW, tSE, bSE, bSW],
    rightFace: [tNE, tSE, bSE, bNE],
  };
}

/**
 * Generates a true 3D Isometric Exterior-Only Architectural Model of a building on the Entity Map
 * directly from the building's REAL floorplan details (`buildingFootprint`, `rooms`, `doors`,
 * `windows`, `elevators`, `staircases`, `hvac_unit`, `floors`, and `fiber` infrastructure).
 * Interior rooms stay concealed (exterior view only), while exterior doors/exits, windows,
 * story height, footprint proportions, and rooftop equipment appear dynamically as added in the plan.
 */
export function buildEntityMap3DBuildingModel(params: {
  subFacility: SubFacility;
  floors: readonly SiteFloorPlan[];
  resolvedStyle: ResolvedBuildingGraphicStyle;
  preset: BuildingGraphicPreset;
  isHub: boolean;
}): EntityMap3DBuildingModel {
  const { subFacility, floors, resolvedStyle, isHub } = params;
  const sortedFloors = [...floors].sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));

  // 1. Inspect real building footprint & details across all floors
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasFootprint = false;
  let roomsCount = 0;
  let doorsCount = 0;
  let windowsCount = 0;
  let hvacCount = 0;
  let hasBulkhead = false;
  let hasFiber = false;
  let ppm = 25;

  const hvacRelPositions: Array<{ u: number; v: number }> = [];
  const bulkheadRelPositions: Array<{ u: number; v: number }> = [];

  for (const fl of sortedFloors) {
    ppm = fl.pixelsPerMeter || ppm;
    if (fl.buildingFootprint) {
      hasFootprint = true;
      minX = Math.min(minX, fl.buildingFootprint.x);
      minY = Math.min(minY, fl.buildingFootprint.y);
      maxX = Math.max(maxX, fl.buildingFootprint.x + fl.buildingFootprint.width);
      maxY = Math.max(maxY, fl.buildingFootprint.y + fl.buildingFootprint.height);
    }
    roomsCount += fl.rooms.length;
    for (const r of fl.rooms) {
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
      if (r.zoneKind === 'entrance') doorsCount += 1;
    }
    for (const w of fl.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxX = Math.max(maxX, w.x1, w.x2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
    for (const el of fl.elements) {
      if (el.type === 'fiber') hasFiber = true;
    }
    for (const sym of fl.buildingSymbols ?? []) {
      if (sym.symbolType === 'door_single' || sym.symbolType === 'door_double') doorsCount += 1;
      else if (sym.symbolType === 'window') windowsCount += 1;
      else if (sym.symbolType === 'hvac_unit') hvacCount += 1;
      else if (sym.symbolType === 'elevator' || isStairSymbolType(sym.symbolType))
        hasBulkhead = true;
    }
  }

  const hasValidEnvelope = Number.isFinite(minX) && Number.isFinite(maxX) && maxX - minX > 20 && maxY - minY > 20;
  const envMinX = hasValidEnvelope ? minX : 220;
  const envMinY = hasValidEnvelope ? minY : 160;
  const envW = hasValidEnvelope ? maxX - minX : 620;
  const envH = hasValidEnvelope ? maxY - minY : 400;

  const hasExplicitExteriorDims =
    typeof subFacility.exteriorWidthM === 'number' &&
    subFacility.exteriorWidthM > 0 &&
    typeof subFacility.exteriorDepthM === 'number' &&
    subFacility.exteriorDepthM > 0;

  if (hasExplicitExteriorDims) {
    hasFootprint = true;
  }

  const footprintWidthM = hasExplicitExteriorDims
    ? Math.round(subFacility.exteriorWidthM! * 10) / 10
    : Math.round((envW / ppm) * 10) / 10;
  const footprintDepthM = hasExplicitExteriorDims
    ? Math.round(subFacility.exteriorDepthM! * 10) / 10
    : Math.round((envH / ppm) * 10) / 10;

  // Map real footprint aspect ratio cleanly to miniature 3D isometric building dimensions
  const aspect = Math.max(0.55, Math.min(1.9, footprintWidthM / Math.max(1, footprintDepthM)));
  const baseSpan = isHub ? 62 : hasValidEnvelope || hasExplicitExteriorDims ? 56 : 44;
  const halfW = Math.round((baseSpan * Math.sqrt(aspect)) / 2);
  const halfD = Math.round((baseSpan / Math.sqrt(aspect)) / 2);

  // Story count reflects real floors in the building (clamped cleanly for map readability)
  const effectiveFloors: SiteFloorPlan[] =
    sortedFloors.length > 0
      ? sortedFloors.slice(0, 6)
      : Array.from({ length: Math.max(1, Math.min(4, subFacility.floorsCount || 1)) }, (_, i) => ({
          id: `placeholder-${subFacility.id}-${i}`,
          floorNumber: i + 1,
          name: i === 0 ? 'الدور الأرضي' : `الدور ${i}`,
          siteCode: subFacility.code,
          plannedRoomsCount: 0,
          plannedDesksCount: 0,
          floorplanUrl: null,
          floorplanOpacity: 0.9,
          pixelsPerMeter: 25,
          rooms: [],
          desks: [],
          elements: [],
          cables: [],
          walls: [],
          buildingSymbols: [],
        }));

  const storyH = effectiveFloors.length >= 4 ? 15 : 19;
  const plinthH = 5;

  // Ground shadow & concrete base plinth
  const shadowPolygon = [
    isoLocal(-halfW - 6, -halfD - 4, -plinthH - 2),
    isoLocal(halfW + 10, -halfD - 4, -plinthH - 2),
    isoLocal(halfW + 10, halfD + 8, -plinthH - 2),
    isoLocal(-halfW - 6, halfD + 8, -plinthH - 2),
  ];
  const plinth = makeMiniPrism(0, 0, -plinthH, halfW + 4, halfD + 4, plinthH);

  // Helper to project a rectangle on either front-left (+Y face, x varies) or front-right (+X face, y varies)
  const projectFaceQuad = (
    face: 'left' | 'right',
    t0: number,
    t1: number,
    z0: number,
    z1: number
  ): Point[] => {
    if (face === 'left') {
      const xA = -halfW + (t0 * 2 * halfW);
      const xB = -halfW + (t1 * 2 * halfW);
      return [
        isoLocal(xA, halfD, z0),
        isoLocal(xB, halfD, z0),
        isoLocal(xB, halfD, z1),
        isoLocal(xA, halfD, z1),
      ];
    }
    const yA = -halfD + (t0 * 2 * halfD);
    const yB = -halfD + (t1 * 2 * halfD);
    return [
      isoLocal(halfW, yA, z0),
      isoLocal(halfW, yB, z0),
      isoLocal(halfW, yB, z1),
      isoLocal(halfW, yA, z1),
    ];
  };

  // Build stacked 3D exterior stories
  const stories: EntityMap3DStory[] = effectiveFloors.map((fl, fIdx) => {
    const z0 = fIdx * storyH;
    const z1 = z0 + storyH;
    const leftWall = projectFaceQuad('left', 0, 1, z0, z1);
    const rightWall = projectFaceQuad('right', 0, 1, z0, z1);
    const features: EntityMap3DFacadeFeature[] = [];

    // 1. Real Doors / Exits from floorplan symbols & entrance rooms
    const floorDoors = (fl.buildingSymbols ?? []).filter(
      (s) => s.symbolType === 'door_single' || s.symbolType === 'door_double'
    );
    const entranceRooms = fl.rooms.filter((r) => r.zoneKind === 'entrance');

    floorDoors.forEach((sym) => {
      const u = Math.max(0.12, Math.min(0.88, (sym.x - envMinX) / Math.max(1, envW)));
      const v = Math.max(0.12, Math.min(0.88, (sym.y - envMinY) / Math.max(1, envH)));
      // Place door on whichever visible exterior wall (south/+Y or east/+X) it is closest to
      const distToSouth = Math.abs(1 - v);
      const distToEast = Math.abs(1 - u);
      const face: 'left' | 'right' = distToSouth <= distToEast ? 'left' : 'right';
      const tCenter = face === 'left' ? u : v;
      const halfSpan = sym.symbolType === 'door_double' ? 0.13 : 0.085;
      const t0 = Math.max(0.08, tCenter - halfSpan);
      const t1 = Math.min(0.92, tCenter + halfSpan);
      const doorTop = z0 + Math.min(storyH - 3, 12.5);
      features.push({
        kind: sym.symbolType === 'door_double' ? 'door_double' : 'door',
        face,
        quad: projectFaceQuad(face, t0, t1, z0, doorTop),
        canopy: projectFaceQuad(face, Math.max(0.05, t0 - 0.03), Math.min(0.95, t1 + 0.03), doorTop, doorTop + 2.2),
      });
    });

    entranceRooms.forEach((rm) => {
      const u = Math.max(0.16, Math.min(0.84, (rm.x + rm.width / 2 - envMinX) / Math.max(1, envW)));
      const doorTop = z0 + Math.min(storyH - 3, 13);
      features.push({
        kind: 'door_double',
        face: 'left',
        quad: projectFaceQuad('left', Math.max(0.1, u - 0.12), Math.min(0.9, u + 0.12), z0, doorTop),
        canopy: projectFaceQuad('left', Math.max(0.06, u - 0.15), Math.min(0.94, u + 0.15), doorTop, doorTop + 2.4),
      });
    });

    // 2. Real Windows from floorplan symbols
    const floorWindows = (fl.buildingSymbols ?? []).filter((s) => s.symbolType === 'window');
    floorWindows.forEach((sym) => {
      const u = Math.max(0.1, Math.min(0.9, (sym.x - envMinX) / Math.max(1, envW)));
      const v = Math.max(0.1, Math.min(0.9, (sym.y - envMinY) / Math.max(1, envH)));
      const face: 'left' | 'right' = Math.abs(1 - v) <= Math.abs(1 - u) ? 'left' : 'right';
      const tCenter = face === 'left' ? u : v;
      features.push({
        kind: 'window',
        face,
        quad: projectFaceQuad(
          face,
          Math.max(0.07, tCenter - 0.07),
          Math.min(0.93, tCenter + 0.07),
          z0 + 5,
          z0 + Math.max(9, storyH - 4.5)
        ),
      });
    });

    // 3. Subtle exterior architectural bays reflecting drawn rooms (only if rooms exist on this floor & no explicit windows)
    if (fl.rooms.length > 0 && floorWindows.length === 0) {
      const leftBays = Math.max(2, Math.min(4, Math.ceil(fl.rooms.length / 2)));
      const rightBays = Math.max(2, Math.min(3, Math.ceil(fl.rooms.length / 3)));
      for (let i = 0; i < leftBays; i += 1) {
        const t0 = 0.1 + (i * 0.8) / leftBays + 0.03;
        const t1 = 0.1 + ((i + 1) * 0.8) / leftBays - 0.03;
        // Don't draw bay directly over a ground door
        if (fIdx === 0 && features.some((ft) => ft.face === 'left')) continue;
        features.push({
          kind: 'room_bay',
          face: 'left',
          quad: projectFaceQuad('left', t0, t1, z0 + 5.5, z0 + Math.max(10, storyH - 4.5)),
        });
      }
      for (let i = 0; i < rightBays; i += 1) {
        const t0 = 0.12 + (i * 0.76) / rightBays + 0.03;
        const t1 = 0.12 + ((i + 1) * 0.76) / rightBays - 0.03;
        features.push({
          kind: 'room_bay',
          face: 'right',
          quad: projectFaceQuad('right', t0, t1, z0 + 5.5, z0 + Math.max(10, storyH - 4.5)),
        });
      }
    }

    // Collect rooftop equipment relative coords from symbols
    for (const sym of fl.buildingSymbols ?? []) {
      const u = Math.max(0.18, Math.min(0.82, (sym.x - envMinX) / Math.max(1, envW)));
      const v = Math.max(0.18, Math.min(0.82, (sym.y - envMinY) / Math.max(1, envH)));
      if (sym.symbolType === 'hvac_unit' && hvacRelPositions.length < 4) {
        hvacRelPositions.push({ u, v });
      } else if (
        (sym.symbolType === 'elevator' || isStairSymbolType(sym.symbolType)) &&
        bulkheadRelPositions.length < 2
      ) {
        bulkheadRelPositions.push({ u, v });
      }
    }

    return {
      floorId: fl.id,
      floorNumber: fl.floorNumber ?? fIdx + 1,
      floorName: fl.name,
      hasDrawnRooms: fl.rooms.length > 0,
      leftWall,
      rightWall,
      features,
    };
  });

  const roofZ = effectiveFloors.length * storyH;
  const roofFace = [
    isoLocal(-halfW, -halfD, roofZ),
    isoLocal(halfW, -halfD, roofZ),
    isoLocal(halfW, halfD, roofZ),
    isoLocal(-halfW, halfD, roofZ),
  ];

  // Dynamic 3D Rooftop Equipment & Stepped Partial Upper-Floor Rooms derived from the floorplan
  const roofBoxes: EntityMap3DRoofBox[] = [];

  // Stepped partial 2nd-floor (or higher) rooms built on top of lower rooms in part of the building
  const topFloorForPartial = effectiveFloors[effectiveFloors.length - 1];
  const elevatedPartialRooms = (topFloorForPartial?.rooms ?? [])
    .filter((rm) => getRoomElevationLevel(rm) > 0)
    .sort((a, b) => getRoomElevationLevel(a) - getRoomElevationLevel(b));
  let maxPartialStoryTopZ = roofZ;
  elevatedPartialRooms.forEach((rm) => {
    const lvl = getRoomElevationLevel(rm);
    const u0 = Math.max(0.03, Math.min(0.95, (rm.x - envMinX) / Math.max(1, envW)));
    const v0 = Math.max(0.03, Math.min(0.95, (rm.y - envMinY) / Math.max(1, envH)));
    const u1 = Math.max(u0 + 0.08, Math.min(0.97, (rm.x + rm.width - envMinX) / Math.max(1, envW)));
    const v1 = Math.max(v0 + 0.08, Math.min(0.97, (rm.y + rm.height - envMinY) / Math.max(1, envH)));
    const cx = -halfW + ((u0 + u1) / 2) * 2 * halfW;
    const cy = -halfD + ((v0 + v1) / 2) * 2 * halfD;
    const boxHalfW = Math.max(7, ((u1 - u0) * 2 * halfW) / 2);
    const boxHalfD = Math.max(6, ((v1 - v0) * 2 * halfD) / 2);
    const baseZForPartial = roofZ + (lvl - 1) * storyH;
    const prism = makeMiniPrism(cx, cy, baseZForPartial, boxHalfW, boxHalfD, storyH);
    roofBoxes.push({ kind: 'partial_story', ...prism });
    maxPartialStoryTopZ = Math.max(maxPartialStoryTopZ, baseZForPartial + storyH);
  });

  bulkheadRelPositions.forEach((pos) => {
    const bx = -halfW + pos.u * 2 * halfW;
    const by = -halfD + pos.v * 2 * halfD;
    const prism = makeMiniPrism(bx, by, roofZ, 9, 8, 9);
    roofBoxes.push({ kind: 'penthouse', ...prism });
  });
  hvacRelPositions.forEach((pos) => {
    const hx = -halfW + pos.u * 2 * halfW;
    const hy = -halfD + pos.v * 2 * halfD;
    const prism = makeMiniPrism(hx, hy, roofZ, 5.5, 4.5, 4.5);
    roofBoxes.push({ kind: 'hvac', ...prism });
  });

  const hasFiberMast = hasFiber || resolvedStyle === 'core_hub' || isHub;
  const fiberMast: [Point, Point] | undefined = hasFiberMast
    ? [
        isoLocal(-halfW * 0.45, -halfD * 0.45, roofZ),
        isoLocal(-halfW * 0.45, -halfD * 0.45, Math.max(roofZ, maxPartialStoryTopZ) + 18),
      ]
    : undefined;

  const entryDemarcPoint = isoLocal(halfW, halfD * 0.45, 3);
  const topApexY = isoLocal(
    -halfW,
    -halfD,
    Math.max(roofZ, maxPartialStoryTopZ) + (hasFiberMast ? 20 : hasBulkhead ? 12 : 4)
  ).y;
  const bottomApexY = isoLocal(halfW + 4, halfD + 4, -plinthH).y;

  const partialUpperRoomsCount = elevatedPartialRooms.length;
  const hasBuiltDetails =
    hasFootprint ||
    roomsCount > 0 ||
    partialUpperRoomsCount > 0 ||
    doorsCount > 0 ||
    windowsCount > 0 ||
    hvacCount > 0 ||
    hasBulkhead;

  const summaryParts: string[] = [];
  if (hasFootprint || roomsCount > 0) {
    summaryParts.push(`${Math.round(footprintWidthM)}×${Math.round(footprintDepthM)}م`);
  }
  if (roomsCount > 0) summaryParts.push(`${roomsCount} غرفة`);
  if (partialUpperRoomsCount > 0) summaryParts.push(`+${partialUpperRoomsCount} دور ثانٍ جزئي`);
  if (doorsCount > 0) summaryParts.push(`${doorsCount} مخرج`);
  if (windowsCount > 0) summaryParts.push(`${windowsCount} نافذة`);
  if (hvacCount > 0) summaryParts.push(`${hvacCount} تكييف`);
  const detailSummaryAr =
    summaryParts.length > 0 ? summaryParts.join(' • ') : 'مسطح افتراضي — أضف تفاصيل المخطط';

  return {
    subFacilityId: subFacility.id,
    hasFootprint,
    hasBuiltDetails,
    footprintWidthM,
    footprintDepthM,
    roomsCount,
    partialUpperRoomsCount,
    doorsCount,
    windowsCount,
    hvacCount,
    hasBulkhead,
    hasFiberMast,
    detailSummaryAr,
    shadowPolygon,
    plinthTop: plinth.topFace,
    plinthLeft: plinth.leftFace,
    plinthRight: plinth.rightFace,
    stories,
    roofFace,
    roofBoxes,
    fiberMast,
    entryDemarcPoint,
    topApexY,
    bottomApexY,
  };
}
