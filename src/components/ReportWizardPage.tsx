import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  Hash,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Map as MapIcon,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Type as TypeIcon,
  Upload,
  Wand2,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { reportsApi } from '../services/api';
import {
  ExportedReportArchiveEntry,
  ReportAgentMessage,
  ReportCoverStyleId,
  ReportFontFamilyId,
  ReportPageNumberFormat,
  ReportPageNumberPosition,
  ReportTableStyleId,
  ReportWizardConfig,
} from '../types/network';
import {
  exportProfessionalReportPdf,
  formatReportPageNumber,
  hexToCmyk,
  renderWizardPreviewToCanvas,
  REPORT_COLOR_THEMES,
} from '../utils/cmykReportPdf';
import {
  applyAgentAutoFix,
  buildReportMetricsSnapshot,
  computeEngineeringReportFingerprint,
  createDefaultReportWizardConfig,
  extractEngineeringAdditionsSummary,
  generateReportDraftWithAgent,
  handleInternalAgentCommand,
  PROFESSIONAL_REPORT_SKILLS,
  REPORT_TEMPLATES,
  reviewReportWithAgent,
  syncReportConfigWithEngineering,
} from '../utils/reportAgent';
import { buildComprehensiveEntityReport } from '../utils/entityReport';
import { generateBomReport } from '../utils/bomCalculator';
import { ensureTransparentLogoDataUrl } from '../utils/logoTransparency';
import { sortFloorsArchitecturally } from '../utils/floorOrder';
import { formatDecimal, roundDecimal } from '../utils/numberFormat';
import { hasFloorContent } from '../utils/projectExport';
import { getRoomAreaSqMeters } from '../utils/roomLayout';

const WIZARD_STEPS = [
  { id: 1, title: 'القالب والاتجاه', short: 'القالب', icon: LayoutTemplate },
  { id: 2, title: 'الغلاف والألوان', short: 'الغلاف', icon: Palette },
  { id: 3, title: 'الشعار والعنوان', short: 'الشعار', icon: ImageIcon },
  { id: 4, title: 'ترقيم الصفحات', short: 'الترقيم', icon: Hash },
  { id: 5, title: 'الخط والمقاسات', short: 'الخطوط', icon: TypeIcon },
  { id: 6, title: 'المعاينة والمخططات', short: 'المعاينة', icon: Eye },
  { id: 7, title: 'الجداول والتصدير CMYK', short: 'الجداول وCMYK', icon: Table2 },
] as const;

const COVER_STYLE_OPTIONS: Array<{
  id: ReportCoverStyleId;
  nameAr: string;
  descAr: string;
}> = [
  {
    id: 'executive_band',
    nameAr: 'المعماري الرسمي (شريط جانبي)',
    descAr: 'عمود جانبي بارز بهوية الجهة وشبكة بيانات تنفيذية متوازنة.',
  },
  {
    id: 'dark_blueprint',
    nameAr: 'الهندسي الداكن (Blueprint)',
    descAr: 'خلفية كحلية هندسية مع إطار تقني فاخر ومؤشرات المشروع.',
  },
  {
    id: 'ministerial_frame',
    nameAr: 'الكلاسيكي الوزاري (إطار مزدوج)',
    descAr: 'إطار رسمي مزدوج وتوسيط فخم للعنوان والشعار للجهات الحكومية.',
  },
  {
    id: 'modern_split',
    nameAr: 'العصري المتدرج (تقسيم مائل)',
    descAr: 'ترويسة علوية مائلة عصرية مع إبراز الإحصائيات على الغلاف.',
  },
  {
    id: 'minimal_print',
    nameAr: 'المينيمال للطباعة الاقتصادية',
    descAr: 'خلفية بيضاء نظيفة بأقل استهلاك حبر CMYK وخطوط فواصل حادة.',
  },
];

const FONT_OPTIONS: Array<{
  id: ReportFontFamilyId;
  nameAr: string;
  sampleAr: string;
  styleTag: string;
}> = [
  { id: 'IBM Plex Sans Arabic', nameAr: 'IBM Plex Sans Arabic', sampleAr: 'التقرير الهندسي التنفيذي للشبكات 123', styleTag: 'مؤسسي دقيق' },
  { id: 'Cairo', nameAr: 'خط القاهرة (Cairo)', sampleAr: 'التقرير الهندسي التنفيذي للشبكات 123', styleTag: 'عصري واضح' },
  { id: 'Tajawal', nameAr: 'خط تجوال (Tajawal)', sampleAr: 'التقرير الهندسي التنفيذي للشبكات 123', styleTag: 'هندسي نظيف' },
  { id: 'Almarai', nameAr: 'خط المراعي (Almarai)', sampleAr: 'التقرير الهندسي التنفيذي للشبكات 123', styleTag: 'تقارير إدارية' },
  { id: 'Amiri', nameAr: 'خط أميري (Amiri)', sampleAr: 'التقرير الهندسي التنفيذي للشبكات 123', styleTag: 'رسمي كلاسيكي' },
  { id: 'Noto Kufi Arabic', nameAr: 'الكوفي العربي (Noto Kufi)', sampleAr: 'التقرير الهندسي التنفيذي للشبكات 123', styleTag: 'عناوين معمارية' },
];

const TABLE_STYLE_OPTIONS: Array<{
  id: ReportTableStyleId;
  nameAr: string;
  descAr: string;
}> = [
  { id: 'executive_striped', nameAr: 'تنفيذي بصفوف متناوبة', descAr: 'ترويسة ملونة وصفوف مخططة مريحة للقراءة.' },
  { id: 'bordered_grid', nameAr: 'شبكي هندسي كامل الحدود', descAr: 'حدود كاملة لكل خلية لمراجعة الأرقام والكميات.' },
  { id: 'minimal_lines', nameAr: 'أفقي نظيف بخطوط رفيعة', descAr: 'مظهر تحريري راقٍ وخفيف الحبر للطباعة.' },
  { id: 'modern_cards', nameAr: 'صفوف بطاقية عصرية', descAr: 'حواف دائرية وفواصل ناعمة بين الصفوف.' },
  { id: 'dense_audit', nameAr: 'مكثف لجداول الكميات والتدقيق', descAr: 'صفوف مضغوطة تستوعب أكبر عدد بنود بالصفحة.' },
];

const PAGE_NUMBER_POSITIONS: Array<{
  id: ReportPageNumberPosition;
  labelAr: string;
}> = [
  { id: 'top-right', labelAr: 'أعلى اليمين' },
  { id: 'top-center', labelAr: 'أعلى الوسط' },
  { id: 'top-left', labelAr: 'أعلى اليسار' },
  { id: 'bottom-right', labelAr: 'أسفل اليمين' },
  { id: 'bottom-center', labelAr: 'أسفل الوسط' },
  { id: 'bottom-left', labelAr: 'أسفل اليسار' },
];

const PAGE_NUMBER_FORMATS: Array<{
  id: ReportPageNumberFormat;
  labelAr: string;
}> = [
  { id: 'arabic_slash', labelAr: 'أرقام عربية (٢ / ١٢)' },
  { id: 'latin_slash', labelAr: 'أرقام إنجليزية (2 / 12)' },
  { id: 'arabic_word', labelAr: 'نص كامل (صفحة ٢ من ١٢)' },
  { id: 'number_only', labelAr: 'رقم فقط (٢)' },
];

function getStorageKey(entityId: string | null, siteCode: string) {
  return `netplan-report-wizard-v1:${entityId || siteCode || 'default'}`;
}

function getArchiveStorageKey(entityId: string | null, siteCode: string) {
  return `netplan-report-archive-v1:${entityId || siteCode || 'default'}`;
}

function readLocalArchive(storageKey: string): ExportedReportArchiveEntry[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExportedReportArchiveEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalArchive(storageKey: string, entries: ExportedReportArchiveEntry[]) {
  const capped = entries.slice(0, 40);
  try {
    localStorage.setItem(storageKey, JSON.stringify(capped));
  } catch {
    // Retry without embedded large base64 logos if localStorage quota is tight
    try {
      const compact = capped.map((item) => ({
        ...item,
        configSnapshot: {
          ...item.configSnapshot,
          logoDataUrl:
            item.configSnapshot?.logoDataUrl && item.configSnapshot.logoDataUrl.length > 120_000
              ? null
              : item.configSnapshot?.logoDataUrl ?? null,
        },
      }));
      localStorage.setItem(storageKey, JSON.stringify(compact));
    } catch {
      // Ignore storage quota failure gracefully
    }
  }
}

function mergeArchiveLists(
  primary: ExportedReportArchiveEntry[],
  secondary: ExportedReportArchiveEntry[]
): ExportedReportArchiveEntry[] {
  const map = new Map<string, ExportedReportArchiveEntry>();
  for (const item of secondary) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of primary) {
    if (item?.id) map.set(item.id, item);
  }
  return Array.from(map.values()).sort((a, b) =>
    String(b.exportedAt || '').localeCompare(String(a.exportedAt || ''))
  );
}

