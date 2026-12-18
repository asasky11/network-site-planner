import {
  FacilityProfile,
  HandoverDigitalSeal,
  HandoverFieldCheckItem,
  SiteFloorPlan,
  SiteHandoverFormRecord,
  SubFacility,
} from '../types/network';
import { getCableTypeSpec } from '../data/fiberCatalog';
import { buildComprehensiveEntityReport } from './entityReport';
import { calculateCableMetrics, getCableFullPoints, resolveCableAnchor } from './geometry';
import { isPointInsideGypsumEnclosure, resolveGypsumConfig } from './gypsumPartition';
import { findContainingRoomId } from './roomLayout';
import { computeEngineeringReportFingerprint } from './reportAgent';
import { formatDecimal, roundDecimal } from './numberFormat';
import {
  assembleCmykPagesToPdf,
  assembleRgbPagesToPdf,
  compressZlibDeflate,
  rgbaBufferToCmykBuffer,
} from './cmykReportPdf';

export interface SiteHandoverProjectContext {
  entityId?: string | null;
  /** Optional specific site/building ID so the handover form is issued strictly for that site ('all' or omitted = entity-wide) */
  subFacilityId?: string | null;
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
}

export interface SiteHandoverPlanMetrics {
  subFacilityId: string | null;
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
  totalRoomsCount: number;
  hasFiberExtension: boolean;
  fiberMeters: number;
  fiberLinksCount: number;
  engineeringFingerprint: string;
}

const NETWORK_POINT_ELEMENT_TYPES = new Set(['wallJack', 'wifiAp', 'fiber', 'computer', 'printer']);

/**
 * Extracts live engineering counts directly from the drawn floorplans for the Field Survey
 * & Site Handover Form. When `ctx.subFacilityId` targets a specific building/site, counts
 * strictly reflect THAT site (including cross-building fiber links touching that site).
 */
export function extractSiteHandoverPlanMetrics(
  ctx: SiteHandoverProjectContext
): SiteHandoverPlanMetrics {
  const requestedSubId =
    ctx.subFacilityId && ctx.subFacilityId !== 'all' ? ctx.subFacilityId : null;
  const targetSub = requestedSubId
    ? ctx.subFacilities.find((sf) => sf.id === requestedSubId) ?? null
    : null;
  const targetFloors = targetSub
    ? ctx.sites.filter((s) => s.subFacilityId === targetSub.id)
    : ctx.sites;

  const targetFloorIdSet = new Set(targetFloors.map((f) => f.id));
  const targetElementIdSet = new Set<string>();

  // Count rooms, beneficiary offices, points, switches, racks, and fiber nodes strictly inside targetFloors
  let beneficiaryOfficesCount = 0;
  let totalOfficeRoomsCount = 0;
  let plannedWallJacksCount = 0;
  let plannedKeystonePortsCount = 0;
  let plannedWifiApsCount = 0;
  let plannedSwitchesCount = 0;
  let plannedRacksCount = 0;
  let fiberNodesCount = 0;

  for (const floor of targetFloors) {
    const officeRooms = floor.rooms.filter(
      (r) => r.zoneKind !== 'corridor' && r.zoneKind !== 'restroom'
    );
    const gypsumRooms = (floor.buildingSymbols ?? []).filter(
      (sym) =>
        sym.symbolType === 'gypsum_partition' && resolveGypsumConfig(sym).layout === 'enclosure'
    );
    totalOfficeRoomsCount += officeRooms.length + gypsumRooms.length;
    const roomsWithPoints = new Set<string>();

    for (const el of floor.elements) {
      targetElementIdSet.add(el.id);

      if (el.type === 'wallJack') {
        plannedWallJacksCount += 1;
        plannedKeystonePortsCount += el.jackVariant === 'dual' ? 2 : 1;
      } else if (el.type === 'wifiAp') {
        plannedWifiApsCount += 1;
      } else if (el.type === 'switch') {
        plannedSwitchesCount += 1;
      } else if (el.type === 'rack') {
        plannedRacksCount += 1;
      } else if (el.type === 'fiber') {
        fiberNodesCount += 1;
      }

      if (!NETWORK_POINT_ELEMENT_TYPES.has(el.type)) continue;
      let rid = el.roomId;
      if (!rid || !floor.rooms.some((r) => r.id === rid)) {
        rid = findContainingRoomId(el.x, el.y, floor.rooms, 8);
      }
      if (rid && officeRooms.some((r) => r.id === rid)) {
        roomsWithPoints.add(`room:${rid}`);
        continue;
      }
      const containingGypsum = gypsumRooms.find((g) =>
        isPointInsideGypsumEnclosure(el.x, el.y, g, 8)
      );
      if (containingGypsum) {
        roomsWithPoints.add(`gyp:${containingGypsum.id}`);
      }
    }
    beneficiaryOfficesCount += roomsWithPoints.size;
  }

  // Fiber optic extensions: count all fiber cables on targetFloors OR cross-building fiber cables touching any element in targetFloors
  let fiberMetersTotal = 0;
  let fiberLinksCount = 0;
  if (!targetSub) {
    const report = buildComprehensiveEntityReport({
      entityId: ctx.entityId,
      facility: ctx.facility,
      subFacilities: ctx.subFacilities,
      sites: ctx.sites,
    });
    fiberMetersTotal = report.totalFiberMeters;
    fiberLinksCount = report.fiberExtensions.length;
  } else {
    const countedFiberIds = new Set<string>();
    for (const floor of ctx.sites) {
      const floorInScope = targetFloorIdSet.has(floor.id);
      for (const cable of floor.cables) {
        if (countedFiberIds.has(cable.id)) continue;
        const spec = getCableTypeSpec(cable.cableType);
        if (!spec.isFiber) continue;
        const touchesSite =
          floorInScope ||
          targetElementIdSet.has(cable.sourceSwitchId) ||
          targetElementIdSet.has(cable.targetElementId);
        if (!touchesSite) continue;
        countedFiberIds.add(cable.id);
        const anchor = resolveCableAnchor(cable, floor.elements, floor, ctx.sites);
        const pts = getCableFullPoints(cable, floor.elements, floor, ctx.sites);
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
    fiberLinksCount = countedFiberIds.size;
  }

  const linkedSitesCount = Math.max(1, ctx.subFacilities.length);
  const linkedSitesSummary = targetSub
    ? linkedSitesCount > 1
      ? `الموقع: ${targetSub.name} (${targetSub.code}) • ضمن ${linkedSitesCount} مواقع مرتبطة بالجهة`
      : `${targetSub.name} (${targetSub.code})`
    : ctx.subFacilities.length > 0
    ? ctx.subFacilities.map((sf) => `${sf.name} (${sf.code})`).join(' • ')
    : ctx.facility.facilityName || 'الموقع الرئيسي';

  const plannedNetworkPointsCount = plannedWallJacksCount + plannedWifiApsCount;
  const fiberMeters = roundDecimal(fiberMetersTotal, 1);
  const hasFiberExtension = fiberMeters > 0 || fiberLinksCount > 0 || fiberNodesCount > 0;

  const baseFingerprint = computeEngineeringReportFingerprint({
    facility: ctx.facility,
    subFacilities: targetSub ? [targetSub] : ctx.subFacilities,
    sites: targetFloors,
  });
  const engineeringFingerprint = targetSub ? `${targetSub.code}-${baseFingerprint}` : baseFingerprint;

  return {
    subFacilityId: targetSub ? targetSub.id : null,
    beneficiaryEntity:
      ctx.facility.organizationName || ctx.facility.facilityName || 'الجهة المستفيدة',
    siteName: targetSub ? targetSub.name : ctx.facility.facilityName || 'الموقع الرئيسي',
    siteCode: targetSub ? targetSub.code : ctx.facility.siteCode || 'HQ',
    city: ctx.facility.city || '',
    linkedSitesCount,
    linkedSitesSummary,
    plannedNetworkPointsCount,
    plannedWallJacksCount,
    plannedKeystonePortsCount,
    plannedWifiApsCount,
    plannedSwitchesCount,
    plannedRacksCount,
    plannedBeneficiaryOfficesCount: beneficiaryOfficesCount,
    totalRoomsCount: totalOfficeRoomsCount,
    hasFiberExtension,
    fiberMeters,
    fiberLinksCount,
    engineeringFingerprint,
  };
}

/**
 * Loads the entity's saved logo automatically from Report Studio's persisted config so
 * the exact same official logo used in reports appears at the top of the Handover Form.
 */
export function loadEntityReportLogo(entityId: string | null, siteCode: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  const keysToTry = [
    `netplan-report-wizard-v1:${entityId || siteCode || 'default'}`,
    siteCode ? `netplan-report-wizard-v1:${siteCode}` : '',
    'netplan-report-wizard-v1:default',
  ].filter(Boolean);
  for (const key of keysToTry) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { logoDataUrl?: string | null };
      if (parsed?.logoDataUrl && typeof parsed.logoDataUrl === 'string') {
        return parsed.logoDataUrl;
      }
    } catch {
      // ignore malformed entry
    }
  }
  return null;
}

