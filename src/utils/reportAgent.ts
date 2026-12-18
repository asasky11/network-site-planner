import {
  BomReport,
  ComprehensiveEntityReport,
  ExportedReportMetricsSnapshot,
  FacilityProfile,
  NetworkScanSession,
  ReportAgentMessage,
  ReportColorThemeId,
  ReportCoverStyleId,
  ReportDraftSection,
  ReportReviewIssue,
  ReportReviewResult,
  ReportTableStyleId,
  ReportTemplateId,
  ReportWizardConfig,
  SiteFloorPlan,
  SubFacility,
} from '../types/network';
import { buildComprehensiveEntityReport } from './entityReport';
import { generateMultiSiteBomReport } from './bomCalculator';
import { formatDecimal, roundDecimal } from './numberFormat';
import { hasFloorContent } from './projectExport';
import { isSameRackSwitchFeedLink, resolveRackMountType } from './rackPower';

export interface ReportTemplatePreset {
  id: ReportTemplateId;
  titleAr: string;
  subtitleAr: string;
  recommendedOrientation: 'portrait' | 'landscape';
  recommendedCoverStyle: ReportCoverStyleId;
  recommendedColorTheme: ReportColorThemeId;
  recommendedTableStyle: ReportTableStyleId;
  defaultSkills: string[];
  sectionsVisibility: {
    includeExecutiveSections: boolean;
    includeBuildingsTable: boolean;
    includeRoomsPointsTable: boolean;
    includeFiberSwitchesTable: boolean;
    includeBomTable: boolean;
    includeNetworkScanTable: boolean;
    includeEntityMap: boolean;
    includeIsometricView: boolean;
  };
}

export const REPORT_TEMPLATES: readonly ReportTemplatePreset[] = [
  {
    id: 'executive_engineering',
    titleAr: 'التقرير الهندسي التنفيذي الشامل',
    subtitleAr: 'متكامل للقيادة والإدارة الهندسية: ملخص تنفيذي، جداول المباني والغرف والألياف، BOM، والمخططات.',
    recommendedOrientation: 'portrait',
    recommendedCoverStyle: 'executive_band',
    recommendedColorTheme: 'official_navy',
    recommendedTableStyle: 'executive_striped',
    defaultSkills: ['exec-summary', 'tia-compliance', 'fiber-backbone', 'bom-audit', 'editorial-qa'],
    sectionsVisibility: {
      includeExecutiveSections: true,
      includeBuildingsTable: true,
      includeRoomsPointsTable: true,
      includeFiberSwitchesTable: true,
      includeBomTable: true,
      includeNetworkScanTable: false,
      includeEntityMap: true,
      includeIsometricView: true,
    },
  },
  {
    id: 'infrastructure_fiber',
    titleAr: 'تقرير البنية التحتية والألياف والربط',
    subtitleAr: 'يركّز على تمديدات الألياف البصرية واتصال السويتشات والربط بين المباني والمخططات الأفقية.',
    recommendedOrientation: 'landscape',
    recommendedCoverStyle: 'dark_blueprint',
    recommendedColorTheme: 'technical_teal',
    recommendedTableStyle: 'bordered_grid',
    defaultSkills: ['tia-compliance', 'fiber-backbone', 'editorial-qa'],
    sectionsVisibility: {
      includeExecutiveSections: true,
      includeBuildingsTable: true,
      includeRoomsPointsTable: false,
      includeFiberSwitchesTable: true,
      includeBomTable: true,
      includeNetworkScanTable: false,
      includeEntityMap: true,
      includeIsometricView: true,
    },
  },
  {
    id: 'bom_costing',
    titleAr: 'تقرير حصر الكميات والمناقصات (BOM)',
    subtitleAr: 'مخصص للمشتريات والمناقصات: جداول كميات مكثفة، لفات الكوابل، الغرف والنقاط، وبيانات المخططات.',
    recommendedOrientation: 'portrait',
    recommendedCoverStyle: 'ministerial_frame',
    recommendedColorTheme: 'corporate_emerald',
    recommendedTableStyle: 'dense_audit',
    defaultSkills: ['exec-summary', 'bom-audit', 'editorial-qa'],
    sectionsVisibility: {
      includeExecutiveSections: true,
      includeBuildingsTable: true,
      includeRoomsPointsTable: true,
      includeFiberSwitchesTable: true,
      includeBomTable: true,
      includeNetworkScanTable: false,
      includeEntityMap: false,
      includeIsometricView: false,
    },
  },
  {
    id: 'network_audit',
    titleAr: 'تقرير فحص وتدقيق الشبكة الفعلية',
    subtitleAr: 'يجمع بين نتائج المسح الشبكي الفعلي (IP/MAC/OS) ومواقع الأجهزة على المخططات والامتثال الفني.',
    recommendedOrientation: 'landscape',
    recommendedCoverStyle: 'modern_split',
    recommendedColorTheme: 'engineering_slate',
    recommendedTableStyle: 'modern_cards',
    defaultSkills: ['exec-summary', 'tia-compliance', 'editorial-qa'],
    sectionsVisibility: {
      includeExecutiveSections: true,
      includeBuildingsTable: true,
      includeRoomsPointsTable: true,
      includeFiberSwitchesTable: false,
      includeBomTable: false,
      includeNetworkScanTable: true,
      includeEntityMap: false,
      includeIsometricView: false,
    },
  },
  {
    id: 'leadership_brief',
    titleAr: 'ملخص قيادي موجز للاعتماد السريع',
    subtitleAr: 'عرض تنفيذي مختصر للقرار السريع: إحصائيات ورسوم بيانية ومخططات رئيسية بدون تفاصيل مطولة.',
    recommendedOrientation: 'landscape',
    recommendedCoverStyle: 'minimal_print',
    recommendedColorTheme: 'executive_burgundy',
    recommendedTableStyle: 'minimal_lines',
    defaultSkills: ['exec-summary', 'editorial-qa'],
    sectionsVisibility: {
      includeExecutiveSections: true,
      includeBuildingsTable: true,
      includeRoomsPointsTable: false,
      includeFiberSwitchesTable: false,
      includeBomTable: false,
      includeNetworkScanTable: false,
      includeEntityMap: true,
      includeIsometricView: true,
    },
  },
];

export interface ReportWritingSkill {
  id: string;
  nameAr: string;
  badge: string;
  descriptionAr: string;
  rulesAr: string[];
}

export const PROFESSIONAL_REPORT_SKILLS: readonly ReportWritingSkill[] = [
  {
    id: 'exec-summary',
    nameAr: 'مهارة الصياغة التنفيذية للقيادة العليا',
    badge: 'Executive',
    descriptionAr: 'تحويل الأرقام والبيانات الهندسية إلى ملخص قراري موجز وواضح يبرز الجاهزية وحجم المشروع.',
    rulesAr: [
      'البدء بخلاصة قرارية واضحة تحدد نطاق المشروع وحجم المباني والأدوار والنقاط الشبكية.',
      'تضمين الأرقام الإجمالية الدقيقة للأمتار والكبائن والسويتشات بدون مبالغة أو حشو.',
      'صياغة التوصيات بصيغة إجرائية قابلة للاعتماد والتنفيذ الفوري.',
    ],
  },
  {
    id: 'tia-compliance',
    nameAr: 'مهارة الامتثال لمعايير TIA/EIA-568 و ISO 11801',
    badge: 'Standards',
    descriptionAr: 'فحص تلقائي لأطوال الكوابل النحاسية (>90م)، وميزانية طاقة PoE، وربط الأجهزة بالمخارج الجدارية.',
    rulesAr: [
      'رصد أي كيبل نحاسي يتجاوز حد 90 متراً وتقديم بديل هندسي (IDF أو ألياف بصرية).',
      'التحقق من توازن ميزانية طاقة PoE على كافة السويتشات مع هامش أمان 20%.',
      'تأكيد التوصيل المباشر للكمبيوترات والطابعات عبر المخارج الجدارية داخل نفس الغرفة.',
    ],
  },
  {
    id: 'fiber-backbone',
    nameAr: 'مهارة تقارير الألياف البصرية والربط بين المباني',
    badge: 'Fiber',
    descriptionAr: 'توثيق مسارات الألياف SMF/MMF ومصفوفة ربط السويتشات ومعايير الاعتمادية والتكرار.',
    rulesAr: [
      'تمييز مسارات الألياف أحادية النمط (SMF) للربط الخارجي ومتعددة الأنماط (MMF) للصواعد.',
      'حصر الجهات والمباني الموصلة بالألياف وطريقة التمديد والأطوال شاملة الارتخاء 15%.',
      'التوصية بمسارات احتياطية رديفة (Redundant Uplinks) للمباني الحيوية.',
    ],
  },
  {
    id: 'bom-audit',
    nameAr: 'مهارة مراجعة حصر الكميات والمناقصات (BOM)',
    badge: 'BOQ',
    descriptionAr: 'تدقيق لفات الكوابل (305م)، المخارج الجدارية، الباتش بانل، ونسبة الهالك الاحتياطي.',
    rulesAr: [
      'مطابقة عدد اللفات (305م/لفة) مع إجمالي الأمتار النحاسية الممددة شاملاً 15% ارتخاء.',
      'مراجعة تناسق عدد المفرد والمزدوج (Single/Dual RJ45) مع ألواح الجدار والباتش بانل.',
      'تجهيز جدول كميات واضح وصريح يصلح مباشرة للمناقصات وأوامر الشراء.',
    ],
  },
  {
    id: 'editorial-qa',
    nameAr: 'مهارة التدقيق التحريري ومعايير الطباعة CMYK',
    badge: 'Print QA',
    descriptionAr: 'مراجعة الهوية الرسمية، المصطلحات الشبكية القياسية، مقاسات الخطوط، وجاهزية ألوان الطباعة CMYK.',
    rulesAr: [
      'التأكد من اكتمال شعار الجهة، العنوان، الرقم المرجعي، والمعتمد قبل التوقيع.',
      'استبدال المصطلحات العامية بمصطلحات شبكية قياسية (مثل «نطاق IP» و«مخرج جداري»).',
      'ضبط مقاسات الخطوط وفضاء الألوان DeviceCMYK (FOGRA39 • TIL ≤ 300%) للطباعة التجارية.',
    ],
  },
];

