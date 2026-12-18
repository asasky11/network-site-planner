import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import dns from 'node:dns';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const MAC_OUI_VENDORS = {
  // Network Infrastructure (Switches, Routers, Firewalls, APs)
  '00:00:0c': 'Cisco Systems',
  '00:01:42': 'Cisco Systems',
  '00:0c:29': 'VMware Virtual NIC',
  '00:1a:a1': 'Cisco Systems',
  '00:1b:d5': 'Cisco Systems',
  '00:1e:13': 'Cisco Systems',
  '00:26:cb': 'Cisco Systems',
  '2c:31:24': 'Cisco Systems',
  '38:ed:18': 'Cisco Systems',
  '58:ac:78': 'Cisco Systems',
  '70:df:2f': 'Cisco Systems',
  'b0:7d:47': 'Cisco Systems',
  'c4:71:fe': 'Cisco Systems',
  'f4:cf:e2': 'Cisco Systems',
  '00:0b:86': 'HPE Aruba',
  '20:4c:03': 'HPE Aruba',
  '24:de:c6': 'HPE Aruba',
  '40:e3:d6': 'HPE Aruba',
  '6c:f3:7f': 'HPE Aruba',
  '94:b4:0f': 'HPE Aruba',
  'ac:a3:1e': 'HPE Aruba',
  'f0:5c:19': 'HPE Aruba',
  '04:18:d6': 'Ubiquiti (UniFi)',
  '18:e8:29': 'Ubiquiti (UniFi)',
  '24:5a:4c': 'Ubiquiti (UniFi)',
  '44:d9:e7': 'Ubiquiti (UniFi)',
  '68:d7:9a': 'Ubiquiti (UniFi)',
  '74:83:c2': 'Ubiquiti (UniFi)',
  '78:45:58': 'Ubiquiti (UniFi)',
  '80:2a:a8': 'Ubiquiti (UniFi)',
  'b4:fb:e4': 'Ubiquiti (UniFi)',
  'dc:9f:db': 'Ubiquiti (UniFi)',
  'e4:38:83': 'Ubiquiti (UniFi)',
  'f0:9f:c2': 'Ubiquiti (UniFi)',
  'fc:ec:da': 'Ubiquiti (UniFi)',
  '00:e0:fc': 'Huawei Technologies',
  '20:f3:a3': 'Huawei Technologies',
  '48:46:fb': 'Huawei Technologies',
  '54:89:98': 'Huawei Technologies',
  '70:72:3c': 'Huawei Technologies',
  '80:fb:06': 'Huawei Technologies',
  '88:28:b3': 'Huawei Technologies',
  'c8:d1:5e': 'Huawei Technologies',
  'dc:73:85': 'Huawei Technologies',
  'e0:24:7f': 'Huawei Technologies',
  '14:cc:20': 'TP-Link',
  '30:b5:c2': 'TP-Link',
  '50:c7:bf': 'TP-Link',
  '60:e3:27': 'TP-Link',
  '78:44:76': 'TP-Link',
  '98:da:c4': 'TP-Link',
  'a8:42:a1': 'TP-Link',
  'b0:be:76': 'TP-Link',
  'c0:25:e9': 'TP-Link',
  'd8:0d:17': 'TP-Link',
  'e8:48:b8': 'TP-Link',
  'f4:f2:6d': 'TP-Link',
  '00:0c:42': 'MikroTik',
  '18:fd:74': 'MikroTik',
  '2c:c8:1b': 'MikroTik',
  '48:a9:8a': 'MikroTik',
  '64:d1:54': 'MikroTik',
  '74:4d:28': 'MikroTik',
  'b8:69:f4': 'MikroTik',
  'cc:2d:e0': 'MikroTik',
  'd4:ca:6d': 'MikroTik',
  'e4:8d:8c': 'MikroTik',
  '00:09:0f': 'Fortinet',
  '08:5b:0e': 'Fortinet',
  '70:4c:a5': 'Fortinet',
  '90:6c:ac': 'Fortinet',
  'e8:ed:f3': 'Fortinet',
  '00:05:85': 'Juniper Networks',
  '00:10:db': 'Juniper Networks',
  '2c:6b:f5': 'Juniper Networks',
  '50:c5:8d': 'Juniper Networks',
  '00:05:5d': 'D-Link',
  '00:17:9a': 'D-Link',
  '1c:7e:e5': 'D-Link',
  '28:10:7b': 'D-Link',
  'b8:a3:86': 'D-Link',
  '00:11:85': 'HP ProCurve Networking',
  '00:17:a4': 'HP ProCurve Networking',
  '00:23:47': 'HP ProCurve Networking',
  '38:ea:a7': 'HP ProCurve Networking',
  '00:14:6c': 'Netgear',
  '00:1e:2a': 'Netgear',
  '28:c6:8e': 'Netgear',
  'a0:40:a0': 'Netgear',
  'c0:3f:0e': 'Netgear',
  '00:14:bf': 'Linksys',
  '20:aa:4b': 'Linksys',
  'c0:56:27': 'Linksys',
  '00:13:49': 'Zyxel Communications',
  '5c:f4:ab': 'Zyxel Communications',
  '00:0b:82': 'Grandstream (VoIP)',
  'c0:74:ad': 'Grandstream (VoIP)',
  '00:15:65': 'Yealink (VoIP)',
  '80:5e:c0': 'Yealink (VoIP)',

  // Network Printers & MFP Vendors
  '00:07:4d': 'Zebra (Printer)',
  'ac:3f:a4': 'Zebra (Printer)',
  'b0:f1:ec': 'Zebra (Printer)',
  '00:11:0a': 'Hewlett Packard (HP Printer)',
  '00:14:38': 'Hewlett Packard (HP Printer)',
  '10:60:4b': 'Hewlett Packard (HP Printer)',
  '00:00:85': 'Canon (Printer)',
  '00:1e:8f': 'Canon (Printer)',
  '88:87:17': 'Canon (Printer)',
  'f4:81:39': 'Canon (Printer)',
  '00:00:48': 'Epson (Printer)',
  '00:26:ab': 'Epson (Printer)',
  '64:eb:8c': 'Epson (Printer)',
  'ac:18:26': 'Epson (Printer)',
  '00:1b:a9': 'Brother (Printer)',
  '00:80:77': 'Brother (Printer)',
  '30:05:5c': 'Brother (Printer)',
  'b4:22:00': 'Brother (Printer)',
  '00:00:74': 'Ricoh (Printer)',
  '00:26:73': 'Ricoh (Printer)',
  '58:38:79': 'Ricoh (Printer)',
  '00:00:aa': 'Xerox (Printer)',
  '08:00:11': 'Xerox (Printer)',
  '9c:93:4e': 'Xerox (Printer)',
  '00:25:07': 'Kyocera (Printer)',
  '00:c0:ee': 'Kyocera (Printer)',
  '00:17:c8': 'Kyocera (Printer)',
  '00:20:6b': 'Konica Minolta (Printer)',
  '00:04:00': 'Lexmark (Printer)',
  '00:20:00': 'Lexmark (Printer)',

  // IP Cameras / Surveillance / NVR
  '28:57:be': 'Hikvision (IP Camera)',
  '44:19:b6': 'Hikvision (IP Camera)',
  '54:c4:15': 'Hikvision (IP Camera)',
  'bc:ad:28': 'Hikvision (IP Camera)',
  'c0:56:e3': 'Hikvision (IP Camera)',
  '14:a7:8b': 'Dahua Technology (IP Camera)',
  '3c:ef:8c': 'Dahua Technology (IP Camera)',
  '90:02:a9': 'Dahua Technology (IP Camera)',
  'a0:bd:1d': 'Dahua Technology (IP Camera)',
  '00:40:8c': 'Axis Communications (IP Camera)',
  'ac:cc:8e': 'Axis Communications (IP Camera)',

  // Servers, NAS, SBC & Hypervisors
  '00:11:32': 'Synology NAS',
  '90:09:d0': 'Synology NAS',
  '00:08:9b': 'QNAP NAS',
  '24:5e:be': 'QNAP NAS',
  '00:25:90': 'Supermicro Server',
  'ac:1f:6b': 'Supermicro Server',
  'b8:27:eb': 'Raspberry Pi (Linux)',
  'dc:a6:32': 'Raspberry Pi (Linux)',
  'e4:5f:01': 'Raspberry Pi (Linux)',
  '2c:cf:67': 'Raspberry Pi (Linux)',
  '00:50:56': 'VMware Virtual NIC',
  '08:00:27': 'VirtualBox Virtual NIC',
  '00:15:5d': 'Microsoft Hyper-V',
  '52:54:00': 'QEMU / KVM Virtual NIC',

  // Computers / Laptops / Workstations / NICs (Windows / Linux / macOS)
  '00:e0:4c': 'Realtek Semiconductor',
  '52:54:ab': 'Realtek Semiconductor',
  '80:fa:5b': 'Realtek Semiconductor',
  'd8:cb:8a': 'Micro-Star (MSI)',
  'd4:3d:7e': 'Micro-Star (MSI)',
  '4c:cc:6a': 'Micro-Star (MSI)',
  '04:d9:f5': 'ASUS Computer',
  '10:7b:44': 'ASUS Computer',
  '1c:87:2c': 'ASUS Computer',
  '2c:56:dc': 'ASUS Computer',
  '38:d5:47': 'ASUS Computer',
  '74:d0:2b': 'ASUS Computer',
  'ac:9e:17': 'ASUS Computer',
  '00:14:22': 'Dell Technologies',
  '14:fe:b5': 'Dell Technologies',
  '18:03:73': 'Dell Technologies',
  '24:b6:fd': 'Dell Technologies',
  '34:17:eb': 'Dell Technologies',
  '44:a8:42': 'Dell Technologies',
  '54:bf:64': 'Dell Technologies',
  '74:86:7a': 'Dell Technologies',
  '84:7b:eb': 'Dell Technologies',
  '90:b1:1c': 'Dell Technologies',
  'b0:83:fe': 'Dell Technologies',
  'd4:be:d9': 'Dell Technologies',
  'e4:b9:7a': 'Dell Technologies',
  'f0:1f:af': 'Dell Technologies',
  'f8:b1:56': 'Dell Technologies',
  '00:21:cc': 'Lenovo Workstation',
  '20:7c:8f': 'Lenovo Workstation',
  '28:d2:44': 'Lenovo Workstation',
  '50:7b:9d': 'Lenovo Workstation',
  '54:ee:75': 'Lenovo Workstation',
  '68:f7:28': 'Lenovo Workstation',
  '70:5a:0f': 'Hewlett Packard (HP)',
  '98:fa:9b': 'Lenovo Workstation',
  'c8:5b:76': 'Lenovo Workstation',
  'e8:6a:64': 'Lenovo Workstation',
  '10:1f:74': 'Hewlett Packard (HP)',
  '2c:44:fd': 'Hewlett Packard (HP)',
  '3c:d9:2b': 'Hewlett Packard (HP)',
  '48:0f:cf': 'Hewlett Packard (HP)',
  '6c:c2:17': 'Hewlett Packard (HP)',
  '80:c1:6e': 'Hewlett Packard (HP)',
  '9c:b6:54': 'Hewlett Packard (HP)',
  'b4:99:ba': 'Hewlett Packard (HP)',
  'd8:9d:67': 'Hewlett Packard (HP)',
  'ec:b1:d7': 'Hewlett Packard (HP)',
  '00:1b:21': 'Intel Corporate NIC',
  '00:1e:67': 'Intel Corporate NIC',
  '34:02:86': 'Intel Corporate NIC',
  '3c:a9:f4': 'Intel Corporate NIC',
  '48:51:b7': 'Intel Corporate NIC',
  '68:05:ca': 'Intel Corporate NIC',
  '7c:b2:7d': 'Intel Corporate NIC',
  '80:86:f2': 'Intel Corporate NIC',
  '8c:ec:4b': 'Intel Corporate NIC',
  'a0:a8:cd': 'Intel Corporate NIC',
  'a4:34:d9': 'Intel Corporate NIC',
  'b4:6b:fc': 'Intel Corporate NIC',
  'd4:3b:04': 'Intel Corporate NIC',
  'e4:a4:71': 'Intel Corporate NIC',
  'f8:63:3f': 'Intel Corporate NIC',
  '00:26:2d': 'Acer Inc.',
  'c0:98:79': 'Acer Inc.',
  '28:18:78': 'Microsoft Surface / PC',
  '50:1a:c5': 'Microsoft Corporation',
  '60:45:bd': 'Microsoft Corporation',
  '7c:1e:52': 'Microsoft Corporation',
  '18:31:bf': 'Gigabyte Technology',
  '74:d4:35': 'Gigabyte Technology',
  'b4:2e:99': 'Gigabyte Technology',
  '70:85:c2': 'ASRock Inc.',

  // Apple (macOS / iOS)
  '00:1b:63': 'Apple',
  '00:25:00': 'Apple',
  '14:10:9f': 'Apple',
  '28:cf:e9': 'Apple',
  '3c:06:30': 'Apple',
  '3c:22:fb': 'Apple',
  '40:a6:d9': 'Apple',
  '60:03:08': 'Apple',
  '68:ab:1e': 'Apple',
  '78:4f:43': 'Apple',
  '88:66:a5': 'Apple',
  '8c:85:90': 'Apple',
  'a4:83:e7': 'Apple',
  'a8:51:ab': 'Apple',
  'ac:bc:32': 'Apple',
  'bc:d0:74': 'Apple',
  'c0:c7:db': 'Apple',
  'dc:a9:04': 'Apple',
  'f0:18:98': 'Apple',
  'f4:5c:89': 'Apple',

  // Mobile / Android / Smart Devices
  '00:16:32': 'Samsung Electronics',
  '18:3a:2d': 'Samsung Electronics',
  '24:4b:03': 'Samsung Electronics',
  '34:23:ba': 'Samsung Electronics',
  '50:01:bb': 'Samsung Electronics',
  '78:47:1d': 'Samsung Electronics',
  '8c:f5:a3': 'Samsung Electronics',
  'a8:7c:01': 'Samsung Electronics',
  'cc:07:ab': 'Samsung Electronics',
  'e4:92:fb': 'Samsung Electronics',
  'f4:7b:5e': 'Samsung Electronics',
  '0c:1d:af': 'Xiaomi Communications',
  '28:6c:07': 'Xiaomi Communications',
  '64:cc:2e': 'Xiaomi Communications',
  '78:11:dc': 'Xiaomi Communications',
  '98:fa:e3': 'Xiaomi Communications',
  'f8:a4:5f': 'Xiaomi Communications',
  '3c:5a:b4': 'Google (Pixel / Nest)',
  '54:60:09': 'Google (Pixel / Nest)',
  'f4:f5:d8': 'Google (Pixel / Nest)',
  'a4:77:33': 'Google (Pixel / Nest)',
  '00:0c:e7': 'MediaTek',
  '18:fe:34': 'Espressif (IoT / ESP)',
  '24:0a:c4': 'Espressif (IoT / ESP)',
  '30:ae:a4': 'Espressif (IoT / ESP)',
  'ec:fa:bc': 'Espressif (IoT / ESP)',
};

export function normalizeMac(rawMac) {
  if (!rawMac) return '';
  const cleaned = String(rawMac)
    .trim()
    .toLowerCase()
    .replace(/-/g, ':');
  const parts = cleaned.split(':').filter(Boolean);
  if (parts.length !== 6) return cleaned;
  return parts.map((p) => p.padStart(2, '0')).join(':');
}

export function lookupMacVendor(macAddress) {
  const norm = normalizeMac(macAddress);
  if (!norm || norm === 'ff:ff:ff:ff:ff:ff' || norm === '(incomplete)') {
    return 'غير محدد';
  }
  const prefix = norm.slice(0, 8);
  if (MAC_OUI_VENDORS[prefix]) {
    return MAC_OUI_VENDORS[prefix];
  }
  const secondNibble = norm[1];
  if (secondNibble === '2' || secondNibble === '6' || secondNibble === 'a' || secondNibble === 'e') {
    return 'عنوان محلي / خاص (LAA)';
  }
  return 'جهاز شبكة (OUI غير مسجل محلياً)';
}

const ARABIC_DIGIT_MAP = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

function normalizeIpText(raw) {
  let out = '';
  for (const ch of String(raw || '').trim()) {
    out += ARABIC_DIGIT_MAP[ch] ?? ch;
  }
  return out;
}

