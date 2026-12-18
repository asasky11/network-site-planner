/**
 * Architectural floor classification & vertical ordering utilities.
 *
 * Canonical building order (bottom-to-top, first-to-last in the floor plan):
 *   Basements (B3 < B2 < B1) -> Ground Floor (GF) -> Mezzanine (MZ) ->
 *   Upper Floors (F1 < F2 < F3 ...) -> Custom/Unclassified -> Annex (ANX) -> Roof (RF)
 */

export type ArchitecturalFloorCategory =
  | 'basement'
  | 'ground'
  | 'mezzanine'
  | 'upper'
  | 'annex'
  | 'roof'
  | 'custom';

export interface ArchitecturalFloorInfo {
  category: ArchitecturalFloorCategory;
  /**
   * Canonical architectural rank used for sorting:
   * - Basements: -3 (B3), -2 (B2), -1 (B1)
   * - Ground floor (GF): 0
   * - Mezzanine (MZ): 0.5
   * - Upper stories: 1, 2, 3, ...
   * - Annex / Penthouse: 1000
   * - Roof: 1001
   * - Unrecognized/custom name: null
   */
  rank: number | null;
  /** Concise architectural badge code (e.g. B2, B1, GF, MZ, F1, F2, ANX, RF) */
  shortBadge: string | null;
}

export interface FloorQuickPreset {
  name: string;
  codeSuffix: string;
  badge: string;
  category: ArchitecturalFloorCategory;
}