export function createDefaultReportWizardConfig(
  facility: FacilityProfile,
  sites: SiteFloorPlan[],
  templateId: ReportTemplateId = 'executive_engineering'
): ReportWizardConfig {
  const preset =
    REPORT_TEMPLATES.find((t) => t.id === templateId) ?? REPORT_TEMPLATES[0];
  const drawnFloorIds = sites.filter((s) => hasFloorContent(s)).map((s) => s.id);
  const defaultFloors = drawnFloorIds.length > 0 ? drawnFloorIds : sites.slice(0, 1).map((s) => s.id);
  const today = new Date().toISOString().slice(0, 10);
  const refPrefix = (facility.siteCode || 'NP').toUpperCase();

  return {
    templateId: preset.id,
    orientation: preset.recommendedOrientation,
    pageSize: 'A4',
    coverStyle: preset.recommendedCoverStyle,
    colorTheme: preset.recommendedColorTheme,
    showCoverGridMotif: true,
    logoDataUrl: null,
    logoPosition: 'right',
    logoScale: 1,
    logoTransparentBg: true,
    logoBgTolerance: 38,
    logoStripAnyCornerColor: false,
    reportTitle: `التقرير الهندسي التنفيذي للشبكة والبنية التحتية — ${facility.facilityName || 'المنشأة'}`,
    reportSubtitle: `${facility.organizationName || 'الجهة'} • ${facility.facilityType || 'منشأة'}${facility.city ? ` • ${facility.city}` : ''}`,
    organizationName: facility.organizationName || 'الإدارة الهندسية لتقنية المعلومات',
    preparedBy: facility.contactEngineer || 'مهندس الشبكات والبنية التحتية',
    approvedBy: 'مدير إدارة تقنية المعلومات والشبكات',
    referenceNumber: facility.referenceNumber || `${refPrefix}-REP-${today.replace(/-/g, '').slice(2)}`,
    issueDate: today,
    classification: 'رسمي',
    showPageNumbers: true,
    excludeCoverPageNumber: true,
    pageNumberPosition: 'bottom-center',
    pageNumberFormat: 'arabic_slash',
    showRunningHeader: true,
    showRunningFooter: true,
    fontFamily: 'IBM Plex Sans Arabic',
    coverTitleSizePt: 25,
    headingSizePt: 16,
    subheadingSizePt: 12.5,
    bodySizePt: 10.5,
    lineHeight: 1.6,
    tableStyle: preset.recommendedTableStyle,
    statsStyle: 'cards',
    showCableChart: true,
    showBuildingsChart: true,
    showDevicesChart: true,
    ...preset.sectionsVisibility,
    selectedFloorIds: defaultFloors,
    includeBlueprintDataCard: true,
    colorProfile: 'cmyk_fogra39',
    includeCropMarksAndBleed: true,
    activeSkillIds: [...preset.defaultSkills],
    customSkillInstructions: '',
    sections: [],
    approvalStatus: 'draft',
    approvedAtIso: null,
    approvalNotes: '',
    autoSyncWithEngineering: true,
    lastSyncedFingerprint: '',
    lastSyncedAtIso: undefined,
    knownFloorIds: sites.map((s) => s.id),
  };
}

export interface ReportAgentProjectContext {
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  sites: SiteFloorPlan[];
  latestNetworkScan?: NetworkScanSession | null;
}

export interface EngineeringAdditionsSummary {
  drawnFloorIds: string[];
  allFloorIds: string[];
  serversCount: number;
  wallMountedRacksCount: number;
  floorStandingRacksCount: number;
  sameRackSwitchLinksCount: number;
  crossSwitchLinksCount: number;
  extensionsCount: number;
  extensionRoomsCount: number;
  extensionNames: string[];
  angledBuildingsCount: number;
  angledRoomsCount: number;
  boundaryOpeningsCount: number;
  openWallRoomsCount: number;
  multiDoorRoomsCount: number;
  staircasesCount: number;
  elevatorsCount: number;
  gypsumPartitionsCount: number;
  restroomsCount: number;
  mepSafetyAccessoriesCount: number;
  totalAccessoriesCount: number;
  hasArchitecturalHighlights: boolean;
}

const STAIRCASE_SYMBOL_TYPES = new Set([
  'staircase',
  'staircase_l',
  'staircase_u',
  'staircase_three_flight',
  'staircase_winder_u',
  'staircase_curved',
  'stairwell',
  'spiral_staircase',
]);

const MEP_SAFETY_SYMBOL_TYPES = new Set([
  'riser_shaft',
  'electrical_panel',
  'grounding_point',
  'hvac_unit',
  'fire_safety',
]);

/**
 * Extracts live counts of all engineering & architectural additions on the floorplan
 * (servers, cabinet mount types, same-rack switch feeds, single-story extensions, angled facades,
 * boundary openings, staircases, elevators, gypsum partitions, restrooms, and MEP accessories).
 */
