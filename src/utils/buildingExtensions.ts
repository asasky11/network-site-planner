import type {
  BuildingExtensionAlignment,
  BuildingExtensionSide,
  BuildingExtensionWing,
  BuildingFootprint,
  BuildingSymbol,
  FloorRoom,
  Point,
  RoomDoorSide,
} from '../types/network';
import { createDefaultRoomDoor } from './roomDoor';

export const DEFAULT_EXTENSION_ACCENT = '#0d9488';
export const DEFAULT_EXTENSION_CONNECTOR_WIDTH_M = 2.4;

export const BUILDING_EXTENSION_SIDE_LABELS: Record<BuildingExtensionSide, string> = {
  right: 'يمين المبنى (شرق)',
  left: 'يسار المبنى (غرب)',
  front: 'أمام المبنى (جنوب)',
  back: 'خلف المبنى (شمال)',
};

export const BUILDING_EXTENSION_ALIGNMENT_LABELS: Record<
  Exclude<BuildingExtensionAlignment, 'custom'>,
  string
> = {
  start: 'بداية الجدار',
  center: 'منتصف الجدار',
  end: 'نهاية الجدار',
};

export interface ExtensionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtensionSharedPassageSegment {
  /** Start point of the architectural pass-through opening along the shared wall */
  x1: number;
  y1: number;
  /** End point of the architectural pass-through opening along the shared wall */
  x2: number;
  y2: number;
  /** Midpoint on the shared boundary */
  midX: number;
  midY: number;
  /** Full shared overlap span endpoints */
  overlapStart: Point;
  overlapEnd: Point;
  /** Orientation of the shared wall seam */
  orientation: 'vertical' | 'horizontal';
  /** Outward unit vector pointing from main building INTO the extension */
  normalX: number;
  normalY: number;
  /** Width of the opening in canvas pixels */
  openingWidthPx: number;
}

export interface ExtensionWingAreaUsage {
  totalAreaM2: number;
  roomsAreaM2: number;
  roomsCount: number;
  accessoriesAreaM2: number;
  accessoriesCount: number;
  usedAreaM2: number;
  remainingAreaM2: number;
  overAreaM2: number;
  utilizationPercent: number;
}

/**
 * Checks whether an extension wing is strictly single-story (i.e. does NOT extend onto upper floors).
 */
export function isSingleStoryExtension(
  ext: Pick<BuildingExtensionWing, 'storiesCount' | 'singleStoryOnly'>
): boolean {
  if (ext.singleStoryOnly === false && (ext.storiesCount ?? 1) > 1) return false;
  return (ext.storiesCount ?? 1) <= 1 || ext.singleStoryOnly !== false;
}

/**
 * Returns whether a given point `(x, y)` lies within an extension wing rectangle (with optional tolerance).
 */
export function isPointInExtensionWing(
  x: number,
  y: number,
  ext: Pick<BuildingExtensionWing, 'x' | 'y' | 'width' | 'height'>,
  tolerancePx = 2
): boolean {
  return (
    x >= ext.x - tolerancePx &&
    x <= ext.x + ext.width + tolerancePx &&
    y >= ext.y - tolerancePx &&
    y <= ext.y + ext.height + tolerancePx
  );
}

/**
 * Returns whether a given point lies inside a main building footprint (supports both rectangular and angled-facade polygons).
 */
