import {
  EmployeeDesk,
  FloorRoom,
  NetworkElement,
  NetworkPointCodeFormat,
  NetworkPointTestStatus,
  Point,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import { getFloorShortBadge } from './floorOrder';
import { computeRoomWallOutletPositions } from './roomNetworkProvisioning';

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export const NETWORK_POINT_TEST_STATUS_LABELS: Record<NetworkPointTestStatus, string> = {
  untested: 'لم تُختبر بعد',
  passed: 'ناجحة وتعمل بكفاءة',
  warning: 'تعمل مع ملاحظة',
  failed: 'عطل / لا تستجيب',
};

export const NETWORK_POINT_CODE_FORMAT_LABELS: Record<
  NetworkPointCodeFormat,
  { title: string; pattern: string }
> = {
  standard: {
    title: 'قياسي (الموقع-الكابينة-رقم النقطة)',
    pattern: '[SITE]-[RACK]-P[##]',
  },
  detailed: {
    title: 'هندسي مفصّل (مبنى-دور-كابينة-لوحة-نقطة)',
    pattern: '[BLD]-[FL]-[RACK]-[PP]-P[##]',
  },
  rack_port: {
    title: 'مختصر (الكابينة-رقم النقطة)',
    pattern: '[RACK]-P[##]',
  },
  custom: {
    title: 'ترميز مخصص يدوي',
    pattern: 'حُر التعديل',
  },
};

export const POINT_LOCATION_QUICK_PRESETS: readonly string[] = [
  'الجدار الشمالي',
  'الجدار الجنوبي',
  'الجدار الشرقي',
  'الجدار الغربي',
  'صندوق أرضي (Floor Box)',
  'عمود وسطي',
  'خلف مكتب الموظف',
  'بجانب الطابعة الشبكية',
];

export function normalizeAsciiDigits(raw: string): string {
  let out = '';
  for (const ch of raw || '') {
    out += ARABIC_DIGIT_MAP[ch] ?? ch;
  }
  return out;
}

/**
 * Normalizes a user-entered network point number (e.g. "١" -> "01", "7" -> "07", "24" -> "24", "12A" -> "12A").
 */
export function normalizePointNumber(raw: string): string {
  const clean = normalizeAsciiDigits(raw || '')
    .trim()
    .replace(/^[PpNn#\-_\s]+/, '')
    .toUpperCase();
  if (!clean) return '01';
  if (/^\d+$/.test(clean)) {
    const n = Math.max(1, parseInt(clean, 10));
    return String(n).padStart(2, '0');
  }
  const match = /^(\d+)([A-Z0-9-]*)$/.exec(clean);
  if (match) {
    const n = Math.max(1, parseInt(match[1], 10));
    return `${String(n).padStart(2, '0')}${match[2]}`;
  }
  return clean;
}

function sanitizeCodeToken(raw: string | undefined | null, fallback: string): string {
  const cleaned = normalizeAsciiDigits(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

/**
 * Builds a clean enterprise TIA-606 structured network point code from building/floor/rack/patch-panel/point number.
 */
export function buildNetworkPointCode(params: {
  format: NetworkPointCodeFormat;
  siteCode?: string;
  buildingCode?: string;
  floorBadge?: string;
  rackCode?: string;
  patchPanelCode?: string;
  pointNumber: string;
  customCode?: string;
}): string {
  if (params.format === 'custom') {
    const custom = normalizeAsciiDigits(params.customCode || '').trim();
    if (custom) return custom;
  }

  const num = normalizePointNumber(params.pointNumber);
  const rack = sanitizeCodeToken(params.rackCode, 'R1');

  if (params.format === 'rack_port') {
    return `${rack}-P${num}`;
  }

  if (params.format === 'detailed') {
    const bld = sanitizeCodeToken(params.buildingCode || params.siteCode, 'BLD1');
    const fl = sanitizeCodeToken(params.floorBadge, 'GF');
    const pp = params.patchPanelCode
      ? sanitizeCodeToken(params.patchPanelCode.split(/[-:/]/)[0], '')
      : '';
    const parts = [bld, fl, rack, pp || null, `P${num}`].filter(Boolean);
    return parts.join('-');
  }

  // Standard: [SITE]-[RACK]-P[##] (matches existing formatJackLabel convention)
  const site = sanitizeCodeToken(params.siteCode || params.buildingCode, 'SITE');
  return `${site}-${rack}-P${num}`;
}

/**
 * Extracts a point number from an existing wallJack code/name (e.g. "M1-F1-R1-P07" -> "07", "J-14" -> "14").
 */
export function parseNetworkPointNumberFromCode(code: string | undefined | null): string | null {
  const clean = normalizeAsciiDigits(code || '').trim();
  if (!clean) return null;
  const pMatch = /(?:^|[-_/\s])P(\d{1,4}[A-Za-z]?)$/i.exec(clean);
  if (pMatch) {
    return normalizePointNumber(pMatch[1]);
  }
  const trailingNum = /(\d{1,4})$/.exec(clean);
  if (trailingNum) {
    return normalizePointNumber(trailingNum[1]);
  }
  return null;
}

/**
 * Suggests the next unused sequential 2-digit point number across wallJacks on a floor.
 */
export function suggestNextPointNumber(
  site: SiteFloorPlan | undefined | null,
  excludeElementId?: string | null
): string {
  if (!site) return '01';
  const used = new Set<number>();
  for (const el of site.elements) {
    if (el.type !== 'wallJack') continue;
    if (excludeElementId && el.id === excludeElementId) continue;
    const rawNum = el.pointNumber || parseNetworkPointNumberFromCode(el.pointCode || el.name);
    if (rawNum) {
      const m = /^(\d+)/.exec(normalizeAsciiDigits(rawNum));
      if (m) used.add(parseInt(m[1], 10));
    }
  }
  let candidate = 1;
  while (used.has(candidate) && candidate < 9999) {
    candidate += 1;
  }
  return String(candidate).padStart(2, '0');
}

export interface DuplicatePointCodeMatch {
  siteId: string;
  siteName: string;
  buildingName: string;
  elementId: string;
  elementName: string;
}

/**
 * Checks whether any other wallJack across the facility already carries the same code (case-insensitive).
 */
export function findDuplicatePointCodes(
  sites: readonly SiteFloorPlan[],
  subFacilities: readonly SubFacility[],
  candidateCode: string,
  excludeElementId?: string | null
): DuplicatePointCodeMatch[] {
  const target = normalizeAsciiDigits(candidateCode || '')
    .trim()
    .toUpperCase();
  if (!target) return [];
  const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
  const matches: DuplicatePointCodeMatch[] = [];

  for (const site of sites) {
    for (const el of site.elements) {
      if (el.type !== 'wallJack') continue;
      if (excludeElementId && el.id === excludeElementId) continue;
      const code = normalizeAsciiDigits(el.pointCode || el.name || '')
        .trim()
        .toUpperCase();
      if (code === target) {
        const sub = site.subFacilityId ? subById.get(site.subFacilityId) : undefined;
        matches.push({
          siteId: site.id,
          siteName: site.name,
          buildingName: sub?.name ?? 'المبنى الرئيسي',
          elementId: el.id,
          elementName: el.name,
        });
      }
    }
  }
  return matches;
}

/**
 * Resolves a human-readable full architectural & physical location summary for a network point.
 */
export function resolveNetworkPointLocationSummary(params: {
  subFacility?: Pick<SubFacility, 'name' | 'code'> | null;
  floor?: Pick<SiteFloorPlan, 'name' | 'siteCode' | 'floorNumber'> | null;
  room?: Pick<FloorRoom, 'name'> | null;
  desk?: Pick<EmployeeDesk, 'name'> | null;
  pointLocation?: string | null;
}): string {
  const parts = [
    params.subFacility ? `${params.subFacility.name} (${params.subFacility.code})` : '',
    params.floor ? params.floor.name : '',
    params.room ? params.room.name : '',
    params.desk ? params.desk.name : '',
    (params.pointLocation || '').trim(),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' • ') : 'موقع غير محدد';
}

/**
 * Resolves the rack code most relevant to a network point (via connected switch -> host rack, or first rack on the floor).
 */
export function resolvePointRackCode(
  floor: SiteFloorPlan | undefined | null,
  allSites: readonly SiteFloorPlan[],
  connectedSwitchId?: string | null
): string {
  if (!floor) return 'R1';
  const siblingSites = floor.subFacilityId
    ? allSites.filter((s) => s.subFacilityId === floor.subFacilityId)
    : [floor];
  const allBuildingEls = siblingSites.flatMap((s) => s.elements);

  if (connectedSwitchId) {
    const sw = allBuildingEls.find((e) => e.id === connectedSwitchId);
    if (sw?.rackId) {
      const rack = allBuildingEls.find((e) => e.id === sw.rackId && e.type === 'rack');
      if (rack?.rackCode) return rack.rackCode;
    }
  }
  const floorRack = floor.elements.find((e) => e.type === 'rack' && e.rackCode);
  if (floorRack?.rackCode) return floorRack.rackCode;
  const bldRack = allBuildingEls.find((e) => e.type === 'rack' && e.rackCode);
  return bldRack?.rackCode || 'R1';
}

/**
 * Derives a compact architectural floor badge (e.g. "GF", "F1", "B1") for detailed point coding.
 */
export function getFloorCodeToken(floor: SiteFloorPlan | undefined | null): string {
  if (!floor) return 'GF';
  return getFloorShortBadge(floor);
}

/**
 * Computes clean non-overlapping coordinates for placing a new wallJack on a floorplan
 * (inside a room wall perimeter, near a selected desk, or cleanly centered on the floor).
 */
export function computeNewWallJackCoordinatesInFloor(
  floor: SiteFloorPlan,
  roomId?: string | null,
  deskId?: string | null
): Point {
  const desk = deskId ? (floor.desks ?? []).find((d) => d.id === deskId) : undefined;
  const room = roomId
    ? floor.rooms.find((r) => r.id === roomId)
    : desk?.roomId
    ? floor.rooms.find((r) => r.id === desk.roomId)
    : undefined;

  const existingJacks = floor.elements.filter((e) => e.type === 'wallJack');

  if (room) {
    const roomJacks = existingJacks.filter(
      (j) =>
        j.roomId === room.id ||
        (j.x >= room.x - 4 &&
          j.x <= room.x + room.width + 4 &&
          j.y >= room.y - 4 &&
          j.y <= room.y + room.height + 4)
    );
    const placements = computeRoomWallOutletPositions(
      room,
      Math.max(1, roomJacks.length + 1),
      floor.pixelsPerMeter || 25
    );
    // Pick the first wall outlet position that does not overlap an existing jack
    for (const candidate of placements) {
      const collides = roomJacks.some((j) => Math.hypot(j.x - candidate.x, j.y - candidate.y) < 20);
      if (!collides) {
        return { x: candidate.x, y: candidate.y };
      }
    }
    if (placements.length > 0) {
      const last = placements[placements.length - 1];
      return { x: last.x, y: last.y };
    }
    return {
      x: Math.round(room.x + Math.min(24, room.width / 3)),
      y: Math.round(room.y + Math.min(24, room.height / 3)),
    };
  }

  if (desk) {
    return {
      x: Math.round(desk.x + desk.width / 2),
      y: Math.round(desk.y + desk.height + 16),
    };
  }

  if (floor.buildingFootprint) {
    const fp = floor.buildingFootprint;
    const offset = (existingJacks.length % 10) * 32;
    return {
      x: Math.round(fp.x + 60 + offset),
      y: Math.round(fp.y + 60 + Math.floor(existingJacks.length / 10) * 32),
    };
  }

  const offset = (existingJacks.length % 10) * 34;
  return {
    x: 420 + offset,
    y: 280 + Math.floor(existingJacks.length / 10) * 34,
  };
}

/**
 * Formats a printable / copyable identification faceplate label text for a network point.
 */
export function buildNetworkPointLabelCardText(params: {
  pointNumber: string;
  pointCode: string;
  locationSummary: string;
  patchPanelPort?: string;
  switchName?: string;
  switchPort?: string;
  vlanId?: string;
  ipAddress?: string;
  testStatus?: NetworkPointTestStatus;
}): string {
  const lines = [
    `الترميز: ${params.pointCode}`,
    `رقم النقطة: #${normalizePointNumber(params.pointNumber)}`,
    `الموقع: ${params.locationSummary}`,
  ];
  if (params.patchPanelPort) lines.push(`لوحة التوصيل (Patch Panel): ${params.patchPanelPort}`);
  if (params.switchName || params.switchPort) {
    lines.push(
      `السويتش / المنفذ: ${[params.switchName, params.switchPort].filter(Boolean).join(' • ')}`
    );
  }
  if (params.vlanId) lines.push(`الشبكة الافتراضية (VLAN): ${params.vlanId}`);
  if (params.ipAddress) lines.push(`عنوان IP: ${params.ipAddress}`);
  if (params.testStatus) {
    lines.push(`حالة الاختبار: ${NETWORK_POINT_TEST_STATUS_LABELS[params.testStatus]}`);
  }
  return lines.join('\n');
}

/**
 * Formats a concise badge for an existing wallJack element's identity & test state.
 */
export function getWallJackIdentitySummary(el: Pick<NetworkElement, 'name' | 'pointNumber' | 'pointCode' | 'pointLocation' | 'patchPanelPort' | 'switchPort' | 'pointTest'>): {
  pointNumber: string;
  pointCode: string;
  testStatus: NetworkPointTestStatus;
  testStatusLabel: string;
} {
  const pointCode = (el.pointCode || el.name || '').trim() || 'P01';
  const pointNumber =
    el.pointNumber || parseNetworkPointNumberFromCode(pointCode) || '01';
  const testStatus: NetworkPointTestStatus = el.pointTest?.status ?? 'untested';
  return {
    pointNumber,
    pointCode,
    testStatus,
    testStatusLabel: NETWORK_POINT_TEST_STATUS_LABELS[testStatus],
  };
}