function formatArchiveDateTimeAr(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('ar-SA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const ReportWizardPage: React.FC = () => {
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const activeEntityId = usePlannerStore((s) => s.activeEntityId);
  const layers = usePlannerStore((s) => s.layers);
  const latestNetworkScan = usePlannerStore((s) => s.latestNetworkScan);
  const currentUser = usePlannerStore((s) => s.currentUser);

  const storageKey = getStorageKey(activeEntityId, facility.siteCode);
  const archiveStorageKey = getArchiveStorageKey(activeEntityId, facility.siteCode);
  const [studioView, setStudioView] = useState<'wizard' | 'archive'>('wizard');
  const [step, setStep] = useState<number>(1);
  const [previewMode, setPreviewMode] = useState<'cover' | 'content' | 'blueprint'>('cover');
  const [agentTab, setAgentTab] = useState<'review' | 'draft' | 'skills' | 'archive'>('review');
  const [agentInput, setAgentInput] = useState<string>('');
  const [agentMessages, setAgentMessages] = useState<ReportAgentMessage[]>([
    {
      id: 'welcome-agent',
      role: 'agent',
      text: 'مرحباً بك! أنا الوكيل الداخلي لكتابة ومراجعة التقارير المهنية. أتابع التعديلات والإضافات على مخططك الهندسي تلقائياً لتحديث التقرير والمخططات، وأؤرشف كل تقرير مُصدّر في المحفوظات للرجوع إليه أو إعادة تصديره لاحقاً.',
      timestampIso: new Date().toISOString(),
    },
  ]);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ pct: number; status: string } | null>(null);
  const [exportNotice, setExportNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
    showArchiveLink?: boolean;
  } | null>(null);
  const [syncStatusNote, setSyncStatusNote] = useState<string | null>(null);

  // Exported Reports Archive State (محفوظات التقارير المُصدّرة)
  const [archiveEntries, setArchiveEntries] = useState<ExportedReportArchiveEntry[]>(() =>
    readLocalArchive(archiveStorageKey)
  );
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'cmyk' | 'rgb' | 'approved'>('all');
  const [archiveScope, setArchiveScope] = useState<'entity' | 'all'>('entity');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const rawLogoSourceRef = useRef<string | null>(null);
  const [logoStatusNote, setLogoStatusNote] = useState<string | null>(null);
  const loadedStorageKeyRef = useRef<string>(storageKey);

  const loadConfigForKey = useCallback(
    (key: string): ReportWizardConfig => {
      const base = createDefaultReportWizardConfig(facility, sites);
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<ReportWizardConfig>;
          return {
            ...base,
            ...parsed,
            autoSyncWithEngineering: parsed.autoSyncWithEngineering !== false,
            selectedFloorIds:
              Array.isArray(parsed.selectedFloorIds) &&
              parsed.selectedFloorIds.some((id) => sites.some((s) => s.id === id))
                ? parsed.selectedFloorIds.filter((id) => sites.some((s) => s.id === id))
                : base.selectedFloorIds,
          };
        }
      } catch {
        // Ignore storage error
      }
      return base;
    },
    [facility, sites]
  );

  const [config, setConfig] = useState<ReportWizardConfig>(() => loadConfigForKey(storageKey));

  const projectCtx = useMemo(
    () => ({ facility, subFacilities, sites, latestNetworkScan }),
    [facility, subFacilities, sites, latestNetworkScan]
  );

  const liveFingerprint = useMemo(
    () => computeEngineeringReportFingerprint(projectCtx),
    [projectCtx]
  );

  const liveMetrics = useMemo(() => buildReportMetricsSnapshot(projectCtx), [projectCtx]);
  const liveAdditions = useMemo(
    () => extractEngineeringAdditionsSummary(projectCtx),
    [projectCtx]
  );

  // Reload saved studio config whenever active entity switches
  useEffect(() => {
    if (loadedStorageKeyRef.current !== storageKey) {
      loadedStorageKeyRef.current = storageKey;
      const loaded = loadConfigForKey(storageKey);
      if (loaded.autoSyncWithEngineering !== false) {
        const synced = syncReportConfigWithEngineering(loaded, projectCtx);
        setConfig(synced.nextConfig);
        setSyncStatusNote(synced.changeSummaryAr);
      } else {
        setConfig(loaded);
      }
    }
  }, [storageKey, loadConfigForKey, projectCtx]);

  // Live Dynamic Sync: automatically update Report Studio whenever ANY addition or edit happens on the engineering floorplan
  useEffect(() => {
    if (config.autoSyncWithEngineering === false) return;
    let didUpdateSummary: string | null = null;
    setConfig((prev) => {
      if (prev.autoSyncWithEngineering === false) return prev;
      const res = syncReportConfigWithEngineering(prev, projectCtx);
      if (!res.changed) return prev;
      didUpdateSummary = res.changeSummaryAr;
      return res.nextConfig;
    });
    if (didUpdateSummary) {
      setSyncStatusNote(didUpdateSummary);
    }
  }, [liveFingerprint, config.autoSyncWithEngineering, projectCtx]);

  // Persist wizard config safely per entity
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(config));
    } catch {
      // Ignore quota exceeded (e.g. very large logo)
    }
  }, [config, storageKey]);

  // Load Exported Reports Archive from SQLite API + localStorage fallback
  const refreshArchiveEntries = useCallback(async () => {
    const localList = readLocalArchive(archiveStorageKey);
    setArchiveEntries(localList);
    if (!currentUser) return;
    setArchiveLoading(true);
    try {
      const targetEntity = archiveScope === 'entity' ? activeEntityId : null;
      const { entries } = await reportsApi.listArchive(targetEntity);
      const merged =
        archiveScope === 'entity' ? mergeArchiveLists(entries, localList) : entries;
      setArchiveEntries(merged);
      if (archiveScope === 'entity') {
        writeLocalArchive(archiveStorageKey, merged);
      }
    } catch {
      // Offline/local fallback remains active
    } finally {
      setArchiveLoading(false);
    }
  }, [archiveStorageKey, archiveScope, activeEntityId, currentUser]);

  useEffect(() => {
    void refreshArchiveEntries();
  }, [refreshArchiveEntries]);

  const entityReport = useMemo(
    () => buildComprehensiveEntityReport({ entityId: activeEntityId, facility, subFacilities, sites }),
    [activeEntityId, facility, subFacilities, sites]
  );

  const review = useMemo(() => reviewReportWithAgent(config, projectCtx), [config, projectCtx]);

  const sortedFloors = useMemo(() => sortFloorsArchitecturally(sites), [sites]);

  // Live Canvas Preview Renderer (renders in Step 6 AND side mini preview)
  useEffect(() => {
    if (studioView !== 'wizard') return;
    let cancelled = false;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const renderMode =
      step === 6
        ? previewMode
        : step <= 3
        ? 'cover'
        : step === 7
        ? 'content'
        : 'content';
    void renderWizardPreviewToCanvas(canvas, renderMode, {
      config,
      facility,
      subFacilities,
      sites,
      activeSiteId,
      layers,
      latestNetworkScan,
    }).catch(() => {
      if (!cancelled) {
        // Ignore preview error in headless env
      }
    });
    return () => {
      cancelled = true;
    };
  }, [config, facility, subFacilities, sites, activeSiteId, layers, latestNetworkScan, step, previewMode, studioView]);

  const patchConfig = (patch: Partial<ReportWizardConfig>) => {
    setConfig((prev) => ({
      ...prev,
      ...patch,
      // Reset approval back to in_review if user meaningfully modifies after approval (unless explicitly changing approvalStatus)
      ...(patch.approvalStatus === undefined && prev.approvalStatus === 'approved'
        ? { approvalStatus: 'in_review' }
        : {}),
    }));
  };

  const handleSelectTemplate = (templateId: ReportWizardConfig['templateId']) => {
    const tpl = REPORT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const nextCfg: ReportWizardConfig = {
      ...config,
      templateId: tpl.id,
      orientation: tpl.recommendedOrientation,
      coverStyle: tpl.recommendedCoverStyle,
      colorTheme: tpl.recommendedColorTheme,
      tableStyle: tpl.recommendedTableStyle,
      activeSkillIds: [...tpl.defaultSkills],
      ...tpl.sectionsVisibility,
      approvalStatus: 'draft',
    };
    const nextSections = generateReportDraftWithAgent(nextCfg, projectCtx);
    setConfig({ ...nextCfg, sections: nextSections });
  };

  const processAndApplyLogo = async (
    sourceDataUrl: string,
    opts?: { tolerance?: number; stripAnyCornerColor?: boolean }
  ) => {
    const tolerance = opts?.tolerance ?? config.logoBgTolerance ?? 38;
    const stripAnyCornerColor = opts?.stripAnyCornerColor ?? Boolean(config.logoStripAnyCornerColor);
    const processed = await ensureTransparentLogoDataUrl(sourceDataUrl, {
      removeSolidBackground: true,
      tolerance,
      stripAnyCornerColor,
      trimTransparentPadding: true,
    });
    patchConfig({
      logoDataUrl: processed.dataUrl,
      logoTransparentBg: true,
      logoBgTolerance: tolerance,
      logoStripAnyCornerColor: stripAnyCornerColor,
    });
    if (processed.alreadyTransparent) {
      setLogoStatusNote('شعار بخلفية شفافة أصلية — سيُدرج في الغلاف والترويسة بدون خلفية.');
    } else if (processed.modified) {
      setLogoStatusNote('تم تفريغ خلفية الشعار تلقائياً وتحويله إلى PNG بخلفية شفافة بدون إطار.');
    } else {
      setLogoStatusNote('تم اعتماد الشعار بدون إطار خلفية — يمكنك تفعيل تفريغ لون الحواف عند الحاجة.');
    }
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const raw = reader.result;
        rawLogoSourceRef.current = raw;
        void processAndApplyLogo(raw);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRegenerateDraft = () => {
    const synced = syncReportConfigWithEngineering(config, projectCtx, { forceAllSections: true });
    setConfig({
      ...synced.nextConfig,
      includeExecutiveSections: true,
      autoSyncWithEngineering: true,
      approvalStatus: 'in_review',
    });
    setSyncStatusNote(synced.changeSummaryAr);
    setAgentMessages((prev) => [
      ...prev,
      {
        id: `a-gen-${Date.now()}`,
        role: 'agent',
        text: `تمت إعادة مزامنة وصياغة (${synced.nextConfig.sections.length}) أقسام احترافية محدّثة بأحدث إضافات وتعديلات المخطط الهندسي.`,
        timestampIso: new Date().toISOString(),
      },
    ]);
  };

  const handleSyncNowFromEngineering = (forceAll = false) => {
    const synced = syncReportConfigWithEngineering(config, projectCtx, {
      forceAllSections: forceAll,
    });
    setConfig({
      ...synced.nextConfig,
      autoSyncWithEngineering: true,
    });
    setSyncStatusNote(synced.changeSummaryAr);
    setExportNotice({
      kind: 'ok',
      text: `${synced.changeSummaryAr}${
        synced.preservedUserSectionsCount > 0
          ? ` • مع الحفاظ على (${synced.preservedUserSectionsCount}) قسم معدّل/مخصص`
          : ''
      }`,
    });
  };

  const handleRestoreAutoSection = (sectionId: string) => {
    const fresh = generateReportDraftWithAgent(config, projectCtx).find((s) => s.id === sectionId);
    if (!fresh) return;
    patchConfig({
      sections: config.sections.map((s) =>
        s.id === sectionId ? { ...fresh, userEdited: false, isCustom: false } : s
      ),
    });
  };

  const persistExportedReportEntry = async (
    entryDraft: ExportedReportArchiveEntry
  ): Promise<ExportedReportArchiveEntry> => {
    setArchiveEntries((prev) => {
      const next = mergeArchiveLists([entryDraft], prev);
      writeLocalArchive(archiveStorageKey, next);
      return next;
    });
    if (currentUser) {
      try {
        const { entry } = await reportsApi.saveArchive(entryDraft);
        setArchiveEntries((prev) => {
          const next = mergeArchiveLists([entry], prev.filter((item) => item.id !== entryDraft.id));
          writeLocalArchive(archiveStorageKey, next);
          return next;
        });
        return entry;
      } catch {
        // Already saved cleanly in localStorage fallback
      }
    }
    return entryDraft;
  };

  const handleDeleteArchivedReport = async (entryId: string) => {
    setArchiveEntries((prev) => {
      const next = prev.filter((item) => item.id !== entryId);
      writeLocalArchive(archiveStorageKey, next);
      return next;
    });
    if (currentUser) {
      try {
        await reportsApi.deleteArchive(entryId);
      } catch {
        // Ignore if only stored locally
      }
    }
  };

  const handleOpenArchivedReport = (entry: ExportedReportArchiveEntry, syncToLivePlan: boolean) => {
    const baseCfg = createDefaultReportWizardConfig(facility, sites);
    const restored: ReportWizardConfig = {
      ...baseCfg,
      ...(entry.configSnapshot || {}),
      autoSyncWithEngineering: syncToLivePlan,
    };
    if (syncToLivePlan) {
      const synced = syncReportConfigWithEngineering(restored, projectCtx);
      setConfig(synced.nextConfig);
      setSyncStatusNote(synced.changeSummaryAr);
      setExportNotice({
        kind: 'ok',
        text: `تم فتح التقرير المؤرشف «${entry.reportTitle}» وتحديث كافة أرقامه ومخططاته تلقائياً من المخطط الهندسي الحالي.`,
      });
    } else {
      setConfig(restored);
      setExportNotice({
        kind: 'ok',
        text: `تم فتح النسخة المؤرشفة «${entry.reportTitle}» كما صُدّرت سابقاً (المزامنة التلقائية متوقفة مؤقتاً لحماية النسخة المؤرشفة — يمكنك تفعيلها بأي وقت).`,
      });
    }
    setStudioView('wizard');
    setStep(6);
  };

  const handleRunAgentCommand = (cmdOverride?: string) => {
    const text = (cmdOverride ?? agentInput).trim();
    if (!text) return;
    const res = handleInternalAgentCommand(text, config, projectCtx);
    setConfig(res.nextConfig);
    setAgentMessages((prev) => [...prev, ...res.messages].slice(-20));
    if (!cmdOverride) setAgentInput('');
  };

  const handleAutoFixSingle = (
    action: NonNullable<ReturnType<typeof reviewReportWithAgent>['issues'][number]['autoFixAction']>
  ) => {
    const fixed = applyAgentAutoFix(config, action, projectCtx);
    setConfig(fixed);
  };

  const handleAutoFixAll = () => {
    let fixed = config;
    for (const issue of review.issues) {
      if (issue.autoFixAction) {
        fixed = applyAgentAutoFix(fixed, issue.autoFixAction, projectCtx);
      }
    }
    setConfig({ ...fixed, approvalStatus: 'in_review' });
    setAgentMessages((prev) => [
      ...prev,
      {
        id: `a-fixall-${Date.now()}`,
        role: 'agent',
        text: 'تم تنفيذ جميع الإصلاحات التلقائية الموصى بها لتحسين جاهزية التقرير للاعتماد والطباعة CMYK.',
        timestampIso: new Date().toISOString(),
      },
    ]);
  };

  const handleApproveReport = () => {
    setConfig((prev) => ({
      ...prev,
      approvalStatus: 'approved',
      approvedAtIso: new Date().toISOString(),
    }));
    setAgentMessages((prev) => [
      ...prev,
      {
        id: `a-appr-${Date.now()}`,
        role: 'agent',
        text: `تم اعتماد التقرير رسمياً للطباعة النهائية (التقييم ${review.score}/100) وإضافة ختم الاعتماد على الغلاف.`,
        timestampIso: new Date().toISOString(),
      },
    ]);
  };

  const handleDownloadSkillMarkdown = () => {
    const lines = [
      '# مهارات كتابة التقارير المهنية المخصصة (NetPlan Custom Skills)',
      '',
      ...PROFESSIONAL_REPORT_SKILLS.filter((sk) => config.activeSkillIds.includes(sk.id)).flatMap(
        (sk) => [
          `## ${sk.nameAr} (${sk.badge})`,
          sk.descriptionAr,
          ...sk.rulesAr.map((r) => `- ${r}`),
          '',
        ]
      ),
      ...(config.customSkillInstructions.trim()
        ? ['## توجيهات مخصصة إضافية', config.customSkillInstructions.trim(), '']
        : []),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'professional-report-skills.SKILL.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async (
    configOverride?: ReportWizardConfig,
    sourceLabelAr?: string
  ) => {
    const targetConfig = configOverride ?? config;
    setExporting(true);
    setExportNotice(null);
    setExportProgress({ pct: 5, status: 'جاري تهيئة التقرير...' });
    try {
      const res = await exportProfessionalReportPdf(
        {
          config: targetConfig,
          facility,
          subFacilities,
          sites,
          activeSiteId,
          layers,
          latestNetworkScan,
        },
        (pct, status) => setExportProgress({ pct, status })
      );

      const exportReview = reviewReportWithAgent(targetConfig, projectCtx);
      const archivedEntry: ExportedReportArchiveEntry = {
        id: `rep-arch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        entityId: activeEntityId || null,
        reportTitle: targetConfig.reportTitle || facility.facilityName || 'تقرير هندسي',
        reportSubtitle: targetConfig.reportSubtitle || '',
        organizationName: targetConfig.organizationName || facility.organizationName || '',
        facilityName: facility.facilityName || '',
        siteCode: facility.siteCode || '',
        referenceNumber: targetConfig.referenceNumber || '',
        templateId: targetConfig.templateId,
        orientation: targetConfig.orientation,
        pageSize: targetConfig.pageSize,
        colorProfile: targetConfig.colorProfile,
        colorSpace: res.colorSpace,
        fileName: res.filename,
        pageCount: res.pageCount,
        byteLength: res.byteLength,
        approvalStatus: targetConfig.approvalStatus,
        reviewScore: exportReview.score,
        exportedBy:
          currentUser?.fullName ||
          currentUser?.username ||
          targetConfig.preparedBy ||
          facility.contactEngineer ||
          'مهندس الشبكات',
        exportedAt: new Date().toISOString(),
        engineeringFingerprint: liveFingerprint,
        metricsSnapshot: liveMetrics,
        configSnapshot: JSON.parse(JSON.stringify(targetConfig)) as ReportWizardConfig,
      };
      await persistExportedReportEntry(archivedEntry);

      setExportNotice({
        kind: 'ok',
        text: `${sourceLabelAr ? `${sourceLabelAr}: ` : ''}تم تصدير التقرير بنجاح (${res.filename}) • ${res.pageCount} صفحة • فضاء الألوان: ${res.colorSpace} • الحجم: ${formatDecimal(
          res.byteLength / 1024,
          0
        )} KB • تم حفظ نسخة في محفوظات التقارير.`,
        showArchiveLink: true,
      });
    } catch (err) {
      setExportNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر تصدير التقرير بصيغة PDF',
      });
    } finally {
      setExporting(false);
      setTimeout(() => setExportProgress(null), 2200);
    }
  };

  const filteredArchiveEntries = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    return archiveEntries.filter((entry) => {
      if (archiveFilter === 'cmyk' && entry.colorProfile !== 'cmyk_fogra39') return false;
      if (archiveFilter === 'rgb' && entry.colorProfile !== 'rgb_screen') return false;
      if (archiveFilter === 'approved' && entry.approvalStatus !== 'approved') return false;
      if (!q) return true;
      const hay = `${entry.reportTitle} ${entry.fileName} ${entry.referenceNumber} ${entry.organizationName} ${entry.facilityName} ${entry.exportedBy}`.toLowerCase();
      return hay.includes(q);
    });
  }, [archiveEntries, archiveFilter, archiveSearch]);

  const isSyncedWithLiveEngineering = config.lastSyncedFingerprint === liveFingerprint;

  const activeTheme = REPORT_COLOR_THEMES[config.colorTheme] ?? REPORT_COLOR_THEMES.official_navy;
  const primaryCmyk = hexToCmyk(activeTheme.primary);
  const secondaryCmyk = hexToCmyk(activeTheme.secondary);
  const accentCmyk = hexToCmyk(activeTheme.accent);

  return (
    <div dir="rtl" className="flex flex-1 min-h-0 flex-col bg-slate-100 text-black overflow-hidden">
      {/* Top Studio Header + 7-Step Wizard Stepper */}
      <div className="shrink-0 border-b border-slate-300 bg-white px-5 py-3 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-800 text-white shadow-xs">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-extrabold text-black">
                  استوديو إنشاء التقارير المهنية (Wizard) + الوكيل الداخلي للمراجعة والطباعة CMYK
                </h1>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                    config.approvalStatus === 'approved'
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                      : config.approvalStatus === 'changes_requested'
                      ? 'border-rose-300 bg-rose-50 text-rose-900'
                      : config.approvalStatus === 'in_review'
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-slate-300 bg-slate-100 text-slate-800'
                  }`}
                >
                  {config.approvalStatus === 'approved'
                    ? '✓ معتمد للطباعة النهائية'
                    : config.approvalStatus === 'changes_requested'
                    ? 'مطلوب تعديل قبل الاعتماد'
                    : config.approvalStatus === 'in_review'
                    ? 'قيد مراجعة الوكيل'
                    : 'مسودة قيد الإعداد'}
                </span>
                <span className="font-mono-tech rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-indigo-950">
                  تقييم الجودة: {review.score}/100
                </span>
              </div>
              <p className="text-[11px] font-medium text-neutral-700">
                صمّم غلاف وتنسيق تقريرك في 7 خطوات، اكتب وراجع المحتوى مع الوكيل الداخلي حتى الاعتماد، وصدّره بصيغة PDF احترافية بألوان الطباعة CMYK شاملةً جميع مخططاتك المرسومة وبياناتها.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStudioView((v) => (v === 'archive' ? 'wizard' : 'archive'))}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                studioView === 'archive'
                  ? 'border-indigo-700 bg-indigo-700 text-white shadow-xs'
                  : 'border-indigo-300 bg-indigo-50 text-indigo-950 hover:bg-indigo-100'
              }`}
            >
              <Archive className="h-4 w-4" />
              <span>محفوظات التقارير المُصدّرة</span>
              <span
                className={`font-mono-tech rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  studioView === 'archive'
                    ? 'bg-white text-indigo-900'
                    : 'bg-indigo-700 text-white'
                }`}
              >
                {archiveEntries.length}
              </span>
            </button>
            {config.approvalStatus !== 'approved' && (
              <button
                type="button"
                onClick={handleApproveReport}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-950 hover:bg-emerald-700 hover:text-white transition cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>اعتماد التقرير</span>
              </button>
            )}
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportPdf()}
              className="flex items-center gap-1.5 rounded-xl bg-sky-800 px-4 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-sky-900 disabled:opacity-50 transition cursor-pointer"
            >
              <Printer className={`h-4 w-4 ${exporting ? 'animate-pulse' : ''}`} />
              <span>
                {exporting
                  ? 'جارٍ التصدير...'
                  : config.colorProfile === 'cmyk_fogra39'
                  ? 'تصدير PDF للطباعة (CMYK)'
                  : 'تصدير PDF للشاشة (RGB)'}
              </span>
            </button>
          </div>
        </div>

        {/* Live Engineering Floorplan Sync Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                isSyncedWithLiveEngineering
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-950'
              }`}
            >
              {isSyncedWithLiveEngineering ? (
                <CheckCircle2 className="h-3 w-3 text-emerald-700" />
              ) : (
                <AlertTriangle className="h-3 w-3 text-amber-700" />
              )}
              <span>
                {isSyncedWithLiveEngineering
                  ? 'متزامن تلقائياً مع المخطط الهندسي'
                  : 'تم تعديل المخطط الهندسي — بانتظار التحديث'}
              </span>
            </span>
            <span className="font-bold text-slate-700">
              {liveMetrics.buildingsCount} مبنى • {liveMetrics.drawnFloorsCount}/{liveMetrics.floorsCount} أدوار • {liveMetrics.roomsCount} غرفة • {liveMetrics.networkPointsCount} نقطة • {liveMetrics.racksCount} كابينة • {liveMetrics.switchesCount} سويتش
              {liveMetrics.serversCount > 0 ? ` • ${liveMetrics.serversCount} سيرفر` : ''}
              {liveMetrics.sameRackSwitchLinksCount > 0 ? ` • ${liveMetrics.sameRackSwitchLinksCount} ربط داخلي` : ''}
              {liveMetrics.extensionsCount > 0 ? ` • ${liveMetrics.extensionsCount} ملحق` : ''}
              {liveMetrics.accessoriesCount > 0 ? ` • ${liveMetrics.accessoriesCount} إضافة معمارية` : ''}
              {liveAdditions.angledBuildingsCount + liveAdditions.angledRoomsCount > 0 ? ' • واجهات بزاوية' : ''}
              {' • '}
              {formatDecimal(liveMetrics.copperMeters + liveMetrics.fiberMeters, 1)}م كوابل
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoSyncWithEngineering !== false}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  if (enabled) {
                    const synced = syncReportConfigWithEngineering(
                      { ...config, autoSyncWithEngineering: true },
                      projectCtx
                    );
                    setConfig(synced.nextConfig);
                    setSyncStatusNote(synced.changeSummaryAr);
                  } else {
                    patchConfig({ autoSyncWithEngineering: false });
                  }
                }}
                className="h-3.5 w-3.5 accent-emerald-700"
              />
              <span>تحديث تلقائي مع المخطط</span>
            </label>
            <button
              type="button"
              onClick={() => handleSyncNowFromEngineering(false)}
              title={syncStatusNote || 'مزامنة بيانات وأقسام ومخططات التقرير مع المخطط الهندسي الآن'}
              className="flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[10.5px] font-extrabold text-sky-950 hover:bg-sky-700 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>تحديث الآن من المخطط</span>
            </button>
          </div>
        </div>

        {/* 7-Step Horizontal Interactive Stepper */}
        {studioView === 'wizard' && (
        <div className="grid grid-cols-7 gap-1.5">
          {WIZARD_STEPS.map((st) => {
            const Icon = st.icon;
            const active = step === st.id;
            const completed = st.id < step;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStep(st.id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                  active
                    ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                    : completed
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-sky-400 hover:bg-sky-50'
                }`}
              >
                <span
                  className={`font-mono-tech flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                    active
                      ? 'bg-white text-sky-800'
                      : completed
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-200 text-slate-800'
                  }`}
                >
                  {completed ? '✓' : st.id}
                </span>
                <Icon className="hidden h-3.5 w-3.5 xl:block shrink-0" />
                <span className="truncate">{st.short}</span>
              </button>
            );
          })}
        </div>
        )}

        {exportProgress && (
          <div className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-950">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-sky-200">
              <div
                className="h-full bg-sky-700 transition-all duration-200"
                style={{ width: `${exportProgress.pct}%` }}
              />
            </div>
            <span className="shrink-0">{exportProgress.status}</span>
            <span className="font-mono-tech shrink-0">{exportProgress.pct}%</span>
          </div>
        )}

        {exportNotice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
              exportNotice.kind === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                : 'border-rose-300 bg-rose-50 text-rose-950'
            }`}
          >
            <div className="flex items-center gap-2">
              {exportNotice.kind === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-700 shrink-0" />
              )}
              <span>{exportNotice.text}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {exportNotice.showArchiveLink && (
                <button
                  type="button"
                  onClick={() => setStudioView('archive')}
                  className="rounded-lg border border-emerald-500 bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-700 hover:text-white cursor-pointer"
                >
                  عرض في المحفوظات
                </button>
              )}
              <button
                type="button"
                onClick={() => setExportNotice(null)}
                className="text-[11px] font-extrabold underline cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </div>

      {/* FULL-WIDTH EXPORTED REPORTS ARCHIVE VIEW (محفوظات التقارير المُصدّرة) */}
      {studioView === 'archive' ? (
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-800 text-white shadow-xs">
                  <Archive className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-black">
                    محفوظات التقارير المُصدّرة ({filteredArchiveEntries.length})
                  </h2>
                  <p className="text-xs font-medium text-neutral-700">
                    يُحفظ تلقائياً سجل كامل لكل تقرير يتم تصديره مع إعداداته ومؤشرات المخطط لحظة التصدير، لتتمكن من فتحه أو تحديثه بأحدث تعديلات المخطط أو إعادة تصديره بصيغة PDF.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshArchiveEntries()}
                  disabled={archiveLoading}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-black hover:bg-slate-100 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${archiveLoading ? 'animate-spin' : ''}`} />
                  <span>تحديث السجل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudioView('wizard')}
                  className="flex items-center gap-1.5 rounded-xl bg-sky-800 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-sky-900 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                  <span>العودة إلى معالج التقرير</span>
                </button>
              </div>
            </div>

            {/* Search, Scope & Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="ابحث بعنوان التقرير، اسم الملف، الرقم المرجعي، أو اسم المُصدّر..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3 py-2 text-xs font-semibold text-black focus:bg-white focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {currentUser && (
                  <div className="flex rounded-xl border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setArchiveScope('entity')}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        archiveScope === 'entity'
                          ? 'bg-white text-sky-900 shadow-2xs'
                          : 'text-slate-700 hover:text-black'
                      }`}
                    >
                      تقارير الكيان الحالي
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveScope('all')}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        archiveScope === 'all'
                          ? 'bg-white text-sky-900 shadow-2xs'
                          : 'text-slate-700 hover:text-black'
                      }`}
                    >
                      جميع الكيانات
                    </button>
                  </div>
                )}
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'cmyk', label: 'طباعة CMYK' },
                    { id: 'rgb', label: 'شاشة RGB' },
                    { id: 'approved', label: 'معتمد فقط' },
                  ] as const
                ).map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    onClick={() => setArchiveFilter(flt.id)}
                    className={`rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                      archiveFilter === flt.id
                        ? 'border-indigo-700 bg-indigo-700 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredArchiveEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
              <Archive className="h-10 w-10 text-slate-400" />
              <div className="text-sm font-extrabold text-black">
                {archiveEntries.length === 0
                  ? 'لا توجد تقارير مُصدّرة في المحفوظات حتى الآن'
                  : 'لا توجد تقارير مطابقة لفلتر البحث الحالي'}
              </div>
              <p className="max-w-md text-xs font-medium text-neutral-700">
                بمجرد الضغط على «تصدير PDF للطباعة (CMYK)» أو «تصدير PDF للشاشة (RGB)» سيُحفظ سجل التقرير تلقائياً هنا مع بيانات المخطط الهندسي وإمكانية إعادة فتحه أو تحديثه أو إعادة تصديره.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStudioView('wizard');
                  setStep(7);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-sky-800 px-4 py-2 text-xs font-extrabold text-white hover:bg-sky-900 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>الانتقال لتصدير أول تقرير</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {filteredArchiveEntries.map((entry) => {
                const isSameEntity = !activeEntityId || !entry.entityId || entry.entityId === activeEntityId;
                const matchesLivePlan =
                  isSameEntity && entry.engineeringFingerprint === liveFingerprint;
                const m = entry.metricsSnapshot;
                const tplTitle =
                  REPORT_TEMPLATES.find((t) => t.id === entry.templateId)?.titleAr ?? entry.templateId;
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-300 bg-white p-4 shadow-xs space-y-3 hover:border-indigo-400 transition"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-mono-tech rounded px-1.5 py-0.5 text-[9.5px] font-black ${
                                entry.colorProfile === 'cmyk_fogra39'
                                  ? 'bg-sky-800 text-white'
                                  : 'bg-slate-700 text-white'
                              }`}
                            >
                              {entry.colorProfile === 'cmyk_fogra39' ? 'CMYK' : 'RGB'}
                            </span>
                            <span className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-800">
                              {entry.pageSize} • {entry.orientation === 'landscape' ? 'أفقي' : 'عمودي'}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold ${
                                entry.approvalStatus === 'approved'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : 'border-amber-300 bg-amber-50 text-amber-950'
                              }`}
                            >
                              {entry.approvalStatus === 'approved' ? '✓ معتمد' : 'مسودة'} • {entry.reviewScore}/100
                            </span>
                          </div>
                          <h3 className="text-xs font-extrabold text-black truncate" title={entry.reportTitle}>
                            {entry.reportTitle}
                          </h3>
                          <div className="font-mono-tech text-[10.5px] font-semibold text-sky-900 truncate" title={entry.fileName}>
                            {entry.fileName}
                          </div>
                        </div>
                        <div className="shrink-0 text-left">
                          <div className="font-mono-tech text-xs font-black text-slate-900">
                            {entry.pageCount} صفحة
                          </div>
                          <div className="font-mono-tech text-[10px] font-bold text-slate-600">
                            {formatDecimal((entry.byteLength || 0) / 1024, 0)} KB
                          </div>
                        </div>
                      </div>

                      {/* Metadata Row */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-semibold text-neutral-700">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-500" />
                          <span>{formatArchiveDateTimeAr(entry.exportedAt)}</span>
                        </span>
                        {entry.exportedBy && <span>المُصدّر: {entry.exportedBy}</span>}
                        {entry.referenceNumber && (
                          <span className="font-mono-tech">المرجع: {entry.referenceNumber}</span>
                        )}
                        <span className="text-slate-600">القالب: {tplTitle}</span>
                      </div>

                      {/* Engineering Snapshot Stats at Export Time */}
                      {m && (
                        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] font-bold text-slate-800">
                          <span>{m.buildingsCount ?? 0} مبنى</span>
                          <span>•</span>
                          <span>{m.drawnFloorsCount ?? 0}/{m.floorsCount ?? 0} أدوار</span>
                          <span>•</span>
                          <span>{m.roomsCount ?? 0} غرفة</span>
                          <span>•</span>
                          <span>{m.networkPointsCount ?? 0} نقطة</span>
                          <span>•</span>
                          <span>{m.racksCount ?? 0} كابينة / {m.switchesCount ?? 0} سويتش</span>
                          {(m.serversCount ?? 0) > 0 && (
                            <>
                              <span>•</span>
                              <span>{m.serversCount} سيرفر</span>
                            </>
                          )}
                          {(m.extensionsCount ?? 0) > 0 && (
                            <>
                              <span>•</span>
                              <span>{m.extensionsCount} ملحق</span>
                            </>
                          )}
                          <span>•</span>
                          <span>{formatDecimal((m.copperMeters ?? 0) + (m.fiberMeters ?? 0), 1)}م كوابل</span>
                        </div>
                      )}

                      {/* Live Engineering Freshness Indicator */}
                      {isSameEntity && (
                        <div
                          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-extrabold ${
                            matchesLivePlan
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                              : 'border-amber-300 bg-amber-50 text-amber-950'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            {matchesLivePlan ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            )}
                            <span>
                              {matchesLivePlan
                                ? 'متطابق تماماً مع المخطط الهندسي الحالي'
                                : 'تم تعديل أو إضافة عناصر على المخطط بعد تصدير هذه النسخة — قابل للتحديث الفوري'}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Archive Entry Actions */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenArchivedReport(entry, false)}
                        className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-black hover:bg-slate-100 cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-sky-700" />
                        <span>فتح في الاستوديو</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenArchivedReport(entry, true)}
                        className="flex items-center gap-1 rounded-xl border border-emerald-400 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-700 hover:text-white cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>فتح وتحديث بالمخطط الحالي</span>
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => void handleExportPdf(entry.configSnapshot, 'إعادة تصدير من المحفوظات')}
                        className="flex items-center gap-1 rounded-xl bg-sky-800 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-sky-900 disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>إعادة تصدير PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteArchivedReport(entry.id)}
                        title="حذف التقرير من المحفوظات"
                        className="mr-auto flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-extrabold text-rose-800 hover:bg-rose-700 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      /* Main Workspace Body: Left/Center Wizard Controls + Live Preview & Internal Agent Side Panel */
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main Step Configuration Column */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* STEP 1: Template & Page Orientation */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                    <LayoutTemplate className="h-4 w-4 text-sky-700" />
                    <span>الخطوة 1: اختيار قالب التقرير المهني</span>
                  </h2>
                  <p className="mt-0.5 text-xs font-medium text-neutral-700">
                    اختيار القالب يضبط الأقسام والجداول والمهارات المفعّلة للوكيل الداخلي تلقائياً (ويمكنك تخصيص أي تفصيل في الخطوات التالية).
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {REPORT_TEMPLATES.map((tpl) => {
                    const selected = config.templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id)}
                        className={`flex flex-col items-start gap-2 rounded-2xl border-2 p-4 text-right transition cursor-pointer ${
                          selected
                            ? 'border-sky-700 bg-sky-50/70 shadow-sm'
                            : 'border-slate-200 bg-white hover:border-sky-400 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-black">{tpl.titleAr}</span>
                          {selected && <CheckCircle2 className="h-4 w-4 text-sky-700 shrink-0" />}
                        </div>
                        <p className="text-[11px] font-medium leading-relaxed text-neutral-700">
                          {tpl.subtitleAr}
                        </p>
                        <div className="mt-auto flex flex-wrap gap-1 pt-1">
                          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-slate-800">
                            {tpl.recommendedOrientation === 'landscape' ? 'أفقي موصى به' : 'عمودي موصى به'}
                          </span>
                          <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-900">
                            {tpl.defaultSkills.length} مهارات مفعّلة
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <h3 className="text-sm font-extrabold text-black">
                  اتجاه التقرير ومقاس الورق للطباعة
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-black">
                      اتجاه الصفحات (Orientation)
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => patchConfig({ orientation: 'portrait' })}
                        className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-4 transition cursor-pointer ${
                          config.orientation === 'portrait'
                            ? 'border-sky-700 bg-sky-50 text-sky-950'
                            : 'border-slate-200 bg-slate-50 text-black hover:border-sky-400'
                        }`}
                      >
                        <div className="h-14 w-10 rounded border-2 border-current bg-white shadow-2xs" />
                        <div className="text-xs font-extrabold">عمودي (Portrait)</div>
                        <div className="text-[10px] font-medium text-neutral-700">
                          مثالي للتقارير الإدارية والتنفيذية
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => patchConfig({ orientation: 'landscape' })}
                        className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-4 transition cursor-pointer ${
                          config.orientation === 'landscape'
                            ? 'border-sky-700 bg-sky-50 text-sky-950'
                            : 'border-slate-200 bg-slate-50 text-black hover:border-sky-400'
                        }`}
                      >
                        <div className="mt-2 h-10 w-14 rounded border-2 border-current bg-white shadow-2xs" />
                        <div className="text-xs font-extrabold">أفقي (Landscape)</div>
                        <div className="text-[10px] font-medium text-neutral-700">
                          مثالي للمخططات العريضة والجداول المتعددة
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-black">
                      مقاس الورق القياسي (Paper Size)
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      {(['A4', 'A3'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => patchConfig({ pageSize: sz })}
                          className={`rounded-2xl border-2 p-4 text-center transition cursor-pointer ${
                            config.pageSize === sz
                              ? 'border-sky-700 bg-sky-50 text-sky-950'
                              : 'border-slate-200 bg-slate-50 text-black hover:border-sky-400'
                          }`}
                        >
                          <div className="font-mono-tech text-lg font-black">{sz}</div>
                          <div className="mt-1 text-[10.5px] font-bold text-neutral-700">
                            {sz === 'A4' ? '210 × 297 مم (قياسي)' : '297 × 420 مم (مخططات كبيرة)'}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Cover Design & CMYK Color Palette */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                      <Palette className="h-4 w-4 text-sky-700" />
                      <span>الخطوة 2: اختيار تصميم الغلاف والهوية اللونية (CMYK)</span>
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-neutral-700">
                      اختر نمط غلاف التقرير ولوحة الألوان المعايرة مسبقاً للطباعة الاحترافية بحد حبر آمن (TIL ≤ 300%).
                    </p>
                  </div>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.showCoverGridMotif}
                      onChange={(e) => patchConfig({ showCoverGridMotif: e.target.checked })}
                      className="h-3.5 w-3.5 accent-sky-700"
                    />
                    <span>إظهار الشبكة الهندسية الخفيفة في خلفية الغلاف</span>
                  </label>
                </div>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {COVER_STYLE_OPTIONS.map((cs) => {
                    const selected = config.coverStyle === cs.id;
                    return (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => patchConfig({ coverStyle: cs.id })}
                        className={`flex flex-col gap-2.5 rounded-2xl border-2 p-3.5 text-right transition cursor-pointer ${
                          selected
                            ? 'border-sky-700 bg-sky-50/70 shadow-sm'
                            : 'border-slate-200 bg-white hover:border-sky-400'
                        }`}
                      >
                        {/* Mini Visual Cover Thumbnail */}
                        <div
                          className="relative h-24 w-full overflow-hidden rounded-xl border border-slate-300"
                          style={{
                            backgroundColor:
                              cs.id === 'dark_blueprint' ? activeTheme.darkBg : '#ffffff',
                          }}
                        >
                          {cs.id === 'executive_band' && (
                            <>
                              <div
                                className="absolute inset-y-0 right-0 w-4"
                                style={{ backgroundColor: activeTheme.primary }}
                              />
                              <div
                                className="absolute inset-y-0 right-4 w-1"
                                style={{ backgroundColor: activeTheme.accent }}
                              />
                              <div
                                className="absolute top-0 left-0 right-5 h-7"
                                style={{ backgroundColor: activeTheme.softBg }}
                              />
                            </>
                          )}
                          {cs.id === 'dark_blueprint' && (
                            <div
                              className="absolute inset-2 rounded border"
                              style={{ borderColor: activeTheme.secondary }}
                            >
                              <div
                                className="h-2 w-full"
                                style={{ backgroundColor: activeTheme.secondary }}
                              />
                            </div>
                          )}
                          {cs.id === 'ministerial_frame' && (
                            <div
                              className="absolute inset-2 border-2"
                              style={{ borderColor: activeTheme.primary }}
                            >
                              <div
                                className="m-0.5 h-[calc(100%-4px)] border"
                                style={{ borderColor: activeTheme.accent }}
                              />
                            </div>
                          )}
                          {cs.id === 'modern_split' && (
                            <div
                              className="absolute top-0 inset-x-0 h-10"
                              style={{
                                backgroundColor: activeTheme.primary,
                                clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 72%)',
                              }}
                            />
                          )}
                          {cs.id === 'minimal_print' && (
                            <div
                              className="absolute top-3 inset-x-3 h-1.5"
                              style={{ backgroundColor: activeTheme.primary }}
                            />
                          )}
                          <div className="absolute bottom-3 right-6 left-4 space-y-1">
                            <div
                              className="h-2 w-2/3 rounded"
                              style={{
                                backgroundColor:
                                  cs.id === 'dark_blueprint' ? '#ffffff' : activeTheme.primary,
                              }}
                            />
                            <div
                              className="h-1.5 w-1/2 rounded opacity-60"
                              style={{
                                backgroundColor:
                                  cs.id === 'dark_blueprint' ? '#cbd5e1' : '#64748b',
                              }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-black">{cs.nameAr}</span>
                          {selected && <CheckCircle2 className="h-4 w-4 text-sky-700" />}
                        </div>
                        <p className="text-[10.5px] font-medium text-neutral-700">{cs.descAr}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CMYK Color Theme Picker */}
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-extrabold text-black">
                  لوحة ألوان التقرير ومعايرة أحبار CMYK (FOGRA39)
                </h3>
                <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
                  {Object.values(REPORT_COLOR_THEMES).map((th) => {
                    const selected = config.colorTheme === th.id;
                    const pCmyk = hexToCmyk(th.primary);
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => patchConfig({ colorTheme: th.id })}
                        className={`rounded-xl border-2 p-3 text-right transition cursor-pointer ${
                          selected
                            ? 'border-sky-700 bg-sky-50/70'
                            : 'border-slate-200 bg-white hover:border-sky-400'
                        }`}
                      >
                        <div className="mb-2 flex items-center gap-1.5">
                          <span className="h-6 w-6 rounded-lg border border-black/15" style={{ backgroundColor: th.primary }} />
                          <span className="h-6 w-6 rounded-lg border border-black/15" style={{ backgroundColor: th.secondary }} />
                          <span className="h-6 w-6 rounded-lg border border-black/15" style={{ backgroundColor: th.accent }} />
                        </div>
                        <div className="text-[11px] font-extrabold text-black">{th.labelAr}</div>
                        <div className="font-mono-tech mt-1 text-[9.5px] font-bold text-neutral-700">
                          C{pCmyk.c} M{pCmyk.m} Y{pCmyk.y} K{pCmyk.k} (TIL {pCmyk.totalInk}%)
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-800">
                  <span>تفصيل قنوات الطباعة المختارة:</span>
                  <span className="font-mono-tech">
                    الأساسي: C{primaryCmyk.c}% M{primaryCmyk.m}% Y{primaryCmyk.y}% K{primaryCmyk.k}%
                  </span>
                  <span className="font-mono-tech">
                    الثانوي: C{secondaryCmyk.c}% M{secondaryCmyk.m}% Y{secondaryCmyk.y}% K{secondaryCmyk.k}%
                  </span>
                  <span className="font-mono-tech">
                    التمييز: C{accentCmyk.c}% M{accentCmyk.m}% Y{accentCmyk.y}% K{accentCmyk.k}%
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Organization Logo & Report Title / Metadata */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                  <ImageIcon className="h-4 w-4 text-sky-700" />
                  <span>الخطوة 3: رفع شعار الجهة وبيانات وعنوان التقرير</span>
                </h2>

                {/* Logo Upload Box */}
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 flex flex-col items-center justify-center gap-3 text-center">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      onChange={handleUploadLogo}
                      className="hidden"
                    />
                    {config.logoDataUrl ? (
                      <>
                        <div
                          title="معاينة الشعار بخلفية شفافة (بدون خلفية)"
                          className="flex h-24 w-full items-center justify-center rounded-xl border border-slate-300/90 p-2"
                          style={{
                            backgroundImage:
                              'repeating-conic-gradient(#e2e8f0 0% 25%, #ffffff 0% 50%)',
                            backgroundSize: '14px 14px',
                          }}
                        >
                          <img
                            src={config.logoDataUrl}
                            alt="شعار الجهة"
                            className="max-h-20 max-w-full bg-transparent object-contain"
                          />
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                          <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                          <span>نوع الخلفية: شفافة (بدون خلفية)</span>
                        </span>
                        {logoStatusNote && (
                          <p className="text-[10px] font-semibold leading-relaxed text-slate-700">
                            {logoStatusNote}
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => logoInputRef.current?.click()}
                            className="rounded-lg border border-sky-600 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-950 hover:bg-sky-700 hover:text-white cursor-pointer"
                          >
                            تغيير الشعار
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              rawLogoSourceRef.current = null;
                              setLogoStatusNote(null);
                              patchConfig({ logoDataUrl: null });
                            }}
                            className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-900 hover:bg-rose-600 hover:text-white cursor-pointer"
                          >
                            إزالة
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <Upload className="h-8 w-8 text-sky-700" />
                        <div className="text-xs font-extrabold text-black">رفع شعار الجهة الرسمي</div>
                        <div className="text-[10.5px] font-medium text-neutral-700">
                          يُضاف الشعار بدون خلفية (خلفية شفافة PNG / SVG / WebP) — وتُفرَّغ خلفية الصور المصمتة تلقائياً عند الرفع
                        </div>
                        <button
                          type="button"
                          onClick={() => logoInputRef.current?.click()}
                          className="rounded-xl bg-sky-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                        >
                          اختر ملف الشعار
                        </button>
                      </>
                    )}
                  </div>

                  <div className="md:col-span-2 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-black">
                        موضع الشعار على الغلاف
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'right', label: 'يمين' },
                            { id: 'center', label: 'وسط' },
                            { id: 'left', label: 'يسار' },
                          ] as const
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() => patchConfig({ logoPosition: pos.id })}
                            className={`rounded-lg border py-1.5 text-xs font-bold cursor-pointer ${
                              config.logoPosition === pos.id
                                ? 'border-sky-700 bg-sky-700 text-white'
                                : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center justify-between text-xs font-bold text-black">
                        <span>حجم الشعار</span>
                        <span className="font-mono-tech text-sky-800">
                          {Math.round((config.logoScale || 1) * 100)}%
                        </span>
                      </label>
                      <input
                        type="range"
                        min={0.6}
                        max={1.5}
                        step={0.05}
                        value={config.logoScale}
                        onChange={(e) => patchConfig({ logoScale: Number(e.target.value) })}
                        className="w-full accent-sky-700"
                      />
                    </div>

                    {config.logoDataUrl && (
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                        <label className="flex items-center gap-2 text-[11px] font-bold text-emerald-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(config.logoStripAnyCornerColor)}
                            onChange={(e) => {
                              const nextAny = e.target.checked;
                              const src = rawLogoSourceRef.current || config.logoDataUrl;
                              if (src) {
                                void processAndApplyLogo(src, { stripAnyCornerColor: nextAny });
                              } else {
                                patchConfig({ logoStripAnyCornerColor: nextAny });
                              }
                            }}
                            className="h-3.5 w-3.5 accent-emerald-700"
                          />
                          <span>تفريغ أي لون خلفية محيط بالشعار (للملفات غير الشفافة)</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-[10.5px] font-bold text-emerald-950">
                            حساسية التفريغ: {config.logoBgTolerance ?? 38}
                          </span>
                          <input
                            type="range"
                            min={14}
                            max={85}
                            step={2}
                            value={config.logoBgTolerance ?? 38}
                            onChange={(e) => {
                              const nextTol = Number(e.target.value);
                              const src = rawLogoSourceRef.current || config.logoDataUrl;
                              if (src) {
                                void processAndApplyLogo(src, { tolerance: nextTol });
                              } else {
                                patchConfig({ logoBgTolerance: nextTol });
                              }
                            }}
                            className="w-28 accent-emerald-700"
                          />
                        </div>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-black">
                        عنوان التقرير الرئيسي
                      </label>
                      <input
                        type="text"
                        value={config.reportTitle}
                        onChange={(e) => patchConfig({ reportTitle: e.target.value })}
                        placeholder="التقرير الهندسي التنفيذي للشبكة والبنية التحتية..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-black">
                        العنوان الفرعي / الوصف المختصر
                      </label>
                      <input
                        type="text"
                        value={config.reportSubtitle}
                        onChange={(e) => patchConfig({ reportSubtitle: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-black focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Official Metadata Fields */}
                <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3 border-t border-slate-200">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">اسم الجهة / المؤسسة</label>
                    <input
                      type="text"
                      value={config.organizationName}
                      onChange={(e) => patchConfig({ organizationName: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">إعداد المهندس / الفريق</label>
                    <input
                      type="text"
                      value={config.preparedBy}
                      onChange={(e) => patchConfig({ preparedBy: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">جهة المراجعة والاعتماد</label>
                    <input
                      type="text"
                      value={config.approvedBy}
                      onChange={(e) => patchConfig({ approvedBy: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">الرقم المرجعي للتقرير</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={config.referenceNumber}
                      onChange={(e) => patchConfig({ referenceNumber: e.target.value })}
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">تاريخ الإصدار</label>
                    <input
                      type="date"
                      value={config.issueDate}
                      onChange={(e) => patchConfig({ issueDate: e.target.value })}
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">تصنيف الوثيقة</label>
                    <select
                      value={config.classification}
                      onChange={(e) =>
                        patchConfig({
                          classification: e.target.value as ReportWizardConfig['classification'],
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black"
                    >
                      <option value="رسمي">رسمي</option>
                      <option value="داخلي">داخلي</option>
                      <option value="سري">سري</option>
                      <option value="عام">عام</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Page Numbering, Position & Header/Footer */}
          {step === 4 && (
            <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                <Hash className="h-4 w-4 text-sky-700" />
                <span>الخطوة 4: ترقيم الصفحات ومكان الترقيم والترويسة والتذييل</span>
              </h2>

              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showPageNumbers}
                    onChange={(e) => patchConfig({ showPageNumbers: e.target.checked })}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <span>تفعيل ترقيم الصفحات</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.excludeCoverPageNumber}
                    onChange={(e) => patchConfig({ excludeCoverPageNumber: e.target.checked })}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <span>استثناء صفحة الغلاف من الترقيم (المعيار الرسمي)</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showRunningHeader}
                    onChange={(e) => patchConfig({ showRunningHeader: e.target.checked })}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <span>إظهار الترويسة العليا (الشعار وعنوان التقرير)</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showRunningFooter}
                    onChange={(e) => patchConfig({ showRunningFooter: e.target.checked })}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <span>إظهار التذييل السفلي (التصنيف والتاريخ)</span>
                </label>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-extrabold text-black">
                    مكان ترقيم الصفحات على الورقة
                  </label>
                  <div className="rounded-2xl border-2 border-slate-300 bg-slate-50 p-4 space-y-6">
                    <div className="grid grid-cols-3 gap-2">
                      {PAGE_NUMBER_POSITIONS.slice(0, 3).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          disabled={!config.showPageNumbers}
                          onClick={() => patchConfig({ pageNumberPosition: pos.id })}
                          className={`rounded-xl border px-2 py-2.5 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-40 ${
                            config.pageNumberPosition === pos.id
                              ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-black hover:border-sky-500'
                          }`}
                        >
                          {pos.labelAr}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-xl border border-dashed border-slate-300 bg-white py-6 text-center text-[11px] font-bold text-neutral-500">
                      محتوى الصفحة والجداول والمخطط
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {PAGE_NUMBER_POSITIONS.slice(3, 6).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          disabled={!config.showPageNumbers}
                          onClick={() => patchConfig({ pageNumberPosition: pos.id })}
                          className={`rounded-xl border px-2 py-2.5 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-40 ${
                            config.pageNumberPosition === pos.id
                              ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-black hover:border-sky-500'
                          }`}
                        >
                          {pos.labelAr}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-extrabold text-black">
                    صيغة عرض الترقيم
                  </label>
                  <div className="space-y-2">
                    {PAGE_NUMBER_FORMATS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        disabled={!config.showPageNumbers}
                        onClick={() => patchConfig({ pageNumberFormat: fmt.id })}
                        className={`flex w-full items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold transition cursor-pointer disabled:opacity-40 ${
                          config.pageNumberFormat === fmt.id
                            ? 'border-sky-700 bg-sky-50 text-sky-950'
                            : 'border-slate-200 bg-white text-black hover:border-sky-400'
                        }`}
                      >
                        <span>{fmt.labelAr}</span>
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                          {formatReportPageNumber(2, 12, fmt.id)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Font Family & Heading / Body Typography Sizes */}
          {step === 5 && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                  <TypeIcon className="h-4 w-4 text-sky-700" />
                  <span>الخطوة 5: اختيار الخط ومقاس العناوين ومقاس خط المحتوى</span>
                </h2>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {FONT_OPTIONS.map((f) => {
                    const selected = config.fontFamily === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => patchConfig({ fontFamily: f.id })}
                        className={`rounded-2xl border-2 p-3.5 text-right transition cursor-pointer ${
                          selected
                            ? 'border-sky-700 bg-sky-50/70'
                            : 'border-slate-200 bg-white hover:border-sky-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-black">{f.nameAr}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700">
                            {f.styleTag}
                          </span>
                        </div>
                        <div
                          className="mt-2 text-sm font-bold text-sky-950"
                          style={{ fontFamily: `"${f.id}", sans-serif` }}
                        >
                          {f.sampleAr}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Sliders for Exact Font Sizes */}
                <div className="grid gap-4 pt-3 border-t border-slate-200 md:grid-cols-2">
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-bold">
                        <span>مقاس عنوان الغلاف الرئيسي</span>
                        <span className="font-mono-tech text-sky-800">{config.coverTitleSizePt} pt</span>
                      </div>
                      <input
                        type="range"
                        min={18}
                        max={36}
                        step={1}
                        value={config.coverTitleSizePt}
                        onChange={(e) => patchConfig({ coverTitleSizePt: Number(e.target.value) })}
                        className="w-full accent-sky-700"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-bold">
                        <span>مقاس العناوين الرئيسية (H1)</span>
                        <span className="font-mono-tech text-sky-800">{config.headingSizePt} pt</span>
                      </div>
                      <input
                        type="range"
                        min={13}
                        max={24}
                        step={0.5}
                        value={config.headingSizePt}
                        onChange={(e) => patchConfig({ headingSizePt: Number(e.target.value) })}
                        className="w-full accent-sky-700"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-bold">
                        <span>مقاس العناوين الفرعية (H2)</span>
                        <span className="font-mono-tech text-sky-800">{config.subheadingSizePt} pt</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={18}
                        step={0.5}
                        value={config.subheadingSizePt}
                        onChange={(e) => patchConfig({ subheadingSizePt: Number(e.target.value) })}
                        className="w-full accent-sky-700"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-bold">
                        <span>مقاس خط المحتوى والجداول (Body)</span>
                        <span className="font-mono-tech text-sky-800">{config.bodySizePt} pt</span>
                      </div>
                      <input
                        type="range"
                        min={8.5}
                        max={14}
                        step={0.5}
                        value={config.bodySizePt}
                        onChange={(e) => patchConfig({ bodySizePt: Number(e.target.value) })}
                        className="w-full accent-sky-700"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-bold">
                        <span>تباعد الأسطر (Line Height)</span>
                        <span className="font-mono-tech text-sky-800">{config.lineHeight}</span>
                      </div>
                      <input
                        type="range"
                        min={1.3}
                        max={2.0}
                        step={0.05}
                        value={config.lineHeight}
                        onChange={(e) => patchConfig({ lineHeight: Number(e.target.value) })}
                        className="w-full accent-sky-700"
                      />
                    </div>
                  </div>

                  {/* Live Typography Specimen Box */}
                  <div
                    className="rounded-2xl border border-slate-300 bg-slate-50 p-5 space-y-2.5"
                    style={{ fontFamily: `"${config.fontFamily}", sans-serif` }}
                  >
                    <div className="text-[10px] font-bold text-neutral-600">معاينة فورية لتدرّج الخطوط</div>
                    <div
                      className="font-extrabold"
                      style={{ fontSize: `${Math.min(28, config.coverTitleSizePt)}px`, color: activeTheme.primary }}
                    >
                      {config.reportTitle || 'عنوان التقرير الرئيسي'}
                    </div>
                    <div
                      className="font-extrabold"
                      style={{ fontSize: `${config.headingSizePt}px`, color: activeTheme.secondary }}
                    >
                      1. الملخص التنفيذي ونطاق البنية التحتية
                    </div>
                    <div
                      className="font-bold text-slate-800"
                      style={{ fontSize: `${config.subheadingSizePt}px` }}
                    >
                      1.1 توزيع النقاط الشبكية ومسارات الألياف البصرية
                    </div>
                    <p
                      className="text-slate-900"
                      style={{ fontSize: `${config.bodySizePt}px`, lineHeight: config.lineHeight }}
                    >
                      يغطي هذا التقرير كافة المباني والأدوار المرسومة بإجمالي ({entityReport.roomsCount}) غرفة و({entityReport.wallJacksCount}) مخرجاً جدارياً و({formatDecimal(entityReport.totalCableMeters, 1)}) متراً من الكوابل وفق معايير TIA/EIA-568.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: Live Cover, Page & Blueprint Preview + Drawn Blueprints Inclusion */}
          {step === 6 && (
            <div className="space-y-5">
              {/* Interactive Full Live Preview */}
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                      <Eye className="h-4 w-4 text-sky-700" />
                      <span>الخطوة 6: المعاينة الحية للغلاف والصفحة وإدراج المخططات المرسومة</span>
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-neutral-700">
                      هذه المعاينة مطابقة 1:1 لما سيصدر داخل ملف PDF المطبوع (الغلاف، الصفحة الداخلية، والمخطط وبياناته).
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 p-1">
                    {(
                      [
                        { id: 'cover', label: 'معاينة الغلاف' },
                        { id: 'content', label: 'معاينة الصفحة والإحصائيات' },
                        { id: 'blueprint', label: 'معاينة المخطط وبياناته' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPreviewMode(m.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                          previewMode === m.id
                            ? 'bg-sky-700 text-white shadow-2xs'
                            : 'text-black hover:bg-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-center rounded-2xl border border-slate-300 bg-slate-200/80 p-4 overflow-auto">
                  <canvas
                    ref={previewCanvasRef}
                    className="max-h-[620px] max-w-full rounded-lg border border-slate-400 bg-white shadow-xl"
                  />
                </div>
              </div>

              {/* Drawn Blueprints & Per-Blueprint Data Selector */}
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-extrabold text-black">
                      <MapIcon className="h-4 w-4 text-sky-700" />
                      <span>المخططات الهندسية المرسومة وبيانات كل مخطط ({config.selectedFloorIds.length} محدد)</span>
                    </h3>
                    <p className="text-xs font-medium text-neutral-700">
                      يُدرج كل مخطط محدد في صفحة مستقلة عالية الدقة متبوعاً ببطاقة بياناته الكاملة (المساحة، الغرف، النقاط، الأجهزة، وأمتار النحاس والألياف).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        patchConfig({
                          selectedFloorIds: sortedFloors.filter((s) => hasFloorContent(s)).map((s) => s.id),
                        })
                      }
                      className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-950 hover:bg-sky-100 cursor-pointer"
                    >
                      تحديد المرسومة فقط
                    </button>
                    <button
                      type="button"
                      onClick={() => patchConfig({ selectedFloorIds: sortedFloors.map((s) => s.id) })}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-slate-50 cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.includeBlueprintDataCard}
                      onChange={(e) => patchConfig({ includeBlueprintDataCard: e.target.checked })}
                      className="h-4 w-4 accent-emerald-700"
                    />
                    <span>إرفاق بطاقة بيانات ومؤشرات كل مخطط أسفل الرسمة</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.includeEntityMap}
                      onChange={(e) => patchConfig({ includeEntityMap: e.target.checked })}
                      className="h-4 w-4 accent-sky-700"
                    />
                    <span>إدراج خريطة الكيان وتوزيع المباني</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.includeIsometricView}
                      onChange={(e) => patchConfig({ includeIsometricView: e.target.checked })}
                      className="h-4 w-4 accent-sky-700"
                    />
                    <span>إدراج المنظور الأيزومتريك (2.5D Isometric)</span>
                  </label>
                </div>

                <div className="grid gap-2.5 md:grid-cols-2">
                  {sortedFloors.map((fl) => {
                    const sub = subFacilities.find((sf) => sf.id === fl.subFacilityId);
                    const checked = config.selectedFloorIds.includes(fl.id);
                    const floorBom = generateBomReport(fl, undefined, undefined, sites);
                    const areaSqM = roundDecimal(
                      fl.rooms.reduce((acc, r) => acc + getRoomAreaSqMeters(r, fl.pixelsPerMeter), 0),
                      1
                    );
                    const drawn = hasFloorContent(fl);
                    return (
                      <label
                        key={fl.id}
                        className={`flex items-start gap-3 rounded-xl border-2 p-3 transition cursor-pointer ${
                          checked
                            ? 'border-sky-600 bg-sky-50/60'
                            : 'border-slate-200 bg-white hover:border-sky-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...config.selectedFloorIds, fl.id]
                              : config.selectedFloorIds.filter((id) => id !== fl.id);
                            patchConfig({ selectedFloorIds: next });
                          }}
                          className="mt-1 h-4 w-4 accent-sky-700 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-extrabold text-black">
                              {sub ? `${sub.name} (${sub.code}) — ` : ''}
                              {fl.name} ({fl.siteCode})
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                                drawn
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {drawn ? 'مرسوم' : 'فارغ'}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2 text-[10.5px] font-semibold text-neutral-700">
                            <span>المساحة: {formatDecimal(areaSqM, 1)} م²</span>
                            <span>• الغرف: {fl.rooms.length}</span>
                            <span>• العناصر: {fl.elements.length}</span>
                            <span>• نحاس: {formatDecimal(floorBom.totalCopperMeters ?? 0, 1)} م</span>
                            <span>• ألياف: {formatDecimal(floorBom.totalFiberMeters ?? 0, 1)} م</span>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: Tables, Statistics, Charts & Print-Ready CMYK Export */}
          {step === 7 && (
            <div className="space-y-5">
              {/* Table Style Picker */}
              <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                  <Table2 className="h-4 w-4 text-sky-700" />
                  <span>الخطوة 7: شكل الجداول وعرض الإحصائيات ومخرجات الطباعة CMYK</span>
                </h2>

                <div>
                  <label className="mb-2 block text-xs font-extrabold text-black">
                    اختيار تصميم الجداول
                  </label>
                  <div className="grid gap-2.5 md:grid-cols-3 xl:grid-cols-5">
                    {TABLE_STYLE_OPTIONS.map((ts) => {
                      const selected = config.tableStyle === ts.id;
                      return (
                        <button
                          key={ts.id}
                          type="button"
                          onClick={() => patchConfig({ tableStyle: ts.id })}
                          className={`rounded-xl border-2 p-3 text-right transition cursor-pointer ${
                            selected
                              ? 'border-sky-700 bg-sky-50/70'
                              : 'border-slate-200 bg-white hover:border-sky-400'
                          }`}
                        >
                          <div className="mb-2 space-y-1">
                            <div
                              className="h-2.5 w-full rounded-sm"
                              style={{
                                backgroundColor:
                                  ts.id === 'minimal_lines' ? 'transparent' : activeTheme.primary,
                                borderBottom:
                                  ts.id === 'minimal_lines'
                                    ? `2px solid ${activeTheme.primary}`
                                    : undefined,
                              }}
                            />
                            <div
                              className={`h-2 w-full rounded-sm ${
                                ts.id === 'bordered_grid' || ts.id === 'dense_audit'
                                  ? 'border border-slate-400'
                                  : ''
                              }`}
                              style={{
                                backgroundColor:
                                  ts.id === 'executive_striped' || ts.id === 'modern_cards'
                                    ? activeTheme.softBg
                                    : '#ffffff',
                              }}
                            />
                            <div
                              className={`h-2 w-full rounded-sm ${
                                ts.id === 'bordered_grid' || ts.id === 'dense_audit'
                                  ? 'border border-slate-400'
                                  : 'border-b border-slate-300'
                              }`}
                            />
                          </div>
                          <div className="text-[11px] font-extrabold text-black">{ts.nameAr}</div>
                          <div className="mt-0.5 text-[10px] font-medium text-neutral-700">
                            {ts.descAr}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Statistics Display & Charts */}
                <div className="grid gap-4 pt-3 border-t border-slate-200 md:grid-cols-2">
                  <div className="space-y-2.5">
                    <label className="flex items-center gap-1.5 text-xs font-extrabold text-black">
                      <BarChart3 className="h-4 w-4 text-sky-700" />
                      <span>أسلوب عرض الإحصائيات والرسوم البيانية</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'cards', label: 'بطاقات بارزة' },
                          { id: 'compact_bar', label: 'شريط مضغوط' },
                          { id: 'none', label: 'إخفاء البطاقات' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => patchConfig({ statsStyle: st.id })}
                          className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                            config.statsStyle === st.id
                              ? 'border-sky-700 bg-sky-700 text-white'
                              : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.showCableChart}
                          onChange={(e) => patchConfig({ showCableChart: e.target.checked })}
                          className="h-3.5 w-3.5 accent-sky-700"
                        />
                        <span>رسم بياني لتوزيع الكوابل (النحاس مقابل الألياف)</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.showBuildingsChart}
                          onChange={(e) => patchConfig({ showBuildingsChart: e.target.checked })}
                          className="h-3.5 w-3.5 accent-sky-700"
                        />
                        <span>رسم بياني لتوزيع النقاط الشبكية حسب المباني</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.showDevicesChart}
                          onChange={(e) => patchConfig({ showDevicesChart: e.target.checked })}
                          className="h-3.5 w-3.5 accent-sky-700"
                        />
                        <span>رسم بياني لتصنيف الأجهزة والمعدات</span>
                      </label>
                    </div>
                  </div>

                  {/* Sections Included */}
                  <div className="space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-extrabold text-black">
                      <Layers className="h-4 w-4 text-sky-700" />
                      <span>أقسام وجداول التقرير المُدرجة</span>
                    </label>
                    <div className="grid grid-cols-1 gap-1.5 text-xs font-bold">
                      {[
                        { key: 'includeExecutiveSections', label: 'النصوص التحليلية والملخص التنفيذي (من الوكيل الداخلي)' },
                        { key: 'includeBuildingsTable', label: 'جدول بيانات الجهات والمباني وإجمالي الأمتار' },
                        { key: 'includeRoomsPointsTable', label: 'جدول الغرف وعدد النقاط الشبكية والأمتار لكل غرفة' },
                        { key: 'includeFiberSwitchesTable', label: 'تقارير تمديدات الألياف واتصال سويتش بسويتش' },
                        { key: 'includeBomTable', label: 'جدول حصر الكميات والمواد (BOM) ولفات 305م' },
                        {
                          key: 'includeNetworkScanTable',
                          label: `نتائج فحص ومسح الشبكة (${latestNetworkScan?.devices.length ?? 0} جهاز مكتشف)`,
                        },
                      ].map((sec) => (
                        <label key={sec.key} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(config[sec.key as keyof ReportWizardConfig])}
                            onChange={(e) =>
                              patchConfig({ [sec.key]: e.target.checked } as Partial<ReportWizardConfig>)
                            }
                            className="h-3.5 w-3.5 accent-sky-700"
                          />
                          <span>{sec.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Commercial Print CMYK Export Box */}
              <div className="rounded-2xl border-2 border-sky-700 bg-gradient-to-l from-sky-50 via-white to-indigo-50 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-extrabold text-sky-950">
                      <Printer className="h-5 w-5 text-sky-700" />
                      <span>إعدادات تصدير PDF للطباعة الاحترافية بألوان CMYK</span>
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-neutral-800">
                      يحوّل المحرك الداخلي كل صفحة ومخطط إلى فضاء ألوان <span className="font-mono-tech font-bold">DeviceCMYK</span> حقيقي وفق <span className="font-mono-tech font-bold">FOGRA39 (ISO Coated v2 • TIL ≤ 300%)</span> مع الحفاظ على النصوص السوداء في قناة K الصافية لضمان أعلى حدة طباعة.
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => patchConfig({ colorProfile: 'cmyk_fogra39' })}
                    className={`rounded-xl border-2 p-3.5 text-right transition cursor-pointer ${
                      config.colorProfile === 'cmyk_fogra39'
                        ? 'border-sky-700 bg-white shadow-xs'
                        : 'border-slate-200 bg-white/60 hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-black">
                        طباعة احترافية بألوان CMYK (FOGRA39 • 300% TIL)
                      </span>
                      <span className="font-mono-tech rounded bg-sky-800 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                        CMYK
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] font-medium text-neutral-700">
                      ملف PDF 1.4 حقيقي بفضاء /DeviceCMYK + OutputIntent GTS_PDFX + ضغط FlateDecode بدون فقدان جودة.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => patchConfig({ colorProfile: 'rgb_screen' })}
                    className={`rounded-xl border-2 p-3.5 text-right transition cursor-pointer ${
                      config.colorProfile === 'rgb_screen'
                        ? 'border-sky-700 bg-white shadow-xs'
                        : 'border-slate-200 bg-white/60 hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-black">
                        نسخة عرض رقمي سريعة (RGB Screen PDF)
                      </span>
                      <span className="font-mono-tech rounded bg-slate-700 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                        RGB
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] font-medium text-neutral-700">
                      مناسبة للمعاينة السريعة والمشاركة عبر البريد الإلكتروني بحجم أصغر.
                    </p>
                  </button>
                </div>

                {config.colorProfile === 'cmyk_fogra39' && (
                  <label className="flex items-center gap-2 text-xs font-bold text-black cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.includeCropMarksAndBleed}
                      onChange={(e) => patchConfig({ includeCropMarksAndBleed: e.target.checked })}
                      className="h-4 w-4 accent-sky-700"
                    />
                    <span>
                      إضافة هوامش الأمان وعلامات القص للمطابع (3mm BleedBox + TrimBox + CMYK Crop Marks)
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-200">
                  <div className="text-xs font-bold text-slate-800">
                    الحالة الحالية:{' '}
                    <span
                      className={
                        config.approvalStatus === 'approved' ? 'text-emerald-800' : 'text-amber-800'
                      }
                    >
                      {config.approvalStatus === 'approved'
                        ? '✓ التقرير معتمد للطباعة النهائية'
                        : 'لم يُعتمد بعد (يمكنك اعتماده من لوحة الوكيل الداخلي)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleExportPdf()}
                    className="flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {exporting
                        ? 'جارٍ توليد ملف PDF...'
                        : config.colorProfile === 'cmyk_fogra39'
                        ? 'تصدير التقرير الآن بصيغة PDF CMYK للطباعة'
                        : 'تصدير التقرير الآن بصيغة PDF'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Wizard Step Navigation Bar */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-300 bg-white px-4 py-3 shadow-2xs">
            <button
              type="button"
              disabled={step <= 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-extrabold text-black hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
              <span>الخطوة السابقة</span>
            </button>

            <span className="font-mono-tech text-xs font-extrabold text-slate-700">
              الخطوة {step} من 7 — {WIZARD_STEPS[step - 1].title}
            </span>

            {step < 7 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(7, s + 1))}
                className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-sky-800 cursor-pointer"
              >
                <span>الخطوة التالية</span>
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportPdf()}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>تصدير PDF CMYK</span>
              </button>
            )}
          </div>
        </div>

        {/* Left Side Panel (RTL): Compact Live Preview + Built-In Internal Report Agent & Skills */}
        <aside className="flex w-[400px] shrink-0 flex-col border-r border-slate-300 bg-white overflow-hidden">
          {/* Compact Live Preview Strip (visible when not on Step 6 full preview) */}
          {step !== 6 && (
            <div className="shrink-0 border-b border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-black">
                <span className="flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-sky-700" />
                  <span>معاينة فورية حية ({step <= 3 ? 'الغلاف' : 'الصفحة'})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setStep(6)}
                  className="text-[10.5px] font-bold text-sky-800 hover:underline cursor-pointer"
                >
                  تكبير المعاينة ↗
                </button>
              </div>
              <div className="flex justify-center rounded-xl border border-slate-300 bg-slate-200/70 p-2">
                <canvas
                  ref={previewCanvasRef}
                  className="max-h-44 max-w-full rounded border border-slate-300 bg-white shadow-sm"
                />
              </div>
            </div>
          )}

          {/* Internal Report Agent Header + Tabs */}
          <div className="shrink-0 border-b border-slate-200 bg-indigo-950 px-3.5 py-2.5 text-white space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-sky-300" />
                <span className="text-xs font-extrabold">الوكيل الداخلي لكتابة ومراجعة التقارير</span>
              </div>
              <span className="font-mono-tech rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                {review.score}/100
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1 rounded-lg bg-white/10 p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setAgentTab('review')}
                className={`rounded-md py-1 transition cursor-pointer ${
                  agentTab === 'review' ? 'bg-white text-indigo-950' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                المراجعة
              </button>
              <button
                type="button"
                onClick={() => setAgentTab('draft')}
                className={`rounded-md py-1 transition cursor-pointer ${
                  agentTab === 'draft' ? 'bg-white text-indigo-950' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                المسودة
              </button>
              <button
                type="button"
                onClick={() => setAgentTab('skills')}
                className={`rounded-md py-1 transition cursor-pointer ${
                  agentTab === 'skills' ? 'bg-white text-indigo-950' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                المهارات ({config.activeSkillIds.length})
              </button>
              <button
                type="button"
                onClick={() => setAgentTab('archive')}
                className={`rounded-md py-1 transition cursor-pointer ${
                  agentTab === 'archive' ? 'bg-white text-indigo-950' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                المحفوظات ({archiveEntries.length})
              </button>
            </div>
          </div>

          {/* Agent Tab Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
            {/* TAB 1: REVIEW & APPROVAL GATE */}
            {agentTab === 'review' && (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-black">
                      مؤشر جاهزية التقرير للاعتماد
                    </span>
                    <span
                      className={`font-mono-tech text-sm font-black ${
                        review.score >= 85
                          ? 'text-emerald-700'
                          : review.score >= 70
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {review.score} / 100
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full transition-all ${
                        review.score >= 85
                          ? 'bg-emerald-600'
                          : review.score >= 70
                          ? 'bg-amber-500'
                          : 'bg-rose-600'
                      }`}
                      style={{ width: `${review.score}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 flex justify-between">
                      <span>الهوية والغلاف</span>
                      <span className="font-mono-tech text-sky-800">{review.pillarScores.identity}/25</span>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 flex justify-between">
                      <span>الدقة الهندسية</span>
                      <span className="font-mono-tech text-sky-800">{review.pillarScores.engineering}/25</span>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 flex justify-between">
                      <span>المخططات المرسومة</span>
                      <span className="font-mono-tech text-sky-800">{review.pillarScores.blueprints}/25</span>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 flex justify-between">
                      <span>التحرير وCMYK</span>
                      <span className="font-mono-tech text-sky-800">{review.pillarScores.editorialPrint}/25</span>
                    </div>
                  </div>
                  <p className="text-[10.5px] font-semibold text-neutral-800">{review.summaryAr}</p>
                </div>

                {/* Review Findings + One-Click Auto-Fix */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-black">
                      ملاحظات مراجعة الوكيل ({review.issues.length})
                    </span>
                    {review.issues.some((i) => i.autoFixAction) && (
                      <button
                        type="button"
                        onClick={handleAutoFixAll}
                        className="flex items-center gap-1 rounded-lg bg-indigo-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-indigo-800 cursor-pointer"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>إصلاح تلقائي شامل</span>
                      </button>
                    )}
                  </div>

                  {review.issues.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-[11px] font-bold text-emerald-950">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>ممتاز! لم يرصد الوكيل أي ملاحظات؛ التقرير جاهز للاعتماد والطباعة.</span>
                    </div>
                  ) : (
                    review.issues.map((iss) => (
                      <div
                        key={iss.id}
                        className={`rounded-xl border p-2.5 space-y-1.5 ${
                          iss.severity === 'critical'
                            ? 'border-rose-300 bg-rose-50/70'
                            : iss.severity === 'warning'
                            ? 'border-amber-300 bg-amber-50/70'
                            : 'border-sky-200 bg-sky-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-black">{iss.title}</span>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                              iss.severity === 'critical'
                                ? 'bg-rose-700 text-white'
                                : iss.severity === 'warning'
                                ? 'bg-amber-600 text-white'
                                : 'bg-sky-700 text-white'
                            }`}
                          >
                            {iss.severity === 'critical'
                              ? 'حرج'
                              : iss.severity === 'warning'
                              ? 'تحذير'
                              : 'تحسين'}
                          </span>
                        </div>
                        <p className="text-[10.5px] font-medium text-neutral-800">{iss.detail}</p>
                        {iss.autoFixAction && (
                          <button
                            type="button"
                            onClick={() => handleAutoFixSingle(iss.autoFixAction!)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-400 bg-white px-2 py-0.5 text-[10px] font-extrabold text-indigo-900 hover:bg-indigo-700 hover:text-white cursor-pointer"
                          >
                            <Wand2 className="h-3 w-3" />
                            <span>إصلاح تلقائي</span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Formal Approval Gate */}
                <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/50 p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-950">
                    <Award className="h-4 w-4 text-emerald-700" />
                    <span>بوابة الاعتماد النهائي للتقرير</span>
                  </div>
                  <textarea
                    rows={2}
                    value={config.approvalNotes}
                    onChange={(e) => patchConfig({ approvalNotes: e.target.value })}
                    placeholder="ملاحظات المراجع أو توجيه الاعتماد..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleApproveReport}
                      className="flex items-center justify-center gap-1 rounded-xl bg-emerald-700 py-2 text-[11px] font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      <span>اعتماد التقرير نهائياً</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => patchConfig({ approvalStatus: 'changes_requested' })}
                      className="rounded-xl border border-amber-400 bg-amber-50 py-2 text-[11px] font-extrabold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      إعادة للتعديل
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: INTERNAL AGENT DRAFTING & CHAT */}
            {agentTab === 'draft' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleRegenerateDraft}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-3 py-2 text-[11px] font-extrabold text-white hover:bg-indigo-800 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>توليد/تحديث المسودة من المخططات</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      patchConfig({
                        sections: [
                          ...config.sections,
                          {
                            id: `sec-custom-${Date.now()}`,
                            title: `${config.sections.length + 1}. قسم مخصص جديد`,
                            content: 'اكتب محتوى القسم أو اطلب من الوكيل صياغته...',
                            skillId: 'editorial-qa',
                            updatedAtIso: new Date().toISOString(),
                            isCustom: true,
                            userEdited: true,
                          },
                        ],
                      })
                    }
                    title="إضافة قسم جديد"
                    className="rounded-xl border border-slate-300 bg-slate-50 p-2 text-black hover:bg-sky-50 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {/* Editable Sections */}
                <div className="space-y-2">
                  {config.sections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                            sec.isCustom || sec.id.startsWith('sec-custom-')
                              ? 'bg-indigo-100 text-indigo-900'
                              : sec.userEdited
                              ? 'bg-amber-100 text-amber-950'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {sec.isCustom || sec.id.startsWith('sec-custom-')
                            ? 'قسم مخصص (محفوظ)'
                            : sec.userEdited
                            ? 'معدّل يدوياً (محمي من التغيير)'
                            : '✓ متزامن تلقائياً مع المخطط'}
                        </span>
                        {sec.userEdited && !sec.isCustom && !sec.id.startsWith('sec-custom-') && (
                          <button
                            type="button"
                            onClick={() => handleRestoreAutoSection(sec.id)}
                            title="استعادة النص التلقائي المحدّث من المخطط الهندسي"
                            className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-sky-900 hover:bg-sky-700 hover:text-white cursor-pointer"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            <span>استعادة من المخطط</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sec.title}
                          onChange={(e) => {
                            const next = config.sections.map((s, i) =>
                              i === idx
                                ? {
                                    ...s,
                                    title: e.target.value,
                                    userEdited: true,
                                    updatedAtIso: new Date().toISOString(),
                                  }
                                : s
                            );
                            patchConfig({ sections: next });
                          }}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-extrabold text-black"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            patchConfig({
                              sections: config.sections.filter((s) => s.id !== sec.id),
                            })
                          }
                          title="حذف القسم"
                          className="rounded-lg p-1 text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={sec.content}
                        onChange={(e) => {
                          const next = config.sections.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  content: e.target.value,
                                  userEdited: true,
                                  updatedAtIso: new Date().toISOString(),
                                }
                              : s
                          );
                          patchConfig({ sections: next });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[10.5px] font-medium leading-relaxed text-black"
                      />
                    </div>
                  ))}
                </div>

                {/* Internal Agent Interactive Chat */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5 space-y-2">
                  <div className="text-[11px] font-extrabold text-indigo-950">
                    محادثة وأوامر الوكيل الداخلي
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      'اكتب المسودة',
                      'اختصر للقيادة',
                      'أضف قسم المخاطر',
                      'فعّل طباعة CMYK',
                      'أصلح الملاحظات',
                      'اعتمد التقرير',
                    ].map((quickCmd) => (
                      <button
                        key={quickCmd}
                        type="button"
                        onClick={() => handleRunAgentCommand(quickCmd)}
                        className="rounded-full border border-indigo-300 bg-white px-2 py-0.5 text-[9.5px] font-bold text-indigo-950 hover:bg-indigo-700 hover:text-white cursor-pointer"
                      >
                        {quickCmd}
                      </button>
                    ))}
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                    {agentMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-lg px-2.5 py-1.5 text-[10.5px] leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-sky-700 text-white font-bold mr-6'
                            : 'bg-white border border-slate-200 text-black font-medium ml-4'
                        }`}
                      >
                        {msg.text}
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRunAgentCommand();
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={agentInput}
                      onChange={(e) => setAgentInput(e.target.value)}
                      placeholder="اطلب من الوكيل (مثال: راجع التقرير أو اختصر الملخص)..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-indigo-700 px-2.5 py-1.5 text-white hover:bg-indigo-800 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </>
            )}

            {/* TAB 3: PROFESSIONAL REPORT WRITING SKILLS */}
            {agentTab === 'skills' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-black">
                    <BookOpen className="h-4 w-4 text-sky-700" />
                    <span>مهارات كتابة التقارير المهنية المفعّلة</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadSkillMarkdown}
                    className="flex items-center gap-1 rounded-lg border border-sky-600 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-950 hover:bg-sky-700 hover:text-white cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    <span>تصدير SKILL.md</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {PROFESSIONAL_REPORT_SKILLS.map((sk) => {
                    const enabled = config.activeSkillIds.includes(sk.id);
                    return (
                      <div
                        key={sk.id}
                        className={`rounded-xl border p-2.5 space-y-1.5 transition ${
                          enabled ? 'border-sky-400 bg-sky-50/50' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <label className="flex items-start justify-between gap-2 cursor-pointer">
                          <div className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...config.activeSkillIds, sk.id]
                                  : config.activeSkillIds.filter((id) => id !== sk.id);
                                patchConfig({ activeSkillIds: next });
                              }}
                              className="mt-0.5 h-3.5 w-3.5 accent-sky-700"
                            />
                            <div>
                              <div className="text-[11px] font-extrabold text-black">{sk.nameAr}</div>
                              <div className="text-[10px] font-medium text-neutral-700">
                                {sk.descriptionAr}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono-tech shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            {sk.badge}
                          </span>
                        </label>
                        <ul className="mr-5 list-disc space-y-0.5 text-[10px] font-medium text-slate-800">
                          {sk.rulesAr.map((rule) => (
                            <li key={rule}>{rule}</li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 space-y-2">
                  <label className="block text-[11px] font-extrabold text-black">
                    مهارات وتوجيهات خاصة إضافية (تُطبق عند صياغة التقرير)
                  </label>
                  <textarea
                    rows={3}
                    value={config.customSkillInstructions}
                    onChange={(e) => patchConfig({ customSkillInstructions: e.target.value })}
                    placeholder="مثال: التركيز على جاهزية غرف السيرفرات وتأمين مسار ألياف رديف للمبنى الرئيسي..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black"
                  />
                  <button
                    type="button"
                    onClick={handleRegenerateDraft}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-700 py-1.5 text-[11px] font-extrabold text-white hover:bg-sky-800 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>تطبيق المهارات وإعادة صياغة المسودة</span>
                  </button>
                </div>
              </>
            )}

            {/* TAB 4: EXPORTED REPORTS ARCHIVE QUICK LIST */}
            {agentTab === 'archive' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-black">
                    <Archive className="h-4 w-4 text-indigo-700" />
                    <span>محفوظات التقارير ({archiveEntries.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudioView('archive')}
                    className="rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 text-[10px] font-extrabold text-indigo-950 hover:bg-indigo-700 hover:text-white cursor-pointer"
                  >
                    عرض كامل ↗
                  </button>
                </div>

                {archiveEntries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-[11px] font-medium text-neutral-700">
                    لم يتم تصدير أي تقرير بعد. عند التصدير بصيغة PDF سيُحفظ التقرير تلقائياً هنا.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {archiveEntries.slice(0, 12).map((entry) => {
                      const matchesLive = entry.engineeringFingerprint === liveFingerprint;
                      return (
                        <div
                          key={entry.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-extrabold text-black truncate">
                                {entry.reportTitle}
                              </div>
                              <div className="font-mono-tech text-[9.5px] font-semibold text-sky-900 truncate">
                                {entry.fileName}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-black ${
                                entry.colorProfile === 'cmyk_fogra39'
                                  ? 'bg-sky-800 text-white'
                                  : 'bg-slate-700 text-white'
                              }`}
                            >
                              {entry.colorProfile === 'cmyk_fogra39' ? 'CMYK' : 'RGB'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-bold text-slate-600">
                            <span>{formatArchiveDateTimeAr(entry.exportedAt)}</span>
                            <span className="font-mono-tech">
                              {entry.pageCount}ص • {formatDecimal((entry.byteLength || 0) / 1024, 0)}KB
                            </span>
                          </div>
                          <div
                            className={`text-[9.5px] font-extrabold ${
                              matchesLive ? 'text-emerald-800' : 'text-amber-800'
                            }`}
                          >
                            {matchesLive
                              ? '✓ متطابق مع المخطط الحالي'
                              : '⚠ تم تعديل المخطط بعد التصدير'}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 pt-1">
                            <button
                              type="button"
                              onClick={() => handleOpenArchivedReport(entry, true)}
                              className="flex-1 rounded-lg bg-emerald-700 px-2 py-1 text-[9.5px] font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
                            >
                              فتح وتحديث
                            </button>
                            <button
                              type="button"
                              disabled={exporting}
                              onClick={() => void handleExportPdf(entry.configSnapshot, 'إعادة تصدير')}
                              className="rounded-lg bg-sky-800 px-2 py-1 text-[9.5px] font-extrabold text-white hover:bg-sky-900 disabled:opacity-50 cursor-pointer"
                            >
                              PDF ⬇
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteArchivedReport(entry.id)}
                              title="حذف"
                              className="rounded-lg border border-rose-200 bg-white p-1 text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
      )}
    </div>
  );
};