export function extractEngineeringAdditionsSummary(
  ctx: ReportAgentProjectContext
): EngineeringAdditionsSummary {
  const allElements = ctx.sites.flatMap((s) => s.elements);
  const elById = new Map(allElements.map((e) => [e.id, e]));

  let serversCount = 0;
  let wallMountedRacksCount = 0;
  let floorStandingRacksCount = 0;
  for (const el of allElements) {
    if (el.type === 'server') serversCount += 1;
    if (el.type === 'rack') {
      if (resolveRackMountType(el) === 'wall_mounted') wallMountedRacksCount += 1;
      else floorStandingRacksCount += 1;
    }
  }

  let sameRackSwitchLinksCount = 0;
  let crossSwitchLinksCount = 0;
  for (const site of ctx.sites) {
    for (const cable of site.cables) {
      const src = elById.get(cable.sourceSwitchId);
      const tgt = elById.get(cable.targetElementId);
      if (src?.type === 'switch' && tgt?.type === 'switch') {
        if (isSameRackSwitchFeedLink(src, tgt)) sameRackSwitchLinksCount += 1;
        else crossSwitchLinksCount += 1;
      }
    }
  }

  let extensionsCount = 0;
  let extensionRoomsCount = 0;
  const extensionNames: string[] = [];
  let angledBuildingsCount = 0;
  let angledRoomsCount = 0;
  let boundaryOpeningsCount = 0;
  let openWallRoomsCount = 0;
  let multiDoorRoomsCount = 0;
  let staircasesCount = 0;
  let elevatorsCount = 0;
  let gypsumPartitionsCount = 0;
  let restroomsCount = 0;
  let mepSafetyAccessoriesCount = 0;
  let totalAccessoriesCount = 0;

  for (const site of ctx.sites) {
    if (site.buildingFootprint?.angledFacade && site.buildingFootprint.angledFacade.shape !== 'rectangular') {
      angledBuildingsCount += 1;
    }
    const exts = site.buildingExtensions ?? [];
    extensionsCount += exts.length;
    for (const ext of exts) {
      if (ext.name) extensionNames.push(ext.name);
    }

    for (const room of site.rooms) {
      if (room.extensionWingId) extensionRoomsCount += 1;
      if (room.angledFacade && room.angledFacade.shape !== 'rectangular') angledRoomsCount += 1;
      if ((room.openWallEdges?.length ?? 0) > 0) openWallRoomsCount += 1;
      boundaryOpeningsCount += room.wallOpenings?.length ?? 0;
      const doorsCount = room.doors?.length ?? (room.door ? 1 : 0);
      if (doorsCount >= 2) multiDoorRoomsCount += 1;
      if (room.zoneKind === 'restroom') restroomsCount += 1;
    }

    for (const sym of site.buildingSymbols ?? []) {
      totalAccessoriesCount += 1;
      if (STAIRCASE_SYMBOL_TYPES.has(sym.symbolType)) staircasesCount += 1;
      else if (sym.symbolType === 'elevator') elevatorsCount += 1;
      else if (sym.symbolType === 'gypsum_partition') gypsumPartitionsCount += 1;
      else if (sym.symbolType === 'restroom') restroomsCount += 1;
      else if (MEP_SAFETY_SYMBOL_TYPES.has(sym.symbolType)) mepSafetyAccessoriesCount += 1;
    }
  }

  const drawnFloorIds = ctx.sites.filter((s) => hasFloorContent(s)).map((s) => s.id);
  const allFloorIds = ctx.sites.map((s) => s.id);

  const hasArchitecturalHighlights =
    extensionsCount > 0 ||
    angledBuildingsCount > 0 ||
    angledRoomsCount > 0 ||
    boundaryOpeningsCount > 0 ||
    openWallRoomsCount > 0 ||
    staircasesCount > 0 ||
    elevatorsCount > 0 ||
    gypsumPartitionsCount > 0 ||
    restroomsCount > 0 ||
    mepSafetyAccessoriesCount > 0;

  return {
    drawnFloorIds,
    allFloorIds,
    serversCount,
    wallMountedRacksCount,
    floorStandingRacksCount,
    sameRackSwitchLinksCount,
    crossSwitchLinksCount,
    extensionsCount,
    extensionRoomsCount,
    extensionNames,
    angledBuildingsCount,
    angledRoomsCount,
    boundaryOpeningsCount,
    openWallRoomsCount,
    multiDoorRoomsCount,
    staircasesCount,
    elevatorsCount,
    gypsumPartitionsCount,
    restroomsCount,
    mepSafetyAccessoriesCount,
    totalAccessoriesCount,
    hasArchitecturalHighlights,
  };
}

/**
 * Builds a structured engineering metrics snapshot stored with exported archive entries
 * and rendered inside the Report Studio live status strip.
 */
export function buildReportMetricsSnapshot(
  ctx: ReportAgentProjectContext
): ExportedReportMetricsSnapshot {
  const report = buildComprehensiveEntityReport({
    facility: ctx.facility,
    subFacilities: ctx.subFacilities,
    sites: ctx.sites,
  });
  const additions = extractEngineeringAdditionsSummary(ctx);
  return {
    buildingsCount: report.sitesCount,
    floorsCount: report.floorsCount,
    drawnFloorsCount: additions.drawnFloorIds.length,
    roomsCount: report.roomsCount,
    extensionsCount: additions.extensionsCount,
    accessoriesCount: additions.totalAccessoriesCount,
    networkPointsCount: report.wallJacksCount + report.wifiApsCount,
    racksCount: report.racksCount,
    switchesCount: report.switchesCount,
    serversCount: additions.serversCount,
    endpointsCount: report.computersCount + report.printersCount,
    cablesCount: report.totalCablesCount,
    copperMeters: roundDecimal(report.totalCopperMeters, 1),
    fiberMeters: roundDecimal(report.totalFiberMeters, 1),
    sameRackSwitchLinksCount: additions.sameRackSwitchLinksCount,
    discoveredDevicesCount: ctx.latestNetworkScan?.devices.length ?? 0,
  };
}

function fnv1aDualHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `eng-${p1}-${p2}`;
}

/**
 * Deterministic fingerprint covering every architectural, geometric, equipment, cabling,
 * and network-scan fact on the engineering plan so Report Studio detects ANY change immediately.
 */
export function computeEngineeringReportFingerprint(ctx: ReportAgentProjectContext): string {
  const parts: string[] = [
    `fac:${ctx.facility.organizationName}|${ctx.facility.facilityName}|${ctx.facility.siteCode}|${ctx.facility.city}|${ctx.facility.referenceNumber}|${ctx.facility.contactEngineer}`,
    `subs:${ctx.subFacilities
      .map((sf) => `${sf.id}:${sf.name}:${sf.code}:${sf.floorsCount}:${sf.exteriorWidthM ?? ''}x${sf.exteriorDepthM ?? ''}`)
      .join(';')}`,
  ];

  for (const s of ctx.sites) {
    const fp = s.buildingFootprint;
    const fpSig = fp
      ? `${Math.round(fp.width)}x${Math.round(fp.height)}|ang:${fp.angledFacade && fp.angledFacade.shape !== 'rectangular' ? `${fp.angledFacade.shape}:${fp.angledFacade.facadeSide}:${fp.angledFacade.corner ?? ''}:${fp.angledFacade.cutWidthMeters}:${fp.angledFacade.cutDepthMeters}` : '0'}|os:${fp.openSpace?.enabled ? `${fp.openSpace.placement}:${fp.openSpace.frontMeters}/${fp.openSpace.backMeters}/${fp.openSpace.rightMeters}/${fp.openSpace.leftMeters}` : '0'}`
      : 'nofp';
    const extSig = (s.buildingExtensions ?? [])
      .map((e) => `${e.id}:${e.name}:${e.attachSide}:${Math.round(e.width)}x${Math.round(e.height)}:${e.storiesCount}`)
      .join(',');
    const roomsSig = s.rooms
      .map(
        (r) =>
          `${r.id}:${r.name}:${r.zoneKind ?? 'room'}:${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)}:${r.extensionWingId ?? ''}:ang${r.angledFacade && r.angledFacade.shape !== 'rectangular' ? `${r.angledFacade.shape}:${r.angledFacade.corner ?? ''}:${r.angledFacade.cutWidthMeters}` : 0}:op${(r.openWallEdges ?? []).join('.')}:wo${(r.wallOpenings ?? []).map((w) => `${w.edgeIndex}:${w.kind}:${w.widthMeters}`).join('.')}:dr${(r.doors ?? (r.door ? [r.door] : [])).length}`
      )
      .join(',');
    const elsSig = s.elements
      .map(
        (el) =>
          `${el.id}:${el.type}:${el.name}:${Math.round(el.x)},${Math.round(el.y)}:${el.roomId ?? ''}:${el.rackId ?? ''}:${el.rackMountType ?? ''}:${el.ports ?? ''}:${el.jackVariant ?? ''}:${el.ipAddress ?? ''}:${el.pointCode ?? ''}:${el.manufacturer ?? ''}:${el.modelName ?? ''}:${el.connectedSwitchId ?? ''}`
      )
      .join(',');
    const cablesSig = s.cables
      .map(
        (c) =>
          `${c.id}:${c.sourceSwitchId}>${c.targetElementId}:${c.cableType}:${c.extensionMethod ?? ''}:${c.interBuildingMeters ?? ''}:wp${c.waypoints.length}`
      )
      .join(',');
    const symSig = (s.buildingSymbols ?? [])
      .map((b) => `${b.id}:${b.symbolType}:${b.name}:${Math.round(b.x)},${Math.round(b.y)}:${Math.round(b.width)}x${Math.round(b.height)}:${b.stairFloorsSpan ?? ''}`)
      .join(',');
    const wallsSig = s.walls.map((w) => `${w.id}:${Math.round(w.x1)},${Math.round(w.y1)}-${Math.round(w.x2)},${Math.round(w.y2)}`).join(',');
    parts.push(
      `site:${s.id}|${s.subFacilityId ?? ''}|${s.floorNumber ?? 1}|${s.name}|${s.siteCode}|ppm${s.pixelsPerMeter}|d${s.desks.length}|${fpSig}|ext[${extSig}]|rm[${roomsSig}]|el[${elsSig}]|cb[${cablesSig}]|sy[${symSig}]|wl[${wallsSig}]`
    );
  }

  if (ctx.latestNetworkScan) {
    const sc = ctx.latestNetworkScan;
    parts.push(
      `scan:${sc.id}|${sc.subnetCidr}|${sc.devicesCount}|${sc.completedAt}|${sc.devices
        .map((d) => `${d.ipAddress}:${d.osFamily ?? ''}:${d.assignedLocation ?? ''}`)
        .join(',')}`
    );
  } else {
    parts.push('scan:none');
  }

  return fnv1aDualHex(parts.join('\n'));
}

