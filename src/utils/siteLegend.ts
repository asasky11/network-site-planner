import { getCableTypeSpec } from '../data/fiberCatalog';
import { NetworkElement, SiteFloorPlan, SubFacility } from '../types/network';
import { calculateCableMetrics, getCableFullPoints, resolveCableAnchor } from './geometry';
import { isPointInsideGypsumEnclosure, resolveGypsumConfig } from './gypsumPartition';
import { formatDecimal, roundDecimal } from './numberFormat';
import { findContainingRoomId } from './roomLayout';

export type SiteKeyLegendScope = 'floor' | 'site' | 'entity';

export interface SiteKeyLegendStats {
  scope: SiteKeyLegendScope;
  scopeTitleAr: string;
  floorsCount: number;
  /** إجمالي عدد الغرف (يشمل الغرف الاعتيادية وغرف الجبس المغلقة ويستبعد الممرات ودورات المياه) */
  totalRoomsCount: number;
  /** عدد الغرف المستفيدة من نقاط الشبكة */
  beneficiaryRoomsCount: number;
  /** عدد النقاط الشبكية التي تم تأسيسها داخل الغرف */
  roomNetworkPointsCount: number;
  /** تفاصيل إضافية: عدد منافذ RJ45 (Keystone) داخل الغرف */
  roomKeystonePortsCount: number;
  /** إجمالي النقاط الشبكية في النطاق (بما فيها الممرات/الصالات المفتوحة) */
  totalNetworkPointsCount: number;
  /** عدد الكبائن (الراكات) في الموقع */
  racksCount: number;
  /** عدد السويتشات */
  switchesCount: number;
  /** هل تم توصيل ألياف بصرية (فايبر) */
  hasFiberConnected: boolean;
  /** عدد مسارات الألياف البصرية المتصلة بالنطاق */
  fiberLinksCount: number;
  /** إجمالي أمتار الألياف البصرية (+15% احتياطي) */
  fiberMeters: number;
  /** الجهات / المواقع التي يتغذّى منها هذا الموقع أو الدور */
  fedFromEntities: string[];
  /** الجهات / المواقع التي يُغذّيها هذا الموقع أو الدور */
  feedsEntities: string[];
  /** ملخص نصي مختصر لعلاقة التغذية الشبكية (للطباعة وPDF) */
  feedingSummaryAr: string;
}

const ROOM_BENEFICIARY_TRIGGER_TYPES = new Set([
  'wallJack',
  'wifiAp',
  'fiber',
  'computer',
  'printer',
]);
const ESTABLISHED_POINT_TYPES = new Set(['wallJack', 'wifiAp', 'fiber']);

/**
 * Resolves the list of floors belonging to the requested Site Key Legend scope:
 * - 'floor': active floor only
 * - 'site': all floors of the active building / site (default for لوحة مفاتيح الموقع)
 * - 'entity': all floors across the entire entity
 */
export function selectFloorsForSiteKeyScope(
  activeSite: SiteFloorPlan,
  allSites: SiteFloorPlan[],
  scope: SiteKeyLegendScope
): SiteFloorPlan[] {
  if (scope === 'floor') return [activeSite];
  if (scope === 'entity') return allSites.length > 0 ? allSites : [activeSite];
  const buildingId = activeSite.subFacilityId;
  if (!buildingId) return allSites.length > 0 ? allSites : [activeSite];
  const matched = allSites.filter((s) => s.subFacilityId === buildingId);
  return matched.length > 0 ? matched : [activeSite];
}

/**
 * Computes all 6 live Site Key Legend metrics (لوحة مفاتيح الموقع) directly from the drawn floorplan(s):
 * 1. إجمالي عدد الغرف
 * 2. عدد الغرف المستفيدة من نقاط الشبكة
 * 3. عدد النقاط التي تم تأسيسها في الغرف
 * 4. عدد الكبائن في الموقع
 * 5. عدد السويتشات
 * 6. هل تم توصيل ألياف (مع عدد المسارات والأمتار)
 */