export function buildFieldCheckItemsFromMetrics(
  metrics: SiteHandoverPlanMetrics,
  fillMode: 'print_blank' | 'digital_filled',
  existingChecks?: HandoverFieldCheckItem[]
): HandoverFieldCheckItem[] {
  const prevByKey = new Map((existingChecks ?? []).map((item) => [item.key, item]));
  const items: Array<{
    key: HandoverFieldCheckItem['key'];
    labelAr: string;
    plannedValue: number;
    plannedDetailAr: string;
    defaultActual: string;
  }> = [
    {
      key: 'points',
      labelAr: 'عدد النقاط الشبكية التي تم تأسيسها',
      plannedValue: metrics.plannedNetworkPointsCount,
      plannedDetailAr: `${metrics.plannedNetworkPointsCount} نقطة (${metrics.plannedWallJacksCount} مخرج / ${metrics.plannedKeystonePortsCount} RJ45 • ${metrics.plannedWifiApsCount} Wi-Fi)`,
      defaultActual: String(metrics.plannedNetworkPointsCount),
    },
    {
      key: 'switches',
      labelAr: 'عدد السويتشات في الموقع والمواقع المرتبطة به',
      plannedValue: metrics.plannedSwitchesCount,
      plannedDetailAr: `${metrics.plannedSwitchesCount} سويتش`,
      defaultActual: String(metrics.plannedSwitchesCount),
    },
    {
      key: 'racks',
      labelAr: 'عدد الكبائن (الراكات) في الموقع والمواقع التابعة له',
      plannedValue: metrics.plannedRacksCount,
      plannedDetailAr: `${metrics.plannedRacksCount} كابينة`,
      defaultActual: String(metrics.plannedRacksCount),
    },
    {
      key: 'offices',
      labelAr: 'عدد المكاتب المستفيدة التي تم تأسيس النقاط بها',
      plannedValue: metrics.plannedBeneficiaryOfficesCount,
      plannedDetailAr: `${metrics.plannedBeneficiaryOfficesCount} مكتب / غرفة (من أصل ${metrics.totalRoomsCount})`,
      defaultActual: String(metrics.plannedBeneficiaryOfficesCount),
    },
    {
      key: 'fiber',
      labelAr: 'تمديد كيبل الألياف البصرية (فايبر)',
      plannedValue: metrics.hasFiberExtension ? Math.max(1, metrics.fiberLinksCount) : 0,
      plannedDetailAr: metrics.hasFiberExtension
        ? `نعم — يوجد فايبر (${formatDecimal(metrics.fiberMeters, 1)} م • ${metrics.fiberLinksCount} مسار)`
        : 'لا يوجد تمديد فايبر',
      defaultActual: metrics.hasFiberExtension ? 'نعم (يوجد فايبر)' : 'لا يوجد',
    },
  ];

  return items.map((def) => {
    const prev = prevByKey.get(def.key);
    return {
      key: def.key,
      labelAr: def.labelAr,
      plannedValue: def.plannedValue,
      plannedDetailAr: def.plannedDetailAr,
      actualValue:
        prev && prev.actualValue.trim().length > 0
          ? prev.actualValue
          : fillMode === 'digital_filled'
          ? def.defaultActual
          : '',
      matched:
        prev && prev.matched !== 'pending'
          ? prev.matched
          : fillMode === 'digital_filled'
          ? 'matched'
          : 'pending',
      notes: prev?.notes ?? '',
    };
  });
}

