import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const HP_NETWORK_PRINTERS_SEED = JSON.parse(
  fs.readFileSync(new URL('./hpNetworkPrinters.json', import.meta.url), 'utf8')
);

export const ALL_PERMISSIONS = [
  { code: 'facility:create', label: 'إنشاء منشأة / كيان جديد' },
  { code: 'facility:edit', label: 'تعديل بيانات الكيان والمرافق والأدوار' },
  { code: 'facility:delete', label: 'حذف منشأة أو مرفق أو دور' },
  { code: 'workspace:design', label: 'رسم وتعديل المخططات والغرف والمكاتب والأجهزة' },
  { code: 'bom:view', label: 'عرض وتصدير جدول الكميات (BOM)' },
  { code: 'catalog:manage', label: 'تسجيل وتعديل أنواع وموديلات الأجهزة في الكتالوج' },
  { code: 'network:scan', label: 'مسح واكتشاف الشبكة السلكية والأجهزة المتصلة' },
  { code: 'users:manage', label: 'إدارة المستخدمين والأدوار والصلاحيات' },
];

export const DEFAULT_ROLE_PERMISSIONS = {
  admin: ALL_PERMISSIONS.map((p) => p.code),
  user: ['workspace:design', 'bom:view', 'network:scan'],
};

const SEEDED_DEVICE_TYPES = [
  { code: 'rack', label: 'كبينة / راك (MDF/IDF)', baseElementType: 'rack', isSystem: 1 },
  { code: 'switch', label: 'سويتش شبكة (Switch)', baseElementType: 'switch', isSystem: 1 },
  { code: 'wallJack', label: 'نقطة شبكة جدارية (Wall Jack)', baseElementType: 'wallJack', isSystem: 1 },
  { code: 'wifiAp', label: 'نقطة وصول لاسلكية (Wi-Fi AP)', baseElementType: 'wifiAp', isSystem: 1 },
  { code: 'computer', label: 'كمبيوتر / محطة عمل (PC / Workstation)', baseElementType: 'computer', isSystem: 1 },
  { code: 'printer', label: 'طابعة شبكية (Network Printer)', baseElementType: 'printer', isSystem: 1 },
  { code: 'fiber', label: 'ألياف بصرية وموزعات ضوئية (Fiber Optics)', baseElementType: 'fiber', isSystem: 1 },
  { code: 'router', label: 'راوتر / بوابة رئيسية (Router / Gateway)', baseElementType: 'switch', isSystem: 0 },
  { code: 'voice_gateway', label: 'بوابة هاتف وسنترال (Voice Gateway / PBX)', baseElementType: 'switch', isSystem: 0 },
  { code: 'gpon_ont', label: 'طرفية ألياف ضوئية (GPON ONT / ONU)', baseElementType: 'fiber', isSystem: 0 },
  { code: 'patch_panel', label: 'لوحة توزيع كيابل نحاسية (Copper Patch Panel)', baseElementType: 'rack', isSystem: 0 },
  { code: 'cable_organizer', label: 'منظم كيابل راك (Rack Cable Manager)', baseElementType: 'rack', isSystem: 0 },
  { code: 'server', label: 'خادم / سيرفر (Server)', baseElementType: 'rack', isSystem: 0 },
];

const SEEDED_DEVICE_CATALOG = [
  {
    id: 'rack-apc-42u',
    type: 'rack',
    baseElementType: 'rack',
    manufacturer: 'APC (Schneider Electric)',
    modelName: 'NetShelter SX 42U Enclosure',
    partNumber: 'AR3100',
    specsSummary: 'كبينة قياسية 42U عمق 1070مم، تهوية أمامية/خلفية وقفل أمان',
    warrantyYears: 5,
    defaultRackUnits: 42,
  },
  {
    id: 'rack-panduit-24u',
    type: 'rack',
    baseElementType: 'rack',
    manufacturer: 'Panduit',
    modelName: 'Net-Access Wall/Floor 24U Cabinet',
    partNumber: 'N8212B',
    specsSummary: 'كبينة توزيع فرعية 24U مع منظم كابلات عمودي وتأريض مدمج',
    warrantyYears: 5,
    defaultRackUnits: 24,
  },
  {
    id: 'sw-cisco-24p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: 'Catalyst 9200L 24-Port PoE+',
    partNumber: 'C9200L-24P-4G-E',
    specsSummary: '24× 1G PoE+ (370W)، 4× 1G SFP Uplinks، إدارة Layer 3',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 370,
  },
  {
    id: 'sw-cisco-48p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: 'Catalyst 9200L 48-Port PoE+',
    partNumber: 'C9200L-48P-4X-E',
    specsSummary: '48× 1G PoE+ (740W)، 4× 10G SFP+ Uplinks، إدارة Layer 3',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 740,
  },
  {
    id: 'sw-aruba-24p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HPE Aruba',
    modelName: 'Aruba CX 6100 24G Class4 PoE',
    partNumber: 'JL677A',
    specsSummary: '24× 1G PoE+ (370W)، 4× 10G SFP+ Uplinks، بدون مراوح مزعجة',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 370,
  },
  {
    id: 'sw-aruba-48p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HPE Aruba',
    modelName: 'Aruba CX 6100 48G Class4 PoE 4SFP+',
    partNumber: 'JL675A',
    specsSummary: '48× 1G PoE+ Class4 (370W / 740W)، 4× 10G SFP+ Uplinks، إدارة Layer 2/3',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 740,
  },
  {
    id: 'sw-aruba-48p-nonpoe',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HPE Aruba',
    modelName: 'Aruba CX 6100 48G 4SFP+ (Non-PoE)',
    partNumber: 'JL676A',
    specsSummary: '48× 1G Ethernet Data-Only (Non-PoE)، 4× 10G SFP+ Uplinks، إدارة مركزية Aruba Central',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'sw-unifi-24p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Ubiquiti',
    modelName: 'UniFi Pro Max 24 PoE',
    partNumber: 'USW-Pro-Max-24-PoE',
    specsSummary: '24 منفذ (16×1G + 8×2.5G) PoE++/PoE+ بقدرة 400W، شاشة لمس',
    warrantyYears: 2,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 370,
  },
  {
    id: 'sw-huawei-24-nonpoe',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Huawei',
    modelName: 'CloudEngine S5735-L24T4S-A1',
    partNumber: '98011245',
    specsSummary: '24× 1G Ethernet Data-Only (Non-PoE)، 4× 1G SFP Uplinks',
    warrantyYears: 3,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'jack-panduit-single',
    type: 'wallJack',
    baseElementType: 'wallJack',
    manufacturer: 'Panduit',
    modelName: 'Mini-Com Single RJ45 Cat6 Outlet',
    partNumber: 'CFPL1WHY',
    specsSummary: 'وجه جداري مفرد + مأخذ Cat6 Keystone Jack مطلي بالذهب',
    warrantyYears: 15,
    defaultJackVariant: 'single',
  },
  {
    id: 'jack-panduit-dual',
    type: 'wallJack',
    baseElementType: 'wallJack',
    manufacturer: 'Panduit',
    modelName: 'Mini-Com Dual RJ45 Cat6 Outlet',
    partNumber: 'CFPL2WHY',
    specsSummary: 'وجه جداري مزدوج + مأخذين Cat6 Keystone Jacks للبيانات والهاتف',
    warrantyYears: 15,
    defaultJackVariant: 'dual',
  },
  {
    id: 'ap-unifi-u6pro',
    type: 'wifiAp',
    baseElementType: 'wifiAp',
    manufacturer: 'Ubiquiti',
    modelName: 'UniFi U6-Pro Dual-Band Wi-Fi 6',
    partNumber: 'U6-Pro',
    specsSummary: 'Wi-Fi 6 (AX5400)، 300+ متصل متزامن، طاقة PoE 15W (802.3af)',
    warrantyYears: 2,
    defaultPowerWatts: 15,
    defaultCoverageRadiusMeters: 12,
  },
  {
    id: 'ap-aruba-505',
    type: 'wifiAp',
    baseElementType: 'wifiAp',
    manufacturer: 'HPE Aruba',
    modelName: 'Aruba AP-505 Indoor Wi-Fi 6',
    partNumber: 'R2H28A',
    specsSummary: 'Wi-Fi 6 (802.11ax)، هوائيات داخلية ذكية، طاقة 15W PoE',
    warrantyYears: 5,
    defaultPowerWatts: 15,
    defaultCoverageRadiusMeters: 13,
  },
  {
    id: 'ap-cisco-9120',
    type: 'wifiAp',
    baseElementType: 'wifiAp',
    manufacturer: 'Cisco',
    modelName: 'Catalyst 9120AXI Wi-Fi 6 Enterprise',
    partNumber: 'C9120AXI-E',
    specsSummary: 'Wi-Fi 6 مؤسسي عالي الكثافة، طاقة PoE+ 30W (802.3at)، تغطية واسعة',
    warrantyYears: 5,
    defaultPowerWatts: 30,
    defaultCoverageRadiusMeters: 15,
  },
  {
    id: 'pc-dell-optiplex-7010',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Dell',
    modelName: 'OptiPlex 7010 Workstation',
    partNumber: 'OPT-7010-I7',
    specsSummary: 'Intel Core i7، ذاكرة 16GB DDR4، قرص 512GB NVMe SSD، منفذ شبكة 1G RJ45',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i7-13700',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-hp-prodesk-400',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Hewlett Packard (HP)',
    modelName: 'ProDesk 400 G9 Desktop',
    partNumber: '6U5B3EA',
    specsSummary: 'Intel Core i5، ذاكرة 16GB، تخزين 512GB SSD، منفذ شبكة جيجابت Ethernet',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i5-12500',
      ramGb: 16,
      storage: '512GB SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-lenovo-thinkcentre-m70',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Lenovo',
    modelName: 'ThinkCentre M70q Gen 4',
    partNumber: '12E3000',
    specsSummary: 'جهاز مكتبي مدمج Tiny، معالج Core i5، ذاكرة 16GB، منفذ 1Gbps LAN + Wi-Fi 6',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i5-13400T',
      ramGb: 16,
      storage: '512GB NVMe',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet + Wi-Fi 6',
    },
  },
  {
    id: 'pc-apple-mac-workstation',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Apple',
    modelName: 'Mac mini / MacBook Pro Workstation',
    partNumber: 'MMFJ3',
    specsSummary: 'معالج Apple Silicon، ذاكرة موحدة 16GB، نظام macOS، منفذ شبكة جيجابت',
    warrantyYears: 2,
    computerSpecs: {
      cpu: 'Apple M2 / M3 Pro',
      ramGb: 16,
      storage: '512GB SSD',
      os: 'macOS',
      nicSpeed: '1Gbps / 2.5Gbps Ethernet',
    },
  },
  // Complete HP Network Printers Catalog — Chronologically Ordered Oldest (1993) -> Newest (2024+)
  ...HP_NETWORK_PRINTERS_SEED,
  {
    id: 'prt-canon-mf455dw',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Canon',
    modelName: 'i-SENSYS MF455dw Network MFP',
    partNumber: '5161C008',
    specsSummary: 'طابعة ليزر مكتبية شبكية متعددة المهام للأقسام (2022)، مسح ضوئي ثنائي، 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2022,
      printTech: 'ليزر أحادي متعددة المهام (MFP)',
      isColor: false,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD, WSD',
      nicSpeed: '1Gbps Ethernet + Wi-Fi',
    },
  },
  {
    id: 'prt-epson-m3170',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Epson',
    modelName: 'EcoTank WorkForce M3170 Network MFP',
    partNumber: 'C11CG92403',
    specsSummary: 'طابعة خزان حبر اقتصادية شبكية (2019) مع ناسخ وماسح ضوئي، منفذ Ethernet 100/1000',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2019,
      printTech: 'خزان حبر (EcoTank Inkjet MFP)',
      isColor: false,
      hasDuplexScanner: true,
      protocols: 'IPP 631, RAW 9100, AirPrint',
      nicSpeed: '100/1000 Mbps Ethernet + Wi-Fi',
    },
  },
  {
    id: 'prt-brother-l8900cdw',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Brother',
    modelName: 'MFC-L8900CDW Business Laser MFP',
    partNumber: 'MFCL8900CDW',
    specsSummary: 'طابعة ليزر ملونة مؤسسية عالية التحمل للإدارات (2017)، Gigabit LAN، مصادقة NFC',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2017,
      printTech: 'ليزر ملون مؤسسي (Color MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD, SNMPv3',
      nicSpeed: '1Gbps Ethernet + Wi-Fi',
    },
  },
  {
    id: 'fiber-corning-odf-24',
    type: 'fiber',
    baseElementType: 'fiber',
    manufacturer: 'Corning',
    modelName: 'LANscape 1U 24-Core SMF OS2 ODF',
    partNumber: 'CCH-01U-SM24',
    specsSummary: 'لوحة توزيع ألياف أحادية النمط (SMF OS2) قطر 9/125μm سعة 24 شعيرة LC Duplex، غلاف أصفر',
    warrantyYears: 15,
  },
  {
    id: 'fiber-commscope-mm-om4',
    type: 'fiber',
    baseElementType: 'fiber',
    manufacturer: 'CommScope',
    modelName: 'SYSTIMAX LazrSPEED MMF OM4 12-Core Panel',
    partNumber: '760242110',
    specsSummary: 'لوحة ألياف متعددة الأنماط (MMF OM4) قطر 50/125μm سرعة 40G/100G موصل LC',
    warrantyYears: 15,
  },
  {
    id: 'fiber-huawei-ont-ftth',
    type: 'fiber',
    baseElementType: 'fiber',
    manufacturer: 'Huawei',
    modelName: 'OptiXstar EG8145X6 FTTH ONT',
    partNumber: 'ONT-GPON-AX3000',
    specsSummary: 'طرفية ألياف FTTH GPON أحادية النمط SC/APC مع 4 منافذ Gigabit',
    warrantyYears: 3,
  },
  {
    id: 'sw-cisco-2960x-24ps',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: 'Catalyst 2960-X 24-Port GigE PoE+',
    partNumber: 'WS-C2960X-24PS-L',
    specsSummary: '24× 1G PoE+ (370W)، 4× 1G SFP Uplinks، سويتش توزيع راك قياسي',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 370,
  },
  {
    id: 'sw-hp-procurve-4204vl',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HP ProCurve Networking',
    modelName: 'ProCurve Switch 4204vl Modular Chassis (4-Slot)',
    partNumber: 'J8770A',
    specsSummary: 'سويتش معياري 4 فتحات (4-Slot Modular Chassis) مع وحدات Mini-GBIC / SFP للألياف البصرية (J8776A)',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'sw-hp-procurve-6200yl-24g',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HP ProCurve Networking',
    modelName: 'ProCurve Switch 6200yl-24G (J8992A)',
    partNumber: 'J8992A',
    specsSummary: 'سويتش ألياف بصرية مركزي ProCurve Switch 6200yl-24G-mGBIC (24 منفذ Mini-GBIC / SFP Gigabit لتجميع مسارات الألياف SMF/MMF)',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'sw-hp-procurve-24g-poe',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HP ProCurve Networking',
    modelName: 'ProCurve 2910al / 2530-24G PoE+ Switch',
    partNumber: 'J9145A',
    specsSummary: '24× 10/100/1000 RJ45 PoE+ مع 4 منافذ Dual-Personality SFP للربط بالباتش بانل',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 370,
  },
  {
    id: 'fiber-odf-24-sc-duplex',
    type: 'fiber',
    baseElementType: 'fiber',
    manufacturer: 'Corning / Generic Rack ODF',
    modelName: '1U 24-Port SC Duplex Fiber Patch Panel (ODF)',
    partNumber: 'ODF-1U-24SC-DX',
    specsSummary: 'لوحة توزيع ألياف بصرية راك 1U مرقمة (1–24) بمخارج SC Duplex للألياف المتعددة البرتقالية والأحادية الصفراء',
    warrantyYears: 15,
  },
  {
    id: 'fiber-odf-24-angled-sc',
    type: 'fiber',
    baseElementType: 'fiber',
    manufacturer: 'CommScope / SYSTIMAX',
    modelName: '1U 24-Port Angled SC/LC Fiber Enclosure',
    partNumber: 'ODF-1U-24ANG',
    specsSummary: 'لوحة إنهاء ألياف بصرية بزاوية مائلة (01–24 Angled Slots) لحماية انحناء الشعيرات الضوئية',
    warrantyYears: 15,
  },
  {
    id: 'fiber-odf-12-sc-simplex',
    type: 'fiber',
    baseElementType: 'fiber',
    manufacturer: 'Generic Telecom ODF',
    modelName: '1U 12-Port SC/UPC Blue Adapter Fiber Panel',
    partNumber: 'ODF-1U-12SC-BL',
    specsSummary: 'لوحة توزيع ألياف علوية 1U سعة 12 مخرج SC/UPC أزرق لربط الكوابل الرئيسية',
    warrantyYears: 15,
  },
  {
    id: 'rtr-cisco-isr-4331',
    type: 'router',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: 'ISR 4300 Series Integrated Services Router (ISR 4331)',
    partNumber: 'ISR4331/K9',
    specsSummary: 'راوتر خدمات متكاملة Cisco 4300 Series (1U Rackmount) بـ 3 منافذ GE/SFP لربط الفروع والـ WAN',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'vgw-cisco-2911-voice',
    type: 'voice_gateway',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: '2911 Voice/ Analog FXS-FXO ISR Gateway (EHWIC)',
    partNumber: 'CISCO2911-V/K9',
    specsSummary: 'بوابة صوت وسنترال Cisco 2911 (2U) مزودة بـ 3 كروت EHWIC-4FXS/FXO-DID لتوصيل خطوط الهاتف الأرضية',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'ont-alcatel-gpon-g24240e',
    type: 'gpon_ont',
    baseElementType: 'fiber',
    manufacturer: 'Alcatel-Lucent (Nokia)',
    modelName: 'GPON ONT G-24240E-Q (24-Port GE + SC/APC Optics)',
    partNumber: 'G-24240E-Q',
    specsSummary: 'طرفية ألياف بصرية مؤسسية 1U (2.5G/1.25G 20km SC/APC) مع 24 منفذ Gigabit Ethernet ومؤشرات LED (1–24)',
    warrantyYears: 5,
  },
  {
    id: 'pp-commscope-systimax-24p',
    type: 'patch_panel',
    baseElementType: 'rack',
    manufacturer: 'CommScope SYSTIMAX',
    modelName: 'SYSTIMAX 360GS10E 24-Port Cat6/Cat6A Patch Panel',
    partNumber: '760152561',
    specsSummary: 'باتش بانل نحاسي 1U سعة 24 منفذ RJ45 مقسم إلى 4 مجموعات (6 منافذ لكل مجموعة) مع بطاقات ترقيم',
    warrantyYears: 15,
    defaultRackUnits: 24,
  },
  {
    id: 'cm-netbox-2u-duct',
    type: 'cable_organizer',
    baseElementType: 'rack',
    manufacturer: 'NetBox / Panduit',
    modelName: '2U Horizontal Finger-Duct Rack Cable Manager',
    partNumber: 'CM-2U-RING',
    specsSummary: 'منظم كابلات أفقي للراك بحلقات توجيه أمامية لتنظيم وترتيب أسلاك الباتش كورد (Patch Cords)',
    warrantyYears: 10,
    defaultRackUnits: 12,
  },
  // Extended Switches Library
  {
    id: 'sw-cisco-9300-48p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: 'Catalyst 9300 48-Port PoE+ (Distribution)',
    partNumber: 'C9300-48P-E',
    specsSummary: '48× 1G PoE+ (715W)، 8× 10G SFP+ Uplinks، إدارة Layer 3 + StackWise-480',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 740,
  },
  {
    id: 'sw-cisco-9500-24y4c',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Cisco',
    modelName: 'Catalyst 9500 24-Port 25G/10G Fiber Core',
    partNumber: 'C9500-24Y4C-E',
    specsSummary: 'سويتش قلب شبكة ألياف بصرية (Core Fiber) 24× SFP28 + 4× 100G QSFP28',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'sw-aruba-6200f-48g',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HPE Aruba',
    modelName: 'Aruba CX 6200F 48G Class4 PoE 4SFP+',
    partNumber: 'JL728A',
    specsSummary: '48× 1G PoE+ (740W)، 4× 10G SFP+، تجميع VSF وإدارة Layer 3',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 740,
  },
  {
    id: 'sw-aruba-6300m-24srf',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'HPE Aruba',
    modelName: 'Aruba CX 6300M 24-Port SFP+ Fiber Core',
    partNumber: 'JL658A',
    specsSummary: 'سويتش تجميع ألياف بصرية 24× 10G SFP+ مع 4× 50G SFP56 لربط المباني',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'sw-huawei-s5735-48p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Huawei',
    modelName: 'CloudEngine S5735-L48P4X-A1 48-Port PoE+',
    partNumber: '98011258',
    specsSummary: '48× 1G PoE+ (740W)، 4× 10G SFP+ Uplinks، إدارة Layer 2/3',
    warrantyYears: 3,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 740,
  },
  {
    id: 'sw-huawei-s6730-24x',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Huawei',
    modelName: 'CloudEngine S6730-H24X6C 10G Fiber Core',
    partNumber: '02352FXJ',
    specsSummary: 'سويتش قلب شبكة ألياف 24× 10G SFP+ مع 6× 40G/100G QSFP28',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: false,
    defaultPoeBudgetWatts: 0,
  },
  {
    id: 'sw-unifi-48-poe',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Ubiquiti',
    modelName: 'UniFi Pro 48 PoE (USW-Pro-48-PoE)',
    partNumber: 'USW-Pro-48-PoE',
    specsSummary: '48× 1G PoE+/PoE++ (600W)، 4× 10G SFP+، إدارة UniFi Layer 3',
    warrantyYears: 2,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 600,
  },
  {
    id: 'sw-tplink-sg3428mp',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'TP-Link',
    modelName: 'Omada TL-SG3428MP 24-Port PoE+ JetStream',
    partNumber: 'TL-SG3428MP',
    specsSummary: '24× 1G PoE+ (384W)، 4× SFP، إدارة سحابية Omada SDN L2+',
    warrantyYears: 5,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 384,
  },
  {
    id: 'sw-tplink-sg3452p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'TP-Link',
    modelName: 'Omada TL-SG3452P 48-Port PoE+ JetStream',
    partNumber: 'TL-SG3452P',
    specsSummary: '48× 1G PoE+ (384W)، 4× SFP، سويتش وصول إداري للمكاتب',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 384,
  },
  {
    id: 'sw-mikrotik-crs328-24p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'MikroTik',
    modelName: 'CRS328-24P-4S+RM 24-Port PoE+ 4×SFP+',
    partNumber: 'CRS328-24P-4S+RM',
    specsSummary: '24× 1G PoE+ (450W)، 4× 10G SFP+، نظام RouterOS / SwOS المزدوج',
    warrantyYears: 2,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 450,
  },
  {
    id: 'sw-fortinet-fs124f-fpoe',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Fortinet',
    modelName: 'FortiSwitch 124F-FPOE 24-Port PoE+',
    partNumber: 'FS-124F-FPOE',
    specsSummary: '24× 1G Full PoE+ (370W)، 4× SFP+، إدارة آمنة عبر FortiLink',
    warrantyYears: 3,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 370,
  },
  {
    id: 'sw-juniper-ex2300-48p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'Juniper Networks',
    modelName: 'EX2300-48P 48-Port Gigabit PoE+',
    partNumber: 'EX2300-48P',
    specsSummary: '48× 1G PoE+ (750W)، 4× 10G SFP+، نظام Junos OS Layer 3',
    warrantyYears: 5,
    defaultPorts: 48,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 740,
  },
  {
    id: 'sw-dlink-dgs1210-28p',
    type: 'switch',
    baseElementType: 'switch',
    manufacturer: 'D-Link',
    modelName: 'DGS-1210-28P 24-Port Smart PoE+ Switch',
    partNumber: 'DGS-1210-28P',
    specsSummary: '24× 1G PoE+ (193W)، 4× SFP، سويتش ذكي للمكاتب والفروع',
    warrantyYears: 3,
    defaultPorts: 24,
    defaultIsPoe: true,
    defaultPoeBudgetWatts: 193,
  },
  // Extended Computers Library
  {
    id: 'pc-dell-latitude-5440',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Dell',
    modelName: 'Latitude 5440 Business Laptop',
    partNumber: 'LAT-5440-I7',
    specsSummary: 'لابتوب أعمال 14" • Intel Core i7، 16GB DDR4، 512GB NVMe، منفذ 1GbE RJ45 + Wi-Fi 6E',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i7-1365U',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet + Wi-Fi 6E',
    },
  },
  {
    id: 'pc-dell-optiplex-aio-7410',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Dell',
    modelName: 'OptiPlex 7410 All-in-One 24"',
    partNumber: 'OPT-7410-AIO',
    specsSummary: 'كمبيوتر مكتبي متكامل All-in-One شاشة 24" • Core i7، 16GB، 512GB NVMe، 1GbE LAN',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i7-13700T',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet + Wi-Fi 6E',
    },
  },
  {
    id: 'pc-dell-precision-3660',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Dell',
    modelName: 'Precision 3660 CAD/Engineering Workstation',
    partNumber: 'PRC-3660-WKS',
    specsSummary: 'محطة عمل هندسية للتصميم والمخططات • Core i9، 32GB ECC، 1TB NVMe، RTX A2000، 2.5GbE',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i9-13900',
      ramGb: 32,
      storage: '1TB NVMe SSD',
      os: 'Windows 11 Pro for Workstations',
      nicSpeed: '2.5Gbps Ethernet',
    },
  },
  {
    id: 'pc-hp-elitedesk-800-g9',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Hewlett Packard (HP)',
    modelName: 'EliteDesk 800 G9 SFF Enterprise Desktop',
    partNumber: '6B2Y1EA',
    specsSummary: 'كمبيوتر مكتبي مؤسسي SFF • Core i7، 16GB DDR5، 512GB NVMe، منفذ 1GbE + Intel vPro',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i7-13700',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-hp-elitebook-840-g10',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Hewlett Packard (HP)',
    modelName: 'EliteBook 840 G10 Business Laptop',
    partNumber: '818G4EA',
    specsSummary: 'لابتوب أعمال مؤسسي • Core i7، 16GB DDR5، 512GB NVMe، Wi-Fi 6E + USB-C LAN',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i7-1355U',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: 'Wi-Fi 6E + 1Gbps Dock LAN',
    },
  },
  {
    id: 'pc-hp-proone-440-g9',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Hewlett Packard (HP)',
    modelName: 'ProOne 440 G9 23.8" All-in-One PC',
    partNumber: '6B2E9EA',
    specsSummary: 'كمبيوتر متكامل All-in-One للاستقبال والعيادات • Core i5، 16GB، 512GB SSD، 1GbE',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i5-13500T',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet + Wi-Fi 6',
    },
  },
  {
    id: 'pc-hp-z2-g9-workstation',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Hewlett Packard (HP)',
    modelName: 'Z2 Tower G9 Engineering Workstation',
    partNumber: '5F0M9EA',
    specsSummary: 'محطة عمل هندسية عالية الأداء • Core i9، 32GB DDR5، 1TB NVMe، منفذ 1GbE/10GbE',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i9-13900K',
      ramGb: 32,
      storage: '1TB NVMe SSD',
      os: 'Windows 11 Pro for Workstations',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-lenovo-thinkpad-t14-g4',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Lenovo',
    modelName: 'ThinkPad T14 Gen 4 Business Laptop',
    partNumber: '21HD002U',
    specsSummary: 'لابتوب أعمال متين • Core i7، 16GB، 512GB NVMe، منفذ 1GbE RJ45 مدمج + Wi-Fi 6E',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i7-1355U',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet + Wi-Fi 6E',
    },
  },
  {
    id: 'pc-lenovo-thinkstation-p3',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Lenovo',
    modelName: 'ThinkStation P3 Tower Workstation',
    partNumber: '30GS001M',
    specsSummary: 'محطة عمل احترافية للرسوميات والشبكات • Core i9، 32GB DDR5، 1TB NVMe، 1GbE',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i9-13900',
      ramGb: 32,
      storage: '1TB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-apple-imac-24',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Apple',
    modelName: 'iMac 24" (Apple M3) All-in-One',
    partNumber: 'MQRQ3',
    specsSummary: 'كمبيوتر مكتبي متكامل iMac 24" • شريحة Apple M3، 16GB، 512GB SSD، 1Gbps Ethernet',
    warrantyYears: 2,
    computerSpecs: {
      cpu: 'Apple M3 8-Core',
      ramGb: 16,
      storage: '512GB SSD',
      os: 'macOS',
      nicSpeed: '1Gbps Ethernet + Wi-Fi 6E',
    },
  },
  {
    id: 'pc-asus-expertcenter-d7',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'ASUS',
    modelName: 'ExpertCenter D7 SFF Business Desktop',
    partNumber: 'D700SD-I5',
    specsSummary: 'كمبيوتر مكتبي للأقسام الإدارية • Core i5، 16GB، 512GB NVMe، 1Gbps LAN',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i5-13400',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-acer-veriton-m4',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Acer',
    modelName: 'Veriton M4 Business Desktop PC',
    partNumber: 'VM4690G',
    specsSummary: 'كمبيوتر مكتبي قياسي للموظفين • Core i5، 16GB، 512GB SSD، 1Gbps Ethernet',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core i5-12400',
      ramGb: 16,
      storage: '512GB SSD',
      os: 'Windows 11 Pro',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'pc-microsoft-surface-laptop',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Microsoft',
    modelName: 'Surface Laptop 6 for Business',
    partNumber: 'ZLQ-00001',
    specsSummary: 'لابتوب أعمال محمول • Intel Core Ultra 7، 16GB، 512GB SSD، Wi-Fi 6E + Thunderbolt',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'Intel Core Ultra 7 165H',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Windows 11 Pro',
      nicSpeed: 'Wi-Fi 6E + Dock Ethernet',
    },
  },
  {
    id: 'pc-linux-ubuntu-workstation',
    type: 'computer',
    baseElementType: 'computer',
    manufacturer: 'Linux / Ubuntu',
    modelName: 'Ubuntu Linux Enterprise Workstation',
    partNumber: 'LNX-WS-24',
    specsSummary: 'محطة عمل لينكس (Ubuntu / Debian) للمطورين والأنظمة • 16GB RAM، NVMe SSD، 1Gbps Ethernet + SSH',
    warrantyYears: 3,
    computerSpecs: {
      cpu: 'x86_64 / ARM64 Multi-Core',
      ramGb: 16,
      storage: '512GB NVMe SSD',
      os: 'Ubuntu Linux 24.04 LTS',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  // Extended Printers Library (Other Vendors with releaseYear metadata)
  {
    id: 'prt-canon-ir-adv-c3830i',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Canon',
    modelName: 'imageRUNNER ADVANCE DX C3830i A3 MFP',
    partNumber: '4917C002',
    specsSummary: 'آلة تصوير وطباعة ليزر ملونة A3/A4 للإدارات (2021)، مسح شبكي SMB/FTP، منفذ 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2021,
      printTech: 'ليزر ملون A3/A4 متعددة المهام (Departmental MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD 515, SMB Scan',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'prt-ricoh-im-c3000',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Ricoh',
    modelName: 'IM C3000 Color Laser A3 MFP',
    partNumber: '418406',
    specsSummary: 'طابعة وناسخة ليزر ملونة A3/A4 (2019) بسرعة 30 صفحة/د للأقسام والمؤسسات، 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2019,
      printTech: 'ليزر ملون A3/A4 (Color Copier MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD 515, SMB, SNMP',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'prt-xerox-altalink-c8130',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Xerox',
    modelName: 'AltaLink C8130 Color A3 Multifunction',
    partNumber: 'C8130V_F',
    specsSummary: 'طابعة وناسخة ليزر ملونة A3 مؤسسية (2020) مع أمان عالي وبروتوكولات الطباعة الشبكية، 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2020,
      printTech: 'ليزر ملون مؤسسي A3 (Color MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD 515, WSD, SNMPv3',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'prt-kyocera-taskalfa-3554ci',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Kyocera',
    modelName: 'TASKalfa 3554ci Color A3 MFP',
    partNumber: '1102Y93NL0',
    specsSummary: 'آلة تصوير وطابعة ليزر ملونة A3/A4 عالية التحمل (2021) بسرعة 35 صفحة/د، 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2021,
      printTech: 'ليزر ملون A3 عالي التحمل (Color MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD 515, SNMP',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'prt-konica-bizhub-c360i',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Konica Minolta',
    modelName: 'bizhub C360i Color A3 MFP',
    partNumber: 'AA2J021',
    specsSummary: 'طابعة وناسخة ليزر ملونة A3/A4 (2019) بسرعة 36 صفحة/د، مسح ضوئي مزدوج، 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2019,
      printTech: 'ليزر ملون A3/A4 (bizhub MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, LPD 515, SMB',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'prt-zebra-zd421-barcode',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Zebra',
    modelName: 'ZD421 / ZT411 Network Barcode Thermal Printer',
    partNumber: 'ZD4A042-D0EE',
    specsSummary: 'طابعة باركود وملصقات حرارية شبكية (2021) للعيادات والمختبرات والمستودعات (ZPL / RAW 9100)',
    warrantyYears: 2,
    printerSpecs: {
      releaseYear: 2021,
      printTech: 'حراري لطباعة الباركود والملصقات (Thermal Barcode)',
      isColor: false,
      hasDuplexScanner: false,
      protocols: 'RAW 9100, ZPL II, SNMP, HTTP',
      nicSpeed: '100Mbps Ethernet',
    },
  },
  {
    id: 'prt-lexmark-ms622de',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Lexmark',
    modelName: 'MS622de Enterprise Mono Laser Printer',
    partNumber: '36S0520',
    specsSummary: 'طابعة ليزر أحادية شبكية (2018) بسرعة 50 صفحة/د مع شاشة لمس وأمان مؤسسي، 1Gbps LAN',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2018,
      printTech: 'ليزر أحادي مؤسسي (Mono Laser)',
      isColor: false,
      hasDuplexScanner: false,
      protocols: 'RAW 9100, IPP 631, LPD 515, SNMP',
      nicSpeed: '1Gbps Ethernet',
    },
  },
  {
    id: 'prt-epson-wfc5890',
    type: 'printer',
    baseElementType: 'printer',
    manufacturer: 'Epson',
    modelName: 'WorkForce Pro WF-C5890 Network Color MFP',
    partNumber: 'C11CK23401',
    specsSummary: 'طابعة أعمال ملونة شبكية متعددة المهام (2022) بتقنية PrecisionCore، طباعة ومسح مزدوج، 1GbE',
    warrantyYears: 3,
    printerSpecs: {
      releaseYear: 2022,
      printTech: 'حبر أعمال ملون متعددة المهام (Business Color MFP)',
      isColor: true,
      hasDuplexScanner: true,
      protocols: 'RAW 9100, IPP 631, AirPrint, SMB Scan',
      nicSpeed: '1Gbps Ethernet + Wi-Fi',
    },
  },
];

