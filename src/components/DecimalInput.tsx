import React, { useEffect, useState } from 'react';
import { formatDecimal, parseLocaleNumber } from '../utils/numberFormat';

interface DecimalInputProps {
  value: number;
  onChangeValue: (next: number) => void;
  min?: number;
  max?: number;
  decimals?: number;
  className?: string;
  placeholder?: string;
  id?: string;
}

/**
 * Locale-friendly numeric input accepting standard ASCII digits/dots as well as
 * Arabic-Indic digits (٠-٩) and comma decimal separators (3,5 / ٣٫٥).
 * Keeps user typing uninterrupted while focused and commits clean decimal numbers.
 */
export const DecimalInput: React.FC<DecimalInputProps> = ({
  value,
  onChangeValue,
  min,
  max,
  decimals = 1,
  className,
  placeholder,
  id,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatDecimal(value, decimals, { grouping: false, trimTrailingZeros: true }));

  useEffect(() => {
    if (!focused) {
      setDraft(formatDecimal(value, decimals, { grouping: false, trimTrailingZeros: true }));
    }
  }, [value, decimals, focused]);

  const clampValue = (n: number): number => {
    let next = n;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      dir="ltr"
      value={draft}
      placeholder={placeholder}
      onFocus={() => {
        setFocused(true);
        setDraft(formatDecimal(value, decimals, { grouping: false, trimTrailingZeros: true }));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = parseLocaleNumber(raw);
        if (Number.isFinite(parsed)) {
          if (min === undefined || parsed >= min) {
            onChangeValue(clampValue(parsed));
          }
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.target as HTMLInputElement).blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseLocaleNumber(draft);
        if (Number.isFinite(parsed)) {
          const clamped = clampValue(parsed);
          onChangeValue(clamped);
          setDraft(formatDecimal(clamped, decimals, { grouping: false, trimTrailingZeros: true }));
        } else {
          setDraft(formatDecimal(value, decimals, { grouping: false, trimTrailingZeros: true }));
        }
      }}
      className={className}
    />
  );
};
