import {
  IpRangeInput,
  NetworkInterfaceStatus,
  RangeOverlapEntry,
} from '../types/network';
import { normalizeNumericInput } from './numberFormat';

export interface ParsedIpInterval {
  index: number;
  label: string;
  fromIp: string;
  toIp: string;
  fromInt: number;
  toInt: number;
  count: number;
}

export interface ClientOverlapPreview {
  validIntervals: ParsedIpInterval[];
  invalidErrors: string[];
  totalIpsRaw: number;
  uniqueIpsCount: number;
  overlappingIpsCount: number;
  firstIp: string | null;
  lastIp: string | null;
  spanGapIpsCount: number;
  overlaps: RangeOverlapEntry[];
}

export function ipToIntClient(raw: string): number | null {
  const clean = normalizeNumericInput(raw || '');
  const parts = clean.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return ((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0;
}

export function intToIpClient(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function cidrToIntervalClient(cidr: string): {
  cidr: string;
  networkInt: number;
  broadcastInt: number;
  hostFromInt: number;
  hostToInt: number;
} | null {
  const clean = normalizeNumericInput(cidr || '');
  const slashIdx = clean.indexOf('/');
  if (slashIdx <= 0) return null;
  const ipStr = clean.slice(0, slashIdx).trim();
  const prefix = Number(clean.slice(slashIdx + 1).trim());
  if (!Number.isInteger(prefix) || prefix < 8 || prefix > 32) return null;
  const ipInt = ipToIntClient(ipStr);
  if (ipInt === null) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const networkInt = (ipInt & mask) >>> 0;
  const broadcastInt = (networkInt | (~mask >>> 0)) >>> 0;
  const hostFromInt = prefix <= 30 ? networkInt + 1 : networkInt;
  const hostToInt = prefix <= 30 ? broadcastInt - 1 : broadcastInt;
  return {
    cidr: `${intToIpClient(networkInt)}/${prefix}`,
    networkInt,
    broadcastInt,
    hostFromInt,
    hostToInt,
  };
}

/**
 * Parses a manual IP range supporting:
 * - `fromIp` + `toIp`
 * - CIDR notation in `fromIp` (e.g. `192.168.10.0/24`)
 * - Inline range in `fromIp` (`177.12.3.1-177.12.3.50` or `177.12.3.1-50`)
 * - Shorthand last octet in `toIp` (`50` paired with `177.12.3.1`)
 */
export function parseRangeEntryClient(
  entry: IpRangeInput,
  index = 0
): ParsedIpInterval | { error: string } {
  const rawFrom = normalizeNumericInput(entry.fromIp || '');
  const rawTo = normalizeNumericInput(entry.toIp || '');
  if (!rawFrom) {
    return { error: `النطاق #${index + 1}: يرجى إدخال عنوان IP أو CIDR البداية` };
  }

  let fromInt: number | null = null;
  let toInt: number | null = null;

  if (rawFrom.includes('/')) {
    const c = cidrToIntervalClient(rawFrom);
    if (!c) {
      return { error: `النطاق #${index + 1}: صيغة CIDR غير صالحة (${rawFrom})` };
    }
    fromInt = c.hostFromInt;
    toInt = rawTo ? ipToIntClient(rawTo) ?? c.hostToInt : c.hostToInt;
  } else if (rawFrom.includes('-') && !rawTo) {
    const [left, right] = rawFrom.split('-', 2).map((s) => s.trim());
    fromInt = ipToIntClient(left);
    if (fromInt !== null && /^\d{1,3}$/.test(right)) {
      const oct = Number(right);
      if (oct >= 0 && oct <= 255) {
        toInt = ((fromInt & 0xffffff00) | oct) >>> 0;
      }
    } else {
      toInt = ipToIntClient(right);
    }
  } else {
    fromInt = ipToIntClient(rawFrom);
    if (fromInt !== null && /^\d{1,3}$/.test(rawTo)) {
      const oct = Number(rawTo);
      if (oct >= 0 && oct <= 255) {
        toInt = ((fromInt & 0xffffff00) | oct) >>> 0;
      }
    } else {
      toInt = rawTo ? ipToIntClient(rawTo) : fromInt;
    }
  }

  if (fromInt === null || toInt === null) {
    return { error: `النطاق #${index + 1}: عنوان IP غير صالح (${rawFrom} - ${rawTo || rawFrom})` };
  }
  if (fromInt > toInt) {
    return {
      error: `النطاق #${index + 1}: عنوان البداية (${intToIpClient(fromInt)}) أكبر من النهاية (${intToIpClient(toInt)})`,
    };
  }

  const fromIp = intToIpClient(fromInt);
  const toIp = intToIpClient(toInt);
  const count = toInt - fromInt + 1;
  const label =
    (entry.label || '').trim() || (fromIp === toIp ? fromIp : `${fromIp} → ${toIp}`);

  return { index, label, fromIp, toIp, fromInt, toInt, count };
}

/**
 * Parses multi-line user text containing IP ranges (`from-to`, `CIDR`, `single IP`) cleanly.
 */
export function parseBulkRangesText(rawText: string): IpRangeInput[] {
  const lines = rawText
    .split(/[\r\n;]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: IpRangeInput[] = [];
  lines.forEach((line, idx) => {
    const clean = normalizeNumericInput(line);
    if (clean.includes('/')) {
      const parsed = cidrToIntervalClient(clean);
      if (parsed) {
        out.push({
          label: `شبكة ${parsed.cidr}`,
          fromIp: intToIpClient(parsed.hostFromInt),
          toIp: intToIpClient(parsed.hostToInt),
        });
      }
    } else if (clean.includes('-')) {
      const res = parseRangeEntryClient({ fromIp: clean, toIp: '' }, idx);
      if (!('error' in res)) {
        out.push({
          label: `نطاق ${idx + 1}`,
          fromIp: res.fromIp,
          toIp: res.toIp,
        });
      }
    } else if (clean.includes(',')) {
      const parts = clean.split(',').map((s) => s.trim());
      if (parts.length >= 2) {
        out.push({ label: `نطاق ${idx + 1}`, fromIp: parts[0], toIp: parts[1] });
      }
    } else {
      const single = ipToIntClient(clean);
      if (single !== null) {
        const ip = intToIpClient(single);
        out.push({ label: `جهاز ${ip}`, fromIp: ip, toIp: ip });
      }
    }
  });
  return out;
}

/**
 * Expands intermediate contiguous /24 blocks from the first entered range to the last entered range
 * when they share the same /16 (e.g. 192.168.1.1 -> 192.168.5.254 yields .1, .2, .3, .4, .5).
 */
export function expandContiguousSubnetsFromFirstToLast(
  ranges: IpRangeInput[],
  maxBlocks = 32
): IpRangeInput[] {
  const parsed = ranges
    .map((r, i) => parseRangeEntryClient(r, i))
    .filter((r): r is ParsedIpInterval => !('error' in r));
  if (parsed.length === 0) return ranges;

  const sorted = [...parsed].sort((a, b) => a.fromInt - b.fromInt);
  const firstNet24 = (sorted[0].fromInt >>> 8) >>> 0;
  const lastNet24 = (sorted[sorted.length - 1].toInt >>> 8) >>> 0;

  if (lastNet24 - firstNet24 + 1 > maxBlocks) {
    // Disjoint large gap (e.g. 11.x and 177.x): preserve entered ranges cleanly sorted first->last
    return sorted.map((s) => ({ label: s.label, fromIp: s.fromIp, toIp: s.toIp }));
  }

  const out: IpRangeInput[] = [];
  for (let net24 = firstNet24; net24 <= lastNet24; net24 += 1) {
    const base = (net24 << 8) >>> 0;
    const fromIp = intToIpClient((base | 1) >>> 0);
    const toIp = intToIpClient((base | 254) >>> 0);
    const existing = parsed.find((p) => (p.fromInt >>> 8) === net24);
    out.push({
      label: existing?.label || `شبكة فرعية ${intToIpClient(base)}/24`,
      fromIp,
      toIp,
    });
  }
  return out;
}

/**
 * Computes interval intersection size & detects overlaps between manual ranges,
 * saved SQLite ranges, and connected local NIC subnets cleanly on the frontend.
 */
export function analyzeClientRangeOverlaps(
  ranges: IpRangeInput[],
  savedRanges: IpRangeInput[] = [],
  interfaces: NetworkInterfaceStatus[] = []
): ClientOverlapPreview {
  const validIntervals: ParsedIpInterval[] = [];
  const invalidErrors: string[] = [];

  ranges.forEach((r, idx) => {
    if (!r.fromIp.trim()) return;
    const res = parseRangeEntryClient(r, idx);
    if ('error' in res) {
      invalidErrors.push(res.error);
    } else {
      validIntervals.push(res);
    }
  });

  const overlaps: RangeOverlapEntry[] = [];

  for (let i = 0; i < validIntervals.length; i += 1) {
    for (let j = i + 1; j < validIntervals.length; j += 1) {
      const a = validIntervals[i];
      const b = validIntervals[j];
      const oStart = Math.max(a.fromInt, b.fromInt);
      const oEnd = Math.min(a.toInt, b.toInt);
      if (oStart <= oEnd) {
        const count = oEnd - oStart + 1;
        const kind: RangeOverlapEntry['kind'] =
          a.fromInt === b.fromInt && a.toInt === b.toInt
            ? 'exact_duplicate'
            : (a.fromInt >= b.fromInt && a.toInt <= b.toInt) ||
              (b.fromInt >= a.fromInt && b.toInt <= a.toInt)
            ? 'contained_in'
            : 'partial_overlap';
        const oFrom = intToIpClient(oStart);
        const oTo = intToIpClient(oEnd);
        overlaps.push({
          kind,
          sourceLabel: a.label,
          targetLabel: b.label,
          overlapFromIp: oFrom,
          overlapToIp: oTo,
          overlapCount: count,
          severity: kind === 'exact_duplicate' ? 'error' : 'warning',
          messageAr:
            kind === 'exact_duplicate'
              ? `تطابق وتكرار كامل بين «${a.label}» و«${b.label}» (${count} عنوان)`
              : kind === 'contained_in'
              ? `النطاق «${a.fromInt >= b.fromInt && a.toInt <= b.toInt ? a.label : b.label}» محتوى بالكامل داخل الآخر (${oFrom} → ${oTo} • ${count} عنوان)`
              : `تداخل جزئي بين «${a.label}» و«${b.label}» في ${count} عنوان (${oFrom} → ${oTo})`,
        });
      }
    }
  }

  for (const sr of savedRanges) {
    const sRes = parseRangeEntryClient(sr, 0);
    if ('error' in sRes) continue;
    for (const a of validIntervals) {
      if (a.fromInt === sRes.fromInt && a.toInt === sRes.toInt) continue;
      const oStart = Math.max(a.fromInt, sRes.fromInt);
      const oEnd = Math.min(a.toInt, sRes.toInt);
      if (oStart <= oEnd) {
        const count = oEnd - oStart + 1;
        overlaps.push({
          kind: 'saved_range_overlap',
          sourceLabel: a.label,
          targetLabel: `${sRes.label} (محفوظ)`,
          overlapFromIp: intToIpClient(oStart),
          overlapToIp: intToIpClient(oEnd),
          overlapCount: count,
          severity: 'info',
          messageAr: `يتداخل «${a.label}» مع النطاق المحفوظ «${sRes.label}» في ${count} عنوان (${intToIpClient(oStart)} → ${intToIpClient(oEnd)})`,
        });
      }
    }
  }

  for (const iface of interfaces) {
    if (!iface.connected) continue;
    const addrList = iface.ipAddresses?.length
      ? iface.ipAddresses
      : iface.ipAddress
      ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
      : [];
    for (const addr of addrList) {
      const c = cidrToIntervalClient(addr.cidr || `${addr.ipAddress}/24`);
      if (!c) continue;
      for (const a of validIntervals) {
        const oStart = Math.max(a.fromInt, c.networkInt);
        const oEnd = Math.min(a.toInt, c.broadcastInt);
        if (oStart <= oEnd) {
          const count = oEnd - oStart + 1;
          overlaps.push({
            kind: 'nic_subnet_overlap',
            sourceLabel: a.label,
            targetLabel: `منفذ ${iface.name} (${c.cidr})`,
            overlapFromIp: intToIpClient(oStart),
            overlapToIp: intToIpClient(oEnd),
            overlapCount: count,
            severity: 'info',
            messageAr: `النطاق «${a.label}» يتقاطع مع الشبكة المتصلة مباشرة على ${iface.name} (${c.cidr}) بـ ${count} عنوان`,
          });
        }
      }
    }
  }

  // Merge sorted intervals to compute exact unique IP coverage
  const sorted = [...validIntervals].sort((a, b) => a.fromInt - b.fromInt);
  const merged: Array<{ fromInt: number; toInt: number }> = [];
  for (const item of sorted) {
    const last = merged[merged.length - 1];
    if (!last || item.fromInt > last.toInt + 1) {
      merged.push({ fromInt: item.fromInt, toInt: item.toInt });
    } else {
      last.toInt = Math.max(last.toInt, item.toInt);
    }
  }

  const totalIpsRaw = validIntervals.reduce((acc, v) => acc + v.count, 0);
  const uniqueIpsCount = merged.reduce((acc, m) => acc + (m.toInt - m.fromInt + 1), 0);
  const overlappingIpsCount = Math.max(0, totalIpsRaw - uniqueIpsCount);
  const firstIp = sorted.length > 0 ? intToIpClient(sorted[0].fromInt) : null;
  const lastIp =
    sorted.length > 0
      ? intToIpClient(Math.max(...sorted.map((s) => s.toInt)))
      : null;
  const spanGapIpsCount =
    merged.length > 1
      ? merged[merged.length - 1].toInt - merged[0].fromInt + 1 - uniqueIpsCount
      : 0;

  return {
    validIntervals,
    invalidErrors,
    totalIpsRaw,
    uniqueIpsCount,
    overlappingIpsCount,
    firstIp,
    lastIp,
    spanGapIpsCount,
    overlaps,
  };
}

/**
 * Merges overlapping or adjacent entered ranges cleanly into deduplicated continuous ranges.
 */
export function mergeOverlappingClientRanges(ranges: IpRangeInput[]): IpRangeInput[] {
  const valid = ranges
    .map((r, i) => parseRangeEntryClient(r, i))
    .filter((r): r is ParsedIpInterval => !('error' in r))
    .sort((a, b) => a.fromInt - b.fromInt);
  if (valid.length === 0) return ranges;

  const merged: Array<{ labels: string[]; fromInt: number; toInt: number }> = [];
  for (const item of valid) {
    const last = merged[merged.length - 1];
    if (!last || item.fromInt > last.toInt + 1) {
      merged.push({ labels: [item.label], fromInt: item.fromInt, toInt: item.toInt });
    } else {
      last.toInt = Math.max(last.toInt, item.toInt);
      if (!last.labels.includes(item.label)) {
        last.labels.push(item.label);
      }
    }
  }

  return merged.map((m, idx) => ({
    label: m.labels.length > 1 ? m.labels.join(' + ') : m.labels[0] || `نطاق IP مدمج ${idx + 1}`,
    fromIp: intToIpClient(m.fromInt),
    toIp: intToIpClient(m.toInt),
  }));
}