export function ipToInt(ip) {
  const clean = normalizeIpText(ip);
  const parts = clean.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return ((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0;
}

export function intToIp(num) {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function cidrToInterval(cidr) {
  const clean = normalizeIpText(cidr);
  const slashIdx = clean.indexOf('/');
  if (slashIdx <= 0) return null;
  const ipRaw = clean.slice(0, slashIdx).trim();
  const prefix = Number(clean.slice(slashIdx + 1).trim());
  if (!Number.isInteger(prefix) || prefix < 8 || prefix > 32) return null;

  // Support netstat shorthand like "192.168.1/24" or "10.0/16"
  const rawParts = ipRaw.split('.').filter(Boolean);
  while (rawParts.length > 0 && rawParts.length < 4) {
    rawParts.push('0');
  }
  const ipInt = ipToInt(rawParts.join('.'));
  if (ipInt === null) return null;

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const networkInt = (ipInt & mask) >>> 0;
  const broadcastInt = (networkInt | (~mask >>> 0)) >>> 0;
  const hostFromInt = prefix <= 30 ? networkInt + 1 : networkInt;
  const hostToInt = prefix <= 30 ? broadcastInt - 1 : broadcastInt;
  return {
    cidr: `${intToIp(networkInt)}/${prefix}`,
    prefix,
    networkInt,
    broadcastInt,
    hostFromInt,
    hostToInt,
    networkIp: intToIp(networkInt),
  };
}

function parseSingleRangeBounds(r) {
  const fromStr = normalizeIpText(r?.fromIp);
  const toStrRaw = normalizeIpText(r?.toIp);
  let fromInt = null;
  let toInt = null;

  if (fromStr.includes('/')) {
    const parsedCidr = cidrToInterval(fromStr);
    if (!parsedCidr) {
      throw new Error(`صيغة CIDR غير صالحة في النطاق (${fromStr})`);
    }
    fromInt = parsedCidr.hostFromInt;
    toInt = toStrRaw ? ipToInt(toStrRaw) ?? parsedCidr.hostToInt : parsedCidr.hostToInt;
  } else if (fromStr.includes('-') && !toStrRaw) {
    const [left, right] = fromStr.split('-', 2).map((s) => s.trim());
    fromInt = ipToInt(left);
    if (fromInt !== null && /^\d{1,3}$/.test(right)) {
      const oct = Number(right);
      if (oct >= 0 && oct <= 255) {
        toInt = ((fromInt & 0xffffff00) | oct) >>> 0;
      }
    } else {
      toInt = ipToInt(right);
    }
  } else {
    fromInt = ipToInt(fromStr);
    if (fromInt !== null && /^\d{1,3}$/.test(toStrRaw)) {
      const oct = Number(toStrRaw);
      if (oct >= 0 && oct <= 255) {
        toInt = ((fromInt & 0xffffff00) | oct) >>> 0;
      }
    } else {
      toInt = toStrRaw ? ipToInt(toStrRaw) : fromInt;
    }
  }

  if (fromInt === null || toInt === null) {
    throw new Error(`عنوان IP غير صالح في النطاق (${fromStr} - ${toStrRaw || fromStr})`);
  }
  if (fromInt > toInt) {
    throw new Error(
      `عنوان البداية (${intToIp(fromInt)}) يجب أن يكون أصغر من أو يساوي عنوان النهاية (${intToIp(toInt)})`
    );
  }

  const normalizedFrom = intToIp(fromInt);
  const normalizedTo = intToIp(toInt);
  const label =
    String(r?.label || '').trim() ||
    (normalizedFrom === normalizedTo ? normalizedFrom : `${normalizedFrom} → ${normalizedTo}`);

  return {
    fromIp: normalizedFrom,
    toIp: normalizedTo,
    fromInt,
    toInt,
    count: toInt - fromInt + 1,
    label,
  };
}

export function parseAndExpandIpRanges(ranges, maxTotalIps = 1024, opts = {}) {
  if (!Array.isArray(ranges) || ranges.length === 0) {
    return {
      expandedIps: [],
      normalizedRanges: [],
      summaryCidr: '',
      ipRangeMembership: new Map(),
    };
  }

  const normalizedRanges = ranges.map((r) => parseSingleRangeBounds(r));
  const spanAllBetween = Boolean(opts.spanAllBetween) && normalizedRanges.length > 1;

  const intervalsToExpand = [...normalizedRanges];
  if (spanAllBetween) {
    const minFrom = Math.min(...normalizedRanges.map((n) => n.fromInt));
    const maxTo = Math.max(...normalizedRanges.map((n) => n.toInt));
    const fullSpanCount = maxTo - minFrom + 1;
    if (fullSpanCount > maxTotalIps) {
      throw new Error(
        `المسافة الكاملة بين أول نطاق (${intToIp(minFrom)}) وآخر نطاق (${intToIp(maxTo)}) تبلغ ${fullSpanCount} عنوان وتتجاوز الحد المسموح (${maxTotalIps}) — يمكنك تضييق النطاقات أو إيقاف دمج الفجوات الوسطى الكبيرة`
      );
    }
    const merged = [...normalizedRanges].sort((a, b) => a.fromInt - b.fromInt);
    for (let i = 0; i < merged.length - 1; i += 1) {
      const gapStart = merged[i].toInt + 1;
      const gapEnd = merged[i + 1].fromInt - 1;
      if (gapStart <= gapEnd) {
        const gFrom = intToIp(gapStart);
        const gTo = intToIp(gapEnd);
        intervalsToExpand.push({
          fromIp: gFrom,
          toIp: gTo,
          fromInt: gapStart,
          toInt: gapEnd,
          count: gapEnd - gapStart + 1,
          label: `نطاق وسطي (${gFrom} → ${gTo})`,
        });
      }
    }
  }

  const expandedIps = [];
  const ipRangeMembership = new Map();
  const seen = new Set();

  for (const nr of intervalsToExpand) {
    if (!spanAllBetween && expandedIps.length + nr.count > maxTotalIps) {
      throw new Error(
        `تجاوز إجمالي العناوين الحد المسموح (${maxTotalIps} عنوان IP في الفحص الواحد)`
      );
    }

    for (let cur = nr.fromInt; cur <= nr.toInt; cur += 1) {
      const ip = intToIp(cur);
      const list = ipRangeMembership.get(ip) ?? [];
      if (!list.includes(nr.label)) list.push(nr.label);
      ipRangeMembership.set(ip, list);

      if (seen.has(ip)) continue;
      seen.add(ip);
      if (expandedIps.length >= maxTotalIps) {
        throw new Error(
          `تجاوز إجمالي العناوين الحد المسموح (${maxTotalIps} عنوان IP في الفحص الواحد)`
        );
      }
      expandedIps.push({ ip, rangeLabel: nr.label });
    }
  }

  const summaryCidr =
    normalizedRanges.length === 1
      ? `${normalizedRanges[0].fromIp} - ${normalizedRanges[0].toIp}`
      : `${normalizedRanges.length} نطاقات (${normalizedRanges
          .map((nr) => `${nr.fromIp}-${nr.toIp}`)
          .join(' | ')})`;

  return { expandedIps, normalizedRanges, summaryCidr, ipRangeMembership };
}

export function buildSubnetProbeIps(ipAddress, cidr, limit = 1024) {
  const parts = (cidr || `${ipAddress}/24`).split('/');
  const prefixLen = Math.max(20, Math.min(30, Number(parts[1] || 24)));
  const hostIpInt = ipToInt(ipAddress);
  if (hostIpInt === null) return [];
  const mask = (0xffffffff << (32 - prefixLen)) >>> 0;
  const network = (hostIpInt & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;

  const targets = [];
  for (let cur = network + 1; cur < broadcast; cur += 1) {
    if (cur !== hostIpInt) {
      targets.push(intToIp(cur));
    }
    if (targets.length >= limit) break;
  }
  return targets;
}

export async function runWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length || 1));

  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

let cachedHardwarePortsMap = null;
let cachedHardwarePortsAt = 0;
let cachedHardwareModelResolved = false;
let cachedHardwareModelValue = undefined;
let cachedNetworkSnapshot = null;
let cachedNetworkSnapshotAt = 0;
let inFlightNetworkSnapshotPromise = null;

async function getDarwinHardwarePortsMap() {
  if (process.platform !== 'darwin') return new Map();
  const now = Date.now();
  if (cachedHardwarePortsMap && now - cachedHardwarePortsAt < 60000) {
    return cachedHardwarePortsMap;
  }
  const portMap = new Map();
  try {
    const { stdout } = await execFileAsync('networksetup', ['-listallhardwareports'], {
      timeout: 2000,
    });
    const blocks = stdout.split(/\n\s*\n/);
    for (const block of blocks) {
      const hpMatch = block.match(/Hardware Port:\s*(.+)/);
      const devMatch = block.match(/Device:\s*(\S+)/);
      if (devMatch) {
        portMap.set(devMatch[1].trim(), (hpMatch?.[1] ?? devMatch[1]).trim());
      }
    }
    cachedHardwarePortsMap = portMap;
    cachedHardwarePortsAt = now;
  } catch {
    // Ignore on restricted platforms
  }
  return cachedHardwarePortsMap ?? portMap;
}

async function getDefaultRouteInfo() {
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('route', ['-n', 'get', 'default'], { timeout: 2000 });
      const gw = stdout.match(/gateway:\s*(\S+)/)?.[1] ?? null;
      const iface = stdout.match(/interface:\s*(\S+)/)?.[1] ?? null;
      return { gatewayIp: gw, iface };
    }
    const { stdout } = await execFileAsync('ip', ['route', 'show', 'default'], { timeout: 2000 });
    const gw = stdout.match(/via\s+(\S+)/)?.[1] ?? null;
    const iface = stdout.match(/dev\s+(\S+)/)?.[1] ?? null;
    return { gatewayIp: gw, iface };
  } catch {
    return { gatewayIp: null, iface: null };
  }
}

async function getLocalHardwareModel() {
  if (cachedHardwareModelResolved) return cachedHardwareModelValue;
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('sysctl', ['-n', 'hw.model'], { timeout: 800 });
      cachedHardwareModelValue = stdout.trim() || undefined;
    }
  } catch {
    // Ignore on restricted hosts
  }
  cachedHardwareModelResolved = true;
  return cachedHardwareModelValue;
}

export async function getNetworkInterfacesSnapshot(opts = {}) {
  const now = Date.now();
  if (!opts.force && cachedNetworkSnapshot && now - cachedNetworkSnapshotAt < 3500) {
    return cachedNetworkSnapshot;
  }
  if (!opts.force && inFlightNetworkSnapshotPromise) {
    return inFlightNetworkSnapshotPromise;
  }
  const run = (async () => {
    const ifaces = os.networkInterfaces();
    const [hardwarePorts, defaultRoute, hardwareModel] = await Promise.all([
      getDarwinHardwarePortsMap(),
      getDefaultRouteInfo(),
      getLocalHardwareModel(),
    ]);

    const list = [];
    for (const [name, addrs] of Object.entries(ifaces)) {
      if (!addrs) continue;
      if (/^(lo|utun|awdl|llw|bridge|gif|stf|ap)/i.test(name)) continue;

      const ipv4List = addrs.filter((a) => a.family === 'IPv4' && !a.internal);
      const anyMac = addrs.find((a) => a.mac && a.mac !== '00:00:00:00:00:00')?.mac;
      const hwLabel = hardwarePorts.get(name) ?? (name.startsWith('eth') ? 'Ethernet' : name);
      const isWifi = /wi-?fi|wlan|airport/i.test(hwLabel);
      const isWired =
        !isWifi &&
        (/ethernet|lan|usb|thunderbolt|eth|enp|eno/i.test(hwLabel) ||
          (/^en\d+$/.test(name) && name !== 'en0'));

      if (ipv4List.length === 0 && !isWired) continue;

      const ipAddresses = ipv4List.map((a) => ({
        ipAddress: a.address,
        netmask: a.netmask,
        cidr: a.cidr ?? `${a.address}/24`,
      }));

      list.push({
        name,
        hardwarePort: hwLabel,
        isWired,
        connected: ipv4List.length > 0,
        ipAddress: ipAddresses[0]?.ipAddress,
        netmask: ipAddresses[0]?.netmask,
        cidr: ipAddresses[0]?.cidr,
        ipAddresses,
        macAddress: anyMac ? normalizeMac(anyMac) : undefined,
      });
    }

    // Also surface unplugged macOS wired ports detected by networksetup so user sees ready ports
    for (const [dev, hwLabel] of hardwarePorts.entries()) {
      if (/ethernet|lan|usb/i.test(hwLabel) && !list.some((item) => item.name === dev)) {
        list.push({
          name: dev,
          hardwarePort: hwLabel,
          isWired: true,
          connected: false,
        });
      }
    }

    const cpus = os.cpus();
    const snapshot = {
      interfaces: list.sort((a, b) => Number(b.connected) - Number(a.connected)),
      defaultGatewayIp: defaultRoute.gatewayIp,
      defaultInterface: defaultRoute.iface,
      hostHardware: {
        hostname: os.hostname(),
        hardwareModel,
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
        cpuModel: cpus[0]?.model?.trim() || 'CPU',
        cpuCores: cpus.length,
        totalMemoryGb: Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 10) / 10,
      },
    };
    cachedNetworkSnapshot = snapshot;
    cachedNetworkSnapshotAt = Date.now();
    return snapshot;
  })();

  inFlightNetworkSnapshotPromise = run;
  try {
    return await run;
  } finally {
    if (inFlightNetworkSnapshotPromise === run) {
      inFlightNetworkSnapshotPromise = null;
    }
  }
}

async function pingHost(ip, timeoutMs = 220) {
  const isV6 = net.isIP(ip) === 6;
  const cmd = isV6 && process.platform === 'darwin' ? 'ping6' : 'ping';
  const args =
    process.platform === 'darwin'
      ? isV6
        ? ['-c', '1', ip]
        : ['-c', '1', '-W', String(timeoutMs), ip]
      : process.platform === 'win32'
      ? [...(isV6 ? ['-6'] : []), '-n', '1', '-w', String(timeoutMs), ip]
      : [...(isV6 ? ['-6'] : []), '-c', '1', '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), ip];
  try {
    const start = performance.now();
    const { stdout } = await execFileAsync(cmd, args, { timeout: timeoutMs + 550 });
    const elapsed = Number((performance.now() - start).toFixed(2));
    const rttMatch = stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);
    const ttlMatch = stdout.match(/(?:ttl|hlim)=(\d+)/i);
    const rttMs = rttMatch ? Number(rttMatch[1]) : elapsed;
    const ttl = ttlMatch ? Number(ttlMatch[1]) : null;
    let hops = null;
    let initialTtl = null;
    if (ttl !== null) {
      initialTtl = ttl <= 64 ? 64 : ttl <= 128 ? 128 : 255;
      hops = Math.max(0, initialTtl - ttl);
    }
    return { reachable: true, rttMs, hops, ttl, initialTtl };
  } catch {
    return { reachable: false, rttMs: null, hops: null, ttl: null, initialTtl: null };
  }
}

export async function probeTcpAlive(ip, ports = [445, 80, 9100, 22], timeoutMs = 160) {
  const start = performance.now();
  const openPorts = [];
  const rstPorts = [];

  await Promise.all(
    ports.map(
      (port) =>
        new Promise((resolve) => {
          const socket = new net.Socket();
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            socket.destroy();
            resolve();
          };
          socket.setTimeout(timeoutMs);
          socket.once('connect', () => {
            openPorts.push(port);
            finish();
          });
          socket.once('error', (err) => {
            // TCP RST proves an IP host stack is online even when firewall/OS blocks ICMP Ping
            if (err && err.code === 'ECONNREFUSED') {
              rstPorts.push(port);
            }
            finish();
          });
          socket.once('timeout', finish);
          socket.connect(port, ip);
        })
    )
  );

  const tcpAlive = openPorts.length > 0 || rstPorts.length > 0;
  const rttMs = tcpAlive ? Number((performance.now() - start).toFixed(2)) : null;
  return { tcpAlive, openPorts, rstPorts, rttMs };
}

async function readArpTable(filterInterface) {
  try {
    const { stdout } = await execFileAsync('arp', ['-a'], { timeout: 2500 });
    const entries = [];
    for (const line of stdout.split('\n')) {
      const match = line.match(
        /^(\S+)\s+\((\d+\.\d+\.\d+\.\d+)\)\s+at\s+([0-9a-f:]+|\(incomplete\))\s+on\s+(\S+)/i
      );
      if (!match) continue;
      const [, rawHost, ipAddress, rawMac, iface] = match;
      if (filterInterface && iface !== filterInterface) continue;
      if (rawMac === '(incomplete)') continue;
      const mac = normalizeMac(rawMac);
      if (!mac || mac === 'ff:ff:ff:ff:ff:ff') continue;
      if (/^(224\.|239\.|255\.)/.test(ipAddress) || ipAddress.endsWith('.255')) continue;

      entries.push({
        ipAddress,
        macAddress: mac,
        hostname: rawHost === '?' ? '' : rawHost,
        interfaceName: iface,
      });
    }
    return entries;
  } catch {
    return [];
  }
}

async function readOsRouteTable() {
  const routes = [];
  const seenCidr = new Set();
  const pushRoute = (destRaw, gatewayOrIface) => {
    if (!destRaw || destRaw === 'default') return;
    if (!destRaw.includes('/')) return;
    const c = cidrToInterval(destRaw);
    if (!c) return;
    // Skip loopback (127.x), link-local multicast/broadcast (>=224.x), or huge supernets </16
    const firstOctet = (c.networkInt >>> 24) & 255;
    if (firstOctet === 127 || firstOctet >= 224 || firstOctet === 0) return;
    if (c.prefix < 16 || c.prefix === 32) return;
    if (seenCidr.has(c.cidr)) return;
    seenCidr.add(c.cidr);
    routes.push({
      ...c,
      gatewayOrIface: String(gatewayOrIface || 'kernel route'),
    });
  };

  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('netstat', ['-rn', '-f', 'inet'], { timeout: 2200 });
      for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('Internet') || trimmed.startsWith('Destination')) continue;
        const cols = trimmed.split(/\s+/);
        if (cols.length >= 4 && cols[0].includes('/')) {
          pushRoute(cols[0], `${cols[1]} (${cols[3]})`);
        }
      }
    } else {
      const { stdout } = await execFileAsync('ip', ['route', 'show'], { timeout: 2200 });
      for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        const cols = trimmed.split(/\s+/);
        if (cols[0] && cols[0].includes('/')) {
          const devMatch = trimmed.match(/dev\s+(\S+)/);
          const viaMatch = trimmed.match(/via\s+(\S+)/);
          const desc = viaMatch
            ? `${viaMatch[1]} (${devMatch?.[1] ?? 'net'})`
            : devMatch?.[1] ?? 'direct';
          pushRoute(cols[0], desc);
        }
      }
    }
  } catch {
    // Safe fallback if OS route utility unavailable
  }
  return routes;
}

/**
 * Inspects entered IP ranges, saved ranges, host NIC subnets, OS routes, and ARP wire neighbors
 * to report all overlapping IP intervals, interconnected adjacent subnets, and multi-IP MACs.
 */