/**
 * Internal Report Writing Agent: synthesizes structured, data-grounded professional Arabic report
 * sections using the live project geometry, BOM, fiber/switch tables, scan data, and active skills.
 */
export function generateReportDraftWithAgent(
  config: ReportWizardConfig,
  ctx: ReportAgentProjectContext
): ReportDraftSection[] {
  const report: ComprehensiveEntityReport = buildComprehensiveEntityReport({
    facility: ctx.facility,
    subFacilities: ctx.subFacilities,
    sites: ctx.sites,
  });
  const bom: BomReport = generateMultiSiteBomReport(
    ctx.sites,
    ctx.facility.facilityName,
    ctx.facility.siteCode,
    ctx.facility
  );
  const additions = extractEngineeringAdditionsSummary(ctx);
  const nowIso = new Date().toISOString();
  const activeSkills = new Set(config.activeSkillIds);
  const sections: ReportDraftSection[] = [];

  const totalPoints = report.wallJacksCount + report.wifiApsCount;
  const siteNames = report.siteBreakdowns.map((s) => `${s.siteName} (${s.siteCode})`).join('، ');
  const customNote = config.customSkillInstructions.trim();

  // 1. Executive Summary
  if (activeSkills.has('exec-summary') || activeSkills.size === 0) {
    const briefMode = config.templateId === 'leadership_brief';
    const rackDetail =
      report.racksCount > 0
        ? ` (${additions.floorStandingRacksCount} أرضية، ${additions.wallMountedRacksCount} جدارية)`
        : '';
    const serverPhrase =
      additions.serversCount > 0 ? ` و(${additions.serversCount}) خادم/سيرفر` : '';
    const extPhrase =
      additions.extensionsCount > 0
        ? ` إضافةً إلى (${additions.extensionsCount}) جزء مستحدث/ملحق بدور واحد`
        : '';
    const summaryParagraphs = [
      `يقدّم هذا التقرير التوثيق الهندسي والفني الشامل لمشروع البنية التحتية الشبكية في «${report.facility.facilityName}» التابع لـ «${config.organizationName || report.facility.organizationName}»${report.facility.city ? ` بمدينة ${report.facility.city}` : ''}، ويشمل عدد (${report.sitesCount}) مبنى/مرفق (${siteNames || 'المبنى الرئيسي'}) بإجمالي (${report.floorsCount}) دوراً و(${report.roomsCount}) غرفة وقسم وممر${extPhrase}.`,
      `تُظهر نتائج التصميم الهندسي المرسوم توفير (${formatDecimal(totalPoints, 0)}) نقطة شبكية متكاملة تشمل (${report.wallJacksCount}) مخرجاً جدارياً بإجمالي (${report.keystoneJacksCount}) منفذ RJ45 و(${report.wifiApsCount}) نقطة وصول لاسلكية (Wi-Fi)، مدعومة بعدد (${report.racksCount}) كابينة شبكة${rackDetail} و(${report.switchesCount}) سويتش توزيع ووصول${serverPhrase}، بالإضافة إلى (${report.computersCount}) جهاز كمبيوتر و(${report.printersCount}) طابعة شبكية.`,
    ];
    if (!briefMode) {
      summaryParagraphs.push(
        `يبلغ إجمالي تمديدات الكوابل المحسوبة (شاملاً هامش الارتخاء الهندسي 15%) نحو (${formatDecimal(report.totalCableMeters, 1)}) متراً، منها (${formatDecimal(report.totalCopperMeters, 1)}) متراً من الكوابل النحاسية (بما يعادل ${bom.cableRolls305m} لفة قياسية 305م) و(${formatDecimal(report.totalFiberMeters, 1)}) متراً من الألياف البصرية.`
      );
    }
    if (customNote) {
      summaryParagraphs.push(`ملاحظة توجيهية مخصصة: ${customNote}`);
    }
    sections.push({
      id: 'sec-exec-summary',
      title: '1. الملخص التنفيذي ونطاق المشروع',
      content: summaryParagraphs.join('\n'),
      skillId: 'exec-summary',
      updatedAtIso: nowIso,
      userEdited: false,
      isCustom: false,
    });
  }

  // 2. TIA/EIA-568 & Engineering Compliance Analysis
  if (activeSkills.has('tia-compliance')) {
    const over90 = report.overLimitCablesCount;
    const overPoe = report.overPoeSwitchesCount;
    const complianceLines = [
      `تم فحص كافة المسارات الشبكية وميزانيات الطاقة وفق المعايير الدولية ANSI/TIA-568.2-D و ISO/IEC 11801:`,
      over90 === 0
        ? `• سلامة أطوال الكوابل النحاسية: جميع المسارات النحاسية المرسومة ضمن الحد القياسي المعتمد (≤ 90 متراً للوصلة الدائمة Permanent Link) بنسبة امتثال 100%.`
        : `• تنبيه هندسي (تجاوز حد 90م): تم رصد عدد (${over90}) مسار كيبل نحاسي يتجاوز حد 90 متراً القياسي، ويُوصى بنقل التغذية إلى كابينة فرعية أقرب (IDF) أو تحويل المسار إلى ألياف بصرية لضمان استقرار السرعة ومنع التوهين.`,
      overPoe === 0
        ? `• ميزانية طاقة PoE: كافة سويتشات الشبكة تعمل ضمن حدود طاقة PoE الآمنة وتدعم تغذية نقاط الوصول اللاسلكية والأجهزة الطرفية بكفاءة.`
        : `• تنبيه ميزانية PoE: يوجد عدد (${overPoe}) سويتش يتجاوز حد طاقة PoE المتاحة؛ يُوصى بالترقية إلى سويتش بقدرة 740W PoE+ أو توزيع الأحمال على سويتش إضافي.`,
      `• تنظيم الكبائن والتغذية الكهربائية: تُحتوى السويتشات${additions.serversCount > 0 ? ' والخوادم/السيرفرات' : ''} داخل الكبائن (${additions.floorStandingRacksCount} أرضية، ${additions.wallMountedRacksCount} جدارية) مع تغذية كهربائية معزولة عبر شريط الطاقة (PDU) فقط دون توصيل نقاط بيانات مباشرة بجسم الكابينة.`,
      `• ربط الأجهزة الطرفية: تم تصميم ربط أجهزة الكمبيوتر والطابعات بالمخارج الجدارية داخل نفس الغرفة عبر كيابل توصيل مباشر (Patch Cord) للحفاظ على تنظيم الغرف وسهولة الصيانة.`,
    ];
    sections.push({
      id: 'sec-tia-compliance',
      title: '2. التقييم الفني والامتثال للمعايير الهندسية (TIA/EIA-568)',
      content: complianceLines.join('\n'),
      skillId: 'tia-compliance',
      updatedAtIso: nowIso,
      userEdited: false,
      isCustom: false,
    });
  }

  // 3. Fiber Backbone & Inter-Building / Intra-Rack Switch Connectivity
  if (activeSkills.has('fiber-backbone')) {
    const fiberCount = report.fiberExtensions.length;
    const sw2swCount = report.switchToSwitchLinks.length;
    const sameRackCount = additions.sameRackSwitchLinksCount;
    const crossSwCount = Math.max(0, sw2swCount - sameRackCount);
    const fiberLines = [
      fiberCount > 0
        ? `تم توثيق عدد (${fiberCount}) مسار ألياف بصرية بإجمالي طول (${formatDecimal(report.totalFiberMeters, 1)}) متراً لربط الكبائن والمباني والجهات التالية: ${report.fiberExtensions
            .slice(0, 5)
            .map((r) => `${r.sourceSiteName} → ${r.destinationEntityName} (${r.shortCode} • ${formatDecimal(r.totalMeters, 1)}م)`)
            .join('، ')}.`
        : `لا توجد حالياً تمديدات ألياف بصرية مرسومة بين المباني أو الصواعد؛ ويُوصى باعتماد ألياف أحادية النمط (SMF OS2) لأي ربط خارجي مستقبلي وألياف متعددة الأنماط (OM4) للصواعد الرأسية عالية السرعة.`,
      sw2swCount > 0
        ? `تم حصر عدد (${sw2swCount}) ارتباط مباشر بين سويتشات الشبكة (Switch-to-Switch) تشمل (${sameRackCount}) وصلة تغذية داخل نفس الكابينة (Intra-Rack Uplink/Stack) و(${crossSwCount}) وصلة ربط بين الأدوار والمباني، مع التوصية بتفعيل بروتوكول LACP وتكرار المسار للأدوار الحرجة.`
        : `يُوصى عند التوسّع بتوثيق مسارات ربط سويتش بسويتش (Uplink) داخل نفس الكابينة وبين الكابينة الرئيسية (MDF) والكبائن الفرعية (IDF) لضمان وضوح طوبولوجيا الشبكة.`,
    ];
    sections.push({
      id: 'sec-fiber-backbone',
      title: '3. تحليل العمود الفقري للألياف البصرية واتصال السويتشات',
      content: fiberLines.join('\n'),
      skillId: 'fiber-backbone',
      updatedAtIso: nowIso,
      userEdited: false,
      isCustom: false,
    });
  }

  // 4. Dynamic Architectural Additions & Building Accessories Section (auto-appears when present on floorplan)
  if (additions.hasArchitecturalHighlights) {
    const archLines: string[] = [
      `تم رصد وتوثيق الإضافات المعمارية والملحقات الإنشائية التالية تلقائياً من المخطط الهندسي المرسوم:`,
    ];
    if (additions.extensionsCount > 0) {
      const namesPreview =
        additions.extensionNames.length > 0
          ? ` (${additions.extensionNames.slice(0, 4).join('، ')})`
          : '';
      archLines.push(
        `• الأجزاء المستحدثة والملاحق (دور واحد): عدد (${additions.extensionsCount}) ملحق متصل بالمبنى الرئيسي${namesPreview} يضم (${additions.extensionRoomsCount}) غرفة/ممر مستقل عن الأدوار العليا.`
      );
    }
    if (additions.angledBuildingsCount > 0 || additions.angledRoomsCount > 0 || additions.boundaryOpeningsCount > 0 || additions.openWallRoomsCount > 0) {
      const geomParts: string[] = [];
      if (additions.angledBuildingsCount > 0) geomParts.push(`${additions.angledBuildingsCount} واجهة مبنى بزاوية`);
      if (additions.angledRoomsCount > 0) geomParts.push(`${additions.angledRoomsCount} غرفة بواجهة مائلة`);
      if (additions.boundaryOpeningsCount > 0) geomParts.push(`${additions.boundaryOpeningsCount} فتحة جدارية معدّلة`);
      if (additions.openWallRoomsCount > 0) geomParts.push(`${additions.openWallRoomsCount} غرفة بحدود مفتوحة`);
      archLines.push(`• التعديلات الهندسية للحدود والواجهات: ${geomParts.join(' • ')}.`);
    }
    if (additions.staircasesCount > 0 || additions.elevatorsCount > 0) {
      archLines.push(
        `• عناصر الحركة الرأسية (ممتدة تلقائياً بين الأدوار): (${additions.staircasesCount}) درج/سلم معماري و(${additions.elevatorsCount}) مصعد.`
      );
    }
    if (additions.gypsumPartitionsCount > 0 || additions.restroomsCount > 0 || additions.mepSafetyAccessoriesCount > 0) {
      const accParts: string[] = [];
      if (additions.gypsumPartitionsCount > 0) accParts.push(`${additions.gypsumPartitionsCount} فاصل جبسي`);
      if (additions.restroomsCount > 0) accParts.push(`${additions.restroomsCount} دورة مياه`);
      if (additions.mepSafetyAccessoriesCount > 0) accParts.push(`${additions.mepSafetyAccessoriesCount} ملحق كهرباء/سلامة/صاعد`);
      if (additions.multiDoorRoomsCount > 0) accParts.push(`${additions.multiDoorRoomsCount} غرفة متعددة الأبواب/المخارج`);
      archLines.push(`• الملحقات الداخلية والقواطع: ${accParts.join(' • ')}.`);
    }
    sections.push({
      id: 'sec-architecture-additions',
      title: `${sections.length + 1}. الإضافات المعمارية والملحقات الإنشائية بالمخطط`,
      content: archLines.join('\n'),
      skillId: 'exec-summary',
      updatedAtIso: nowIso,
      userEdited: false,
      isCustom: false,
    });
  }

  // 5. BOM & Procurement Readiness
  if (activeSkills.has('bom-audit')) {
    const bomLines = [
      `تم إعداد جدول الكميات (BOM) بناءً على القياسات الفعلية للمخططات الهندسية مع إضافة معامل أمان وارتخاء 15% لتفادي أي عجز أثناء التنفيذ الميداني:`,
      `• إجمالي الكوابل النحاسية المطلوبة: (${formatDecimal(bom.totalCopperMeters ?? 0, 1)}) متراً، ما يتطلب توريد عدد (${bom.cableRolls305m}) لفة قياسية (305م/لفة).`,
      `• إجمالي نقاط الوجه الجداري (Faceplates): (${bom.faceplatesCount}) لوح جداري بإجمالي (${bom.keystoneJacksCount}) مخرج Keystone RJ45، مع التوصية بلوحات توصيل (Patch Panels): (${bom.patchPanels24Total}) لوحة 24 منفذ و(${bom.patchPanels48Total}) لوحة 48 منفذ.`,
      `• تم إدراج المخططات الهندسية المرسومة وبيانات كل مخطط ضمن ملاحق هذا التقرير لتكون مرجعاً تعاقدياً وفنياً معتمداً للمقاول والجهة المشرفة.`,
    ];
    sections.push({
      id: 'sec-bom-audit',
      title: `${sections.length + 1}. ملخص حصر الكميات والمواد والتوصيات التنفيذية`,
      content: bomLines.join('\n'),
      skillId: 'bom-audit',
      updatedAtIso: nowIso,
      userEdited: false,
      isCustom: false,
    });
  }

  // 6. Network Discovery Insights (if scan data exists and relevant)
  if (
    ctx.latestNetworkScan &&
    ctx.latestNetworkScan.devices.length > 0 &&
    (config.includeNetworkScanTable || config.templateId === 'network_audit' || config.autoSyncWithEngineering !== false)
  ) {
    const scan = ctx.latestNetworkScan;
    const osCounts = new Map<string, number>();
    for (const d of scan.devices) {
      const k = d.osFamily && d.osFamily !== 'unknown' ? d.osFamily : 'أخرى';
      osCounts.set(k, (osCounts.get(k) ?? 0) + 1);
    }
    const osSummary = Array.from(osCounts.entries())
      .map(([k, v]) => `${k}: ${v}`)
      .join(' • ');
    sections.push({
      id: 'sec-network-scan',
      title: `${sections.length + 1}. خلاصة المسح الميداني للأجهزة المتصلة بالشبكة`,
      content: [
        `تم تنفيذ مسح ميداني على نطاق IP (${scan.subnetCidr}) عبر الواجهة (${scan.interfaceName})، وأسفر عن اكتشاف (${scan.devicesCount}) جهازاً متصلاً.`,
        `توزيع أنظمة التشغيل المكتشفة: ${osSummary || 'قيد التصنيف'}.`,
        `يُوصى باستكمال ربط كافة الأجهزة المكتشفة بمبانيها وغرفها ومكاتبها على المخطط الهندسي لضمان دقة سجل الأصول الشبكية.`,
      ].join('\n'),
      skillId: 'editorial-qa',
      updatedAtIso: nowIso,
      userEdited: false,
      isCustom: false,
    });
  }

  // Final: Formal Recommendations & Sign-off Conclusion
  sections.push({
    id: 'sec-conclusion',
    title: `${sections.length + 1}. التوصيات الختامية وخطة الاعتماد`,
    content: [
      `1. اعتماد المخططات الهندسية المرفقة وجدول الكميات كمرجع أساسي للتنفيذ أو التوريد.`,
      `2. اختبار جميع نقاط الشبكة بعد التنفيذ باستخدام جهاز Fluke Certifier وإرفاق شهادة الفحص لكل مخرج.`,
      `3. ترقيم وتسمية جميع الكوابل والمخارج ولوحات التوصيل وفق الترميز المعتمد في المخططات (${ctx.facility.siteCode || 'HQ'}-R1-P01).`,
      `4. مراجعة واعتماد النسخة النهائية بصيغة PDF بألوان الطباعة CMYK قبل الطباعة والتوزيع الرسمي.`,
    ].join('\n'),
    skillId: 'editorial-qa',
    updatedAtIso: nowIso,
    userEdited: false,
    isCustom: false,
  });

  return sections;
}

