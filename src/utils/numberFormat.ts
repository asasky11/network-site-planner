/**
 * Locale-aware number parsing and clean decimal engineering formatting utilities.
 * Ensures Arabic-Indic numerals, comma decimal separators, thousands separators,
 * and floating-point precision remain accurate and consistent across the planner.
 */

const ARABIC_INDIC_MAP: Record<string, string> = {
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

/**
 * Normalizes localized numeric strings (Arabic-Indic digits, Arabic decimal/thousands marks,
 * European decimal commas) into standard ASCII decimal notation ready for Number.parseFloat.
 */
export function normalizeNumericInput(raw: string | number): string {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : '';
  }
  let normalized = '';
  for (const ch of raw.trim()) {
    if (ARABIC_INDIC_MAP[ch] !== undefined) {
      normalized += ARABIC_INDIC_MAP[ch];
    } else if (ch === '٫') {
      normalized += '.';
    } else if (ch === '٬') {
      // Arabic thousands separator -> strip
    } else if (ch === '−' || ch === '–') {
      normalized += '-';
    } else if (!/\s/.test(ch)) {
      normalized += ch;
    }
  }

  if (normalized.includes(',') && normalized.includes('.')) {
    // Mixed separators: commas are thousands groupings (e.g. "1,250.5")
    normalized = normalized.replace(/,/g, '');
  } else if (normalized.includes(',')) {
    // Only comma present: treat ",\d{3}$" with multiple groups as thousands, otherwise decimal comma ("3,5" -> "3.5")
    if (/^-?\d{1,3}(,\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/,/g, '');
    } else {
      normalized = normalized.replace(/,/g, '.');
    }
  }

  return normalized;
}

/**
 * Parses ASCII or localized numeric input into a finite JavaScript number (or NaN).
 */
export function parseLocaleNumber(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : NaN;
  }
  const clean = normalizeNumericInput(raw);
  if (!clean) return NaN;
  const parsed = Number.parseFloat(clean);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Rounds a number cleanly to a fixed number of decimal places without binary drift.
 */
export function roundDecimal(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Formats an engineering value in ASCII digits with fixed decimals and thousands separators.
 */
export function formatDecimal(
  value: number,
  decimals = 1,
  options?: { grouping?: boolean; trimTrailingZeros?: boolean }
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = roundDecimal(safe, decimals);
  const grouping = options?.grouping ?? true;
  const trim = options?.trimTrailingZeros ?? false;
  return new Intl.NumberFormat('en-US', {
    useGrouping: grouping,
    minimumFractionDigits: trim ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
}

/**
 * Formats a metric length cleanly with ASCII digits, decimals, and unit suffix (e.g. "1,250.5m").
 */
export function formatMetersLabel(value: number, decimals = 1, unit = 'm'): string {
  return `${formatDecimal(value, decimals)}${unit}`;
}