export function analyzeIpRangesAndOverlaps({
  normalizedRanges = [],
  savedRanges = [],
  interfaces = [],
  routeSubnets = [],
  arpEntries = [],
  devices = [],
  ipRangeMembership = new Map(),
  autoScannedSubnets = new Set(),
  spanCovered = false,
}) {
  const rangeOverlaps = [];

  // 1. Pairwise entered range overlaps
  for (let i = 0; i < normalizedRanges.length; i += 1) {
    for (let j = i + 1; j < normalizedRanges.length; j += 1) {
      const a = normalizedRanges[i];
      const b = normalizedRanges[j];
      const oStart = Math.max(a.fromInt, b.fromInt);
      const oEnd = Math.min(a.toInt, b.toInt);
      if (oStart <= oEnd) {
        const overlapCount = oEnd - oStart + 1;
        const kind =
          a.fromInt === b.fromInt && a.toInt === b.toInt
            ? 'exact_duplicate'
            : (a.fromInt >= b.fromInt && a.toInt <= b.toInt) ||
              (b.fromInt >= a.fromInt && b.toInt <= a.toInt)
            ? 'contained_in'
            : 'partial_overlap';
        const oFrom = intToIp(oStart);
        const oTo = intToIp(oEnd);
        rangeOverlaps.push({
          kind,
          sourceLabel: a.label,
          targetLabel: b.label,
          overlapFromIp: oFrom,
          overlapToIp: oTo,
          overlapCount,
          severity: kind === 'exact_duplicate' ? 'error' : 'warning',
          messageAr:
            kind === 'exact_duplicate'
              ? `تطابق وتكرار كامل بين «${a.label}» و«${b.label}» (${overlapCount} عنوان)`
              : kind === 'contained_in'
              ? `النطاق «${a.fromInt >= b.fromInt && a.toInt <= b.toInt ? a.label : b.label}» محتوى بالكامل داخل الآخر (${oFrom} → ${oTo} • ${overlapCount} عنوان)`
              : `تداخل جزئي بين «${a.label}» و«${b.label}» في ${overlapCount} عنوان (${oFrom} → ${oTo})`,
        });
      }
    }
  }

  // 2. Entered vs Saved SQLite ranges
  for (const sr of savedRanges) {
    let sParsed;
    try {
      sParsed = parseSingleRangeBounds(sr);
    } catch {
      continue;
    }
    for (const a of normalizedRanges) {
      if (a.fromInt === sParsed.fromInt && a.toInt === sParsed.toInt) continue;
      const oStart = Math.max(a.fromInt, sParsed.fromInt);
      const oEnd = Math.min(a.toInt, sParsed.toInt);
      if (oStart <= oEnd) {
        const overlapCount = oEnd - oStart + 1;
        rangeOverlaps.push({
          kind: 'saved_range_overlap',
          sourceLabel: a.label,
          targetLabel: `${sParsed.label} (محفوظ)`,
          overlapFromIp: intToIp(oStart),
          overlapToIp: intToIp(oEnd),
          overlapCount,
          severity: 'info',
          messageAr: `النطاق «${a.label}» يتداخل مع النطاق المحفوظ «${sParsed.label}» (${overlapCount} عنوان)`,
        });
      }
    }
  }

  // Helper to check overlap with normalizedRanges
  const findIntersectingRangeLabel = (startInt, endInt) => {
    for (const r of normalizedRanges) {
      if (Math.max(r.fromInt, startInt) <= Math.min(r.toInt, endInt)) {
        return r.label;
      }
    }
    return null;
  };

  // 3. NIC & OS Route Overlaps + Adjacent Subnet Inventory
  const subnetMap = new Map(); // cidr -> summary
  const ensureSubnet = (cidrInfo, source, relation, gatewayOrIface, overlapWithRange) => {
    const existing = subnetMap.get(cidrInfo.cidr);
    if (existing) {
      if (overlapWithRange && !existing.overlapWithRange) {
        existing.relation = 'overlaps_entered';
        existing.overlapWithRange = overlapWithRange;
      }
      return existing;
    }
    const rec = {
      cidr: cidrInfo.cidr,
      networkIp: cidrInfo.networkIp,
      networkInt: cidrInfo.networkInt,
      broadcastInt: cidrInfo.broadcastInt,
      gatewayOrIface,
      source,
      relation,
      overlapWithRange: overlapWithRange || undefined,
      activeHostsCount: 0,
      scannedAutomatically: autoScannedSubnets.has(cidrInfo.cidr),
    };
    subnetMap.set(cidrInfo.cidr, rec);
    return rec;
  };

  for (const iface of interfaces) {
    if (!iface.connected) continue;
    const addrList = iface.ipAddresses?.length
      ? iface.ipAddresses
      : iface.ipAddress
      ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
      : [];
    for (const addr of addrList) {
      const c = cidrToInterval(addr.cidr || `${addr.ipAddress}/24`);
      if (!c) continue;
      let hitRangeLabel = null;
      for (const a of normalizedRanges) {
        const oStart = Math.max(a.fromInt, c.networkInt);
        const oEnd = Math.min(a.toInt, c.broadcastInt);
        if (oStart <= oEnd) {
          hitRangeLabel = a.label;
          rangeOverlaps.push({
            kind: 'nic_subnet_overlap',
            sourceLabel: a.label,
            targetLabel: `منفذ ${iface.name} (${c.cidr})`,
            overlapFromIp: intToIp(oStart),
            overlapToIp: intToIp(oEnd),
            overlapCount: oEnd - oStart + 1,
            severity: 'info',
            messageAr: `النطاق «${a.label}» يتقاطع مع شبكة كرت الشبكة المحلي ${iface.name} (${c.cidr})`,
          });
        }
      }
      ensureSubnet(
        c,
        'nic',
        hitRangeLabel ? 'overlaps_entered' : 'local_connected',
        `${iface.hardwarePort} (${iface.name})`,
        hitRangeLabel
      );
    }
  }

  for (const rt of routeSubnets) {
    const hitLabel = findIntersectingRangeLabel(rt.networkInt, rt.broadcastInt);
    if (hitLabel && !Array.from(subnetMap.keys()).includes(rt.cidr)) {
      rangeOverlaps.push({
        kind: 'route_subnet_overlap',
        sourceLabel: hitLabel,
        targetLabel: `مسار توجيه ${rt.cidr}`,
        overlapFromIp: intToIp(rt.networkInt),
        overlapToIp: intToIp(rt.broadcastInt),
        overlapCount: rt.broadcastInt - rt.networkInt + 1,
        severity: 'info',
        messageAr: `النطاق «${hitLabel}» يتقاطع مع مسار شبكة مسجل في النظام (${rt.cidr} عبر ${rt.gatewayOrIface})`,
      });
    }
    ensureSubnet(
      rt,
      'os_route',
      hitLabel ? 'overlaps_entered' : 'adjacent_discovered',
      rt.gatewayOrIface,
      hitLabel
    );
  }

  // ARP neighbor subnets seen on wire outside/overlapping entered ranges
  for (const arp of arpEntries) {
    const ipInt = ipToInt(arp.ipAddress);
    if (ipInt === null) continue;
    const net24 = `${intToIp((ipInt & 0xffffff00) >>> 0)}/24`;
    const c = cidrToInterval(net24);
    if (!c) continue;
    const coveredByExisting = Array.from(subnetMap.values()).some(
      (s) => ipInt >= s.networkInt && ipInt <= s.broadcastInt
    );
    if (!coveredByExisting) {
      const hitLabel = findIntersectingRangeLabel(c.networkInt, c.broadcastInt);
      ensureSubnet(
        c,
        'arp_neighbor',
        hitLabel ? 'overlaps_entered' : 'adjacent_discovered',
        arp.interfaceName || 'ARP Neighbor',
        hitLabel
      );
    }
  }

  // Count live hosts per subnet cleanly
  for (const dev of devices) {
    if (dev.deviceStatus === 'offline_dormant') continue;
    const devInt = ipToInt(dev.ipAddress);
    if (devInt === null) continue;
    for (const s of subnetMap.values()) {
      if (devInt >= s.networkInt && devInt <= s.broadcastInt) {
        s.activeHostsCount += 1;
      }
    }
  }

  // 4. Multi-IP MAC conflicts (same physical MAC holding >=2 IPs across ranges/subnets)
  const byRealMac = new Map();
  const trackMac = (mac, ip, vendor, subnetLabel) => {
    const norm = normalizeMac(mac);
    if (!norm || norm === 'local' || !norm.includes(':')) return;
    if (/^(00:00:00|ff:ff:ff)/.test(norm)) return;
    const list = byRealMac.get(norm) ?? { vendor, ips: new Set(), subnets: new Set() };
    list.ips.add(ip);
    if (subnetLabel) list.subnets.add(subnetLabel);
    if (!list.vendor && vendor) list.vendor = vendor;
    byRealMac.set(norm, list);
  };

  for (const dev of devices) {
    if (dev.deviceStatus === 'offline_dormant') continue;
    trackMac(dev.macAddress, dev.ipAddress, dev.vendor, dev.subnetRange);
  }
  for (const arp of arpEntries) {
    const ipInt = ipToInt(arp.ipAddress);
    const net24 = ipInt !== null ? `${intToIp((ipInt & 0xffffff00) >>> 0)}/24` : '';
    trackMac(arp.macAddress, arp.ipAddress, lookupMacVendor(arp.macAddress), net24);
  }

  const macMultiIpConflicts = [];
  const multiMacIps = new Set();
  for (const [mac, info] of byRealMac.entries()) {
    if (info.ips.size >= 2) {
      const ips = Array.from(info.ips).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      ips.forEach((ip) => multiMacIps.add(ip));
      macMultiIpConflicts.push({
        macAddress: mac,
        vendor: info.vendor || 'جهاز متعدد العناوين',
        ipAddresses: ips,
        subnets: Array.from(info.subnets),
        warningAr: `نفس عنوان MAC (${mac}) يردّ على ${ips.length} عناوين IP (${ips.join(' ، ')}) — قد يشير لراوتر رابط بين شبكات متداخلة أو تعارض عناوين`,
      });
    }
  }

  // Unique vs raw IPs across entered ranges
  const sorted = [...normalizedRanges].sort((a, b) => a.fromInt - b.fromInt);
  const merged = [];
  for (const item of sorted) {
    const last = merged[merged.length - 1];
    if (!last || item.fromInt > last.toInt + 1) {
      merged.push({ fromInt: item.fromInt, toInt: item.toInt });
    } else {
      last.toInt = Math.max(last.toInt, item.toInt);
    }
  }
  const totalEnteredIps = normalizedRanges.reduce((acc, r) => acc + r.count, 0);
  const uniqueIpsCount = merged.reduce((acc, m) => acc + (m.toInt - m.fromInt + 1), 0);
  const overlappingIpsCount = Math.max(0, totalEnteredIps - uniqueIpsCount);
  const firstIp = sorted.length > 0 ? intToIp(sorted[0].fromInt) : null;
  const lastIp =
    sorted.length > 0 ? intToIp(Math.max(...sorted.map((s) => s.toInt))) : null;

  const overlappingDeviceIps = Array.from(
    new Set([
      ...Array.from(ipRangeMembership.entries())
        .filter(([, labels]) => labels.length > 1)
        .map(([ip]) => ip),
      ...Array.from(multiMacIps),
    ])
  );

  const discoveredAdjacentSubnets = Array.from(subnetMap.values())
    .sort((a, b) => {
      const relOrder = { overlaps_entered: 0, local_connected: 1, adjacent_discovered: 2 };
      const ra = relOrder[a.relation] ?? 9;
      const rb = relOrder[b.relation] ?? 9;
      if (ra !== rb) return ra - rb;
      return b.activeHostsCount - a.activeHostsCount;
    })
    .map(({ networkInt: _ni, broadcastInt: _bi, ...rest }) => rest);

  const summaryParts = [];
  if (rangeOverlaps.length > 0) summaryParts.push(`${rangeOverlaps.length} تداخل نطاقات/مسارات`);
  if (discoveredAdjacentSubnets.length > 0) {
    summaryParts.push(`${discoveredAdjacentSubnets.length} شبكات متصلة/مجاورة مكتشفة`);
  }
  if (macMultiIpConflicts.length > 0) {
    summaryParts.push(`${macMultiIpConflicts.length} أجهزة بـ MAC مشترك بين نطاقات`);
  }

  return {
    enteredRangesCount: normalizedRanges.length,
    totalEnteredIps,
    uniqueIpsCount,
    overlappingIpsCount,
    firstIp,
    lastIp,
    spanCovered,
    rangeOverlaps,
    discoveredAdjacentSubnets,
    macMultiIpConflicts,
    overlappingDeviceIps,
    summaryText:
      summaryParts.length > 0
        ? summaryParts.join(' • ')
        : 'لا توجد تداخلات متعارضة في النطاقات المدخلة',
  };
}

async function resolveHostnameSafe(ip, fallback = '') {
  if (fallback) return fallback;
  try {
    const res = await Promise.race([
      dns.promises.reverse(ip),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 350)),
    ]);
    return Array.isArray(res) && res[0] ? String(res[0]) : '';
  } catch {
    return '';
  }
}

const SERVICE_PORT_DEFS = [
  { port: 9100, label: 'RAW-Print:9100' },
  { port: 631, label: 'IPP:631' },
  { port: 515, label: 'LPD:515' },
  { port: 135, label: 'MSRPC:135' },
  { port: 139, label: 'NetBIOS:139' },
  { port: 445, label: 'SMB:445' },
  { port: 3389, label: 'RDP:3389' },
  { port: 5985, label: 'WinRM:5985' },
  { port: 5900, label: 'VNC:5900' },
  { port: 548, label: 'AFP:548' },
  { port: 62078, label: 'iOS-Sync:62078' },
  { port: 7000, label: 'AirPlay:7000' },
  { port: 554, label: 'RTSP:554' },
  { port: 5555, label: 'ADB:5555' },
  { port: 8008, label: 'Cast:8008' },
  { port: 8009, label: 'Cast-TLS:8009' },
  { port: 22, label: 'SSH:22' },
  { port: 23, label: 'Telnet:23' },
  { port: 80, label: 'HTTP:80' },
  { port: 443, label: 'HTTPS:443' },
  { port: 8080, label: 'HTTP-Alt:8080' },
  { port: 8443, label: 'HTTPS-Alt:8443' },
];

/**
 * Pure Node.js RFC 1002 NetBIOS Node Status (NBSTAT) UDP:137 probe.
 * Retrieves exact Windows / Samba computer name, workgroup/domain, file server role, and MAC address.
 */
function probeNetBiosName(ip, timeoutMs = 220) {
  return new Promise((resolve) => {
    const empty = { computerName: '', workgroup: '', hasFileServer: false, macAddress: '' };
    let socket;
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      try {
        socket?.close();
      } catch {
        // Ignore
      }
      resolve(res);
    };

    try {
      socket = dgram.createSocket('udp4');
      const timer = setTimeout(() => finish(empty), timeoutMs);

      // Standard 50-byte NBSTAT wildcard query packet ("*")
      const query = Buffer.from([
        0xa2, 0x48, // Transaction ID
        0x00, 0x00, // Flags
        0x00, 0x01, // Questions = 1
        0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x20, // Name length = 32
        0x43, 0x4b, // '*'
        0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
        0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
        0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
        0x00, // Null terminator
        0x00, 0x21, // Type = NBSTAT (33)
        0x00, 0x01, // Class = IN (1)
      ]);

      socket.once('message', (msg) => {
        clearTimeout(timer);
        try {
          if (msg.length < 57) return finish(empty);
          // Skip header (12 bytes) + encoded name (34 bytes) + type/class/ttl/rdlen (10 bytes) = 56
          let offset = 56;
          const numNames = msg[offset];
          offset += 1;
          let computerName = '';
          let workgroup = '';
          let hasFileServer = false;
          for (let i = 0; i < numNames && offset + 18 <= msg.length; i += 1) {
            const rawName = msg
              .subarray(offset, offset + 15)
              .toString('ascii')
              .replace(/[^\x20-\x7e]/g, '')
              .trim();
            const suffix = msg[offset + 15];
            const flags = msg.readUInt16BE(offset + 16);
            const isGroup = Boolean(flags & 0x8000);
            if (rawName && !rawName.startsWith('__MSBROWSE__')) {
              if (suffix === 0x00 && !isGroup && !computerName) {
                computerName = rawName;
              } else if (suffix === 0x00 && isGroup && !workgroup) {
                workgroup = rawName;
              } else if (suffix === 0x20 && !isGroup) {
                hasFileServer = true;
                if (!computerName) computerName = rawName;
              }
            }
            offset += 18;
          }
          let macAddress = '';
          if (offset + 6 <= msg.length) {
            const macBytes = Array.from(msg.subarray(offset, offset + 6))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join(':');
            if (macBytes !== '00:00:00:00:00:00') {
              macAddress = macBytes;
            }
          }
          finish({ computerName, workgroup, hasFileServer, macAddress });
        } catch {
          finish(empty);
        }
      });
      socket.once('error', () => {
        clearTimeout(timer);
        finish(empty);
      });
      socket.send(query, 137, ip, (err) => {
        if (err) {
          clearTimeout(timer);
          finish(empty);
        }
      });
    } catch {
      finish(empty);
    }
  });
}

/**
 * Pure Node.js SNMPv2c GET probe on UDP:161 (community 'public') for sysDescr (1.3.6.1.2.1.1.1.0)
 * and sysName (1.3.6.1.2.1.1.5.0). Immediately identifies switches, routers, printers, NAS & SNMP hosts.
 */
function probeSnmpSystemInfo(ip, timeoutMs = 220) {
  return new Promise((resolve) => {
    const empty = { sysDescr: '', sysName: '' };
    let socket;
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      try {
        socket?.close();
      } catch {
        // Ignore
      }
      resolve(res);
    };

    try {
      socket = dgram.createSocket('udp4');
      const timer = setTimeout(() => finish(empty), timeoutMs);

      // SNMPv2c GET request: community="public", varbinds=[1.3.6.1.2.1.1.1.0, 1.3.6.1.2.1.1.5.0]
      const snmpGet = Buffer.from([
        0x30, 0x39,
        0x02, 0x01, 0x01, // version = v2c (1)
        0x04, 0x06, 0x70, 0x75, 0x62, 0x6c, 0x69, 0x63, // "public"
        0xa0, 0x2c, // GetRequest-PDU
        0x02, 0x04, 0x1a, 0x2b, 0x3c, 0x4d, // request-id
        0x02, 0x01, 0x00, // error-status = 0
        0x02, 0x01, 0x00, // error-index = 0
        0x30, 0x1e, // VarBindList
        0x30, 0x0d, 0x06, 0x08, 0x2b, 0x06, 0x01, 0x02, 0x01, 0x01, 0x01, 0x00, 0x05, 0x00, // sysDescr.0
        0x30, 0x0d, 0x06, 0x08, 0x2b, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00, 0x05, 0x00, // sysName.0
      ]);

      const readBerLen = (buf, pos) => {
        if (pos >= buf.length) return null;
        const first = buf[pos];
        if ((first & 0x80) === 0) return { len: first, next: pos + 1 };
        const numBytes = first & 0x7f;
        if (numBytes === 0 || numBytes > 4 || pos + 1 + numBytes > buf.length) return null;
        let len = 0;
        for (let i = 0; i < numBytes; i += 1) {
          len = (len << 8) | buf[pos + 1 + i];
        }
        return { len, next: pos + 1 + numBytes };
      };

      const extractOidOctetString = (buf, oidBytes) => {
        const idx = buf.indexOf(oidBytes);
        if (idx < 0) return '';
        const valPos = idx + oidBytes.length;
        if (valPos >= buf.length || buf[valPos] !== 0x04) return '';
        const lenInfo = readBerLen(buf, valPos + 1);
        if (!lenInfo || lenInfo.next + lenInfo.len > buf.length) return '';
        return buf
          .subarray(lenInfo.next, lenInfo.next + lenInfo.len)
          .toString('utf8')
          .replace(/[\r\n\t]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 220);
      };

      const oidSysDescr = Buffer.from([0x06, 0x08, 0x2b, 0x06, 0x01, 0x02, 0x01, 0x01, 0x01, 0x00]);
      const oidSysName = Buffer.from([0x06, 0x08, 0x2b, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00]);

      socket.once('message', (msg) => {
        clearTimeout(timer);
        const sysDescr = extractOidOctetString(msg, oidSysDescr);
        const sysName = extractOidOctetString(msg, oidSysName);
        finish({ sysDescr, sysName });
      });
      socket.once('error', () => {
        clearTimeout(timer);
        finish(empty);
      });
      socket.send(snmpGet, 161, ip, (err) => {
        if (err) {
          clearTimeout(timer);
          finish(empty);
        }
      });
    } catch {
      finish(empty);
    }
  });
}