export interface SyncReportWithEngineeringResult {
  nextConfig: ReportWizardConfig;
  changed: boolean;
  addedFloorIds: string[];
  updatedAutoSectionsCount: number;
  preservedUserSectionsCount: number;
  fingerprint: string;
  changeSummaryAr: string;
}

/**
 * Synchronizes a Report Studio configuration dynamically with every addition or edit made on the
 * engineering floorplan while strictly preserving manually edited sections (`userEdited: true`)
 * and user-added custom sections (`isCustom: true` / `sec-custom-*`).
 */
export function syncReportConfigWithEngineering(
  config: ReportWizardConfig,
  ctx: ReportAgentProjectContext,
  options?: { forceAllSections?: boolean }
): SyncReportWithEngineeringResult {
  const forceAll = Boolean(options?.forceAllSections);
  const fingerprint = computeEngineeringReportFingerprint(ctx);
  const additions = extractEngineeringAdditionsSummary(ctx);
  const metrics = buildReportMetricsSnapshot(ctx);
  const allFloorIdSet = new Set(additions.allFloorIds);
  const prevKnownSet = new Set(
    Array.isArray(config.knownFloorIds) && config.knownFloorIds.length > 0
      ? config.knownFloorIds
      : config.selectedFloorIds
  );

  // Prune deleted floors and auto-include newly drawn floors added on the engineering plan
  const validExistingSelected = config.selectedFloorIds.filter((id) => allFloorIdSet.has(id));
  const newlyDrawnFloorIds = additions.drawnFloorIds.filter(
    (id) => !prevKnownSet.has(id) && !validExistingSelected.includes(id)
  );
  let nextSelectedFloorIds = [...validExistingSelected, ...newlyDrawnFloorIds];
  if (nextSelectedFloorIds.length === 0) {
    nextSelectedFloorIds =
      additions.drawnFloorIds.length > 0
        ? [...additions.drawnFloorIds]
        : additions.allFloorIds.slice(0, 1);
  }

  const preConfig: ReportWizardConfig = {
    ...config,
    organizationName:
      config.organizationName.trim() ||
      ctx.facility.organizationName ||
      'الإدارة الهندسية لتقنية المعلومات',
    reportTitle:
      config.reportTitle.trim() ||
      `التقرير الهندسي التنفيذي للشبكة والبنية التحتية — ${ctx.facility.facilityName || 'المنشأة'}`,
    selectedFloorIds: nextSelectedFloorIds,
    knownFloorIds: additions.allFloorIds,
  };

  const freshSections = generateReportDraftWithAgent(preConfig, ctx);
  const freshById = new Map(freshSections.map((s) => [s.id, s]));
  const existingSections = config.sections ?? [];
  const existingById = new Map(existingSections.map((s) => [s.id, s]));

  let updatedAutoSectionsCount = 0;
  let preservedUserSectionsCount = 0;

  let mergedSections: ReportDraftSection[];
  if (existingSections.length === 0 || forceAll) {
    // Preserve custom sections even on force refresh, placing them right before conclusion
    const customSections = existingSections.filter((s) => s.isCustom || s.id.startsWith('sec-custom-'));
    preservedUserSectionsCount = customSections.length;
    const conclusionIdx = freshSections.findIndex((s) => s.id === 'sec-conclusion');
    if (customSections.length > 0 && conclusionIdx >= 0) {
      mergedSections = [
        ...freshSections.slice(0, conclusionIdx),
        ...customSections,
        ...freshSections.slice(conclusionIdx),
      ];
    } else {
      mergedSections = [...freshSections, ...customSections];
    }
    updatedAutoSectionsCount = freshSections.length;
  } else {
    const customSections = existingSections.filter(
      (s) => s.isCustom || s.id.startsWith('sec-custom-') || s.id.startsWith('sec-risk-')
    );
    const orderedAutoSections: ReportDraftSection[] = [];

    for (const fresh of freshSections) {
      const prev = existingById.get(fresh.id);
      if (prev && prev.userEdited) {
        orderedAutoSections.push(prev);
        preservedUserSectionsCount += 1;
      } else {
        if (!prev || prev.content !== fresh.content || prev.title !== fresh.title) {
          updatedAutoSectionsCount += 1;
        }
        orderedAutoSections.push(
          prev && prev.content === fresh.content && prev.title === fresh.title
            ? { ...prev, userEdited: false, isCustom: false }
            : fresh
        );
      }
    }

    // Also preserve any manually edited legacy auto section that no longer applies conditionally
    for (const prev of existingSections) {
      if (
        prev.userEdited &&
        !prev.isCustom &&
        !prev.id.startsWith('sec-custom-') &&
        !prev.id.startsWith('sec-risk-') &&
        !freshById.has(prev.id)
      ) {
        orderedAutoSections.push(prev);
        preservedUserSectionsCount += 1;
      }
    }

    const conclusionIdx = orderedAutoSections.findIndex((s) => s.id === 'sec-conclusion');
    if (customSections.length > 0 && conclusionIdx >= 0) {
      mergedSections = [
        ...orderedAutoSections.slice(0, conclusionIdx),
        ...customSections,
        ...orderedAutoSections.slice(conclusionIdx),
      ];
    } else {
      mergedSections = [...orderedAutoSections, ...customSections];
    }
    preservedUserSectionsCount += customSections.length;
  }

  // Re-number auto sections cleanly without touching custom or user-edited titles
  let seqNum = 1;
  mergedSections = mergedSections.map((sec) => {
    const num = seqNum;
    seqNum += 1;
    if (sec.userEdited || sec.isCustom) return sec;
    const stripped = sec.title.replace(/^\d+\.\s*/, '');
    const renumbered = `${num}. ${stripped}`;
    return renumbered === sec.title ? sec : { ...sec, title: renumbered };
  });

  const sectionsChanged =
    mergedSections.length !== existingSections.length ||
    mergedSections.some(
      (s, idx) =>
        existingSections[idx]?.id !== s.id ||
        existingSections[idx]?.title !== s.title ||
        existingSections[idx]?.content !== s.content
    );
  const floorsChanged =
    nextSelectedFloorIds.length !== config.selectedFloorIds.length ||
    nextSelectedFloorIds.some((id, idx) => config.selectedFloorIds[idx] !== id);
  const fingerprintChanged = config.lastSyncedFingerprint !== fingerprint;
  const changed = sectionsChanged || floorsChanged || fingerprintChanged;

  const nowIso = new Date().toISOString();
  const nextConfig: ReportWizardConfig = {
    ...preConfig,
    sections: mergedSections,
    lastSyncedFingerprint: fingerprint,
    lastSyncedAtIso: changed ? nowIso : config.lastSyncedAtIso ?? nowIso,
  };

  const changeSummaryAr = `مزامنة فورية مع المخطط: ${metrics.buildingsCount} مبنى • ${metrics.drawnFloorsCount}/${metrics.floorsCount} أدوار • ${metrics.roomsCount} غرفة • ${metrics.networkPointsCount} نقطة • ${formatDecimal(metrics.copperMeters + metrics.fiberMeters, 1)}م كوابل${newlyDrawnFloorIds.length > 0 ? ` (+${newlyDrawnFloorIds.length} مخطط جديد)` : ''}`;

  return {
    nextConfig,
    changed,
    addedFloorIds: newlyDrawnFloorIds,
    updatedAutoSectionsCount,
    preservedUserSectionsCount,
    fingerprint,
    changeSummaryAr,
  };
}