export function createDefaultSiteHandoverForm(
  ctx: SiteHandoverProjectContext,
  options?: {
    fillMode?: 'print_blank' | 'digital_filled';
    technicianName?: string;
    logoOverride?: string | null;
  }
): SiteHandoverFormRecord {
  const metrics = extractSiteHandoverPlanMetrics(ctx);
  const fillMode = options?.fillMode ?? 'digital_filled';
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();
  const codePrefix = (metrics.siteCode || 'HQ').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'HQ';
  const formNumber = `SH-${codePrefix}-${today.replace(/-/g, '').slice(2)}`;
  const logoDataUrl =
    options?.logoOverride !== undefined
      ? options.logoOverride
      : loadEntityReportLogo(ctx.entityId ?? null, ctx.facility.siteCode || metrics.siteCode);

  return {
    id: `shf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    entityId: ctx.entityId ?? null,
    subFacilityId: metrics.subFacilityId,
    formNumber,
    surveyDate: today,
    fillMode,
    beneficiaryEntity: metrics.beneficiaryEntity,
    siteName: metrics.siteName,
    siteCode: metrics.siteCode,
    city: metrics.city,
    linkedSitesCount: metrics.linkedSitesCount,
    linkedSitesSummary: metrics.linkedSitesSummary,
    plannedNetworkPointsCount: metrics.plannedNetworkPointsCount,
    plannedWallJacksCount: metrics.plannedWallJacksCount,
    plannedKeystonePortsCount: metrics.plannedKeystonePortsCount,
    plannedWifiApsCount: metrics.plannedWifiApsCount,
    plannedSwitchesCount: metrics.plannedSwitchesCount,
    plannedRacksCount: metrics.plannedRacksCount,
    plannedBeneficiaryOfficesCount: metrics.plannedBeneficiaryOfficesCount,
    hasFiberExtension: metrics.hasFiberExtension,
    fiberMeters: metrics.fiberMeters,
    fiberLinksCount: metrics.fiberLinksCount,
    fieldChecks: buildFieldCheckItemsFromMetrics(metrics, fillMode),
    pointsOperationalStatus: fillMode === 'digital_filled' ? 'working' : 'unselected',
    beneficiaryNotes: '',
    handwritingLinesCount: 6,
    directorName: '',
    directorTitle: 'مدير الجهة المستفيدة',
    directorSignatureDate: fillMode === 'digital_filled' ? today : '',
    technicianName: options?.technicianName || ctx.facility.contactEngineer || '',
    technicianTitle: 'فني المسح الميداني وتأسيس الشبكات',
    technicianSignatureDate: fillMode === 'digital_filled' ? today : '',
    logoDataUrl,
    digitalSeal: null,
    engineeringFingerprint: metrics.engineeringFingerprint,
    createdBy: options?.technicianName || ctx.facility.contactEngineer || '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Updates live floorplan metrics on an existing handover form without wiping user-entered
 * notes, signatures, or manual field-check overrides.
 */
export function syncHandoverFormWithFloorplan(
  form: SiteHandoverFormRecord,
  ctx: SiteHandoverProjectContext
): SiteHandoverFormRecord {
  const effectiveCtx: SiteHandoverProjectContext = {
    ...ctx,
    subFacilityId: ctx.subFacilityId !== undefined ? ctx.subFacilityId : form.subFacilityId ?? null,
  };
  const metrics = extractSiteHandoverPlanMetrics(effectiveCtx);
  return {
    ...form,
    subFacilityId: metrics.subFacilityId,
    beneficiaryEntity: form.beneficiaryEntity.trim() || metrics.beneficiaryEntity,
    siteName: metrics.siteName,
    siteCode: metrics.siteCode,
    city: metrics.city,
    linkedSitesCount: metrics.linkedSitesCount,
    linkedSitesSummary: metrics.linkedSitesSummary,
    plannedNetworkPointsCount: metrics.plannedNetworkPointsCount,
    plannedWallJacksCount: metrics.plannedWallJacksCount,
    plannedKeystonePortsCount: metrics.plannedKeystonePortsCount,
    plannedWifiApsCount: metrics.plannedWifiApsCount,
    plannedSwitchesCount: metrics.plannedSwitchesCount,
    plannedRacksCount: metrics.plannedRacksCount,
    plannedBeneficiaryOfficesCount: metrics.plannedBeneficiaryOfficesCount,
    hasFiberExtension: metrics.hasFiberExtension,
    fiberMeters: metrics.fiberMeters,
    fiberLinksCount: metrics.fiberLinksCount,
    fieldChecks: buildFieldCheckItemsFromMetrics(metrics, form.fillMode, form.fieldChecks),
    engineeringFingerprint: metrics.engineeringFingerprint,
    updatedAt: new Date().toISOString(),
  };
}

// ==================== Synchronous RFC 6234 SHA-256 for Tamper-Evident Digital Seal ====================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

function buildCanonicalSealPayload(
  record: SiteHandoverFormRecord,
  issuedAtIso: string,
  issuedByUser: string
): string {
  return JSON.stringify({
    formNumber: record.formNumber.trim(),
    surveyDate: record.surveyDate.trim(),
    beneficiaryEntity: record.beneficiaryEntity.trim(),
    siteName: record.siteName.trim(),
    linkedSitesCount: record.linkedSitesCount,
    plannedNetworkPointsCount: record.plannedNetworkPointsCount,
    plannedSwitchesCount: record.plannedSwitchesCount,
    plannedRacksCount: record.plannedRacksCount,
    plannedBeneficiaryOfficesCount: record.plannedBeneficiaryOfficesCount,
    hasFiberExtension: record.hasFiberExtension,
    fiberMeters: record.fiberMeters,
    fieldChecks: record.fieldChecks.map((fc) => ({
      key: fc.key,
      plannedValue: fc.plannedValue,
      actualValue: fc.actualValue.trim(),
      matched: fc.matched,
      notes: fc.notes.trim(),
    })),
    pointsOperationalStatus: record.pointsOperationalStatus,
    beneficiaryNotes: record.beneficiaryNotes.trim(),
    directorName: record.directorName.trim(),
    technicianName: record.technicianName.trim(),
    engineeringFingerprint: record.engineeringFingerprint,
    issuedAtIso,
    issuedByUser: issuedByUser.trim(),
  });
}

/**
 * Creates a tamper-evident cryptographic Digital Seal (ختم رقمي موثّق) when the handover
 * form is filled & submitted inside the NetPlan platform.
 */
export function generateHandoverDigitalSeal(
  record: SiteHandoverFormRecord,
  issuedByUser: string,
  issuedAtIso = new Date().toISOString()
): HandoverDigitalSeal {
  const resolvedIssuer =
    issuedByUser.trim() || record.technicianName.trim() || 'NetPlan Platform';
  const payload = buildCanonicalSealPayload(record, issuedAtIso, resolvedIssuer);
  const integrityHash = sha256HexSync(payload);
  const codePrefix =
    (record.siteCode || 'HQ').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'HQ';
  const dateCompact = issuedAtIso.slice(0, 10).replace(/-/g, '');
  const sealCode = `NP-SEAL-${codePrefix}-${dateCompact}-${integrityHash.slice(0, 6).toUpperCase()}`;

  return {
    sealCode,
    integrityHash,
    issuedAtIso,
    issuedByUser: resolvedIssuer,
    beneficiaryEntity: record.beneficiaryEntity.trim(),
    technicianName: record.technicianName.trim(),
    directorName: record.directorName.trim(),
    engineeringFingerprint: record.engineeringFingerprint,
  };
}

/**
 * Verifies that a digitally sealed handover form has NOT been altered since sealing.
 */
export function verifyHandoverDigitalSeal(record: SiteHandoverFormRecord): {
  hasSeal: boolean;
  valid: boolean;
  reasonAr: string;
} {
  if (!record.digitalSeal) {
    return { hasSeal: false, valid: false, reasonAr: 'النموذج غير مختوم رقمياً بعد' };
  }
  const recomputed = sha256HexSync(
    buildCanonicalSealPayload(
      record,
      record.digitalSeal.issuedAtIso,
      record.digitalSeal.issuedByUser
    )
  );
  if (recomputed === record.digitalSeal.integrityHash) {
    return {
      hasSeal: true,
      valid: true,
      reasonAr: 'الختم الرقمي سليم ومطابق 100% لبيانات النموذج المعتمدة',
    };
  }
  return {
    hasSeal: true,
    valid: false,
    reasonAr: 'تم تعديل بيانات النموذج بعد إنشاء الختم — يرجى إعادة الاعتماد لتحديث الختم الرقمي',
  };
}

// ==================== High-DPI A4 Canvas, Print & PDF Rendering Engine ====================

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapRtlLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 10
): string[] {
  const out: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) out.push(current);
        current = word;
        if (out.length >= maxLines) return out.slice(0, maxLines);
      }
    }
    if (current) out.push(current);
    if (out.length >= maxLines) return out.slice(0, maxLines);
  }
  return out.slice(0, maxLines);
}

function loadImageOptional(dataUrl: string | null): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function drawCheckbox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  checked: boolean,
  accentColor = '#047857'
) {
  ctx.save();
  drawRoundedBox(ctx, x, y, size, size, Math.max(2, size * 0.18));
  ctx.fillStyle = checked ? accentColor : '#ffffff';
  ctx.fill();
  ctx.strokeStyle = checked ? accentColor : '#334155';
  ctx.lineWidth = Math.max(1.4, size * 0.1);
  ctx.stroke();
  if (checked) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, size * 0.16);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x + size * 0.22, y + size * 0.54);
    ctx.lineTo(x + size * 0.44, y + size * 0.74);
    ctx.lineTo(x + size * 0.78, y + size * 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws an official circular stamped Digital Seal + deterministic 2D verification matrix
 * directly onto the A4 handover canvas when sealed via the platform.
 */
function drawOfficialDigitalSealOnCanvas(
  ctx: CanvasRenderingContext2D,
  seal: HandoverDigitalSeal,
  isValid: boolean,
  cx: number,
  cy: number,
  radius: number,
  matrixBox: { x: number; y: number; size: number },
  scale: number
) {
  const sealColor = isValid ? '#0f4c81' : '#b45309';
  const sealAccent = isValid ? '#047857' : '#d97706';

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.07); // subtle authentic hand-stamped tilt

  // Soft translucent ink halo
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = isValid ? 'rgba(15, 76, 129, 0.055)' : 'rgba(180, 83, 9, 0.07)';
  ctx.fill();

  // Outer bold double ring
  ctx.strokeStyle = sealColor;
  ctx.lineWidth = 3 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 5.5 * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed security ring
  ctx.save();
  ctx.setLineDash([4 * scale, 3 * scale]);
  ctx.strokeStyle = sealAccent;
  ctx.lineWidth = 1.1 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Center ribbon band
  const bandH = radius * 0.42;
  ctx.fillStyle = sealColor;
  drawRoundedBox(ctx, -radius * 0.94, -bandH / 2, radius * 1.88, bandH, 4 * scale);
  ctx.fill();

  // Top curved-look header text
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = sealColor;
  ctx.font = `800 ${Math.round(10.5 * scale)}px "IBM Plex Sans Arabic", "Cairo", Tahoma, sans-serif`;
  ctx.fillText('ختم رقمي موثّق', 0, -radius * 0.5);

  // Center banner text
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(9.5 * scale)}px "IBM Plex Sans Arabic", "Cairo", Tahoma, sans-serif`;
  ctx.fillText(isValid ? '✓ معتمد بالمنصة' : '! يتطلب إعادة ختم', 0, -bandH * 0.14);
  ctx.font = `700 ${Math.round(7.4 * scale)}px monospace`;
  ctx.fillText(seal.sealCode, 0, bandH * 0.24);

  // Bottom timestamp & NetPlan mark
  ctx.fillStyle = sealAccent;
  ctx.font = `700 ${Math.round(8.2 * scale)}px monospace`;
  ctx.fillText(seal.issuedAtIso.slice(0, 10), 0, radius * 0.44);
  ctx.fillStyle = sealColor;
  ctx.font = `700 ${Math.round(7.2 * scale)}px monospace`;
  ctx.fillText(`SHA256:${seal.integrityHash.slice(0, 8).toUpperCase()}`, 0, radius * 0.64);
  ctx.restore();

  // Deterministic 2D Verification Matrix (11x11 QR-like pattern derived from SHA-256 hash)
  ctx.save();
  const { x, y, size } = matrixBox;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = Math.max(1, scale);
  ctx.strokeRect(x, y, size, size);

  const cells = 11;
  const pad = Math.round(4 * scale);
  const cellSz = (size - pad * 2) / cells;
  ctx.fillStyle = sealColor;
  for (let r = 0; r < cells; r += 1) {
    for (let c = 0; c < cells; c += 1) {
      const isCornerFinder =
        (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);
      let on = false;
      if (isCornerFinder) {
        const lr = r < 3 ? r : r - (cells - 3);
        const lc = c < 3 ? c : c - (cells - 3);
        on = lr === 0 || lr === 2 || lc === 0 || lc === 2 || (lr === 1 && lc === 1);
      } else {
        const bitIdx = (r * cells + c) % 256;
        const hexIdx = Math.floor(bitIdx / 4) % seal.integrityHash.length;
        const nibble = parseInt(seal.integrityHash[hexIdx] || '0', 16);
        on = Boolean((nibble >> (bitIdx % 4)) & 1);
      }
      if (on) {
        ctx.fillRect(x + pad + c * cellSz, y + pad + r * cellSz, Math.ceil(cellSz), Math.ceil(cellSz));
      }
    }
  }
  ctx.restore();
}

/**
 * Renders the complete A4 official Field Survey & Site Handover Form onto a Canvas 2D context.
 * Used identically for Live Preview, A4 Print, and CMYK/RGB PDF export!
 */
export async function renderSiteHandoverSheetToCanvas(
  canvas: HTMLCanvasElement,
  record: SiteHandoverFormRecord,
  quality: 'preview' | 'print' = 'preview'
): Promise<void> {
  const width = quality === 'print' ? 1654 : 1240;
  const height = quality === 'print' ? 2339 : 1754;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const scale = width / 1240;
  const padX = Math.round(52 * scale);
  const contentW = width - padX * 2;
  const fontBase = '"IBM Plex Sans Arabic", "Cairo", "Tajawal", Tahoma, Arial, sans-serif';
  const primary = '#0f2f54';
  const accent = '#0d9488';
  const borderCol = '#cbd5e1';
  const softBg = '#f8fafc';

  const logoImg = await loadImageOptional(record.logoDataUrl);
  const sealCheck = verifyHandoverDigitalSeal(record);

  // Crisp White Page + Double Official Ministerial Frame
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const frameInset = Math.round(22 * scale);
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2.4 * scale;
  ctx.strokeRect(frameInset, frameInset, width - frameInset * 2, height - frameInset * 2);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.9 * scale;
  ctx.strokeRect(
    frameInset + 5 * scale,
    frameInset + 5 * scale,
    width - (frameInset + 5 * scale) * 2,
    height - (frameInset + 5 * scale) * 2
  );

  ctx.save();
  ctx.direction = 'rtl';

  // ==================== HEADER BAND WITH ENTITY LOGO ====================
  let y = Math.round(44 * scale);
  const headerH = Math.round(132 * scale);

  drawRoundedBox(ctx, padX, y, contentW, headerH, 10 * scale);
  ctx.fillStyle = softBg;
  ctx.fill();
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();

  // Top accent bar inside header
  ctx.fillStyle = primary;
  ctx.fillRect(padX, y, contentW, Math.round(7 * scale));

  // Right: Entity Logo (transparent — ZERO opaque box behind it!)
  const logoMaxW = Math.round(150 * scale);
  const logoMaxH = Math.round(92 * scale);
  const logoCenterX = padX + contentW - Math.round(92 * scale);
  const logoCenterY = y + Math.round(headerH / 2 + 4 * scale);
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const ratio = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight);
    const dw = logoImg.naturalWidth * ratio;
    const dh = logoImg.naturalHeight * ratio;
    ctx.drawImage(logoImg, logoCenterX - dw / 2, logoCenterY - dh / 2, dw, dh);
  } else {
    ctx.save();
    ctx.strokeStyle = '#94a3b8';
    ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.lineWidth = 1.2 * scale;
    drawRoundedBox(ctx, logoCenterX - Math.round(52 * scale), logoCenterY - Math.round(32 * scale), Math.round(104 * scale), Math.round(64 * scale), 8 * scale);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(11 * scale)}px ${fontBase}`;
    ctx.fillText('شعار الجهة', logoCenterX, logoCenterY);
    ctx.restore();
  }

  // Center: Official Arabic Document Title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = primary;
  ctx.font = `800 ${Math.round(24 * scale)}px ${fontBase}`;
  ctx.fillText('نموذج مسح ميداني وتسليم موقع تأسيس شبكات', width / 2 + Math.round(10 * scale), y + Math.round(26 * scale));

  ctx.fillStyle = '#334155';
  ctx.font = `700 ${Math.round(14 * scale)}px ${fontBase}`;
  ctx.fillText(
    'اعتماد المطابقة الميدانية واستلام البنية التحتية الشبكية تحت توقيع الجهة المستفيدة',
    width / 2 + Math.round(10 * scale),
    y + Math.round(64 * scale)
  );

  // Badge showing Fill Mode (Print Form vs Platform Sealed Form)
  const modePillText = record.digitalSeal
    ? `موثّق بختم رقمي: ${record.digitalSeal.sealCode}`
    : record.fillMode === 'print_blank'
    ? 'نموذج ميداني جاهز للطباعة والتعبئة اليدوية'
    : 'تعبئة إلكترونية عبر المنصة (بانتظار الختم الرقمي)';
  const modePillW = Math.round(310 * scale);
  const modePillH = Math.round(24 * scale);
  const modePillX = width / 2 + Math.round(10 * scale) - modePillW / 2;
  const modePillY = y + Math.round(94 * scale);
  drawRoundedBox(ctx, modePillX, modePillY, modePillW, modePillH, 12 * scale);
  ctx.fillStyle = record.digitalSeal ? '#ecfdf5' : '#e0f2fe';
  ctx.fill();
  ctx.strokeStyle = record.digitalSeal ? '#059669' : '#0284c7';
  ctx.lineWidth = 1 * scale;
  ctx.stroke();
  ctx.fillStyle = record.digitalSeal ? '#065f46' : '#0c4a6e';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(11 * scale)}px ${fontBase}`;
  ctx.fillText(modePillText, modePillX + modePillW / 2, modePillY + modePillH / 2);

  // Left: Form Number & Date Metadata Box
  const metaBoxW = Math.round(190 * scale);
  const metaBoxH = Math.round(86 * scale);
  const metaBoxX = padX + Math.round(16 * scale);
  const metaBoxY = y + Math.round(26 * scale);
  drawRoundedBox(ctx, metaBoxX, metaBoxY, metaBoxW, metaBoxH, 7 * scale);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1 * scale;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#64748b';
  ctx.font = `700 ${Math.round(10.5 * scale)}px ${fontBase}`;
  ctx.fillText('رقم النموذج:', metaBoxX + metaBoxW - Math.round(10 * scale), metaBoxY + Math.round(12 * scale));
  ctx.fillStyle = primary;
  ctx.font = `800 ${Math.round(12 * scale)}px monospace`;
  ctx.fillText(record.formNumber, metaBoxX + metaBoxW - Math.round(10 * scale), metaBoxY + Math.round(28 * scale));
  ctx.fillStyle = '#64748b';
  ctx.font = `700 ${Math.round(10.5 * scale)}px ${fontBase}`;
  ctx.fillText('تاريخ المسح:', metaBoxX + metaBoxW - Math.round(10 * scale), metaBoxY + Math.round(50 * scale));
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 ${Math.round(12 * scale)}px monospace`;
  ctx.fillText(record.surveyDate || '____ / __ / __', metaBoxX + metaBoxW - Math.round(10 * scale), metaBoxY + Math.round(66 * scale));

  y += headerH + Math.round(18 * scale);

  // Helper to draw clean section heading bar
  const drawSectionBar = (title: string, subtitle?: string) => {
    const barH = Math.round(34 * scale);
    drawRoundedBox(ctx, padX, y, contentW, barH, 6 * scale);
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(13.5 * scale)}px ${fontBase}`;
    ctx.fillText(title, padX + contentW - Math.round(14 * scale), y + barH / 2);
    if (subtitle) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#bae6fd';
      ctx.font = `600 ${Math.round(10.5 * scale)}px ${fontBase}`;
      ctx.fillText(subtitle, padX + Math.round(14 * scale), y + barH / 2);
    }
    y += barH + Math.round(10 * scale);
  };

  // ==================== SECTION 1: BENEFICIARY ENTITY & LINKED SITES ====================
  drawSectionBar('أولاً: بيانات الجهة المستفيدة والمواقع المرتبطة', 'تُستمد تلقائياً من سجل الكيان والمخطط');

  const infoGridH = Math.round(92 * scale);
  const infoGap = Math.round(12 * scale);
  const infoColW = (contentW - infoGap) / 2;

  const drawInfoCard = (x: number, cyTop: number, w: number, h: number, label: string, val: string, sub?: string) => {
    drawRoundedBox(ctx, x, cyTop, w, h, 8 * scale);
    ctx.fillStyle = softBg;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.1 * scale;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#475569';
    ctx.font = `700 ${Math.round(11 * scale)}px ${fontBase}`;
    ctx.fillText(label, x + w - Math.round(12 * scale), cyTop + Math.round(10 * scale));

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 ${Math.round(15 * scale)}px ${fontBase}`;
    ctx.fillText(val || '—', x + w - Math.round(12 * scale), cyTop + Math.round(30 * scale));

    if (sub) {
      ctx.fillStyle = '#64748b';
      ctx.font = `600 ${Math.round(10.5 * scale)}px ${fontBase}`;
      const truncated = sub.length > 68 ? `${sub.slice(0, 66)}…` : sub;
      ctx.fillText(truncated, x + w - Math.round(12 * scale), cyTop + Math.round(58 * scale));
    }
  };

  // Right card: Beneficiary Entity + Site Name
  drawInfoCard(
    padX + infoColW + infoGap,
    y,
    infoColW,
    infoGridH,
    'الجهة المستفيدة / المنشأة:',
    record.beneficiaryEntity,
    `الموقع: ${record.siteName}${record.city ? ` • ${record.city}` : ''}`
  );
  // Left card: Linked Sites Count + Names
  drawInfoCard(
    padX,
    y,
    infoColW,
    infoGridH,
    'عدد المواقع المرتبطة بالجهة:',
    `${record.linkedSitesCount} ${record.linkedSitesCount === 1 ? 'موقع / مبنى' : 'مواقع / مبانٍ'}`,
    record.linkedSitesSummary
  );

  y += infoGridH + Math.round(18 * scale);

  // ==================== SECTION 2: FLOORPLAN DATA & FIELD MATCHING TABLE ====================
  drawSectionBar(
    'ثانياً: بيانات واقع المخطط الهندسي واعتماد المطابقة الميدانية',
    'يُقارن واقع المخطط بالتنفيذ الفعلي في الموقع'
  );

  const cols = [
    { header: 'البند الهندسي', ratio: 0.34, align: 'right' as const },
    { header: 'البيان من واقع المخطط', ratio: 0.25, align: 'center' as const },
    { header: 'العدد الفعلي ميدانياً', ratio: 0.14, align: 'center' as const },
    { header: 'اعتماد المطابقة الميدانية', ratio: 0.17, align: 'center' as const },
    { header: 'ملاحظة', ratio: 0.1, align: 'center' as const },
  ];

  const thH = Math.round(38 * scale);
  const trH = Math.round(52 * scale);

  // Table header background
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(padX, y, contentW, thH);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.1 * scale;
  ctx.strokeRect(padX, y, contentW, thH);

  // Draw column headers RTL (from right edge leftward)
  let colRightX = padX + contentW;
  const colRects: Array<{ x: number; w: number; align: 'right' | 'center' }> = [];
  for (const col of cols) {
    const cw = contentW * col.ratio;
    const cx = colRightX - cw;
    colRects.push({ x: cx, w: cw, align: col.align });
    ctx.strokeStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + thH);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = col.align === 'right' ? 'right' : 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(11.5 * scale)}px ${fontBase}`;
    ctx.fillText(
      col.header,
      col.align === 'right' ? cx + cw - Math.round(10 * scale) : cx + cw / 2,
      y + thH / 2
    );
    colRightX = cx;
  }
  y += thH;

  // Table rows
  record.fieldChecks.forEach((row, rIdx) => {
    const isFiberRow = row.key === 'fiber';
    ctx.fillStyle = isFiberRow
      ? record.hasFiberExtension
        ? '#f0fdfa'
        : '#ffffff'
      : rIdx % 2 === 1
      ? '#f8fafc'
      : '#ffffff';
    ctx.fillRect(padX, y, contentW, trH);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1 * scale;
    ctx.strokeRect(padX, y, contentW, trH);

    // Vertical column borders
    for (const cr of colRects) {
      ctx.beginPath();
      ctx.moveTo(cr.x, y);
      ctx.lineTo(cr.x, y + trH);
      ctx.stroke();
    }

    // Col 0: Item Label
    const c0 = colRects[0];
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(12 * scale)}px ${fontBase}`;
    ctx.fillText(row.labelAr, c0.x + c0.w - Math.round(10 * scale), y + trH / 2);

    // Col 1: Planned from floorplan
    const c1 = colRects[1];
    if (isFiberRow) {
      // Explicit Fiber Extension Indicator badge with checkmark!
      const cbSz = Math.round(16 * scale);
      const cbX = c1.x + c1.w - Math.round(28 * scale);
      const cbY = y + Math.round((trH - cbSz) / 2);
      drawCheckbox(ctx, cbX, cbY, cbSz, record.hasFiberExtension, accent);
      ctx.textAlign = 'right';
      ctx.fillStyle = record.hasFiberExtension ? '#0f766e' : '#475569';
      ctx.font = `800 ${Math.round(11.5 * scale)}px ${fontBase}`;
      ctx.fillText(
        record.hasFiberExtension
          ? `نعم • يوجد فايبر (${formatDecimal(record.fiberMeters, 1)}م)`
          : 'لا يوجد تمديد فايبر',
        cbX - Math.round(8 * scale),
        y + trH / 2
      );
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = primary;
      ctx.font = `800 ${Math.round(12 * scale)}px ${fontBase}`;
      const detail = row.plannedDetailAr || String(row.plannedValue);
      const lines = wrapRtlLines(ctx, detail, c1.w - Math.round(12 * scale), 2);
      if (lines.length === 1) {
        ctx.fillText(lines[0], c1.x + c1.w / 2, y + trH / 2);
      } else {
        ctx.fillText(lines[0], c1.x + c1.w / 2, y + trH * 0.34);
        ctx.fillStyle = '#475569';
        ctx.font = `600 ${Math.round(10 * scale)}px ${fontBase}`;
        ctx.fillText(lines[1], c1.x + c1.w / 2, y + trH * 0.68);
      }
    }

    // Col 2: Actual field value (blank writing line in print_blank mode, typed value in digital mode)
    const c2 = colRects[2];
    ctx.textAlign = 'center';
    if (row.actualValue.trim()) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 ${Math.round(12.5 * scale)}px ${fontBase}`;
      ctx.fillText(row.actualValue.trim(), c2.x + c2.w / 2, y + trH / 2);
    } else {
      ctx.strokeStyle = '#94a3b8';
      ctx.setLineDash([3 * scale, 3 * scale]);
      ctx.beginPath();
      ctx.moveTo(c2.x + Math.round(16 * scale), y + trH * 0.66);
      ctx.lineTo(c2.x + c2.w - Math.round(16 * scale), y + trH * 0.66);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Col 3: Field Matching Checkboxes (مطابق / غير مطابق)
    const c3 = colRects[3];
    const boxSz = Math.round(14 * scale);
    const mY = y + Math.round((trH - boxSz) / 2);
    // Right half: مطابق
    const okBoxX = c3.x + c3.w - Math.round(22 * scale);
    drawCheckbox(ctx, okBoxX, mY, boxSz, row.matched === 'matched', '#059669');
    ctx.textAlign = 'right';
    ctx.fillStyle = '#065f46';
    ctx.font = `700 ${Math.round(10.5 * scale)}px ${fontBase}`;
    ctx.fillText('مطابق', okBoxX - Math.round(5 * scale), y + trH / 2);

    // Left half: غير مطابق
    const noBoxX = c3.x + Math.round(62 * scale);
    drawCheckbox(ctx, noBoxX, mY, boxSz, row.matched === 'mismatch', '#dc2626');
    ctx.fillStyle = '#991b1b';
    ctx.fillText('مختلف', noBoxX - Math.round(5 * scale), y + trH / 2);

    // Col 4: Short row notes
    const c4 = colRects[4];
    if (row.notes.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#334155';
      ctx.font = `600 ${Math.round(10 * scale)}px ${fontBase}`;
      ctx.fillText(row.notes.trim().slice(0, 18), c4.x + c4.w / 2, y + trH / 2);
    }

    y += trH;
  });

  y += Math.round(18 * scale);

  // ==================== SECTION 3: POINTS OPERATIONAL STATUS (WORKING / NOT WORKING) ====================
  drawSectionBar('ثالثاً: حالة تشغيل النقاط الشبكية في الموقع', 'اختر خياراً واحداً بعد الفحص الميداني');

  const statusH = Math.round(64 * scale);
  drawRoundedBox(ctx, padX, y, contentW, statusH, 8 * scale);
  ctx.fillStyle = softBg;
  ctx.fill();
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();

  const stCbSize = Math.round(22 * scale);
  const stCbY = y + Math.round((statusH - stCbSize) / 2);
  const halfW = contentW / 2;

  // Vertical divider between the two options
  ctx.strokeStyle = borderCol;
  ctx.beginPath();
  ctx.moveTo(padX + halfW, y + Math.round(10 * scale));
  ctx.lineTo(padX + halfW, y + statusH - Math.round(10 * scale));
  ctx.stroke();

  // Option 1 (Right): تعمل
  const opt1BoxX = padX + contentW - Math.round(48 * scale);
  drawCheckbox(ctx, opt1BoxX, stCbY, stCbSize, record.pointsOperationalStatus === 'working', '#059669');
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = record.pointsOperationalStatus === 'working' ? '#065f46' : '#0f172a';
  ctx.font = `800 ${Math.round(15 * scale)}px ${fontBase}`;
  ctx.fillText('تعمل (النقاط شغّالة وجاهزة للاستخدام)', opt1BoxX - Math.round(12 * scale), y + statusH / 2);

  // Option 2 (Left): لا تعمل
  const opt2BoxX = padX + halfW - Math.round(34 * scale);
  drawCheckbox(ctx, opt2BoxX, stCbY, stCbSize, record.pointsOperationalStatus === 'not_working', '#dc2626');
  ctx.fillStyle = record.pointsOperationalStatus === 'not_working' ? '#991b1b' : '#0f172a';
  ctx.font = `800 ${Math.round(15 * scale)}px ${fontBase}`;
  ctx.fillText('لا تعمل (توجد أعطال أو تحتاج معالجة)', opt2BoxX - Math.round(12 * scale), y + statusH / 2);

  y += statusH + Math.round(18 * scale);

  // ==================== SECTION 4: BENEFICIARY REPRESENTATIVE NOTES (SPACIOUS HANDWRITING LINES) ====================
  drawSectionBar(
    'رابعاً: الملاحظات في الموقع من مسؤول الجهة المستفيدة',
    'أسطر واسعة مخصصة للكتابة اليدوية أو الرقمية'
  );

  const linesCount = Math.max(4, Math.min(8, record.handwritingLinesCount || 6));
  const lineSpacing = Math.round(52 * scale); // Generous ~12.5mm handwriting spacing on A4!
  const notesPadTop = Math.round(20 * scale);
  const notesBoxH = notesPadTop + linesCount * lineSpacing + Math.round(16 * scale);

  drawRoundedBox(ctx, padX, y, contentW, notesBoxH, 8 * scale);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();

  const notesInnerPad = Math.round(22 * scale);
  const wrappedNotes = record.beneficiaryNotes.trim()
    ? wrapRtlLines(
        ctx,
        record.beneficiaryNotes.trim(),
        contentW - notesInnerPad * 2,
        linesCount
      )
    : [];

  for (let i = 0; i < linesCount; i += 1) {
    const lineY = y + notesPadTop + (i + 1) * lineSpacing;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1 * scale;
    ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.beginPath();
    ctx.moveTo(padX + notesInnerPad, lineY);
    ctx.lineTo(padX + contentW - notesInnerPad, lineY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (wrappedNotes[i]) {
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.font = `600 ${Math.round(14 * scale)}px ${fontBase}`;
      ctx.fillText(wrappedNotes[i], padX + contentW - notesInnerPad, lineY - Math.round(6 * scale));
    }
  }

  y += notesBoxH + Math.round(20 * scale);

  // ==================== SECTION 5: SIGNATURES & DIGITAL SEAL ====================
  drawSectionBar(
    'خامساً: التوقيعات والاعتماد والختم الرقمي',
    record.digitalSeal ? 'موثّق رقمياً عبر المنصة' : 'للتوقيع الميداني أو الاعتماد الرقمي'
  );

  const footerReserve = Math.round(52 * scale);
  const sigBoxH = Math.max(Math.round(220 * scale), height - y - footerReserve);
  const sigGap = Math.round(14 * scale);
  const sealColW = Math.round(240 * scale);
  const sigColW = (contentW - sealColW - sigGap * 2) / 2;

  const drawSignatureCard = (
    x: number,
    cardW: number,
    title: string,
    nameVal: string,
    roleVal: string,
    dateVal: string
  ) => {
    drawRoundedBox(ctx, x, y, cardW, sigBoxH, 10 * scale);
    ctx.fillStyle = softBg;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.2 * scale;
    ctx.stroke();

    // Card top label strip
    ctx.fillStyle = '#e2e8f0';
    drawRoundedBox(ctx, x, y, cardW, Math.round(34 * scale), 8 * scale);
    ctx.fill();
    ctx.fillStyle = primary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(13 * scale)}px ${fontBase}`;
    ctx.fillText(title, x + cardW / 2, y + Math.round(17 * scale));

    const rX = x + cardW - Math.round(16 * scale);
    const lX = x + Math.round(16 * scale);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';

    const drawFieldLine = (fy: number, lbl: string, val: string) => {
      ctx.fillStyle = '#475569';
      ctx.font = `700 ${Math.round(11.5 * scale)}px ${fontBase}`;
      ctx.fillText(lbl, rX, fy);
      if (val.trim()) {
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 ${Math.round(12.5 * scale)}px ${fontBase}`;
        ctx.fillText(val.trim(), rX - Math.round(62 * scale), fy - Math.round(1 * scale));
      } else {
        ctx.strokeStyle = '#94a3b8';
        ctx.setLineDash([3 * scale, 3 * scale]);
        ctx.beginPath();
        ctx.moveTo(lX, fy + Math.round(16 * scale));
        ctx.lineTo(rX - Math.round(62 * scale), fy + Math.round(16 * scale));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    };

    drawFieldLine(y + Math.round(48 * scale), 'الاسم:', nameVal);
    drawFieldLine(y + Math.round(86 * scale), 'الصفة:', roleVal);
    drawFieldLine(y + Math.round(124 * scale), 'التاريخ:', dateVal);

    // Signature Box
    ctx.fillStyle = '#475569';
    ctx.font = `700 ${Math.round(11.5 * scale)}px ${fontBase}`;
    ctx.fillText('التوقيع:', rX, y + Math.round(162 * scale));
    ctx.strokeStyle = '#94a3b8';
    ctx.setLineDash([3 * scale, 3 * scale]);
    ctx.beginPath();
    ctx.moveTo(lX, y + sigBoxH - Math.round(24 * scale));
    ctx.lineTo(rX - Math.round(62 * scale), y + sigBoxH - Math.round(24 * scale));
    ctx.stroke();
    ctx.setLineDash([]);
  };

  // Right Box: Beneficiary Director Signature
  drawSignatureCard(
    padX + sigColW + sealColW + sigGap * 2,
    sigColW,
    'توقيع مدير الجهة المستفيدة',
    record.directorName,
    record.directorTitle,
    record.directorSignatureDate
  );

  // Center Box: Digital Seal / Official Stamp Area
  const sealBoxX = padX + sigColW + sigGap;
  drawRoundedBox(ctx, sealBoxX, y, sealColW, sigBoxH, 10 * scale);
  ctx.fillStyle = record.digitalSeal ? '#ffffff' : '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = record.digitalSeal ? '#0d9488' : borderCol;
  ctx.lineWidth = (record.digitalSeal ? 1.8 : 1.2) * scale;
  ctx.stroke();

  if (record.digitalSeal) {
    const sealR = Math.round(64 * scale);
    drawOfficialDigitalSealOnCanvas(
      ctx,
      record.digitalSeal,
      sealCheck.valid,
      sealBoxX + sealColW / 2,
      y + Math.round(76 * scale),
      sealR,
      {
        x: sealBoxX + sealColW / 2 - Math.round(32 * scale),
        y: y + sigBoxH - Math.round(76 * scale),
        size: Math.round(64 * scale),
      },
      scale
    );
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748b';
    ctx.font = `800 ${Math.round(12 * scale)}px ${fontBase}`;
    ctx.fillText('الختم الرسمي / الرقمي', sealBoxX + sealColW / 2, y + sigBoxH * 0.42);
    ctx.font = `600 ${Math.round(10 * scale)}px ${fontBase}`;
    ctx.fillText('يُنشأ ختم رقمي تلقائياً', sealBoxX + sealColW / 2, y + sigBoxH * 0.56);
    ctx.fillText('عند التعبئة داخل المنصة', sealBoxX + sealColW / 2, y + sigBoxH * 0.66);
  }

  // Left Box: Field Survey Technician Signature
  drawSignatureCard(
    padX,
    sigColW,
    'توقيع الفني القائم بالمسح الميداني',
    record.technicianName,
    record.technicianTitle,
    record.technicianSignatureDate
  );

  // ==================== BOTTOM FOOTER BAR ====================
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 ${Math.round(9.5 * scale)}px ${fontBase}`;
  ctx.fillText(
    `منصة NetPlan لتخطيط وتوثيق الشبكات • ${record.beneficiaryEntity} • بصمة المخطط: ${record.engineeringFingerprint}`,
    padX + contentW,
    height - Math.round(30 * scale)
  );
  ctx.textAlign = 'left';
  ctx.font = `700 ${Math.round(9.5 * scale)}px monospace`;
  ctx.fillText(
    record.digitalSeal
      ? `VERIFIED • ${record.digitalSeal.sealCode}`
      : `FORM ${record.formNumber}`,
    padX,
    height - Math.round(30 * scale)
  );

  ctx.restore();
}

/**
 * Exports the official A4 Field Survey & Site Handover Form directly as a crisp PDF
 * (supports True DeviceCMYK FOGRA39 for commercial printing or RGB for fast sharing).
 */
export async function exportSiteHandoverPdf(
  record: SiteHandoverFormRecord,
  colorProfile: 'cmyk_fogra39' | 'rgb_screen' = 'cmyk_fogra39'
): Promise<{ filename: string; byteLength: number; colorSpace: 'DeviceCMYK' | 'DeviceRGB' }> {
  const canvas = document.createElement('canvas');
  await renderSiteHandoverSheetToCanvas(canvas, record, 'print');

  const isCmyk = colorProfile === 'cmyk_fogra39';
  const pageWidthPt = 595.28; // A4 portrait
  const pageHeightPt = 841.89;

  let pdfBytes: Uint8Array;
  if (isCmyk) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const rawCmyk = rgbaBufferToCmykBuffer(imgData.data);
    const compressedCmykBytes = await compressZlibDeflate(rawCmyk);
    pdfBytes = assembleCmykPagesToPdf(
      [
        {
          width: canvas.width,
          height: canvas.height,
          pageWidthPt,
          pageHeightPt,
          compressedCmykBytes,
        },
      ],
      {
        title: `نموذج مسح ميداني وتسليم موقع — ${record.beneficiaryEntity}`,
        author: record.technicianName || 'NetPlan',
        subject: record.digitalSeal
          ? `Sealed Handover Form ${record.digitalSeal.sealCode}`
          : `Site Handover Form ${record.formNumber}`,
        includeCropMarksAndBleed: false,
      }
    );
  } else {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const comma = dataUrl.indexOf(',');
    const bin = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
    const jpegBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) jpegBytes[i] = bin.charCodeAt(i);
    pdfBytes = assembleRgbPagesToPdf(
      [
        {
          width: canvas.width,
          height: canvas.height,
          pageWidthPt,
          pageHeightPt,
          jpegBytes,
        },
      ],
      {
        title: `نموذج مسح ميداني وتسليم موقع — ${record.beneficiaryEntity}`,
        author: record.technicianName || 'NetPlan',
      }
    );
  }

  const slug = (record.formNumber || record.siteCode || 'Site-Handover')
    .replace(/[^\w\u0600-\u06FF-]+/g, '-')
    .replace(/-+/g, '-');
  const filename = `${slug}-${record.digitalSeal ? 'Sealed-' : ''}${isCmyk ? 'CMYK' : 'RGB'}.pdf`;

  const ab = new ArrayBuffer(pdfBytes.byteLength);
  new Uint8Array(ab).set(pdfBytes);
  const blob = new Blob([ab], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    filename,
    byteLength: pdfBytes.byteLength,
    colorSpace: isCmyk ? 'DeviceCMYK' : 'DeviceRGB',
  };
}

/**
 * Generates one dedicated Site Handover Form per site/building (نموذج تسليم لكل موقع)
 * across all `subFacilities` of the entity, preserving any already-saved/sealed records when supplied.
 */
export function createPerSiteHandoverForms(
  ctx: Omit<SiteHandoverProjectContext, 'subFacilityId'>,
  options?: {
    fillMode?: 'print_blank' | 'digital_filled';
    technicianName?: string;
    logoOverride?: string | null;
    existingBySiteId?: Record<string, SiteHandoverFormRecord>;
  }
): SiteHandoverFormRecord[] {
  if (!ctx.subFacilities || ctx.subFacilities.length === 0) {
    return [createDefaultSiteHandoverForm(ctx, options)];
  }
  return ctx.subFacilities.map((sub) => {
    const existing = options?.existingBySiteId?.[sub.id];
    if (existing) {
      return syncHandoverFormWithFloorplan(existing, { ...ctx, subFacilityId: sub.id });
    }
    return createDefaultSiteHandoverForm({ ...ctx, subFacilityId: sub.id }, options);
  });
}

/**
 * Exports MULTIPLE Site Handover Forms (one dedicated A4 page per site/building)
 * into a single crisp CMYK or RGB PDF document.
 */
export async function exportMultipleSiteHandoverPdf(
  records: SiteHandoverFormRecord[],
  colorProfile: 'cmyk_fogra39' | 'rgb_screen' = 'cmyk_fogra39'
): Promise<{
  filename: string;
  byteLength: number;
  pageCount: number;
  colorSpace: 'DeviceCMYK' | 'DeviceRGB';
}> {
  if (records.length === 0) {
    throw new Error('لا توجد نماذج مواقع للتصدير');
  }
  if (records.length === 1) {
    const res = await exportSiteHandoverPdf(records[0], colorProfile);
    return { ...res, pageCount: 1 };
  }

  const isCmyk = colorProfile === 'cmyk_fogra39';
  const pageWidthPt = 595.28;
  const pageHeightPt = 841.89;
  const cmykPages: Array<{
    width: number;
    height: number;
    pageWidthPt: number;
    pageHeightPt: number;
    compressedCmykBytes: Uint8Array;
  }> = [];
  const rgbPages: Array<{
    width: number;
    height: number;
    pageWidthPt: number;
    pageHeightPt: number;
    jpegBytes: Uint8Array;
  }> = [];

  for (const record of records) {
    const canvas = document.createElement('canvas');
    await renderSiteHandoverSheetToCanvas(canvas, record, 'print');
    if (isCmyk) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rawCmyk = rgbaBufferToCmykBuffer(imgData.data);
      const compressedCmykBytes = await compressZlibDeflate(rawCmyk);
      cmykPages.push({
        width: canvas.width,
        height: canvas.height,
        pageWidthPt,
        pageHeightPt,
        compressedCmykBytes,
      });
    } else {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
      const comma = dataUrl.indexOf(',');
      const bin = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
      const jpegBytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) jpegBytes[i] = bin.charCodeAt(i);
      rgbPages.push({
        width: canvas.width,
        height: canvas.height,
        pageWidthPt,
        pageHeightPt,
        jpegBytes,
      });
    }
  }

  const first = records[0];
  const pdfBytes = isCmyk
    ? assembleCmykPagesToPdf(cmykPages, {
        title: `نماذج المسح الميداني وتسليم المواقع — ${first.beneficiaryEntity}`,
        author: first.technicianName || 'NetPlan',
        subject: `${records.length} Site Handover Forms`,
        includeCropMarksAndBleed: false,
      })
    : assembleRgbPagesToPdf(rgbPages, {
        title: `نماذج المسح الميداني وتسليم المواقع — ${first.beneficiaryEntity}`,
        author: first.technicianName || 'NetPlan',
      });

  const slug = (first.beneficiaryEntity || 'All-Sites-Handover')
    .replace(/[^\w\u0600-\u06FF-]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 40);
  const filename = `Handover-${slug}-${records.length}Sites-${isCmyk ? 'CMYK' : 'RGB'}.pdf`;

  const ab = new ArrayBuffer(pdfBytes.byteLength);
  new Uint8Array(ab).set(pdfBytes);
  const blob = new Blob([ab], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    filename,
    byteLength: pdfBytes.byteLength,
    pageCount: records.length,
    colorSpace: isCmyk ? 'DeviceCMYK' : 'DeviceRGB',
  };
}

/**
 * Opens a clean multi-page A4 print window containing one full A4 handover form per site.
 */
export async function printMultipleSiteHandoverSheets(
  records: SiteHandoverFormRecord[]
): Promise<void> {
  if (records.length === 0) return;
  if (records.length === 1) {
    await printSiteHandoverSheet(records[0]);
    return;
  }
  const pageDataUrls: Array<{ url: string; siteName: string }> = [];
  for (const record of records) {
    const canvas = document.createElement('canvas');
    await renderSiteHandoverSheetToCanvas(canvas, record, 'print');
    pageDataUrls.push({ url: canvas.toDataURL('image/png'), siteName: record.siteName });
  }
  const win = window.open('', '_blank', 'width=900,height=1200');
  if (!win) {
    await exportMultipleSiteHandoverPdf(records, 'rgb_screen');
    return;
  }
  const first = records[0];
  const pagesHtml = pageDataUrls
    .map(
      (p, idx) =>
        `<div class="sheet"${idx < pageDataUrls.length - 1 ? ' style="page-break-after: always;"' : ''}><img src="${p.url}" alt="${p.siteName}" /></div>`
    )
    .join('\n');

  win.document.write(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>نماذج المسح الميداني وتسليم المواقع — ${first.beneficiaryEntity} (${records.length} مواقع)</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .sheet { width: 210mm; height: 297mm; margin: 0 auto; overflow: hidden; }
  img { display: block; width: 210mm; height: 297mm; object-fit: contain; }
</style>
</head>
<body>
  ${pagesHtml}
  <script>
    window.addEventListener('load', function() {
      setTimeout(function() { window.focus(); window.print(); }, 250);
    });
  </script>
</body>
</html>`);
  win.document.close();
}

/**
 * Opens a clean print-ready A4 page containing the rendered 200-DPI Site Handover Form
 * and triggers browser printing immediately with zero extraneous margins or UI chrome.
 */
export async function printSiteHandoverSheet(record: SiteHandoverFormRecord): Promise<void> {
  const canvas = document.createElement('canvas');
  await renderSiteHandoverSheetToCanvas(canvas, record, 'print');
  const dataUrl = canvas.toDataURL('image/png');
  const win = window.open('', '_blank', 'width=900,height=1200');
  if (!win) {
    // Fallback: download PNG if popup blocked
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${record.formNumber || 'site-handover'}.png`;
    a.click();
    return;
  }
  win.document.write(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>نموذج مسح ميداني وتسليم موقع — ${record.beneficiaryEntity}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  img { display: block; width: 210mm; height: 297mm; object-fit: contain; margin: 0 auto; }
</style>
</head>
<body>
  <img src="${dataUrl}" alt="نموذج المسح الميداني وتسليم الموقع" onload="setTimeout(function(){ window.focus(); window.print(); }, 180);" />
</body>
</html>`);
  win.document.close();
}