/**
 * Inspects an HTTPS peer TLS certificate (TCP 443 / 8443) to read exact vendor / model CN & Organization.
 */
function probeTlsCertificate(ip, port = 443, timeoutMs = 280) {
  return new Promise((resolve) => {
    const empty = { cn: '', org: '', ou: '' };
    let settled = false;
    let socket;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      try {
        socket?.destroy();
      } catch {
        // Ignore
      }
      resolve(res);
    };
    try {
      socket = tls.connect(
        {
          host: ip,
          port,
          rejectUnauthorized: false,
          timeout: timeoutMs,
        },
        () => {
          try {
            const cert = socket.getPeerCertificate();
            const subj = cert?.subject || {};
            const cn = Array.isArray(subj.CN) ? subj.CN[0] : String(subj.CN || '');
            const org = Array.isArray(subj.O) ? subj.O[0] : String(subj.O || '');
            const ou = Array.isArray(subj.OU) ? subj.OU[0] : String(subj.OU || '');
            finish({ cn: cn.trim(), org: org.trim(), ou: ou.trim() });
          } catch {
            finish(empty);
          }
        }
      );
      socket.setTimeout(timeoutMs, () => finish(empty));
      socket.once('error', () => finish(empty));
    } catch {
      finish(empty);
    }
  });
}

function probeTcpPort(ip, port, timeoutMs = 240) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, ip);
  });
}