/**
 * Internal Report Review & Audit Agent: evaluates the report across 4 professional pillars
 * (Identity & Cover, Engineering Accuracy, Blueprints Coverage, Editorial & CMYK Print Readiness),
 * returning a 0–100 score, actionable issues, and one-click auto-fix triggers.
 */
export function reviewReportWithAgent(
  config: ReportWizardConfig,
  ctx: ReportAgentProjectContext
): ReportReviewResult {
  const report = buildComprehensiveEntityReport({
    facility: ctx.facility,
    subFacilities: ctx.subFacilities,
    sites: ctx.sites,
  });
  const issues: ReportReviewIssue[] = [];

  // Pillar 1: Identity & Cover (25 pts)
  let identityScore = 25;
  if (!config.reportTitle.trim() || config.reportTitle.trim().length < 8) {
    identityScore -= 9;
    issues.push({
      id: 'id-title',
      severity: 'critical',
      pillar: 'identity',
      title: 'عنوان التقرير غير مكتمل أو قصير جداً',
      detail: 'يجب كتابة عنوان رسمي واضح يعكس الجهة ونطاق التقرير الهندسي.',
      autoFixAction: 'fill_identity',
    });
  }
  if (!config.organizationName.trim()) {
    identityScore -= 6;
    issues.push({
      id: 'id-org',
      severity: 'critical',
      pillar: 'identity',
      title: 'اسم الجهة / المؤسسة غير محدد',
      detail: 'يلزم تحديد اسم الجهة في بيانات الغلاف والترويسة العليا.',
      autoFixAction: 'fill_identity',
    });
  }
  if (!config.referenceNumber.trim() || !config.preparedBy.trim() || !config.approvedBy.trim()) {
    identityScore -= 5;
    issues.push({
      id: 'id-meta',
      severity: 'warning',
      pillar: 'identity',
      title: 'نقص في بيانات المرجع أو المُعدّ أو جهة الاعتماد',
      detail: 'توثيق الرقم المرجعي واسم المهندس وجهة الاعتماد يرفع موثوقية التقرير الرسمي.',
      autoFixAction: 'fill_identity',
    });
  }
  if (!config.logoDataUrl) {
    identityScore -= 5;
    issues.push({
      id: 'id-logo',
      severity: 'suggestion',
      pillar: 'identity',
      title: 'لم يتم رفع شعار الجهة بعد',
      detail: 'يُفضّل رفع شعار الجهة بدون خلفية (PNG / SVG بخلفية شفافة) في الخطوة 3 ليظهر بانسيابية على الغلاف والترويسة العلوية.',
    });
  }

  // Pillar 2: Engineering Accuracy & Content (25 pts)
  let engineeringScore = 25;
  if (config.includeExecutiveSections && config.sections.length === 0) {
    engineeringScore -= 12;
    issues.push({
      id: 'eng-no-draft',
      severity: 'critical',
      pillar: 'engineering',
      title: 'لا توجد نصوص تحليلية أو ملخص تنفيذي في التقرير',
      detail: 'اطلب من الوكيل الداخلي توليد مسودة التقرير المهنية المبنية على بيانات مشروعك الفعلية.',
      autoFixAction: 'generate_draft',
    });
  }
  if (report.overLimitCablesCount > 0) {
    const mentionsLimit = config.sections.some((s) => /90|تجاوز|ألياف/.test(s.content));
    if (!mentionsLimit) {
      engineeringScore -= 7;
      issues.push({
        id: 'eng-over90',
        severity: 'warning',
        pillar: 'engineering',
        title: `يوجد ${report.overLimitCablesCount} مسار نحاسي يتجاوز 90م غير مذكور في النص`,
        detail: 'معيار TIA/EIA-568 يتطلب الإشارة الصريحة لمسارات النحاس المتجاوزة للحد مع توصية المعالجة.',
        autoFixAction: 'add_risk_section',
      });
    }
  }
  if (report.overPoeSwitchesCount > 0) {
    const mentionsPoe = config.sections.some((s) => /poe|طاقة/i.test(s.content));
    if (!mentionsPoe) {
      engineeringScore -= 6;
      issues.push({
        id: 'eng-poe',
        severity: 'warning',
        pillar: 'engineering',
        title: `تجاوز ميزانية PoE على ${report.overPoeSwitchesCount} سويتش غير موثّق`,
        detail: 'أضف تنبيه ميزانية طاقة PoE والتوصية بتوزيع الأحمال قبل اعتماد التقرير.',
        autoFixAction: 'add_risk_section',
      });
    }
  }

  // Pillar 3: Drawn Blueprints & Data Coverage (25 pts)
  let blueprintsScore = 25;
  const drawnFloors = ctx.sites.filter((s) => hasFloorContent(s));
  if (drawnFloors.length > 0 && config.selectedFloorIds.length === 0) {
    blueprintsScore -= 14;
    issues.push({
      id: 'bp-none',
      severity: 'critical',
      pillar: 'blueprints',
      title: 'لم يتم إدراج أي مخطط مرسوم في التقرير',
      detail: `يحتوي المشروع على ${drawnFloors.length} مخطط مرسوم؛ يجب تضمينها مع بياناتها داخل التقرير.`,
      autoFixAction: 'include_blueprints',
    });
  } else if (!config.includeBlueprintDataCard) {
    blueprintsScore -= 6;
    issues.push({
      id: 'bp-datacard',
      severity: 'warning',
      pillar: 'blueprints',
      title: 'بطاقة بيانات ومؤشرات كل مخطط غير مفعّلة',
      detail: 'تفعيل بطاقة بيانات كل مخطط يوضح المساحة والغرف والنقاط والأمتار أسفل كل رسمة.',
      autoFixAction: 'include_blueprints',
    });
  }

  // Pillar 4: Editorial Quality & CMYK Print Readiness (25 pts)
  let editorialPrintScore = 25;
  if (config.colorProfile !== 'cmyk_fogra39') {
    editorialPrintScore -= 8;
    issues.push({
      id: 'pr-cmyk',
      severity: 'warning',
      pillar: 'editorial_print',
      title: 'ملف الألوان مضبوط على RGB بدلاً من CMYK للطباعة',
      detail: 'للإرسال للمطابع أو الطباعة الاحترافية، فعّل وضع ألوان الطباعة CMYK (FOGRA39 • TIL ≤ 300%).',
      autoFixAction: 'enable_cmyk',
    });
  }
  if (config.bodySizePt < 9 || config.bodySizePt > 13.5 || config.headingSizePt < config.bodySizePt + 2) {
    editorialPrintScore -= 6;
    issues.push({
      id: 'pr-typo',
      severity: 'warning',
      pillar: 'editorial_print',
      title: 'مقاسات الخطوط تحتاج موازنة للطباعة المقروءة',
      detail: 'يُوصى بمقاس محتوى بين 9.5–12pt ومقاس عناوين أكبر بدرجتين على الأقل من المحتوى.',
      autoFixAction: 'fix_typography',
    });
  }
  const allText = `${config.reportTitle} ${config.reportSubtitle} ${config.sections
    .map((s) => `${s.title} ${s.content}`)
    .join(' ')}`;
  if (/رنج|رينج/.test(allText)) {
    editorialPrintScore -= 6;
    issues.push({
      id: 'ed-term',
      severity: 'warning',
      pillar: 'editorial_print',
      title: 'وجود مصطلح غير رسمي («رنج») في نصوص التقرير',
      detail: 'استخدم المصطلح المهني المعتمد «نطاق IP» في كافة التقارير الرسمية.',
      autoFixAction: 'clean_terminology',
    });
  }
  if (!config.showPageNumbers) {
    editorialPrintScore -= 4;
    issues.push({
      id: 'ed-pagenum',
      severity: 'suggestion',
      pillar: 'editorial_print',
      title: 'ترقيم الصفحات معطّل',
      detail: 'يُوصى بتفعيل ترقيم الصفحات في الخطوة 4 لتسهيل المرجعية عند الطباعة.',
    });
  }

  identityScore = Math.max(0, identityScore);
  engineeringScore = Math.max(0, engineeringScore);
  blueprintsScore = Math.max(0, blueprintsScore);
  editorialPrintScore = Math.max(0, editorialPrintScore);
  const score = identityScore + engineeringScore + blueprintsScore + editorialPrintScore;
  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const readyForApproval = score >= 75 && criticalCount === 0;

  const summaryAr = readyForApproval
    ? `التقرير جاهز للاعتماد والطباعة الاحترافية (التقييم ${score}/100) مع استيفاء كافة الضوابط الأساسية.`
    : `حصل التقرير على تقييم ${score}/100 ويوجد (${criticalCount}) ملاحظة حرجة و(${issues.length - criticalCount}) توصية تحسين يُفضّل معالجتها قبل الاعتماد النهائي.`;

  return {
    score,
    pillarScores: {
      identity: identityScore,
      engineering: engineeringScore,
      blueprints: blueprintsScore,
      editorialPrint: editorialPrintScore,
    },
    summaryAr,
    issues,
    reviewedAtIso: new Date().toISOString(),
    readyForApproval,
  };
}

