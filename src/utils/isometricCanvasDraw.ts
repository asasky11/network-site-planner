import {
  BlueprintIsometricPrintConfig,
  Point,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import {
  buildIsometricBuildingScene,
  buildIsometricCampusScene,
  ISO_WALL_MATERIAL_THEMES,
  IsoBuildingScene,
  IsoCableGeometry,
  IsoCampusScene,
  IsoFloorLayer,
  normalizeRotationDeg,
} from './isometricProjection';
import {
  computeBlueprintWithSiteLegendLayout,
  computeSiteKeyLegendStats,
  drawSiteKeyLegendOnCanvas,
} from './siteLegend';
import {
  DEFAULT_ITEM_LABEL_FONT_SIZE,
  midpointOfPolyline,
  MIN_LABEL_FONT_SIZE,
} from './geometry';
import { getFloorShortBadge } from './floorOrder';
import { isStairSymbolType } from './staircase';

export const DEFAULT_ISOMETRIC_PRINT_CONFIG: BlueprintIsometricPrintConfig = {
  isoScope: 'building',
  rotationDeg: 0,
  wallHeight: 36,
  wallOpacity: 0.72,
  floorGap: 0,
  cableRoutingMode: 'wall',
  wallMaterial: 'modern_gypsum',
  showLabels: true,
  showCables: true,
};

export function resolveIsometricPrintConfig(
  partial?: Partial<BlueprintIsometricPrintConfig>
): BlueprintIsometricPrintConfig {
  return {
    isoScope: partial?.isoScope ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.isoScope,
    rotationDeg: normalizeRotationDeg(
      partial?.rotationDeg ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.rotationDeg
    ),
    wallHeight: Math.max(0, Math.min(64, partial?.wallHeight ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.wallHeight)),
    wallOpacity: Math.max(
      0.2,
      Math.min(0.95, partial?.wallOpacity ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.wallOpacity)
    ),
    floorGap: Math.max(0, Math.min(160, partial?.floorGap ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.floorGap)),
    cableRoutingMode: partial?.cableRoutingMode ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.cableRoutingMode,
    wallMaterial: partial?.wallMaterial ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.wallMaterial,
    showLabels: partial?.showLabels ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.showLabels,
    showCables: partial?.showCables ?? DEFAULT_ISOMETRIC_PRINT_CONFIG.showCables,
  };
}

export interface IsometricDrawParams {
  sites: readonly SiteFloorPlan[];
  subFacilities: readonly SubFacility[];
  activeSiteId?: string;
  targetBuildingId?: string;
  /** Optional explicit floor list (overrides targetBuildingId/activeSiteId for per-floor iso sheets) */
  explicitFloors?: readonly SiteFloorPlan[];
  config?: Partial<BlueprintIsometricPrintConfig>;
  /** Hide HUD badges/legend on tiny thumbnail previews */
  compactPreview?: boolean;
  /** Draw the CAD Site Key Legend Box beside the isometric drawing at the bottom-right corner (default true when not compact) */
  showSiteLegend?: boolean;
}

export interface IsometricResolvedTarget {
  isoScope: BlueprintIsometricPrintConfig['isoScope'];
  targetBuilding?: SubFacility;
  targetFloors: SiteFloorPlan[];
  titleAr: string;
  subtitleAr: string;
}

export function resolveIsometricPrintTarget(params: {
  sites: readonly SiteFloorPlan[];
  subFacilities: readonly SubFacility[];
  activeSiteId?: string;
  targetBuildingId?: string;
  explicitFloors?: readonly SiteFloorPlan[];
  config?: Partial<BlueprintIsometricPrintConfig>;
}): IsometricResolvedTarget {
  const cfg = resolveIsometricPrintConfig(params.config);
  const activeSite =
    params.sites.find((s) => s.id === params.activeSiteId) ?? params.sites[0];

  if (params.explicitFloors && params.explicitFloors.length > 0) {
    const sorted = [...params.explicitFloors].sort(
      (a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1)
    );
    const bld = params.subFacilities.find((sf) => sf.id === sorted[0]?.subFacilityId);
    const isSingle = sorted.length === 1;
    return {
      isoScope: isSingle ? 'activeFloor' : 'building',
      targetBuilding: bld,
      targetFloors: sorted,
      titleAr: isSingle
        ? `منظور أيزومتري 2.5D — ${bld ? `${bld.name} / ` : ''}${sorted[0].name} (${sorted[0].siteCode})`
        : `منظور أيزومتري 2.5D — ${bld ? `${bld.name} (${bld.code})` : 'المبنى'} (${sorted.length} أدوار)`,
      subtitleAr: `زاوية ${Math.round(cfg.rotationDeg)}° • ${
        cfg.cableRoutingMode === 'wall' ? 'تمديد على الجدران' : 'تمديد أرضي'
      }`,
    };
  }

  if (cfg.isoScope === 'campus' && params.subFacilities.length > 0) {
    const allSorted = [...params.sites].sort(
      (a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1)
    );
    return {
      isoScope: 'campus',
      targetFloors: allSorted,
      titleAr: `المنظور الأيزومتري 2.5D للمخطط العام للكيان (${params.subFacilities.length} مبانٍ • ${params.sites.length} أدوار)`,
      subtitleAr: `زاوية ${Math.round(cfg.rotationDeg)}° • ${
        cfg.floorGap === 0 ? 'أدوار متلاصقة' : `تباعد رأسي ${cfg.floorGap}`
      }`,
    };
  }

  const resolvedBldId =
    params.targetBuildingId || activeSite?.subFacilityId || params.subFacilities[0]?.id;
  const targetBuilding =
    params.subFacilities.find((sf) => sf.id === resolvedBldId) ?? params.subFacilities[0];

  if (cfg.isoScope === 'activeFloor' && activeSite) {
    const floorBld = params.subFacilities.find((sf) => sf.id === activeSite.subFacilityId);
    return {
      isoScope: 'activeFloor',
      targetBuilding: floorBld,
      targetFloors: [activeSite],
      titleAr: `منظور أيزومتري 2.5D — ${floorBld ? `${floorBld.name} / ` : ''}${activeSite.name} (${activeSite.siteCode})`,
      subtitleAr: `زاوية ${Math.round(cfg.rotationDeg)}° • ${
        cfg.cableRoutingMode === 'wall' ? 'تمديد على الجدران' : 'تمديد أرضي'
      }`,
    };
  }

  const bldFloors = (
    targetBuilding
      ? params.sites.filter((s) => !s.subFacilityId || s.subFacilityId === targetBuilding.id)
      : params.sites
  )
    .slice()
    .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1));

  const effectiveFloors = bldFloors.length > 0 ? bldFloors : activeSite ? [activeSite] : [];

  return {
    isoScope: 'building',
    targetBuilding,
    targetFloors: effectiveFloors,
    titleAr: `منظور أيزومتري 2.5D — ${
      targetBuilding ? `${targetBuilding.name} (${targetBuilding.code})` : 'المبنى'
    } (${effectiveFloors.length} ${effectiveFloors.length === 1 ? 'دور' : 'أدوار'})`,
    subtitleAr: `زاوية ${Math.round(cfg.rotationDeg)}° • ${
      cfg.floorGap === 0 ? 'أدوار متلاصقة' : `تباعد أدوار ${cfg.floorGap}`
    } • ${cfg.cableRoutingMode === 'wall' ? 'تمديد على الجدران' : 'تمديد أرضي'}`,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function tracePoly(ctx: CanvasRenderingContext2D, points: readonly Point[], closed = true): void {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  if (closed) ctx.closePath();
}

function drawPillLabel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  opts: {
    fontSize: number;
    bgFill: string;
    borderColor: string;
    textColor: string;
    padX?: number;
    padY?: number;
    borderWidth?: number;
    pointerDown?: boolean;
  }
): void {
  if (!text) return;
  ctx.save();
  ctx.font = `bold ${opts.fontSize}px Arial, Tahoma, sans-serif`;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(text);
  const padX = opts.padX ?? opts.fontSize * 0.6;
  const padY = opts.padY ?? opts.fontSize * 0.32;
  const pillW = Math.max(opts.fontSize * 2.2, metrics.width + padX * 2);
  const pillH = opts.fontSize + padY * 2;
  const rx = cx - pillW / 2;
  const ry = opts.pointerDown ? cy - pillH - opts.fontSize * 0.45 : cy - pillH / 2;

  drawRoundedRect(ctx, rx, ry, pillW, pillH, Math.min(6, pillH * 0.35));
  ctx.fillStyle = opts.bgFill;
  ctx.fill();
  ctx.strokeStyle = opts.borderColor;
  ctx.lineWidth = opts.borderWidth ?? 1.1;
  ctx.stroke();

  if (opts.pointerDown) {
    const triH = opts.fontSize * 0.45;
    const triHalfW = opts.fontSize * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx - triHalfW, ry + pillH - 0.5);
    ctx.lineTo(cx, ry + pillH + triH);
    ctx.lineTo(cx + triHalfW, ry + pillH - 0.5);
    ctx.closePath();
    ctx.fillStyle = opts.bgFill;
    ctx.fill();
  }

  ctx.fillStyle = opts.textColor;
  ctx.fillText(text, cx, ry + pillH / 2 + 0.5);
  ctx.restore();
}