function probeHttpBanner(ip, port, timeoutMs = 340) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    let raw = '';
    const finish = () => {
      if (settled) return;
      settled = true;
      socket.destroy();
      const serverMatch = raw.match(/^server:\s*([^\r\n]+)/im);
      const titleMatch = raw.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
      let title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
      const server = serverMatch ? serverMatch[1].trim() : '';
      if (!title || /^(index|login|home|welcome|web|default|redirect)$/i.test(title)) {
        const bodyModelMatch = raw.match(
          /(HP\s+(?:Color\s+)?(?:LaserJet|DesignJet|OfficeJet)[^<\r\n]{0,45}|Canon\s+(?:imageRUNNER|i-SENSYS)[^<\r\n]{0,45}|Ricoh\s+IM\s*[A-Z0-9-]+|Xerox\s+(?:AltaLink|VersaLink)[^<\r\n]{0,35}|Kyocera\s+TASKalfa[^<\r\n]{0,30}|bizhub\s+[A-Z0-9-]+|Zebra\s+(?:ZD|ZT|ZQ)[0-9A-Z-]+|Cisco\s+Catalyst\s+[0-9A-Z-]+|Aruba\s+(?:CX\s+)?[0-9A-Z-]+|CloudEngine\s+S[0-9A-Z-]+|TL-SG[0-9A-Z-]+|CRS[0-9A-Z-+]+|FortiSwitch\s+[0-9A-Z-]+|EX2300[0-9A-Z-]*|DGS-[0-9A-Z-]+)/i
        );
        if (bodyModelMatch) {
          title = bodyModelMatch[1].replace(/\s+/g, ' ').trim();
        }
      }
      resolve({ title, server });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.write(`GET / HTTP/1.0\r\nHost: ${ip}\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (chunk) => {
      raw += chunk.toString('utf8');
      if (raw.length >= 4096) finish();
    });
    socket.once('end', finish);
    socket.once('timeout', finish);
    socket.once('error', () => resolve({ title: '', server: '' }));
    socket.connect(port, ip);
  });
}

function probeSshBanner(ip, timeoutMs = 280) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (banner) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(banner);
    };
    socket.setTimeout(timeoutMs);
    socket.once('data', (chunk) => {
      const firstLine = chunk.toString('utf8').split(/\r?\n/)[0]?.trim() ?? '';
      finish(firstLine.startsWith('SSH-') ? firstLine : '');
    });
    socket.once('timeout', () => finish(''));
    socket.once('error', () => finish(''));
    socket.connect(22, ip);
  });
}

async function probeHostServices(ip) {
  const [openChecks, netbios, snmp] = await Promise.all([
    Promise.all(
      SERVICE_PORT_DEFS.map(async (def) => ({
        ...def,
        open: await probeTcpPort(ip, def.port),
      }))
    ),
    probeNetBiosName(ip, 210),
    probeSnmpSystemInfo(ip, 210),
  ]);
  const openPorts = openChecks.filter((c) => c.open).map((c) => c.port);

  let httpTitle = '';
  let httpServer = '';
  if (openPorts.includes(631)) {
    const ippInfo = await probeHttpBanner(ip, 631);
    httpTitle = ippInfo.title;
    httpServer = ippInfo.server;
  }
  if (!httpTitle && openPorts.includes(80)) {
    const webInfo = await probeHttpBanner(ip, 80);
    httpTitle = webInfo.title || httpTitle;
    httpServer = webInfo.server || httpServer;
  }
  if (!httpTitle && openPorts.includes(8080)) {
    const web8080 = await probeHttpBanner(ip, 8080);
    httpTitle = web8080.title || httpTitle;
    httpServer = web8080.server || httpServer;
  }
  const [sshBanner, tlsInfo] = await Promise.all([
    openPorts.includes(22) ? probeSshBanner(ip) : Promise.resolve(''),
    openPorts.includes(443)
      ? probeTlsCertificate(ip, 443)
      : openPorts.includes(8443)
      ? probeTlsCertificate(ip, 8443)
      : Promise.resolve({ cn: '', org: '', ou: '' }),
  ]);

  return {
    openPorts,
    httpTitle,
    httpServer,
    sshBanner,
    netbios,
    snmp,
    tlsInfo,
  };
}

/**
 * Accurately determines a device's real Operating System (`detectedOs` + `osFamily`) from
 * SNMP sysDescr, SSH banners, NetBIOS, TLS certs, HTTP headers, OS-specific service ports,
 * hostnames, MAC OUI vendors, and ICMP TTL. Never blindly defaults non-Apple devices to Apple/macOS.
 */
export function detectDeviceOperatingSystem({
  hostname = '',
  vendor = '',
  isGateway = false,
  isLocalHost = false,
  openPorts = [],
  httpTitle = '',
  httpServer = '',
  sshBanner = '',
  snmpDescr = '',
  tlsCn = '',
  tlsOrg = '',
  netbiosName = '',
  netbiosWorkgroup = '',
  ttl = null,
  initialTtl = null,
  hostHardware = null,
}) {
  const hostLower = String(hostname || '').toLowerCase();
  const vendorLower = String(vendor || '').toLowerCase();
  const webLower = `${httpTitle} ${httpServer}`.toLowerCase();
  const sshLower = String(sshBanner || '').toLowerCase();
  const snmpLower = String(snmpDescr || '').toLowerCase();
  const tlsLower = `${tlsCn} ${tlsOrg}`.toLowerCase();
  const allText = `${hostLower} ${vendorLower} ${webLower} ${sshLower} ${snmpLower} ${tlsLower}`;
  const effInitialTtl =
    initialTtl != null
      ? initialTtl
      : ttl != null
      ? ttl <= 64
        ? 64
        : ttl <= 128
        ? 128
        : 255
      : null;

  // 1. Local scanner host — read exact OS directly from Node.js os module
  if (isLocalHost) {
    const plat = hostHardware?.platform || os.platform();
    const rel = hostHardware?.release || os.release();
    if (plat === 'darwin') {
      return { osFamily: 'macos', detectedOs: `macOS (Darwin ${rel})` };
    }
    if (plat === 'win32') {
      return { osFamily: 'windows', detectedOs: `Windows (${rel})` };
    }
    if (plat === 'linux') {
      return { osFamily: 'linux', detectedOs: `Linux (${rel})` };
    }
    return { osFamily: 'unknown', detectedOs: `${plat} ${rel}`.trim() };
  }

  // 2. SNMP sysDescr (highest fidelity for switches, routers, printers, NAS, servers, Windows/Linux)
  if (snmpLower) {
    if (/windows/i.test(snmpLower)) {
      const isSrv = /server/i.test(snmpLower);
      const verMatch = snmpDescr.match(/Windows\s+Version\s+([\d.]+)/i);
      return {
        osFamily: 'windows',
        detectedOs: isSrv
          ? `Windows Server${verMatch ? ` (${verMatch[1]})` : ''}`
          : `Windows${verMatch ? ` (${verMatch[1]})` : ''}`,
      };
    }
    if (/cisco\s+(?:ios|nx-os|adaptive)/i.test(snmpLower)) {
      return { osFamily: 'network_os', detectedOs: 'Cisco IOS / NX-OS' };
    }
    if (/huawei|versatile routing platform|\bvrp\b/i.test(snmpLower)) {
      return { osFamily: 'network_os', detectedOs: 'Huawei VRP' };
    }
    if (/routeros|mikrotik|swos/i.test(snmpLower)) {
      return { osFamily: 'network_os', detectedOs: 'MikroTik RouterOS' };
    }
    if (/aruba|procurve|aos-cx/i.test(snmpLower)) {
      return { osFamily: 'network_os', detectedOs: 'HPE ArubaOS' };
    }
    if (/forti(?:os|gate|switch)/i.test(snmpLower)) {
      return { osFamily: 'network_os', detectedOs: 'Fortinet FortiOS' };
    }
    if (/juniper|junos/i.test(snmpLower)) {
      return { osFamily: 'network_os', detectedOs: 'Juniper Junos' };
    }
    if (/jetdirect|laserjet|designjet|canon|ricoh|xerox|kyocera|brother|epson|zebra|konica|lexmark/i.test(snmpLower)) {
      return { osFamily: 'printer_fw', detectedOs: 'نظام تشغيل طابعة شبكية (SNMP)' };
    }
    if (/synology/i.test(snmpLower)) return { osFamily: 'linux', detectedOs: 'Linux (Synology DSM)' };
    if (/qnap/i.test(snmpLower)) return { osFamily: 'linux', detectedOs: 'Linux (QNAP QTS)' };
    if (/ubuntu/i.test(snmpLower)) return { osFamily: 'linux', detectedOs: 'Ubuntu Linux' };
    if (/debian/i.test(snmpLower)) return { osFamily: 'linux', detectedOs: 'Debian Linux' };
    if (/darwin|mac\s*os/i.test(snmpLower)) return { osFamily: 'macos', detectedOs: 'macOS' };
    if (/linux/i.test(snmpLower)) return { osFamily: 'linux', detectedOs: 'Linux' };
  }

  // 3. SSH Banner (direct OS identification)
  if (sshLower) {
    if (/openssh_for_windows|windows/i.test(sshLower)) {
      return { osFamily: 'windows', detectedOs: 'Windows (OpenSSH)' };
    }
    if (/ubuntu/i.test(sshLower)) return { osFamily: 'linux', detectedOs: 'Ubuntu Linux' };
    if (/debian/i.test(sshLower)) return { osFamily: 'linux', detectedOs: 'Debian Linux' };
    if (/rhel|centos|fedora|rocky|alma/i.test(sshLower)) {
      return { osFamily: 'linux', detectedOs: 'Enterprise Linux' };
    }
    if (/freebsd/i.test(sshLower)) return { osFamily: 'linux', detectedOs: 'FreeBSD' };
    if (/cisco/i.test(sshLower)) return { osFamily: 'network_os', detectedOs: 'Cisco IOS' };
    if (/rosssh|mikrotik/i.test(sshLower)) return { osFamily: 'network_os', detectedOs: 'MikroTik RouterOS' };
    if (/huawei/i.test(sshLower)) return { osFamily: 'network_os', detectedOs: 'Huawei VRP' };
    if (/dropbear/i.test(sshLower)) {
      return { osFamily: isGateway ? 'network_os' : 'embedded', detectedOs: 'Embedded Linux (Dropbear)' };
    }
  }

  // 4. Definitive Windows indicators (MSRPC 135, RDP 3389, WinRM 5985, Microsoft-IIS/HTTPAPI, NetBIOS, TTL=128)
  const hasWindowsPort =
    openPorts.includes(135) || openPorts.includes(3389) || openPorts.includes(5985);
  const hasMicrosoftHttp = /microsoft-iis|microsoft-httpapi|winrm/i.test(webLower);
  const hasWindowsHostPattern = /^(desktop-|laptop-|win-|pc-|dc\d|ad-|srv-?win)/i.test(
    netbiosName || hostLower
  );
  const hasNetBiosWindows =
    Boolean(netbiosName) &&
    !/macbook|imac|iphone|ipad|synology|qnap|ubuntu|debian|linux|samba/i.test(allText) &&
    (effInitialTtl === 128 || openPorts.includes(445) || openPorts.includes(139) || hasWindowsHostPattern);

  if (
    hasWindowsPort ||
    hasMicrosoftHttp ||
    hasNetBiosWindows ||
    (effInitialTtl === 128 && !/printer|laserjet|canon|epson|brother|ricoh|xerox|kyocera/i.test(allText))
  ) {
    const isWinServer =
      /^(srv|server|dc\d|ad-|sql|exch|fileserver)/i.test(netbiosName || hostLower) ||
      /windows\s*server|iis/i.test(`${webLower} ${tlsLower}`);
    const via = openPorts.includes(3389)
      ? 'RDP/SMB'
      : openPorts.includes(135)
      ? 'MSRPC'
      : netbiosName
      ? `NetBIOS${netbiosWorkgroup ? `/${netbiosWorkgroup}` : ''}`
      : effInitialTtl === 128
      ? `TTL=${ttl ?? 128}`
      : 'Windows';
    return {
      osFamily: 'windows',
      detectedOs: isWinServer ? `Windows Server (${via})` : `Windows (${via})`,
    };
  }

  // 5. Definitive Apple iOS / iPadOS (port 62078 iphone-sync OR iphone/ipad hostname)
  if (
    openPorts.includes(62078) ||
    /\b(iphone|ipad|ipod)\b/i.test(`${hostLower} ${tlsLower}`)
  ) {
    return { osFamily: 'ios', detectedOs: 'iOS / iPadOS (Apple)' };
  }

  // 6. Definitive Apple macOS (AFP 548, AirPlay 7000 on Mac, Mac hostname, or Apple OUI with macOS signals)
  const isAppleVendor = vendorLower.includes('apple');
  const isMacHostname = /\b(macbook|imac|mac-?mini|mac-?studio|mac-?pro)\b/i.test(
    `${hostLower} ${tlsLower} ${netbiosName.toLowerCase()}`
  );
  if (
    openPorts.includes(548) ||
    isMacHostname ||
    (isAppleVendor && (openPorts.includes(7000) || openPorts.includes(5900) || openPorts.includes(445)))
  ) {
    return { osFamily: 'macos', detectedOs: 'macOS (Apple)' };
  }
  if (isAppleVendor && !isGateway) {
    return { osFamily: 'macos', detectedOs: 'Apple (macOS / iOS)' };
  }

  // 7. Definitive Android / Google Cast / Mobile
  const isAndroidVendor =
    /samsung|xiaomi|redmi|poco|oppo|oneplus|realme|vivo|motorola|google \(pixel/i.test(vendorLower);
  if (
    openPorts.includes(5555) ||
    openPorts.includes(8008) ||
    openPorts.includes(8009) ||
    /\b(android|galaxy|pixel|redmi|xiaomi|oneplus|huawei-?p|mate\d|honor|oppo|realme)\b/i.test(hostLower) ||
    (isAndroidVendor && !openPorts.includes(9100) && !openPorts.includes(515))
  ) {
    return { osFamily: 'android', detectedOs: 'Android' };
  }

  // 8. Printers Firmware
  const hasPrinterSignal =
    openPorts.includes(9100) ||
    openPorts.includes(515) ||
    /printer|laserjet|designjet|officejet|deskjet|canon|epson|brother|ricoh|xerox|kyocera|konica|lexmark|zebra|jetdirect/i.test(
      allText
    );
  if (hasPrinterSignal) {
    return { osFamily: 'printer_fw', detectedOs: 'نظام تشغيل طابعة شبكية' };
  }

  // 9. IP Cameras / Embedded Linux
  if (
    openPorts.includes(554) ||
    /hikvision|dahua|axis communications|ip.?cam|nvr|dvr/i.test(allText)
  ) {
    return { osFamily: 'embedded', detectedOs: 'Embedded Linux (IP Camera / NVR)' };
  }

  // 10. Network Infrastructure OS (Cisco, Huawei, Aruba, UniFi, MikroTik, Fortinet, TP-Link, D-Link, Netgear, TTL=255)
  const isNetworkVendor =
    /cisco|aruba|procurve|ubiquiti|unifi|huawei|tp-link|mikrotik|fortinet|juniper|d-link|netgear|linksys|zyxel/i.test(
      vendorLower
    );
  if (isGateway || isNetworkVendor || effInitialTtl === 255) {
    const netOsLabel = vendorLower.includes('cisco')
      ? 'Cisco IOS'
      : vendorLower.includes('huawei')
      ? 'Huawei VRP'
      : vendorLower.includes('mikrotik')
      ? 'MikroTik RouterOS'
      : vendorLower.includes('aruba') || vendorLower.includes('procurve')
      ? 'HPE ArubaOS'
      : vendorLower.includes('fortinet')
      ? 'Fortinet FortiOS'
      : vendorLower.includes('ubiquiti')
      ? 'UniFi OS'
      : vendorLower.includes('juniper')
      ? 'Juniper Junos'
      : isGateway
      ? 'نظام توجيه الشبكة (Router OS)'
      : `نظام جهاز شبكة${effInitialTtl === 255 ? ' (TTL=255)' : ''}`;
    return { osFamily: 'network_os', detectedOs: netOsLabel };
  }

  // 11. Linux / NAS / Hypervisor / IoT
  if (/synology/i.test(allText)) return { osFamily: 'linux', detectedOs: 'Linux (Synology DSM)' };
  if (/qnap/i.test(allText)) return { osFamily: 'linux', detectedOs: 'Linux (QNAP QTS)' };
  if (/esxi|vmware/i.test(allText)) return { osFamily: 'linux', detectedOs: 'VMware ESXi / Virtual' };
  if (/proxmox/i.test(allText)) return { osFamily: 'linux', detectedOs: 'Linux (Proxmox VE)' };
  if (/raspberry pi/i.test(allText)) return { osFamily: 'linux', detectedOs: 'Raspberry Pi OS (Linux)' };
  if (/espressif|tuya/i.test(allText)) return { osFamily: 'embedded', detectedOs: 'Embedded / IoT' };

  if (
    openPorts.includes(22) ||
    /apache|nginx|ubuntu|debian|centos|fedora|linux/i.test(webLower)
  ) {
    return { osFamily: 'linux', detectedOs: `Linux / Unix${ttl != null ? ` (TTL=${ttl})` : ''}` };
  }

  // 12. TTL-based fallback when all ports are firewalled (NEVER falsely guess Apple!)
  if (effInitialTtl === 64) {
    return {
      osFamily: 'linux',
      detectedOs: `Linux / Unix / جهاز ذكي (TTL=${ttl ?? 64})`,
    };
  }

  return { osFamily: 'unknown', detectedOs: 'نظام تشغيل غير محدد (منافذ مغلقة)' };
}

export function classifyDiscoveredDevice({
  hostname = '',
  vendor = '',
  macAddress = '',
  isGateway = false,
  isLocalHost = false,
  openPorts = [],
  httpTitle = '',
  httpServer = '',
  sshBanner = '',
  snmpDescr = '',
  snmpName = '',
  tlsCn = '',
  tlsOrg = '',
  netbiosName = '',
  netbiosWorkgroup = '',
  ttl = null,
  initialTtl = null,
  hostHardware = null,
}) {
  const effectiveHostname = hostname || netbiosName || snmpName || '';
  const hostLower = String(effectiveHostname || '').toLowerCase();
  const vendorLower = String(vendor || '').toLowerCase();
  const webText = `${httpTitle} ${httpServer} ${snmpDescr} ${tlsCn} ${tlsOrg}`.toLowerCase();
  const sshLower = String(sshBanner || '').toLowerCase();

  const portLabels = SERVICE_PORT_DEFS.filter((d) => openPorts.includes(d.port)).map(
    (d) => d.label
  );
  if (snmpDescr || snmpName) portLabels.push('SNMP:161');
  if (netbiosName) portLabels.push('NBSTAT:137');

  const osInfo = detectDeviceOperatingSystem({
    hostname: effectiveHostname,
    vendor,
    isGateway,
    isLocalHost,
    openPorts,
    httpTitle,
    httpServer,
    sshBanner,
    snmpDescr,
    tlsCn,
    tlsOrg,
    netbiosName,
    netbiosWorkgroup,
    ttl,
    initialTtl,
    hostHardware,
  });

  // Extract explicit hardware model hint if present in SNMP, HTTP title, TLS cert, or local sysctl
  const rawModelCandidate =
    hostHardware?.hardwareModel ||
    (snmpDescr ? snmpDescr.slice(0, 90) : '') ||
    httpTitle ||
    (tlsCn && !/^\d+\.\d+\.\d+\.\d+$/.test(tlsCn) && !/localhost/i.test(tlsCn) ? tlsCn : '') ||
    '';

  if (isGateway) {
    return {
      deviceCategory: 'router',
      detectedOs: osInfo.detectedOs,
      osFamily: osInfo.osFamily,
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels.length > 0 ? portLabels : ['Gateway'],
      detectedDetails:
        snmpDescr || httpTitle || httpServer
          ? `بوابة الشبكة الرئيسية (${snmpDescr || httpTitle || httpServer})`
          : `بوابة الشبكة الرئيسية — ${osInfo.detectedOs}`,
    };
  }

  if (isLocalHost) {
    const hwSummary = [
      hostHardware?.hardwareModel,
      osInfo.detectedOs,
      hostHardware?.cpuCores ? `${hostHardware.cpuCores} Cores` : '',
      hostHardware?.totalMemoryGb ? `${hostHardware.totalMemoryGb}GB RAM` : '',
    ]
      .filter(Boolean)
      .join(' • ');
    return {
      deviceCategory: 'computer',
      detectedOs: osInfo.detectedOs,
      osFamily: osInfo.osFamily,
      hardwareModel: hostHardware?.hardwareModel || '',
      detectedServices: ['Local-Host'],
      detectedDetails: `جهاز الكمبيوتر الحالي (${hwSummary})`,
    };
  }

  // 1. Printers & MFPs
  const hasPrinterPort = openPorts.includes(9100) || openPorts.includes(515);
  const hasIppWithPrinterHint =
    openPorts.includes(631) &&
    osInfo.osFamily !== 'macos' &&
    osInfo.osFamily !== 'windows' &&
    !/ubuntu|debian|centos|fedora|workstation|macbook|imac/i.test(`${hostLower} ${sshLower}`);
  const printerPattern =
    /laserjet|designjet|plotter|officejet|deskjet|inkjet|ecotank|workforce|i-sensys|pixma|imagerunner|bizhub|altalink|versalink|taskalfa|zebra|zd421|zt411|zpl|mfc-|hl-|dcp-|ms622|printer|jetdirect|epson|canon|brother|xerox|ricoh|kyocera|konica|lexmark/i;

  if (
    hasPrinterPort ||
    hasIppWithPrinterHint ||
    printerPattern.test(webText) ||
    printerPattern.test(vendorLower) ||
    /^(prt|print|plotter|zebra|npi[0-9a-f]|canon|epson|brother|xerox|ricoh|kyocera|hp-?laser|hp-?design)/i.test(
      hostLower
    )
  ) {
    const protoSummary = portLabels.length > 0 ? portLabels.join(', ') : vendor || 'OUI/Hostname';
    const modelHint = httpTitle || snmpDescr || httpServer || vendor || 'طابعة شبكية';
    return {
      deviceCategory: 'printer',
      detectedOs: osInfo.osFamily === 'printer_fw' ? osInfo.detectedOs : 'نظام تشغيل طابعة شبكية',
      osFamily: 'printer_fw',
      hardwareModel: httpTitle || snmpDescr || '',
      detectedServices: portLabels,
      detectedDetails: `طابعة شبكية — ${modelHint} (${protoSummary})`,
    };
  }

  // 2. IP Cameras / Surveillance NVR
  if (
    openPorts.includes(554) ||
    /hikvision|dahua|axis communications|ip.?cam|nvr|dvr/i.test(`${hostLower} ${vendorLower} ${webText}`)
  ) {
    return {
      deviceCategory: 'camera',
      detectedOs: osInfo.detectedOs,
      osFamily: 'embedded',
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `كاميرا مراقبة / NVR — ${httpTitle || vendor || osInfo.detectedOs}`,
    };
  }

  // 3. Mobile / Tablets (iOS iPhone/iPad & Android phones/tablets — NEVER misclassify as MacBook!)
  if (
    osInfo.osFamily === 'ios' ||
    osInfo.osFamily === 'android'
  ) {
    return {
      deviceCategory: 'mobile',
      detectedOs: osInfo.detectedOs,
      osFamily: osInfo.osFamily,
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `${osInfo.osFamily === 'ios' ? 'جهاز محمول Apple (iPhone / iPad)' : 'جهاز محمول / ذكي Android'} — ${osInfo.detectedOs}${
        vendor && !vendor.includes('غير مسجل') ? ` • ${vendor}` : ''
      }`,
    };
  }

  // 4. Wi-Fi Access Points
  if (
    /unifi.*(?:u6|uap|ap)|aruba.*ap|access.?point|^ap[-_]|u6-|uap-/i.test(
      `${hostLower} ${webText}`
    ) &&
    !openPorts.includes(445) &&
    !openPorts.includes(3389)
  ) {
    return {
      deviceCategory: 'wifiAp',
      detectedOs: osInfo.detectedOs,
      osFamily: 'network_os',
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `نقطة وصول لاسلكية — ${httpTitle || snmpDescr || vendor}`,
    };
  }

  // 5. Switches & Routers / Firewalls
  const switchPattern =
    /switch|catalyst|procurve|aruba.*cx|cloudengine|s5735|s6730|omada|tl-sg|usw-pro|fortiswitch|fs-124|crs328|juniper|junos|ex2300|dgs-1210|^sw[-_0-9]/i;
  const routerPattern = /fortigate|routeros|gateway|router|isr43|cisco.*ios.*router/i;

  if (
    (switchPattern.test(`${hostLower} ${webText} ${sshLower}`) ||
      routerPattern.test(`${hostLower} ${webText} ${sshLower}`)) &&
    !openPorts.includes(445) &&
    !openPorts.includes(3389) &&
    !openPorts.includes(135)
  ) {
    const isSwitch = switchPattern.test(`${hostLower} ${webText} ${sshLower}`);
    const isFwOrRouter = !isSwitch && routerPattern.test(`${hostLower} ${webText} ${vendorLower}`);
    return {
      deviceCategory: isFwOrRouter ? 'router' : 'switch',
      detectedOs: osInfo.detectedOs,
      osFamily: 'network_os',
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `${isFwOrRouter ? 'جهاز توجيه / حماية' : 'سويتش شبكة'} — ${
        snmpDescr || httpTitle || vendor
      } (${osInfo.detectedOs})`,
    };
  }

  // 6. Servers / NAS / Hypervisors
  if (
    /^(srv|server|nas|esxi|proxmox|synology|qnap|dc\d|ad-|fileserver|db-|sql)/i.test(hostLower) ||
    /synology|qnap|esxi|proxmox|idrac|ilo|supermicro|windows\s*server/i.test(
      `${vendorLower} ${webText} ${osInfo.detectedOs}`
    )
  ) {
    return {
      deviceCategory: 'server',
      detectedOs: osInfo.detectedOs,
      osFamily: osInfo.osFamily,
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `خادم شبكة — ${osInfo.detectedOs}${
        httpTitle || sshBanner || vendor ? ` • ${httpTitle || sshBanner || vendor}` : ''
      }`,
    };
  }

  // 7. Computers / Workstations / Laptops (Windows, Linux, macOS — NO blind `.local` rule!)
  const hasWorkstationPort =
    openPorts.includes(135) ||
    openPorts.includes(139) ||
    openPorts.includes(3389) ||
    openPorts.includes(5985) ||
    openPorts.includes(445) ||
    openPorts.includes(5900) ||
    openPorts.includes(548) ||
    Boolean(netbiosName) ||
    /ubuntu|debian|windows|openssh_for_windows|darwin|macos/i.test(sshLower);
  const computerVendorPattern =
    /apple|dell|lenovo|hewlett packard \(hp\)$|intel corporate|asus|acer|microsoft|realtek|micro-star|gigabyte|asrock|vmware|virtualbox|qemu|raspberry pi/i;
  const computerHostPattern =
    /^(desktop-|laptop-|nb-|pc-|ws-|workstation|win-|imac|macbook|mac-?mini|mac-?pro|mac-?studio|optiplex|latitude|precision|prodesk|elitedesk|elitebook|proone|thinkpad|thinkcentre|thinkstation|surface|veriton|expertcenter|ubuntu|debian|fedora)/i;

  if (
    hasWorkstationPort ||
    osInfo.osFamily === 'windows' ||
    osInfo.osFamily === 'macos' ||
    computerVendorPattern.test(vendorLower) ||
    computerHostPattern.test(hostLower) ||
    /optiplex|latitude|precision|prodesk|elitedesk|elitebook|proone|thinkpad|thinkcentre|thinkstation|imac|macbook|surface|veriton|expertcenter/i.test(
      `${hostLower} ${webText}`
    )
  ) {
    const detailParts = [
      osInfo.detectedOs,
      netbiosWorkgroup ? `النطاق: ${netbiosWorkgroup}` : '',
      httpTitle ? httpTitle : '',
      sshBanner ? sshBanner.replace(/^SSH-2\.0-/, '') : '',
    ].filter(Boolean);
    const detailSuffix = portLabels.length > 0 ? ` [${portLabels.join(', ')}]` : '';
    return {
      deviceCategory: 'computer',
      detectedOs: osInfo.detectedOs,
      osFamily: osInfo.osFamily,
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `${detailParts.join(' • ')}${detailSuffix}`,
    };
  }

  // 8. Known Network Equipment Vendor fallback (Switch / Infrastructure)
  if (
    macAddress &&
    /cisco|aruba|procurve|huawei|tp-link|ubiquiti|mikrotik|fortinet|juniper|d-link|netgear|linksys|zyxel/i.test(
      vendorLower
    )
  ) {
    return {
      deviceCategory: 'switch',
      detectedOs: osInfo.detectedOs,
      osFamily: 'network_os',
      hardwareModel: rawModelCandidate,
      detectedServices: portLabels,
      detectedDetails: `سويتش / جهاز بنية تحتية (${vendor}) — ${osInfo.detectedOs}${
        httpTitle ? ` • ${httpTitle}` : ''
      }`,
    };
  }

  return {
    deviceCategory: 'unknown',
    detectedOs: osInfo.detectedOs,
    osFamily: osInfo.osFamily,
    hardwareModel: rawModelCandidate,
    detectedServices: portLabels,
    detectedDetails:
      [osInfo.detectedOs, httpTitle || httpServer || sshBanner, portLabels.join(', ')]
        .filter(Boolean)
        .join(' • ') ||
      vendor ||
      '',
  };
}

const VENDOR_MATCH_ALIASES = [
  ['hp', 'hewlett', 'packard', 'procurve', 'prodesk', 'elitedesk', 'elitebook', 'proone', 'laserjet', 'designjet'],
  ['aruba', 'hpe'],
  ['cisco', 'catalyst'],
  ['ubiquiti', 'unifi', 'ubnt'],
  ['huawei', 'cloudengine'],
  ['tp-link', 'tplink', 'omada'],
  ['mikrotik', 'routeros', 'swos'],
  ['fortinet', 'fortiswitch', 'fortigate'],
  ['juniper', 'junos'],
  ['d-link', 'dlink'],
  ['dell', 'optiplex', 'latitude', 'precision'],
  ['lenovo', 'thinkpad', 'thinkcentre', 'thinkstation'],
  ['apple', 'macbook', 'imac', 'mac mini', 'mac studio', 'mac pro'],
  ['asus', 'expertcenter'],
  ['acer', 'veriton'],
  ['microsoft', 'surface'],
  ['linux', 'ubuntu', 'debian', 'raspberry pi', 'fedora', 'centos'],
  ['samsung', 'galaxy'],
  ['xiaomi', 'redmi', 'poco'],
  ['google', 'pixel', 'chromecast'],
  ['synology', 'qnap'],
  ['hikvision', 'dahua', 'axis'],
  ['canon', 'imagerunner', 'i-sensys'],
  ['ricoh', 'im c'],
  ['xerox', 'altalink', 'versalink'],
  ['kyocera', 'taskalfa'],
  ['konica', 'minolta', 'bizhub'],
  ['zebra', 'zd421', 'zt411'],
  ['epson', 'ecotank', 'workforce'],
  ['brother', 'mfc-'],
  ['lexmark', 'ms622'],
];

function normalizeVendorTokens(text) {
  const lower = String(text || '').toLowerCase();
  const matchedGroups = [];
  for (const group of VENDOR_MATCH_ALIASES) {
    if (group.some((alias) => lower.includes(alias))) {
      matchedGroups.push(group[0]);
    }
  }
  return matchedGroups;
}

function resolveCatalogEntryOsFamily(entry) {
  const osText = String(entry?.computerSpecs?.os || '').toLowerCase();
  const mfgLower = String(entry?.manufacturer || '').toLowerCase();
  const modelLower = String(entry?.modelName || '').toLowerCase();
  if (osText.includes('macos') || mfgLower.includes('apple') || /macbook|imac/i.test(modelLower)) {
    return 'macos';
  }
  if (osText.includes('windows') || mfgLower.includes('microsoft')) {
    return 'windows';
  }
  if (osText.includes('linux') || osText.includes('ubuntu') || mfgLower.includes('linux')) {
    return 'linux';
  }
  return 'any';
}

/**
 * OS-aware, zero-false-positive hardware matcher:
 * Matches a discovered network device to the Hardware Library ONLY when supported by genuine
 * model, vendor, or OS evidence. Strictly prevents Windows/Linux/Android/unknown devices from
 * ever falsely matching Apple/macOS presets (or any mismatched vendor/OS).
 */
export function matchCatalogPresetForDevice(
  {
    vendor = '',
    deviceCategory = 'unknown',
    detectedOs = '',
    osFamily = 'unknown',
    detectedDetails = '',
    hostname = '',
    httpTitle = '',
    httpServer = '',
    sshBanner = '',
    hardwareModel = '',
  },
  catalogList = []
) {
  const emptyResult = {
    catalogEntry: null,
    confidence: null,
    matchedModelName: '',
    matchedManufacturer: '',
    matchedPartNumber: '',
    matchedSpecsSummary: '',
  };

  if (!Array.isArray(catalogList) || catalogList.length === 0) {
    return emptyResult;
  }

  // Mobile phones/tablets and IP cameras should NEVER be falsely matched to desktop PCs/MacBooks
  if (deviceCategory === 'mobile' || deviceCategory === 'camera' || osFamily === 'ios' || osFamily === 'android') {
    return emptyResult;
  }

  const combinedText = [
    hostname,
    detectedDetails,
    detectedOs,
    httpTitle,
    httpServer,
    sshBanner,
    hardwareModel,
    vendor,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const deviceVendorGroups = normalizeVendorTokens(`${vendor} ${combinedText}`);
  const hasPositiveAppleEvidence =
    osFamily === 'macos' ||
    deviceVendorGroups.includes('apple') ||
    /\b(apple|macbook|imac|mac-?mini|mac-?studio|mac-?pro|macos|darwin)\b/i.test(combinedText);

  const stopWords = new Set([
    'pro',
    'max',
    'gen',
    'plus',
    'port',
    'switch',
    'network',
    'printer',
    'laser',
    'color',
    'mono',
    'desktop',
    'laptop',
    'workstation',
    'business',
    'enterprise',
    'smart',
    'series',
    'class4',
    'gigabit',
    'dual',
    'single',
    'indoor',
    'tower',
    'all',
    'one',
    'for',
    'with',
    'the',
    'and',
    'inc',
    'ltd',
    'systems',
    'technologies',
    'silicon',
    'intel',
    'core',
  ]);

  let bestEntry = null;
  let bestScore = 0;
  let bestHasExactModelHit = false;
  let bestHasVendorHit = false;
  let bestHasOsMatch = false;

  for (const entry of catalogList) {
    const entryType = String(entry.type || '');
    const entryBase = String(entry.baseElementType || entryType);
    const matchesCategory =
      deviceCategory &&
      deviceCategory !== 'unknown' &&
      (entryType === deviceCategory ||
        entryBase === deviceCategory ||
        (deviceCategory === 'router' && entryType === 'router'));

    // Strictly avoid cross-category false matches (e.g. matching an HP Printer to an HP Computer!)
    if (
      deviceCategory &&
      deviceCategory !== 'unknown' &&
      !matchesCategory &&
      !(deviceCategory === 'router' && entryBase === 'switch')
    ) {
      continue;
    }

    const entryOsFamily = resolveCatalogEntryOsFamily(entry);
    const entryVendorGroups = normalizeVendorTokens(`${entry.manufacturer} ${entry.modelName}`);
    const entryIsApple = entryOsFamily === 'macos' || entryVendorGroups.includes('apple');

    // HARD RULE 1: Never match Apple / macOS catalog entries unless device has positive Apple/macOS evidence
    if (entryIsApple && !hasPositiveAppleEvidence) {
      continue;
    }

    // HARD RULE 2: Respect OS family strictly for computers (Windows never matches macOS/Linux; Linux never matches macOS/Windows)
    if (deviceCategory === 'computer' && osFamily && osFamily !== 'unknown') {
      if (osFamily === 'windows' && entryOsFamily !== 'windows' && entryOsFamily !== 'any') {
        continue;
      }
      if (osFamily === 'macos' && entryOsFamily !== 'macos') {
        continue;
      }
      if (osFamily === 'linux' && entryOsFamily !== 'linux' && entryOsFamily !== 'any') {
        continue;
      }
    }

    // HARD RULE 3: If device has an identified real brand vendor, never match a contradicting brand!
    const genericComponentVendors = new Set(['linux']);
    const concreteDeviceVendors = deviceVendorGroups.filter((v) => !genericComponentVendors.has(v));
    const hasVendorOverlap =
      concreteDeviceVendors.length > 0 &&
      entryVendorGroups.some((g) => concreteDeviceVendors.includes(g));
    if (
      concreteDeviceVendors.length > 0 &&
      entryVendorGroups.length > 0 &&
      !hasVendorOverlap &&
      !(osFamily === 'linux' && entryOsFamily === 'linux')
    ) {
      continue;
    }

    let score = matchesCategory ? 30 : 0;
    let hasExactModelHit = false;
    let hasVendorHit = false;
    let hasOsMatch = false;

    const partNo = String(entry.partNumber || '').trim().toLowerCase();
    if (partNo.length >= 4 && combinedText.includes(partNo)) {
      score += 130;
      hasExactModelHit = true;
    }

    const modelTokens = String(entry.modelName || '')
      .toLowerCase()
      .split(/[\s/(),"]+/)
      .filter((tok) => tok.length >= 3 && !stopWords.has(tok));

    for (const tok of modelTokens) {
      if (combinedText.includes(tok)) {
        const isDistinctiveModelCode = /\d/.test(tok) || tok.length >= 6;
        score += isDistinctiveModelCode ? 85 : 35;
        if (isDistinctiveModelCode) hasExactModelHit = true;
      }
    }

    if (
      deviceVendorGroups.length > 0 &&
      entryVendorGroups.some((g) => deviceVendorGroups.includes(g))
    ) {
      score += 50;
      hasVendorHit = true;
    }

    if (
      deviceCategory === 'computer' &&
      osFamily !== 'unknown' &&
      entryOsFamily === osFamily
    ) {
      score += 35;
      hasOsMatch = true;
    }

    // Form-factor / subtype refinement boosts
    const entryText = `${entry.modelName} ${entry.specsSummary || ''}`.toLowerCase();
    if (deviceCategory === 'computer') {
      if (/laptop|notebook|elitebook|thinkpad|latitude|macbook|surface|nb-/i.test(combinedText)) {
        if (/laptop|thinkpad|latitude|elitebook|macbook|surface/i.test(entryText)) score += 32;
      } else if (/imac|all-in-one|aio|proone/i.test(combinedText)) {
        if (/imac|all-in-one|aio|proone/i.test(entryText)) score += 32;
      } else if (/precision|thinkstation|workstation|\bz2\b|\bz4\b|cad/i.test(combinedText)) {
        if (/precision|thinkstation|z2|workstation/i.test(entryText)) score += 28;
      }
    } else if (deviceCategory === 'printer') {
      if (/plotter|designjet|a0|a1/i.test(combinedText) && /plotter|designjet/i.test(entryText)) {
        score += 45;
      } else if (/zebra|barcode|thermal|zpl|zd4|zt4/i.test(combinedText) && /zebra|barcode/i.test(entryText)) {
        score += 45;
      } else if (/a3|copier|imagerunner|taskalfa|bizhub|altalink|im c/i.test(combinedText) && /\ba3\b/i.test(entryText)) {
        score += 30;
      } else if (/color|ملون/i.test(combinedText) && /color|ملون/i.test(entryText)) {
        score += 18;
      }
    } else if (deviceCategory === 'switch') {
      if (/48p|48g|48-port|48t/i.test(combinedText) && /48/.test(entryText)) score += 28;
      if (/24p|24g|24-port|24t/i.test(combinedText) && /24/.test(entryText)) score += 24;
      if (/core|fiber|sfp\+|9500|6300|6730/i.test(combinedText) && /core|fiber|sfp/i.test(entryText)) {
        score += 30;
      }
      if (/poe/i.test(combinedText) && /poe/i.test(entryText)) score += 12;
    }

    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
      bestHasExactModelHit = hasExactModelHit;
      bestHasVendorHit = hasVendorHit;
      bestHasOsMatch = hasOsMatch;
    }
  }

  // Require real evidence (exact model hit OR vendor hit, or Linux workstation exact OS match).
  // Never blindly auto-stamp an unrelated brand/model purely because two devices share a category!
  if (!bestEntry || (!bestHasExactModelHit && !bestHasVendorHit && !(osFamily === 'linux' && bestHasOsMatch))) {
    return emptyResult;
  }

  const confidence = bestHasExactModelHit
    ? 'exact'
    : bestHasVendorHit
    ? 'vendor_type'
    : 'os_category';

  return {
    catalogEntry: bestEntry,
    confidence,
    matchedModelName: String(bestEntry.modelName || ''),
    matchedManufacturer: String(bestEntry.manufacturer || ''),
    matchedPartNumber: String(bestEntry.partNumber || ''),
    matchedSpecsSummary: String(bestEntry.specsSummary || ''),
  };
}

export async function performLanScan({
  preferredInterface,
  triggerType = 'manual',
  customRanges = [],
  scanMode = 'fast',
  spanAllBetween = false,
  includeOverlappingSubnets = true,
  db,
  actor = null,
}) {
  const startedAt = new Date().toISOString();
  const [snapshot, routeSubnets, preArpEntries] = await Promise.all([
    getNetworkInterfacesSnapshot(),
    readOsRouteTable(),
    readArpTable(),
  ]);

  const connectedIfaces = snapshot.interfaces.filter((i) => i.connected);
  const primaryIface =
    connectedIfaces.find((i) => i.name === preferredInterface) ??
    connectedIfaces.find((i) => i.isWired) ??
    connectedIfaces.find((i) => i.name === snapshot.defaultInterface) ??
    connectedIfaces[0];

  const hasCustomRanges = Array.isArray(customRanges) && customRanges.length > 0;
  if (!primaryIface && !hasCustomRanges) {
    throw new Error('لا توجد واجهة شبكة متصلة حالياً لإجراء المسح');
  }

  const probeTargets = new Map(); // ip -> { rangeLabel }
  let effectiveTriggerType = triggerType;
  let normalizedRanges = [];
  let summaryCidr = primaryIface?.cidr ?? 'Multi-Range';
  let ipRangeMembership = new Map();
  const autoScannedSubnets = new Set();

  if (hasCustomRanges) {
    const parsed = parseAndExpandIpRanges(customRanges, 8192, { spanAllBetween });
    normalizedRanges = parsed.normalizedRanges;
    ipRangeMembership = parsed.ipRangeMembership;
    summaryCidr = parsed.summaryCidr;
    effectiveTriggerType = 'manual_range';
    for (const item of parsed.expandedIps) {
      probeTargets.set(item.ip, { rangeLabel: item.rangeLabel });
    }

    // Automatically inspect & probe overlapping/adjacent local NIC, OS-route, and ARP subnets when requested
    if (includeOverlappingSubnets) {
      let extraBudget = Math.min(1024, Math.max(0, 8192 - probeTargets.size));
      const candidateSubnets = [];

      for (const iface of connectedIfaces) {
        const addrList = iface.ipAddresses?.length
          ? iface.ipAddresses
          : iface.ipAddress
          ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
          : [];
        for (const addr of addrList) {
          const c = cidrToInterval(addr.cidr || `${addr.ipAddress}/24`);
          if (c) candidateSubnets.push({ ...c, srcLabel: `شبكة متداخلة ${c.cidr} (${iface.name})` });
        }
      }
      for (const arp of preArpEntries) {
        const ipInt = ipToInt(arp.ipAddress);
        if (ipInt === null) continue;
        const c = cidrToInterval(`${intToIp((ipInt & 0xffffff00) >>> 0)}/24`);
        if (c) candidateSubnets.push({ ...c, srcLabel: `شبكة مجاورة ${c.cidr} (ARP)` });
      }
      for (const rt of routeSubnets) {
        if (rt.prefix >= 24) {
          candidateSubnets.push({ ...rt, srcLabel: `شبكة موجهة ${rt.cidr}` });
        }
      }

      for (const sub of candidateSubnets) {
        if (extraBudget <= 0) break;
        const overlapsEntered = normalizedRanges.some(
          (nr) => Math.max(nr.fromInt, sub.networkInt) <= Math.min(nr.toInt, sub.broadcastInt)
        );
        // Probe intersecting NIC/route/ARP subnets + up to 2 local connected subnets cleanly
        if (!overlapsEntered && !sub.srcLabel.includes('(')) continue;
        autoScannedSubnets.add(sub.cidr);
        const startH = sub.hostFromInt;
        const endH = Math.min(sub.hostToInt, sub.hostFromInt + 254);
        for (let cur = startH; cur <= endH && extraBudget > 0; cur += 1) {
          const ip = intToIp(cur);
          if (!probeTargets.has(ip)) {
            probeTargets.set(ip, { rangeLabel: sub.srcLabel });
            extraBudget -= 1;
          }
        }
      }
    }

    if (snapshot.defaultGatewayIp && !probeTargets.has(snapshot.defaultGatewayIp)) {
      probeTargets.set(snapshot.defaultGatewayIp, { rangeLabel: 'Gateway الرئيسية' });
    }
  } else {
    const scopedIfaces = preferredInterface
      ? connectedIfaces.filter((i) => i.name === preferredInterface)
      : connectedIfaces;
    // Full subnet coverage from first usable IP (.1) to last IP (.254+ up to 1024 per subnet budget)
    const perSubnetLimit = Math.max(254, Math.floor(1024 / Math.max(1, scopedIfaces.length)));
    const detectedCidrs = [];

    for (const iface of scopedIfaces) {
      const addrList = iface.ipAddresses?.length
        ? iface.ipAddresses
        : iface.ipAddress
        ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
        : [];
      for (const addr of addrList) {
        const label = addr.cidr || `${addr.ipAddress}/24`;
        detectedCidrs.push(label);
        for (const ip of buildSubnetProbeIps(addr.ipAddress, addr.cidr, perSubnetLimit)) {
          if (!probeTargets.has(ip)) {
            probeTargets.set(ip, { rangeLabel: label });
          }
        }
      }
    }

    // Also include enabled custom enterprise ranges saved in SQLite during auto/general scan
    const savedRanges = db ? db.listSavedIpRanges().filter((r) => r.enabled) : [];
    if (savedRanges.length > 0) {
      try {
        const remainingBudget = Math.max(0, 4096 - probeTargets.size);
        if (remainingBudget > 0) {
          const parsedSaved = parseAndExpandIpRanges(savedRanges, remainingBudget);
          normalizedRanges = parsedSaved.normalizedRanges;
          ipRangeMembership = parsedSaved.ipRangeMembership;
          for (const item of parsedSaved.expandedIps) {
            if (!probeTargets.has(item.ip)) {
              probeTargets.set(item.ip, { rangeLabel: item.rangeLabel });
            }
          }
          detectedCidrs.push(...parsedSaved.normalizedRanges.map((nr) => nr.label));
        }
      } catch {
        // Ignore oversized saved range during background auto-scan
      }
    }

    if (snapshot.defaultGatewayIp && !probeTargets.has(snapshot.defaultGatewayIp)) {
      probeTargets.set(snapshot.defaultGatewayIp, { rangeLabel: 'Gateway الرئيسية' });
    }
    summaryCidr = Array.from(new Set(detectedCidrs)).join(' + ') || summaryCidr;
  }

  // Wave 1: High-Speed Worker-Pool Sweep (ICMP + Fast TCP Wake/RST) from first IP to last IP
  const isDeep = scanMode === 'deep';
  const concurrency = isDeep ? 64 : 96;
  const pingTimeoutMs = isDeep ? 320 : 200;
  const tcpProbePorts = isDeep
    ? [445, 135, 139, 3389, 80, 443, 9100, 631, 22, 5900, 62078]
    : [445, 80, 9100, 22];
  const tcpTimeoutMs = isDeep ? 220 : 140;

  const pingResultsByIp = new Map();
  const tcpResultsByIp = new Map();
  const probeIps = Array.from(probeTargets.keys());

  await runWithConcurrency(probeIps, concurrency, async (ip) => {
    const [pingRes, tcpRes] = await Promise.all([
      pingHost(ip, pingTimeoutMs),
      probeTcpAlive(ip, tcpProbePorts, tcpTimeoutMs),
    ]);
    pingResultsByIp.set(ip, pingRes);
    tcpResultsByIp.set(ip, tcpRes);
  });

  // Wave 2: Post-sweep ARP table harvest catches silent/sleeping/firewalled L2 devices awakened by Wave 1
  const arpEntries = await readArpTable(
    !hasCustomRanges && preferredInterface ? preferredInterface : undefined
  );
  const arpByIp = new Map();
  for (const entry of arpEntries) {
    arpByIp.set(entry.ipAddress, entry);
  }

  const { byMac, byIp } = db
    ? db.getDiscoveredDeviceMappings()
    : { byMac: new Map(), byIp: new Map() };
  const lastKnownByIp = db ? db.getLastKnownDevicesByIp() : new Map();
  const catalogList = db ? db.listDeviceCatalog() : [];
  const activeWorkspace = db ? db.getActiveWorkspace() : null;

  const findElementMatch = (mac, ip) => {
    for (const site of activeWorkspace?.sites ?? []) {
      for (const el of site.elements ?? []) {
        const elMac = normalizeMac(el.serialOrMac ?? '');
        const elIp = String(el.ipAddress || '').trim();
        if (
          (mac && elMac && elMac === mac) ||
          (ip && (elIp === ip || el.serialOrMac?.trim() === ip))
        ) {
          return { elementId: el.id, floorId: site.id };
        }
      }
    }
    return null;
  };

  const findCatalogGuess = ({
    vendor,
    deviceCategory,
    detectedOs,
    osFamily,
    detectedDetails,
    hostname,
    httpTitle,
    httpServer,
    sshBanner,
    hardwareModel,
  }) => {
    const matched = matchCatalogPresetForDevice(
      {
        vendor,
        deviceCategory,
        detectedOs,
        osFamily,
        detectedDetails,
        hostname,
        httpTitle,
        httpServer,
        sshBanner,
        hardwareModel,
      },
      catalogList
    );
    return matched;
  };

  const devices = [];
  const localHostIpSet = new Set();

  // Include ALL local host IP addresses across interfaces (supports multi-IP / multi-subnet NICs)
  const localIfaces =
    !hasCustomRanges && preferredInterface
      ? connectedIfaces.filter((i) => i.name === preferredInterface)
      : connectedIfaces;

  for (const iface of localIfaces) {
    const addrList = iface.ipAddresses?.length
      ? iface.ipAddresses
      : iface.ipAddress
      ? [{ ipAddress: iface.ipAddress, cidr: iface.cidr }]
      : [];
    for (const addr of addrList) {
      if (localHostIpSet.has(addr.ipAddress)) continue;
      localHostIpSet.add(addr.ipAddress);
      const localMatch = findElementMatch(iface.macAddress ?? '', addr.ipAddress);
      const prev =
        (iface.macAddress ? byMac.get(iface.macAddress) : null) ?? byIp.get(addr.ipAddress);
      const localVendor =
        iface.macAddress && lookupMacVendor(iface.macAddress) !== 'غير محدد'
          ? lookupMacVendor(iface.macAddress)
          : snapshot.hostHardware?.platform === 'darwin'
          ? 'Apple'
          : 'جهاز محلي';
      const localClass = classifyDiscoveredDevice({
        hostname: os.hostname(),
        vendor: localVendor,
        macAddress: iface.macAddress ?? '',
        isLocalHost: true,
        hostHardware: snapshot.hostHardware,
      });
      const localGuess = findCatalogGuess({
        vendor: localVendor,
        deviceCategory: localClass.deviceCategory,
        detectedOs: localClass.detectedOs,
        osFamily: localClass.osFamily,
        detectedDetails: localClass.detectedDetails,
        hostname: os.hostname(),
        hardwareModel: snapshot.hostHardware?.hardwareModel || '',
      });
      const localManualCatalogId = prev?.catalogManualOverride ? prev.catalogEntryId : null;
      const localCatalogId = localManualCatalogId ?? localGuess.catalogEntry?.id ?? null;
      const localMatchedEntry =
        catalogList.find((c) => c.id === localCatalogId) ?? localGuess.catalogEntry;
      devices.push({
        id: `dev-${iface.name}-${addr.ipAddress.replace(/\./g, '-')}`,
        ipAddress: addr.ipAddress,
        macAddress: iface.macAddress ?? 'local',
        hostname: os.hostname(),
        vendor: localVendor,
        interfaceName: iface.name,
        subnetRange: probeTargets.get(addr.ipAddress)?.rangeLabel ?? addr.cidr ?? addr.ipAddress,
        deviceCategory: localClass.deviceCategory,
        detectedOs: localClass.detectedOs,
        osFamily: localClass.osFamily,
        ttl: snapshot.hostHardware?.platform === 'win32' ? 128 : 64,
        hardwareModel: localClass.hardwareModel || snapshot.hostHardware?.hardwareModel || '',
        detectedServices: localClass.detectedServices,
        detectedDetails: localMatchedEntry
          ? `${localClass.detectedDetails} • الموديل المطابق: ${localMatchedEntry.manufacturer} ${localMatchedEntry.modelName}`
          : localClass.detectedDetails,
        deviceStatus: 'active',
        discoveryMethod: 'Local Host',
        isGateway: false,
        isLocalHost: true,
        isWired: iface.isWired,
        rttMs: 0,
        hops: 0,
        catalogEntryId: localCatalogId,
        catalogManualOverride: Boolean(localManualCatalogId),
        recognizedModel: localMatchedEntry?.modelName || undefined,
        recognizedManufacturer: localMatchedEntry?.manufacturer || undefined,
        recognitionConfidence: localManualCatalogId ? 'exact' : localGuess.confidence || undefined,
        matchedElementId: localMatch?.elementId ?? prev?.matchedElementId ?? null,
        assignedBuildingId: prev?.assignedBuildingId ?? null,
        assignedRoomId: prev?.assignedRoomId ?? null,
        assignedFloorId: localMatch?.floorId ?? prev?.assignedFloorId ?? null,
        assignedDeskId: prev?.assignedDeskId ?? null,
        assignedLocation: prev?.assignedLocation ?? '',
        notes: prev?.notes ?? iface.hardwarePort,
        discoveredAt: new Date().toISOString(),
      });
    }
  }

  // Merge all active (ICMP / TCP open) + silent/idle (TCP RST / ARP-only) responders
  const candidateIpSet = new Set();
  for (const [ip, res] of pingResultsByIp.entries()) {
    if (res.reachable && !localHostIpSet.has(ip)) {
      candidateIpSet.add(ip);
    }
  }
  for (const [ip, tcpRes] of tcpResultsByIp.entries()) {
    if (tcpRes.tcpAlive && !localHostIpSet.has(ip)) {
      candidateIpSet.add(ip);
    }
  }
  if (!hasCustomRanges) {
    for (const entry of arpEntries) {
      if (!localHostIpSet.has(entry.ipAddress)) {
        candidateIpSet.add(entry.ipAddress);
      }
    }
  } else {
    for (const ip of probeTargets.keys()) {
      if (!localHostIpSet.has(ip) && arpByIp.has(ip)) {
        candidateIpSet.add(ip);
      }
    }
  }

  const candidateIps = Array.from(candidateIpSet);
  const enrichedPeers = await runWithConcurrency(candidateIps, 16, async (ipAddress) => {
    const arp = arpByIp.get(ipAddress);
    const pingRes = pingResultsByIp.get(ipAddress) ?? { reachable: false, rttMs: null, hops: null };
    const tcpRes = tcpResultsByIp.get(ipAddress) ?? {
      tcpAlive: false,
      openPorts: [],
      rstPorts: [],
      rttMs: null,
    };

    const [resolvedName, svcProbe] = await Promise.all([
      resolveHostnameSafe(ipAddress, arp?.hostname || ''),
      probeHostServices(ipAddress),
    ]);
    // Prefer real MAC from ARP, or fall back to MAC discovered via NetBIOS NBSTAT (works even across L3 subnets!)
    const mac = arp?.macAddress || svcProbe.netbios?.macAddress || '';
    const rawOuiVendor = mac
      ? lookupMacVendor(mac)
      : 'جهاز شبكة عبر التوجيه (L3 Routed Subnet)';
    // If OUI wasn't recognized locally, enrich vendor from TLS Org or SNMP sysDescr when present
    const vendor =
      rawOuiVendor.includes('غير مسجل') || rawOuiVendor.includes('L3 Routed')
        ? svcProbe.tlsInfo?.org || rawOuiVendor
        : rawOuiVendor;
    const prev = (mac ? byMac.get(mac) : null) ?? byIp.get(ipAddress);
    const elMatch = findElementMatch(mac, ipAddress);
    const isGateway = Boolean(
      snapshot.defaultGatewayIp && ipAddress === snapshot.defaultGatewayIp
    );
    const ifaceName = arp?.interfaceName ?? primaryIface?.name ?? 'routed';
    const ifaceObj = snapshot.interfaces.find((inf) => inf.name === ifaceName);
    const mergedOpenPorts = Array.from(
      new Set([...(svcProbe.openPorts ?? []), ...(tcpRes.openPorts ?? [])])
    );

    const bestHostname =
      resolvedName ||
      svcProbe.netbios?.computerName ||
      svcProbe.snmp?.sysName ||
      (isGateway ? 'Main-Gateway' : '');

    const isPingAlive = Boolean(pingRes.reachable);
    const isTcpOpen = mergedOpenPorts.length > 0;
    const isTcpRst = Boolean(tcpRes.tcpAlive);

    const deviceStatus = isPingAlive || isTcpOpen ? 'active' : 'silent_idle';
    const discoveryMethod = isPingAlive && isTcpOpen
      ? 'ICMP + Active Ports'
      : isPingAlive
      ? 'ICMP Ping + ARP'
      : isTcpOpen
      ? 'TCP Port Open (Ping محجوب)'
      : isTcpRst
      ? 'TCP-RST صامت (Ping محجوب)'
      : 'ARP صامت (وضع سكون / جدار ناري)';

    const classification = classifyDiscoveredDevice({
      hostname: bestHostname,
      vendor,
      macAddress: mac,
      isGateway,
      isLocalHost: false,
      openPorts: mergedOpenPorts,
      httpTitle: svcProbe.httpTitle,
      httpServer: svcProbe.httpServer,
      sshBanner: svcProbe.sshBanner,
      snmpDescr: svcProbe.snmp?.sysDescr || '',
      snmpName: svcProbe.snmp?.sysName || '',
      tlsCn: svcProbe.tlsInfo?.cn || '',
      tlsOrg: svcProbe.tlsInfo?.org || '',
      netbiosName: svcProbe.netbios?.computerName || '',
      netbiosWorkgroup: svcProbe.netbios?.workgroup || '',
      ttl: pingRes.ttl ?? null,
      initialTtl: pingRes.initialTtl ?? null,
    });

    const peerGuess = findCatalogGuess({
      vendor,
      deviceCategory: classification.deviceCategory,
      detectedOs: classification.detectedOs,
      osFamily: classification.osFamily,
      detectedDetails: classification.detectedDetails,
      hostname: bestHostname,
      httpTitle: svcProbe.httpTitle,
      httpServer: svcProbe.httpServer,
      sshBanner: svcProbe.sshBanner,
      hardwareModel: classification.hardwareModel,
    });
    const manualCatalogId = prev?.catalogManualOverride ? prev.catalogEntryId : null;
    const resolvedCatalogId = manualCatalogId ?? peerGuess.catalogEntry?.id ?? null;
    const resolvedCatalogEntry =
      catalogList.find((c) => c.id === resolvedCatalogId) ?? peerGuess.catalogEntry;
    const baseDetails =
      deviceStatus === 'silent_idle' && !classification.detectedDetails
        ? 'جهاز متصل في وضع السكون أو يحجب Ping (مكتشف عبر ARP / TCP-RST)'
        : classification.detectedDetails;

    return {
      id: `dev-${ipAddress.replace(/\./g, '-')}`,
      ipAddress,
      macAddress: mac || 'عبر التوجيه (L3)',
      hostname: bestHostname,
      vendor,
      interfaceName: ifaceName,
      subnetRange:
        probeTargets.get(ipAddress)?.rangeLabel ??
        ifaceObj?.cidr ??
        `${ipAddress.split('.').slice(0, 3).join('.')}.0/24`,
      deviceCategory: classification.deviceCategory,
      detectedOs: classification.detectedOs,
      osFamily: classification.osFamily,
      ttl: pingRes.ttl ?? null,
      hardwareModel: classification.hardwareModel || '',
      detectedServices: classification.detectedServices,
      detectedDetails:
        resolvedCatalogEntry && !baseDetails.includes(resolvedCatalogEntry.modelName)
          ? `${baseDetails ? `${baseDetails} • ` : ''}الموديل المطابق: ${resolvedCatalogEntry.manufacturer} ${resolvedCatalogEntry.modelName}`
          : baseDetails,
      deviceStatus,
      discoveryMethod,
      isGateway,
      isLocalHost: false,
      isWired: ifaceObj?.isWired ?? Boolean(primaryIface?.isWired),
      rttMs: pingRes.rttMs ?? tcpRes.rttMs ?? null,
      hops: pingRes.hops ?? (isGateway ? 1 : 0),
      catalogEntryId: resolvedCatalogId,
      catalogManualOverride: Boolean(manualCatalogId),
      recognizedModel: resolvedCatalogEntry?.modelName || undefined,
      recognizedManufacturer: resolvedCatalogEntry?.manufacturer || undefined,
      recognitionConfidence: manualCatalogId ? 'exact' : peerGuess.confidence || undefined,
      matchedElementId: elMatch?.elementId ?? prev?.matchedElementId ?? null,
      assignedBuildingId: prev?.assignedBuildingId ?? null,
      assignedRoomId: prev?.assignedRoomId ?? null,
      assignedFloorId: elMatch?.floorId ?? prev?.assignedFloorId ?? null,
      assignedDeskId: prev?.assignedDeskId ?? null,
      assignedLocation: prev?.assignedLocation ?? '',
      notes: prev?.notes ?? '',
      discoveredAt: new Date().toISOString(),
    };
  });

  for (const peer of enrichedPeers) {
    devices.push(peer);
  }

  // Wave 4: Include previously seen/mapped dormant devices inside this exact scanned range
  for (const [knownIp, knownDev] of lastKnownByIp.entries()) {
    if (localHostIpSet.has(knownIp) || candidateIpSet.has(knownIp)) continue;
    if (!probeTargets.has(knownIp)) continue;
    const prev =
      (knownDev.macAddress ? byMac.get(knownDev.macAddress) : null) ?? byIp.get(knownIp);
    const elMatch = findElementMatch(knownDev.macAddress, knownIp);
    devices.push({
      id: `dev-dormant-${knownIp.replace(/\./g, '-')}`,
      ipAddress: knownIp,
      macAddress: knownDev.macAddress || 'غير متاح حالياً',
      hostname: knownDev.hostname || '',
      vendor: knownDev.vendor || 'مسجل سابقاً',
      interfaceName: knownDev.interfaceName || primaryIface?.name || 'network',
      subnetRange: probeTargets.get(knownIp)?.rangeLabel ?? knownDev.subnetRange,
      deviceCategory: knownDev.deviceCategory || 'unknown',
      detectedOs: knownDev.detectedOs || '',
      osFamily: knownDev.osFamily || 'unknown',
      ttl: knownDev.ttl ?? null,
      hardwareModel: knownDev.hardwareModel || '',
      detectedServices: knownDev.detectedServices ?? [],
      detectedDetails:
        knownDev.detectedDetails || 'جهاز معروف من مسح سابق وغير متجاوب حالياً (سكون عميق / مطفأ)',
      deviceStatus: 'offline_dormant',
      discoveryMethod: 'خامل / منطفئ (مسجل سابقاً)',
      isGateway: false,
      isLocalHost: false,
      isWired: knownDev.isWired,
      rttMs: null,
      hops: null,
      catalogEntryId: prev?.catalogManualOverride
        ? prev.catalogEntryId
        : knownDev.catalogManualOverride
        ? knownDev.catalogEntryId
        : null,
      catalogManualOverride: Boolean(
        prev?.catalogManualOverride || knownDev.catalogManualOverride
      ),
      matchedElementId: elMatch?.elementId ?? prev?.matchedElementId ?? knownDev.matchedElementId ?? null,
      assignedBuildingId: prev?.assignedBuildingId ?? knownDev.assignedBuildingId ?? null,
      assignedRoomId: prev?.assignedRoomId ?? knownDev.assignedRoomId ?? null,
      assignedFloorId: elMatch?.floorId ?? prev?.assignedFloorId ?? knownDev.assignedFloorId ?? null,
      assignedDeskId: prev?.assignedDeskId ?? knownDev.assignedDeskId ?? null,
      assignedLocation: prev?.assignedLocation ?? knownDev.assignedLocation ?? '',
      notes: prev?.notes ?? knownDev.notes ?? '',
      discoveredAt: new Date().toISOString(),
    });
  }

  const statusOrder = { active: 0, silent_idle: 1, offline_dormant: 2 };
  devices.sort((a, b) => {
    if (a.isGateway !== b.isGateway) return a.isGateway ? -1 : 1;
    if (a.isLocalHost !== b.isLocalHost) return a.isLocalHost ? -1 : 1;
    const sa = statusOrder[a.deviceStatus ?? 'active'] ?? 0;
    const sb = statusOrder[b.deviceStatus ?? 'active'] ?? 0;
    if (sa !== sb) return sa - sb;
    return a.ipAddress.localeCompare(b.ipAddress, undefined, { numeric: true });
  });

  const gatewayDev = devices.find((d) => d.isGateway);
  const completedAt = new Date().toISOString();

  const overlapAnalysis = analyzeIpRangesAndOverlaps({
    normalizedRanges,
    savedRanges: db ? db.listSavedIpRanges() : [],
    interfaces: snapshot.interfaces,
    routeSubnets,
    arpEntries,
    devices,
    ipRangeMembership,
    autoScannedSubnets,
    spanCovered: Boolean(spanAllBetween),
  });

  const scanPayload = {
    triggerType: effectiveTriggerType,
    scanMode: isDeep ? 'deep' : 'fast',
    scannedIpsCount: probeIps.length,
    interfaceName: hasCustomRanges
      ? primaryIface?.name ?? 'multi-range'
      : primaryIface?.name ?? 'network',
    subnetCidr: summaryCidr,
    gatewayIp: snapshot.defaultGatewayIp ?? gatewayDev?.ipAddress ?? null,
    gatewayMac: gatewayDev?.macAddress ?? null,
    localIp: primaryIface?.ipAddress ?? null,
    devicesCount: devices.length,
    ranges: normalizedRanges.map(({ label, fromIp, toIp }) => ({ label, fromIp, toIp })),
    overlapAnalysis,
    startedAt,
    completedAt,
    devices,
  };

  return db ? db.saveNetworkScan(scanPayload, actor) : scanPayload;
}

export function startWiredNetworkMonitor({ db }) {
  let autoWatchEnabled = true;
  let scanningNow = false;
  let lastEventMessage = null;
  let lastConnectedWired = new Set();
  let initialized = false;

  const checkWiredTransition = async () => {
    if (!autoWatchEnabled || scanningNow) return;
    try {
      const snap = await getNetworkInterfacesSnapshot();
      const connectedWired = new Set(
        snap.interfaces.filter((i) => i.isWired && i.connected).map((i) => i.name)
      );

      if (!initialized) {
        lastConnectedWired = connectedWired;
        initialized = true;
        // If already connected via wired Ethernet at boot and no scan exists yet, run initial auto scan
        if (connectedWired.size > 0 && !db.getLatestNetworkScan()) {
          const firstWired = Array.from(connectedWired)[0];
          scanningNow = true;
          lastEventMessage = `تم رصد اتصال سلكي جاهز (${firstWired}) وتشغيل المسح التلقائي السريع`;
          await performLanScan({
            preferredInterface: firstWired,
            triggerType: 'auto_wired',
            scanMode: 'fast',
            db,
          });
          scanningNow = false;
        }
        return;
      }

      for (const ifaceName of connectedWired) {
        if (!lastConnectedWired.has(ifaceName)) {
          scanningNow = true;
          lastEventMessage = `تم توصيل الشبكة السلكية (${ifaceName}) — جرى المسح التلقائي الشامل تلقائياً`;
          await performLanScan({
            preferredInterface: ifaceName,
            triggerType: 'auto_wired',
            scanMode: 'fast',
            db,
          });
          scanningNow = false;
          break;
        }
      }

      lastConnectedWired = connectedWired;
    } catch {
      scanningNow = false;
    }
  };

  const timer = setInterval(() => {
    void checkWiredTransition();
  }, 8000);
  timer.unref();
  void checkWiredTransition();

  return {
    getMonitorState: async () => {
      const snap = await getNetworkInterfacesSnapshot();
      return {
        autoWatchEnabled,
        scanningNow,
        lastEventMessage,
        ...snap,
      };
    },
    setAutoWatchEnabled: (enabled) => {
      autoWatchEnabled = Boolean(enabled);
      return autoWatchEnabled;
    },
    runManualScan: async ({
      preferredInterface,
      triggerType = 'manual',
      customRanges = [],
      scanMode = 'fast',
      spanAllBetween = false,
      includeOverlappingSubnets = true,
      actor,
    }) => {
      if (scanningNow) {
        throw new Error('عملية مسح قيد التنفيذ حالياً، يرجى الانتظار لحظة');
      }
      scanningNow = true;
      try {
        const result = await performLanScan({
          preferredInterface,
          triggerType,
          customRanges,
          scanMode,
          spanAllBetween,
          includeOverlappingSubnets,
          db,
          actor,
        });
        const sweptLabel = result.scannedIpsCount ? ` • ${result.scannedIpsCount} عنوان IP` : '';
        lastEventMessage =
          result.triggerType === 'auto_wired'
            ? `تم المسح التلقائي على ${result.interfaceName} (${result.devicesCount} جهاز${sweptLabel})`
            : result.triggerType === 'manual_range'
            ? `اكتمل المسح الشامل (${result.scanMode === 'deep' ? 'معمّق' : 'سريع'}) للنطاقات (${result.subnetCidr}) — ${result.devicesCount} جهاز${sweptLabel}`
            : `اكتمل فحص الشبكة (${result.scanMode === 'deep' ? 'معمّق' : 'سريع'}) على ${result.interfaceName} — ${result.devicesCount} جهاز${sweptLabel}`;
        return result;
      } finally {
        scanningNow = false;
      }
    },
    stop: () => clearInterval(timer),
  };
}

/**
 * Normalizes and strictly validates a remote hostname or IP input (strips optional URL scheme/path
 * and optional :port suffix for IPv4/hostnames; rejects shell/flag injection).
 */
export function sanitizeRemoteHostInput(rawInput, explicitPort = null) {
  const arabicDigits = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  };
  let cleaned = String(rawInput ?? '')
    .trim()
    .replace(/[٠-٩۰-۹]/g, (d) => arabicDigits[d] ?? d);

  if (!cleaned) {
    throw new Error('يرجى إدخال اسم المضيف (Hostname) أو عنوان IP البعيد');
  }

  // Strip optional http(s):// scheme and trailing path/query
  cleaned = cleaned.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  cleaned = cleaned.split(/[/?#]/)[0].trim();

  let extractedPort = null;
  // Bracketed IPv6 with optional port: [::1]:443
  const bracketV6 = cleaned.match(/^\[([0-9a-fA-F:]+)\](?::(\d+))?$/);
  if (bracketV6) {
    cleaned = bracketV6[1];
    if (bracketV6[2]) extractedPort = Number(bracketV6[2]);
  } else if (net.isIP(cleaned) === 0) {
    // Hostname or IPv4 with optional :port
    const colonParts = cleaned.split(':');
    if (colonParts.length === 2 && /^\d+$/.test(colonParts[1])) {
      cleaned = colonParts[0];
      extractedPort = Number(colonParts[1]);
    }
  }

  // Remove trailing dot on FQDN if present
  cleaned = cleaned.replace(/\.+$/, '');

  if (
    !cleaned ||
    cleaned.length > 253 ||
    cleaned.startsWith('-') ||
    !/^[a-zA-Z0-9._:-]+$/.test(cleaned)
  ) {
    throw new Error('صيغة اسم المضيف أو عنوان IP غير صالحة');
  }

  let finalPort = null;
  const rawPort = explicitPort !== null && explicitPort !== undefined && explicitPort !== ''
    ? Number(explicitPort)
    : extractedPort;
  if (rawPort !== null && rawPort !== undefined && !Number.isNaN(rawPort)) {
    if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
      throw new Error('رقم المنفذ (Port) يجب أن يكون رقماً صحيحاً بين 1 و 65535');
    }
    finalPort = rawPort;
  }

  return { computerName: cleaned, remotePort: finalPort };
}

/**
 * Queries the OS kernel routing table (without sending any network packet) via connected UDP socket
 * to determine the exact local source IP used to reach `remoteIp`.
 */
function probeKernelSourceAddress(remoteIp) {
  return new Promise((resolve) => {
    const family = net.isIP(remoteIp) === 6 ? 'udp6' : 'udp4';
    let sock;
    let settled = false;
    const finish = (addr) => {
      if (settled) return;
      settled = true;
      try {
        sock?.close();
      } catch {
        // Ignore close errors
      }
      resolve(addr);
    };
    try {
      sock = dgram.createSocket(family);
      sock.once('error', () => finish(null));
      sock.connect(53, remoteIp, () => {
        try {
          finish(sock.address()?.address || null);
        } catch {
          finish(null);
        }
      });
    } catch {
      finish(null);
    }
  });
}

async function resolveRouteToTarget(remoteIp, snapshot) {
  const isV6 = net.isIP(remoteIp) === 6;
  const isLoopback = remoteIp === '::1' || /^127\./.test(remoteIp);

  if (isLoopback) {
    return {
      interfaceName: process.platform === 'darwin' ? 'lo0' : 'lo',
      interfaceAlias: 'Loopback',
      sourceAddress: remoteIp,
      nextHop: isV6 ? '::' : '0.0.0.0',
    };
  }

  let routeIfaceName = null;
  let routeGateway = null;
  let routeSrc = null;

  try {
    if (process.platform === 'darwin') {
      const routeArgs = isV6 ? ['-n', 'get', '-inet6', remoteIp] : ['-n', 'get', remoteIp];
      const { stdout } = await execFileAsync('route', routeArgs, { timeout: 2200 });
      const gwMatch = stdout.match(/^\s*gateway:\s*(\S+)/m);
      const ifMatch = stdout.match(/^\s*interface:\s*(\S+)/m);
      if (ifMatch) routeIfaceName = ifMatch[1].trim();
      if (gwMatch) {
        const gwVal = gwMatch[1].trim();
        if (net.isIP(gwVal) !== 0) {
          routeGateway = gwVal;
        }
      }
    } else if (process.platform !== 'win32') {
      const { stdout } = await execFileAsync('ip', ['route', 'get', remoteIp], { timeout: 2200 });
      routeGateway = stdout.match(/\bvia\s+(\S+)/)?.[1] ?? null;
      routeIfaceName = stdout.match(/\bdev\s+(\S+)/)?.[1] ?? null;
      routeSrc = stdout.match(/\bsrc\s+(\S+)/)?.[1] ?? null;
    }
  } catch {
    // Fallback to kernel UDP probe + default interface snapshot below
  }

  const kernelSrc = routeSrc || (await probeKernelSourceAddress(remoteIp));
  const ifaces = Array.isArray(snapshot?.interfaces) ? snapshot.interfaces : [];

  const matchedIface =
    (routeIfaceName ? ifaces.find((i) => i.name === routeIfaceName) : null) ||
    (kernelSrc
      ? ifaces.find(
          (i) =>
            i.ipAddress === kernelSrc ||
            (Array.isArray(i.ipAddresses) && i.ipAddresses.some((a) => a.ipAddress === kernelSrc))
        )
      : null) ||
    ifaces.find((i) => i.name === snapshot?.defaultInterface) ||
    ifaces.find((i) => i.connected) ||
    null;

  const interfaceName = routeIfaceName || matchedIface?.name || snapshot?.defaultInterface || '';
  const hardwarePort = matchedIface?.hardwarePort || '';
  const interfaceAlias =
    hardwarePort && interfaceName && hardwarePort.toLowerCase() !== interfaceName.toLowerCase()
      ? `${hardwarePort} (${interfaceName})`
      : hardwarePort || interfaceName || (matchedIface?.isWired ? 'Ethernet' : 'Network Interface');

  const sourceAddress = kernelSrc || matchedIface?.ipAddress || '';

  // Determine NextHop: if route reported a gateway IP use it; else if on-link same subnet use 0.0.0.0; else default gateway
  let nextHop = routeGateway || '';
  if (!nextHop) {
    let onLocalSubnet = false;
    if (!isV6 && matchedIface?.cidr && net.isIP(remoteIp) === 4) {
      const targetInt = ipToInt(remoteIp);
      const sub = cidrToInterval(matchedIface.cidr);
      if (targetInt !== null && sub && targetInt >= sub.networkInt && targetInt <= sub.broadcastInt) {
        onLocalSubnet = true;
      }
    }
    nextHop = onLocalSubnet
      ? isV6
        ? '::'
        : '0.0.0.0'
      : snapshot?.defaultGatewayIp || (isV6 ? '::' : '0.0.0.0');
  }

  return {
    interfaceName,
    interfaceAlias,
    sourceAddress,
    nextHop,
  };
}

function probeTcpConnectionDetailed(ip, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok, errCode = '') => {
      if (settled) return;
      settled = true;
      const elapsed = Number((performance.now() - start).toFixed(1));
      socket.destroy();
      resolve({
        tcpTestSucceeded: ok,
        tcpConnectMs: ok ? elapsed : null,
        tcpError: ok ? '' : errCode,
      });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, 'TIMEOUT'));
    socket.once('error', (err) => finish(false, err?.code || 'ERROR'));
    socket.connect(port, ip);
  });
}

async function runTraceRoute(remoteIp, maxHops = 15) {
  const isV6 = net.isIP(remoteIp) === 6;
  const cmd =
    process.platform === 'win32'
      ? 'tracert'
      : isV6 && process.platform === 'darwin'
      ? 'traceroute6'
      : 'traceroute';
  const args =
    process.platform === 'win32'
      ? ['-d', '-h', String(maxHops), '-w', '1000', remoteIp]
      : [...(isV6 && process.platform !== 'darwin' ? ['-6'] : []), '-n', '-m', String(maxHops), '-w', '1', '-q', '1', remoteIp];

  try {
    const { stdout } = await execFileAsync(cmd, args, { timeout: 14000 });
    const hops = [];
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.match(/^\s*(\d+)\s+(.+)$/);
      if (!m) continue;
      const hopNum = Number(m[1]);
      const rest = m[2].trim();
      if (/^\*/.test(rest)) {
        hops.push({ hop: hopNum, address: '*', rttMs: null });
        continue;
      }
      const ipMatch = rest.match(/(\d+\.\d+\.\d+\.\d+|[0-9a-f:]{3,})/i);
      const rttMatch = rest.match(/([\d.]+)\s*ms/i);
      if (ipMatch) {
        hops.push({
          hop: hopNum,
          address: ipMatch[1],
          rttMs: rttMatch ? Number(rttMatch[1]) : null,
        });
      }
    }
    return hops;
  } catch {
    return [];
  }
}

/**
 * Formats a remote host diagnostic result using the exact PowerShell
 * `Test-NetConnection -ComputerName "<host>" -InformationLevel "Detailed"` layout.
 */
export function formatTestNetConnectionDetailed(result) {
  const padKey = (key) => `${key.padEnd(23, ' ')}: `;
  const lines = [];
  const portFlag = result.remotePort ? ` -Port ${result.remotePort}` : '';
  const traceFlag = Array.isArray(result.traceRoute) && result.traceRoute.length > 0 ? ' -TraceRoute' : '';
  lines.push(
    `PS C:\\> Test-NetConnection -ComputerName "${result.computerName}"${portFlag}${traceFlag} -InformationLevel "Detailed"`
  );
  lines.push('');
  lines.push(`${padKey('ComputerName')}${result.computerName}`);
  lines.push(`${padKey('RemoteAddress')}${result.remoteAddress || 'N/A'}`);

  if (result.remotePort) {
    lines.push(`${padKey('RemotePort')}${result.remotePort}`);
  }

  const resolutions = Array.isArray(result.nameResolutionResults)
    ? result.nameResolutionResults
    : [];
  if (resolutions.length > 0) {
    lines.push(`${padKey('NameResolutionResults')}${resolutions[0]}`);
    for (let i = 1; i < resolutions.length; i += 1) {
      lines.push(`${' '.repeat(25)}${resolutions[i]}`);
    }
  } else {
    lines.push(`${padKey('NameResolutionResults')}${result.errorMessage || 'Failed'}`);
  }

  lines.push(`${padKey('InterfaceAlias')}${result.interfaceAlias || 'N/A'}`);
  lines.push(`${padKey('SourceAddress')}${result.sourceAddress || 'N/A'}`);
  lines.push(`${padKey('NetRoute (NextHop)')}${result.nextHop || '0.0.0.0'}`);

  if (result.remotePort) {
    lines.push(
      `${padKey('TcpTestSucceeded')}${result.tcpTestSucceeded ? 'True' : 'False'}`
    );
    if (result.tcpConnectMs != null) {
      lines.push(`${padKey('TcpConnectDetails')}${Math.round(result.tcpConnectMs)} ms`);
    }
  }

  lines.push(`${padKey('PingSucceeded')}${result.pingSucceeded ? 'True' : 'False'}`);
  if (result.rttMs != null) {
    lines.push(`${padKey('PingReplyDetails (RTT)')}${Math.round(result.rttMs)} ms`);
  }
  if (result.ttl != null) {
    lines.push(`${padKey('PingReplyDetails (TTL)')}${result.ttl}`);
  }

  if (Array.isArray(result.traceRoute) && result.traceRoute.length > 0) {
    const hopStrings = result.traceRoute.map((h) =>
      h.rttMs != null ? `${h.address} (${Math.round(h.rttMs)} ms)` : h.address
    );
    lines.push(`${padKey('TraceRoute')}${hopStrings[0]}`);
    for (let i = 1; i < hopStrings.length; i += 1) {
      lines.push(`${' '.repeat(25)}${hopStrings[i]}`);
    }
  }

  return lines.join('\n');
}

/**
 * Executes a full remote host connectivity diagnostic equivalent to:
 * `Test-NetConnection -ComputerName "<host>" -InformationLevel "Detailed"`
 * resolving DNS A/AAAA records, outgoing interface alias, source IP, next-hop gateway,
 * ICMP ping RTT/TTL, optional TCP port connectivity, and optional TraceRoute hops.
 */
export async function testRemoteHostConnection({
  computerName: rawHost,
  port = null,
  traceRoute = false,
  timeoutMs = 2500,
} = {}) {
  const { computerName, remotePort } = sanitizeRemoteHostInput(rawHost, port);
  const testedAt = new Date().toISOString();
  const clampedTimeout = Math.max(500, Math.min(8000, Number(timeoutMs) || 2500));

  const snapshotPromise = getNetworkInterfacesSnapshot();
  const ipVersion = net.isIP(computerName);

  let nameResolutionResults = [];
  let remoteAddress = '';
  let reverseDnsHostname = '';
  let nameResolutionSucceeded = false;
  let errorMessage = '';

  if (ipVersion !== 0) {
    remoteAddress = computerName;
    nameResolutionResults = [computerName];
    nameResolutionSucceeded = true;
  } else {
    try {
      const [lookupAll, v4All, v6All] = await Promise.race([
        Promise.all([
          dns.promises.lookup(computerName, { all: true }).catch(() => []),
          dns.promises.resolve4(computerName).catch(() => []),
          dns.promises.resolve6(computerName).catch(() => []),
        ]),
        new Promise((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 4500)),
      ]);

      const v4Set = new Set();
      const v6Set = new Set();
      for (const rec of lookupAll) {
        if (!rec?.address) continue;
        if (rec.family === 4) v4Set.add(rec.address);
        else if (rec.family === 6) v6Set.add(rec.address);
      }
      for (const ip of v4All) v4Set.add(ip);
      for (const ip of v6All) v6Set.add(ip);

      nameResolutionResults = [...Array.from(v4Set), ...Array.from(v6Set)];
      if (nameResolutionResults.length > 0) {
        remoteAddress = nameResolutionResults[0];
        nameResolutionSucceeded = true;
      } else {
        errorMessage = `تعذر حل اسم المضيف "${computerName}" عبر DNS`;
      }
    } catch {
      errorMessage = `انتهت مهلة أو تعذر حل اسم المضيف "${computerName}" عبر DNS`;
    }
  }

  const snapshot = await snapshotPromise;

  if (!nameResolutionSucceeded || !remoteAddress) {
    const failedResult = {
      computerName,
      remoteAddress: '',
      remotePort,
      nameResolutionSucceeded: false,
      nameResolutionResults: [],
      reverseDnsHostname: '',
      interfaceAlias: snapshot.defaultInterface || '',
      interfaceName: snapshot.defaultInterface || '',
      sourceAddress:
        snapshot.interfaces.find((i) => i.name === snapshot.defaultInterface)?.ipAddress || '',
      nextHop: snapshot.defaultGatewayIp || '',
      pingSucceeded: false,
      rttMs: null,
      ttl: null,
      hops: null,
      tcpTestSucceeded: remotePort ? false : null,
      tcpConnectMs: null,
      tcpError: remotePort ? 'DNS_FAILED' : '',
      traceRoute: [],
      errorMessage,
      testedAt,
      detailedOutput: '',
    };
    failedResult.detailedOutput = formatTestNetConnectionDetailed(failedResult);
    return failedResult;
  }

  const ptrPromise =
    ipVersion !== 0 && remoteAddress !== '127.0.0.1' && remoteAddress !== '::1'
      ? Promise.race([
          dns.promises
            .reverse(remoteAddress)
            .then((ptr) => (Array.isArray(ptr) && ptr[0] ? String(ptr[0]) : ''))
            .catch(() => ''),
          new Promise((resolve) => setTimeout(() => resolve(''), 700)),
        ])
      : Promise.resolve('');

  const [routeInfo, pingRes, tcpRes, traceHops, ptrHost] = await Promise.all([
    resolveRouteToTarget(remoteAddress, snapshot),
    pingHost(remoteAddress, clampedTimeout),
    remotePort
      ? probeTcpConnectionDetailed(remoteAddress, remotePort, clampedTimeout)
      : Promise.resolve({ tcpTestSucceeded: null, tcpConnectMs: null, tcpError: '' }),
    traceRoute ? runTraceRoute(remoteAddress, 15) : Promise.resolve([]),
    ptrPromise,
  ]);
  reverseDnsHostname = ptrHost;

  const result = {
    computerName,
    remoteAddress,
    remotePort,
    nameResolutionSucceeded: true,
    nameResolutionResults,
    reverseDnsHostname,
    interfaceAlias: routeInfo.interfaceAlias,
    interfaceName: routeInfo.interfaceName,
    sourceAddress: routeInfo.sourceAddress,
    nextHop: routeInfo.nextHop,
    pingSucceeded: Boolean(pingRes.reachable),
    rttMs: pingRes.rttMs,
    ttl: pingRes.ttl,
    hops: pingRes.hops,
    tcpTestSucceeded: tcpRes.tcpTestSucceeded,
    tcpConnectMs: tcpRes.tcpConnectMs,
    tcpError: tcpRes.tcpError,
    traceRoute: traceHops,
    errorMessage: '',
    testedAt,
    detailedOutput: '',
  };
  result.detailedOutput = formatTestNetConnectionDetailed(result);
  return result;
}