/**
 * Applies a one-click auto-fix recommended by the Internal Review Agent.
 */
export function applyAgentAutoFix(
  config: ReportWizardConfig,
  action: NonNullable<ReportReviewIssue['autoFixAction']>,
  ctx: ReportAgentProjectContext
): ReportWizardConfig {
  const today = new Date().toISOString().slice(0, 10);
  const refPrefix = (ctx.facility.siteCode || 'NP').toUpperCase();

  if (action === 'fill_identity') {
    return {
      ...config,
      reportTitle:
        config.reportTitle.trim().length >= 8
          ? config.reportTitle
          : `التقرير الهندسي التنفيذي للشبكة والبنية التحتية — ${ctx.facility.facilityName || 'المنشأة'}`,
      organizationName:
        config.organizationName.trim() ||
        ctx.facility.organizationName ||
        'الإدارة الهندسية لتقنية المعلومات',
      preparedBy:
        config.preparedBy.trim() || ctx.facility.contactEngineer || 'مهندس الشبكات والبنية التحتية',
      approvedBy: config.approvedBy.trim() || 'مدير إدارة تقنية المعلومات والشبكات',
      referenceNumber:
        config.referenceNumber.trim() || `${refPrefix}-REP-${today.replace(/-/g, '').slice(2)}`,
    };
  }
  if (action === 'fix_typography') {
    return {
      ...config,
      coverTitleSizePt: 25,
      headingSizePt: 16,
      subheadingSizePt: 12.5,
      bodySizePt: 10.5,
      lineHeight: 1.6,
    };
  }
  if (action === 'enable_cmyk') {
    return {
      ...config,
      colorProfile: 'cmyk_fogra39',
      includeCropMarksAndBleed: true,
    };
  }
  if (action === 'include_blueprints') {
    const drawnIds = ctx.sites.filter((s) => hasFloorContent(s)).map((s) => s.id);
    return {
      ...config,
      selectedFloorIds: drawnIds.length > 0 ? drawnIds : ctx.sites.slice(0, 1).map((s) => s.id),
      includeBlueprintDataCard: true,
    };
  }
  if (action === 'generate_draft') {
    return {
      ...config,
      includeExecutiveSections: true,
      sections: generateReportDraftWithAgent(config, ctx),
    };
  }
  if (action === 'clean_terminology') {
    const clean = (t: string) => t.replace(/رنجات|رينجات/g, 'نطاقات IP').replace(/رنج|رينج/g, 'نطاق IP');
    return {
      ...config,
      reportTitle: clean(config.reportTitle),
      reportSubtitle: clean(config.reportSubtitle),
      sections: config.sections.map((s) => ({
        ...s,
        title: clean(s.title),
        content: clean(s.content),
      })),
    };
  }
  if (action === 'add_risk_section') {
    const report = buildComprehensiveEntityReport({
    facility: ctx.facility,
    subFacilities: ctx.subFacilities,
    sites: ctx.sites,
  });
    const riskSection: ReportDraftSection = {
      id: `sec-risk-${Date.now()}`,
      title: 'تقييم المخاطر الهندسية وخطة المعالجة',
      content: [
        `• مسارات النحاس المتجاوزة لحد 90 متراً: (${report.overLimitCablesCount}) مسار — المعالجة المقترحة: تغذية عبر كابينة فرعية IDF أو استبدال المسار بالألياف البصرية.`,
        `• أحمال الطاقة PoE المتجاوزة: (${report.overPoeSwitchesCount}) سويتش — المعالجة المقترحة: توزيع نقاط الوصول اللاسلكية أو الترقية إلى سويتش بقدرة 740W PoE+.`,
        `• استمرارية التشغيل: اعتماد مسار ألياف احتياطي للربط بين المباني الرئيسية واختبار جميع المخارج قبل الاستلام النهائي.`,
      ].join('\n'),
      skillId: 'tia-compliance',
      updatedAtIso: new Date().toISOString(),
      isCustom: true,
    };
    const filtered = config.sections.filter((s) => !s.id.startsWith('sec-risk-'));
    return {
      ...config,
      includeExecutiveSections: true,
      sections: [...filtered, riskSection],
    };
  }
  return config;
}

