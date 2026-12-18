import { SubFacility } from '../types/network';

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function normalizeDigits(raw: string): string {
  let out = '';
  for (const ch of raw) {
    const idx1 = ARABIC_INDIC_DIGITS.indexOf(ch);
    if (idx1 >= 0) {
      out += String(idx1);
      continue;
    }
    const idx2 = EASTERN_ARABIC_DIGITS.indexOf(ch);
    if (idx2 >= 0) {
      out += String(idx2);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Parses a building code such as `B1`, `b3`, `BLD-02`, or `2` into its prefix and 1-based sequence number.
 */
export function parseBuildingSequenceCode(code?: string | null): {
  prefix: string;
  seqNumber: number | null;
} {
  const cleaned = normalizeDigits((code ?? '').trim()).toUpperCase();
  if (!cleaned) {
    return { prefix: 'B', seqNumber: null };
  }
  // Bare integer like "2" -> sequence 2 with default "B" prefix
  if (/^\d+$/.test(cleaned)) {
    const num = Number.parseInt(cleaned, 10);
    return { prefix: 'B', seqNumber: num > 0 ? num : null };
  }
  // Prefix + trailing number like "B2", "HQ3", "BLD-04"
  const match = cleaned.match(/^([A-Z_-]+?)(\d+)$/);
  if (match) {
    const num = Number.parseInt(match[2], 10);
    return {
      prefix: match[1] || 'B',
      seqNumber: num > 0 ? num : null,
    };
  }
  return { prefix: cleaned, seqNumber: null };
}

/**
 * Formats a sequential building code for 1-based slot `seq1Based` (e.g., `B1`, `B2`, `B3`),
 * preserving an alpha prefix if the building already uses a numbered prefix (like `A1`, `M2`).
 */
export function formatSequentialBuildingCode(
  currentCode: string | undefined,
  seq1Based: number,
  forceSequential = true
): string {
  const parsed = parseBuildingSequenceCode(currentCode);
  if (parsed.seqNumber !== null) {
    return `${parsed.prefix}${seq1Based}`;
  }
  if (forceSequential) {
    return `B${seq1Based}`;
  }
  const clean = (currentCode ?? '').trim().toUpperCase();
  return clean || `B${seq1Based}`;
}

/**
 * Moves the item at `fromIndex` to 1-based position `targetSeq1Based` and shifts the rest
 * sequentially so all buildings follow a clean `B1 - B2 - B3 ...` sequence with zero duplicates.
 */
export function reorderBuildingsBySequenceNumber<T extends { code: string }>(
  items: readonly T[],
  fromIndex: number,
  targetSeq1Based: number,
  syncSequentialCodes = true
): T[] {
  if (items.length <= 1 || fromIndex < 0 || fromIndex >= items.length) {
    return [...items];
  }
  const toIndex = Math.max(0, Math.min(items.length - 1, Math.round(targetSeq1Based) - 1));
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);

  if (!syncSequentialCodes) {
    return next;
  }
  return next.map((item, idx) => ({
    ...item,
    code: formatSequentialBuildingCode(item.code, idx + 1, true),
  }));
}

/**
 * When a user types a new numbered code (e.g. changes `B3` -> `B1` or `2`) on item `editedIndex`,
 * automatically moves that building into the matching 1-based slot and updates the sequence `B1..BN`.
 */
export function applyEditedCodeSequenceReorder<T extends { code: string }>(
  items: readonly T[],
  editedIndex: number,
  rawCodeInput: string
): { items: T[]; movedToIndex: number; didReorder: boolean } {
  if (editedIndex < 0 || editedIndex >= items.length) {
    return { items: [...items], movedToIndex: editedIndex, didReorder: false };
  }
  const parsed = parseBuildingSequenceCode(rawCodeInput);
  const cleanCode = normalizeDigits(rawCodeInput.trim()).toUpperCase();

  // If the code has no sequence number (e.g. custom text "HQ"), just update its code in place
  if (parsed.seqNumber === null) {
    const updated = items.map((item, i) =>
      i === editedIndex ? { ...item, code: cleanCode || item.code } : item
    );
    return { items: updated, movedToIndex: editedIndex, didReorder: false };
  }

  const targetIndex = Math.max(0, Math.min(items.length - 1, parsed.seqNumber - 1));
  const withPrefix = items.map((item, i) =>
    i === editedIndex
      ? { ...item, code: `${parsed.prefix}${parsed.seqNumber}` }
      : item
  );
  const reordered = reorderBuildingsBySequenceNumber(withPrefix, editedIndex, targetIndex + 1, true);
  return {
    items: reordered,
    movedToIndex: targetIndex,
    didReorder: targetIndex !== editedIndex,
  };
}

export interface BuildingSlotCoordinates {
  mapX?: number;
  mapY?: number;
  campusX?: number;
  campusY?: number;
}

/**
 * Transfers physical campus / map slot positions from `prevOrderedSubs` to `nextOrderedSubs`
 * whenever existing buildings change sequence order, so moving `B3 -> B1` automatically moves that
 * building into slot #1's physical location and shifts the other buildings along the sequence!
 */
export function syncSubFacilitiesSlotPositions(
  prevOrderedSubs: readonly SubFacility[],
  nextOrderedSubs: readonly SubFacility[],
  fallbackSlotsById?: ReadonlyMap<string, BuildingSlotCoordinates>
): SubFacility[] {
  const prevById = new Map(prevOrderedSubs.map((sf) => [sf.id, sf]));
  const prevExisting = prevOrderedSubs.filter((sf) => nextOrderedSubs.some((n) => n.id === sf.id));
  const nextExistingIds = nextOrderedSubs.filter((sf) => prevById.has(sf.id)).map((sf) => sf.id);

  const orderChanged =
    prevExisting.length >= 2 &&
    prevExisting.some((sf, idx) => sf.id !== nextExistingIds[idx]);

  if (!orderChanged) {
    return [...nextOrderedSubs];
  }

  // Capture the physical coordinates of each original ordered slot (0..k-1)
  const orderedSlots: BuildingSlotCoordinates[] = prevExisting.map((sf) => {
    const fb = fallbackSlotsById?.get(sf.id);
    return {
      mapX: sf.mapX ?? fb?.mapX,
      mapY: sf.mapY ?? fb?.mapY,
      campusX: sf.campusX ?? fb?.campusX,
      campusY: sf.campusY ?? fb?.campusY,
    };
  });

  let slotCursor = 0;
  return nextOrderedSubs.map((sf) => {
    if (!prevById.has(sf.id)) {
      return sf;
    }
    const slot = orderedSlots[slotCursor];
    slotCursor += 1;
    if (!slot) return sf;
    return {
      ...sf,
      ...(slot.mapX !== undefined ? { mapX: slot.mapX } : {}),
      ...(slot.mapY !== undefined ? { mapY: slot.mapY } : {}),
      ...(slot.campusX !== undefined ? { campusX: slot.campusX } : {}),
      ...(slot.campusY !== undefined ? { campusY: slot.campusY } : {}),
    };
  });
}
