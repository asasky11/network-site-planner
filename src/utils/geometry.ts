import {
  ArchitecturalWall,
  BuildingFootprint,
  BuildingSymbol,
  CableExtensionMethod,
  CableLink,
  CableType,
  CanvasAnnotation,
  FloorRoom,
  NetworkElement,
  Point,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  DEFAULT_INTER_BUILDING_METERS,
  getCableExtensionSpec,
  getCableTypeSpec,
} from '../data/fiberCatalog';
import { formatDecimal } from './numberFormat';
import {
  resolveRoomExtensionWingId,
  resolveSymbolExtensionWingId,
} from './buildingExtensions';
import { computeBuiltOnlyFootprint } from './footprintTrim';

export const CORE_NETWORK_LABEL_TYPES: readonly NetworkElement['type'][] = [
  'rack',
  'switch',
  'server',
  'wallJack',
  'wifiAp',
  'fiber',
];

/**
 * Resolves default canvas label visibility:
 * - Core network components (`rack`, `switch`, `wallJack`, `wifiAp`, `fiber`) default to `true`.
 * - Other engineering elements (`computer`, `printer`) and building symbols default to `false`
 *   unless explicitly overridden via `labelStyle.visible` or global `showAllLabels`.
 */
export function isElementLabelVisible(
  el: Pick<NetworkElement, 'type' | 'labelStyle'>,
  showAllLabels = false
): boolean {
  if (el.labelStyle?.visible !== undefined) return el.labelStyle.visible;
  if (showAllLabels) return true;
  return (CORE_NETWORK_LABEL_TYPES as readonly string[]).includes(el.type);
}

export function isBuildingSymbolLabelVisible(
  sym: Pick<BuildingSymbol, 'labelStyle'>,
  showAllLabels = false
): boolean {
  if (sym.labelStyle?.visible !== undefined) return sym.labelStyle.visible;
  return Boolean(showAllLabels);
}

export const CAT6_MAX_METERS = 90;
export const CABLE_SLACK_MULTIPLIER = 1.15;
export const DEFAULT_FLOOR_HEIGHT_METERS = 3.5;

export const CABLE_ROUTE_COLORS: readonly string[] = [
  '#0284c7', // أزرق
  '#059669', // أخضر زمردي
  '#d97706', // كهرماني
  '#7c3aed', // بنفسجي
  '#db2777', // وردي غامق
  '#0f766e', // فيروزي
  '#ea580c', // برتقالي
  '#4338ca', // نيلي
  '#65a30d', // زيتوني
  '#0369a1', // أزرق داكن
  '#9333ea', // أرجواني
  '#be123c', // قرمزي
];

/**
 * Resolves a distinct high-contrast color for each cable route so neighboring runs stand apart.
 */
export function getCableRouteColor(
  cable: Pick<CableLink, 'id' | 'color'>,
  index?: number,
  allCables?: readonly Pick<CableLink, 'id' | 'color'>[]
): string {
  if (cable.color) return cable.color;
  if (typeof index === 'number' && index >= 0) {
    return CABLE_ROUTE_COLORS[index % CABLE_ROUTE_COLORS.length];
  }
  if (allCables) {
    const foundIdx = allCables.findIndex((c) => c.id === cable.id);
    if (foundIdx >= 0) {
      return CABLE_ROUTE_COLORS[foundIdx % CABLE_ROUTE_COLORS.length];
    }
  }
  let hash = 0;
  for (let i = 0; i < cable.id.length; i += 1) {
    hash = (hash * 31 + cable.id.charCodeAt(i)) >>> 0;
  }
  return CABLE_ROUTE_COLORS[hash % CABLE_ROUTE_COLORS.length];
}

/**
 * Picks the next unused distinct color from CABLE_ROUTE_COLORS when drawing or connecting a route.
 */
export function pickNextCableColor(existingCables: readonly Pick<CableLink, 'id' | 'color'>[]): string {
  const used = new Set(existingCables.map((c, idx) => getCableRouteColor(c, idx, existingCables)));
  const unused = CABLE_ROUTE_COLORS.find((clr) => !used.has(clr));
  return unused ?? CABLE_ROUTE_COLORS[existingCables.length % CABLE_ROUTE_COLORS.length];
}

export function distancePx(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

export function polylineLengthPx(points: Point[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distancePx(points[i - 1], points[i]);
  }
  return total;
}

export function pixelsToMeters(pixels: number, pixelsPerMeter: number): number {
  const safeScale = pixelsPerMeter > 0 ? pixelsPerMeter : 25;
  return pixels / safeScale;
}

export function metersToPixels(meters: number, pixelsPerMeter: number): number {
  const safeScale = pixelsPerMeter > 0 ? pixelsPerMeter : 25;
  return meters * safeScale;
}

export interface CableMetrics {
  rawMeters: number;
  horizontalMeters: number;
  verticalMeters: number;
  interBuildingMeters: number;
  isCrossFloor: boolean;
  isCrossBuilding: boolean;
  totalMeters: number;
  maxMeters: number;
  isFiber: boolean;
  exceedsCat6Limit: boolean;
}

export function calculateCableMetrics(
  points: Point[],
  pixelsPerMeter: number,
  slackMultiplier: number = CABLE_SLACK_MULTIPLIER,
  cableType: CableType = 'Cat6',
  extraVerticalMeters: number = 0,
  extraInterBuildingMeters: number = 0,
  isCrossBuildingLink: boolean = false,
  isSameRackPatch: boolean = false
): CableMetrics {
  const px = polylineLengthPx(points);
  const rawHorizontalMeters = pixelsToMeters(px, pixelsPerMeter);
  // Intra-rack patch cords between stacked switches/servers in the same cabinet always use at least 0.5m
  const horizontalMeters =
    isSameRackPatch && rawHorizontalMeters < 0.5 ? 0.5 : rawHorizontalMeters;
  const verticalMeters = Math.max(0, extraVerticalMeters);
  const interBuildingMeters = Math.max(0, extraInterBuildingMeters);
  const rawMeters = horizontalMeters + verticalMeters + interBuildingMeters;
  const totalMeters = rawMeters * slackMultiplier;
  const spec = getCableTypeSpec(cableType);
  return {
    rawMeters,
    horizontalMeters,
    verticalMeters,
    interBuildingMeters,
    isCrossFloor: verticalMeters > 0,
    isCrossBuilding: isCrossBuildingLink || interBuildingMeters > 0,
    totalMeters,
    maxMeters: spec.maxMeters,
    isFiber: spec.isFiber,
    exceedsCat6Limit: totalMeters > spec.maxMeters,
  };
}

export function formatCableLengthLabel(
  metrics: Pick<
    CableMetrics,
    'totalMeters' | 'maxMeters' | 'isFiber' | 'exceedsCat6Limit' | 'isCrossFloor'
  > & { isCrossBuilding?: boolean },
  cableType?: CableType,
  extensionMethod?: CableExtensionMethod
): string {
  const spec = getCableTypeSpec(cableType);
  const suffix = spec.isFiber || spec.type !== 'Cat6' ? ` ${spec.shortCode}` : '';
  const extTag =
    metrics.isCrossBuilding && extensionMethod
      ? ` • ${getCableExtensionSpec(extensionMethod).shortLabelAr}`
      : extensionMethod &&
        extensionMethod !== 'indoor_tray' &&
        extensionMethod !== 'riser_vertical'
      ? ` • ${getCableExtensionSpec(extensionMethod).shortCode}`
      : '';
  const verticalTag = metrics.isCrossBuilding ? '⇄ ' : metrics.isCrossFloor ? '⇅ ' : '';
  const formattedMeters = formatDecimal(metrics.totalMeters, 1);
  if (metrics.exceedsCat6Limit) {
    return `! ${verticalTag}${formattedMeters}m${suffix}${extTag} >${metrics.maxMeters}m`;
  }
  return `${verticalTag}${formattedMeters}m${suffix}${extTag}`;
}

export function findBuildingSiblingSites(
  currentSite: SiteFloorPlan,
  allSites?: readonly SiteFloorPlan[]
): SiteFloorPlan[] {
  if (!allSites || allSites.length === 0) return [currentSite];
  const siblings = currentSite.subFacilityId
    ? allSites.filter((s) => s.subFacilityId === currentSite.subFacilityId)
    : allSites.filter((s) => s.id === currentSite.id);
  return siblings.length > 0 ? siblings : [currentSite];
}

/**
 * Finds the structural base/reference floor (typically Floor 1 / Ground Floor) beneath an upper floor
 * within the same building so upper stories can display the base floor's footprint & structural walls
 * as a ghost alignment underlay. Returns `null` when `activeSite` is already the lowest floor.
 */
export function findReferenceBaseFloor(
  activeSite: SiteFloorPlan,
  allSites?: readonly SiteFloorPlan[]
): SiteFloorPlan | null {
  if (!allSites || allSites.length === 0) return null;
  const activeNum = activeSite.floorNumber ?? 1;
  const siblings = findBuildingSiblingSites(activeSite, allSites);
  const lowerFloors = siblings
    .filter((s) => s.id !== activeSite.id && (s.floorNumber ?? 1) < activeNum)
    .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));

  if (lowerFloors.length === 0) return null;

  const firstFloor = lowerFloors[0];
  const hasStructure = (fl: SiteFloorPlan) =>
    Boolean(fl.buildingFootprint) || fl.rooms.length > 0 || fl.walls.length > 0;

  if (hasStructure(firstFloor)) return firstFloor;
  return lowerFloors.find(hasStructure) ?? firstFloor;
}