/**
 * Interactive Internal Agent Command Processor: handles natural Arabic commands from the user
 * inside the Report Studio to draft, shorten, audit, add risk/fiber sections, enforce CMYK,
 * or prepare the report for final approval.
 */
export function handleInternalAgentCommand(
  commandText: string,
  config: ReportWizardConfig,
  ctx: ReportAgentProjectContext
): {
  nextConfig: ReportWizardConfig;
  review: ReportReviewResult;
  replyText: string;
  messages: ReportAgentMessage[];
} {
  const cmd = commandText.trim();
  const lower = cmd.toLowerCase();
  let nextConfig = { ...config };
  let replyText = '';

  if (/مسودة|اكتب|أنشئ|انشئ|توليد|صياغة/.test(lower)) {
    const sections = generateReportDraftWithAgent(nextConfig, ctx);
    nextConfig = { ...nextConfig, includeExecutiveSections: true, sections, approvalStatus: 'in_review' };
    replyText = `تمت صياغة مسودة تقرير احترافية مكونة من (${sections.length}) أقسام بالاعتماد على بيانات مشروعك الفعلية والمهارات المفعّلة. يمكنك تعديل أي فقرة مباشرة أو طلب المراجعة قبل الاعتماد.`;
  } else if (/اختصر|مختصر|موجز|قيادي/.test(lower)) {
    const baseSections =
      nextConfig.sections.length > 0 ? nextConfig.sections : generateReportDraftWithAgent(nextConfig, ctx);
    nextConfig = {
      ...nextConfig,
      sections: baseSections.map((sec) => {
        const lines = sec.content.split(/\n+/).filter(Boolean);
        return {
          ...sec,
          content: lines.slice(0, 2).join('\n'),
          updatedAtIso: new Date().toISOString(),
        };
      }),
    };
    replyText = 'تم اختصار فقرات التقرير بأسلوب تنفيذي موجز ومباشر مناسب لعرض القيادة العليا.';
  } else if (/مخاطر|امتثال|90|poe/.test(lower)) {
    nextConfig = applyAgentAutoFix(nextConfig, 'add_risk_section', ctx);
    replyText = 'تمت إضافة قسم «تقييم المخاطر الهندسية وخطة المعالجة» بناءً على فحص أطوال الكوابل وحمل طاقة PoE في مخططاتك.';
  } else if (/cmyk|طباعة|الوان|ألوان|قص/.test(lower)) {
    nextConfig = applyAgentAutoFix(nextConfig, 'enable_cmyk', ctx);
    replyText = 'تم ضبط التقرير على نظام ألوان الطباعة الاحترافي CMYK (FOGRA39 • TIL ≤ 300%) وتفعيل علامات القص والهوامش (3mm Bleed).';
  } else if (/مخطط|مخططات/.test(lower)) {
    nextConfig = applyAgentAutoFix(nextConfig, 'include_blueprints', ctx);
    replyText = `تم تضمين كافة المخططات المرسومة (${nextConfig.selectedFloorIds.length} مخطط) وتفعيل بطاقة بيانات ومؤشرات كل مخطط داخل التقرير.`;
  } else if (/اصلح|أصلح|إصلاح|اصلاح|حسن|حسّن/.test(lower)) {
    let fixed = nextConfig;
    const pre = reviewReportWithAgent(fixed, ctx);
    let count = 0;
    for (const issue of pre.issues) {
      if (issue.autoFixAction) {
        fixed = applyAgentAutoFix(fixed, issue.autoFixAction, ctx);
        count += 1;
      }
    }
    nextConfig = { ...fixed, approvalStatus: 'in_review' };
    replyText =
      count > 0
        ? `تم تنفيذ (${count}) إصلاحات تلقائية شملت الهوية والخطوط والمخططات ومعايير الطباعة CMYK. راجع التقييم الجديد أدناه للاعتماد.`
        : 'التقرير مستوفٍ حالياً ولا توجد عناصر تحتاج إصلاحاً تلقائياً.';
  } else if (/اعتمد|اعتماد|موافق/.test(lower)) {
    const check = reviewReportWithAgent(nextConfig, ctx);
    if (check.readyForApproval) {
      nextConfig = {
        ...nextConfig,
        approvalStatus: 'approved',
        approvedAtIso: new Date().toISOString(),
      };
      replyText = `تم اعتماد التقرير رسمياً للطباعة النهائية (التقييم ${check.score}/100) وأُضيف ختم الاعتماد على صفحة الغلاف. يمكنك الآن التصدير بصيغة PDF CMYK.`;
    } else {
      nextConfig = { ...nextConfig, approvalStatus: 'changes_requested' };
      replyText = `تعذر الاعتماد التلقائي لوجود ملاحظات حرجة (التقييم ${check.score}/100). اضغط «إصلاح تلقائي شامل» أو عالج الملاحظات الحرجة أولاً.`;
    }
  } else {
    // Default: perform thorough review & give structured coaching
    const reviewNow = reviewReportWithAgent(nextConfig, ctx);
    nextConfig = { ...nextConfig, approvalStatus: nextConfig.approvalStatus === 'draft' ? 'in_review' : nextConfig.approvalStatus };
    replyText = `أنهيت مراجعة التقرير بالكامل: التقييم الحالي (${reviewNow.score}/100). ${reviewNow.summaryAr} يمكنك كتابة: «اكتب المسودة»، «أصلح الملاحظات»، «اختصر للقيادة»، «أضف قسم المخاطر»، أو «اعتمد التقرير».`;
  }

  const review = reviewReportWithAgent(nextConfig, ctx);
  const nowIso = new Date().toISOString();
  const messages: ReportAgentMessage[] = [
    { id: `u-${Date.now()}`, role: 'user', text: cmd, timestampIso: nowIso },
    { id: `a-${Date.now() + 1}`, role: 'agent', text: replyText, timestampIso: nowIso },
  ];

  return { nextConfig, review, replyText, messages };
}