export function computeSiteKeyLegendStats(
  activeSite: SiteFloorPlan,
  allSites: SiteFloorPlan[],
  subFacilities: SubFacility[],
  scope: SiteKeyLegendScope = 'site'
): SiteKeyLegendStats {
  const targetFloors = selectFloorsForSiteKeyScope(activeSite, allSites, scope);
  const sub = subFacilities.find((sf) => sf.id === activeSite.subFacilityId);
  const scopeTitleAr =
    scope === 'floor'
      ? activeSite.name
      : scope === 'entity'
      ? `كامل الكيان (${Math.max(1, subFacilities.length)} مواقع)`
      : sub?.name || activeSite.name;

  let totalRoomsCount = 0;
  let beneficiaryRoomsCount = 0;
  let roomNetworkPointsCount = 0;
  let roomKeystonePortsCount = 0;
  let totalNetworkPointsCount = 0;
  let racksCount = 0;
  let switchesCount = 0;
  let hasFiberNode = false;

  const targetFloorIdSet = new Set(targetFloors.map((f) => f.id));
  const targetElementIdSet = new Set<string>();

  for (const floor of targetFloors) {
    const standardRooms = floor.rooms.filter(
      (r) => r.zoneKind !== 'corridor' && r.zoneKind !== 'restroom'
    );
    const gypsumRooms = (floor.buildingSymbols ?? []).filter(
      (sym) =>
        sym.symbolType === 'gypsum_partition' && resolveGypsumConfig(sym).layout === 'enclosure'
    );

    totalRoomsCount += standardRooms.length + gypsumRooms.length;
    const beneficiaryRoomKeys = new Set<string>();
    const standardRoomIdSet = new Set(standardRooms.map((r) => r.id));

    for (const el of floor.elements) {
      targetElementIdSet.add(el.id);

      if (el.type === 'rack') racksCount += 1;
      else if (el.type === 'switch') switchesCount += 1;
      else if (el.type === 'fiber') hasFiberNode = true;

      const isEstablishedPoint = ESTABLISHED_POINT_TYPES.has(el.type);
      if (isEstablishedPoint) {
        totalNetworkPointsCount += 1;
      }

      if (!ROOM_BENEFICIARY_TRIGGER_TYPES.has(el.type)) continue;

      // 1) Check containing standard FloorRoom (by explicit roomId or geometry)
      let matchedRoomKey: string | null = null;
      if (el.roomId && standardRoomIdSet.has(el.roomId)) {
        matchedRoomKey = `room:${el.roomId}`;
      } else {
        const geomRoomId = findContainingRoomId(el.x, el.y, floor.rooms, 8);
        if (geomRoomId && standardRoomIdSet.has(geomRoomId)) {
          matchedRoomKey = `room:${geomRoomId}`;
        }
      }

      // 2) Fallback: check enclosed gypsum rooms (غرفة جبس بورد بباب أو بدون باب)
      if (!matchedRoomKey && gypsumRooms.length > 0) {
        const containingGypsum = gypsumRooms.find((g) =>
          isPointInsideGypsumEnclosure(el.x, el.y, g, 8)
        );
        if (containingGypsum) {
          matchedRoomKey = `gyp:${containingGypsum.id}`;
        }
      }

      if (matchedRoomKey) {
        beneficiaryRoomKeys.add(matchedRoomKey);
        if (isEstablishedPoint) {
          roomNetworkPointsCount += 1;
          if (el.type === 'wallJack') {
            roomKeystonePortsCount += el.jackVariant === 'dual' ? 2 : 1;
          }
        }
      }
    }

    beneficiaryRoomsCount += beneficiaryRoomKeys.size;
  }

  // Check fiber optic cables on target floors OR cross-floor/cross-building fiber cables linked to target elements
  const countedFiberCableIds = new Set<string>();
  let fiberMetersTotal = 0;

  for (const floor of allSites.length > 0 ? allSites : targetFloors) {
    const floorInScope = targetFloorIdSet.has(floor.id);
    for (const cable of floor.cables) {
      if (countedFiberCableIds.has(cable.id)) continue;
      const spec = getCableTypeSpec(cable.cableType);
      if (!spec.isFiber) continue;

      const touchesScope =
        floorInScope ||
        targetElementIdSet.has(cable.sourceSwitchId) ||
        targetElementIdSet.has(cable.targetElementId);
      if (!touchesScope) continue;

      countedFiberCableIds.add(cable.id);
      const anchor = resolveCableAnchor(cable, floor.elements, floor, allSites);
      const pts = getCableFullPoints(cable, floor.elements, floor, allSites);
      const metrics = calculateCableMetrics(
        pts,
        floor.pixelsPerMeter || 25,
        1.15,
        cable.cableType,
        anchor?.verticalMeters ?? 0,
        anchor?.interBuildingMeters ?? 0,
        Boolean(anchor?.isCrossBuilding),
        Boolean(anchor?.isSameRack)
      );
      fiberMetersTotal += metrics.totalMeters;
    }
  }

  const fiberLinksCount = countedFiberCableIds.size;
  const fiberMeters = roundDecimal(fiberMetersTotal, 1);
  const hasFiberConnected = fiberLinksCount > 0 || fiberMeters > 0 || hasFiberNode;

  // ==================== Feeding Relationships (الجهة التي يُغذّيها أو يتغذّى منها) ====================
  const universeFloors = allSites.length > 0 ? allSites : targetFloors;
  const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
  const elementOriginMap = new Map<
    string,
    { floor: SiteFloorPlan; sub: SubFacility | undefined; element: NetworkElement }
  >();
  for (const fl of universeFloors) {
    const flSub = fl.subFacilityId ? subById.get(fl.subFacilityId) : undefined;
    for (const el of fl.elements) {
      elementOriginMap.set(el.id, { floor: fl, sub: flSub, element: el });
    }
  }

  const fedFromSet = new Set<string>();
  const feedsSet = new Set<string>();

  const formatRemoteLabel = (origin: {
    floor: SiteFloorPlan;
    sub: SubFacility | undefined;
  }): string => {
    if (origin.sub) {
      if (scope === 'floor' && origin.sub.id === activeSite.subFacilityId) {
        return origin.floor.name;
      }
      return origin.sub.code ? `${origin.sub.name} (${origin.sub.code})` : origin.sub.name;
    }
    return origin.floor.name;
  };

  const recordDirectedLink = (sourceId: string | undefined, targetId: string | undefined) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const src = elementOriginMap.get(sourceId);
    const dst = elementOriginMap.get(targetId);
    if (!src || !dst) return;

    if (scope === 'entity') {
      // Entity-wide view: highlight inter-site feeding relations (المبنى المغذّي ← المبنى المتغذّي)
      if (src.sub && dst.sub && src.sub.id !== dst.sub.id) {
        feedsSet.add(`${src.sub.name} ← ${dst.sub.name}`);
      }
      return;
    }

    const srcInScope = targetFloorIdSet.has(src.floor.id);
    const dstInScope = targetFloorIdSet.has(dst.floor.id);
    if (!srcInScope && dstInScope) {
      fedFromSet.add(formatRemoteLabel(src));
    } else if (srcInScope && !dstInScope) {
      feedsSet.add(formatRemoteLabel(dst));
    }
  };

  // 1) Inspect all physical cables across the workspace
  const seenCableIds = new Set<string>();
  for (const fl of universeFloors) {
    for (const cable of fl.cables) {
      if (seenCableIds.has(cable.id)) continue;
      seenCableIds.add(cable.id);
      recordDirectedLink(cable.sourceSwitchId, cable.targetElementId);
    }
  }

  // 2) Inspect logical switch/fiber uplinks (connectedSwitchId / connectedSwitchIds) even before cables are routed
  for (const fl of universeFloors) {
    for (const el of fl.elements) {
      if (el.connectedSwitchId) {
        recordDirectedLink(el.connectedSwitchId, el.id);
      }
      if (Array.isArray(el.connectedSwitchIds)) {
        for (const upstreamId of el.connectedSwitchIds) {
          recordDirectedLink(upstreamId, el.id);
        }
      }
    }
  }

  // 3) Include optional external feed entities configured on the site(s)
  const addExternalList = (raw: string | undefined, targetSet: Set<string>) => {
    if (!raw || !raw.trim()) return;
    raw
      .split(/[،,•\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((entry) => targetSet.add(entry));
  };

  if (scope === 'entity') {
    for (const sf of subFacilities) {
      addExternalList(sf.fedFromExternal, fedFromSet);
      addExternalList(sf.feedsExternal, feedsSet);
    }
  } else if (sub) {
    addExternalList(sub.fedFromExternal, fedFromSet);
    addExternalList(sub.feedsExternal, feedsSet);
  }

  const fedFromEntities = Array.from(fedFromSet);
  const feedsEntities = Array.from(feedsSet);

  const summaryParts: string[] = [];
  if (fedFromEntities.length > 0) {
    summaryParts.push(`يتغذّى من: ${fedFromEntities.join(' • ')}`);
  }
  if (feedsEntities.length > 0) {
    summaryParts.push(
      scope === 'entity'
        ? `توزيع التغذية: ${feedsEntities.join(' | ')}`
        : `يُغذّي: ${feedsEntities.join(' • ')}`
    );
  }
  const feedingSummaryAr =
    summaryParts.length > 0 ? summaryParts.join('  |  ') : 'غير مرتبط بتغذية خارجية';

  return {
    scope,
    scopeTitleAr,
    floorsCount: targetFloors.length,
    totalRoomsCount,
    beneficiaryRoomsCount,
    roomNetworkPointsCount,
    roomKeystonePortsCount,
    totalNetworkPointsCount,
    racksCount,
    switchesCount,
    hasFiberConnected,
    fiberLinksCount,
    fiberMeters,
    fedFromEntities,
    feedsEntities,
    feedingSummaryAr,
  };
}

export interface BlueprintBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Splits a printed/exported engineering blueprint frame into:
 * - `drawingBox`: dedicated drawing area for the floorplan (left side in RTL) with ZERO overlap
 * - `legendBox`: CAD Site Key Legend Box (لوحة مفاتيح الموقع) tucked right beside the blueprint at the bottom-right corner
 */
export function computeBlueprintWithSiteLegendLayout(
  box: BlueprintBoxRect,
  includeLegend: boolean
): {
  drawingBox: BlueprintBoxRect;
  legendBox: BlueprintBoxRect | null;
} {
  if (!includeLegend || box.w < 760 || box.h < 400) {
    return { drawingBox: { ...box }, legendBox: null };
  }

  const pad = Math.round(Math.max(12, Math.min(20, box.w * 0.01)));
  const legendW = Math.round(Math.max(305, Math.min(430, box.w * 0.22)));
  const legendH = Math.round(
    Math.max(355, Math.min(box.h - pad * 2, Math.max(395, box.h * 0.46)))
  );

  const drawingBox: BlueprintBoxRect = {
    x: box.x,
    y: box.y,
    w: Math.max(360, box.w - legendW - pad * 2),
    h: box.h,
  };
  const legendBox: BlueprintBoxRect = {
    x: box.x + box.w - legendW - pad,
    y: box.y + box.h - legendH - pad,
    w: legendW,
    h: legendH,
  };

  return { drawingBox, legendBox };
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.quadraticCurveTo === 'function') {
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.closePath();
}

function fitCanvasTextEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (maxWidth <= 20) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Renders an authentic CAD Engineering Site Key Legend Box (لوحة مفاتيح الموقع)
 * directly beside the floorplan at the bottom corner on printed blueprints and PDFs.
 */
export function drawSiteKeyLegendOnCanvas(
  ctx: CanvasRenderingContext2D,
  stats: SiteKeyLegendStats,
  legendBox: BlueprintBoxRect
): void {
  const { x, y, w, h } = legendBox;
  const k = Math.max(0.78, Math.min(1.18, w / 365));
  const fontBase = 'Arial, Tahoma, sans-serif';
  const radius = Math.round(10 * k);

  ctx.save();
  ctx.direction = 'rtl';

  // Subtle vertical separator guide line between the drawing area and the right-hand legend column
  ctx.save();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = Math.max(1, 1.2 * k);
  ctx.setLineDash([6 * k, 5 * k]);
  ctx.beginPath();
  ctx.moveTo(x - Math.round(8 * k), y);
  ctx.lineTo(x - Math.round(8 * k), y + h);
  ctx.stroke();
  ctx.restore();

  // Outer CAD panel card with soft shadow & crisp border
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = Math.round(10 * k);
  ctx.shadowOffsetY = Math.round(3 * k);
  traceRoundedRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  traceRoundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1.5, 1.8 * k);
  ctx.stroke();

  // Clip inside rounded panel so header corners align cleanly
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  // 1. Dark Navy/Slate Header Bar
  const headerH = Math.round(40 * k);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x, y, w, headerH);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(14 * k)}px ${fontBase}`;
  ctx.fillText('لوحة مفاتيح الموقع', x + w - Math.round(12 * k), y + headerH * 0.42);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = `700 ${Math.round(10 * k)}px ${fontBase}`;
  const scopeSubtitle = `${stats.scopeTitleAr} • ${stats.floorsCount} ${
    stats.floorsCount === 1 ? 'دور' : 'أدوار'
  }`;
  ctx.fillText(
    fitCanvasTextEllipsis(ctx, scopeSubtitle, w - Math.round(24 * k)),
    x + w - Math.round(12 * k),
    y + headerH * 0.78
  );

  // 2. Six Structured Key-Value Rows
  const innerPadX = Math.round(10 * k);
  const footerSymH = Math.round(28 * k);
  const feedBlockH = Math.round(68 * k);
  const rowsTop = y + headerH + Math.round(6 * k);
  const rowsAvailH = Math.max(150, h - headerH - feedBlockH - footerSymH - Math.round(18 * k));
  const rowCount = 6;
  const rowH = rowsAvailH / rowCount;

  const metricRows: Array<{
    label: string;
    value: string;
    pillBg: string;
    pillBorder: string;
    pillText: string;
    dotColor: string;
  }> = [
    {
      label: 'إجمالي عدد الغرف',
      value: `${stats.totalRoomsCount}`,
      pillBg: '#f1f5f9',
      pillBorder: '#cbd5e1',
      pillText: '#0f172a',
      dotColor: '#475569',
    },
    {
      label: 'الغرف المستفيدة من الشبكة',
      value: `${stats.beneficiaryRoomsCount}`,
      pillBg: '#f0fdfa',
      pillBorder: '#99f6e4',
      pillText: '#115e59',
      dotColor: '#0f766e',
    },
    {
      label: 'النقاط المؤسسة في الغرف',
      value: `${stats.roomNetworkPointsCount}`,
      pillBg: '#f0f9ff',
      pillBorder: '#bae6fd',
      pillText: '#0369a1',
      dotColor: '#0284c7',
    },
    {
      label: 'عدد الكبائن في الموقع',
      value: `${stats.racksCount}`,
      pillBg: '#eef2ff',
      pillBorder: '#c7d2fe',
      pillText: '#3730a3',
      dotColor: '#4f46e5',
    },
    {
      label: 'عدد السويتشات',
      value: `${stats.switchesCount}`,
      pillBg: '#f5f3ff',
      pillBorder: '#ddd6fe',
      pillText: '#5b21b6',
      dotColor: '#7c3aed',
    },
    {
      label: 'هل تم توصيل ألياف',
      value: stats.hasFiberConnected
        ? `✓ نعم${stats.fiberMeters > 0 ? ` (${formatDecimal(stats.fiberMeters, 0)}م)` : ''}`
        : 'لا',
      pillBg: stats.hasFiberConnected ? '#ecfdf5' : '#f8fafc',
      pillBorder: stats.hasFiberConnected ? '#6ee7b7' : '#cbd5e1',
      pillText: stats.hasFiberConnected ? '#065f46' : '#64748b',
      dotColor: stats.hasFiberConnected ? '#059669' : '#94a3b8',
    },
  ];

  metricRows.forEach((row, idx) => {
    const ry = rowsTop + idx * rowH;
    const midY = ry + rowH / 2;

    if (idx % 2 === 0) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 2, ry, w - 4, rowH);
    }

    // Divider line
    if (idx > 0) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + innerPadX, ry);
      ctx.lineTo(x + w - innerPadX, ry);
      ctx.stroke();
    }

    // Color indicator dot on right
    const dotR = Math.round(3.5 * k);
    const dotX = x + w - innerPadX - dotR;
    ctx.fillStyle = row.dotColor;
    ctx.beginPath();
    ctx.arc(dotX, midY, dotR, 0, Math.PI * 2);
    ctx.fill();

    // Metric label
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1e293b';
    ctx.font = `700 ${Math.round(11.5 * k)}px ${fontBase}`;
    ctx.fillText(row.label, dotX - Math.round(9 * k), midY);

    // Value badge pill on left
    ctx.font = `800 ${Math.round(11.5 * k)}px ${fontBase}`;
    const valW = Math.max(Math.round(42 * k), ctx.measureText(row.value).width + Math.round(16 * k));
    const pillH = Math.min(rowH - Math.round(6 * k), Math.round(22 * k));
    const pillX = x + innerPadX;
    const pillY = midY - pillH / 2;
    traceRoundedRect(ctx, pillX, pillY, valW, pillH, Math.round(6 * k));
    ctx.fillStyle = row.pillBg;
    ctx.fill();
    ctx.strokeStyle = row.pillBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = row.pillText;
    ctx.fillText(row.value, pillX + valW / 2, midY + 0.5);
  });

  // 3. Feeding Relationships Section (التغذية الشبكية: يتغذّى من / يُغذّي)
  const feedTop = rowsTop + rowsAvailH + Math.round(6 * k);
  const feedW = w - innerPadX * 2;
  traceRoundedRect(ctx, x + innerPadX, feedTop, feedW, feedBlockH, Math.round(7 * k));
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  const feedInnerPad = Math.round(8 * k);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#475569';
  ctx.font = `800 ${Math.round(10 * k)}px ${fontBase}`;
  ctx.fillText(
    'التغذية الشبكية للموقع (يُغذّي / يتغذّى من):',
    x + innerPadX + feedW - feedInnerPad,
    feedTop + Math.round(13 * k)
  );

  const fromText =
    stats.fedFromEntities.length > 0 ? stats.fedFromEntities.join(' • ') : 'لا يوجد';
  const toText = stats.feedsEntities.length > 0 ? stats.feedsEntities.join(' • ') : 'لا يوجد';

  // Row A: يتغذّى من
  const rowAY = feedTop + Math.round(33 * k);
  ctx.fillStyle = '#92400e';
  ctx.font = `800 ${Math.round(10.5 * k)}px ${fontBase}`;
  ctx.fillText('↙ يتغذّى من:', x + innerPadX + feedW - feedInnerPad, rowAY);
  const labelReserve = Math.round(74 * k);
  ctx.fillStyle = stats.fedFromEntities.length > 0 ? '#0f172a' : '#94a3b8';
  ctx.font = `700 ${Math.round(10.5 * k)}px ${fontBase}`;
  ctx.fillText(
    fitCanvasTextEllipsis(ctx, fromText, feedW - feedInnerPad * 2 - labelReserve),
    x + innerPadX + feedW - feedInnerPad - labelReserve,
    rowAY
  );

  // Row B: يُغذّي
  const rowBY = feedTop + Math.round(53 * k);
  ctx.fillStyle = '#065f46';
  ctx.font = `800 ${Math.round(10.5 * k)}px ${fontBase}`;
  ctx.fillText('↗ يُغذّي:', x + innerPadX + feedW - feedInnerPad, rowBY);
  ctx.fillStyle = stats.feedsEntities.length > 0 ? '#0f172a' : '#94a3b8';
  ctx.font = `700 ${Math.round(10.5 * k)}px ${fontBase}`;
  ctx.fillText(
    fitCanvasTextEllipsis(ctx, toText, feedW - feedInnerPad * 2 - labelReserve),
    x + innerPadX + feedW - feedInnerPad - labelReserve,
    rowBY
  );

  // 4. Bottom Mini CAD Symbol Legend Bar
  const symBarY = y + h - footerSymH;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(x, symBarY, w, footerSymH);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, symBarY);
  ctx.lineTo(x + w, symBarY);
  ctx.stroke();

  const symItems = [
    { color: '#4f46e5', label: 'كابينة' },
    { color: '#0284c7', label: 'سويتش' },
    { color: '#d97706', label: 'ألياف' },
    { color: '#10b981', label: 'نقطة' },
    { color: '#2563eb', label: 'Wi-Fi' },
  ];
  const cellW = (w - innerPadX * 2) / symItems.length;
  ctx.font = `700 ${Math.round(9.5 * k)}px ${fontBase}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  symItems.forEach((it, idx) => {
    const cx = x + w - innerPadX - idx * cellW - cellW / 2;
    const cy = symBarY + footerSymH / 2;
    ctx.fillStyle = it.color;
    ctx.beginPath();
    ctx.arc(cx + Math.round(16 * k), cy, Math.round(3.3 * k), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.fillText(it.label, cx - Math.round(4 * k), cy + 0.5);
  });

  ctx.restore();
  ctx.restore();
}