export function isPointInsideMainFootprint(
  x: number,
  y: number,
  fp?:
    | Pick<
        BuildingFootprint,
        'x' | 'y' | 'width' | 'height' | 'outlinePoints' | 'outlinePolygons' | 'outlineHoles'
      >
    | null,
  tolerancePx = 1
): boolean {
  if (!fp || fp.width <= 0 || fp.height <= 0) return false;
  if (
    x < fp.x + tolerancePx ||
    x > fp.x + fp.width - tolerancePx ||
    y < fp.y + tolerancePx ||
    y > fp.y + fp.height - tolerancePx
  ) {
    return false;
  }
  const pointInPoly = (lx: number, ly: number, poly: readonly Point[]): boolean => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const xi = poly[i].x;
      const yi = poly[i].y;
      const xj = poly[j].x;
      const yj = poly[j].y;
      const intersect =
        yi > ly !== yj > ly && lx < ((xj - xi) * (ly - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  const lx = x - fp.x;
  const ly = y - fp.y;
  if (fp.outlineHoles && fp.outlineHoles.length > 0) {
    if (fp.outlineHoles.some((h) => h.length >= 3 && pointInPoly(lx, ly, h))) {
      return false;
    }
  }
  if (fp.outlinePolygons && fp.outlinePolygons.length > 0) {
    return fp.outlinePolygons.some((poly) => poly.length >= 3 && pointInPoly(lx, ly, poly));
  }
  if (fp.outlinePoints && fp.outlinePoints.length >= 3) {
    return pointInPoly(lx, ly, fp.outlinePoints);
  }
  return true;
}

/**
 * Resolves the owning `BuildingExtensionWing.id` for a room/corridor:
 * 1. Explicit `room.extensionWingId` if that wing still exists in `extensions`.
 * 2. Spatial fallback: room center sits inside an extension wing AND outside the main building footprint.
 */
export function resolveRoomExtensionWingId(
  room: Pick<FloorRoom, 'x' | 'y' | 'width' | 'height' | 'extensionWingId'>,
  extensions?: readonly BuildingExtensionWing[] | null,
  mainFootprint?: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height'> | null
): string | null {
  if (!extensions || extensions.length === 0) return null;
  if (room.extensionWingId) {
    const exact = extensions.find((ext) => ext.id === room.extensionWingId);
    if (exact) return exact.id;
  }
  const cx = room.x + room.width / 2;
  const cy = room.y + room.height / 2;
  if (isPointInsideMainFootprint(cx, cy, mainFootprint, 2)) {
    return null;
  }
  const hit = extensions.find((ext) => isPointInExtensionWing(cx, cy, ext, 2));
  return hit ? hit.id : null;
}

/**
 * Resolves whether a building symbol sits inside an extension wing (and outside the main building footprint).
 */
export function resolveSymbolExtensionWingId(
  sym: Pick<BuildingSymbol, 'x' | 'y' | 'roomId'>,
  extensions?: readonly BuildingExtensionWing[] | null,
  mainFootprint?: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height'> | null,
  rooms?: readonly FloorRoom[]
): string | null {
  if (!extensions || extensions.length === 0) return null;
  if (sym.roomId && rooms && rooms.length > 0) {
    const ownerRoom = rooms.find((r) => r.id === sym.roomId);
    if (ownerRoom) {
      const roomExtId = resolveRoomExtensionWingId(ownerRoom, extensions, mainFootprint);
      if (roomExtId) return roomExtId;
    }
  }
  if (isPointInsideMainFootprint(sym.x, sym.y, mainFootprint, 2)) {
    return null;
  }
  const hit = extensions.find((ext) => isPointInExtensionWing(sym.x, sym.y, ext, 2));
  return hit ? hit.id : null;
}

/**
 * Computes the exact flush-attached canvas rectangle `(x, y, width, height)` for an extension wing
 * attached to one side of the main building footprint (`0px` seam gap, aligned cleanly along the edge).
 */
export function computeAttachedExtensionRect(params: {
  mainFootprint: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height'>;
  attachSide: BuildingExtensionSide;
  widthMeters: number;
  depthMeters: number;
  pixelsPerMeter: number;
  alignment?: BuildingExtensionAlignment;
  edgeOffsetMeters?: number;
}): ExtensionRect {
  const {
    mainFootprint,
    attachSide,
    pixelsPerMeter,
    alignment = 'center',
    edgeOffsetMeters = 0,
  } = params;
  const ppm = Math.max(1, pixelsPerMeter || 25);
  const safeW = Math.max(2, Math.min(200, Number.isFinite(params.widthMeters) ? params.widthMeters : 10));
  const safeD = Math.max(2, Math.min(200, Number.isFinite(params.depthMeters) ? params.depthMeters : 8));
  const wPx = Math.max(40, Math.round(safeW * ppm));
  const hPx = Math.max(40, Math.round(safeD * ppm));
  const offPx = Math.round((Number.isFinite(edgeOffsetMeters) ? edgeOffsetMeters : 0) * ppm);

  if (attachSide === 'right' || attachSide === 'left') {
    const x =
      attachSide === 'right'
        ? Math.round(mainFootprint.x + mainFootprint.width)
        : Math.round(mainFootprint.x - wPx);
    let y: number;
    if (alignment === 'start') {
      y = Math.round(mainFootprint.y) + offPx;
    } else if (alignment === 'end') {
      y = Math.round(mainFootprint.y + mainFootprint.height - hPx) + offPx;
    } else {
      y = Math.round(mainFootprint.y + (mainFootprint.height - hPx) / 2) + offPx;
    }
    return { x, y, width: wPx, height: hPx };
  }

  // 'front' (+Y / bottom) or 'back' (-Y / top)
  const y =
    attachSide === 'front'
      ? Math.round(mainFootprint.y + mainFootprint.height)
      : Math.round(mainFootprint.y - hPx);
  let x: number;
  if (alignment === 'start') {
    x = Math.round(mainFootprint.x) + offPx;
  } else if (alignment === 'end') {
    x = Math.round(mainFootprint.x + mainFootprint.width - wPx) + offPx;
  } else {
    x = Math.round(mainFootprint.x + (mainFootprint.width - wPx) / 2) + offPx;
  }
  return { x, y, width: wPx, height: hPx };
}

/**
 * Infers which side of `mainFootprint` an existing bounding rectangle sits closest to.
 */
export function inferAttachmentSideFromRect(
  rect: ExtensionRect,
  mainFootprint?: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height'> | null
): BuildingExtensionSide {
  if (!mainFootprint) return 'right';
  const rCx = rect.x + rect.width / 2;
  const rCy = rect.y + rect.height / 2;
  const fpCx = mainFootprint.x + mainFootprint.width / 2;
  const fpCy = mainFootprint.y + mainFootprint.height / 2;

  const dxRight = Math.abs(rect.x - (mainFootprint.x + mainFootprint.width));
  const dxLeft = Math.abs(rect.x + rect.width - mainFootprint.x);
  const dyFront = Math.abs(rect.y - (mainFootprint.y + mainFootprint.height));
  const dyBack = Math.abs(rect.y + rect.height - mainFootprint.y);

  const candidates: Array<{ side: BuildingExtensionSide; dist: number; directional: boolean }> = [
    { side: 'right', dist: dxRight, directional: rCx >= fpCx },
    { side: 'left', dist: dxLeft, directional: rCx <= fpCx },
    { side: 'front', dist: dyFront, directional: rCy >= fpCy },
    { side: 'back', dist: dyBack, directional: rCy <= fpCy },
  ];
  candidates.sort((a, b) => {
    if (a.directional !== b.directional) return a.directional ? -1 : 1;
    return a.dist - b.dist;
  });
  return candidates[0].side;
}

/**
 * Computes the exact shared-wall passage opening segment bridging an extension wing and the main building.
 * Returns `null` if the extension is not connected or doesn't adjoin the main building within tolerance.
 */
export function computeExtensionSharedPassageSegment(
  ext: BuildingExtensionWing,
  mainFootprint?: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height'> | null,
  pixelsPerMeter = 25
): ExtensionSharedPassageSegment | null {
  if (ext.connectedToMainBuilding === false || !mainFootprint) return null;
  const ppm = Math.max(1, pixelsPerMeter || 25);
  const desiredWidthM = Math.max(
    1.2,
    Math.min(8, Number(ext.connectorWidthMeters) || DEFAULT_EXTENSION_CONNECTOR_WIDTH_M)
  );
  const tol = Math.max(18, ppm * 0.8);

  const fpLeft = mainFootprint.x;
  const fpRight = mainFootprint.x + mainFootprint.width;
  const fpTop = mainFootprint.y;
  const fpBottom = mainFootprint.y + mainFootprint.height;

  const extLeft = ext.x;
  const extRight = ext.x + ext.width;
  const extTop = ext.y;
  const extBottom = ext.y + ext.height;

  // Vertical seam (attached to right or left side of main building)
  const overlapY0 = Math.max(fpTop, extTop);
  const overlapY1 = Math.min(fpBottom, extBottom);
  const overlapY = overlapY1 - overlapY0;

  // Horizontal seam (attached to front or back side of main building)
  const overlapX0 = Math.max(fpLeft, extLeft);
  const overlapX1 = Math.min(fpRight, extRight);
  const overlapX = overlapX1 - overlapX0;

  if (
    (ext.attachSide === 'right' || Math.abs(extLeft - fpRight) <= tol) &&
    Math.abs(extLeft - fpRight) <= tol &&
    overlapY >= 24
  ) {
    const seamX = Math.round((fpRight + extLeft) / 2);
    const midY = (overlapY0 + overlapY1) / 2;
    const openW = Math.min(overlapY * 0.72, Math.max(24, desiredWidthM * ppm));
    return {
      x1: seamX,
      y1: midY - openW / 2,
      x2: seamX,
      y2: midY + openW / 2,
      midX: seamX,
      midY,
      overlapStart: { x: seamX, y: overlapY0 },
      overlapEnd: { x: seamX, y: overlapY1 },
      orientation: 'vertical',
      normalX: 1,
      normalY: 0,
      openingWidthPx: openW,
    };
  }

  if (
    (ext.attachSide === 'left' || Math.abs(extRight - fpLeft) <= tol) &&
    Math.abs(extRight - fpLeft) <= tol &&
    overlapY >= 24
  ) {
    const seamX = Math.round((fpLeft + extRight) / 2);
    const midY = (overlapY0 + overlapY1) / 2;
    const openW = Math.min(overlapY * 0.72, Math.max(24, desiredWidthM * ppm));
    return {
      x1: seamX,
      y1: midY - openW / 2,
      x2: seamX,
      y2: midY + openW / 2,
      midX: seamX,
      midY,
      overlapStart: { x: seamX, y: overlapY0 },
      overlapEnd: { x: seamX, y: overlapY1 },
      orientation: 'vertical',
      normalX: -1,
      normalY: 0,
      openingWidthPx: openW,
    };
  }

  if (
    (ext.attachSide === 'front' || Math.abs(extTop - fpBottom) <= tol) &&
    Math.abs(extTop - fpBottom) <= tol &&
    overlapX >= 24
  ) {
    const seamY = Math.round((fpBottom + extTop) / 2);
    const midX = (overlapX0 + overlapX1) / 2;
    const openW = Math.min(overlapX * 0.72, Math.max(24, desiredWidthM * ppm));
    return {
      x1: midX - openW / 2,
      y1: seamY,
      x2: midX + openW / 2,
      y2: seamY,
      midX,
      midY: seamY,
      overlapStart: { x: overlapX0, y: seamY },
      overlapEnd: { x: overlapX1, y: seamY },
      orientation: 'horizontal',
      normalX: 0,
      normalY: 1,
      openingWidthPx: openW,
    };
  }

  if (
    (ext.attachSide === 'back' || Math.abs(extBottom - fpTop) <= tol) &&
    Math.abs(extBottom - fpTop) <= tol &&
    overlapX >= 24
  ) {
    const seamY = Math.round((fpTop + extBottom) / 2);
    const midX = (overlapX0 + overlapX1) / 2;
    const openW = Math.min(overlapX * 0.72, Math.max(24, desiredWidthM * ppm));
    return {
      x1: midX - openW / 2,
      y1: seamY,
      x2: midX + openW / 2,
      y2: seamY,
      midX,
      midY: seamY,
      overlapStart: { x: overlapX0, y: seamY },
      overlapEnd: { x: overlapX1, y: seamY },
      orientation: 'horizontal',
      normalX: 0,
      normalY: -1,
      openingWidthPx: openW,
    };
  }

  return null;
}

/**
 * Generates an architectural interior layout inside an extension wing:
 * - A connecting corridor (`zoneKind: 'corridor'`) leading directly from the shared wall with the main building
 *   into the extension wing.
 * - `roomsCount` neatly proportioned rooms flanking the connecting corridor with doors opening onto it,
 *   all tagged with `extensionWingId: ext.id`.
 */
export function buildExtensionWingRoomsLayout(
  ext: BuildingExtensionWing,
  pixelsPerMeter: number,
  options?: {
    roomsCount?: number;
    includeCorridor?: boolean;
    idPrefix?: string;
  }
): FloorRoom[] {
  const ppm = Math.max(1, pixelsPerMeter || 25);
  const roomsCount = Math.max(0, Math.min(16, Math.round(options?.roomsCount ?? 2)));
  const includeCorridor = options?.includeCorridor !== false;
  const idPrefix = options?.idPrefix ?? `extrm-${Date.now().toString(36)}`;
  const created: FloorRoom[] = [];

  if (roomsCount === 0 && !includeCorridor) return created;

  const isHorizontalCorridor = ext.attachSide === 'right' || ext.attachSide === 'left';
  const desiredCorrW = Math.max(
    1.8 * ppm,
    Math.min(
      (Number(ext.connectorWidthMeters) || DEFAULT_EXTENSION_CONNECTOR_WIDTH_M) * ppm,
      (isHorizontalCorridor ? ext.height : ext.width) * 0.34
    )
  );

  if (isHorizontalCorridor) {
    // Main building is on left (if attachSide === 'right') or right (if attachSide === 'left').
    // Corridor runs horizontally straight from the shared wall through the extension!
    const corrH = includeCorridor ? Math.max(36, Math.round(desiredCorrW)) : 0;
    const canSplitTwoRows = roomsCount >= 2 && ext.height - corrH >= 96;

    if (includeCorridor) {
      const corrY = canSplitTwoRows
        ? Math.round(ext.y + (ext.height - corrH) / 2)
        : Math.round(ext.y + ext.height - corrH);
      created.push({
        id: `${idPrefix}-corr`,
        name: `ممر ربط ${ext.name}`,
        x: Math.round(ext.x),
        y: corrY,
        width: Math.round(ext.width),
        height: corrH,
        zoneKind: 'corridor',
        elevationLevel: 0,
        extensionWingId: ext.id,
        door: null,
        doors: [],
      });

      if (roomsCount > 0) {
        if (canSplitTwoRows) {
          const topCount = Math.ceil(roomsCount / 2);
          const botCount = roomsCount - topCount;
          const topH = Math.max(36, corrY - ext.y);
          const botY = corrY + corrH;
          const botH = Math.max(36, ext.y + ext.height - botY);

          for (let i = 0; i < topCount; i += 1) {
            const x0 = Math.round(ext.x + (i * ext.width) / topCount);
            const x1 = Math.round(ext.x + ((i + 1) * ext.width) / topCount);
            const door = createDefaultRoomDoor('bottom', 0.5, 'single', { swing: 'inward' });
            created.push({
              id: `${idPrefix}-t-${i + 1}`,
              name: `غرفة ملحق ${i + 1}`,
              x: x0,
              y: Math.round(ext.y),
              width: Math.max(36, x1 - x0),
              height: topH,
              zoneKind: 'room',
              elevationLevel: 0,
              extensionWingId: ext.id,
              door,
              doors: [door],
            });
          }
          for (let i = 0; i < botCount; i += 1) {
            const x0 = Math.round(ext.x + (i * ext.width) / botCount);
            const x1 = Math.round(ext.x + ((i + 1) * ext.width) / botCount);
            const door = createDefaultRoomDoor('top', 0.5, 'single', { swing: 'inward' });
            created.push({
              id: `${idPrefix}-b-${i + 1}`,
              name: `غرفة ملحق ${topCount + i + 1}`,
              x: x0,
              y: botY,
              width: Math.max(36, x1 - x0),
              height: botH,
              zoneKind: 'room',
              elevationLevel: 0,
              extensionWingId: ext.id,
              door,
              doors: [door],
            });
          }
        } else {
          const availH = Math.max(36, corrY - ext.y);
          for (let i = 0; i < roomsCount; i += 1) {
            const x0 = Math.round(ext.x + (i * ext.width) / roomsCount);
            const x1 = Math.round(ext.x + ((i + 1) * ext.width) / roomsCount);
            const door = createDefaultRoomDoor('bottom', 0.5, 'single', { swing: 'inward' });
            created.push({
              id: `${idPrefix}-r-${i + 1}`,
              name: `غرفة ملحق ${i + 1}`,
              x: x0,
              y: Math.round(ext.y),
              width: Math.max(36, x1 - x0),
              height: availH,
              zoneKind: 'room',
              elevationLevel: 0,
              extensionWingId: ext.id,
              door,
              doors: [door],
            });
          }
        }
      }
      return created;
    }
  } else {
    // Vertical corridor (attached to 'front' or 'back' of main building):
    // Corridor runs vertically straight from the shared wall through the extension!
    const corrW = includeCorridor ? Math.max(36, Math.round(desiredCorrW)) : 0;
    const canSplitTwoCols = roomsCount >= 2 && ext.width - corrW >= 96;

    if (includeCorridor) {
      const corrX = canSplitTwoCols
        ? Math.round(ext.x + (ext.width - corrW) / 2)
        : Math.round(ext.x);
      created.push({
        id: `${idPrefix}-corr`,
        name: `ممر ربط ${ext.name}`,
        x: corrX,
        y: Math.round(ext.y),
        width: corrW,
        height: Math.round(ext.height),
        zoneKind: 'corridor',
        elevationLevel: 0,
        extensionWingId: ext.id,
        door: null,
        doors: [],
      });

      if (roomsCount > 0) {
        if (canSplitTwoCols) {
          const leftCount = Math.ceil(roomsCount / 2);
          const rightCount = roomsCount - leftCount;
          const leftW = Math.max(36, corrX - ext.x);
          const rightX = corrX + corrW;
          const rightW = Math.max(36, ext.x + ext.width - rightX);

          for (let i = 0; i < leftCount; i += 1) {
            const y0 = Math.round(ext.y + (i * ext.height) / leftCount);
            const y1 = Math.round(ext.y + ((i + 1) * ext.height) / leftCount);
            const door = createDefaultRoomDoor('right', 0.5, 'single', { swing: 'inward' });
            created.push({
              id: `${idPrefix}-l-${i + 1}`,
              name: `غرفة ملحق ${i + 1}`,
              x: Math.round(ext.x),
              y: y0,
              width: leftW,
              height: Math.max(36, y1 - y0),
              zoneKind: 'room',
              elevationLevel: 0,
              extensionWingId: ext.id,
              door,
              doors: [door],
            });
          }
          for (let i = 0; i < rightCount; i += 1) {
            const y0 = Math.round(ext.y + (i * ext.height) / rightCount);
            const y1 = Math.round(ext.y + ((i + 1) * ext.height) / rightCount);
            const door = createDefaultRoomDoor('left', 0.5, 'single', { swing: 'inward' });
            created.push({
              id: `${idPrefix}-rg-${i + 1}`,
              name: `غرفة ملحق ${leftCount + i + 1}`,
              x: rightX,
              y: y0,
              width: rightW,
              height: Math.max(36, y1 - y0),
              zoneKind: 'room',
              elevationLevel: 0,
              extensionWingId: ext.id,
              door,
              doors: [door],
            });
          }
        } else {
          const availX = corrX + corrW;
          const availW = Math.max(36, ext.x + ext.width - availX);
          for (let i = 0; i < roomsCount; i += 1) {
            const y0 = Math.round(ext.y + (i * ext.height) / roomsCount);
            const y1 = Math.round(ext.y + ((i + 1) * ext.height) / roomsCount);
            const door = createDefaultRoomDoor('left', 0.5, 'single', { swing: 'inward' });
            created.push({
              id: `${idPrefix}-v-${i + 1}`,
              name: `غرفة ملحق ${i + 1}`,
              x: availX,
              y: y0,
              width: availW,
              height: Math.max(36, y1 - y0),
              zoneKind: 'room',
              elevationLevel: 0,
              extensionWingId: ext.id,
              door,
              doors: [door],
            });
          }
        }
      }
      return created;
    }
  }

  // Fallback: no corridor, just neatly tiled rooms facing the main building
  const doorTowardMain: RoomDoorSide =
    ext.attachSide === 'right'
      ? 'left'
      : ext.attachSide === 'left'
      ? 'right'
      : ext.attachSide === 'front'
      ? 'top'
      : 'bottom';
  const cols = ext.width >= ext.height ? roomsCount : 1;
  const rows = ext.width >= ext.height ? 1 : roomsCount;
  let idx = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      idx += 1;
      const x0 = Math.round(ext.x + (c * ext.width) / cols);
      const x1 = Math.round(ext.x + ((c + 1) * ext.width) / cols);
      const y0 = Math.round(ext.y + (r * ext.height) / rows);
      const y1 = Math.round(ext.y + ((r + 1) * ext.height) / rows);
      const door = createDefaultRoomDoor(doorTowardMain, 0.5, 'single', { swing: 'inward' });
      created.push({
        id: `${idPrefix}-g-${idx}`,
        name: `غرفة ملحق ${idx}`,
        x: x0,
        y: y0,
        width: Math.max(36, x1 - x0),
        height: Math.max(36, y1 - y0),
        zoneKind: 'room',
        elevationLevel: 0,
        extensionWingId: ext.id,
        door,
        doors: [door],
      });
    }
  }
  return created;
}