/**
 * Computes the exact flush (0px padding) outer bounding rectangle enclosing all drawn
 * rooms (including polygon `outlinePoints`) and architectural walls on a floor.
 * Returns null if the floor has no drawn rooms or walls yet.
 */
export function computeExactBuildingBoundsFootprint(
  floor: SiteFloorPlan,
  padding = 0,
  includeSymbolsEvenWhenEmpty = false,
  includeExtensionWings = false
): BuildingFootprint | null {
  // When flush (0px padding), compute the exact tight built-structure polygon union
  // so empty L/U/stepped corners, angled cutouts, courtyards & gaps are completely removed!
  if (padding === 0) {
    const builtOnly = computeBuiltOnlyFootprint(floor, {
      includeSymbolsEvenWhenEmpty,
      includeExtensionWings,
    });
    if (builtOnly) return builtOnly;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const extensions = floor.buildingExtensions ?? [];

  for (const r of floor.rooms) {
    if (
      !includeExtensionWings &&
      extensions.length > 0 &&
      resolveRoomExtensionWingId(r, extensions, floor.buildingFootprint) !== null
    ) {
      continue;
    }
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

  for (const w of floor.walls) {
    minX = Math.min(minX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxX = Math.max(maxX, w.x1, w.x2);
    maxY = Math.max(maxY, w.y1, w.y2);
  }

  // Include floor-area-consuming building accessories (staircases, stairwells, elevators, columns, etc.) as building pieces
  const shouldIncludeAccessories =
    includeSymbolsEvenWhenEmpty ||
    floor.rooms.length > 0 ||
    floor.walls.length > 0 ||
    Boolean(floor.buildingFootprint);
  if (shouldIncludeAccessories) {
    for (const sym of floor.buildingSymbols ?? []) {
      if (
        sym.symbolType === 'door_single' ||
        sym.symbolType === 'door_double' ||
        sym.symbolType === 'window'
      ) {
        continue;
      }
      if (
        !includeExtensionWings &&
        extensions.length > 0 &&
        resolveSymbolExtensionWingId(sym, extensions, floor.buildingFootprint, floor.rooms) !== null
      ) {
        continue;
      }
      const hw = Math.max(1, sym.width) / 2;
      const hh = Math.max(1, sym.height) / 2;
      minX = Math.min(minX, sym.x - hw);
      minY = Math.min(minY, sym.y - hh);
      maxX = Math.max(maxX, sym.x + hw);
      maxY = Math.max(maxY, sym.y + hh);
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  const width = Math.max(40, Math.round(maxX - minX + padding * 2));
  const height = Math.max(40, Math.round(maxY - minY + padding * 2));
  return {
    x: Math.round(minX - padding),
    y: Math.round(minY - padding),
    width,
    height,
    name: floor.buildingFootprint?.name || 'مسطح البناء',
    ...(floor.buildingFootprint?.openSpace
      ? { openSpace: { ...floor.buildingFootprint.openSpace } }
      : {}),
  };
}

/**
 * Resolves the concrete structural footprint rectangle for a floor:
 * returns its explicit `buildingFootprint`, or computes an exact structural bounding slab
 * enclosing its drawn rooms and walls (flush at 0px padding by default).
 */
export function resolveFloorStructuralFootprint(
  floor: SiteFloorPlan,
  fallbackPadding = 0
): BuildingFootprint | null {
  if (floor.buildingFootprint) {
    return {
      ...floor.buildingFootprint,
      ...(floor.buildingFootprint.outlinePoints
        ? { outlinePoints: floor.buildingFootprint.outlinePoints.map((pt) => ({ ...pt })) }
        : {}),
      ...(floor.buildingFootprint.outlinePolygons
        ? {
            outlinePolygons: floor.buildingFootprint.outlinePolygons.map((poly) =>
              poly.map((pt) => ({ ...pt }))
            ),
          }
        : {}),
      ...(floor.buildingFootprint.outlineHoles
        ? {
            outlineHoles: floor.buildingFootprint.outlineHoles.map((hole) =>
              hole.map((pt) => ({ ...pt }))
            ),
          }
        : {}),
      ...(floor.buildingFootprint.angledFacade
        ? { angledFacade: { ...floor.buildingFootprint.angledFacade } }
        : {}),
      ...(floor.buildingFootprint.openSpace
        ? { openSpace: { ...floor.buildingFootprint.openSpace } }
        : {}),
    };
  }
  return computeExactBuildingBoundsFootprint(floor, fallbackPadding);
}

/**
 * Keeps a floor's `buildingFootprint` strictly matching the building's built structure:
 * - If `autoFitToBounds` is true (and not a manually designed exterior angled facade),
 *   recomputes the exact built-only polygon(s) (0px margin, zero empty corners/gaps).
 * - Manually sized footprints & custom exterior angled polygons stay pinned until user trims them.
 */
export function syncFootprintWithFloorStructure(
  floor: SiteFloorPlan
): BuildingFootprint | null | undefined {
  const fp = floor.buildingFootprint;
  if (!fp) return fp;

  if (fp.autoFitToBounds && !fp.angledFacade) {
    const exact = computeExactBuildingBoundsFootprint(floor, 0);
    if (!exact) return fp;
    return {
      ...exact,
      name: fp.name || 'مسطح البناء',
      autoFitToBounds: true,
      ...(fp.openSpace ? { openSpace: { ...fp.openSpace } } : {}),
    };
  }

  // Manually entered rectangular or angled exterior slab: strictly pin user's entered shape!
  return fp;
}

export interface ResolvedBuildingElement {
  element: NetworkElement;
  floor: SiteFloorPlan;
  isCrossFloor: boolean;
  isCrossBuilding: boolean;
}

/**
 * Resolves an element ID on the active floor first, then across sibling floors
 * within the same building (subFacilityId), and finally across other buildings
 * in the entity/project for Switch-to-Switch cross-building links.
 */
export function resolveBuildingElement(
  elementId: string,
  currentSite: SiteFloorPlan,
  allSites?: readonly SiteFloorPlan[]
): ResolvedBuildingElement | null {
  if (!elementId) return null;
  const local = currentSite.elements.find((el) => el.id === elementId);
  if (local) {
    return { element: local, floor: currentSite, isCrossFloor: false, isCrossBuilding: false };
  }
  const siblings = findBuildingSiblingSites(currentSite, allSites);
  for (const sf of siblings) {
    if (sf.id === currentSite.id) continue;
    const hit = sf.elements.find((el) => el.id === elementId);
    if (hit) {
      return { element: hit, floor: sf, isCrossFloor: true, isCrossBuilding: false };
    }
  }
  if (allSites && allSites.length > 0) {
    const siblingIds = new Set(siblings.map((s) => s.id));
    for (const sf of allSites) {
      if (siblingIds.has(sf.id)) continue;
      const hit = sf.elements.find((el) => el.id === elementId);
      if (hit) {
        return { element: hit, floor: sf, isCrossFloor: false, isCrossBuilding: true };
      }
    }
  }
  return null;
}

export const FLOORPLAN_SHEET_CENTER: Point = { x: 600, y: 380 };

export interface FloorIntrinsicBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

/**
 * Computes the intrinsic bounding box and center point `(cx, cy)` of a floor's own local geometry
 * (rooms, walls, local elements, desks, building symbols, annotations), strictly excluding
 * cross-floor cable portals so all floors of a building can be aligned to a shared center point.
 */
export function getFloorIntrinsicBounds(
  floor?: SiteFloorPlan | null
): FloorIntrinsicBounds | null {
  if (!floor) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePt = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  const includeBox = (x: number, y: number, w: number, h: number) => {
    includePt(x, y);
    includePt(x + w, y + h);
  };

  if (floor.buildingFootprint) {
    includeBox(
      floor.buildingFootprint.x,
      floor.buildingFootprint.y,
      floor.buildingFootprint.width,
      floor.buildingFootprint.height
    );
  }

  (floor.buildingExtensions ?? []).forEach((ext) => {
    includeBox(ext.x, ext.y, ext.width, ext.height);
  });

  floor.rooms.forEach((r) => {
    includeBox(r.x, r.y, r.width, r.height);
  });

  floor.walls.forEach((w) => {
    includePt(w.x1, w.y1);
    includePt(w.x2, w.y2);
  });

  floor.elements.forEach((el) => {
    includeBox(el.x - 16, el.y - 16, 32, 32);
  });

  (floor.desks ?? []).forEach((d) => {
    includeBox(d.x - d.width / 2, d.y - d.height / 2, d.width, d.height);
  });

  (floor.buildingSymbols ?? []).forEach((sym) => {
    includeBox(sym.x - sym.width / 2, sym.y - sym.height / 2, sym.width, sym.height);
  });

  (floor.annotations ?? []).forEach((ann) => {
    includeBox(ann.x - ann.width / 2, ann.y - ann.height / 2, ann.width, ann.height);
  });

  if (minX === Infinity || minY === Infinity || maxX === -Infinity || maxY === -Infinity) {
    if (floor.floorplanUrl) {
      return {
        minX: 0,
        minY: 0,
        maxX: 1200,
        maxY: 760,
        width: 1200,
        height: 760,
        cx: FLOORPLAN_SHEET_CENTER.x,
        cy: FLOORPLAN_SHEET_CENTER.y,
      };
    }
    return null;
  }

  const width = Math.max(0, maxX - minX);
  const height = Math.max(0, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

/**
 * Locates the vertical riser entry anchor on a floor for cross-floor cabling.
 * Prefers the nearest placed `riser_shaft` symbol; otherwise maps the source element's position
 * relative to `sourceFloor`'s center point onto `floor`'s center point (so multi-story floors
 * share the exact same center point) and clamps within `floor`'s footprint bounds.
 */
export function findFloorRiserPoint(
  floor: SiteFloorPlan,
  fallbackPoint: Point,
  sourceFloor?: SiteFloorPlan,
  targetPoint?: Point
): { point: Point; riserSymbol?: BuildingSymbol } {
  const risers = (floor.buildingSymbols ?? []).filter((b) => b.symbolType === 'riser_shaft');
  if (risers.length > 0) {
    let nearest = risers[0];
    let minD = distancePx(fallbackPoint, { x: nearest.x, y: nearest.y });
    for (let i = 1; i < risers.length; i += 1) {
      const d = distancePx(fallbackPoint, { x: risers[i].x, y: risers[i].y });
      if (d < minD) {
        minD = d;
        nearest = risers[i];
      }
    }
    return { point: { x: nearest.x, y: nearest.y }, riserSymbol: nearest };
  }

  const isSameBuilding =
    Boolean(sourceFloor) &&
    sourceFloor!.id !== floor.id &&
    (sourceFloor!.subFacilityId || '') === (floor.subFacilityId || '');

  if (!isSameBuilding) {
    return { point: { x: fallbackPoint.x, y: fallbackPoint.y } };
  }

  const srcBounds = getFloorIntrinsicBounds(sourceFloor);
  const dstBounds = getFloorIntrinsicBounds(floor);
  if (!srcBounds || !dstBounds) {
    return { point: { x: fallbackPoint.x, y: fallbackPoint.y } };
  }

  let relX = fallbackPoint.x - srcBounds.cx;
  let relY = fallbackPoint.y - srcBounds.cy;

  const srcHalfW = Math.max(20, srcBounds.width / 2);
  const srcHalfH = Math.max(20, srcBounds.height / 2);
  const dstHalfW = Math.max(0, dstBounds.width / 2);
  const dstHalfH = Math.max(0, dstBounds.height / 2);
  if (dstHalfW < srcHalfW) {
    relX *= dstHalfW / srcHalfW;
  }
  if (dstHalfH < srcHalfH) {
    relY *= dstHalfH / srcHalfH;
  }

  let alignedX = Math.round(dstBounds.cx + relX);
  let alignedY = Math.round(dstBounds.cy + relY);

  alignedX = Math.max(
    Math.round(dstBounds.minX),
    Math.min(Math.round(dstBounds.maxX), alignedX)
  );
  alignedY = Math.max(
    Math.round(dstBounds.minY),
    Math.min(Math.round(dstBounds.maxY), alignedY)
  );

  // If the aligned vertical riser lands directly on top of the target element (< 18px),
  // offset slightly above the target element so the ⇅ riser portal badge is clearly visible.
  if (targetPoint && distancePx({ x: alignedX, y: alignedY }, targetPoint) < 18) {
    return {
      point: {
        x: Math.round(targetPoint.x),
        y: Math.round(targetPoint.y - 26),
      },
    };
  }

  return { point: { x: alignedX, y: alignedY } };
}

export const EXTERIOR_ANCHOR_OFFSET_PX = 52;
export const EXTERIOR_ANCHOR_MIN_CLEARANCE_PX = 36;

export const COMPASS_DIRECTIONS_AR: ReadonlyArray<{
  deg: number;
  labelAr: string;
  shortAr: string;
  arrow: string;
}> = [
  { deg: 0, labelAr: 'شمال', shortAr: 'ش', arrow: '↑' },
  { deg: 45, labelAr: 'شمال شرق', shortAr: 'ش.ق', arrow: '↗' },
  { deg: 90, labelAr: 'شرق', shortAr: 'ق', arrow: '→' },
  { deg: 135, labelAr: 'جنوب شرق', shortAr: 'ج.ق', arrow: '↘' },
  { deg: 180, labelAr: 'جنوب', shortAr: 'ج', arrow: '↓' },
  { deg: 225, labelAr: 'جنوب غرب', shortAr: 'ج.غ', arrow: '↙' },
  { deg: 270, labelAr: 'غرب', shortAr: 'غ', arrow: '←' },
  { deg: 315, labelAr: 'شمال غرب', shortAr: 'ش.غ', arrow: '↖' },
];

export function normalizeCompassBearing(deg: number): number {
  if (!Number.isFinite(deg)) return 90;
  const norm = ((deg % 360) + 360) % 360;
  return Math.round(norm) % 360;
}

/**
 * Converts a 2D canvas / 3D ground vector (+X = East, -Y = North, +Y = South)
 * into a compass bearing in degrees (0° = North, 90° = East, 180° = South, 270° = West).
 */
export function bearingFromCanvasVector(dx: number, dy: number): number {
  if (Math.hypot(dx, dy) < 1e-6) return 90;
  return normalizeCompassBearing((Math.atan2(dx, -dy) * 180) / Math.PI);
}

/**
 * Converts a compass bearing (0° = North, 90° = East, 180° = South, 270° = West)
 * into a unit 2D canvas vector (+X = East, -Y = North, +Y = South).
 */
export function canvasVectorFromBearing(bearingDeg: number): { ux: number; uy: number } {
  const rad = (normalizeCompassBearing(bearingDeg) * Math.PI) / 180;
  return { ux: Math.sin(rad), uy: -Math.cos(rad) };
}

export function formatCompassDirectionAr(bearingDeg: number): {
  deg: number;
  labelAr: string;
  shortAr: string;
  arrow: string;
} {
  const deg = normalizeCompassBearing(bearingDeg);
  const sectorIdx = Math.round(deg / 45) % 8;
  const dir = COMPASS_DIRECTIONS_AR[sectorIdx] ?? COMPASS_DIRECTIONS_AR[2];
  return {
    deg,
    labelAr: dir.labelAr,
    shortAr: dir.shortAr,
    arrow: dir.arrow,
  };
}

/**
 * Computes direction (compass bearing) and estimated physical distance in meters
 * from `currentSub` toward `remoteSub` using 2D entity map coords or campus coords.
 */
export function computeInterBuildingVector(
  currentSub?: SubFacility,
  remoteSub?: SubFacility,
  allSubFacilities?: readonly SubFacility[],
  exteriorSitePixelsPerMeter = 5
): {
  directionDeg: number;
  distanceMeters: number | null;
  hasPhysicalCoords: boolean;
} {
  if (currentSub && remoteSub) {
    if (
      typeof currentSub.mapX === 'number' &&
      typeof currentSub.mapY === 'number' &&
      typeof remoteSub.mapX === 'number' &&
      typeof remoteSub.mapY === 'number'
    ) {
      const dx = remoteSub.mapX - currentSub.mapX;
      const dy = remoteSub.mapY - currentSub.mapY;
      const distPx = Math.hypot(dx, dy);
      if (distPx > 1) {
        const ppm = Math.max(1, exteriorSitePixelsPerMeter);
        return {
          directionDeg: bearingFromCanvasVector(dx, dy),
          distanceMeters: Math.max(1, Math.round((distPx / ppm) * 10) / 10),
          hasPhysicalCoords: true,
        };
      }
    }

    if (
      typeof currentSub.campusX === 'number' &&
      typeof currentSub.campusY === 'number' &&
      typeof remoteSub.campusX === 'number' &&
      typeof remoteSub.campusY === 'number'
    ) {
      const dx = remoteSub.campusX - currentSub.campusX;
      const dy = remoteSub.campusY - currentSub.campusY;
      const distPx = Math.hypot(dx, dy);
      if (distPx > 1) {
        return {
          directionDeg: bearingFromCanvasVector(dx, dy),
          distanceMeters: Math.max(5, Math.round((distPx / 10) * 10) / 10),
          hasPhysicalCoords: true,
        };
      }
    }

    if (allSubFacilities && allSubFacilities.length > 1) {
      const curIdx = allSubFacilities.findIndex((sf) => sf.id === currentSub.id);
      const remIdx = allSubFacilities.findIndex((sf) => sf.id === remoteSub.id);
      if (curIdx >= 0 && remIdx >= 0 && curIdx !== remIdx) {
        return {
          directionDeg: remIdx > curIdx ? 90 : 270,
          distanceMeters: null,
          hasPhysicalCoords: false,
        };
      }
    }
  }

  return {
    directionDeg: 90,
    distanceMeters: null,
    hasPhysicalCoords: false,
  };
}

export interface BuildingBoundsEnvelope {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
}

/**
 * Resolves the tight building perimeter bounding box on a 2D floor plan
 * from the building footprint, rooms, walls, and interior elements.
 */
export function resolveBuildingExteriorEnvelope(
  floor: SiteFloorPlan,
  fallbackPoint?: Point
): BuildingBoundsEnvelope {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePt = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  const fp = resolveFloorStructuralFootprint(floor);
  if (fp) {
    if (fp.outlinePoints && fp.outlinePoints.length >= 3) {
      fp.outlinePoints.forEach((p) => includePt(p.x, p.y));
    } else {
      includePt(fp.x, fp.y);
      includePt(fp.x + fp.width, fp.y + fp.height);
    }
  }

  floor.rooms.forEach((r) => {
    if (r.outlinePoints && r.outlinePoints.length >= 3) {
      r.outlinePoints.forEach((p) => includePt(p.x, p.y));
    } else {
      includePt(r.x, r.y);
      includePt(r.x + r.width, r.y + r.height);
    }
  });

  floor.walls.forEach((w) => {
    includePt(w.x1, w.y1);
    includePt(w.x2, w.y2);
  });

  floor.elements.forEach((el) => {
    includePt(el.x - 24, el.y - 24);
    includePt(el.x + 24, el.y + 24);
  });

  if (minX === Infinity || minY === Infinity || maxX === -Infinity || maxY === -Infinity) {
    const cx = fallbackPoint?.x ?? FLOORPLAN_SHEET_CENTER.x;
    const cy = fallbackPoint?.y ?? FLOORPLAN_SHEET_CENTER.y;
    return {
      minX: cx - 80,
      minY: cy - 60,
      maxX: cx + 80,
      maxY: cy + 60,
      cx,
      cy,
    };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

/**
 * Guarantees a cross-building connection point lies strictly OUTSIDE the building perimeter.
 * If the point falls inside or too close to the building walls, it is projected outward
 * along its radial vector onto the exterior clearance ring.
 */
export function ensurePointOutsideBuildingBounds(
  point: Point,
  bounds: BuildingBoundsEnvelope,
  minClearancePx = EXTERIOR_ANCHOR_MIN_CLEARANCE_PX
): Point {
  const outerMinX = bounds.minX - minClearancePx;
  const outerMaxX = bounds.maxX + minClearancePx;
  const outerMinY = bounds.minY - minClearancePx;
  const outerMaxY = bounds.maxY + minClearancePx;

  const isStrictlyOutside =
    point.x <= outerMinX ||
    point.x >= outerMaxX ||
    point.y <= outerMinY ||
    point.y >= outerMaxY;

  if (isStrictlyOutside) {
    return { x: Math.round(point.x), y: Math.round(point.y) };
  }

  const dx = point.x - bounds.cx;
  const dy = point.y - bounds.cy;
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-4 ? dx / len : 1;
  const uy = len > 1e-4 ? dy / len : 0;

  const halfW = (bounds.maxX - bounds.minX) / 2 + minClearancePx;
  const halfH = (bounds.maxY - bounds.minY) / 2 + minClearancePx;
  const tx = Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Infinity;
  const ty = Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Infinity;
  const t = Math.min(tx, ty);

  return {
    x: Math.round(bounds.cx + ux * t),
    y: Math.round(bounds.cy + uy * t),
  };
}

/**
 * Computes the exterior connection point outside the current building, plus compass direction
 * and auto-estimated inter-building distance toward the remote building.
 */
export function computeCrossBuildingExteriorAnchor(params: {
  currentSite: SiteFloorPlan;
  sourceFloor?: SiteFloorPlan;
  targetPoint?: Point;
  subFacilities?: readonly SubFacility[];
  explicitDirectionDeg?: number;
  customExteriorPoint?: Point;
}): {
  point: Point;
  directionDeg: number;
  directionLabelAr: string;
  directionArrow: string;
  autoDistanceMeters: number | null;
  buildingBounds: BuildingBoundsEnvelope;
} {
  const {
    currentSite,
    sourceFloor,
    targetPoint,
    subFacilities,
    explicitDirectionDeg,
    customExteriorPoint,
  } = params;

  const buildingBounds = resolveBuildingExteriorEnvelope(currentSite, targetPoint);
  const currentSub =
    currentSite.subFacilityId && subFacilities
      ? subFacilities.find((sf) => sf.id === currentSite.subFacilityId)
      : undefined;
  const remoteSub =
    sourceFloor?.subFacilityId && subFacilities
      ? subFacilities.find((sf) => sf.id === sourceFloor.subFacilityId)
      : undefined;

  const autoVec = computeInterBuildingVector(currentSub, remoteSub, subFacilities);

  if (customExteriorPoint) {
    const outsidePt = ensurePointOutsideBuildingBounds(
      customExteriorPoint,
      buildingBounds,
      EXTERIOR_ANCHOR_MIN_CLEARANCE_PX
    );
    const derivedBearing = bearingFromCanvasVector(
      outsidePt.x - buildingBounds.cx,
      outsidePt.y - buildingBounds.cy
    );
    const finalDeg =
      explicitDirectionDeg != null
        ? normalizeCompassBearing(explicitDirectionDeg)
        : derivedBearing;
    const dirInfo = formatCompassDirectionAr(finalDeg);
    return {
      point: outsidePt,
      directionDeg: dirInfo.deg,
      directionLabelAr: dirInfo.labelAr,
      directionArrow: dirInfo.arrow,
      autoDistanceMeters: autoVec.distanceMeters,
      buildingBounds,
    };
  }

  const finalDeg =
    explicitDirectionDeg != null
      ? normalizeCompassBearing(explicitDirectionDeg)
      : autoVec.directionDeg;
  const dirInfo = formatCompassDirectionAr(finalDeg);
  const { ux, uy } = canvasVectorFromBearing(dirInfo.deg);
  const halfW = (buildingBounds.maxX - buildingBounds.minX) / 2 + EXTERIOR_ANCHOR_OFFSET_PX;
  const halfH = (buildingBounds.maxY - buildingBounds.minY) / 2 + EXTERIOR_ANCHOR_OFFSET_PX;
  const tx = Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Infinity;
  const ty = Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Infinity;
  const t = Math.min(tx, ty);

  return {
    point: {
      x: Math.round(buildingBounds.cx + ux * t),
      y: Math.round(buildingBounds.cy + uy * t),
    },
    directionDeg: dirInfo.deg,
    directionLabelAr: dirInfo.labelAr,
    directionArrow: dirInfo.arrow,
    autoDistanceMeters: autoVec.distanceMeters,
    buildingBounds,
  };
}

export interface CableAnchorResolution {
  sourceElement: NetworkElement;
  sourceFloor?: SiteFloorPlan;
  targetElement: NetworkElement;
  sourceAnchorPoint: Point;
  targetAnchorPoint: Point;
  isCrossFloor: boolean;
  isCrossBuilding: boolean;
  /** True when both source and target live mounted inside the exact same Rack/Cabinet */
  isSameRack?: boolean;
  /** Shared host rackId when `isSameRack` is true */
  sharedRackId?: string;
  /** True when the anchor sits strictly outside the current building perimeter */
  isExteriorAnchor?: boolean;
  /** Compass bearing (0° = North, 90° = East, 180° = South, 270° = West) toward the remote building */
  interBuildingDirectionDeg?: number;
  /** Arabic compass direction label, e.g. 'شمال شرق' */
  interBuildingDirectionLabelAr?: string;
  /** Directional arrow glyph, e.g. '↗' */
  interBuildingDirectionArrow?: string;
  /** Auto-estimated distance in meters between buildings based on physical positions */
  autoInterBuildingMeters?: number | null;
  /** Current building exterior bounds envelope on the 2D floor plan */
  buildingBounds?: BuildingBoundsEnvelope;
  floorDelta: number;
  verticalMeters: number;
  interBuildingMeters: number;
  riserSymbol?: BuildingSymbol;
}

/**
 * Resolves cable source anchor (same-floor element, cross-floor riser, or exterior cross-building portal)
 * plus inter-floor vertical riser length, inter-building distance, and compass direction.
 */
export function resolveCableAnchor(
  cable: Pick<
    CableLink,
    | 'sourceSwitchId'
    | 'targetElementId'
    | 'interBuildingMeters'
    | 'interBuildingDirectionDeg'
    | 'exteriorEntryPoint'
  >,
  elements: readonly NetworkElement[],
  currentSite?: SiteFloorPlan,
  allSites?: readonly SiteFloorPlan[],
  subFacilities?: readonly SubFacility[]
): CableAnchorResolution | null {
  const targetElement =
    elements.find((el) => el.id === cable.targetElementId) ??
    currentSite?.elements.find((el) => el.id === cable.targetElementId);
  if (!targetElement) return null;

  const localSource = elements.find((el) => el.id === cable.sourceSwitchId);
  if (localSource) {
    const sameRack = Boolean(
      localSource.rackId &&
        targetElement.rackId &&
        localSource.rackId === targetElement.rackId
    );
    return {
      sourceElement: localSource,
      sourceFloor: currentSite,
      targetElement,
      sourceAnchorPoint: { x: localSource.x, y: localSource.y },
      targetAnchorPoint: { x: targetElement.x, y: targetElement.y },
      isCrossFloor: false,
      isCrossBuilding: false,
      isSameRack: sameRack,
      ...(sameRack ? { sharedRackId: localSource.rackId } : {}),
      floorDelta: 0,
      verticalMeters: 0,
      interBuildingMeters: 0,
    };
  }

  if (!currentSite) return null;
  const resolvedSource = resolveBuildingElement(cable.sourceSwitchId, currentSite, allSites);
  if (!resolvedSource) return null;

  const { element: sourceElement, floor: sourceFloor, isCrossFloor, isCrossBuilding } = resolvedSource;
  if (!isCrossFloor && !isCrossBuilding) {
    const sameRack = Boolean(
      sourceElement.rackId &&
        targetElement.rackId &&
        sourceElement.rackId === targetElement.rackId
    );
    return {
      sourceElement,
      sourceFloor,
      targetElement,
      sourceAnchorPoint: { x: sourceElement.x, y: sourceElement.y },
      targetAnchorPoint: { x: targetElement.x, y: targetElement.y },
      isCrossFloor: false,
      isCrossBuilding: false,
      isSameRack: sameRack,
      ...(sameRack ? { sharedRackId: sourceElement.rackId } : {}),
      floorDelta: 0,
      verticalMeters: 0,
      interBuildingMeters: 0,
    };
  }

  const floorDelta = isCrossFloor
    ? Math.max(1, Math.abs((currentSite.floorNumber ?? 1) - (sourceFloor.floorNumber ?? 1)))
    : Math.abs((currentSite.floorNumber ?? 1) - (sourceFloor.floorNumber ?? 1));
  const verticalMeters = floorDelta * DEFAULT_FLOOR_HEIGHT_METERS;

  if (isCrossBuilding) {
    const exterior = computeCrossBuildingExteriorAnchor({
      currentSite,
      sourceFloor,
      targetPoint: { x: targetElement.x, y: targetElement.y },
      subFacilities,
      explicitDirectionDeg: cable.interBuildingDirectionDeg,
      customExteriorPoint: cable.exteriorEntryPoint,
    });
    const interBuildingMeters = Math.max(
      0,
      cable.interBuildingMeters ?? exterior.autoDistanceMeters ?? DEFAULT_INTER_BUILDING_METERS
    );
    return {
      sourceElement,
      sourceFloor,
      targetElement,
      sourceAnchorPoint: exterior.point,
      targetAnchorPoint: { x: targetElement.x, y: targetElement.y },
      isCrossFloor: false,
      isCrossBuilding: true,
      isExteriorAnchor: true,
      interBuildingDirectionDeg: exterior.directionDeg,
      interBuildingDirectionLabelAr: exterior.directionLabelAr,
      interBuildingDirectionArrow: exterior.directionArrow,
      autoInterBuildingMeters: exterior.autoDistanceMeters,
      buildingBounds: exterior.buildingBounds,
      floorDelta,
      verticalMeters,
      interBuildingMeters,
    };
  }

  const { point: riserPt, riserSymbol } = findFloorRiserPoint(
    currentSite,
    {
      x: sourceElement.x,
      y: sourceElement.y,
    },
    sourceFloor,
    { x: targetElement.x, y: targetElement.y }
  );

  return {
    sourceElement,
    sourceFloor,
    targetElement,
    sourceAnchorPoint: riserPt,
    targetAnchorPoint: { x: targetElement.x, y: targetElement.y },
    isCrossFloor,
    isCrossBuilding: false,
    floorDelta,
    verticalMeters,
    interBuildingMeters: 0,
    riserSymbol,
  };
}

export function getCableFullPoints(
  cable: CableLink,
  elements: readonly NetworkElement[],
  currentSite?: SiteFloorPlan,
  allSites?: readonly SiteFloorPlan[],
  subFacilities?: readonly SubFacility[]
): Point[] {
  const resolved = resolveCableAnchor(cable, elements, currentSite, allSites, subFacilities);
  if (!resolved) return [];

  let effectiveWaypoints = cable.waypoints;
  if (resolved.isCrossFloor && !resolved.isCrossBuilding && cable.waypoints.length > 0) {
    const floorBounds = getFloorIntrinsicBounds(currentSite);
    const pad = 48;
    const minValidX =
      Math.min(
        resolved.sourceAnchorPoint.x,
        resolved.targetAnchorPoint.x,
        floorBounds ? floorBounds.minX : resolved.sourceAnchorPoint.x
      ) - pad;
    const maxValidX =
      Math.max(
        resolved.sourceAnchorPoint.x,
        resolved.targetAnchorPoint.x,
        floorBounds ? floorBounds.maxX : resolved.sourceAnchorPoint.x
      ) + pad;
    const minValidY =
      Math.min(
        resolved.sourceAnchorPoint.y,
        resolved.targetAnchorPoint.y,
        floorBounds ? floorBounds.minY : resolved.sourceAnchorPoint.y
      ) - pad;
    const maxValidY =
      Math.max(
        resolved.sourceAnchorPoint.y,
        resolved.targetAnchorPoint.y,
        floorBounds ? floorBounds.maxY : resolved.sourceAnchorPoint.y
      ) + pad;

    const allWithinValidEnvelope = cable.waypoints.every(
      (wp) =>
        wp.x >= minValidX &&
        wp.x <= maxValidX &&
        wp.y >= minValidY &&
        wp.y <= maxValidY
    );

    if (!allWithinValidEnvelope) {
      const dist = distancePx(resolved.sourceAnchorPoint, resolved.targetAnchorPoint);
      effectiveWaypoints =
        dist <= 36
          ? []
          : [{ x: resolved.sourceAnchorPoint.x, y: resolved.targetAnchorPoint.y }];
    }
  }

  return [
    resolved.sourceAnchorPoint,
    ...effectiveWaypoints,
    resolved.targetAnchorPoint,
  ];
}

/**
 * Shifts all drawn geometry on a floor (`rooms`, `desks`, `elements`, `walls`, `annotations`,
 * `buildingSymbols`, and intra-floor `cables`) so its intrinsic footprint center equals `targetCenter`
 * (defaulting to the canonical sheet center `(600, 380)`).
 */
export function recenterFloorToPoint(
  site: SiteFloorPlan,
  targetCenter: Point = FLOORPLAN_SHEET_CENTER
): SiteFloorPlan {
  if (site.floorplanUrl) {
    return site;
  }
  const bounds = getFloorIntrinsicBounds(site);
  if (!bounds) {
    return site;
  }

  const dx = Math.round((targetCenter.x - bounds.cx) / 10) * 10;
  const dy = Math.round((targetCenter.y - bounds.cy) / 10) * 10;
  if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
    return site;
  }

  const localElementIds = new Set(site.elements.map((e) => e.id));

  return {
    ...site,
    buildingFootprint: site.buildingFootprint
      ? {
          ...site.buildingFootprint,
          x: site.buildingFootprint.x + dx,
          y: site.buildingFootprint.y + dy,
        }
      : site.buildingFootprint,
    ...(site.buildingExtensions
      ? {
          buildingExtensions: site.buildingExtensions.map((ext) => ({
            ...ext,
            x: ext.x + dx,
            y: ext.y + dy,
          })),
        }
      : {}),
    rooms: site.rooms.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })),
    desks: (site.desks ?? []).map((d) => ({ ...d, x: d.x + dx, y: d.y + dy })),
    elements: site.elements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy })),
    walls: site.walls.map((w) => ({
      ...w,
      x1: w.x1 + dx,
      y1: w.y1 + dy,
      x2: w.x2 + dx,
      y2: w.y2 + dy,
    })),
    annotations: site.annotations
      ? site.annotations.map((ann) => ({ ...ann, x: ann.x + dx, y: ann.y + dy }))
      : site.annotations,
    buildingSymbols: site.buildingSymbols
      ? site.buildingSymbols.map((sym) => ({ ...sym, x: sym.x + dx, y: sym.y + dy }))
      : site.buildingSymbols,
    cables: site.cables.map((c) => {
      const isLocalSource = localElementIds.has(c.sourceSwitchId);
      if (!isLocalSource) {
        return c;
      }
      return {
        ...c,
        waypoints: c.waypoints.map((wp) => ({ x: wp.x + dx, y: wp.y + dy })),
      };
    }),
  };
}

/**
 * Aligns all floors in `sites` to the exact same shared center point (`FLOORPLAN_SHEET_CENTER = (600, 380)`)
 * and refreshes any cross-floor cable waypoints so multi-floor buildings stack on a common center
 * without creating artificial long horizontal cable runs across floors.
 */
export function alignAllFloorsToSharedCenter(
  sites: readonly SiteFloorPlan[],
  targetCenter: Point = FLOORPLAN_SHEET_CENTER
): SiteFloorPlan[] {
  const recentered = sites.map((site) => recenterFloorToPoint(site, targetCenter));

  return recentered.map((site) => {
    const localIds = new Set(site.elements.map((e) => e.id));
    const hasCrossFloorCable = site.cables.some((c) => !localIds.has(c.sourceSwitchId));
    if (!hasCrossFloorCable) return site;

    return {
      ...site,
      cables: site.cables.map((c) => {
        if (localIds.has(c.sourceSwitchId)) return c;
        const resolved = resolveCableAnchor(c, site.elements, site, recentered);
        if (!resolved) return c;
        const dist = distancePx(resolved.sourceAnchorPoint, resolved.targetAnchorPoint);
        const cleanWaypoints: Point[] =
          dist <= 36
            ? []
            : [{ x: resolved.sourceAnchorPoint.x, y: resolved.targetAnchorPoint.y }];
        return {
          ...c,
          waypoints: cleanWaypoints,
        };
      }),
    };
  });
}

export interface BuildingConnectionOption {
  element: NetworkElement;
  floor: SiteFloorPlan;
  isCrossFloor: boolean;
  floorDelta: number;
  verticalMeters: number;
}

/**
 * Enumerates connectable active network nodes (Switches and Fiber nodes) within the same building.
 * Note: Racks/Cabinets house switches via AC PDU power only and are NOT direct network cable endpoints
 * unless explicitly requested via `types = ['rack']`.
 */
export function getBuildingConnectableSources(
  currentSite: SiteFloorPlan,
  allSites: readonly SiteFloorPlan[],
  types: readonly NetworkElement['type'][] = ['switch', 'fiber']
): BuildingConnectionOption[] {
  const siblings = findBuildingSiblingSites(currentSite, allSites);
  const options: BuildingConnectionOption[] = [];

  for (const el of currentSite.elements) {
    if (types.includes(el.type)) {
      options.push({
        element: el,
        floor: currentSite,
        isCrossFloor: false,
        floorDelta: 0,
        verticalMeters: 0,
      });
    }
  }

  for (const sf of siblings) {
    if (sf.id === currentSite.id) continue;
    const delta = Math.max(1, Math.abs((currentSite.floorNumber ?? 1) - (sf.floorNumber ?? 1)));
    for (const el of sf.elements) {
      if (types.includes(el.type)) {
        options.push({
          element: el,
          floor: sf,
          isCrossFloor: true,
          floorDelta: delta,
          verticalMeters: delta * DEFAULT_FLOOR_HEIGHT_METERS,
        });
      }
    }
  }

  return options;
}

export interface CrossBuildingConnectionOption extends BuildingConnectionOption {
  isCrossBuilding: boolean;
  subFacilityId: string;
  buildingName: string;
  buildingCode: string;
}

/**
 * Enumerates Switches and Fiber nodes in OTHER buildings/sub-facilities
 * within the same entity/project for inter-building uplink cabling.
 */
export function getCrossBuildingConnectableSources(
  currentSite: SiteFloorPlan,
  allSites: readonly SiteFloorPlan[],
  subFacilities: readonly SubFacility[] = [],
  types: readonly NetworkElement['type'][] = ['switch', 'fiber'],
  excludeElementId?: string
): CrossBuildingConnectionOption[] {
  const siblingIds = new Set(findBuildingSiblingSites(currentSite, allSites).map((s) => s.id));
  const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
  const options: CrossBuildingConnectionOption[] = [];

  for (const sf of allSites) {
    if (siblingIds.has(sf.id)) continue;
    const sub = sf.subFacilityId ? subById.get(sf.subFacilityId) : undefined;
    const floorDelta = Math.abs((currentSite.floorNumber ?? 1) - (sf.floorNumber ?? 1));
    const verticalMeters = floorDelta * DEFAULT_FLOOR_HEIGHT_METERS;
    for (const el of sf.elements) {
      if (excludeElementId && el.id === excludeElementId) continue;
      if (!types.includes(el.type)) continue;
      options.push({
        element: el,
        floor: sf,
        isCrossFloor: floorDelta > 0,
        isCrossBuilding: true,
        floorDelta,
        verticalMeters,
        subFacilityId: sf.subFacilityId ?? '',
        buildingName: sub?.name ?? sf.name,
        buildingCode: sub?.code ?? sf.siteCode,
      });
    }
  }

  return options;
}

export function midpointOfPolyline(points: Point[]): Point {
  const { x, y } = pointAtPolylineRatio(points, 0.5);
  return { x, y };
}

export interface PolylineSample extends Point {
  nx: number;
  ny: number;
}

/**
 * Samples a position and unit normal along a multi-segment polyline at fraction `ratio` in [0, 1].
 */
export function pointAtPolylineRatio(points: Point[], ratio: number): PolylineSample {
  if (points.length === 0) return { x: 0, y: 0, nx: 0, ny: -1 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y, nx: 0, ny: -1 };

  const total = polylineLengthPx(points);
  if (total === 0) return { x: points[0].x, y: points[0].y, nx: 0, ny: -1 };

  const clamped = Math.max(0, Math.min(1, ratio));
  let target = total * clamped;

  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = distancePx(a, b);
    if (segLen > 0 && (target <= segLen || i === points.length - 1)) {
      const localRatio = Math.max(0, Math.min(1, target / segLen));
      const tx = (b.x - a.x) / segLen;
      const ty = (b.y - a.y) / segLen;
      return {
        x: a.x + (b.x - a.x) * localRatio,
        y: a.y + (b.y - a.y) * localRatio,
        nx: -ty,
        ny: tx,
      };
    }
    target -= segLen;
  }

  const last = points[points.length - 1];
  return { x: last.x, y: last.y, nx: 0, ny: -1 };
}

export interface CableLabelInput {
  id: string;
  points: Point[];
  text: string;
}

export interface PlacedLabelBox {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

const DEFAULT_LABEL_GAP_X = 14;
const DEFAULT_LABEL_GAP_Y = 10;

function boxesOverlapAreaWithGap(
  a: PlacedLabelBox,
  b: PlacedLabelBox,
  gapX = DEFAULT_LABEL_GAP_X,
  gapY = DEFAULT_LABEL_GAP_Y
): number {
  const overlapX = Math.max(
    0,
    Math.min(a.cx + a.halfW + gapX / 2, b.cx + b.halfW + gapX / 2) -
      Math.max(a.cx - a.halfW - gapX / 2, b.cx - b.halfW - gapX / 2)
  );
  const overlapY = Math.max(
    0,
    Math.min(a.cy + a.halfH + gapY / 2, b.cy + b.halfH + gapY / 2) -
      Math.max(a.cy - a.halfH - gapY / 2, b.cy - b.halfH - gapY / 2)
  );
  return overlapX * overlapY;
}

const CABLE_LABEL_RATIOS = [0.5, 0.35, 0.65, 0.24, 0.76, 0.43, 0.57, 0.15, 0.85];
const CABLE_LABEL_NORMAL_OFFSETS = [0, -22, 22, -40, 40, -58, 58];

/**
 * Computes non-overlapping frameless label center coordinates for each cable polyline,
 * enforcing a minimum horizontal/vertical spacing buffer between neighboring labels and
 * avoiding obstacle boxes (rooms, elements, annotations, other placed labels).
 */
export function computeCableLabelPlacements(
  cables: readonly CableLabelInput[],
  avoidPoints: readonly Point[] = [],
  obstacleBoxes: readonly PlacedLabelBox[] = []
): Map<string, Point> {
  const result = new Map<string, Point>();
  const placed: PlacedLabelBox[] = [...obstacleBoxes];

  for (const cable of cables) {
    if (cable.points.length < 2) {
      result.set(cable.id, cable.points[0] ?? { x: 0, y: 0 });
      continue;
    }

    const halfW = Math.max(22, cable.text.length * 3.8 + 7);
    const halfH = 9.5;
    const totalLen = polylineLengthPx(cable.points);

    const endpoints: Point[] = [
      cable.points[0],
      cable.points[cable.points.length - 1],
      ...avoidPoints,
    ];

    let bestPoint: Point = midpointOfPolyline(cable.points);
    let bestBox: PlacedLabelBox = { cx: bestPoint.x, cy: bestPoint.y, halfW, halfH };
    let bestPenalty = Infinity;

    outer: for (let nIdx = 0; nIdx < CABLE_LABEL_NORMAL_OFFSETS.length; nIdx += 1) {
      const nOffset = CABLE_LABEL_NORMAL_OFFSETS[nIdx];
      for (let rIdx = 0; rIdx < CABLE_LABEL_RATIOS.length; rIdx += 1) {
        const ratio = CABLE_LABEL_RATIOS[rIdx];
        const sample = pointAtPolylineRatio(cable.points, ratio);
        const cx = sample.x + sample.nx * nOffset;
        const cy = sample.y + sample.ny * nOffset;
        const candidate: PlacedLabelBox = { cx, cy, halfW, halfH };

        let penalty = Math.abs(nOffset) * 1.4 + Math.abs(ratio - 0.5) * 4;
        let hasCollision = false;

        for (const prev of placed) {
          const area = boxesOverlapAreaWithGap(candidate, prev, DEFAULT_LABEL_GAP_X, DEFAULT_LABEL_GAP_Y);
          if (area > 0) {
            hasCollision = true;
            penalty += 1200 + area * 10;
          }
        }

        const clearanceMargin = totalLen >= 50 ? 16 : 8;
        for (const pt of endpoints) {
          const dx = Math.abs(cx - pt.x);
          const dy = Math.abs(cy - pt.y);
          if (dx < halfW + clearanceMargin && dy < halfH + 10) {
            hasCollision = true;
            penalty += 260;
          }
        }

        if (!hasCollision) {
          bestPoint = { x: cx, y: cy };
          bestBox = candidate;
          break outer;
        }

        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestPoint = { x: cx, y: cy };
          bestBox = candidate;
        }
      }
    }

    placed.push(bestBox);
    result.set(cable.id, bestPoint);
  }

  return result;
}

export function getElementLabelBaseY(scale = 0.3, pillHeight = 12): number {
  return Math.round(Math.max(15, 24 * scale) + pillHeight / 2);
}

export function getBuildingSymbolLabelBaseY(
  symHeight: number,
  fontSize = DEFAULT_ITEM_LABEL_FONT_SIZE
): number {
  const h = Math.max(14, symHeight);
  const labelH = Math.round(fontSize * 1.4 + 4);
  return h / 2 + 12 + labelH / 2;
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;

export function hasArabicCharacters(text: string): boolean {
  return ARABIC_CHAR_REGEX.test(text);
}

/**
 * Measures rendered single-line text width accurately using an offscreen 2D canvas
 * in browser environments, with calibrated glyph-class fallback when running in Node tests.
 */
export function measureCanvasTextWidth(
  text: string,
  fontSize: number,
  fontFamily = 'Arial, Tahoma, sans-serif',
  fontStyle = 'bold'
): number {
  if (!text) return 0;
  if (typeof document !== 'undefined') {
    if (cachedMeasureCtx === undefined) {
      try {
        const c = document.createElement('canvas');
        cachedMeasureCtx = c.getContext('2d');
      } catch {
        cachedMeasureCtx = null;
      }
    }
    if (cachedMeasureCtx) {
      cachedMeasureCtx.font = `${fontStyle} ${fontSize}px ${fontFamily}`;
      const measured = cachedMeasureCtx.measureText(text).width;
      if (Number.isFinite(measured) && measured > 0) {
        // Add tiny kerning headroom for bold Arabic glyphs across browsers
        return measured * (hasArabicCharacters(text) ? 1.06 : 1.03);
      }
    }
  }
  let est = 0;
  for (const ch of text) {
    if (ch === ' ') {
      est += fontSize * 0.34;
    } else if (ARABIC_CHAR_REGEX.test(ch)) {
      est += fontSize * 0.78;
    } else if (/[A-ZMW@]/.test(ch)) {
      est += fontSize * 0.72;
    } else {
      est += fontSize * 0.6;
    }
  }
  return est;
}

export const DEFAULT_ITEM_LABEL_FONT_SIZE = 7;
export const MIN_LABEL_FONT_SIZE = 3.5;
export const MAX_LABEL_FONT_SIZE = 48;

/**
 * Computes non-clipping badge pill width and height for element and building symbol labels,
 * supporting both single-line Arabic ascenders/descenders and multi-line labels,
 * and scaling padding/minimum dimensions proportionally when small font sizes (< 9px) are selected.
 */
export function computeTextPillSize(
  text: string,
  fontSize = DEFAULT_ITEM_LABEL_FONT_SIZE,
  fontFamily = 'Arial, Tahoma, sans-serif',
  fontStyle = 'bold',
  minW = 42,
  padX = 16,
  lineHeight = 1.5
): { width: number; height: number } {
  const safeFontSize = Math.max(MIN_LABEL_FONT_SIZE, fontSize);
  const lines = String(text || '').split(/\r?\n/);
  const maxMeasured = lines.reduce(
    (max, ln) => Math.max(max, measureCanvasTextWidth(ln, safeFontSize, fontFamily, fontStyle)),
    0
  );
  const isCompact = safeFontSize < 9;
  const scaleRatio = isCompact ? Math.max(0.32, safeFontSize / 9.5) : 1;
  const effectiveMinW = isCompact
    ? Math.max(12, Math.min(minW, Math.round(minW * scaleRatio)))
    : minW;
  const effectivePadX = isCompact ? Math.max(4, Math.round(padX * scaleRatio)) : padX;
  const effectiveMinH = isCompact ? Math.max(6, Math.round(16 * scaleRatio)) : 16;
  const multiLinePadY = isCompact ? Math.max(2, Math.round(6 * scaleRatio)) : 6;

  const width = Math.max(effectiveMinW, Math.ceil(maxMeasured) + effectivePadX);
  const safeLineHeight = Math.max(1.1, lineHeight);
  const height =
    lines.length > 1
      ? Math.max(effectiveMinH, Math.ceil(lines.length * safeFontSize * safeLineHeight) + multiLinePadY)
      : Math.max(effectiveMinH, Math.round(safeFontSize * Math.max(1.55, safeLineHeight + 0.12)));
  return { width, height };
}

export interface BlueprintLabelLayoutResult {
  wallLabels: Map<string, Point>;
  wifiLabels: Map<string, Point>;
  elementLabelOffsets: Map<string, Point>;
  buildingLabelOffsets: Map<string, Point>;
  cableLabels: Map<string, Point>;
}

/**
 * Unified de-overlapping label layout solver shared between live Engineering Canvas and
 * PDF Print Vector rendering so room names, element labels, building labels, wall dimensions,
 * Wi-Fi coverage badges, and cable lengths maintain clear separation and never stack.
 */
export function computeBlueprintLabelLayout(params: {
  rooms: readonly FloorRoom[];
  elements: readonly NetworkElement[];
  cables: readonly CableLink[];
  walls: readonly ArchitecturalWall[];
  annotations?: readonly CanvasAnnotation[];
  buildingSymbols?: readonly BuildingSymbol[];
  pixelsPerMeter: number;
  showCableLengths?: boolean;
  showWallLengths?: boolean;
  showWifiCoverage?: boolean;
  showElementLabels?: boolean;
  forceAllElementLabels?: boolean;
  forceAllBuildingLabels?: boolean;
  elementRadii?: Map<string, { dotRadius: number; renderAsDot: boolean; visualScale: number }>;
  site?: SiteFloorPlan;
  allSites?: readonly SiteFloorPlan[];
}): BlueprintLabelLayoutResult {
  const occupied: PlacedLabelBox[] = [];
  const wallLabels = new Map<string, Point>();
  const wifiLabels = new Map<string, Point>();
  const elementLabelOffsets = new Map<string, Point>();
  const buildingLabelOffsets = new Map<string, Point>();

  // 1. Register room header boxes & annotation rectangles as fixed no-overlap zones
  for (const room of params.rooms) {
    if (room.labelStyle?.visible === false) continue;
    const roomFont = room.labelStyle?.fontSize ?? 13;
    const titleMeasured = measureCanvasTextWidth(
      room.name,
      roomFont,
      room.labelStyle?.fontFamily,
      'bold'
    );
    const titleW = Math.min(Math.max(70, Math.ceil(titleMeasured) + 28), Math.max(70, room.width - 10));
    const cx = room.x + room.width / 2 + (room.labelStyle?.offsetX ?? 0);
    const cy = room.y + Math.min(room.height / 2, 26) + (room.labelStyle?.offsetY ?? 0);
    occupied.push({
      cx,
      cy,
      halfW: titleW / 2,
      halfH: 22,
    });
  }

  for (const ann of params.annotations ?? []) {
    occupied.push({
      cx: ann.x,
      cy: ann.y,
      halfW: Math.max(24, ann.width / 2),
      halfH: Math.max(14, ann.height / 2),
    });
  }

  // 0. Reserve and lock all manually positioned / dragged labels FIRST so existing pinned
  // coordinates never drift or jump when surrounding items are added or edited.
  const pinnedElementIds = new Set<string>();
  const pinnedBuildingIds = new Set<string>();
  const pinnedWallIds = new Set<string>();
  const pinnedCableIds = new Set<string>();

  for (const el of params.elements) {
    const visible =
      Boolean(params.forceAllElementLabels) ||
      isElementLabelVisible(el, Boolean(params.showElementLabels));
    if (!visible) continue;
    if (el.labelStyle?.offsetX === undefined && el.labelStyle?.offsetY === undefined) continue;
    pinnedElementIds.add(el.id);
    const fontSize = el.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
    const { width: pillW, height: pillH } = computeTextPillSize(
      el.name,
      fontSize,
      el.labelStyle?.fontFamily
    );
    const baseDist = getElementLabelBaseY(el.scale, pillH);
    const isVert = el.labelStyle?.orientation === 'vertical';
    const ox = el.labelStyle?.offsetX ?? 0;
    const oy = baseDist + (el.labelStyle?.offsetY ?? 0);
    elementLabelOffsets.set(el.id, { x: ox, y: oy });
    occupied.push({
      cx: el.x + ox,
      cy: el.y + oy,
      halfW: (isVert ? pillH : pillW) / 2,
      halfH: (isVert ? pillW : pillH) / 2 + 2,
    });
  }

  for (const sym of params.buildingSymbols ?? []) {
    const visible =
      Boolean(params.forceAllBuildingLabels) ||
      isBuildingSymbolLabelVisible(sym, Boolean(params.showElementLabels));
    if (!visible) continue;
    if (sym.labelStyle?.offsetX === undefined && sym.labelStyle?.offsetY === undefined) continue;
    pinnedBuildingIds.add(sym.id);
    const fontSize = sym.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
    const { width: labelW, height: labelH } = computeTextPillSize(
      sym.name,
      fontSize,
      sym.labelStyle?.fontFamily,
      'bold',
      38
    );
    const baseDist = getBuildingSymbolLabelBaseY(sym.height, fontSize);
    const isVert = sym.labelStyle?.orientation === 'vertical';
    const ox = sym.labelStyle?.offsetX ?? 0;
    const oy = baseDist + (sym.labelStyle?.offsetY ?? 0);
    buildingLabelOffsets.set(sym.id, { x: ox, y: oy });
    occupied.push({
      cx: sym.x + ox,
      cy: sym.y + oy,
      halfW: (isVert ? labelH : labelW) / 2,
      halfH: (isVert ? labelW : labelH) / 2 + 2,
    });
  }

  for (const wall of params.walls) {
    if (wall.labelStyle?.offsetX === undefined && wall.labelStyle?.offsetY === undefined) continue;
    pinnedWallIds.add(wall.id);
    const midX = (wall.x1 + wall.x2) / 2;
    const midY = (wall.y1 + wall.y2) / 2;
    const px = midX + (wall.labelStyle?.offsetX ?? 0);
    const py = midY + (wall.labelStyle?.offsetY ?? 0);
    wallLabels.set(wall.id, { x: px, y: py });
    if (params.showWallLengths) {
      occupied.push({ cx: px, cy: py, halfW: 26, halfH: 11 });
    }
  }

  const cableLabels = new Map<string, Point>();
  if (params.showCableLengths !== false) {
    for (const cable of params.cables) {
      if (cable.labelStyle?.offsetX === undefined && cable.labelStyle?.offsetY === undefined) continue;
      const anchor = resolveCableAnchor(cable, params.elements, params.site, params.allSites);
      const pts = getCableFullPoints(cable, params.elements, params.site, params.allSites);
      if (pts.length < 2) continue;
      const metrics = calculateCableMetrics(
        pts,
        params.pixelsPerMeter,
        CABLE_SLACK_MULTIPLIER,
        cable.cableType,
        anchor?.verticalMeters ?? 0,
        anchor?.interBuildingMeters ?? 0,
        Boolean(anchor?.isCrossBuilding)
      );
      const text = formatCableLengthLabel(metrics, cable.cableType, cable.extensionMethod);
      const mid = midpointOfPolyline(pts);
      const cx = mid.x + (cable.labelStyle?.offsetX ?? 0);
      const cy = mid.y + (cable.labelStyle?.offsetY ?? 0);
      const halfW = Math.max(24, Math.ceil(measureCanvasTextWidth(text, 11) / 2) + 8);
      pinnedCableIds.add(cable.id);
      cableLabels.set(cable.id, { x: cx, y: cy });
      occupied.push({ cx, cy, halfW, halfH: 10 });
    }
  }

  // Reserve symbol/node centers so text labels stay clear of physical icon graphics
  const avoidPoints: Point[] = [];
  for (const el of params.elements) {
    avoidPoints.push({ x: el.x, y: el.y });
    occupied.push({ cx: el.x, cy: el.y, halfW: 11, halfH: 11 });
  }
  for (const sym of params.buildingSymbols ?? []) {
    avoidPoints.push({ x: sym.x, y: sym.y });
    occupied.push({
      cx: sym.x,
      cy: sym.y,
      halfW: Math.max(12, sym.width / 2),
      halfH: Math.max(10, sym.height / 2),
    });
  }

  // Place candidate box helper minimizing gap collisions against occupied boxes
  const pickClearCandidate = (candidates: Array<{ x: number; y: number; box: PlacedLabelBox }>): { x: number; y: number; box: PlacedLabelBox } => {
    let best = candidates[0];
    let bestScore = Infinity;
    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      let score = i * 4;
      let collided = false;
      for (const prev of occupied) {
        const area = boxesOverlapAreaWithGap(c.box, prev, DEFAULT_LABEL_GAP_X, DEFAULT_LABEL_GAP_Y);
        if (area > 0) {
          collided = true;
          score += 1200 + area * 10;
        }
      }
      if (!collided) return c;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  };

  // 2. Wall length pills (only when explicitly enabled)
  if (params.showWallLengths) {
    for (const wall of params.walls) {
      if (pinnedWallIds.has(wall.id)) continue;
      const pts = [
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 },
      ];
      const candidates: Array<{ x: number; y: number; box: PlacedLabelBox }> = [];
      for (const off of [0, -18, 18, -32, 32]) {
        for (const ratio of [0.5, 0.35, 0.65, 0.24, 0.76]) {
          const s = pointAtPolylineRatio(pts, ratio);
          const cx = s.x + s.nx * off;
          const cy = s.y + s.ny * off;
          candidates.push({ x: cx, y: cy, box: { cx, cy, halfW: 26, halfH: 10 } });
        }
      }
      const chosen = pickClearCandidate(candidates);
      occupied.push(chosen.box);
      wallLabels.set(wall.id, { x: chosen.x, y: chosen.y });
    }
  }

  // 3. Wi-Fi range labels around AP coverage circles
  if (params.showWifiCoverage) {
    for (const ap of params.elements.filter((e) => e.type === 'wifiAp')) {
      const radiusMeters = ap.coverageRadiusMeters ?? 12;
      const rPx = metersToPixels(radiusMeters, params.pixelsPerMeter);
      const radialSlots = [
        { dx: 0, dy: rPx - 20 },
        { dx: 0, dy: -(rPx - 20) },
        { dx: rPx * 0.65, dy: rPx * 0.65 },
        { dx: -rPx * 0.65, dy: rPx * 0.65 },
        { dx: rPx * 0.65, dy: -rPx * 0.65 },
        { dx: -rPx * 0.65, dy: -rPx * 0.65 },
      ];
      const chosen = pickClearCandidate(
        radialSlots.map((sl) => ({
          x: ap.x + sl.dx,
          y: ap.y + sl.dy,
          box: { cx: ap.x + sl.dx, cy: ap.y + sl.dy, halfW: 36, halfH: 9 },
        }))
      );
      occupied.push(chosen.box);
      wifiLabels.set(ap.id, { x: chosen.x - ap.x, y: chosen.y - ap.y });
    }
  }

  // 4. Visible Network Element Labels (preserve manual drags; auto-space all others)
  for (const el of params.elements) {
    if (pinnedElementIds.has(el.id)) continue;
    const visible =
      Boolean(params.forceAllElementLabels) ||
      isElementLabelVisible(el, Boolean(params.showElementLabels));
    if (!visible) continue;

    const fontSize = el.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
    const { width: rawW, height: rawH } = computeTextPillSize(
      el.name,
      fontSize,
      el.labelStyle?.fontFamily
    );
    const isVert = el.labelStyle?.orientation === 'vertical';
    const boxW = isVert ? rawH : rawW;
    const boxH = isVert ? rawW : rawH;
    const baseDist = getElementLabelBaseY(el.scale, boxH);

    const slots: Point[] = [
      { x: 0, y: baseDist },
      { x: 0, y: -baseDist },
      { x: boxW / 2 + baseDist * 0.72, y: 0 },
      { x: -(boxW / 2 + baseDist * 0.72), y: 0 },
      { x: boxW * 0.48, y: baseDist + boxH * 0.85 },
      { x: -boxW * 0.48, y: baseDist + boxH * 0.85 },
      { x: boxW * 0.48, y: -(baseDist + boxH * 0.85) },
      { x: -boxW * 0.48, y: -(baseDist + boxH * 0.85) },
      { x: 0, y: baseDist + boxH * 1.8 },
      { x: 0, y: -(baseDist + boxH * 1.8) },
      { x: boxW * 0.9, y: baseDist + boxH * 1.8 },
      { x: -boxW * 0.9, y: baseDist + boxH * 1.8 },
    ];

    const chosen = pickClearCandidate(
      slots.map((sl) => ({
        x: sl.x,
        y: sl.y,
        box: { cx: el.x + sl.x, cy: el.y + sl.y, halfW: boxW / 2, halfH: boxH / 2 },
      }))
    );
    occupied.push(chosen.box);
    elementLabelOffsets.set(el.id, { x: chosen.x, y: chosen.y });
  }

  // 5. Visible Building Symbol Labels
  for (const sym of params.buildingSymbols ?? []) {
    if (pinnedBuildingIds.has(sym.id)) continue;
    const visible =
      Boolean(params.forceAllBuildingLabels) ||
      isBuildingSymbolLabelVisible(sym, Boolean(params.showElementLabels));
    if (!visible) continue;

    const fontSize = sym.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE;
    const { width: rawW, height: rawH } = computeTextPillSize(
      sym.name,
      fontSize,
      sym.labelStyle?.fontFamily,
      'bold',
      38
    );
    const isVert = sym.labelStyle?.orientation === 'vertical';
    const boxW = isVert ? rawH : rawW;
    const boxH = isVert ? rawW : rawH;
    const baseY = getBuildingSymbolLabelBaseY(sym.height, fontSize);

    const slots: Point[] = [
      { x: 0, y: baseY },
      { x: 0, y: -baseY },
      { x: boxW / 2 + Math.max(14, sym.width / 2) + 8, y: 0 },
      { x: -(boxW / 2 + Math.max(14, sym.width / 2) + 8), y: 0 },
      { x: boxW * 0.5, y: baseY + boxH * 1.2 },
      { x: -boxW * 0.5, y: baseY + boxH * 1.2 },
    ];
    const chosen = pickClearCandidate(
      slots.map((sl) => ({
        x: sl.x,
        y: sl.y,
        box: { cx: sym.x + sl.x, cy: sym.y + sl.y, halfW: boxW / 2, halfH: boxH / 2 },
      }))
    );
    occupied.push(chosen.box);
    buildingLabelOffsets.set(sym.id, { x: chosen.x, y: chosen.y });
  }

  // 6. Cable Length Numbers (avoiding EVERY fixed & placed text label above!)
  const cableInputs: CableLabelInput[] = params.showCableLengths === false
    ? []
    : params.cables
        .filter((cable) => !pinnedCableIds.has(cable.id))
        .map((cable) => {
          const anchor = resolveCableAnchor(cable, params.elements, params.site, params.allSites);
          const pts = getCableFullPoints(cable, params.elements, params.site, params.allSites);
          const metrics = calculateCableMetrics(
            pts,
            params.pixelsPerMeter,
            CABLE_SLACK_MULTIPLIER,
            cable.cableType,
            anchor?.verticalMeters ?? 0,
            anchor?.interBuildingMeters ?? 0,
            Boolean(anchor?.isCrossBuilding)
          );
          const text = formatCableLengthLabel(metrics, cable.cableType, cable.extensionMethod);
          return { id: cable.id, points: pts, text };
        });

  const autoCableLabels = computeCableLabelPlacements(cableInputs, avoidPoints, occupied);
  for (const [id, pt] of autoCableLabels.entries()) {
    cableLabels.set(id, pt);
  }

  return {
    wallLabels,
    wifiLabels,
    elementLabelOffsets,
    buildingLabelOffsets,
    cableLabels,
  };
}

export function snapToGrid(value: number, gridSize = 10): number {
  return Math.round(value / gridSize) * gridSize;
}

export function formatJackLabel(siteCode: string, rackCode: string, index: number): string {
  const cleanSite = (siteCode.trim() || 'SITE').toUpperCase();
  const cleanRack = (rackCode.trim() || 'R1').toUpperCase();
  const padded = String(Math.max(1, index)).padStart(2, '0');
  return `${cleanSite}-${cleanRack}-P${padded}`;
}

export function angleDegrees(center: Point, handle: Point): number {
  const rad = Math.atan2(handle.y - center.y, handle.x - center.x);
  const deg = (rad * 180) / Math.PI;
  return (deg + 360) % 360;
}