const SEEDED_PRINTER_ORDER_INDEX = new Map(
  SEEDED_DEVICE_CATALOG.filter((item) => item.type === 'printer' || item.baseElementType === 'printer').map(
    (item, idx) => [item.id, idx]
  )
);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

const VALID_CABLE_TYPES = new Set([
  'Cat5',
  'Cat5e',
  'Cat6',
  'Cat6A',
  'Cat7',
  'Cat7A',
  'Cat8',
  'Cat8_2',
  'SMF_OS1',
  'SMF_OS2',
  'MMF_OM1',
  'MMF_OM2',
  'MMF_OM3',
  'MMF_OM4',
  'MMF_OM5',
  'FIBER_ARMORED',
  'FIBER_FTTH',
  'FIBER_MPO',
  'FIBER_ADSS',
]);

const VALID_EXTENSION_METHODS = new Set([
  'indoor_tray',
  'conduit_wall',
  'riser_vertical',
  'underground_duct',
  'aerial_messenger',
  'direct_patch',
]);

function parseOptionalJson(raw, fallback = undefined) {
  if (raw == null || raw === '') return fallback;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

function serializeElementExtraSpecs(el) {
  const extra = {};
  if (el.roomId) extra.roomId = String(el.roomId);
  if (el.ipAddress) extra.ipAddress = String(el.ipAddress).trim();
  if (el.rotationDeg != null && el.rotationDeg !== 0) extra.rotationDeg = Number(el.rotationDeg);
  if (el.fiberRole) extra.fiberRole = el.fiberRole;
  if (el.cableType) extra.cableType = el.cableType;
  if (el.fiberCoreCount != null) extra.fiberCoreCount = Number(el.fiberCoreCount);
  if (el.fiberConnector) extra.fiberConnector = el.fiberConnector;
  if (el.computerSpecs) extra.computerSpecs = el.computerSpecs;
  if (el.printerSpecs) extra.printerSpecs = el.printerSpecs;
  if (Array.isArray(el.connectedSwitchIds) && el.connectedSwitchIds.length > 0) {
    extra.connectedSwitchIds = el.connectedSwitchIds.map((id) => String(id));
  }
  return Object.keys(extra).length > 0 ? JSON.stringify(extra) : null;
}

export class NetPlanDatabase {
  constructor(dbPath = path.resolve(process.cwd(), 'data', 'netplan.db')) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedDefaults();
  }

  close() {
    this.db.close();
  }

  inTransaction(fn) {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if transaction already ended
      }
      throw err;
    }
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        PRIMARY KEY (role_id, permission_id)
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role_id INTEGER NOT NULL REFERENCES roles(id),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        organization_name TEXT NOT NULL,
        facility_name TEXT NOT NULL,
        site_code TEXT NOT NULL,
        facility_type TEXT NOT NULL,
        facilities_count INTEGER NOT NULL DEFAULT 1,
        total_floors INTEGER NOT NULL DEFAULT 1,
        city TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        contact_engineer TEXT NOT NULL DEFAULT '',
        contact_phone TEXT NOT NULL DEFAULT '',
        reference_number TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        creation_method TEXT NOT NULL DEFAULT 'autoLayout',
        active_sub_facility_id TEXT,
        active_site_id TEXT,
        layers_json TEXT NOT NULL,
        snap_to_grid INTEGER NOT NULL DEFAULT 1,
        is_active_workspace INTEGER NOT NULL DEFAULT 0,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sub_facilities (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        floors_count INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS floors (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        sub_facility_id TEXT REFERENCES sub_facilities(id) ON DELETE CASCADE,
        floor_number INTEGER NOT NULL DEFAULT 1,
        site_code TEXT NOT NULL,
        name TEXT NOT NULL,
        planned_rooms_count INTEGER NOT NULL DEFAULT 3,
        planned_desks_count INTEGER NOT NULL DEFAULT 6,
        floorplan_url TEXT,
        floorplan_opacity REAL NOT NULL DEFAULT 0.95,
        pixels_per_meter REAL NOT NULL DEFAULT 25
      );

      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        floor_id TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        width REAL NOT NULL,
        height REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS employee_desks (
        id TEXT PRIMARY KEY,
        floor_id TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        room_id TEXT REFERENCES rooms(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        width REAL NOT NULL,
        height REAL NOT NULL,
        rotation_deg REAL NOT NULL DEFAULT 0,
        required_jacks INTEGER NOT NULL DEFAULT 2
      );

      CREATE TABLE IF NOT EXISTS network_elements (
        id TEXT PRIMARY KEY,
        floor_id TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        manufacturer TEXT,
        model_name TEXT,
        part_number TEXT,
        serial_or_mac TEXT,
        specs_summary TEXT,
        warranty_years INTEGER,
        rack_code TEXT,
        rack_units INTEGER,
        ports INTEGER,
        is_poe INTEGER,
        poe_budget_watts REAL,
        rack_id TEXT,
        jack_variant TEXT,
        power_watts REAL,
        coverage_radius_meters REAL,
        connected_switch_id TEXT
      );

      CREATE TABLE IF NOT EXISTS cables (
        id TEXT PRIMARY KEY,
        floor_id TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        source_switch_id TEXT NOT NULL,
        target_element_id TEXT NOT NULL,
        waypoints_json TEXT NOT NULL,
        cable_type TEXT NOT NULL DEFAULT 'Cat6'
      );

      CREATE TABLE IF NOT EXISTS architectural_walls (
        id TEXT PRIMARY KEY,
        floor_id TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        x1 REAL NOT NULL,
        y1 REAL NOT NULL,
        x2 REAL NOT NULL,
        y2 REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        username TEXT,
        action TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS device_types (
        code TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        base_element_type TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS device_catalog (
        id TEXT PRIMARY KEY,
        type_code TEXT NOT NULL,
        base_element_type TEXT NOT NULL,
        manufacturer TEXT NOT NULL,
        model_name TEXT NOT NULL,
        part_number TEXT NOT NULL DEFAULT '',
        specs_summary TEXT NOT NULL DEFAULT '',
        warranty_years INTEGER NOT NULL DEFAULT 3,
        default_ports INTEGER,
        default_is_poe INTEGER,
        default_poe_budget_watts REAL,
        default_rack_units INTEGER,
        default_jack_variant TEXT,
        default_power_watts REAL,
        default_coverage_radius_meters REAL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS network_scans (
        id TEXT PRIMARY KEY,
        trigger_type TEXT NOT NULL,
        interface_name TEXT NOT NULL,
        subnet_cidr TEXT NOT NULL,
        gateway_ip TEXT,
        gateway_mac TEXT,
        local_ip TEXT,
        devices_count INTEGER NOT NULL DEFAULT 0,
        ranges_json TEXT NOT NULL DEFAULT '[]',
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS discovered_devices (
        id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL REFERENCES network_scans(id) ON DELETE CASCADE,
        ip_address TEXT NOT NULL,
        mac_address TEXT NOT NULL,
        hostname TEXT NOT NULL DEFAULT '',
        vendor TEXT NOT NULL DEFAULT '',
        interface_name TEXT NOT NULL,
        subnet_range TEXT NOT NULL DEFAULT '',
        is_gateway INTEGER NOT NULL DEFAULT 0,
        is_local_host INTEGER NOT NULL DEFAULT 0,
        is_wired INTEGER NOT NULL DEFAULT 0,
        rtt_ms REAL,
        hops INTEGER,
        catalog_entry_id TEXT,
        matched_element_id TEXT,
        assigned_room_id TEXT,
        assigned_floor_id TEXT,
        notes TEXT NOT NULL DEFAULT '',
        discovered_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_ip_ranges (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        from_ip TEXT NOT NULL,
        to_ip TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS exported_reports (
        id TEXT PRIMARY KEY,
        entity_id TEXT,
        report_title TEXT NOT NULL,
        report_subtitle TEXT NOT NULL DEFAULT '',
        organization_name TEXT NOT NULL DEFAULT '',
        facility_name TEXT NOT NULL DEFAULT '',
        site_code TEXT NOT NULL DEFAULT '',
        reference_number TEXT NOT NULL DEFAULT '',
        template_id TEXT NOT NULL DEFAULT 'executive_engineering',
        orientation TEXT NOT NULL DEFAULT 'portrait',
        page_size TEXT NOT NULL DEFAULT 'A4',
        color_profile TEXT NOT NULL DEFAULT 'cmyk_fogra39',
        color_space TEXT NOT NULL DEFAULT 'DeviceCMYK',
        file_name TEXT NOT NULL,
        page_count INTEGER NOT NULL DEFAULT 1,
        byte_length INTEGER NOT NULL DEFAULT 0,
        approval_status TEXT NOT NULL DEFAULT 'draft',
        review_score INTEGER NOT NULL DEFAULT 0,
        exported_by TEXT NOT NULL DEFAULT '',
        exported_at TEXT NOT NULL,
        engineering_fingerprint TEXT NOT NULL DEFAULT '',
        metrics_json TEXT NOT NULL DEFAULT '{}',
        config_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_exported_reports_entity_time
        ON exported_reports(entity_id, exported_at DESC);

      CREATE TABLE IF NOT EXISTS site_handover_forms (
        id TEXT PRIMARY KEY,
        entity_id TEXT,
        sub_facility_id TEXT,
        form_number TEXT NOT NULL,
        survey_date TEXT NOT NULL DEFAULT '',
        fill_mode TEXT NOT NULL DEFAULT 'digital_filled',
        beneficiary_entity TEXT NOT NULL,
        site_name TEXT NOT NULL DEFAULT '',
        site_code TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        linked_sites_count INTEGER NOT NULL DEFAULT 1,
        linked_sites_summary TEXT NOT NULL DEFAULT '',
        planned_points_count INTEGER NOT NULL DEFAULT 0,
        planned_wall_jacks_count INTEGER NOT NULL DEFAULT 0,
        planned_keystone_ports_count INTEGER NOT NULL DEFAULT 0,
        planned_wifi_aps_count INTEGER NOT NULL DEFAULT 0,
        planned_switches_count INTEGER NOT NULL DEFAULT 0,
        planned_racks_count INTEGER NOT NULL DEFAULT 0,
        planned_offices_count INTEGER NOT NULL DEFAULT 0,
        has_fiber_extension INTEGER NOT NULL DEFAULT 0,
        fiber_meters REAL NOT NULL DEFAULT 0,
        fiber_links_count INTEGER NOT NULL DEFAULT 0,
        field_checks_json TEXT NOT NULL DEFAULT '[]',
        points_operational_status TEXT NOT NULL DEFAULT 'unselected',
        beneficiary_notes TEXT NOT NULL DEFAULT '',
        handwriting_lines_count INTEGER NOT NULL DEFAULT 6,
        director_name TEXT NOT NULL DEFAULT '',
        director_title TEXT NOT NULL DEFAULT 'مدير الجهة المستفيدة',
        director_signature_date TEXT NOT NULL DEFAULT '',
        technician_name TEXT NOT NULL DEFAULT '',
        technician_title TEXT NOT NULL DEFAULT 'فني المسح الميداني وتأسيس الشبكات',
        technician_signature_date TEXT NOT NULL DEFAULT '',
        logo_data_url TEXT,
        digital_seal_json TEXT,
        seal_code TEXT,
        engineering_fingerprint TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_site_handover_entity_time
        ON site_handover_forms(entity_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    this.ensureColumn('network_scans', 'ranges_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('network_scans', 'scan_mode', "TEXT NOT NULL DEFAULT 'fast'");
    this.ensureColumn('network_scans', 'scanned_ips_count', "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn('network_scans', 'overlap_analysis_json', "TEXT NOT NULL DEFAULT '{}'");
    this.ensureColumn('discovered_devices', 'subnet_range', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('discovered_devices', 'device_category', "TEXT NOT NULL DEFAULT 'unknown'");
    this.ensureColumn('discovered_devices', 'detected_services_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('discovered_devices', 'detected_details', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('discovered_devices', 'device_status', "TEXT NOT NULL DEFAULT 'active'");
    this.ensureColumn('discovered_devices', 'discovery_method', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('discovered_devices', 'detected_os', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('discovered_devices', 'os_family', "TEXT NOT NULL DEFAULT 'unknown'");
    this.ensureColumn('discovered_devices', 'ttl', 'INTEGER');
    this.ensureColumn('discovered_devices', 'hardware_model', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('discovered_devices', 'recognition_confidence', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('discovered_devices', 'catalog_manual_override', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('discovered_devices', 'assigned_building_id', 'TEXT');
    this.ensureColumn('discovered_devices', 'assigned_desk_id', 'TEXT');
    this.ensureColumn('discovered_devices', 'assigned_location', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('device_catalog', 'extra_specs_json', "TEXT NOT NULL DEFAULT '{}'");
    this.ensureColumn('cables', 'color', 'TEXT');
    this.ensureColumn('cables', 'label_style_json', 'TEXT');
    this.ensureColumn('cables', 'extension_method', 'TEXT');
    this.ensureColumn('cables', 'inter_building_meters', 'REAL');
    this.ensureColumn('cables', 'inter_building_direction_deg', 'REAL');
    this.ensureColumn('cables', 'exterior_entry_point_json', 'TEXT');
    this.ensureColumn('cables', 'campus_waypoints_json', 'TEXT');
    this.ensureColumn('sub_facilities', 'extra_json', 'TEXT');
    this.ensureColumn('entities', 'entity_map_url', 'TEXT');
    this.ensureColumn('entities', 'exterior_site_plan_json', 'TEXT');
    this.ensureColumn('entities', 'entity_map_opacity', 'REAL');
    this.ensureColumn('network_elements', 'scale', 'REAL');
    this.ensureColumn('network_elements', 'label_style_json', 'TEXT');
    this.ensureColumn('network_elements', 'extra_specs_json', 'TEXT');
    this.ensureColumn('rooms', 'label_style_json', 'TEXT');
    this.ensureColumn('rooms', 'extra_json', 'TEXT');
    this.ensureColumn('employee_desks', 'label_style_json', 'TEXT');
    this.ensureColumn('architectural_walls', 'label_style_json', 'TEXT');
    this.ensureColumn('architectural_walls', 'extra_json', 'TEXT');
    this.ensureColumn('floors', 'annotations_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('floors', 'building_symbols_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('floors', 'building_footprint_json', 'TEXT');
    this.ensureColumn('site_handover_forms', 'sub_facility_id', 'TEXT');

    // Secondary indexes to prevent full-table scans on large multi-building workspaces & scan histories
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_discovered_devices_scan_id ON discovered_devices(scan_id);
      CREATE INDEX IF NOT EXISTS idx_discovered_devices_ip_discovered ON discovered_devices(ip_address, discovered_at DESC);
      CREATE INDEX IF NOT EXISTS idx_discovered_devices_discovered_at ON discovered_devices(discovered_at DESC);
      CREATE INDEX IF NOT EXISTS idx_network_scans_completed_at ON network_scans(completed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sub_facilities_entity_order ON sub_facilities(entity_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_floors_entity_number ON floors(entity_id, floor_number);
      CREATE INDEX IF NOT EXISTS idx_rooms_floor_id ON rooms(floor_id);
      CREATE INDEX IF NOT EXISTS idx_employee_desks_floor_id ON employee_desks(floor_id);
      CREATE INDEX IF NOT EXISTS idx_network_elements_floor_id ON network_elements(floor_id);
      CREATE INDEX IF NOT EXISTS idx_cables_floor_id ON cables(floor_id);
      CREATE INDEX IF NOT EXISTS idx_architectural_walls_floor_id ON architectural_walls(floor_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    `);
  }

  ensureColumn(table, column, definition) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  seedDefaults() {
    this.inTransaction(() => {
      const insertRole = this.db.prepare(
        `INSERT OR IGNORE INTO roles (name, display_name, description) VALUES (?, ?, ?)`
      );
      insertRole.run(
        'admin',
        'مدير النظام (Admin)',
        'صلاحيات كاملة لإنشاء وتعديل المنشآت والمرافق وإدارة المستخدمين والأدوار والتصميم'
      );
      insertRole.run(
        'user',
        'مهندس / مستخدم (User)',
        'صلاحيات الرسم والتصميم الهندسي داخل المخططات وعرض وتصدير جدول الكميات'
      );

      const insertPerm = this.db.prepare(
        `INSERT OR IGNORE INTO permissions (code, label) VALUES (?, ?)`
      );
      for (const perm of ALL_PERMISSIONS) {
        insertPerm.run(perm.code, perm.label);
      }

      const rpCountRow = this.db.prepare(`SELECT COUNT(*) AS cnt FROM role_permissions`).get();
      const getRole = this.db.prepare(`SELECT id FROM roles WHERE name = ?`);
      const getPerm = this.db.prepare(`SELECT id FROM permissions WHERE code = ?`);
      const linkRp = this.db.prepare(
        `INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`
      );

      if (!rpCountRow || Number(rpCountRow.cnt) === 0) {
        for (const [roleName, permCodes] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
          const roleRow = getRole.get(roleName);
          if (!roleRow) continue;
          for (const code of permCodes) {
            const permRow = getPerm.get(code);
            if (permRow) {
              linkRp.run(Number(roleRow.id), Number(permRow.id));
            }
          }
        }
      } else {
        // Ensure newly introduced permissions are granted smoothly on existing DB upgrades
        const adminRow = getRole.get('admin');
        if (adminRow) {
          for (const code of ['catalog:manage', 'network:scan']) {
            const p = getPerm.get(code);
            if (p) linkRp.run(Number(adminRow.id), Number(p.id));
          }
        }
        const userRow = getRole.get('user');
        if (userRow) {
          const scanPerm = getPerm.get('network:scan');
          if (scanPerm) linkRp.run(Number(userRow.id), Number(scanPerm.id));
        }
      }

      const nowIso = new Date().toISOString();
      const insertType = this.db.prepare(
        `INSERT OR IGNORE INTO device_types (code, label, base_element_type, is_system, created_at)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const dt of SEEDED_DEVICE_TYPES) {
        insertType.run(dt.code, dt.label, dt.baseElementType, dt.isSystem, nowIso);
      }

      const catalogCountRow = this.db.prepare(`SELECT COUNT(*) AS cnt FROM device_catalog`).get();
      const insertCat = this.db.prepare(
        `INSERT OR IGNORE INTO device_catalog (
          id, type_code, base_element_type, manufacturer, model_name, part_number,
          specs_summary, warranty_years, default_ports, default_is_poe, default_poe_budget_watts,
          default_rack_units, default_jack_variant, default_power_watts, default_coverage_radius_meters,
          extra_specs_json, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
      );
      const buildExtraSpecsJson = (item) =>
        JSON.stringify({
          ...(item.computerSpecs ? { computerSpecs: item.computerSpecs } : {}),
          ...(item.printerSpecs ? { printerSpecs: item.printerSpecs } : {}),
        });

      if (!catalogCountRow || Number(catalogCountRow.cnt) === 0) {
        for (const item of SEEDED_DEVICE_CATALOG) {
          insertCat.run(
            item.id,
            item.type,
            item.baseElementType,
            item.manufacturer,
            item.modelName,
            item.partNumber,
            item.specsSummary,
            item.warrantyYears ?? 3,
            item.defaultPorts ?? null,
            item.defaultIsPoe !== undefined ? (item.defaultIsPoe ? 1 : 0) : null,
            item.defaultPoeBudgetWatts ?? null,
            item.defaultRackUnits ?? null,
            item.defaultJackVariant ?? null,
            item.defaultPowerWatts ?? null,
            item.defaultCoverageRadiusMeters ?? null,
            buildExtraSpecsJson(item),
            nowIso,
            nowIso
          );
        }
        this.db
          .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
          .run('seed_computers_printers_v1', nowIso);
        this.db
          .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
          .run('seed_hp_network_printers_chronological_v1', nowIso);
      } else {
        const seededV1 = this.db
          .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
          .get('seed_computers_printers_v1');
        if (!seededV1) {
          for (const item of SEEDED_DEVICE_CATALOG) {
            if (item.type === 'computer' || item.type === 'printer') {
              insertCat.run(
                item.id,
                item.type,
                item.baseElementType,
                item.manufacturer,
                item.modelName,
                item.partNumber,
                item.specsSummary,
                item.warrantyYears ?? 3,
                item.defaultPorts ?? null,
                item.defaultIsPoe !== undefined ? (item.defaultIsPoe ? 1 : 0) : null,
                item.defaultPoeBudgetWatts ?? null,
                item.defaultRackUnits ?? null,
                item.defaultJackVariant ?? null,
                item.defaultPowerWatts ?? null,
                item.defaultCoverageRadiusMeters ?? null,
                buildExtraSpecsJson(item),
                nowIso,
                nowIso
              );
            }
          }
          this.db
            .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
            .run('seed_computers_printers_v1', nowIso);
        }

        const seededFiberV1 = this.db
          .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
          .get('seed_fiber_optics_v1');
        if (!seededFiberV1) {
          for (const item of SEEDED_DEVICE_CATALOG) {
            if (item.type === 'fiber') {
              insertCat.run(
                item.id,
                item.type,
                item.baseElementType,
                item.manufacturer,
                item.modelName,
                item.partNumber,
                item.specsSummary,
                item.warrantyYears ?? 3,
                item.defaultPorts ?? null,
                item.defaultIsPoe !== undefined ? (item.defaultIsPoe ? 1 : 0) : null,
                item.defaultPoeBudgetWatts ?? null,
                item.defaultRackUnits ?? null,
                item.defaultJackVariant ?? null,
                item.defaultPowerWatts ?? null,
                item.defaultCoverageRadiusMeters ?? null,
                buildExtraSpecsJson(item),
                nowIso,
                nowIso
              );
            }
          }
          this.db
            .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
            .run('seed_fiber_optics_v1', nowIso);
        }

        const seededRackDevicesV1 = this.db
          .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
          .get('seed_rack_hardware_v1');
        if (!seededRackDevicesV1) {
          for (const item of SEEDED_DEVICE_CATALOG) {
            insertCat.run(
              item.id,
              item.type,
              item.baseElementType,
              item.manufacturer,
              item.modelName,
              item.partNumber,
              item.specsSummary,
              item.warrantyYears ?? 3,
              item.defaultPorts ?? null,
              item.defaultIsPoe !== undefined ? (item.defaultIsPoe ? 1 : 0) : null,
              item.defaultPoeBudgetWatts ?? null,
              item.defaultRackUnits ?? null,
              item.defaultJackVariant ?? null,
              item.defaultPowerWatts ?? null,
              item.defaultCoverageRadiusMeters ?? null,
              buildExtraSpecsJson(item),
              nowIso,
              nowIso
            );
          }
          this.db
            .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
            .run('seed_rack_hardware_v1', nowIso);
        }

        const seededProCurve6200V2 = this.db
          .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
          .get('seed_procurve_6200yl_24g_v2');
        if (!seededProCurve6200V2) {
          const procurveItem = SEEDED_DEVICE_CATALOG.find(
            (i) => i.id === 'sw-hp-procurve-6200yl-24g'
          );
          if (procurveItem) {
            this.db
              .prepare(
                `INSERT OR REPLACE INTO device_catalog (
                  id, type_code, base_element_type, manufacturer, model_name, part_number,
                  specs_summary, warranty_years, default_ports, default_is_poe, default_poe_budget_watts,
                  default_rack_units, default_jack_variant, default_power_watts, default_coverage_radius_meters,
                  extra_specs_json, created_by, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, '{}', NULL, ?, ?)`
              )
              .run(
                procurveItem.id,
                procurveItem.type,
                procurveItem.baseElementType,
                procurveItem.manufacturer,
                procurveItem.modelName,
                procurveItem.partNumber,
                procurveItem.specsSummary,
                procurveItem.warrantyYears ?? 5,
                procurveItem.defaultPorts ?? 24,
                0,
                0,
                nowIso,
                nowIso
              );
          }
          this.db
            .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
            .run('seed_procurve_6200yl_24g_v2', nowIso);
        }

        const seededAruba48V1 = this.db
          .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
          .get('seed_aruba_48p_v1');
        if (!seededAruba48V1) {
          for (const item of SEEDED_DEVICE_CATALOG) {
            if (item.id === 'sw-aruba-48p' || item.id === 'sw-aruba-48p-nonpoe') {
              insertCat.run(
                item.id,
                item.type,
                item.baseElementType,
                item.manufacturer,
                item.modelName,
                item.partNumber,
                item.specsSummary,
                item.warrantyYears ?? 5,
                item.defaultPorts ?? null,
                item.defaultIsPoe !== undefined ? (item.defaultIsPoe ? 1 : 0) : null,
                item.defaultPoeBudgetWatts ?? null,
                item.defaultRackUnits ?? null,
                item.defaultJackVariant ?? null,
                item.defaultPowerWatts ?? null,
                item.defaultCoverageRadiusMeters ?? null,
                buildExtraSpecsJson(item),
                nowIso,
                nowIso
              );
            }
          }
          this.db
            .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
            .run('seed_aruba_48p_v1', nowIso);
        }

        const seededHpPrintersV1 = this.db
          .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
          .get('seed_hp_network_printers_chronological_v1');
        if (!seededHpPrintersV1) {
          const upsertPrinter = this.db.prepare(
            `INSERT INTO device_catalog (
              id, type_code, base_element_type, manufacturer, model_name, part_number,
              specs_summary, warranty_years, default_ports, default_is_poe, default_poe_budget_watts,
              default_rack_units, default_jack_variant, default_power_watts, default_coverage_radius_meters,
              extra_specs_json, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, ?, NULL, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              specs_summary = excluded.specs_summary,
              extra_specs_json = excluded.extra_specs_json,
              updated_at = excluded.updated_at`
          );
          for (const item of SEEDED_DEVICE_CATALOG) {
            if (item.type === 'printer' || item.baseElementType === 'printer') {
              upsertPrinter.run(
                item.id,
                item.type,
                item.baseElementType,
                item.manufacturer,
                item.modelName,
                item.partNumber,
                item.specsSummary,
                item.warrantyYears ?? 3,
                buildExtraSpecsJson(item),
                nowIso,
                nowIso
              );
            }
          }
          this.db
            .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
            .run('seed_hp_network_printers_chronological_v1', nowIso);
        }
      }

      const usersCountRow = this.db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get();
      if (!usersCountRow || Number(usersCountRow.cnt) === 0) {
        const adminRole = this.db.prepare(`SELECT id FROM roles WHERE name = 'admin'`).get();
        const userRole = this.db.prepare(`SELECT id FROM roles WHERE name = 'user'`).get();
        const now = new Date().toISOString();
        const insertUser = this.db.prepare(
          `INSERT INTO users (id, username, full_name, password_hash, role_id, is_active, created_at)
           VALUES (?, ?, ?, ?, ?, 1, ?)`
        );
        insertUser.run(
          'usr-admin',
          'admin',
          'مدير النظام',
          hashPassword('admin123'),
          Number(adminRole.id),
          now
        );
        insertUser.run(
          'usr-user',
          'user',
          'مهندس التصميم',
          hashPassword('user123'),
          Number(userRole.id),
          now
        );
      }

      const prunedScansV1 = this.db
        .prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`)
        .get('prune_old_network_scans_v1');
      if (!prunedScansV1) {
        this.pruneOldNetworkScans(20);
        this.db
          .prepare(`INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`)
          .run('prune_old_network_scans_v1', nowIso);
      }
    });
  }

  logAction(actor, action, details = '') {
    this.db
      .prepare(
        `INSERT INTO audit_logs (user_id, username, action, details, created_at) VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        actor?.id ?? null,
        actor?.username ?? 'system',
        action,
        String(details),
        new Date().toISOString()
      );
  }

  getUserPermissionsByRoleId(roleId) {
    const rows = this.db
      .prepare(
        `SELECT p.code
         FROM permissions p
         JOIN role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role_id = ?
         ORDER BY p.id ASC`
      )
      .all(roleId);
    return rows.map((r) => String(r.code));
  }

  hydrateUserRow(row) {
    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      fullName: String(row.full_name),
      role: String(row.role_name),
      roleDisplayName: String(row.role_display_name),
      isActive: Number(row.is_active) === 1,
      permissions: this.getUserPermissionsByRoleId(Number(row.role_id)),
      createdAt: String(row.created_at),
    };
  }

  authenticateUser(username, password) {
    const cleanUsername = String(username || '').trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT u.*, r.name AS role_name, r.display_name AS role_display_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE LOWER(u.username) = ?`
      )
      .get(cleanUsername);

    if (!row) {
      return { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }
    if (Number(row.is_active) !== 1) {
      return { error: 'تم إيقاف هذا الحساب من قِبل مدير النظام' };
    }
    if (!verifyPassword(password, String(row.password_hash))) {
      return { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + 1000 * 60 * 60 * 24 * 7).toISOString();

    this.db
      .prepare(`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
      .run(token, String(row.id), expiresAt, createdAt);

    const user = this.hydrateUserRow(row);
    this.logAction(user, 'LOGIN', `تسجيل دخول بصلاحية (${user.role})`);
    return { token, user };
  }

  getSessionUser(token) {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT u.*, r.name AS role_name, r.display_name AS role_display_name, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN roles r ON r.id = u.role_id
         WHERE s.token = ?`
      )
      .get(token);

    if (!row) return null;
    if (new Date(String(row.expires_at)).getTime() < Date.now() || Number(row.is_active) !== 1) {
      this.db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
      return null;
    }
    return this.hydrateUserRow(row);
  }

  logoutSession(token) {
    if (!token) return;
    const sessionUser = this.getSessionUser(token);
    this.db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
    if (sessionUser) {
      this.logAction(sessionUser, 'LOGOUT', `تسجيل خروج المستخدم (${sessionUser.username})`);
    }
  }

  listUsers() {
    const rows = this.db
      .prepare(
        `SELECT u.*, r.name AS role_name, r.display_name AS role_display_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         ORDER BY u.created_at ASC`
      )
      .all();
    return rows.map((r) => this.hydrateUserRow(r));
  }

  createUser({ username, fullName, password, role = 'user' }, actor = null) {
    const cleanUsername = String(username || '').trim();
    const cleanFullName = String(fullName || '').trim() || cleanUsername;
    if (!cleanUsername || !password || String(password).length < 4) {
      throw new Error('يجب إدخال اسم مستخدم وكلمة مرور لا تقل عن 4 أحرف');
    }
    const existing = this.db
      .prepare(`SELECT id FROM users WHERE LOWER(username) = ?`)
      .get(cleanUsername.toLowerCase());
    if (existing) {
      throw new Error('اسم المستخدم مسجل مسبقًا');
    }
    const roleRow = this.db.prepare(`SELECT id FROM roles WHERE name = ?`).get(role);
    if (!roleRow) {
      throw new Error('الدور المطلوب غير موجود');
    }

    const id = makeId('usr');
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO users (id, username, full_name, password_hash, role_id, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .run(id, cleanUsername, cleanFullName, hashPassword(password), Number(roleRow.id), now);

    const row = this.db
      .prepare(
        `SELECT u.*, r.name AS role_name, r.display_name AS role_display_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?`
      )
      .get(id);
    const created = this.hydrateUserRow(row);
    this.logAction(actor ?? created, 'USER_CREATE', `إنشاء مستخدم (${cleanUsername}) بدور ${role}`);
    return created;
  }

  updateUser(id, patch, actor = null) {
    const target = this.db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
    if (!target) throw new Error('المستخدم غير موجود');

    let nextRoleId = Number(target.role_id);
    if (patch.role) {
      const roleRow = this.db.prepare(`SELECT id FROM roles WHERE name = ?`).get(patch.role);
      if (!roleRow) throw new Error('الدور غير صالح');
      nextRoleId = Number(roleRow.id);
    }

    // Prevent disabling or demoting the last active admin
    const adminRoleRow = this.db.prepare(`SELECT id FROM roles WHERE name = 'admin'`).get();
    const targetWasAdmin = Number(target.role_id) === Number(adminRoleRow?.id);
    const nextIsActive = patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : Number(target.is_active);
    if (targetWasAdmin && (nextRoleId !== Number(adminRoleRow?.id) || nextIsActive === 0)) {
      const activeAdminsCount = this.db
        .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role_id = ? AND is_active = 1`)
        .get(Number(adminRoleRow.id));
      if (Number(activeAdminsCount?.cnt ?? 0) <= 1) {
        throw new Error('لا يمكن تعطيل أو سحب صلاحية آخر مدير نظام نشط');
      }
    }

    const nextFullName =
      patch.fullName !== undefined && String(patch.fullName).trim()
        ? String(patch.fullName).trim()
        : String(target.full_name);

    const nextPasswordHash =
      patch.password && String(patch.password).length >= 4
        ? hashPassword(patch.password)
        : String(target.password_hash);

    this.db
      .prepare(
        `UPDATE users
         SET full_name = ?, role_id = ?, is_active = ?, password_hash = ?
         WHERE id = ?`
      )
      .run(nextFullName, nextRoleId, nextIsActive, nextPasswordHash, id);

    if (nextIsActive === 0) {
      this.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(id);
    }

    const updated = this.hydrateUserRow(
      this.db
        .prepare(
          `SELECT u.*, r.name AS role_name, r.display_name AS role_display_name
           FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
        )
        .get(id)
    );
    this.logAction(
      actor,
      'USER_UPDATE',
      `تحديث المستخدم ${updated.username} (الدور: ${updated.role}، نشط: ${updated.isActive ? 'نعم' : 'لا'})`
    );
    return updated;
  }

  deleteUser(id, actor = null) {
    const target = this.db
      .prepare(
        `SELECT u.*, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
      )
      .get(id);
    if (!target) throw new Error('المستخدم غير موجود');
    if (actor && actor.id === id) {
      throw new Error('لا يمكن حذف الحساب المسجل دخوله حاليًا');
    }
    if (String(target.role_name) === 'admin') {
      const adminsCount = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin'`
        )
        .get();
      if (Number(adminsCount?.cnt ?? 0) <= 1) {
        throw new Error('لا يمكن حذف آخر مدير نظام');
      }
    }
    this.db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
    this.logAction(actor, 'USER_DELETE', `حذف المستخدم ${target.username}`);
  }

  listRolesAndPermissions() {
    const roles = this.db.prepare(`SELECT * FROM roles ORDER BY id ASC`).all();
    const permissions = this.db.prepare(`SELECT * FROM permissions ORDER BY id ASC`).all();
    return {
      roles: roles.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        displayName: String(r.display_name),
        description: String(r.description),
        permissions: this.getUserPermissionsByRoleId(Number(r.id)),
      })),
      allPermissions: permissions.map((p) => ({
        code: String(p.code),
        label: String(p.label),
      })),
    };
  }

  updateRolePermissions(roleName, permissionCodes, actor = null) {
    const roleRow = this.db.prepare(`SELECT * FROM roles WHERE name = ?`).get(roleName);
    if (!roleRow) throw new Error('الدور غير موجود');

    const safeCodes = Array.from(new Set(permissionCodes.map((c) => String(c))));
    if (roleName === 'admin' && !safeCodes.includes('users:manage')) {
      safeCodes.push('users:manage');
    }

    this.inTransaction(() => {
      this.db.prepare(`DELETE FROM role_permissions WHERE role_id = ?`).run(Number(roleRow.id));
      const getPerm = this.db.prepare(`SELECT id FROM permissions WHERE code = ?`);
      const insertRp = this.db.prepare(
        `INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`
      );
      for (const code of safeCodes) {
        const permRow = getPerm.get(code);
        if (permRow) {
          insertRp.run(Number(roleRow.id), Number(permRow.id));
        }
      }
    });

    this.logAction(
      actor,
      'ROLE_PERMISSIONS_UPDATE',
      `تحديث صلاحيات دور ${roleName}: [${safeCodes.join(', ')}]`
    );
    return this.listRolesAndPermissions();
  }

  listSavedEntities() {
    const rows = this.db
      .prepare(
        `SELECT id, organization_name, facility_name, site_code, facility_type,
                facilities_count, total_floors, city, is_active_workspace, created_at, updated_at
         FROM entities
         ORDER BY updated_at DESC`
      )
      .all();
    return rows.map((r) => ({
      id: String(r.id),
      organizationName: String(r.organization_name),
      facilityName: String(r.facility_name),
      siteCode: String(r.site_code),
      facilityType: String(r.facility_type),
      facilitiesCount: Number(r.facilities_count),
      totalFloors: Number(r.total_floors),
      city: String(r.city || ''),
      isActiveWorkspace: Number(r.is_active_workspace) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  listEntitiesReportSummary() {
    const FIBER_SET = new Set([
      'SMF_OS1',
      'SMF_OS2',
      'MMF_OM1',
      'MMF_OM2',
      'MMF_OM3',
      'MMF_OM4',
      'MMF_OM5',
      'FIBER_ARMORED',
      'FIBER_FTTH',
      'FIBER_MPO',
      'FIBER_ADSS',
    ]);
    const entities = this.listSavedEntities();
    return entities.map((ent) => {
      const ws = this.loadWorkspaceByEntityRow(
        this.db.prepare(`SELECT * FROM entities WHERE id = ?`).get(ent.id)
      );
      const sites = ws?.sites ?? [];
      const subFacilities = ws?.subFacilities ?? [];
      const elById = new Map();
      const floorByElId = new Map();
      for (const fl of sites) {
        for (const el of fl.elements ?? []) {
          elById.set(el.id, el);
          floorByElId.set(el.id, fl);
        }
      }

      let roomsCount = 0;
      let elementsCount = 0;
      let switchesCount = 0;
      let racksCount = 0;
      let wallJacksCount = 0;
      let wifiApsCount = 0;
      let cablesCount = 0;
      let copperMeters = 0;
      let fiberMeters = 0;

      for (const fl of sites) {
        roomsCount += (fl.rooms ?? []).length;
        elementsCount += (fl.elements ?? []).length;
        for (const el of fl.elements ?? []) {
          if (el.type === 'switch') switchesCount += 1;
          else if (el.type === 'rack') racksCount += 1;
          else if (el.type === 'wallJack') wallJacksCount += 1;
          else if (el.type === 'wifiAp') wifiApsCount += 1;
        }
        const ppm = Math.max(1, Number(fl.pixelsPerMeter) || 25);
        const risers = (fl.buildingSymbols ?? []).filter((b) => b.symbolType === 'riser_shaft');
        for (const cab of fl.cables ?? []) {
          const src = elById.get(cab.sourceSwitchId);
          const dst = elById.get(cab.targetElementId);
          if (!src || !dst) continue;
          const srcFl = floorByElId.get(cab.sourceSwitchId);
          const isSameFloor = srcFl && srcFl.id === fl.id;
          const isCrossBld = Boolean(srcFl && srcFl.subFacilityId !== fl.subFacilityId);
          let startPt = { x: src.x, y: src.y };
          if (!isSameFloor && risers.length > 0) {
            let bestR = risers[0];
            let bestD = Math.hypot(src.x - bestR.x, src.y - bestR.y);
            for (let i = 1; i < risers.length; i += 1) {
              const d = Math.hypot(src.x - risers[i].x, src.y - risers[i].y);
              if (d < bestD) {
                bestD = d;
                bestR = risers[i];
              }
            }
            startPt = { x: bestR.x, y: bestR.y };
          }
          const pts = [startPt, ...(cab.waypoints ?? []), { x: dst.x, y: dst.y }];
          let pxLen = 0;
          for (let i = 1; i < pts.length; i += 1) {
            pxLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          }
          const horizM = pxLen / ppm;
          const floorDelta = !isSameFloor && srcFl ? Math.abs((fl.floorNumber ?? 1) - (srcFl.floorNumber ?? 1)) : 0;
          const vertM = (!isCrossBld && !isSameFloor ? Math.max(1, floorDelta) : floorDelta) * 3.5;
          const interBldM = isCrossBld ? Math.max(0, Number(cab.interBuildingMeters ?? 25)) : 0;
          const totalM = (horizM + vertM + interBldM) * 1.15;
          cablesCount += 1;
          if (FIBER_SET.has(String(cab.cableType))) {
            fiberMeters += totalM;
          } else {
            copperMeters += totalM;
          }
        }
      }

      const round1 = (n) => Math.round(n * 10) / 10;
      const roundedCopper = round1(copperMeters);
      const roundedFiber = round1(fiberMeters);

      return {
        id: ent.id,
        organizationName: ent.organizationName,
        facilityName: ent.facilityName,
        siteCode: ent.siteCode,
        facilityType: ent.facilityType,
        city: ent.city,
        isActiveWorkspace: ent.isActiveWorkspace,
        sitesCount: subFacilities.length || ent.facilitiesCount || 1,
        floorsCount: sites.length,
        roomsCount,
        elementsCount,
        switchesCount,
        racksCount,
        wallJacksCount,
        wifiApsCount,
        cablesCount,
        copperMeters: roundedCopper,
        fiberMeters: roundedFiber,
        totalCableMeters: round1(copperMeters + fiberMeters),
        updatedAt: ent.updatedAt,
      };
    });
  }

  loadWorkspaceByEntityRow(entityRow) {
    if (!entityRow) return null;
    const entityId = String(entityRow.id);

    const subRows = this.db
      .prepare(`SELECT * FROM sub_facilities WHERE entity_id = ? ORDER BY sort_order ASC`)
      .all(entityId);

    const floorRows = this.db
      .prepare(`SELECT * FROM floors WHERE entity_id = ? ORDER BY floor_number ASC`)
      .all(entityId);

    const getRooms = this.db.prepare(`SELECT * FROM rooms WHERE floor_id = ?`);
    const getDesks = this.db.prepare(`SELECT * FROM employee_desks WHERE floor_id = ?`);
    const getElements = this.db.prepare(`SELECT * FROM network_elements WHERE floor_id = ?`);
    const getCables = this.db.prepare(`SELECT * FROM cables WHERE floor_id = ?`);
    const getWalls = this.db.prepare(`SELECT * FROM architectural_walls WHERE floor_id = ?`);

    const sites = floorRows.map((fl) => {
      const floorId = String(fl.id);
      const rooms = getRooms.all(floorId).map((r) => {
        const item = {
          id: String(r.id),
          name: String(r.name),
          x: Number(r.x),
          y: Number(r.y),
          width: Number(r.width),
          height: Number(r.height),
        };
        const labelStyle = parseOptionalJson(r.label_style_json);
        if (labelStyle) item.labelStyle = labelStyle;
        const extra = parseOptionalJson(r.extra_json);
        if (extra && typeof extra === 'object') {
          if (extra.zoneKind) item.zoneKind = String(extra.zoneKind);
          if (Array.isArray(extra.outlinePoints) && extra.outlinePoints.length >= 3) {
            item.outlinePoints = extra.outlinePoints;
          }
          if (extra.angledFacade && typeof extra.angledFacade === 'object' && extra.angledFacade.shape) {
            item.angledFacade = extra.angledFacade;
          }
          if (Array.isArray(extra.openWallEdges) && extra.openWallEdges.length > 0) {
            item.openWallEdges = extra.openWallEdges.map((n) => Number(n)).filter(Number.isInteger);
          }
          if (Array.isArray(extra.wallOpenings) && extra.wallOpenings.length > 0) {
            item.wallOpenings = extra.wallOpenings;
          }
          if (Array.isArray(extra.doors) && extra.doors.length > 0) {
            item.doors = extra.doors;
          }
          if (extra.departmentName) item.departmentName = String(extra.departmentName);
          if (extra.departmentColor) item.departmentColor = String(extra.departmentColor);
          if (extra.elevationLevel != null && Number.isFinite(Number(extra.elevationLevel))) {
            item.elevationLevel = Number(extra.elevationLevel);
          }
          if (extra.door && typeof extra.door === 'object' && typeof extra.door.side === 'string') {
            item.door = extra.door;
          }
          if (extra.dimensionsLocked === true) {
            item.dimensionsLocked = true;
          }
          if (extra.positionLocked === true) {
            item.positionLocked = true;
          }
        }
        return item;
      });

      const desks = getDesks.all(floorId).map((d) => {
        const item = {
          id: String(d.id),
          name: String(d.name),
          roomId: d.room_id ? String(d.room_id) : undefined,
          x: Number(d.x),
          y: Number(d.y),
          width: Number(d.width),
          height: Number(d.height),
          rotationDeg: Number(d.rotation_deg),
          requiredJacks: Number(d.required_jacks) === 1 ? 1 : 2,
        };
        const labelStyle = parseOptionalJson(d.label_style_json);
        if (labelStyle) item.labelStyle = labelStyle;
        return item;
      });

      const elements = getElements.all(floorId).map((el) => {
        const item = {
          id: String(el.id),
          type: String(el.type),
          name: String(el.name),
          x: Number(el.x),
          y: Number(el.y),
        };
        if (el.manufacturer != null) item.manufacturer = String(el.manufacturer);
        if (el.model_name != null) item.modelName = String(el.model_name);
        if (el.part_number != null) item.partNumber = String(el.part_number);
        if (el.serial_or_mac != null) item.serialOrMac = String(el.serial_or_mac);
        if (el.specs_summary != null) item.specsSummary = String(el.specs_summary);
        if (el.warranty_years != null) item.warrantyYears = Number(el.warranty_years);
        if (el.rack_code != null) item.rackCode = String(el.rack_code);
        if (el.rack_units != null) item.rackUnits = Number(el.rack_units);
        if (el.ports != null) item.ports = Number(el.ports);
        if (el.is_poe != null) item.isPoe = Number(el.is_poe) === 1;
        if (el.poe_budget_watts != null) item.poeBudgetWatts = Number(el.poe_budget_watts);
        if (el.rack_id != null) item.rackId = String(el.rack_id);
        if (el.jack_variant != null) item.jackVariant = String(el.jack_variant);
        if (el.power_watts != null) item.powerWatts = Number(el.power_watts);
        if (el.coverage_radius_meters != null) {
          item.coverageRadiusMeters = Number(el.coverage_radius_meters);
        }
        if (el.connected_switch_id != null) {
          item.connectedSwitchId = String(el.connected_switch_id);
        }
        if (el.scale != null) {
          item.scale = Number(el.scale);
        }
        const labelStyle = parseOptionalJson(el.label_style_json);
        if (labelStyle) item.labelStyle = labelStyle;
        const extraSpecs = parseOptionalJson(el.extra_specs_json);
        if (extraSpecs && typeof extraSpecs === 'object') {
          if (extraSpecs.roomId) item.roomId = String(extraSpecs.roomId);
          if (extraSpecs.ipAddress) item.ipAddress = String(extraSpecs.ipAddress);
          if (extraSpecs.rotationDeg != null) item.rotationDeg = Number(extraSpecs.rotationDeg);
          if (extraSpecs.fiberRole) item.fiberRole = String(extraSpecs.fiberRole);
          if (extraSpecs.cableType && VALID_CABLE_TYPES.has(String(extraSpecs.cableType))) {
            item.cableType = String(extraSpecs.cableType);
          }
          if (extraSpecs.fiberCoreCount != null) {
            item.fiberCoreCount = Number(extraSpecs.fiberCoreCount);
          }
          if (extraSpecs.fiberConnector) item.fiberConnector = String(extraSpecs.fiberConnector);
          if (extraSpecs.computerSpecs) item.computerSpecs = extraSpecs.computerSpecs;
          if (extraSpecs.printerSpecs) item.printerSpecs = extraSpecs.printerSpecs;
          if (Array.isArray(extraSpecs.connectedSwitchIds) && extraSpecs.connectedSwitchIds.length > 0) {
            item.connectedSwitchIds = extraSpecs.connectedSwitchIds.map((id) => String(id));
          }
        }
        return item;
      });

      const cables = getCables.all(floorId).map((c) => {
        const item = {
          id: String(c.id),
          sourceSwitchId: String(c.source_switch_id),
          targetElementId: String(c.target_element_id),
          waypoints: JSON.parse(String(c.waypoints_json || '[]')),
          cableType: VALID_CABLE_TYPES.has(String(c.cable_type))
            ? String(c.cable_type)
            : 'Cat6',
        };
        if (c.extension_method != null && VALID_EXTENSION_METHODS.has(String(c.extension_method))) {
          item.extensionMethod = String(c.extension_method);
        }
        if (c.inter_building_meters != null && Number.isFinite(Number(c.inter_building_meters))) {
          item.interBuildingMeters = Number(c.inter_building_meters);
        }
        if (
          c.inter_building_direction_deg != null &&
          Number.isFinite(Number(c.inter_building_direction_deg))
        ) {
          item.interBuildingDirectionDeg = Number(c.inter_building_direction_deg);
        }
        const exteriorEntryPoint = parseOptionalJson(c.exterior_entry_point_json);
        if (
          exteriorEntryPoint &&
          typeof exteriorEntryPoint.x === 'number' &&
          typeof exteriorEntryPoint.y === 'number'
        ) {
          item.exteriorEntryPoint = {
            x: exteriorEntryPoint.x,
            y: exteriorEntryPoint.y,
          };
        }
        const campusWaypoints = parseOptionalJson(c.campus_waypoints_json);
        if (Array.isArray(campusWaypoints) && campusWaypoints.length > 0) {
          item.campusWaypoints = campusWaypoints;
        }
        if (c.color != null) item.color = String(c.color);
        const labelStyle = parseOptionalJson(c.label_style_json);
        if (labelStyle) item.labelStyle = labelStyle;
        return item;
      });

      for (const el of elements) {
        if (el.type === 'switch' || el.type === 'fiber' || el.type === 'rack') {
          const fromCables = cables
            .filter((c) => c.targetElementId === el.id)
            .map((c) => c.sourceSwitchId);
          const merged = Array.from(
            new Set([
              ...(Array.isArray(el.connectedSwitchIds) ? el.connectedSwitchIds : []),
              ...(el.connectedSwitchId ? [el.connectedSwitchId] : []),
              ...fromCables,
            ])
          );
          if (merged.length > 0) {
            el.connectedSwitchIds = merged;
          }
        }
      }

      const walls = getWalls.all(floorId).map((w) => {
        const item = {
          id: String(w.id),
          x1: Number(w.x1),
          y1: Number(w.y1),
          x2: Number(w.x2),
          y2: Number(w.y2),
        };
        const labelStyle = parseOptionalJson(w.label_style_json);
        if (labelStyle) item.labelStyle = labelStyle;
        const extra = parseOptionalJson(w.extra_json);
        if (extra && typeof extra === 'object') {
          if (extra.wallKind) item.wallKind = extra.wallKind;
          if (extra.thicknessCm != null) item.thicknessCm = Number(extra.thicknessCm);
          if (extra.roomId) item.roomId = String(extra.roomId);
          if (extra.elevationLevel != null) item.elevationLevel = Number(extra.elevationLevel);
        }
        return item;
      });

      return {
        id: floorId,
        subFacilityId: fl.sub_facility_id ? String(fl.sub_facility_id) : undefined,
        floorNumber: Number(fl.floor_number),
        siteCode: String(fl.site_code),
        name: String(fl.name),
        plannedRoomsCount: Number(fl.planned_rooms_count),
        plannedDesksCount: Number(fl.planned_desks_count),
        floorplanUrl: fl.floorplan_url ? String(fl.floorplan_url) : null,
        floorplanOpacity: Number(fl.floorplan_opacity),
        pixelsPerMeter: Number(fl.pixels_per_meter),
        buildingFootprint: parseOptionalJson(fl.building_footprint_json, null),
        rooms,
        desks,
        elements,
        cables,
        walls,
        annotations: parseOptionalJson(fl.annotations_json, []),
        buildingSymbols: parseOptionalJson(fl.building_symbols_json, []),
      };
    });

    const subFacilities = subRows.map((sf) => {
      const item = {
        id: String(sf.id),
        name: String(sf.name),
        code: String(sf.code),
        floorsCount: Number(sf.floors_count),
        notes: sf.notes ? String(sf.notes) : undefined,
      };
      const extra = parseOptionalJson(sf.extra_json);
      if (extra && typeof extra === 'object') {
        if (extra.campusX != null) item.campusX = Number(extra.campusX);
        if (extra.campusY != null) item.campusY = Number(extra.campusY);
        if (extra.campusWidth != null) item.campusWidth = Number(extra.campusWidth);
        if (extra.campusHeight != null) item.campusHeight = Number(extra.campusHeight);
        if (extra.mapX != null) item.mapX = Number(extra.mapX);
        if (extra.mapY != null) item.mapY = Number(extra.mapY);
        if (extra.exteriorWidthM != null) item.exteriorWidthM = Number(extra.exteriorWidthM);
        if (extra.exteriorDepthM != null) item.exteriorDepthM = Number(extra.exteriorDepthM);
        if (extra.exteriorRotationDeg != null) {
          item.exteriorRotationDeg = Number(extra.exteriorRotationDeg);
        }
        if (typeof extra.buildingGraphicStyle === 'string') {
          item.buildingGraphicStyle = String(extra.buildingGraphicStyle);
        }
        if (typeof extra.fedFromExternal === 'string' && extra.fedFromExternal.trim()) {
          item.fedFromExternal = String(extra.fedFromExternal);
        }
        if (typeof extra.feedsExternal === 'string' && extra.feedsExternal.trim()) {
          item.feedsExternal = String(extra.feedsExternal);
        }
      }
      return item;
    });

    return {
      entityId,
      facility: {
        organizationName: String(entityRow.organization_name),
        facilityName: String(entityRow.facility_name),
        siteCode: String(entityRow.site_code),
        facilityType: String(entityRow.facility_type),
        facilitiesCount: Number(entityRow.facilities_count),
        totalFloors: Number(entityRow.total_floors),
        city: String(entityRow.city || ''),
        address: String(entityRow.address || ''),
        contactEngineer: String(entityRow.contact_engineer || ''),
        contactPhone: String(entityRow.contact_phone || ''),
        referenceNumber: String(entityRow.reference_number || ''),
        notes: String(entityRow.notes || ''),
        creationMethod: String(entityRow.creation_method),
        createdAtIso: String(entityRow.created_at),
        entityMapUrl: entityRow.entity_map_url ? String(entityRow.entity_map_url) : null,
        entityMapOpacity:
          entityRow.entity_map_opacity != null ? Number(entityRow.entity_map_opacity) : 0.9,
        exteriorSitePlan: parseOptionalJson(entityRow.exterior_site_plan_json, null),
      },
      subFacilities,
      activeSubFacilityId: entityRow.active_sub_facility_id
        ? String(entityRow.active_sub_facility_id)
        : subFacilities[0]?.id ?? '',
      sites,
      activeSiteId: entityRow.active_site_id
        ? String(entityRow.active_site_id)
        : sites[0]?.id ?? '',
      layers: JSON.parse(String(entityRow.layers_json)),
      snapToGrid: Number(entityRow.snap_to_grid) === 1,
    };
  }

  getActiveWorkspace() {
    const activeRow =
      this.db.prepare(`SELECT * FROM entities WHERE is_active_workspace = 1 LIMIT 1`).get() ??
      this.db.prepare(`SELECT * FROM entities ORDER BY updated_at DESC LIMIT 1`).get();
    return this.loadWorkspaceByEntityRow(activeRow);
  }

  activateEntity(entityId, actor = null) {
    const row = this.db.prepare(`SELECT * FROM entities WHERE id = ?`).get(entityId);
    if (!row) throw new Error('الكيان غير موجود في قاعدة البيانات');
    this.inTransaction(() => {
      this.db.prepare(`UPDATE entities SET is_active_workspace = 0`).run();
      this.db.prepare(`UPDATE entities SET is_active_workspace = 1 WHERE id = ?`).run(entityId);
    });
    this.logAction(actor, 'ENTITY_SWITCH', `تفعيل الكيان المحفوظ: ${row.facility_name}`);
    return this.loadWorkspaceByEntityRow(
      this.db.prepare(`SELECT * FROM entities WHERE id = ?`).get(entityId)
    );
  }

  deleteEntity(entityId, actor = null) {
    const row = this.db.prepare(`SELECT * FROM entities WHERE id = ?`).get(entityId);
    if (!row) throw new Error('الكيان غير موجود');
    this.inTransaction(() => {
      this.db.prepare(`DELETE FROM entities WHERE id = ?`).run(entityId);
      const nextActive = this.db
        .prepare(`SELECT id FROM entities ORDER BY updated_at DESC LIMIT 1`)
        .get();
      if (nextActive) {
        this.db
          .prepare(`UPDATE entities SET is_active_workspace = 1 WHERE id = ?`)
          .run(String(nextActive.id));
      }
    });
    this.logAction(actor, 'ENTITY_DELETE', `حذف الكيان من SQLite: ${row.facility_name}`);
  }

  writeFloorsAndDrawings(entityId, sites) {
    const insertFloor = this.db.prepare(
      `INSERT INTO floors (id, entity_id, sub_facility_id, floor_number, site_code, name,
        planned_rooms_count, planned_desks_count, floorplan_url, floorplan_opacity, pixels_per_meter,
        annotations_json, building_symbols_json, building_footprint_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertRoom = this.db.prepare(
      `INSERT INTO rooms (id, floor_id, name, x, y, width, height, label_style_json, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertDesk = this.db.prepare(
      `INSERT INTO employee_desks (id, floor_id, room_id, name, x, y, width, height, rotation_deg, required_jacks, label_style_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertEl = this.db.prepare(
      `INSERT INTO network_elements (
        id, floor_id, type, name, x, y, manufacturer, model_name, part_number, serial_or_mac,
        specs_summary, warranty_years, rack_code, rack_units, ports, is_poe, poe_budget_watts,
        rack_id, jack_variant, power_watts, coverage_radius_meters, connected_switch_id, scale, label_style_json, extra_specs_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertCable = this.db.prepare(
      `INSERT INTO cables (id, floor_id, source_switch_id, target_element_id, waypoints_json, cable_type, color, label_style_json, extension_method, inter_building_meters, inter_building_direction_deg, exterior_entry_point_json, campus_waypoints_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertWall = this.db.prepare(
      `INSERT INTO architectural_walls (id, floor_id, x1, y1, x2, y2, label_style_json, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    this.db.prepare(`DELETE FROM floors WHERE entity_id = ?`).run(entityId);

    for (const site of sites) {
      const floorId = String(site.id);
      insertFloor.run(
        floorId,
        entityId,
        site.subFacilityId ?? null,
        site.floorNumber ?? 1,
        site.siteCode,
        site.name,
        site.plannedRoomsCount ?? 0,
        site.plannedDesksCount ?? 0,
        site.floorplanUrl ?? null,
        site.floorplanOpacity ?? 0.95,
        site.pixelsPerMeter ?? 25,
        JSON.stringify(site.annotations ?? []),
        JSON.stringify(site.buildingSymbols ?? []),
        site.buildingFootprint ? JSON.stringify(site.buildingFootprint) : null
      );

      const validRoomIds = new Set();
      for (const r of site.rooms ?? []) {
        validRoomIds.add(r.id);
        const roomExtra =
          r.zoneKind ||
          (r.outlinePoints && r.outlinePoints.length >= 3) ||
          r.angledFacade ||
          (r.openWallEdges && r.openWallEdges.length > 0) ||
          (r.wallOpenings && r.wallOpenings.length > 0) ||
          r.departmentName ||
          r.departmentColor ||
          (r.elevationLevel != null && Number(r.elevationLevel) > 0) ||
          r.door ||
          (r.doors && r.doors.length > 0) ||
          r.dimensionsLocked ||
          r.positionLocked
            ? JSON.stringify({
                ...(r.zoneKind ? { zoneKind: r.zoneKind } : {}),
                ...(r.outlinePoints && r.outlinePoints.length >= 3
                  ? { outlinePoints: r.outlinePoints }
                  : {}),
                ...(r.angledFacade ? { angledFacade: r.angledFacade } : {}),
                ...(r.openWallEdges && r.openWallEdges.length > 0
                  ? { openWallEdges: r.openWallEdges }
                  : {}),
                ...(r.wallOpenings && r.wallOpenings.length > 0
                  ? { wallOpenings: r.wallOpenings }
                  : {}),
                ...(r.departmentName ? { departmentName: r.departmentName } : {}),
                ...(r.departmentColor ? { departmentColor: r.departmentColor } : {}),
                ...(r.elevationLevel != null && Number(r.elevationLevel) > 0
                  ? { elevationLevel: Number(r.elevationLevel) }
                  : {}),
                ...(r.door ? { door: r.door } : {}),
                ...(r.doors && r.doors.length > 0 ? { doors: r.doors } : {}),
                ...(r.dimensionsLocked ? { dimensionsLocked: true } : {}),
                ...(r.positionLocked ? { positionLocked: true } : {}),
              })
            : null;
        insertRoom.run(
          r.id,
          floorId,
          r.name,
          r.x,
          r.y,
          r.width,
          r.height,
          r.labelStyle ? JSON.stringify(r.labelStyle) : null,
          roomExtra
        );
      }
      for (const d of site.desks ?? []) {
        const cleanRoomId = d.roomId && validRoomIds.has(d.roomId) ? d.roomId : null;
        insertDesk.run(
          d.id,
          floorId,
          cleanRoomId,
          d.name,
          d.x,
          d.y,
          d.width ?? 44,
          d.height ?? 24,
          d.rotationDeg ?? 0,
          d.requiredJacks === 1 ? 1 : 2,
          d.labelStyle ? JSON.stringify(d.labelStyle) : null
        );
      }
      for (const el of site.elements ?? []) {
        insertEl.run(
          el.id,
          floorId,
          el.type,
          el.name,
          el.x,
          el.y,
          el.manufacturer ?? null,
          el.modelName ?? null,
          el.partNumber ?? null,
          el.serialOrMac ?? null,
          el.specsSummary ?? null,
          el.warrantyYears ?? null,
          el.rackCode ?? null,
          el.rackUnits ?? null,
          el.ports ?? null,
          el.isPoe !== undefined ? (el.isPoe ? 1 : 0) : null,
          el.poeBudgetWatts ?? null,
          el.rackId ?? null,
          el.jackVariant ?? null,
          el.powerWatts ?? null,
          el.coverageRadiusMeters ?? null,
          el.connectedSwitchId ?? null,
          el.scale ?? null,
          el.labelStyle ? JSON.stringify(el.labelStyle) : null,
          serializeElementExtraSpecs(el)
        );
      }
      for (const c of site.cables ?? []) {
        insertCable.run(
          c.id,
          floorId,
          c.sourceSwitchId,
          c.targetElementId,
          JSON.stringify(c.waypoints ?? []),
          c.cableType ?? 'Cat6',
          c.color ?? null,
          c.labelStyle ? JSON.stringify(c.labelStyle) : null,
          c.extensionMethod && VALID_EXTENSION_METHODS.has(String(c.extensionMethod))
            ? String(c.extensionMethod)
            : null,
          c.interBuildingMeters != null && Number.isFinite(Number(c.interBuildingMeters))
            ? Number(c.interBuildingMeters)
            : null,
          c.interBuildingDirectionDeg != null &&
            Number.isFinite(Number(c.interBuildingDirectionDeg))
            ? Number(c.interBuildingDirectionDeg)
            : null,
          c.exteriorEntryPoint &&
            typeof c.exteriorEntryPoint.x === 'number' &&
            typeof c.exteriorEntryPoint.y === 'number'
            ? JSON.stringify({
                x: c.exteriorEntryPoint.x,
                y: c.exteriorEntryPoint.y,
              })
            : null,
          Array.isArray(c.campusWaypoints) && c.campusWaypoints.length > 0
            ? JSON.stringify(c.campusWaypoints)
            : null
        );
      }
      for (const w of site.walls ?? []) {
        const wallExtra = {};
        if (w.wallKind) wallExtra.wallKind = w.wallKind;
        if (w.thicknessCm != null) wallExtra.thicknessCm = w.thicknessCm;
        if (w.roomId) wallExtra.roomId = w.roomId;
        if (w.elevationLevel != null && w.elevationLevel > 0) wallExtra.elevationLevel = w.elevationLevel;
        insertWall.run(
          w.id,
          floorId,
          w.x1,
          w.y1,
          w.x2,
          w.y2,
          w.labelStyle ? JSON.stringify(w.labelStyle) : null,
          Object.keys(wallExtra).length > 0 ? JSON.stringify(wallExtra) : null
        );
      }
    }
  }

  saveEntityWorkspace(payload, actor = null, { createNew = false, actionName = 'WORKSPACE_SAVE' } = {}) {
    const now = new Date().toISOString();
    const facility = payload.facility;
    const subFacilities = payload.subFacilities ?? [];
    const sites = payload.sites ?? [];
    const defaultLayers = JSON.stringify(
      payload.layers ?? {
        showWifiCoverage: true,
        showCableLengths: true,
        showGrid: true,
        showFloorplan: true,
      }
    );

    const savedId = this.inTransaction(() => {
      let targetEntityId = payload.entityId;
      if (createNew || !targetEntityId) {
        const existingActive = createNew
          ? null
          : this.db.prepare(`SELECT id, created_at FROM entities WHERE is_active_workspace = 1 LIMIT 1`).get();
        targetEntityId = existingActive ? String(existingActive.id) : makeId('ent');
      }

      const existingRow = this.db.prepare(`SELECT created_at, created_by FROM entities WHERE id = ?`).get(targetEntityId);
      this.db.prepare(`UPDATE entities SET is_active_workspace = 0`).run();

      this.db
        .prepare(
          `INSERT INTO entities (
            id, organization_name, facility_name, site_code, facility_type,
            facilities_count, total_floors, city, address, contact_engineer, contact_phone,
            reference_number, notes, creation_method, active_sub_facility_id, active_site_id,
            layers_json, snap_to_grid, entity_map_url, entity_map_opacity, exterior_site_plan_json,
            is_active_workspace, created_by, updated_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            organization_name = excluded.organization_name,
            facility_name = excluded.facility_name,
            site_code = excluded.site_code,
            facility_type = excluded.facility_type,
            facilities_count = excluded.facilities_count,
            total_floors = excluded.total_floors,
            city = excluded.city,
            address = excluded.address,
            contact_engineer = excluded.contact_engineer,
            contact_phone = excluded.contact_phone,
            reference_number = excluded.reference_number,
            notes = excluded.notes,
            creation_method = excluded.creation_method,
            active_sub_facility_id = excluded.active_sub_facility_id,
            active_site_id = excluded.active_site_id,
            layers_json = excluded.layers_json,
            snap_to_grid = excluded.snap_to_grid,
            entity_map_url = excluded.entity_map_url,
            entity_map_opacity = excluded.entity_map_opacity,
            exterior_site_plan_json = excluded.exterior_site_plan_json,
            is_active_workspace = 1,
            updated_by = excluded.updated_by,
            updated_at = excluded.updated_at`
        )
        .run(
          targetEntityId,
          facility.organizationName,
          facility.facilityName,
          facility.siteCode,
          facility.facilityType,
          subFacilities.length || facility.facilitiesCount || 1,
          sites.length || facility.totalFloors || 1,
          facility.city ?? '',
          facility.address ?? '',
          facility.contactEngineer ?? '',
          facility.contactPhone ?? '',
          facility.referenceNumber ?? '',
          facility.notes ?? '',
          facility.creationMethod ?? 'autoLayout',
          payload.activeSubFacilityId ?? subFacilities[0]?.id ?? null,
          payload.activeSiteId ?? sites[0]?.id ?? null,
          defaultLayers,
          payload.snapToGrid === false ? 0 : 1,
          facility.entityMapUrl ?? null,
          facility.entityMapOpacity != null ? Number(facility.entityMapOpacity) : 0.9,
          facility.exteriorSitePlan ? JSON.stringify(facility.exteriorSitePlan) : null,
          existingRow?.created_by ?? actor?.id ?? null,
          actor?.id ?? null,
          existingRow?.created_at ?? facility.createdAtIso ?? now,
          now
        );

      this.db.prepare(`DELETE FROM sub_facilities WHERE entity_id = ?`).run(targetEntityId);
      const insertSub = this.db.prepare(
        `INSERT INTO sub_facilities (id, entity_id, sort_order, name, code, floors_count, notes, extra_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      subFacilities.forEach((sf, idx) => {
        const extra =
          sf.campusX != null ||
          sf.campusY != null ||
          sf.campusWidth != null ||
          sf.campusHeight != null ||
          sf.mapX != null ||
          sf.mapY != null ||
          sf.exteriorWidthM != null ||
          sf.exteriorDepthM != null ||
          sf.exteriorRotationDeg != null ||
          sf.buildingGraphicStyle ||
          sf.fedFromExternal ||
          sf.feedsExternal
            ? JSON.stringify({
                ...(sf.campusX != null ? { campusX: sf.campusX } : {}),
                ...(sf.campusY != null ? { campusY: sf.campusY } : {}),
                ...(sf.campusWidth != null ? { campusWidth: sf.campusWidth } : {}),
                ...(sf.campusHeight != null ? { campusHeight: sf.campusHeight } : {}),
                ...(sf.mapX != null ? { mapX: sf.mapX } : {}),
                ...(sf.mapY != null ? { mapY: sf.mapY } : {}),
                ...(sf.exteriorWidthM != null ? { exteriorWidthM: sf.exteriorWidthM } : {}),
                ...(sf.exteriorDepthM != null ? { exteriorDepthM: sf.exteriorDepthM } : {}),
                ...(sf.exteriorRotationDeg != null
                  ? { exteriorRotationDeg: sf.exteriorRotationDeg }
                  : {}),
                ...(sf.buildingGraphicStyle
                  ? { buildingGraphicStyle: sf.buildingGraphicStyle }
                  : {}),
                ...(sf.fedFromExternal ? { fedFromExternal: sf.fedFromExternal } : {}),
                ...(sf.feedsExternal ? { feedsExternal: sf.feedsExternal } : {}),
              })
            : null;
        insertSub.run(
          sf.id,
          targetEntityId,
          idx,
          sf.name,
          sf.code,
          sf.floorsCount ?? 1,
          sf.notes ?? '',
          extra
        );
      });

      this.writeFloorsAndDrawings(targetEntityId, sites);
      return targetEntityId;
    });

    this.logAction(
      actor,
      actionName,
      `${facility.organizationName} — ${facility.facilityName} (${subFacilities.length} مرافق، ${sites.length} أدوار)`
    );
    return this.getActiveWorkspace();
  }

  saveCanvasOnly(payload, actor = null) {
    const activeEntity = this.db
      .prepare(`SELECT * FROM entities WHERE is_active_workspace = 1 LIMIT 1`)
      .get();

    if (!activeEntity) {
      throw new Error('لا يوجد كيان نشط مسجل في قاعدة البيانات بعد');
    }

    const entityId = String(activeEntity.id);
    const now = new Date().toISOString();
    const layersJson = payload.layers
      ? JSON.stringify(payload.layers)
      : String(activeEntity.layers_json);

    this.inTransaction(() => {
      this.db
        .prepare(
          `UPDATE entities
           SET active_sub_facility_id = ?, active_site_id = ?, layers_json = ?,
               snap_to_grid = ?, entity_map_url = ?, entity_map_opacity = ?,
               exterior_site_plan_json = ?,
               updated_by = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          payload.activeSubFacilityId ?? activeEntity.active_sub_facility_id,
          payload.activeSiteId ?? activeEntity.active_site_id,
          layersJson,
          payload.snapToGrid === false ? 0 : 1,
          payload.facility && payload.facility.entityMapUrl !== undefined
            ? payload.facility.entityMapUrl
            : activeEntity.entity_map_url ?? null,
          payload.facility && payload.facility.entityMapOpacity != null
            ? Number(payload.facility.entityMapOpacity)
            : activeEntity.entity_map_opacity ?? 0.9,
          payload.facility && payload.facility.exteriorSitePlan !== undefined
            ? payload.facility.exteriorSitePlan
              ? JSON.stringify(payload.facility.exteriorSitePlan)
              : null
            : activeEntity.exterior_site_plan_json ?? null,
          actor?.id ?? null,
          now,
          entityId
        );

      const existingFloors = this.db
        .prepare(`SELECT id, building_footprint_json FROM floors WHERE entity_id = ?`)
        .all(entityId);
      const allowedFloorIds = new Set(existingFloors.map((f) => String(f.id)));
      const existingFootprintByFloorId = new Map(
        existingFloors.map((f) => [String(f.id), f.building_footprint_json ?? null])
      );

      const updateFloorMeta = this.db.prepare(
        `UPDATE floors
         SET floor_number = COALESCE(?, floor_number),
             name = COALESCE(?, name),
             site_code = COALESCE(?, site_code),
             planned_rooms_count = ?, planned_desks_count = ?, floorplan_url = ?,
             floorplan_opacity = ?, pixels_per_meter = ?,
             annotations_json = ?, building_symbols_json = ?, building_footprint_json = ?
         WHERE id = ? AND entity_id = ?`
      );
      const delRooms = this.db.prepare(`DELETE FROM rooms WHERE floor_id = ?`);
      const delDesks = this.db.prepare(`DELETE FROM employee_desks WHERE floor_id = ?`);
      const delEls = this.db.prepare(`DELETE FROM network_elements WHERE floor_id = ?`);
      const delCables = this.db.prepare(`DELETE FROM cables WHERE floor_id = ?`);
      const delWalls = this.db.prepare(`DELETE FROM architectural_walls WHERE floor_id = ?`);

      const insertRoom = this.db.prepare(
        `INSERT INTO rooms (id, floor_id, name, x, y, width, height, label_style_json, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertDesk = this.db.prepare(
        `INSERT INTO employee_desks (id, floor_id, room_id, name, x, y, width, height, rotation_deg, required_jacks, label_style_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertEl = this.db.prepare(
        `INSERT INTO network_elements (
          id, floor_id, type, name, x, y, manufacturer, model_name, part_number, serial_or_mac,
          specs_summary, warranty_years, rack_code, rack_units, ports, is_poe, poe_budget_watts,
          rack_id, jack_variant, power_watts, coverage_radius_meters, connected_switch_id, scale, label_style_json, extra_specs_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertCable = this.db.prepare(
        `INSERT INTO cables (id, floor_id, source_switch_id, target_element_id, waypoints_json, cable_type, color, label_style_json, extension_method, inter_building_meters, inter_building_direction_deg, exterior_entry_point_json, campus_waypoints_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertWall = this.db.prepare(
        `INSERT INTO architectural_walls (id, floor_id, x1, y1, x2, y2, label_style_json, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const site of payload.sites ?? []) {
        const floorId = String(site.id);
        if (!allowedFloorIds.has(floorId)) continue;

        updateFloorMeta.run(
          site.floorNumber ?? null,
          site.name ?? null,
          site.siteCode ?? null,
          site.plannedRoomsCount ?? 0,
          site.plannedDesksCount ?? 0,
          site.floorplanUrl ?? null,
          site.floorplanOpacity ?? 0.95,
          site.pixelsPerMeter ?? 25,
          JSON.stringify(site.annotations ?? []),
          JSON.stringify(site.buildingSymbols ?? []),
          site.buildingFootprint === undefined
            ? existingFootprintByFloorId.get(floorId) ?? null
            : site.buildingFootprint
            ? JSON.stringify(site.buildingFootprint)
            : null,
          floorId,
          entityId
        );

        delCables.run(floorId);
        delEls.run(floorId);
        delDesks.run(floorId);
        delRooms.run(floorId);
        delWalls.run(floorId);

        const validRoomIds = new Set();
        for (const r of site.rooms ?? []) {
          validRoomIds.add(r.id);
          const roomExtra =
            r.zoneKind ||
            (r.outlinePoints && r.outlinePoints.length >= 3) ||
            r.angledFacade ||
            (r.openWallEdges && r.openWallEdges.length > 0) ||
            (r.wallOpenings && r.wallOpenings.length > 0) ||
            r.departmentName ||
            r.departmentColor ||
            (r.elevationLevel != null && Number(r.elevationLevel) > 0) ||
            r.door ||
            (r.doors && r.doors.length > 0) ||
            r.dimensionsLocked ||
            r.positionLocked
              ? JSON.stringify({
                  ...(r.zoneKind ? { zoneKind: r.zoneKind } : {}),
                  ...(r.outlinePoints && r.outlinePoints.length >= 3
                    ? { outlinePoints: r.outlinePoints }
                    : {}),
                  ...(r.angledFacade ? { angledFacade: r.angledFacade } : {}),
                  ...(r.openWallEdges && r.openWallEdges.length > 0
                    ? { openWallEdges: r.openWallEdges }
                    : {}),
                  ...(r.wallOpenings && r.wallOpenings.length > 0
                    ? { wallOpenings: r.wallOpenings }
                    : {}),
                  ...(r.departmentName ? { departmentName: r.departmentName } : {}),
                  ...(r.departmentColor ? { departmentColor: r.departmentColor } : {}),
                  ...(r.elevationLevel != null && Number(r.elevationLevel) > 0
                    ? { elevationLevel: Number(r.elevationLevel) }
                    : {}),
                  ...(r.door ? { door: r.door } : {}),
                  ...(r.doors && r.doors.length > 0 ? { doors: r.doors } : {}),
                  ...(r.dimensionsLocked ? { dimensionsLocked: true } : {}),
                  ...(r.positionLocked ? { positionLocked: true } : {}),
                })
              : null;
          insertRoom.run(
            r.id,
            floorId,
            r.name,
            r.x,
            r.y,
            r.width,
            r.height,
            r.labelStyle ? JSON.stringify(r.labelStyle) : null,
            roomExtra
          );
        }
        for (const d of site.desks ?? []) {
          const cleanRoomId = d.roomId && validRoomIds.has(d.roomId) ? d.roomId : null;
          insertDesk.run(
            d.id,
            floorId,
            cleanRoomId,
            d.name,
            d.x,
            d.y,
            d.width ?? 44,
            d.height ?? 24,
            d.rotationDeg ?? 0,
            d.requiredJacks === 1 ? 1 : 2,
            d.labelStyle ? JSON.stringify(d.labelStyle) : null
          );
        }
        for (const el of site.elements ?? []) {
          insertEl.run(
            el.id,
            floorId,
            el.type,
            el.name,
            el.x,
            el.y,
            el.manufacturer ?? null,
            el.modelName ?? null,
            el.partNumber ?? null,
            el.serialOrMac ?? null,
            el.specsSummary ?? null,
            el.warrantyYears ?? null,
            el.rackCode ?? null,
            el.rackUnits ?? null,
            el.ports ?? null,
            el.isPoe !== undefined ? (el.isPoe ? 1 : 0) : null,
            el.poeBudgetWatts ?? null,
            el.rackId ?? null,
            el.jackVariant ?? null,
            el.powerWatts ?? null,
            el.coverageRadiusMeters ?? null,
            el.connectedSwitchId ?? null,
            el.scale ?? null,
            el.labelStyle ? JSON.stringify(el.labelStyle) : null,
            serializeElementExtraSpecs(el)
          );
        }
        for (const c of site.cables ?? []) {
          insertCable.run(
            c.id,
            floorId,
            c.sourceSwitchId,
            c.targetElementId,
            JSON.stringify(c.waypoints ?? []),
            c.cableType ?? 'Cat6',
            c.color ?? null,
            c.labelStyle ? JSON.stringify(c.labelStyle) : null,
            c.extensionMethod && VALID_EXTENSION_METHODS.has(String(c.extensionMethod))
              ? String(c.extensionMethod)
              : null,
            c.interBuildingMeters != null && Number.isFinite(Number(c.interBuildingMeters))
              ? Number(c.interBuildingMeters)
              : null,
            c.interBuildingDirectionDeg != null &&
              Number.isFinite(Number(c.interBuildingDirectionDeg))
              ? Number(c.interBuildingDirectionDeg)
              : null,
            c.exteriorEntryPoint &&
              typeof c.exteriorEntryPoint.x === 'number' &&
              typeof c.exteriorEntryPoint.y === 'number'
              ? JSON.stringify({
                  x: c.exteriorEntryPoint.x,
                  y: c.exteriorEntryPoint.y,
                })
              : null,
            Array.isArray(c.campusWaypoints) && c.campusWaypoints.length > 0
              ? JSON.stringify(c.campusWaypoints)
              : null
          );
        }
        for (const w of site.walls ?? []) {
          const wallExtra = {};
          if (w.wallKind) wallExtra.wallKind = w.wallKind;
          if (w.thicknessCm != null) wallExtra.thicknessCm = w.thicknessCm;
          if (w.roomId) wallExtra.roomId = w.roomId;
          if (w.elevationLevel != null && w.elevationLevel > 0) wallExtra.elevationLevel = w.elevationLevel;
          insertWall.run(
            w.id,
            floorId,
            w.x1,
            w.y1,
            w.x2,
            w.y2,
            w.labelStyle ? JSON.stringify(w.labelStyle) : null,
            Object.keys(wallExtra).length > 0 ? JSON.stringify(wallExtra) : null
          );
        }
      }

      if (Array.isArray(payload.subFacilities)) {
        const updateSubExtra = this.db.prepare(
          `UPDATE sub_facilities
           SET sort_order = ?, name = COALESCE(?, name), code = COALESCE(?, code), notes = ?, extra_json = ?
           WHERE id = ? AND entity_id = ?`
        );
        payload.subFacilities.forEach((sf, idx) => {
          const extra =
            sf.campusX != null ||
            sf.campusY != null ||
            sf.campusWidth != null ||
            sf.campusHeight != null ||
            sf.mapX != null ||
            sf.mapY != null ||
            sf.exteriorWidthM != null ||
            sf.exteriorDepthM != null ||
            sf.exteriorRotationDeg != null ||
            sf.buildingGraphicStyle ||
            sf.fedFromExternal ||
            sf.feedsExternal
              ? JSON.stringify({
                  ...(sf.campusX != null ? { campusX: sf.campusX } : {}),
                  ...(sf.campusY != null ? { campusY: sf.campusY } : {}),
                  ...(sf.campusWidth != null ? { campusWidth: sf.campusWidth } : {}),
                  ...(sf.campusHeight != null ? { campusHeight: sf.campusHeight } : {}),
                  ...(sf.mapX != null ? { mapX: sf.mapX } : {}),
                  ...(sf.mapY != null ? { mapY: sf.mapY } : {}),
                  ...(sf.exteriorWidthM != null ? { exteriorWidthM: sf.exteriorWidthM } : {}),
                  ...(sf.exteriorDepthM != null ? { exteriorDepthM: sf.exteriorDepthM } : {}),
                  ...(sf.exteriorRotationDeg != null
                    ? { exteriorRotationDeg: sf.exteriorRotationDeg }
                    : {}),
                  ...(sf.buildingGraphicStyle
                    ? { buildingGraphicStyle: sf.buildingGraphicStyle }
                    : {}),
                  ...(sf.fedFromExternal ? { fedFromExternal: sf.fedFromExternal } : {}),
                  ...(sf.feedsExternal ? { feedsExternal: sf.feedsExternal } : {}),
                })
              : null;
          updateSubExtra.run(
            idx,
            sf.name ? String(sf.name) : null,
            sf.code ? String(sf.code) : null,
            sf.notes ?? '',
            extra,
            sf.id,
            entityId
          );
        });
      }
    });

    return { ok: true, entityId, updatedAt: now };
  }

  listAuditLogs(limit = 50) {
    return this.db
      .prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?`)
      .all(Math.max(1, Math.min(200, limit)))
      .map((r) => ({
        id: Number(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        username: String(r.username || 'system'),
        action: String(r.action),
        details: String(r.details || ''),
        createdAt: String(r.created_at),
      }));
  }

  // ==================== Device Types & Models Catalog ====================

  listDeviceTypes() {
    return this.db
      .prepare(`SELECT * FROM device_types ORDER BY is_system DESC, created_at ASC`)
      .all()
      .map((r) => ({
        code: String(r.code),
        label: String(r.label),
        baseElementType: String(r.base_element_type),
        isSystem: Number(r.is_system) === 1,
      }));
  }

  createDeviceType({ code, label, baseElementType }, actor = null) {
    const cleanCode = String(code || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const cleanLabel = String(label || '').trim();
    const base = ['rack', 'switch', 'wallJack', 'wifiAp', 'computer', 'printer', 'fiber'].includes(baseElementType)
      ? baseElementType
      : 'switch';
    if (!cleanLabel) throw new Error('يجب إدخال اسم نوع الجهاز');
    const finalCode = cleanCode || makeId('type');
    const exists = this.db.prepare(`SELECT code FROM device_types WHERE code = ?`).get(finalCode);
    if (exists) throw new Error('رمز النوع مسجل مسبقاً');

    this.db
      .prepare(
        `INSERT INTO device_types (code, label, base_element_type, is_system, created_at)
         VALUES (?, ?, ?, 0, ?)`
      )
      .run(finalCode, cleanLabel, base, new Date().toISOString());

    this.logAction(actor, 'DEVICE_TYPE_CREATE', `إضافة نوع جهاز: ${cleanLabel} (${finalCode})`);
    return this.listDeviceTypes();
  }

  deleteDeviceType(code, actor = null) {
    const row = this.db.prepare(`SELECT * FROM device_types WHERE code = ?`).get(code);
    if (!row) throw new Error('نوع الجهاز غير موجود');
    if (Number(row.is_system) === 1) {
      throw new Error('لا يمكن حذف أنواع الأجهزة الأساسية للنظام');
    }
    this.db.prepare(`DELETE FROM device_types WHERE code = ?`).run(code);
    this.logAction(actor, 'DEVICE_TYPE_DELETE', `حذف نوع جهاز: ${row.label}`);
    return this.listDeviceTypes();
  }

  hydrateCatalogRow(r) {
    const entry = {
      id: String(r.id),
      type: String(r.type_code),
      baseElementType: String(r.base_element_type),
      manufacturer: String(r.manufacturer),
      modelName: String(r.model_name),
      partNumber: String(r.part_number || ''),
      specsSummary: String(r.specs_summary || ''),
      warrantyYears: Number(r.warranty_years ?? 3),
    };
    if (r.default_ports != null) entry.defaultPorts = Number(r.default_ports);
    if (r.default_is_poe != null) entry.defaultIsPoe = Number(r.default_is_poe) === 1;
    if (r.default_poe_budget_watts != null) {
      entry.defaultPoeBudgetWatts = Number(r.default_poe_budget_watts);
    }
    if (r.default_rack_units != null) entry.defaultRackUnits = Number(r.default_rack_units);
    if (r.default_jack_variant != null) entry.defaultJackVariant = String(r.default_jack_variant);
    if (r.default_power_watts != null) entry.defaultPowerWatts = Number(r.default_power_watts);
    if (r.default_coverage_radius_meters != null) {
      entry.defaultCoverageRadiusMeters = Number(r.default_coverage_radius_meters);
    }
    try {
      const extra = JSON.parse(String(r.extra_specs_json || '{}'));
      if (extra.computerSpecs) entry.computerSpecs = extra.computerSpecs;
      if (extra.printerSpecs) entry.printerSpecs = extra.printerSpecs;
    } catch {
      // Ignore malformed JSON
    }
    return entry;
  }

  listDeviceCatalog() {
    const entries = this.db
      .prepare(`SELECT * FROM device_catalog ORDER BY type_code ASC, manufacturer ASC, model_name ASC`)
      .all()
      .map((r) => this.hydrateCatalogRow(r));
    // Keep network printers strictly sorted chronologically from oldest model (releaseYear ASC) to newest model
    const printerSlots = [];
    const printers = [];
    entries.forEach((item, idx) => {
      if (item.type === 'printer' || item.baseElementType === 'printer') {
        printerSlots.push(idx);
        printers.push({ item, idx });
      }
    });
    if (printers.length > 1) {
      printers.sort((a, b) => {
        const ya = Number(a.item.printerSpecs?.releaseYear) || 9999;
        const yb = Number(b.item.printerSpecs?.releaseYear) || 9999;
        if (ya !== yb) return ya - yb;
        const sa = SEEDED_PRINTER_ORDER_INDEX.get(a.item.id);
        const sb = SEEDED_PRINTER_ORDER_INDEX.get(b.item.id);
        if (sa !== undefined && sb !== undefined && sa !== sb) return sa - sb;
        if (sa !== undefined && sb === undefined) return -1;
        if (sa === undefined && sb !== undefined) return 1;
        return a.idx - b.idx;
      });
      printerSlots.forEach((slotIdx, i) => {
        entries[slotIdx] = printers[i].item;
      });
    }
    return entries;
  }

  saveDeviceCatalogItem(input, actor = null) {
    const typeCode = String(input.type || 'switch').trim();
    const typeRow = this.db.prepare(`SELECT * FROM device_types WHERE code = ?`).get(typeCode);
    const baseElementType = typeRow
      ? String(typeRow.base_element_type)
      : ['rack', 'switch', 'wallJack', 'wifiAp', 'computer', 'printer', 'fiber'].includes(input.baseElementType)
      ? input.baseElementType
      : 'switch';

    const manufacturer = String(input.manufacturer || '').trim();
    const modelName = String(input.modelName || '').trim();
    if (!manufacturer || !modelName) {
      throw new Error('يجب إدخال الشركة المصنّعة واسم الموديل');
    }

    const id = input.id ? String(input.id) : makeId('model');
    const now = new Date().toISOString();
    const extraSpecsJson = JSON.stringify({
      ...(input.computerSpecs ? { computerSpecs: input.computerSpecs } : {}),
      ...(input.printerSpecs ? { printerSpecs: input.printerSpecs } : {}),
    });

    this.db
      .prepare(
        `INSERT INTO device_catalog (
          id, type_code, base_element_type, manufacturer, model_name, part_number,
          specs_summary, warranty_years, default_ports, default_is_poe, default_poe_budget_watts,
          default_rack_units, default_jack_variant, default_power_watts, default_coverage_radius_meters,
          extra_specs_json, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          type_code = excluded.type_code,
          base_element_type = excluded.base_element_type,
          manufacturer = excluded.manufacturer,
          model_name = excluded.model_name,
          part_number = excluded.part_number,
          specs_summary = excluded.specs_summary,
          warranty_years = excluded.warranty_years,
          default_ports = excluded.default_ports,
          default_is_poe = excluded.default_is_poe,
          default_poe_budget_watts = excluded.default_poe_budget_watts,
          default_rack_units = excluded.default_rack_units,
          default_jack_variant = excluded.default_jack_variant,
          default_power_watts = excluded.default_power_watts,
          default_coverage_radius_meters = excluded.default_coverage_radius_meters,
          extra_specs_json = excluded.extra_specs_json,
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        typeCode,
        baseElementType,
        manufacturer,
        modelName,
        String(input.partNumber || '').trim(),
        String(input.specsSummary || '').trim(),
        Math.max(1, Number(input.warrantyYears || 3)),
        input.defaultPorts != null ? Number(input.defaultPorts) : null,
        input.defaultIsPoe !== undefined ? (input.defaultIsPoe ? 1 : 0) : null,
        input.defaultPoeBudgetWatts != null ? Number(input.defaultPoeBudgetWatts) : null,
        input.defaultRackUnits != null ? Number(input.defaultRackUnits) : null,
        input.defaultJackVariant ?? null,
        input.defaultPowerWatts != null ? Number(input.defaultPowerWatts) : null,
        input.defaultCoverageRadiusMeters != null
          ? Number(input.defaultCoverageRadiusMeters)
          : null,
        extraSpecsJson,
        actor?.id ?? null,
        now,
        now
      );

    this.logAction(
      actor,
      input.id ? 'CATALOG_UPDATE' : 'CATALOG_CREATE',
      `تسجيل موديل جهاز: ${manufacturer} ${modelName} (${typeCode})`
    );
    return this.hydrateCatalogRow(
      this.db.prepare(`SELECT * FROM device_catalog WHERE id = ?`).get(id)
    );
  }

  deleteDeviceCatalogItem(id, actor = null) {
    const row = this.db.prepare(`SELECT * FROM device_catalog WHERE id = ?`).get(id);
    if (!row) throw new Error('الموديل غير موجود في الكتالوج');
    this.db.prepare(`DELETE FROM device_catalog WHERE id = ?`).run(id);
    this.logAction(actor, 'CATALOG_DELETE', `حذف موديل: ${row.manufacturer} ${row.model_name}`);
  }

  // ==================== Network Scans & Discovered Devices ====================

  getDiscoveredDeviceMappings() {
    const rows = this.db
      .prepare(
        `SELECT mac_address, ip_address, catalog_entry_id, catalog_manual_override,
                matched_element_id, assigned_building_id, assigned_room_id,
                assigned_floor_id, assigned_desk_id, assigned_location, notes
         FROM discovered_devices
         WHERE (
           catalog_manual_override = 1 OR
           matched_element_id IS NOT NULL OR
           assigned_building_id IS NOT NULL OR
           assigned_floor_id IS NOT NULL OR
           assigned_room_id IS NOT NULL OR
           assigned_desk_id IS NOT NULL OR
           assigned_location != '' OR
           notes != ''
         )
         ORDER BY discovered_at DESC`
      )
      .all();

    const byMac = new Map();
    const byIp = new Map();
    for (const r of rows) {
      const isManualCatalog = Number(r.catalog_manual_override) === 1;
      const mapping = {
        catalogEntryId: isManualCatalog && r.catalog_entry_id ? String(r.catalog_entry_id) : null,
        catalogManualOverride: isManualCatalog,
        matchedElementId: r.matched_element_id ? String(r.matched_element_id) : null,
        assignedBuildingId: r.assigned_building_id ? String(r.assigned_building_id) : null,
        assignedRoomId: r.assigned_room_id ? String(r.assigned_room_id) : null,
        assignedFloorId: r.assigned_floor_id ? String(r.assigned_floor_id) : null,
        assignedDeskId: r.assigned_desk_id ? String(r.assigned_desk_id) : null,
        assignedLocation: String(r.assigned_location || ''),
        notes: String(r.notes || ''),
      };
      const mac = String(r.mac_address || '');
      const ip = String(r.ip_address || '');
      if (mac && /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(mac) && !byMac.has(mac)) {
        byMac.set(mac, mapping);
      }
      if (ip && !byIp.has(ip)) {
        byIp.set(ip, mapping);
      }
    }
    return { byMac, byIp };
  }

  getDiscoveredDeviceMappingsByMac() {
    return this.getDiscoveredDeviceMappings().byMac;
  }

  getLastKnownDevicesByIp() {
    const rows = this.db
      .prepare(
        `SELECT ip_address, mac_address, hostname, vendor, interface_name, subnet_range,
                device_category, detected_os, os_family, ttl, hardware_model,
                detected_services_json, detected_details, is_wired,
                catalog_entry_id, catalog_manual_override, recognition_confidence,
                matched_element_id, assigned_building_id, assigned_room_id,
                assigned_floor_id, assigned_desk_id, assigned_location, notes
         FROM discovered_devices
         WHERE ip_address != ''
         ORDER BY discovered_at DESC`
      )
      .all();

    const known = new Map();
    for (const r of rows) {
      const ip = String(r.ip_address || '');
      if (!ip || known.has(ip)) continue;
      let detectedServices = [];
      try {
        detectedServices = JSON.parse(String(r.detected_services_json || '[]'));
        if (!Array.isArray(detectedServices)) detectedServices = [];
      } catch {
        detectedServices = [];
      }
      known.set(ip, {
        ipAddress: ip,
        macAddress: String(r.mac_address || ''),
        hostname: String(r.hostname || ''),
        vendor: String(r.vendor || ''),
        interfaceName: String(r.interface_name || ''),
        subnetRange: r.subnet_range ? String(r.subnet_range) : undefined,
        deviceCategory: r.device_category ? String(r.device_category) : 'unknown',
        detectedOs: r.detected_os ? String(r.detected_os) : '',
        osFamily: r.os_family ? String(r.os_family) : 'unknown',
        ttl: r.ttl != null ? Number(r.ttl) : null,
        hardwareModel: r.hardware_model ? String(r.hardware_model) : '',
        detectedServices,
        detectedDetails: String(r.detected_details || ''),
        isWired: Number(r.is_wired) === 1,
        catalogEntryId: r.catalog_entry_id ? String(r.catalog_entry_id) : null,
        catalogManualOverride: Number(r.catalog_manual_override) === 1,
        recognitionConfidence: r.recognition_confidence ? String(r.recognition_confidence) : undefined,
        matchedElementId: r.matched_element_id ? String(r.matched_element_id) : null,
        assignedBuildingId: r.assigned_building_id ? String(r.assigned_building_id) : null,
        assignedRoomId: r.assigned_room_id ? String(r.assigned_room_id) : null,
        assignedFloorId: r.assigned_floor_id ? String(r.assigned_floor_id) : null,
        assignedDeskId: r.assigned_desk_id ? String(r.assigned_desk_id) : null,
        assignedLocation: String(r.assigned_location || ''),
        notes: String(r.notes || ''),
      });
    }
    return known;
  }

  listSavedIpRanges() {
    return this.db
      .prepare(`SELECT * FROM saved_ip_ranges ORDER BY created_at ASC`)
      .all()
      .map((r) => ({
        id: String(r.id),
        label: String(r.label),
        fromIp: String(r.from_ip),
        toIp: String(r.to_ip),
        enabled: Number(r.enabled) === 1,
      }));
  }

  saveIpRange(input, actor = null) {
    const fromIp = String(input.fromIp || '').trim();
    const toIp = String(input.toIp || fromIp).trim();
    const label = String(input.label || '').trim() || `${fromIp} → ${toIp}`;
    if (!fromIp) throw new Error('يجب إدخال عنوان IP البداية');

    const id = input.id ? String(input.id) : makeId('rng');
    this.db
      .prepare(
        `INSERT INTO saved_ip_ranges (id, label, from_ip, to_ip, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           label = excluded.label,
           from_ip = excluded.from_ip,
           to_ip = excluded.to_ip,
           enabled = excluded.enabled`
      )
      .run(id, label, fromIp, toIp, input.enabled === false ? 0 : 1, new Date().toISOString());

    this.logAction(actor, 'IP_RANGE_SAVE', `حفظ نطاق فحص IP: ${label} (${fromIp} - ${toIp})`);
    return this.listSavedIpRanges();
  }

  deleteIpRange(id, actor = null) {
    this.db.prepare(`DELETE FROM saved_ip_ranges WHERE id = ?`).run(id);
    this.logAction(actor, 'IP_RANGE_DELETE', `حذف نطاق IP (${id})`);
    return this.listSavedIpRanges();
  }

  hydrateScanRow(scanRow) {
    if (!scanRow) return null;
    const scanId = String(scanRow.id);
    const devRows = this.db
      .prepare(`SELECT * FROM discovered_devices WHERE scan_id = ? ORDER BY is_gateway DESC, is_local_host DESC, ip_address ASC`)
      .all(scanId);
    const catalogRows = this.db
      .prepare(`SELECT id, manufacturer, model_name FROM device_catalog`)
      .all();
    const catalogById = new Map(
      catalogRows.map((c) => [
        String(c.id),
        { manufacturer: String(c.manufacturer || ''), modelName: String(c.model_name || '') },
      ])
    );

    return {
      id: scanId,
      triggerType: String(scanRow.trigger_type),
      scanMode: scanRow.scan_mode === 'deep' ? 'deep' : 'fast',
      scannedIpsCount: Number(scanRow.scanned_ips_count || 0),
      interfaceName: String(scanRow.interface_name),
      subnetCidr: String(scanRow.subnet_cidr),
      gatewayIp: scanRow.gateway_ip ? String(scanRow.gateway_ip) : null,
      gatewayMac: scanRow.gateway_mac ? String(scanRow.gateway_mac) : null,
      localIp: scanRow.local_ip ? String(scanRow.local_ip) : null,
      devicesCount: Number(scanRow.devices_count),
      ranges: JSON.parse(String(scanRow.ranges_json || '[]')),
      overlapAnalysis: (() => {
        try {
          const parsed = JSON.parse(String(scanRow.overlap_analysis_json || 'null'));
          return parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0 ? parsed : null;
        } catch {
          return null;
        }
      })(),
      startedAt: String(scanRow.started_at),
      completedAt: String(scanRow.completed_at),
      devices: devRows.map((d) => {
        let detectedServices = [];
        try {
          detectedServices = JSON.parse(String(d.detected_services_json || '[]'));
          if (!Array.isArray(detectedServices)) detectedServices = [];
        } catch {
          detectedServices = [];
        }
        const catalogMatch = d.catalog_entry_id
          ? catalogById.get(String(d.catalog_entry_id))
          : undefined;
        return {
          id: String(d.id),
          scanId: String(d.scan_id),
          ipAddress: String(d.ip_address),
          macAddress: String(d.mac_address),
          hostname: String(d.hostname || ''),
          vendor: String(d.vendor || ''),
          interfaceName: String(d.interface_name),
          subnetRange: d.subnet_range ? String(d.subnet_range) : undefined,
          deviceCategory: d.device_category ? String(d.device_category) : 'unknown',
          detectedOs: d.detected_os ? String(d.detected_os) : undefined,
          osFamily: d.os_family ? String(d.os_family) : 'unknown',
          ttl: d.ttl != null ? Number(d.ttl) : null,
          hardwareModel: d.hardware_model ? String(d.hardware_model) : undefined,
          detectedServices,
          detectedDetails: d.detected_details ? String(d.detected_details) : '',
          deviceStatus: d.device_status ? String(d.device_status) : 'active',
          discoveryMethod: d.discovery_method ? String(d.discovery_method) : '',
          isGateway: Number(d.is_gateway) === 1,
          isLocalHost: Number(d.is_local_host) === 1,
          isWired: Number(d.is_wired) === 1,
          rttMs: d.rtt_ms != null ? Number(d.rtt_ms) : null,
          hops: d.hops != null ? Number(d.hops) : null,
          catalogEntryId: d.catalog_entry_id ? String(d.catalog_entry_id) : null,
          catalogManualOverride: Number(d.catalog_manual_override) === 1,
          recognizedModel: catalogMatch?.modelName || undefined,
          recognizedManufacturer: catalogMatch?.manufacturer || undefined,
          recognitionConfidence: d.recognition_confidence
            ? String(d.recognition_confidence)
            : undefined,
          matchedElementId: d.matched_element_id ? String(d.matched_element_id) : null,
          assignedBuildingId: d.assigned_building_id ? String(d.assigned_building_id) : null,
          assignedRoomId: d.assigned_room_id ? String(d.assigned_room_id) : null,
          assignedFloorId: d.assigned_floor_id ? String(d.assigned_floor_id) : null,
          assignedDeskId: d.assigned_desk_id ? String(d.assigned_desk_id) : null,
          assignedLocation: String(d.assigned_location || ''),
          notes: String(d.notes || ''),
          discoveredAt: String(d.discovered_at),
        };
      }),
    };
  }

  saveNetworkScan(scanInput, actor = null) {
    const scanId = makeId('scan');
    const devices = scanInput.devices ?? [];
    const fallbackIso = new Date().toISOString();
    const startedAt = scanInput.startedAt ?? scanInput.scannedAt ?? fallbackIso;
    const completedAt = scanInput.completedAt ?? scanInput.scannedAt ?? startedAt;

    this.inTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO network_scans (
            id, trigger_type, scan_mode, scanned_ips_count, interface_name, subnet_cidr,
            gateway_ip, gateway_mac, local_ip, devices_count, ranges_json, overlap_analysis_json, started_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          scanId,
          scanInput.triggerType ?? 'manual',
          scanInput.scanMode === 'deep' ? 'deep' : 'fast',
          Number(scanInput.scannedIpsCount || 0),
          scanInput.interfaceName ?? '',
          scanInput.subnetCidr ?? '',
          scanInput.gatewayIp ?? null,
          scanInput.gatewayMac ?? null,
          scanInput.localIp ?? null,
          devices.length,
          JSON.stringify(scanInput.ranges ?? []),
          JSON.stringify(scanInput.overlapAnalysis ?? {}),
          startedAt,
          completedAt
        );

      const insertDev = this.db.prepare(
        `INSERT INTO discovered_devices (
          id, scan_id, ip_address, mac_address, hostname, vendor, interface_name,
          subnet_range, device_category, detected_os, os_family, ttl, hardware_model,
          detected_services_json, detected_details,
          device_status, discovery_method,
          is_gateway, is_local_host, is_wired, rtt_ms, hops, catalog_entry_id,
          catalog_manual_override, recognition_confidence,
          matched_element_id, assigned_building_id, assigned_room_id,
          assigned_floor_id, assigned_desk_id, assigned_location, notes, discovered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const dev of devices) {
        insertDev.run(
          makeId('ndev'),
          scanId,
          dev.ipAddress,
          dev.macAddress ?? '',
          dev.hostname ?? '',
          dev.vendor ?? '',
          dev.interfaceName ?? scanInput.interfaceName ?? '',
          dev.subnetRange ?? '',
          dev.deviceCategory ?? 'unknown',
          dev.detectedOs ?? '',
          dev.osFamily ?? 'unknown',
          dev.ttl != null ? Number(dev.ttl) : null,
          dev.hardwareModel ?? '',
          JSON.stringify(Array.isArray(dev.detectedServices) ? dev.detectedServices : []),
          dev.detectedDetails ?? '',
          dev.deviceStatus ?? 'active',
          dev.discoveryMethod ?? '',
          dev.isGateway ? 1 : 0,
          dev.isLocalHost ? 1 : 0,
          dev.isWired ? 1 : 0,
          dev.rttMs != null ? Number(dev.rttMs) : null,
          dev.hops != null ? Number(dev.hops) : null,
          dev.catalogEntryId ?? null,
          dev.catalogManualOverride ? 1 : 0,
          dev.recognitionConfidence ?? '',
          dev.matchedElementId ?? null,
          dev.assignedBuildingId ?? null,
          dev.assignedRoomId ?? null,
          dev.assignedFloorId ?? null,
          dev.assignedDeskId ?? null,
          dev.assignedLocation ?? '',
          dev.notes ?? '',
          dev.discoveredAt ?? completedAt
        );
      }

      this.pruneOldNetworkScans(20);
    });

    this.logAction(
      actor,
      scanInput.triggerType === 'auto_wired' ? 'NETWORK_AUTO_SCAN' : 'NETWORK_SCAN',
      `مسح الشبكة (${scanInput.interfaceName} • ${scanInput.subnetCidr}) — ${devices.length} أجهزة مكتشفة`
    );

    return this.hydrateScanRow(
      this.db.prepare(`SELECT * FROM network_scans WHERE id = ?`).get(scanId)
    );
  }

  pruneOldNetworkScans(keepCount = 20) {
    const safeKeep = Math.max(1, Math.min(200, Math.floor(Number(keepCount) || 20)));
    const totalRow = this.db.prepare(`SELECT COUNT(*) AS cnt FROM network_scans`).get();
    const total = Number(totalRow?.cnt || 0);
    if (total <= safeKeep) return 0;

    const staleSql = `
      SELECT id FROM network_scans
      ORDER BY completed_at DESC, rowid DESC
      LIMIT -1 OFFSET ?
    `;
    this.db.prepare(`DELETE FROM discovered_devices WHERE scan_id IN (${staleSql})`).run(safeKeep);
    const info = this.db.prepare(`DELETE FROM network_scans WHERE id IN (${staleSql})`).run(safeKeep);
    return Number(info?.changes || 0);
  }

  getLatestNetworkScanMeta() {
    const row = this.db
      .prepare(
        `SELECT id, completed_at, devices_count
         FROM network_scans
         ORDER BY completed_at DESC, rowid DESC
         LIMIT 1`
      )
      .get();
    if (!row) return null;
    return {
      id: String(row.id),
      completedAt: String(row.completed_at),
      devicesCount: Number(row.devices_count || 0),
    };
  }

  getLatestNetworkScan() {
    const row = this.db
      .prepare(`SELECT * FROM network_scans ORDER BY completed_at DESC, rowid DESC LIMIT 1`)
      .get();
    return this.hydrateScanRow(row);
  }

  deleteScannedIpRange(scanId, rangeKey, actor = null) {
    const cleanRangeKey = String(rangeKey || '').trim();
    if (!cleanRangeKey) {
      throw new Error('يجب تحديد نطاق IP المراد حذفه');
    }

    const targetScan =
      scanId && scanId !== 'latest'
        ? this.db.prepare(`SELECT * FROM network_scans WHERE id = ?`).get(String(scanId))
        : this.db
            .prepare(`SELECT * FROM network_scans ORDER BY completed_at DESC, rowid DESC LIMIT 1`)
            .get();

    if (!targetScan) {
      throw new Error('لم يتم العثور على سجل المسح المطلوب');
    }

    const targetScanId = String(targetScan.id);
    const deriveFallbackKey = (ip) => {
      const parts = String(ip || '').split('.');
      return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0/24` : 'نطاق غير محدد';
    };
    const matchesRangeKey = (row) => {
      const sr = String(row.subnet_range || '').trim();
      const effectiveKey = sr || deriveFallbackKey(row.ip_address);
      return effectiveKey === cleanRangeKey;
    };

    const normalizeRangeSpecMatch = (entry) => {
      if (!entry) return false;
      if (typeof entry === 'string') return entry.trim() === cleanRangeKey;
      const fromIp = String(entry.fromIp || '').trim();
      const toIp = String(entry.toIp || '').trim();
      const label = String(entry.label || '').trim();
      if (!fromIp) return false;
      return (
        fromIp === cleanRangeKey ||
        `${fromIp} - ${toIp}` === cleanRangeKey ||
        `${fromIp}-${toIp}` === cleanRangeKey ||
        (label && `${label} (${fromIp} - ${toIp})` === cleanRangeKey)
      );
    };

    let deletedInTargetScan = 0;

    this.inTransaction(() => {
      // 1. Delete matching devices from the target scan
      const targetRows = this.db
        .prepare(`SELECT id, ip_address, subnet_range FROM discovered_devices WHERE scan_id = ?`)
        .all(targetScanId);
      const delById = this.db.prepare(`DELETE FROM discovered_devices WHERE id = ?`);
      for (const r of targetRows) {
        if (matchesRangeKey(r)) {
          delById.run(String(r.id));
          deletedInTargetScan += 1;
        }
      }

      // 2. Also clean matching range rows from historical scans so deleted range devices do not reappear as dormant ghosts
      const historyRows = this.db
        .prepare(
          `SELECT id, scan_id, ip_address, subnet_range FROM discovered_devices WHERE scan_id != ?`
        )
        .all(targetScanId);
      const affectedHistoryScanIds = new Set();
      for (const r of historyRows) {
        if (matchesRangeKey(r)) {
          delById.run(String(r.id));
          affectedHistoryScanIds.add(String(r.scan_id));
        }
      }

      // 3. Recompute metadata on the target scan
      const remainingTargetRows = this.db
        .prepare(`SELECT subnet_range FROM discovered_devices WHERE scan_id = ?`)
        .all(targetScanId);
      const remainingRangesSet = new Set(
        remainingTargetRows
          .map((r) => String(r.subnet_range || '').trim())
          .filter(Boolean)
      );
      let existingRangesArr = [];
      try {
        const parsed = JSON.parse(String(targetScan.ranges_json || '[]'));
        if (Array.isArray(parsed)) existingRangesArr = parsed;
      } catch {
        existingRangesArr = [];
      }
      const nextRangesArr = existingRangesArr.filter((entry) => !normalizeRangeSpecMatch(entry));
      const nextSubnetCidr =
        remainingRangesSet.size > 0
          ? Array.from(remainingRangesSet).join(' + ')
          : String(targetScan.subnet_cidr || '') === cleanRangeKey
          ? ''
          : String(targetScan.subnet_cidr || '');

      this.db
        .prepare(
          `UPDATE network_scans
           SET devices_count = ?, ranges_json = ?, subnet_cidr = ?
           WHERE id = ?`
        )
        .run(
          remainingTargetRows.length,
          JSON.stringify(nextRangesArr),
          nextSubnetCidr,
          targetScanId
        );

      // 4. Keep devices_count accurate on any affected historical scans
      const countScanDevices = this.db.prepare(
        `SELECT COUNT(*) AS cnt FROM discovered_devices WHERE scan_id = ?`
      );
      const updateScanCount = this.db.prepare(
        `UPDATE network_scans SET devices_count = ? WHERE id = ?`
      );
      for (const hScanId of affectedHistoryScanIds) {
        const cntRow = countScanDevices.get(hScanId);
        updateScanCount.run(Number(cntRow?.cnt || 0), hScanId);
      }
    });

    this.logAction(
      actor,
      'NETWORK_RANGE_DELETE',
      `حذف نطاق IP (${cleanRangeKey}) من المسح (${targetScanId}) — إزالة ${deletedInTargetScan} جهاز`
    );

    return {
      scan: this.hydrateScanRow(
        this.db.prepare(`SELECT * FROM network_scans WHERE id = ?`).get(targetScanId)
      ),
      recentScans: this.listRecentNetworkScans(10),
      deletedDevicesCount: deletedInTargetScan,
    };
  }

  listRecentNetworkScans(limit = 10) {
    return this.db
      .prepare(`SELECT * FROM network_scans ORDER BY completed_at DESC LIMIT ?`)
      .all(Math.max(1, Math.min(30, limit)))
      .map((r) => ({
        id: String(r.id),
        triggerType: String(r.trigger_type),
        scanMode: r.scan_mode === 'deep' ? 'deep' : 'fast',
        scannedIpsCount: Number(r.scanned_ips_count || 0),
        interfaceName: String(r.interface_name),
        subnetCidr: String(r.subnet_cidr),
        gatewayIp: r.gateway_ip ? String(r.gateway_ip) : null,
        localIp: r.local_ip ? String(r.local_ip) : null,
        devicesCount: Number(r.devices_count),
        completedAt: String(r.completed_at),
      }));
  }

  updateDiscoveredDeviceMapping(deviceId, patch, actor = null) {
    const row = this.db.prepare(`SELECT * FROM discovered_devices WHERE id = ?`).get(deviceId);
    if (!row) throw new Error('الجهاز المكتشف غير موجود');

    const nextCatalogId =
      patch.catalogEntryId !== undefined ? patch.catalogEntryId : row.catalog_entry_id;
    const nextManualOverride =
      patch.catalogEntryId !== undefined
        ? patch.catalogEntryId
          ? 1
          : 0
        : Number(row.catalog_manual_override || 0);

    this.db
      .prepare(
        `UPDATE discovered_devices
         SET catalog_entry_id = ?, catalog_manual_override = ?, matched_element_id = ?,
             assigned_building_id = ?, assigned_room_id = ?, assigned_floor_id = ?,
             assigned_desk_id = ?, assigned_location = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        nextCatalogId,
        nextManualOverride,
        patch.matchedElementId !== undefined ? patch.matchedElementId : row.matched_element_id,
        patch.assignedBuildingId !== undefined
          ? patch.assignedBuildingId
          : row.assigned_building_id,
        patch.assignedRoomId !== undefined ? patch.assignedRoomId : row.assigned_room_id,
        patch.assignedFloorId !== undefined ? patch.assignedFloorId : row.assigned_floor_id,
        patch.assignedDeskId !== undefined ? patch.assignedDeskId : row.assigned_desk_id,
        patch.assignedLocation !== undefined
          ? String(patch.assignedLocation)
          : String(row.assigned_location || ''),
        patch.notes !== undefined ? String(patch.notes) : String(row.notes || ''),
        deviceId
      );

    this.logAction(
      actor,
      'DEVICE_MAP_UPDATE',
      `تحديث موقع/موديل الجهاز ${row.ip_address} (${row.mac_address})`
    );
    return this.hydrateScanRow(
      this.db.prepare(`SELECT * FROM network_scans WHERE id = ?`).get(String(row.scan_id))
    );
  }

  hydrateExportedReportRow(row) {
    if (!row) return null;
    let metricsSnapshot = {};
    let configSnapshot = {};
    try {
      metricsSnapshot = JSON.parse(String(row.metrics_json || '{}'));
    } catch {
      metricsSnapshot = {};
    }
    try {
      configSnapshot = JSON.parse(String(row.config_json || '{}'));
    } catch {
      configSnapshot = {};
    }
    return {
      id: String(row.id),
      entityId: row.entity_id ? String(row.entity_id) : null,
      reportTitle: String(row.report_title || ''),
      reportSubtitle: String(row.report_subtitle || ''),
      organizationName: String(row.organization_name || ''),
      facilityName: String(row.facility_name || ''),
      siteCode: String(row.site_code || ''),
      referenceNumber: String(row.reference_number || ''),
      templateId: String(row.template_id || 'executive_engineering'),
      orientation: row.orientation === 'landscape' ? 'landscape' : 'portrait',
      pageSize: row.page_size === 'A3' ? 'A3' : 'A4',
      colorProfile: row.color_profile === 'rgb_screen' ? 'rgb_screen' : 'cmyk_fogra39',
      colorSpace: row.color_space === 'DeviceRGB' ? 'DeviceRGB' : 'DeviceCMYK',
      fileName: String(row.file_name || ''),
      pageCount: Number(row.page_count || 1),
      byteLength: Number(row.byte_length || 0),
      approvalStatus: String(row.approval_status || 'draft'),
      reviewScore: Number(row.review_score || 0),
      exportedBy: String(row.exported_by || ''),
      exportedAt: String(row.exported_at || ''),
      engineeringFingerprint: String(row.engineering_fingerprint || ''),
      metricsSnapshot,
      configSnapshot,
    };
  }

  listExportedReports({ entityId = null, limit = 100 } = {}) {
    const safeLimit = Math.max(1, Math.min(250, Number(limit) || 100));
    const rows = entityId
      ? this.db
          .prepare(
            `SELECT * FROM exported_reports WHERE entity_id = ? ORDER BY exported_at DESC LIMIT ?`
          )
          .all(String(entityId), safeLimit)
      : this.db
          .prepare(`SELECT * FROM exported_reports ORDER BY exported_at DESC LIMIT ?`)
          .all(safeLimit);
    return rows.map((r) => this.hydrateExportedReportRow(r));
  }

  saveExportedReport(entryInput, actor = null) {
    const fileName = String(entryInput?.fileName || '').trim();
    const reportTitle = String(entryInput?.reportTitle || '').trim();
    if (!fileName) throw new Error('اسم ملف التقرير المُصدّر مطلوب');
    if (!reportTitle) throw new Error('عنوان التقرير مطلوب');

    const id =
      String(entryInput?.id || '').trim() || `rep-arch-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const entityId = entryInput?.entityId ? String(entryInput.entityId) : null;
    const exportedAt = String(entryInput?.exportedAt || new Date().toISOString());
    const exportedBy =
      String(entryInput?.exportedBy || '').trim() ||
      (actor ? String(actor.fullName || actor.username || '') : '');
    const metricsJson = JSON.stringify(entryInput?.metricsSnapshot ?? {});
    const configJson = JSON.stringify(entryInput?.configSnapshot ?? {});

    this.db
      .prepare(
        `INSERT INTO exported_reports (
          id, entity_id, report_title, report_subtitle, organization_name,
          facility_name, site_code, reference_number, template_id, orientation,
          page_size, color_profile, color_space, file_name, page_count,
          byte_length, approval_status, review_score, exported_by, exported_at,
          engineering_fingerprint, metrics_json, config_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          entity_id = excluded.entity_id,
          report_title = excluded.report_title,
          report_subtitle = excluded.report_subtitle,
          organization_name = excluded.organization_name,
          facility_name = excluded.facility_name,
          site_code = excluded.site_code,
          reference_number = excluded.reference_number,
          template_id = excluded.template_id,
          orientation = excluded.orientation,
          page_size = excluded.page_size,
          color_profile = excluded.color_profile,
          color_space = excluded.color_space,
          file_name = excluded.file_name,
          page_count = excluded.page_count,
          byte_length = excluded.byte_length,
          approval_status = excluded.approval_status,
          review_score = excluded.review_score,
          exported_by = excluded.exported_by,
          exported_at = excluded.exported_at,
          engineering_fingerprint = excluded.engineering_fingerprint,
          metrics_json = excluded.metrics_json,
          config_json = excluded.config_json`
      )
      .run(
        id,
        entityId,
        reportTitle,
        String(entryInput?.reportSubtitle || ''),
        String(entryInput?.organizationName || ''),
        String(entryInput?.facilityName || ''),
        String(entryInput?.siteCode || ''),
        String(entryInput?.referenceNumber || ''),
        String(entryInput?.templateId || 'executive_engineering'),
        entryInput?.orientation === 'landscape' ? 'landscape' : 'portrait',
        entryInput?.pageSize === 'A3' ? 'A3' : 'A4',
        entryInput?.colorProfile === 'rgb_screen' ? 'rgb_screen' : 'cmyk_fogra39',
        entryInput?.colorSpace === 'DeviceRGB' ? 'DeviceRGB' : 'DeviceCMYK',
        fileName,
        Math.max(1, Number(entryInput?.pageCount || 1)),
        Math.max(0, Number(entryInput?.byteLength || 0)),
        String(entryInput?.approvalStatus || 'draft'),
        Math.max(0, Math.min(100, Number(entryInput?.reviewScore || 0))),
        exportedBy,
        exportedAt,
        String(entryInput?.engineeringFingerprint || ''),
        metricsJson,
        configJson
      );

    this.logAction(
      actor,
      'REPORT_EXPORT_ARCHIVE',
      `أرشفة تقرير مُصدّر: ${reportTitle} (${fileName} • ${Math.max(1, Number(entryInput?.pageCount || 1))} صفحة)`
    );

    return this.hydrateExportedReportRow(
      this.db.prepare(`SELECT * FROM exported_reports WHERE id = ?`).get(id)
    );
  }

  deleteExportedReport(id, actor = null) {
    const cleanId = String(id || '').trim();
    const existing = this.db
      .prepare(`SELECT id, report_title, file_name FROM exported_reports WHERE id = ?`)
      .get(cleanId);
    if (!existing) throw new Error('التقرير المؤرشف غير موجود');
    this.db.prepare(`DELETE FROM exported_reports WHERE id = ?`).run(cleanId);
    this.logAction(
      actor,
      'REPORT_ARCHIVE_DELETE',
      `حذف تقرير من المحفوظات: ${existing.report_title} (${existing.file_name})`
    );
    return { ok: true, id: cleanId };
  }

  hydrateHandoverFormRow(row) {
    if (!row) return null;
    const fieldChecks = parseOptionalJson(row.field_checks_json, []);
    const digitalSeal = parseOptionalJson(row.digital_seal_json, null);
    return {
      id: String(row.id),
      entityId: row.entity_id ? String(row.entity_id) : null,
      subFacilityId: row.sub_facility_id ? String(row.sub_facility_id) : null,
      formNumber: String(row.form_number || ''),
      surveyDate: String(row.survey_date || ''),
      fillMode: row.fill_mode === 'print_blank' ? 'print_blank' : 'digital_filled',
      beneficiaryEntity: String(row.beneficiary_entity || ''),
      siteName: String(row.site_name || ''),
      siteCode: String(row.site_code || ''),
      city: String(row.city || ''),
      linkedSitesCount: Math.max(1, Number(row.linked_sites_count || 1)),
      linkedSitesSummary: String(row.linked_sites_summary || ''),
      plannedNetworkPointsCount: Math.max(0, Number(row.planned_points_count || 0)),
      plannedWallJacksCount: Math.max(0, Number(row.planned_wall_jacks_count || 0)),
      plannedKeystonePortsCount: Math.max(0, Number(row.planned_keystone_ports_count || 0)),
      plannedWifiApsCount: Math.max(0, Number(row.planned_wifi_aps_count || 0)),
      plannedSwitchesCount: Math.max(0, Number(row.planned_switches_count || 0)),
      plannedRacksCount: Math.max(0, Number(row.planned_racks_count || 0)),
      plannedBeneficiaryOfficesCount: Math.max(0, Number(row.planned_offices_count || 0)),
      hasFiberExtension: Boolean(Number(row.has_fiber_extension || 0)),
      fiberMeters: Math.max(0, Number(row.fiber_meters || 0)),
      fiberLinksCount: Math.max(0, Number(row.fiber_links_count || 0)),
      fieldChecks: Array.isArray(fieldChecks) ? fieldChecks : [],
      pointsOperationalStatus:
        row.points_operational_status === 'working' ||
        row.points_operational_status === 'not_working'
          ? row.points_operational_status
          : 'unselected',
      beneficiaryNotes: String(row.beneficiary_notes || ''),
      handwritingLinesCount: Math.max(3, Math.min(10, Number(row.handwriting_lines_count || 6))),
      directorName: String(row.director_name || ''),
      directorTitle: String(row.director_title || 'مدير الجهة المستفيدة'),
      directorSignatureDate: String(row.director_signature_date || ''),
      technicianName: String(row.technician_name || ''),
      technicianTitle: String(row.technician_title || 'فني المسح الميداني وتأسيس الشبكات'),
      technicianSignatureDate: String(row.technician_signature_date || ''),
      logoDataUrl: row.logo_data_url ? String(row.logo_data_url) : null,
      digitalSeal: digitalSeal && typeof digitalSeal === 'object' ? digitalSeal : null,
      engineeringFingerprint: String(row.engineering_fingerprint || ''),
      createdBy: String(row.created_by || ''),
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  listHandoverForms({ entityId = null, limit = 100 } = {}) {
    const safeLimit = Math.max(1, Math.min(300, Number(limit) || 100));
    const rows = entityId
      ? this.db
          .prepare(
            `SELECT * FROM site_handover_forms WHERE entity_id = ? ORDER BY updated_at DESC LIMIT ?`
          )
          .all(String(entityId), safeLimit)
      : this.db
          .prepare(`SELECT * FROM site_handover_forms ORDER BY updated_at DESC LIMIT ?`)
          .all(safeLimit);
    return rows.map((r) => this.hydrateHandoverFormRow(r));
  }

  saveHandoverForm(recordInput, actor = null) {
    const beneficiaryEntity = String(recordInput?.beneficiaryEntity || '').trim();
    const formNumber = String(recordInput?.formNumber || '').trim();
    if (!beneficiaryEntity) throw new Error('اسم الجهة المستفيدة مطلوب لحفظ نموذج المسح الميداني');
    if (!formNumber) throw new Error('رقم النموذج مطلوب');

    const nowIso = new Date().toISOString();
    const id =
      String(recordInput?.id || '').trim() ||
      `shf-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const entityId = recordInput?.entityId ? String(recordInput.entityId) : null;
    const subFacilityId = recordInput?.subFacilityId ? String(recordInput.subFacilityId) : null;
    const createdAt = String(recordInput?.createdAt || nowIso);
    const updatedAt = String(recordInput?.updatedAt || nowIso);
    const createdBy =
      String(recordInput?.createdBy || '').trim() ||
      (actor ? String(actor.fullName || actor.username || '') : '');
    const fieldChecksJson = JSON.stringify(
      Array.isArray(recordInput?.fieldChecks) ? recordInput.fieldChecks : []
    );
    const digitalSealObj =
      recordInput?.digitalSeal && typeof recordInput.digitalSeal === 'object'
        ? recordInput.digitalSeal
        : null;
    const digitalSealJson = digitalSealObj ? JSON.stringify(digitalSealObj) : null;
    const sealCode = digitalSealObj?.sealCode ? String(digitalSealObj.sealCode) : null;
    const status =
      recordInput?.pointsOperationalStatus === 'working' ||
      recordInput?.pointsOperationalStatus === 'not_working'
        ? recordInput.pointsOperationalStatus
        : 'unselected';

    this.db
      .prepare(
        `INSERT INTO site_handover_forms (
          id, entity_id, sub_facility_id, form_number, survey_date, fill_mode, beneficiary_entity,
          site_name, site_code, city, linked_sites_count, linked_sites_summary,
          planned_points_count, planned_wall_jacks_count, planned_keystone_ports_count,
          planned_wifi_aps_count, planned_switches_count, planned_racks_count,
          planned_offices_count, has_fiber_extension, fiber_meters, fiber_links_count,
          field_checks_json, points_operational_status, beneficiary_notes,
          handwriting_lines_count, director_name, director_title, director_signature_date,
          technician_name, technician_title, technician_signature_date, logo_data_url,
          digital_seal_json, seal_code, engineering_fingerprint, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          entity_id = excluded.entity_id,
          sub_facility_id = excluded.sub_facility_id,
          form_number = excluded.form_number,
          survey_date = excluded.survey_date,
          fill_mode = excluded.fill_mode,
          beneficiary_entity = excluded.beneficiary_entity,
          site_name = excluded.site_name,
          site_code = excluded.site_code,
          city = excluded.city,
          linked_sites_count = excluded.linked_sites_count,
          linked_sites_summary = excluded.linked_sites_summary,
          planned_points_count = excluded.planned_points_count,
          planned_wall_jacks_count = excluded.planned_wall_jacks_count,
          planned_keystone_ports_count = excluded.planned_keystone_ports_count,
          planned_wifi_aps_count = excluded.planned_wifi_aps_count,
          planned_switches_count = excluded.planned_switches_count,
          planned_racks_count = excluded.planned_racks_count,
          planned_offices_count = excluded.planned_offices_count,
          has_fiber_extension = excluded.has_fiber_extension,
          fiber_meters = excluded.fiber_meters,
          fiber_links_count = excluded.fiber_links_count,
          field_checks_json = excluded.field_checks_json,
          points_operational_status = excluded.points_operational_status,
          beneficiary_notes = excluded.beneficiary_notes,
          handwriting_lines_count = excluded.handwriting_lines_count,
          director_name = excluded.director_name,
          director_title = excluded.director_title,
          director_signature_date = excluded.director_signature_date,
          technician_name = excluded.technician_name,
          technician_title = excluded.technician_title,
          technician_signature_date = excluded.technician_signature_date,
          logo_data_url = excluded.logo_data_url,
          digital_seal_json = excluded.digital_seal_json,
          seal_code = excluded.seal_code,
          engineering_fingerprint = excluded.engineering_fingerprint,
          created_by = excluded.created_by,
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        entityId,
        subFacilityId,
        formNumber,
        String(recordInput?.surveyDate || ''),
        recordInput?.fillMode === 'print_blank' ? 'print_blank' : 'digital_filled',
        beneficiaryEntity,
        String(recordInput?.siteName || ''),
        String(recordInput?.siteCode || ''),
        String(recordInput?.city || ''),
        Math.max(1, Number(recordInput?.linkedSitesCount || 1)),
        String(recordInput?.linkedSitesSummary || ''),
        Math.max(0, Number(recordInput?.plannedNetworkPointsCount || 0)),
        Math.max(0, Number(recordInput?.plannedWallJacksCount || 0)),
        Math.max(0, Number(recordInput?.plannedKeystonePortsCount || 0)),
        Math.max(0, Number(recordInput?.plannedWifiApsCount || 0)),
        Math.max(0, Number(recordInput?.plannedSwitchesCount || 0)),
        Math.max(0, Number(recordInput?.plannedRacksCount || 0)),
        Math.max(0, Number(recordInput?.plannedBeneficiaryOfficesCount || 0)),
        recordInput?.hasFiberExtension ? 1 : 0,
        Math.max(0, Number(recordInput?.fiberMeters || 0)),
        Math.max(0, Number(recordInput?.fiberLinksCount || 0)),
        fieldChecksJson,
        status,
        String(recordInput?.beneficiaryNotes || ''),
        Math.max(3, Math.min(10, Number(recordInput?.handwritingLinesCount || 6))),
        String(recordInput?.directorName || ''),
        String(recordInput?.directorTitle || 'مدير الجهة المستفيدة'),
        String(recordInput?.directorSignatureDate || ''),
        String(recordInput?.technicianName || ''),
        String(recordInput?.technicianTitle || 'فني المسح الميداني وتأسيس الشبكات'),
        String(recordInput?.technicianSignatureDate || ''),
        recordInput?.logoDataUrl ? String(recordInput.logoDataUrl) : null,
        digitalSealJson,
        sealCode,
        String(recordInput?.engineeringFingerprint || ''),
        createdBy,
        createdAt,
        updatedAt
      );

    this.logAction(
      actor,
      'HANDOVER_FORM_SAVE',
      `حفظ نموذج مسح ميداني وتسليم موقع: ${beneficiaryEntity} (${formNumber})${
        sealCode ? ` — ختم رقمي: ${sealCode}` : ''
      }`
    );

    return this.hydrateHandoverFormRow(
      this.db.prepare(`SELECT * FROM site_handover_forms WHERE id = ?`).get(id)
    );
  }

  deleteHandoverForm(id, actor = null) {
    const cleanId = String(id || '').trim();
    const existing = this.db
      .prepare(`SELECT id, form_number, beneficiary_entity FROM site_handover_forms WHERE id = ?`)
      .get(cleanId);
    if (!existing) throw new Error('نموذج المسح الميداني غير موجود');
    this.db.prepare(`DELETE FROM site_handover_forms WHERE id = ?`).run(cleanId);
    this.logAction(
      actor,
      'HANDOVER_FORM_DELETE',
      `حذف نموذج مسح ميداني وتسليم موقع: ${existing.beneficiary_entity} (${existing.form_number})`
    );
    return { ok: true, id: cleanId };
  }
}