/**
 * Computes area usage metrics specifically for a single extension wing.
 */
export function computeExtensionWingAreaUsage(
  ext: BuildingExtensionWing,
  allRooms: readonly FloorRoom[],
  allSymbols: readonly BuildingSymbol[] | undefined,
  pixelsPerMeter: number,
  mainFootprint?: Pick<BuildingFootprint, 'x' | 'y' | 'width' | 'height'> | null
): ExtensionWingAreaUsage {
  const ppm = Math.max(1, pixelsPerMeter || 25);
  const ppm2 = ppm * ppm;
  const totalAreaM2 = Math.max(0, (ext.width * ext.height) / ppm2);

  let roomsAreaM2 = 0;
  let roomsCount = 0;
  for (const r of allRooms) {
    const ownerExtId = resolveRoomExtensionWingId(r, [ext], mainFootprint);
    if (ownerExtId !== ext.id) continue;
    roomsCount += 1;
    if (r.outlinePoints && r.outlinePoints.length >= 3) {
      let sum = 0;
      for (let i = 0; i < r.outlinePoints.length; i += 1) {
        const a = r.outlinePoints[i];
        const b = r.outlinePoints[(i + 1) % r.outlinePoints.length];
        sum += a.x * b.y - b.x * a.y;
      }
      roomsAreaM2 += Math.abs(sum) / 2 / ppm2;
    } else {
      roomsAreaM2 += Math.max(0, (r.width * r.height) / ppm2);
    }
  }

  let accessoriesAreaM2 = 0;
  let accessoriesCount = 0;
  for (const sym of allSymbols ?? []) {
    if (
      sym.symbolType === 'door_single' ||
      sym.symbolType === 'door_double' ||
      sym.symbolType === 'window'
    ) {
      continue;
    }
    const symExtId = resolveSymbolExtensionWingId(sym, [ext], mainFootprint, allRooms);
    if (symExtId !== ext.id) continue;
    accessoriesCount += 1;
    accessoriesAreaM2 += Math.max(0, (sym.width * sym.height) / ppm2);
  }

  const usedAreaM2 = roomsAreaM2 + accessoriesAreaM2;
  const remainingAreaM2 = Math.max(0, totalAreaM2 - usedAreaM2);
  const overAreaM2 = Math.max(0, usedAreaM2 - totalAreaM2);
  const utilizationPercent =
    totalAreaM2 > 0 ? Math.round((usedAreaM2 / totalAreaM2) * 100) : 0;

  return {
    totalAreaM2,
    roomsAreaM2,
    roomsCount,
    accessoriesAreaM2,
    accessoriesCount,
    usedAreaM2,
    remainingAreaM2,
    overAreaM2,
    utilizationPercent,
  };
}