/**
 * Draws a crisp, high-resolution 2.5D Isometric Architectural & Network Blueprint
 * directly onto any 2D Canvas box (browser print sheet, PDF page, or live modal preview).
 */
export function drawIsometricBlueprintIntoBox(
  ctx: CanvasRenderingContext2D,
  params: IsometricDrawParams,
  box: { x: number; y: number; w: number; h: number }
): { sceneBounds: { x: number; y: number; width: number; height: number } | null } {
  const cfg = resolveIsometricPrintConfig(params.config);
  const target = resolveIsometricPrintTarget(params);
  const slabThickness = 8;
  const effectiveFloorSpacing = Math.max(20, cfg.wallHeight + slabThickness) + cfg.floorGap;

  let campusScene: IsoCampusScene | null = null;
  let buildingScene: IsoBuildingScene | null = null;

  if (target.isoScope === 'campus' && params.subFacilities.length > 0) {
    campusScene = buildIsometricCampusScene({
      subFacilities: params.subFacilities,
      sites: params.sites,
      options: {
        rotationDeg: cfg.rotationDeg,
        wallHeight: cfg.wallHeight,
        floorSpacing: effectiveFloorSpacing,
        slabThickness,
        cableRoutingMode: cfg.cableRoutingMode,
        wallMaterial: cfg.wallMaterial,
      },
    });
  } else if (target.targetFloors.length > 0) {
    buildingScene = buildIsometricBuildingScene(target.targetFloors, {
      rotationDeg: cfg.rotationDeg,
      wallHeight: cfg.wallHeight,
      floorSpacing: effectiveFloorSpacing,
      slabThickness,
      cableRoutingMode: cfg.cableRoutingMode,
      wallMaterial: cfg.wallMaterial,
      allSites: params.sites,
    });
  }

  const activeBounds = campusScene?.bounds ?? buildingScene?.bounds ?? null;

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();

  // Clean high-contrast light architectural print backdrop
  const bgGrad = ctx.createLinearGradient(box.x, box.y, box.x, box.y + box.h);
  bgGrad.addColorStop(0, '#f8fafc');
  bgGrad.addColorStop(1, '#ffffff');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(box.x, box.y, box.w, box.h);

  // Subtle background drafting dot grid for engineering polish (only on full-res sheets)
  if (!params.compactPreview && box.w >= 700) {
    ctx.save();
    ctx.fillStyle = '#e2e8f0';
    const step = 36;
    for (let gx = box.x + step; gx < box.x + box.w; gx += step) {
      for (let gy = box.y + step; gy < box.y + box.h; gy += step) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }
    ctx.restore();
  }

  if (!activeBounds || (activeBounds.width <= 0 && activeBounds.height <= 0)) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748b';
    ctx.font = `bold ${Math.max(12, Math.round(box.w * 0.018))}px Arial, Tahoma, sans-serif`;
    ctx.fillText('لا توجد عناصر مرسومة للعرض الأيزومتري حالياً', box.x + box.w / 2, box.y + box.h / 2);
    ctx.restore();
    return { sceneBounds: null };
  }

  // Reserve generous margins so rooftop badges, floor labels, and bottom-side Site Key Legend never clip
  const isCompact = Boolean(params.compactPreview || box.w < 680);
  const includeIsoSiteLegend = !isCompact && (params.showSiteLegend ?? true);
  const { drawingBox: isoDrawBox, legendBox: isoLegendBox } = computeBlueprintWithSiteLegendLayout(
    box,
    includeIsoSiteLegend
  );
  const padX = Math.max(24, isoDrawBox.w * (isCompact ? 0.07 : 0.065));
  const padTop = Math.max(24, isoDrawBox.h * (isCompact ? 0.09 : 0.075));
  const padBottom = Math.max(24, isoDrawBox.h * (isCompact ? 0.09 : 0.085));

  const availW = Math.max(80, isoDrawBox.w - padX * 2);
  const availH = Math.max(60, isoDrawBox.h - padTop - padBottom);
  const sceneW = Math.max(120, activeBounds.width);
  const sceneH = Math.max(100, activeBounds.height);
  const scale = Math.min(availW / sceneW, availH / sceneH);

  const offsetX =
    isoDrawBox.x + padX + (availW - sceneW * scale) / 2 - activeBounds.x * scale;
  const offsetY =
    isoDrawBox.y + padTop + (availH - sceneH * scale) / 2 - activeBounds.y * scale;

  // Convert screen-pixel sizes back to world units so strokes & labels stay crisp at any canvas size
  const uiScale = isCompact ? 0.55 : Math.max(0.9, Math.min(1.65, box.w / 1450));
  const pxToWorld = (px: number) => (px * uiScale) / Math.max(0.15, scale);

  const renderFloorLayer = (
    floorLayer: IsoFloorLayer,
    opts?: { isCampusContext?: boolean; headerColor?: string }
  ) => {
    const isCampusCtx = Boolean(opts?.isCampusContext);

    // Collect distinct partial-story elevation levels (0 = base floor, 1+ = stacked mezzanine/upper rooms)
    const levelSet = new Set<number>([0]);
    floorLayer.rooms.forEach((rm) => levelSet.add(rm.elevationLevel));
    floorLayer.buildingSymbols.forEach((sym) => levelSet.add(sym.elevationLevel));
    floorLayer.equipment.forEach((eq) => levelSet.add(eq.elevationLevel));
    floorLayer.cables.forEach((cab) => levelSet.add(cab.elevationLevel ?? 0));
    floorLayer.walls.forEach((w) => levelSet.add(w.elevationLevel ?? 0));
    const elevationLevels = Array.from(levelSet).sort((a, b) => a - b);

    // 0. Ground-Level Outdoor Open Space / Parking Lot Apron (rendered beneath ground slab)
    if (floorLayer.openSpace) {
      const os = floorLayer.openSpace;
      ctx.save();
      tracePoly(ctx, os.polygon, true);
      ctx.fillStyle = os.fillColor;
      ctx.fill();
      ctx.strokeStyle = os.borderColor;
      ctx.lineWidth = pxToWorld(1.8);
      ctx.setLineDash([pxToWorld(8), pxToWorld(5)]);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.setLineDash([]);

      if (os.driveLaneLines.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = pxToWorld(1.3);
        ctx.setLineDash([pxToWorld(8), pxToWorld(6)]);
        for (const [pA, pB] of os.driveLaneLines) {
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (os.stallLines.length > 0) {
        ctx.save();
        ctx.strokeStyle = os.stripeColor;
        ctx.lineWidth = pxToWorld(1.0);
        for (const [pA, pB] of os.stallLines) {
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (!isCampusCtx && cfg.showLabels) {
        drawPillLabel(ctx, os.badgePoint.x, os.badgePoint.y, os.badgeText, {
          fontSize: pxToWorld(10),
          bgFill: os.badgeBg,
          borderColor: os.badgeBorder,
          textColor: '#ffffff',
          borderWidth: pxToWorld(1),
        });
      }
      ctx.restore();
    }

    // 1. Concrete 3D Floor Slab Sides & Top
    floorLayer.slabSideQuads.forEach((sq) => {
      tracePoly(ctx, sq.points, true);
      ctx.fillStyle = sq.fill;
      ctx.fill();
      ctx.strokeStyle = sq.stroke;
      ctx.lineWidth = pxToWorld(1.1);
      ctx.lineJoin = 'round';
      ctx.stroke();
    });

    if (floorLayer.slabHoles && floorLayer.slabHoles.length > 0) {
      ctx.beginPath();
      if (floorLayer.slabTop.length >= 3) {
        ctx.moveTo(floorLayer.slabTop[0].x, floorLayer.slabTop[0].y);
        for (let i = 1; i < floorLayer.slabTop.length; i += 1) {
          ctx.lineTo(floorLayer.slabTop[i].x, floorLayer.slabTop[i].y);
        }
        ctx.closePath();
      }
      floorLayer.slabHoles.forEach((hole) => {
        if (hole.length < 3) return;
        ctx.moveTo(hole[0].x, hole[0].y);
        for (let i = 1; i < hole.length; i += 1) {
          ctx.lineTo(hole[i].x, hole[i].y);
        }
        ctx.closePath();
      });
      ctx.fillStyle = '#ffffff';
      ctx.fill('evenodd');
      ctx.strokeStyle = opts?.headerColor ?? '#475569';
      ctx.lineWidth = pxToWorld(isCampusCtx ? 1.4 : 1.9);
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else {
      tracePoly(ctx, floorLayer.slabTop, true);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = opts?.headerColor ?? '#475569';
      ctx.lineWidth = pxToWorld(isCampusCtx ? 1.4 : 1.9);
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    (floorLayer.extraSlabs ?? []).forEach((exSlab) => {
      exSlab.slabSideQuads.forEach((sq) => {
        tracePoly(ctx, sq.points, true);
        ctx.fillStyle = sq.fill;
        ctx.fill();
        ctx.strokeStyle = sq.stroke;
        ctx.lineWidth = pxToWorld(1.1);
        ctx.lineJoin = 'round';
        ctx.stroke();
      });
      tracePoly(ctx, exSlab.slabTop, true);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = opts?.headerColor ?? '#475569';
      ctx.lineWidth = pxToWorld(isCampusCtx ? 1.4 : 1.9);
      ctx.lineJoin = 'round';
      ctx.stroke();
    });

    // 1.5. Attached Single-Story Extension / Annex Wing Slabs
    (floorLayer.extensionSlabs ?? []).forEach((extSlab) => {
      extSlab.slabSideQuads.forEach((sq) => {
        tracePoly(ctx, sq.points, true);
        ctx.fillStyle = sq.fill;
        ctx.fill();
        ctx.strokeStyle = sq.stroke;
        ctx.lineWidth = pxToWorld(1.0);
        ctx.lineJoin = 'round';
        ctx.stroke();
      });
      ctx.save();
      tracePoly(ctx, extSlab.slabTop, true);
      ctx.fillStyle = '#f0fdfa';
      ctx.fill();
      ctx.strokeStyle = extSlab.accentColor;
      ctx.lineWidth = pxToWorld(1.6);
      ctx.setLineDash([pxToWorld(7), pxToWorld(4)]);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
      if (extSlab.roofRimPolygon) {
        tracePoly(ctx, extSlab.roofRimPolygon, true);
        ctx.strokeStyle = '#0f766e';
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = pxToWorld(1.1);
        ctx.setLineDash([pxToWorld(5), pxToWorld(4)]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      if (!isCampusCtx && cfg.showLabels) {
        drawPillLabel(ctx, extSlab.badgePoint.x, extSlab.badgePoint.y, extSlab.badgeText, {
          fontSize: pxToWorld(9.5),
          bgFill: '#134e4a',
          borderColor: '#2dd4bf',
          textColor: '#ffffff',
          borderWidth: pxToWorld(1),
        });
      }
    });

    // Floor level badge tag
    if (!isCampusCtx && cfg.showLabels) {
      const badge = getFloorShortBadge(floorLayer.site, floorLayer.floorIndex);
      drawPillLabel(
        ctx,
        floorLayer.floorBadgePoint.x,
        floorLayer.floorBadgePoint.y,
        `[${badge}] ${floorLayer.site.name} (${floorLayer.site.elements.length})`,
        {
          fontSize: pxToWorld(11.5),
          bgFill: '#0369a1',
          borderColor: '#0284c7',
          textColor: '#ffffff',
          borderWidth: pxToWorld(1.2),
        }
      );
    }

    // Stacked sub-levels
    elevationLevels.forEach((lvl) => {
      const levelRooms = floorLayer.rooms.filter((rm) => rm.elevationLevel === lvl);
      const levelSymbols = floorLayer.buildingSymbols.filter(
        (sym) => sym.elevationLevel === lvl
      );
      const levelCables = floorLayer.cables.filter((cab) => (cab.elevationLevel ?? 0) === lvl);
      const levelEquipment = floorLayer.equipment.filter((eq) => eq.elevationLevel === lvl);
      const levelWalls = floorLayer.walls.filter((w) => (w.elevationLevel ?? 0) === lvl);

      // 2. Room Floor Surfaces
      levelRooms.forEach((rm) => {
        if (rm.upperSlabSideQuads) {
          rm.upperSlabSideQuads.forEach((sq) => {
            ctx.save();
            ctx.globalAlpha = sq.opacity ?? 0.96;
            tracePoly(ctx, sq.points, true);
            ctx.fillStyle = sq.fill;
            ctx.fill();
            ctx.strokeStyle = sq.stroke;
            ctx.lineWidth = pxToWorld(sq.strokeWidth ?? 1.1);
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          });
        }

        ctx.save();
        tracePoly(ctx, rm.floorPolygon, true);
        ctx.fillStyle = rm.floorFill;
        ctx.fill();
        ctx.strokeStyle = rm.floorStroke;
        ctx.lineWidth = pxToWorld(
          rm.room.zoneKind === 'corridor' ? 0.9 : rm.elevationLevel > 0 ? 1.5 : 1.1
        );
        if (rm.room.zoneKind === 'corridor') {
          ctx.setLineDash([pxToWorld(5), pxToWorld(4)]);
        }
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();

        // Realistic Perspective Floor Tile / Wood Parquet / Raised Floor / Ceramic Mosaic Lines
        if (rm.floorTileLines && rm.floorTileLines.length > 0 && !isCampusCtx) {
          ctx.save();
          ctx.lineWidth = pxToWorld(0.65);
          rm.floorTileLines.forEach((tl) => {
            ctx.globalAlpha = tl.opacity ?? 0.52;
            ctx.strokeStyle = tl.stroke;
            ctx.beginPath();
            ctx.moveTo(tl.points[0].x, tl.points[0].y);
            ctx.lineTo(tl.points[1].x, tl.points[1].y);
            ctx.stroke();
          });
          ctx.restore();
        }

        if (cfg.showLabels && !isCampusCtx) {
          ctx.save();
          ctx.font = `bold ${pxToWorld(10.5)}px Arial, Tahoma, sans-serif`;
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = pxToWorld(2.8);
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.lineJoin = 'round';
          const labelY = rm.upperBadgeLabel
            ? rm.labelPoint.y - pxToWorld(7)
            : rm.labelPoint.y;
          ctx.strokeText(rm.room.name, rm.labelPoint.x, labelY);
          ctx.fillStyle = '#0f172a';
          ctx.fillText(rm.room.name, rm.labelPoint.x, labelY);
          ctx.restore();

          if (rm.upperBadgeLabel) {
            drawPillLabel(ctx, rm.labelPoint.x, rm.labelPoint.y + pxToWorld(9), rm.upperBadgeLabel, {
              fontSize: pxToWorld(8.5),
              bgFill: '#4338ca',
              borderColor: '#ffffff',
              textColor: '#ffffff',
              borderWidth: pxToWorld(0.9),
            });
          }
        }
      });

      // 3. Depth-Sorted Extruded 3D Walls, Baseboards, Ceramic Wet-Zone Trim & Solid Coping Caps
      if (cfg.wallHeight > 1) {
        const allWalls = [
          ...levelRooms.flatMap((rm) => [
            ...rm.wallQuads.map((quad) => ({ quad, orderBias: 0 })),
            ...(rm.wallDetailQuads ?? []).map((quad) => ({ quad, orderBias: 0.05 })),
          ]),
          ...levelWalls.flatMap((w) => [
            { quad: w.quad, orderBias: 0 },
            ...(w.baseboardQuad ? [{ quad: w.baseboardQuad, orderBias: 0.05 }] : []),
          ]),
        ].sort((a, b) => a.quad.depth - b.quad.depth || a.orderBias - b.orderBias);

        allWalls.forEach(({ quad }) => {
          ctx.save();
          ctx.globalAlpha = Math.min(quad.opacity ?? 0.84, cfg.wallOpacity);
          tracePoly(ctx, quad.points, true);
          ctx.fillStyle = quad.fill;
          ctx.fill();
          ctx.strokeStyle = quad.stroke;
          ctx.lineWidth = pxToWorld(quad.strokeWidth ?? 0.95);
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        });

        const allCaps = [
          ...levelRooms.flatMap((rm) => rm.wallCapQuads ?? []),
          ...levelWalls.filter((w) => Boolean(w.capQuad)).map((w) => w.capQuad!),
        ].sort((a, b) => a.depth - b.depth);

        allCaps.forEach((quad) => {
          ctx.save();
          ctx.globalAlpha = Math.min(0.95, cfg.wallOpacity + 0.14);
          tracePoly(ctx, quad.points, true);
          ctx.fillStyle = quad.fill;
          ctx.fill();
          ctx.strokeStyle = quad.stroke;
          ctx.lineWidth = pxToWorld(quad.strokeWidth ?? 0.7);
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        });
      }

      // 3.5. 3D Building Symbols (Staircases, Elevators, Doors, HVAC, Restrooms, MEP)
      levelSymbols.forEach((bsym) => {
        bsym.detailPolygons
          ?.filter((dp) => dp.layer === 'back')
          .forEach((dp) => {
            ctx.save();
            ctx.globalAlpha = dp.opacity ?? 1;
            tracePoly(ctx, dp.points, true);
            ctx.fillStyle = dp.fill;
            ctx.fill();
            if (dp.stroke) {
              ctx.strokeStyle = dp.stroke;
              ctx.lineWidth = pxToWorld(dp.strokeWidth ?? 0.7);
              ctx.lineJoin = 'round';
              ctx.stroke();
            }
            ctx.restore();
          });

        bsym.detailLines
          ?.filter((dl) => dl.layer === 'back')
          .forEach((dl) => {
            ctx.save();
            ctx.globalAlpha = dl.opacity ?? 1;
            tracePoly(ctx, dl.points, false);
            ctx.strokeStyle = dl.stroke;
            ctx.lineWidth = pxToWorld(dl.strokeWidth ?? 1.1);
            if (dl.dash) {
              ctx.setLineDash(dl.dash.map((d) => pxToWorld(d)));
            }
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          });

        bsym.prisms.forEach((pr) => {
          pr.sideFaces.forEach((sf) => {
            ctx.save();
            ctx.globalAlpha = sf.opacity ?? pr.opacity ?? 1;
            tracePoly(ctx, sf.points, true);
            ctx.fillStyle = sf.fill;
            ctx.fill();
            ctx.strokeStyle = pr.stroke;
            ctx.lineWidth = pxToWorld(0.85);
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          });
          ctx.save();
          ctx.globalAlpha = pr.opacity ?? 1;
          tracePoly(ctx, pr.topFace, true);
          ctx.fillStyle = pr.topFill;
          ctx.fill();
          ctx.strokeStyle = pr.stroke;
          ctx.lineWidth = pxToWorld(0.85);
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        });

        bsym.detailPolygons
          ?.filter((dp) => dp.layer !== 'back')
          .forEach((dp) => {
            ctx.save();
            ctx.globalAlpha = dp.opacity ?? 1;
            tracePoly(ctx, dp.points, true);
            ctx.fillStyle = dp.fill;
            ctx.fill();
            if (dp.stroke) {
              ctx.strokeStyle = dp.stroke;
              ctx.lineWidth = pxToWorld(dp.strokeWidth ?? 0.7);
              ctx.lineJoin = 'round';
              ctx.stroke();
            }
            ctx.restore();
          });

        bsym.detailLines
          ?.filter((dl) => dl.layer !== 'back')
          .forEach((dl) => {
            ctx.save();
            ctx.globalAlpha = dl.opacity ?? 1;
            tracePoly(ctx, dl.points, false);
            ctx.strokeStyle = dl.stroke;
            ctx.lineWidth = pxToWorld(dl.strokeWidth ?? 1.1);
            if (dl.dash) {
              ctx.setLineDash(dl.dash.map((d) => pxToWorld(d)));
            }
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          });

        bsym.detailDots?.forEach((dd) => {
          ctx.save();
          ctx.beginPath();
          ctx.arc(dd.x, dd.y, Math.max(pxToWorld(0.8), dd.r), 0, Math.PI * 2);
          ctx.fillStyle = dd.fill;
          ctx.fill();
          if (dd.stroke) {
            ctx.strokeStyle = dd.stroke;
            ctx.lineWidth = pxToWorld(0.55);
            ctx.stroke();
          }
          ctx.restore();
        });

        if (
          cfg.showLabels &&
          !isCampusCtx &&
          (isStairSymbolType(bsym.symbol.symbolType) ||
            bsym.symbol.symbolType === 'elevator')
        ) {
          const symPrintFont = Math.max(
            MIN_LABEL_FONT_SIZE,
            bsym.symbol.labelStyle?.fontSize ?? DEFAULT_ITEM_LABEL_FONT_SIZE
          );
          drawPillLabel(
            ctx,
            bsym.labelPoint.x,
            bsym.labelPoint.y - pxToWorld(4),
            bsym.symbol.name,
            {
              fontSize: pxToWorld(symPrintFont),
              bgFill: 'rgba(255,255,255,0.94)',
              borderColor: '#475569',
              textColor: bsym.symbol.labelStyle?.textColor ?? '#0f172a',
              borderWidth: pxToWorld(0.85),
            }
          );
        }
      });

      // 4. Intra-Floor Realistic Wall-Mounted Cables with PVC/Aluminum Trunking & Vertical Conduits
      if (cfg.showCables) {
        levelCables.forEach((cab) => {
          if (cab.points.length < 2) return;
          const baseStroke = pxToWorld(cab.isFiber ? 2.15 : 1.5);

          if (cab.wallMounted && cab.wallShadowPoints && cab.wallShadowPoints.length >= 2) {
            ctx.save();
            tracePoly(ctx, cab.wallShadowPoints, false);
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
            ctx.lineWidth = baseStroke + pxToWorld(2.8);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          }

          if (cab.wallMounted && cab.trunkingSegments && cab.trunkingSegments.length > 0) {
            cab.trunkingSegments.forEach((seg) => {
              ctx.save();
              ctx.globalAlpha = 0.88;
              ctx.beginPath();
              ctx.moveTo(seg[0].x, seg[0].y);
              ctx.lineTo(seg[1].x, seg[1].y);
              ctx.strokeStyle = '#64748b';
              ctx.lineWidth = baseStroke + pxToWorld(3.4);
              ctx.lineCap = 'butt';
              ctx.stroke();

              ctx.globalAlpha = 0.95;
              ctx.beginPath();
              ctx.moveTo(seg[0].x, seg[0].y);
              ctx.lineTo(seg[1].x, seg[1].y);
              ctx.strokeStyle = '#f1f5f9';
              ctx.lineWidth = baseStroke + pxToWorld(1.85);
              ctx.lineCap = 'butt';
              ctx.stroke();
              ctx.restore();
            });
          } else if (cab.wallMounted) {
            ctx.save();
            ctx.globalAlpha = 0.82;
            tracePoly(ctx, cab.points, false);
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = baseStroke + pxToWorld(2.1);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          }

          if (cab.wallMounted && cab.dropSegments && cab.dropSegments.length > 0) {
            cab.dropSegments.forEach((seg) => {
              ctx.save();
              ctx.globalAlpha = 0.88;
              ctx.beginPath();
              ctx.moveTo(seg[0].x, seg[0].y);
              ctx.lineTo(seg[1].x, seg[1].y);
              ctx.strokeStyle = '#475569';
              ctx.lineWidth = baseStroke + pxToWorld(2.5);
              ctx.lineCap = 'round';
              ctx.stroke();

              ctx.globalAlpha = 0.95;
              ctx.beginPath();
              ctx.moveTo(seg[0].x, seg[0].y);
              ctx.lineTo(seg[1].x, seg[1].y);
              ctx.strokeStyle = '#e2e8f0';
              ctx.lineWidth = baseStroke + pxToWorld(1.2);
              ctx.lineCap = 'round';
              ctx.stroke();
              ctx.restore();
            });
          }

          ctx.save();
          tracePoly(ctx, cab.points, false);
          ctx.strokeStyle = cab.color;
          ctx.lineWidth = baseStroke;
          if (cab.isFiber) {
            ctx.setLineDash([pxToWorld(8), pxToWorld(3)]);
          }
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();

          if (cab.wallMounted && cab.junctionNodes) {
            cab.junctionNodes.forEach((pt) => {
              ctx.save();
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, pxToWorld(2.1), 0, Math.PI * 2);
              ctx.fillStyle = '#f8fafc';
              ctx.fill();
              ctx.strokeStyle = '#475569';
              ctx.lineWidth = pxToWorld(0.85);
              ctx.stroke();
              ctx.restore();
            });
          }

          if (cab.wallMounted && cab.dropSegments) {
            cab.dropSegments.forEach((seg) => {
              ctx.save();
              ctx.beginPath();
              ctx.arc(seg[0].x, seg[0].y, pxToWorld(2.0), 0, Math.PI * 2);
              ctx.fillStyle = cab.color;
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = pxToWorld(0.8);
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(seg[1].x, seg[1].y, pxToWorld(1.6), 0, Math.PI * 2);
              ctx.fillStyle = '#f8fafc';
              ctx.fill();
              ctx.strokeStyle = cab.color;
              ctx.lineWidth = pxToWorld(0.75);
              ctx.stroke();
              ctx.restore();
            });
          }

          if (cab.isCrossBuilding && !isCampusCtx && cab.points[0] && cfg.showLabels) {
            drawPillLabel(
              ctx,
              cab.points[0].x,
              cab.points[0].y - pxToWorld(14),
              cab.remoteLabel ?? '⇄ ربط خارجي',
              {
                fontSize: pxToWorld(9),
                bgFill: '#f0fdfa',
                borderColor: '#0d9488',
                textColor: '#134e4a',
                borderWidth: pxToWorld(1.1),
              }
            );
          }
        });
      }

      // 5. Realistic 3D Network Equipment
      levelEquipment.forEach((eq) => {
        const strokeW = pxToWorld(eq.isCompactOutlet ? 0.8 : 1.05);

        eq.sideFaces.forEach((sf) => {
          tracePoly(ctx, sf.points, true);
          ctx.fillStyle = sf.fill;
          ctx.fill();
          ctx.strokeStyle = eq.stroke;
          ctx.lineWidth = strokeW;
          ctx.lineJoin = 'round';
          ctx.stroke();
        });

        tracePoly(ctx, eq.topFace, true);
        ctx.fillStyle = eq.topFill;
        ctx.fill();
        ctx.strokeStyle = eq.stroke;
        ctx.lineWidth = strokeW;
        ctx.lineJoin = 'round';
        ctx.stroke();

        eq.detailPolygons?.forEach((dp) => {
          ctx.save();
          ctx.globalAlpha = dp.opacity ?? 1;
          tracePoly(ctx, dp.points, true);
          ctx.fillStyle = dp.fill;
          ctx.fill();
          if (dp.stroke) {
            ctx.strokeStyle = dp.stroke;
            ctx.lineWidth = pxToWorld(0.55);
            ctx.lineJoin = 'round';
            ctx.stroke();
          }
          ctx.restore();
        });

        eq.detailDots?.forEach((ld) => {
          ctx.save();
          ctx.beginPath();
          ctx.arc(ld.x, ld.y, Math.max(pxToWorld(0.6), ld.r), 0, Math.PI * 2);
          ctx.fillStyle = ld.fill;
          ctx.fill();
          ctx.restore();
        });

        const isMountedSwitch = Boolean(eq.mountedInRackId);
        const showEqLabel =
          cfg.showLabels &&
          !isMountedSwitch &&
          !isCampusCtx &&
          (eq.element.type === 'rack' ||
            eq.element.type === 'switch' ||
            eq.element.type === 'server' ||
            eq.element.type === 'fiber' ||
            (target.isoScope === 'activeFloor' &&
              (eq.element.type === 'wifiAp' ||
                eq.element.type === 'printer' ||
                eq.element.type === 'computer')));

        if (showEqLabel) {
          const rackTypeTag =
            eq.element.type === 'rack'
              ? eq.rackMountType === 'wall_mounted'
                ? 'جدارية'
                : 'دولاب أرضي'
              : '';
          const rackInsideParts: string[] = [];
          if (eq.mountedSwitchesCount) rackInsideParts.push(`${eq.mountedSwitchesCount} سويتش`);
          if (eq.mountedServersCount) rackInsideParts.push(`${eq.mountedServersCount} سيرفر`);
          const labelTxt =
            eq.element.type === 'rack'
              ? rackInsideParts.length > 0
                ? `${eq.element.name} (${rackTypeTag} • ${rackInsideParts.join('، ')})`
                : `${eq.element.name} (${rackTypeTag})`
              : eq.element.name;
          const eqPrintFont = Math.max(
            MIN_LABEL_FONT_SIZE,
            eq.element.labelStyle?.fontSize ??
              (eq.isCompactOutlet ? 6 : DEFAULT_ITEM_LABEL_FONT_SIZE)
          );
          drawPillLabel(ctx, eq.topCenter.x, eq.topCenter.y - pxToWorld(10), labelTxt, {
            fontSize: pxToWorld(eqPrintFont),
            bgFill: 'rgba(255,255,255,0.94)',
            borderColor: eq.stroke,
            textColor: eq.element.labelStyle?.textColor ?? '#0f172a',
            borderWidth: pxToWorld(0.85),
          });
        }
      });
    });
  };

  const renderCrossFloorRisers = (cables: readonly IsoCableGeometry[]) => {
    if (!cfg.showCables) return;
    cables.forEach((cab) => {
      if (cab.points.length < 2) return;
      ctx.save();
      ctx.globalAlpha = 0.28;
      tracePoly(ctx, cab.points, false);
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = pxToWorld(5.8);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      ctx.save();
      tracePoly(ctx, cab.points, false);
      ctx.strokeStyle = cab.color;
      ctx.lineWidth = pxToWorld(2.5);
      if (cab.isFiber) {
        ctx.setLineDash([pxToWorld(9), pxToWorld(3.5)]);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      cab.verticalSegment?.forEach((pt) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pxToWorld(4.8), 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = pxToWorld(1.8);
        ctx.stroke();
        ctx.restore();
      });
    });
  };

  // Apply world-to-box transform
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  if (campusScene) {
    // Master Site Ground Plane
    tracePoly(ctx, campusScene.siteGroundPolygon, true);
    ctx.fillStyle = '#eef2f6';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = pxToWorld(2);
    ctx.stroke();

    // Site Grid Lines
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = pxToWorld(1);
    campusScene.siteGridLines.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });
    ctx.restore();

    // Outdoor Inter-Building Links
    if (cfg.showCables) {
      campusScene.outdoorLinks.forEach((lnk) => {
        if (lnk.points.length < 2) return;
        if (lnk.extensionMethod === 'underground_duct') {
          ctx.save();
          ctx.globalAlpha = 0.34;
          tracePoly(ctx, lnk.points, false);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = pxToWorld(10.5);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        tracePoly(ctx, lnk.points, false);
        ctx.strokeStyle = lnk.exceedsLimit ? '#dc2626' : lnk.color;
        ctx.lineWidth = pxToWorld(3.2);
        if (lnk.extensionMethod === 'aerial_messenger') {
          ctx.setLineDash([pxToWorld(12), pxToWorld(6)]);
        } else if (lnk.isFiber) {
          ctx.setLineDash([pxToWorld(14), pxToWorld(4), pxToWorld(3), pxToWorld(4)]);
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();

        lnk.manholePoints.forEach((mp) => {
          const half = pxToWorld(5.2);
          ctx.save();
          ctx.translate(mp.x, mp.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(-half, -half, half * 2, half * 2);
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = pxToWorld(1.5);
          ctx.strokeRect(-half, -half, half * 2, half * 2);
          ctx.restore();
        });

        if (cfg.showLabels) {
          const mid = midpointOfPolyline(lnk.points);
          drawPillLabel(ctx, mid.x, mid.y, lnk.shortLabel, {
            fontSize: pxToWorld(10.5),
            bgFill: '#ffffff',
            borderColor: lnk.exceedsLimit ? '#dc2626' : lnk.color,
            textColor: lnk.exceedsLimit ? '#b91c1c' : '#0f172a',
            borderWidth: pxToWorld(1.3),
          });
        }
      });
    }

    // All Buildings in 2.5D Isometric
    campusScene.buildings.forEach((bld) => {
      tracePoly(ctx, bld.plinthPolygon, true);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = bld.headerColor;
      ctx.lineWidth = pxToWorld(1.8);
      ctx.stroke();

      bld.floors.forEach((fl) =>
        renderFloorLayer(fl, {
          isCampusContext: true,
          headerColor: bld.headerColor,
        })
      );
      renderCrossFloorRisers(bld.crossFloorCables);

      if (cfg.showLabels) {
        drawPillLabel(
          ctx,
          bld.titleAnchor.x,
          bld.titleAnchor.y,
          `${bld.badgeLabel} (${bld.floors.length} أدوار)`,
          {
            fontSize: pxToWorld(12),
            bgFill: bld.headerColor,
            borderColor: '#ffffff',
            textColor: '#ffffff',
            borderWidth: pxToWorld(1.6),
            pointerDown: true,
          }
        );
      }
    });
  } else if (buildingScene) {
    // Ground drop shadow under lowest built slab(s) (with courtyard holes cut out)
    if (buildingScene.floors[0]) {
      const fl0 = buildingScene.floors[0];
      if (fl0.slabHoles && fl0.slabHoles.length > 0) {
        ctx.beginPath();
        if (fl0.slabTop.length >= 3) {
          ctx.moveTo(fl0.slabTop[0].x + 10, fl0.slabTop[0].y + 22);
          for (let i = 1; i < fl0.slabTop.length; i += 1) {
            ctx.lineTo(fl0.slabTop[i].x + 10, fl0.slabTop[i].y + 22);
          }
          ctx.closePath();
        }
        fl0.slabHoles.forEach((h) => {
          if (h.length < 3) return;
          ctx.moveTo(h[0].x + 10, h[0].y + 22);
          for (let i = 1; i < h.length; i += 1) {
            ctx.lineTo(h[i].x + 10, h[i].y + 22);
          }
          ctx.closePath();
        });
        ctx.fillStyle = 'rgba(15, 23, 42, 0.11)';
        ctx.fill('evenodd');
      } else {
        const shadowPts = fl0.slabTop.map((p) => ({
          x: p.x + 10,
          y: p.y + 22,
        }));
        tracePoly(ctx, shadowPts, true);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.11)';
        ctx.fill();
      }
      (fl0.extraSlabs ?? []).forEach((ex) => {
        const exPts = ex.slabTop.map((p) => ({ x: p.x + 10, y: p.y + 22 }));
        tracePoly(ctx, exPts, true);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.11)';
        ctx.fill();
      });
    }

    buildingScene.floors.forEach((fl) => renderFloorLayer(fl));
    renderCrossFloorRisers(buildingScene.crossFloorCables);
  }

  ctx.restore();

  // Print HUD overlays (Projection badge + Legend) — drawn in box pixel coordinates on full-res canvases
  if (!isCompact) {
    // Top-left Projection & Camera Metadata Pill
    const wallThemeLabel =
      ISO_WALL_MATERIAL_THEMES[cfg.wallMaterial ?? 'modern_gypsum']?.labelAr ?? 'جبس حديث';
    const metaText = `منظور أيزومتري 2.5D  •  زاوية ${Math.round(cfg.rotationDeg)}°  •  جدران: ${wallThemeLabel}  •  ${
      cfg.cableRoutingMode === 'wall' ? 'كيابل على الجدران' : 'كيابل أرضية'
    }${
      target.isoScope !== 'activeFloor'
        ? cfg.floorGap === 0
          ? '  •  أدوار متلاصقة'
          : `  •  تباعد رأسي ${cfg.floorGap}`
        : ''
    }`;
    ctx.save();
    ctx.font = 'bold 14px Arial, Tahoma, sans-serif';
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const metaW = Math.min(box.w - 36, ctx.measureText(metaText).width + 34);
    const metaH = 34;
    const metaX = box.x + 16;
    const metaY = box.y + 14;
    drawRoundedRect(ctx, metaX, metaY, metaW, metaH, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillText(metaText, metaX + metaW / 2, metaY + metaH / 2 + 1);
    ctx.restore();

    // Bottom-right CAD Site Key Legend Box (لوحة مفاتيح الموقع) beside the 2.5D isometric drawing
    const primarySiteForLegend = target.targetFloors[0] ?? params.sites[0];
    if (isoLegendBox && primarySiteForLegend) {
      const isoLegendScope =
        target.isoScope === 'campus'
          ? 'entity'
          : target.isoScope === 'activeFloor'
          ? 'floor'
          : 'site';
      const isoLegendStats = computeSiteKeyLegendStats(
        primarySiteForLegend,
        [...params.sites],
        [...params.subFacilities],
        isoLegendScope
      );
      drawSiteKeyLegendOnCanvas(ctx, isoLegendStats, isoLegendBox);
    } else {
      // Fallback compact strip when legend box is disabled
      const legendItems = [
        { color: '#4f46e5', label: 'كابينة/راك' },
        { color: '#0284c7', label: 'سويتش' },
        { color: '#d97706', label: 'ألياف بصرية' },
        { color: '#10b981', label: 'نقطة جدارية' },
        { color: '#2563eb', label: 'Wi-Fi' },
        { color: '#6366f1', label: 'ربط رأسي بين الأدوار' },
      ];
      ctx.save();
      ctx.font = 'bold 13px Arial, Tahoma, sans-serif';
      ctx.direction = 'rtl';
      ctx.textBaseline = 'middle';
      const itemWidths = legendItems.map((it) => ctx.measureText(it.label).width + 32);
      const totalLegendW = Math.min(
        box.w - 32,
        itemWidths.reduce((s, w) => s + w, 0) + 28
      );
      const legendH = 34;
      const legendX = box.x + box.w - totalLegendW - 16;
      const legendY = box.y + box.h - legendH - 14;
      drawRoundedRect(ctx, legendX, legendY, totalLegendW, legendH, 8);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      let cursorX = legendX + totalLegendW - 14;
      ctx.textAlign = 'right';
      for (let i = 0; i < legendItems.length; i += 1) {
        const it = legendItems[i];
        const sw = 10;
        ctx.fillStyle = it.color;
        ctx.fillRect(cursorX - sw, legendY + legendH / 2 - sw / 2, sw, sw);
        ctx.fillStyle = '#0f172a';
        ctx.fillText(it.label, cursorX - sw - 6, legendY + legendH / 2 + 1);
        cursorX -= itemWidths[i];
        if (cursorX < legendX + 14) break;
      }
      ctx.restore();
    }
  }

  ctx.restore();
  return { sceneBounds: activeBounds };
}