export const FLOOR_QUICK_PRESETS: readonly FloorQuickPreset[] = [
  { name: 'البدروم الثاني', codeSuffix: 'B2', badge: 'B2', category: 'basement' },
  { name: 'البدروم', codeSuffix: 'B1', badge: 'B1', category: 'basement' },
  { name: 'الدور الأرضي', codeSuffix: 'GF', badge: 'GF', category: 'ground' },
  { name: 'الميزانين', codeSuffix: 'MZ', badge: 'MZ', category: 'mezzanine' },
  { name: 'الدور الأول', codeSuffix: 'F1', badge: 'F1', category: 'upper' },
  { name: 'الدور الثاني', codeSuffix: 'F2', badge: 'F2', category: 'upper' },
  { name: 'الدور الثالث', codeSuffix: 'F3', badge: 'F3', category: 'upper' },
  { name: 'الدور الرابع', codeSuffix: 'F4', badge: 'F4', category: 'upper' },
  { name: 'الملحق العلوي', codeSuffix: 'ANX', badge: 'ANX', category: 'annex' },
  { name: 'السطح', codeSuffix: 'RF', badge: 'RF', category: 'roof' },
];

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Normalizes Arabic-Indic digits, Alef/Ta-Marbuta/Ya variants, and strips diacritics. */
export function normalizeFloorText(raw: string): string {
  let out = raw.replace(/[\u064B-\u065F\u0670]/g, '');
  out = out.replace(/[٠-٩]/g, (ch) => String(ARABIC_INDIC_DIGITS.indexOf(ch)));
  out = out.replace(/[۰-۹]/g, (ch) => String(EASTERN_ARABIC_DIGITS.indexOf(ch)));
  out = out
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

const ARABIC_COMPOUND_ORDINALS: ReadonlyArray<[RegExp, number]> = [
  [/(?:ال)?حادي\s*عشر/, 11],
  [/(?:ال)?ثاني\s*عشر/, 12],
  [/(?:ال)?ثالث\s*عشر/, 13],
  [/(?:ال)?رابع\s*عشر/, 14],
  [/(?:ال)?خامس\s*عشر/, 15],
  [/(?:ال)?سادس\s*عشر/, 16],
  [/(?:ال)?سابع\s*عشر/, 17],
  [/(?:ال)?ثامن\s*عشر/, 18],
  [/(?:ال)?تاسع\s*عشر/, 19],
  [/(?:ال)?عشر(?:ون|ين)/, 20],
];

const ARABIC_SINGLE_ORDINALS: ReadonlyArray<[RegExp, number]> = [
  [/(?:^|\s)(?:ال)?اول(?:\s|$)/, 1],
  [/(?:^|\s)(?:ال)?ثاني(?:\s|$)/, 2],
  [/(?:^|\s)(?:ال)?ثالث(?:\s|$)/, 3],
  [/(?:^|\s)(?:ال)?رابع(?:\s|$)/, 4],
  [/(?:^|\s)(?:ال)?خامس(?:\s|$)/, 5],
  [/(?:^|\s)(?:ال)?سادس(?:\s|$)/, 6],
  [/(?:^|\s)(?:ال)?سابع(?:\s|$)/, 7],
  [/(?:^|\s)(?:ال)?ثامن(?:\s|$)/, 8],
  [/(?:^|\s)(?:ال)?تاسع(?:\s|$)/, 9],
  [/(?:^|\s)(?:ال)?عاشر(?:\s|$)/, 10],
];

function extractOrdinalOrNumber(normalized: string): number | null {
  for (const [rx, val] of ARABIC_COMPOUND_ORDINALS) {
    if (rx.test(normalized)) return val;
  }
  for (const [rx, val] of ARABIC_SINGLE_ORDINALS) {
    if (rx.test(normalized)) return val;
  }
  const numMatch = normalized.match(/\b(\d{1,2})\b/);
  if (numMatch) {
    const parsed = Number(numMatch[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * Extracts the floor portion of a siteCode (e.g. `B1-GF` -> `GF`, `B2-F1` -> `F1`, `B1-B1` -> `B1`).
 * Never confuses a building prefix like `B1-` in `B1-GF` with a basement floor.
 */
export function extractSiteCodeFloorSuffix(siteCode?: string): string {
  const clean = normalizeFloorText(siteCode || '').toUpperCase();
  if (!clean) return '';
  const parts = clean.split(/[-/_:\s]+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : '';
}

function classifyFromCodeToken(token: string): ArchitecturalFloorInfo | null {
  if (!token) return null;
  const upper = token.toUpperCase();

  // Basement tokens: B, B1, B2, BM, BM1, BS, BS1, UG, UG1, BASEMENT, L-1, -1
  if (/^(?:BASEMENT|CELLAR|LGF|SUB)$/.test(upper)) {
    return { category: 'basement', rank: -1, shortBadge: 'B1' };
  }
  const bMatch = upper.match(/^(?:B|BM|BS|UG|L-)(\d*)$/);
  if (bMatch) {
    const depth = bMatch[1] ? Math.max(1, Number(bMatch[1])) : 1;
    return { category: 'basement', rank: -depth, shortBadge: `B${depth}` };
  }
  const negMatch = upper.match(/^-(\d+)$/);
  if (negMatch) {
    const depth = Math.max(1, Number(negMatch[1]));
    return { category: 'basement', rank: -depth, shortBadge: `B${depth}` };
  }

  // Ground floor tokens: GF, G, G0, F0, 0F, FL0, L0, GROUND, 0
  if (/^(?:GF|G|G0|F0|0F|FL0|L0|GROUND|0)$/.test(upper)) {
    return { category: 'ground', rank: 0, shortBadge: 'GF' };
  }

  // Mezzanine tokens: MZ, MEZ, MEZZ, MEZZANINE, M, M1
  if (/^(?:MZ|MEZ|MEZZ|MEZZANINE|M|M1)$/.test(upper)) {
    return { category: 'mezzanine', rank: 0.5, shortBadge: 'MZ' };
  }

  // Annex / Penthouse tokens
  if (/^(?:ANX|ANNEX|PH|PENTHOUSE)$/.test(upper)) {
    return { category: 'annex', rank: 1000, shortBadge: 'ANX' };
  }

  // Roof tokens
  if (/^(?:RF|ROOF|ROOFTOP)$/.test(upper)) {
    return { category: 'roof', rank: 1001, shortBadge: 'RF' };
  }

  // Upper floor tokens: F1, 1F, FL1, L1, 1ST, 2ND, 3RD, 4TH
  const upperPrefix = upper.match(/^(?:F|FL|L)(\d{1,2})$/);
  if (upperPrefix) {
    const level = Number(upperPrefix[1]);
    if (level === 0) return { category: 'ground', rank: 0, shortBadge: 'GF' };
    return { category: 'upper', rank: level, shortBadge: `F${level}` };
  }
  const upperSuffix = upper.match(/^(\d{1,2})(?:F|ST|ND|RD|TH)$/);
  if (upperSuffix) {
    const level = Number(upperSuffix[1]);
    if (level === 0) return { category: 'ground', rank: 0, shortBadge: 'GF' };
    return { category: 'upper', rank: level, shortBadge: `F${level}` };
  }

  return null;
}

/**
 * Classifies a floor's architectural position from its Arabic/English name and siteCode.
 * Name takes precedence over siteCode so renamed floors (e.g. renaming a floor to "الدور الأول"
 * even if its old code was "B1-GF") sort accurately by their actual architectural identity.
 */
export function classifyArchitecturalFloor(
  name: string,
  siteCode?: string
): ArchitecturalFloorInfo {
  const norm = normalizeFloorText(name || '');
  const upper = norm.toUpperCase();

  if (norm) {
    // 1. Basement / القبو / البدروم / السرداب / تحت الأرض / التسوية / الدور السفلي
    const isArabicBasement =
      /(?:بدروم|قبو|سرداب|تسويه|تحت\s*الارض|ارضي\s*سفلي|دور\s*سفلي|طابق\s*سفلي|مواقف\s*سفليه|جراج\s*سفلي)/.test(
        norm
      );
    const isEnglishBasement =
      /\b(?:BASEMENT|SUB[\s-]?BASEMENT|UNDERGROUND|CELLAR|LOWER\s*GROUND|LGF)\b/.test(upper) ||
      /^(?:B|BM|BS|UG)\d*$/.test(upper);
    if (isArabicBasement || isEnglishBasement) {
      const depth = extractOrdinalOrNumber(norm);
      const safeDepth = depth && depth > 0 ? depth : 1;
      return {
        category: 'basement',
        rank: -safeDepth,
        shortBadge: `B${safeDepth}`,
      };
    }

    // 2. Mezzanine / الميزانين
    if (/(?:ميزانين|الميزان|نصف\s*دور)/.test(norm) || /\b(?:MEZZANINE|MEZZ|MEZ|MZ)\b/.test(upper)) {
      return { category: 'mezzanine', rank: 0.5, shortBadge: 'MZ' };
    }

    // 3. Ground floor / الدور الأرضي / GF
    if (
      /(?:^|\s)(?:ال)?ارضي(?:\s|$)/.test(norm) ||
      /\b(?:GROUND(?:\s*FLOOR)?|GF|G0|F0|0F)\b/.test(upper)
    ) {
      return { category: 'ground', rank: 0, shortBadge: 'GF' };
    }

    // 4. Annex / Penthouse / الملحق (check before generic numbers so "ملحق 1" stays above upper floors)
    if (/(?:ملحق|بنتهاوس)/.test(norm) || /\b(?:ANNEX|ANX|PENTHOUSE)\b/.test(upper)) {
      return { category: 'annex', rank: 1000, shortBadge: 'ANX' };
    }

    // 5. Roof / السطح / الروف
    if (/(?:^|\s)(?:ال)?سطح(?:\s|$)|(?:^|\s)(?:ال)?روف(?:\s|$)/.test(norm) || /\b(?:ROOF|ROOFTOP|RF)\b/.test(upper)) {
      return { category: 'roof', rank: 1001, shortBadge: 'RF' };
    }

    // 6. Upper floors (Arabic ordinals or numeric floor designations)
    const arFloorNum = norm.match(/(?:الدور|الطابق|دور|طابق)\s*(?:رقم\s*)?(\d{1,2})\b/);
    if (arFloorNum) {
      const level = Number(arFloorNum[1]);
      if (level === 0) return { category: 'ground', rank: 0, shortBadge: 'GF' };
      return { category: 'upper', rank: level, shortBadge: `F${level}` };
    }

    const enFloorNum =
      upper.match(/\b(?:FLOOR|LEVEL|FL|F|L)\s*(\d{1,2})\b/) ||
      upper.match(/\b(\d{1,2})(?:ST|ND|RD|TH|F)\b/);
    if (enFloorNum) {
      const level = Number(enFloorNum[1]);
      if (level === 0) return { category: 'ground', rank: 0, shortBadge: 'GF' };
      return { category: 'upper', rank: level, shortBadge: `F${level}` };
    }

    const ordinal = extractOrdinalOrNumber(norm);
    if (ordinal !== null && ordinal > 0) {
      // Only treat bare ordinals/numbers as upper floors if the text mentions floor/story
      // or consists of a pure ordinal (e.g. "الأول", "الدور الأول", "الطابق الثالث").
      const hasFloorNoun = /(?:دور|طابق|الدور|الطابق)/.test(norm);
      const isPureOrdinal =
        /^(?:ال)?(?:اول|ثاني|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر|حادي\s*عشر|ثاني\s*عشر|\d{1,2})$/.test(
          norm
        );
      if (hasFloorNoun || isPureOrdinal) {
        return { category: 'upper', rank: ordinal, shortBadge: `F${ordinal}` };
      }
    }

    // Single-token English code entered as the floor name itself (e.g., "GF", "F1", "B1")
    const directNameToken = classifyFromCodeToken(upper);
    if (directNameToken) return directNameToken;
  }

  // Fallback to the floor suffix of siteCode (ignoring building prefix before '-')
  const codeSuffix = extractSiteCodeFloorSuffix(siteCode);
  const fromCode = classifyFromCodeToken(codeSuffix);
  if (fromCode) return fromCode;

  return { category: 'custom', rank: null, shortBadge: null };
}

/**
 * Returns a concise architectural badge for UI display (e.g. `B1`, `GF`, `MZ`, `F1`, `F2`, `RF`)
 * or falls back to `#floorNumber` for custom-named floors.
 */
export function getFloorShortBadge(
  floor: { name: string; siteCode?: string; floorNumber?: number },
  fallbackIndex = 0
): string {
  const info = classifyArchitecturalFloor(floor.name, floor.siteCode);
  if (info.shortBadge) return info.shortBadge;
  return `#${floor.floorNumber ?? fallbackIndex + 1}`;
}

/**
 * Suggests an appropriate floor code suffix (e.g. `B1`, `GF`, `MZ`, `F1`, `F2`, `RF`)
 * from a user-entered floor name.
 */
export function suggestFloorCodeSuffix(name: string, existingFloorsCount = 0): string {
  const info = classifyArchitecturalFloor(name);
  if (info.shortBadge) return info.shortBadge;
  return existingFloorsCount === 0 ? 'GF' : `F${existingFloorsCount}`;
}

/**
 * Sorts a building's floors into canonical architectural bottom-to-top order:
 *   Basement(s) (B2, B1) -> Ground Floor (GF) -> Mezzanine (MZ) ->
 *   Upper Floors (F1, F2, F3...) -> Custom floors (in original order) -> Annex -> Roof.
 *
 * Stable for equal ranks (preserves prior floorNumber / array order).
 */
export function sortFloorsArchitecturally<
  T extends { id: string; name: string; siteCode?: string; floorNumber?: number }
>(floors: readonly T[]): T[] {
  if (floors.length <= 1) return [...floors];

  const decorated = floors.map((floor, idx) => {
    const info = classifyArchitecturalFloor(floor.name, floor.siteCode);
    // Place unclassified custom floors neatly between upper stories and annex/roof
    // while preserving their exact prior order relative to each other.
    const effectiveRank = info.rank !== null ? info.rank : 500 + idx * 0.001;
    return {
      floor,
      idx,
      effectiveRank,
      priorNum: floor.floorNumber ?? idx + 1,
    };
  });

  decorated.sort((a, b) => {
    if (a.effectiveRank !== b.effectiveRank) {
      return a.effectiveRank - b.effectiveRank;
    }
    if (a.priorNum !== b.priorNum) {
      return a.priorNum - b.priorNum;
    }
    return a.idx - b.idx;
  });

  return decorated.map((d) => d.floor);
}

/**
 * Checks whether any floor in the building is a basement level.
 */
export function buildingHasBasementFloor(
  floors: ReadonlyArray<{ name: string; siteCode?: string }>
): boolean {
  return floors.some((fl) => classifyArchitecturalFloor(fl.name, fl.siteCode).category === 'basement');
}
