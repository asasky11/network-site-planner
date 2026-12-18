import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Building2,
  Cable,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Image as ImageIcon,
  Network,
  PenTool,
  Printer,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { handoverApi } from '../services/api';
import {
  HandoverFieldCheckItem,
  HandoverPointsOperationalStatus,
  SiteHandoverFormRecord,
} from '../types/network';
import {
  createDefaultSiteHandoverForm,
  createPerSiteHandoverForms,
  exportMultipleSiteHandoverPdf,
  exportSiteHandoverPdf,
  extractSiteHandoverPlanMetrics,
  generateHandoverDigitalSeal,
  loadEntityReportLogo,
  printMultipleSiteHandoverSheets,
  printSiteHandoverSheet,
  renderSiteHandoverSheetToCanvas,
  syncHandoverFormWithFloorplan,
  verifyHandoverDigitalSeal,
} from '../utils/siteHandover';
import { ensureTransparentLogoDataUrl } from '../utils/logoTransparency';
import { formatDecimal } from '../utils/numberFormat';

const LOCAL_ARCHIVE_PREFIX = 'netplan-site-handover-archive-v1:';

function getLocalArchiveKey(entityId: string | null, siteCode: string): string {
  return `${LOCAL_ARCHIVE_PREFIX}${entityId || siteCode || 'default'}`;
}

function loadLocalHandoverArchive(entityId: string | null, siteCode: string): SiteHandoverFormRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getLocalArchiveKey(entityId, siteCode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SiteHandoverFormRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalHandoverArchive(
  entityId: string | null,
  siteCode: string,
  records: SiteHandoverFormRecord[]
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      getLocalArchiveKey(entityId, siteCode),
      JSON.stringify(records.slice(0, 60))
    );
  } catch {
    // ignore quota errors
  }
}

export const SiteHandoverFormPage: React.FC = () => {
  const activeEntityId = usePlannerStore((s) => s.activeEntityId);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const activeSubFacilityId = usePlannerStore((s) => s.activeSubFacilityId);
  const sites = usePlannerStore((s) => s.sites);
  const currentUser = usePlannerStore((s) => s.currentUser);

  // Per-site handover form scope: defaults to the active building/site so each site issues its own form
  const [selectedSiteScope, setSelectedSiteScope] = useState<string>(
    () => activeSubFacilityId || subFacilities[0]?.id || 'all'
  );

  const effectiveSiteScope = useMemo(() => {
    if (selectedSiteScope === 'all') return 'all';
    if (subFacilities.some((sf) => sf.id === selectedSiteScope)) return selectedSiteScope;
    return activeSubFacilityId && subFacilities.some((sf) => sf.id === activeSubFacilityId)
      ? activeSubFacilityId
      : subFacilities[0]?.id || 'all';
  }, [selectedSiteScope, subFacilities, activeSubFacilityId]);

  const projectCtx = useMemo(
    () => ({
      entityId: activeEntityId,
      subFacilityId: effectiveSiteScope === 'all' ? null : effectiveSiteScope,
      facility,
      subFacilities,
      sites,
    }),
    [activeEntityId, effectiveSiteScope, facility, subFacilities, sites]
  );

  const liveMetrics = useMemo(() => extractSiteHandoverPlanMetrics(projectCtx), [projectCtx]);
  const defaultTechnicianName =
    currentUser?.fullName || currentUser?.username || facility.contactEngineer || '';

  const [form, setForm] = useState<SiteHandoverFormRecord>(() =>
    createDefaultSiteHandoverForm(projectCtx, {
      fillMode: 'digital_filled',
      technicianName: defaultTechnicianName,
    })
  );
  const draftsByScopeRef = useRef<Record<string, SiteHandoverFormRecord>>({});

  const [rightTab, setRightTab] = useState<'preview' | 'archive'>('preview');
  const [savedForms, setSavedForms] = useState<SiteHandoverFormRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfProfile, setPdfProfile] = useState<'cmyk_fogra39' | 'rgb_screen'>('cmyk_fogra39');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [logoStatus, setLogoStatus] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const prevEntityRef = useRef<string | null>(activeEntityId);

  // Reset form cleanly when user switches to a different entity workspace
  useEffect(() => {
    if (prevEntityRef.current !== activeEntityId) {
      prevEntityRef.current = activeEntityId;
      draftsByScopeRef.current = {};
      const nextScope = activeSubFacilityId || subFacilities[0]?.id || 'all';
      setSelectedSiteScope(nextScope);
      setForm(
        createDefaultSiteHandoverForm(
          {
            entityId: activeEntityId,
            subFacilityId: nextScope === 'all' ? null : nextScope,
            facility,
            subFacilities,
            sites,
          },
          {
            fillMode: 'digital_filled',
            technicianName: defaultTechnicianName,
          }
        )
      );
      setNotice(null);
    }
  }, [activeEntityId, activeSubFacilityId, facility, subFacilities, sites, defaultTechnicianName]);

  const savedBySiteId = useMemo(() => {
    const map: Record<string, SiteHandoverFormRecord> = {};
    for (const rec of savedForms) {
      const key = rec.subFacilityId || 'all';
      if (!map[key]) map[key] = rec;
    }
    return map;
  }, [savedForms]);

  const handleSelectSiteScope = (nextScope: string) => {
    if (nextScope === effectiveSiteScope) return;
    // Preserve current site draft in memory before switching
    draftsByScopeRef.current[effectiveSiteScope] = form;
    setSelectedSiteScope(nextScope);
    const nextCtx = {
      entityId: activeEntityId,
      subFacilityId: nextScope === 'all' ? null : nextScope,
      facility,
      subFacilities,
      sites,
    };
    const existingDraft = draftsByScopeRef.current[nextScope];
    const savedForSite = savedBySiteId[nextScope];
    if (existingDraft) {
      setForm(syncHandoverFormWithFloorplan(existingDraft, nextCtx));
    } else if (savedForSite) {
      setForm(savedForSite);
    } else {
      setForm(
        createDefaultSiteHandoverForm(nextCtx, {
          fillMode: form.fillMode,
          technicianName: form.technicianName || defaultTechnicianName,
          logoOverride: form.logoDataUrl,
        })
      );
    }
    setNotice(null);
  };

  const buildAllSitesHandoverRecords = useCallback(() => {
    const mergedExisting: Record<string, SiteHandoverFormRecord> = { ...savedBySiteId };
    Object.entries(draftsByScopeRef.current).forEach(([k, v]) => {
      if (k !== 'all') mergedExisting[k] = v;
    });
    if (effectiveSiteScope !== 'all') {
      mergedExisting[effectiveSiteScope] = form;
    }
    return createPerSiteHandoverForms(
      { entityId: activeEntityId, facility, subFacilities, sites },
      {
        fillMode: form.fillMode,
        technicianName: form.technicianName || defaultTechnicianName,
        logoOverride: form.logoDataUrl,
        existingBySiteId: mergedExisting,
      }
    );
  }, [
    activeEntityId,
    defaultTechnicianName,
    effectiveSiteScope,
    facility,
    form,
    savedBySiteId,
    sites,
    subFacilities,
  ]);

  const handlePrintAllSites = async () => {
    setPrinting(true);
    try {
      const records = buildAllSitesHandoverRecords();
      await printMultipleSiteHandoverSheets(records);
      setNotice({
        kind: 'ok',
        text: `تم تجهيز طباعة ${records.length} نماذج مسح ميداني وتسليم (نموذج A4 مستقل لكل موقع).`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر تجهيز طباعة جميع المواقع',
      });
    } finally {
      setPrinting(false);
    }
  };

  const handleExportAllSitesPdf = async () => {
    setExportingPdf(true);
    try {
      const records = buildAllSitesHandoverRecords();
      const res = await exportMultipleSiteHandoverPdf(records, pdfProfile);
      setNotice({
        kind: 'ok',
        text: `تم تصدير ${res.pageCount} نماذج تسليم (صفحة A4 لكل موقع) في ملف ${res.filename} (${res.colorSpace}).`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر تصدير ملف PDF لجميع المواقع',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  // Load saved handover forms archive (SQLite API with localStorage fallback)
  const loadArchive = useCallback(async () => {
    setArchiveLoading(true);
    const localList = loadLocalHandoverArchive(activeEntityId, facility.siteCode);
    try {
      const res = await handoverApi.list(activeEntityId || undefined);
      const serverRecords = Array.isArray(res.records) ? res.records : [];
      const mergedMap = new Map<string, SiteHandoverFormRecord>();
      for (const r of localList) mergedMap.set(r.id, r);
      for (const r of serverRecords) mergedMap.set(r.id, r);
      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
      );
      setSavedForms(merged);
      saveLocalHandoverArchive(activeEntityId, facility.siteCode, merged);
    } catch {
      setSavedForms(localList);
    } finally {
      setArchiveLoading(false);
    }
  }, [activeEntityId, facility.siteCode]);

  useEffect(() => {
    void loadArchive();
  }, [loadArchive]);

  // Live A4 preview canvas render whenever form changes or preview tab becomes visible
  useEffect(() => {
    if (rightTab !== 'preview') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void renderSiteHandoverSheetToCanvas(canvas, form, 'preview');
    }, 45);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form, rightTab]);

  const sealVerification = useMemo(() => verifyHandoverDigitalSeal(form), [form]);
  const isPlanSynced = form.engineeringFingerprint === liveMetrics.engineeringFingerprint;

  const updateForm = useCallback(
    (patch: Partial<SiteHandoverFormRecord>) => {
      setForm((prev) => ({
        ...prev,
        ...patch,
        updatedAt: new Date().toISOString(),
      }));
    },
    []
  );

  const handleModeSwitch = (mode: 'print_blank' | 'digital_filled') => {
    setForm((prev) => {
      const today = new Date().toISOString().slice(0, 10);
      if (mode === 'print_blank') {
        return {
          ...prev,
          fillMode: 'print_blank',
          pointsOperationalStatus: 'unselected',
          fieldChecks: prev.fieldChecks.map((fc) => ({
            ...fc,
            actualValue: '',
            matched: 'pending',
            notes: '',
          })),
          beneficiaryNotes: '',
          directorName: '',
          directorSignatureDate: '',
          technicianSignatureDate: '',
          digitalSeal: null,
          updatedAt: new Date().toISOString(),
        };
      }
      const synced = syncHandoverFormWithFloorplan(
        {
          ...prev,
          fillMode: 'digital_filled',
          pointsOperationalStatus:
            prev.pointsOperationalStatus === 'unselected'
              ? 'working'
              : prev.pointsOperationalStatus,
          directorSignatureDate: prev.directorSignatureDate || today,
          technicianSignatureDate: prev.technicianSignatureDate || today,
          technicianName: prev.technicianName || defaultTechnicianName,
        },
        projectCtx
      );
      return synced;
    });
    setNotice({
      kind: 'ok',
      text:
        mode === 'print_blank'
          ? 'تم التحويل إلى وضع الطباعة اليدوية الفارغة مع إبقاء أرقام المخطط الهندسي وسطور الملاحظات الواسعة.'
          : 'تم التحويل إلى وضع التعبئة الرقمية بالمنصة — يمكنك تعبئة البيانات ثم اعتماد النموذج لإنشاء الختم الرقمي.',
    });
  };

  const handleSyncWithFloorplan = () => {
    setForm((prev) => {
      const refreshed = syncHandoverFormWithFloorplan(prev, projectCtx);
      const reportLogo = loadEntityReportLogo(activeEntityId, facility.siteCode);
      return {
        ...refreshed,
        logoDataUrl: refreshed.logoDataUrl || reportLogo,
      };
    });
    setNotice({
      kind: 'ok',
      text: 'تمت مزامنة أعداد النقاط والسويتشات والكبائن والمكاتب وحالة الفايبر مباشرة من واقع المخطط الهندسي.',
    });
  };

  const handleNewBlankForm = () => {
    setForm(
      createDefaultSiteHandoverForm(projectCtx, {
        fillMode: form.fillMode,
        technicianName: defaultTechnicianName,
        logoOverride: form.logoDataUrl,
      })
    );
    setNotice({ kind: 'ok', text: 'تم إنشاء نموذج مسح ميداني وتسليم موقع جديد برقم مرجعي حديث.' });
  };

  const handleUpdateFieldCheck = (
    key: HandoverFieldCheckItem['key'],
    patch: Partial<HandoverFieldCheckItem>
  ) => {
    setForm((prev) => ({
      ...prev,
      fieldChecks: prev.fieldChecks.map((item) =>
        item.key === key ? { ...item, ...patch } : item
      ),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleReloadReportLogo = () => {
    const logo = loadEntityReportLogo(activeEntityId, facility.siteCode);
    if (logo) {
      updateForm({ logoDataUrl: logo });
      setLogoStatus('تم استدعاء شعار الكيان تلقائياً من استوديو التقارير.');
    } else {
      setLogoStatus('لم يتم رفع شعار في استوديو التقارير بعد — يمكنك رفعه مباشرة هنا.');
    }
  };

  const handleUploadLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذر قراءة ملف الشعار'));
        reader.readAsDataURL(file);
      });
      const processed = await ensureTransparentLogoDataUrl(rawDataUrl, {
        removeSolidBackground: true,
        trimTransparentPadding: true,
        maxDimension: 840,
      });
      updateForm({ logoDataUrl: processed.dataUrl });
      setLogoStatus(
        processed.modified
          ? 'تم رفع الشعار وإزالة الخلفية تلقائياً (شفاف).'
          : 'تم رفع الشعار بشفافية كاملة.'
      );
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'فشل تحميل الشعار',
      });
    }
  };

  const persistFormRecord = async (record: SiteHandoverFormRecord) => {
    let saved = record;
    try {
      const res = await handoverApi.save(record);
      if (res?.record) saved = res.record;
    } catch {
      // Fallback to localStorage archive when offline/unauthenticated
    }
    setSavedForms((prev) => {
      const next = [saved, ...prev.filter((item) => item.id !== saved.id)];
      saveLocalHandoverArchive(activeEntityId, facility.siteCode, next);
      return next;
    });
    return saved;
  };

  const handleApproveAndSeal = async () => {
    if (!form.beneficiaryEntity.trim()) {
      setNotice({ kind: 'err', text: 'يرجى إدخال اسم الجهة المستفيدة قبل إنشاء الختم الرقمي.' });
      return;
    }
    if (form.pointsOperationalStatus === 'unselected') {
      setNotice({
        kind: 'warn',
        text: 'يرجى تحديد حالة النقاط في الموقع (تعمل أو لا تعمل) قبل إصدار الختم الرقمي.',
      });
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const issuer =
        currentUser?.fullName ||
        currentUser?.username ||
        form.technicianName ||
        facility.contactEngineer ||
        'NetPlan Platform';

      const preparedRecord: SiteHandoverFormRecord = {
        ...form,
        fillMode: 'digital_filled',
        technicianName: form.technicianName.trim() || issuer,
        technicianSignatureDate: form.technicianSignatureDate || today,
        directorSignatureDate: form.directorSignatureDate || today,
        createdBy: form.createdBy || issuer,
        updatedAt: nowIso,
      };

      const digitalSeal = generateHandoverDigitalSeal(preparedRecord, issuer, nowIso);
      const sealedRecord: SiteHandoverFormRecord = {
        ...preparedRecord,
        digitalSeal,
      };

      const persisted = await persistFormRecord(sealedRecord);
      setForm(persisted);
      setNotice({
        kind: 'ok',
        text: `تم اعتماد النموذج بنجاح وإنشاء الختم الرقمي الموثّق (${digitalSeal.sealCode}) وحفظه في سجل النماذج.`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر حفظ النموذج وإنشاء الختم الرقمي',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = async (target: SiteHandoverFormRecord = form) => {
    setPrinting(true);
    try {
      await printSiteHandoverSheet(target);
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر تجهيز الطباعة',
      });
    } finally {
      setPrinting(false);
    }
  };

  const handleExportPdf = async (target: SiteHandoverFormRecord = form) => {
    setExportingPdf(true);
    try {
      const res = await exportSiteHandoverPdf(target, pdfProfile);
      setNotice({
        kind: 'ok',
        text: `تم تصدير نموذج المسح الميداني بصيغة PDF (${res.filename} • ${res.colorSpace} • ${formatDecimal(
          res.byteLength / 1024,
          0
        )} KB).`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر تصدير ملف PDF',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDeleteSavedForm = async (id: string) => {
    try {
      await handoverApi.delete(id);
    } catch {
      // ignore if only stored locally
    }
    setSavedForms((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveLocalHandoverArchive(activeEntityId, facility.siteCode, next);
      return next;
    });
    setNotice({ kind: 'ok', text: 'تم حذف النموذج من السجل المحفوظ.' });
  };

  return (
    <div dir="rtl" className="flex flex-1 min-h-0 flex-col bg-slate-100 text-slate-900 overflow-hidden">
      {/* Top Action Header */}
      <div className="shrink-0 border-b border-slate-300 bg-white px-5 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-black text-slate-900">
                  نموذج المسح الميداني وتسليم الموقع
                </h1>
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-800">
                  تحت توقيع الجهة المستفيدة
                </span>
                {form.digitalSeal && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                      sealVerification.valid
                        ? 'bg-emerald-50 border border-emerald-300 text-emerald-800'
                        : 'bg-amber-50 border border-amber-300 text-amber-800'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {sealVerification.valid
                      ? `مختوم رقمياً: ${form.digitalSeal.sealCode}`
                      : 'تم تعديله بعد الختم — يحتاج إعادة اعتماد'}
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-600">
                سحب تلقائي لبيانات المخطط والمطابقة الميدانية • طباعة A4 مع سطور ملاحظات يدوية واسعة • ختم رقمي موثّق SHA-256 عند التعبئة بالمنصة
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Toggle */}
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => handleModeSwitch('print_blank')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition cursor-pointer ${
                  form.fillMode === 'print_blank'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Printer className="h-3.5 w-3.5 text-slate-700" />
                <span>للطباعة اليدوية</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('digital_filled')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition cursor-pointer ${
                  form.fillMode === 'digital_filled'
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>تعبئة بالمنصة + ختم رقمي</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleSyncWithFloorplan}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                isPlanSynced
                  ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  : 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
              title="تحديث أعداد النقاط والسويتشات والكبائن والمكاتب والفايبر من المخطط الهندسي"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isPlanSynced ? 'تحديث من المخطط' : 'المخطط تغيّر — حدّث الآن'}</span>
            </button>

            <button
              type="button"
              onClick={handleNewBlankForm}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-sky-700" />
              <span>نموذج جديد</span>
            </button>

            <button
              type="button"
              disabled={printing}
              onClick={() => void handlePrint(form)}
              className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-slate-900 disabled:opacity-50 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{printing ? 'جاري التجهيز...' : 'طباعة A4'}</span>
            </button>

            <div className="flex items-center rounded-lg border border-sky-300 bg-sky-50 overflow-hidden">
              <select
                value={pdfProfile}
                onChange={(e) =>
                  setPdfProfile(e.target.value as 'cmyk_fogra39' | 'rgb_screen')
                }
                aria-label="نمط ألوان PDF"
                className="bg-transparent px-2 py-1.5 text-[11px] font-extrabold text-sky-900 outline-none cursor-pointer"
              >
                <option value="cmyk_fogra39">CMYK طباعة</option>
                <option value="rgb_screen">RGB رقمي</option>
              </select>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportPdf(form)}
                className="flex items-center gap-1.5 bg-sky-700 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportingPdf ? 'جاري التصدير...' : 'تصدير PDF'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Per-Site Selector Bar (نموذج التسليم يصدر لكل موقع) + Multi-Site Batch Print/PDF */}
        {subFacilities.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-black text-teal-950 ml-1">
                <Building2 className="h-3.5 w-3.5 text-teal-700" />
                <span>الموقع المُصدَر له النموذج ({subFacilities.length}):</span>
              </span>
              {subFacilities.map((sub) => {
                const isSelected = effectiveSiteScope === sub.id;
                const hasSealed = Boolean(savedBySiteId[sub.id]?.digitalSeal);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelectSiteScope(sub.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                      isSelected
                        ? 'border-teal-700 bg-teal-700 text-white shadow-2xs'
                        : 'border-teal-200 bg-white text-teal-950 hover:bg-teal-100/70'
                    }`}
                  >
                    <span>{sub.name}</span>
                    <span
                      className={`font-mono text-[10px] rounded px-1 ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {sub.code}
                    </span>
                    {hasSealed && (
                      <ShieldCheck
                        className={`h-3.5 w-3.5 ${isSelected ? 'text-emerald-200' : 'text-emerald-600'}`}
                      />
                    )}
                  </button>
                );
              })}
              {subFacilities.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleSelectSiteScope('all')}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    effectiveSiteScope === 'all'
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>ملخص كامل الكيان</span>
                </button>
              )}
            </div>

            {subFacilities.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={printing}
                  onClick={() => void handlePrintAllSites()}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-400 bg-white px-2.5 py-1 text-[11px] font-extrabold text-teal-950 hover:bg-teal-700 hover:text-white disabled:opacity-50 transition cursor-pointer"
                  title="طباعة نموذج مسح ميداني وتسليم مستقل لكل موقع في الكيان"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>طباعة كل موقع ({subFacilities.length} صفحات)</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleExportAllSitesPdf()}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-800 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-teal-900 disabled:opacity-50 transition cursor-pointer"
                  title="تصدير ملف PDF واحد يحتوي على نموذج A4 مستقل لكل موقع"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>PDF لكل موقع ({subFacilities.length})</span>
                </button>
              </div>
            )}
          </div>
        )}

        {notice && (
          <div
            className={`mt-2.5 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-bold ${
              notice.kind === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : notice.kind === 'warn'
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.kind === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[11px] font-extrabold underline opacity-75 hover:opacity-100 cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}
      </div>

      {/* Main Split Workspace: Right = Form Builder, Left = Live A4 Preview & Saved Archive */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Right Pane: Structured Form Editor */}
        <div className="lg:col-span-6 xl:col-span-5 overflow-y-auto border-l border-slate-300 bg-slate-50 p-4 space-y-4">
          {/* 1. Official Entity Logo (Synced with Report Studio) */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-sky-700" />
                <h2 className="text-xs font-black text-slate-900">
                  شعار الكيان في ترويسة النموذج (مرتبط بشعار التقارير)
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleReloadReportLogo}
                  className="rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  استدعاء شعار التقارير
                </button>
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex items-center gap-1 rounded-md bg-sky-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  <span>رفع شعار</span>
                </button>
                {form.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      updateForm({ logoDataUrl: null });
                      setLogoStatus('تمت إزالة الشعار من النموذج الحالي.');
                    }}
                    className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    إزالة
                  </button>
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/svg+xml,image/webp,image/jpeg"
                  className="hidden"
                  onChange={handleUploadLogoFile}
                />
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-2.5">
              {form.logoDataUrl ? (
                <img
                  src={form.logoDataUrl}
                  alt="شعار الكيان"
                  className="h-12 max-w-[140px] object-contain"
                />
              ) : (
                <div className="flex h-12 w-28 items-center justify-center rounded-md border border-slate-200 bg-white text-[11px] font-bold text-slate-400">
                  بدون شعار
                </div>
              )}
              <div className="text-[11px] font-medium text-slate-600 leading-relaxed">
                <div>يظهر الشعار بخلفية شفافة كاملة في أعلى النموذج عند الطباعة أو التصدير.</div>
                {logoStatus && <div className="mt-0.5 font-bold text-teal-700">{logoStatus}</div>}
              </div>
            </div>
          </section>

          {/* 2. Beneficiary Entity & Linked Sites */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <Building2 className="h-4 w-4 text-teal-700" />
              <h2 className="text-xs font-black text-slate-900">
                أولاً: بيانات الجهة المستفيدة والمواقع المرتبطة بها
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-extrabold text-slate-700">الجهة المستفيدة</span>
                <input
                  type="text"
                  value={form.beneficiaryEntity}
                  onChange={(e) => updateForm({ beneficiaryEntity: e.target.value })}
                  placeholder="اسم الجهة المستفيدة من تأسيس الشبكات"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-teal-600 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-extrabold text-slate-700">اسم الموقع الرئيسي</span>
                <input
                  type="text"
                  value={form.siteName}
                  onChange={(e) => updateForm({ siteName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-teal-600 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-extrabold text-slate-700">
                  عدد المواقع المرتبطة بالجهة
                </span>
                <input
                  type="number"
                  min={1}
                  value={form.linkedSitesCount}
                  onChange={(e) =>
                    updateForm({ linkedSitesCount: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-teal-600 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-extrabold text-slate-700">رقم النموذج</span>
                <input
                  type="text"
                  value={form.formNumber}
                  onChange={(e) => updateForm({ formNumber: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:border-teal-600 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-extrabold text-slate-700">تاريخ المسح الميداني</span>
                <input
                  type="date"
                  value={form.surveyDate}
                  onChange={(e) => updateForm({ surveyDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-teal-600 outline-none"
                />
              </label>

              <div className="sm:col-span-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
                <span className="font-extrabold text-slate-900">المواقع المدرجة من المخطط: </span>
                {form.linkedSitesSummary || form.siteName}
              </div>
            </div>
          </section>

          {/* 3. Live Floorplan Summary KPIs & Field Verification Matching Table */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <Network className="h-4 w-4 text-sky-700" />
                <h2 className="text-xs font-black text-slate-900">
                  ثانياً: بيانات واقع المخطط واعتماد المطابقة الميدانية
                </h2>
              </div>
              <span className="rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-extrabold text-sky-800">
                مأخوذة مباشرة من المخطط
              </span>
            </div>

            {/* Quick KPI Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2">
                <div className="text-base font-black text-sky-900">
                  {form.plannedNetworkPointsCount}
                </div>
                <div className="text-[10px] font-extrabold text-sky-800">النقاط الشبكية</div>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-2">
                <div className="text-base font-black text-indigo-900">
                  {form.plannedSwitchesCount}
                </div>
                <div className="text-[10px] font-extrabold text-indigo-800">السويتشات</div>
              </div>
              <div className="rounded-lg border border-slate-300 bg-slate-100 p-2">
                <div className="text-base font-black text-slate-900">{form.plannedRacksCount}</div>
                <div className="text-[10px] font-extrabold text-slate-700">الكبائن (الراكات)</div>
              </div>
              <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-2">
                <div className="text-base font-black text-teal-900">
                  {form.plannedBeneficiaryOfficesCount}
                </div>
                <div className="text-[10px] font-extrabold text-teal-800">المكاتب المستفيدة</div>
              </div>
            </div>

            {/* Automatic Fiber Optic Indicator Banner */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                form.hasFiberExtension
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-extrabold">
                <Cable
                  className={`h-4 w-4 ${
                    form.hasFiberExtension ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                />
                <span>
                  تمديد كيبل الألياف البصرية (فايبر):{' '}
                  {form.hasFiberExtension
                    ? `✓ يوجد فايبر (${formatDecimal(form.fiberMeters, 1)} م • ${form.fiberLinksCount} مسار)`
                    : 'لا يوجد تمديد فايبر مسجل بالمخطط'}
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.hasFiberExtension}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((prev) => ({
                      ...prev,
                      hasFiberExtension: checked,
                      fieldChecks: prev.fieldChecks.map((fc) =>
                        fc.key === 'fiber'
                          ? {
                              ...fc,
                              plannedValue: checked ? Math.max(1, prev.fiberLinksCount) : 0,
                              plannedDetailAr: checked
                                ? `نعم — يوجد فايبر (${formatDecimal(prev.fiberMeters, 1)} م)`
                                : 'لا يوجد تمديد فايبر',
                              actualValue:
                                prev.fillMode === 'digital_filled'
                                  ? checked
                                    ? 'نعم (يوجد فايبر)'
                                    : 'لا يوجد'
                                  : fc.actualValue,
                            }
                          : fc
                      ),
                      updatedAt: new Date().toISOString(),
                    }));
                  }}
                  className="h-4 w-4 rounded accent-emerald-700 cursor-pointer"
                />
                <span>إشارة وجود فايبر</span>
              </label>
            </div>

            {/* Field Verification Rows */}
            <div className="space-y-2">
              {form.fieldChecks.map((item) => (
                <div
                  key={item.key}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-slate-900">{item.labelAr}</div>
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-sky-900">
                      المخطط: {item.plannedDetailAr || item.plannedValue}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={item.actualValue}
                      onChange={(e) =>
                        handleUpdateFieldCheck(item.key, { actualValue: e.target.value })
                      }
                      placeholder={
                        form.fillMode === 'print_blank'
                          ? 'يُترك فارغاً للكتابة الميدانية'
                          : 'العدد الفعلي ميدانياً'
                      }
                      className="sm:col-span-4 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 outline-none focus:border-teal-600"
                    />
                    <select
                      value={item.matched}
                      onChange={(e) =>
                        handleUpdateFieldCheck(item.key, {
                          matched: e.target.value as HandoverFieldCheckItem['matched'],
                        })
                      }
                      className="sm:col-span-3 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 outline-none focus:border-teal-600 cursor-pointer"
                    >
                      <option value="pending">غير محدد (طباعة)</option>
                      <option value="matched">✓ مطابق ميدانياً</option>
                      <option value="mismatch">✕ مختلف / فروقات</option>
                    </select>
                    <input
                      type="text"
                      value={item.notes}
                      onChange={(e) => handleUpdateFieldCheck(item.key, { notes: e.target.value })}
                      placeholder="ملاحظة المطابقة (اختياري)"
                      className="sm:col-span-5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Operational Status of Network Points (Working / Not Working) */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-teal-700" />
                <h2 className="text-xs font-black text-slate-900">
                  ثالثاً: حالة النقاط الشبكية في الموقع
                </h2>
              </div>
              {form.pointsOperationalStatus !== 'unselected' && (
                <button
                  type="button"
                  onClick={() => updateForm({ pointsOperationalStatus: 'unselected' })}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  تركها فارغة للطباعة
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    value: 'working' as HandoverPointsOperationalStatus,
                    title: 'تعمل',
                    desc: 'النقاط الشبكية تعمل وتم التحقق من جاهزيتها ميدانياً',
                    activeCls: 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200',
                    icon: CheckCircle2,
                    iconCls: 'text-emerald-600',
                  },
                  {
                    value: 'not_working' as HandoverPointsOperationalStatus,
                    title: 'لا تعمل',
                    desc: 'توجد نقاط متوقفة أو تحتاج استكمال/معالجة ميدانية',
                    activeCls: 'border-rose-600 bg-rose-50 text-rose-950 ring-2 ring-rose-200',
                    icon: XCircle,
                    iconCls: 'text-rose-600',
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = form.pointsOperationalStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateForm({ pointsOperationalStatus: opt.value })}
                    className={`flex items-start gap-2.5 rounded-xl border-2 p-3 text-right transition cursor-pointer ${
                      active
                        ? opt.activeCls
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 shrink-0 mt-0.5 ${active ? opt.iconCls : 'text-slate-400'}`}
                    />
                    <div>
                      <div className="text-sm font-black">{opt.title}</div>
                      <div className="text-[10.5px] font-medium opacity-80 leading-snug mt-0.5">
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 5. Beneficiary Notes with Spacious Ruled Handwriting Lines */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <PenTool className="h-4 w-4 text-sky-700" />
                <h2 className="text-xs font-black text-slate-900">
                  رابعاً: الملاحظات في الموقع من مسؤول الجهة المستفيدة
                </h2>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                <span>عدد أسطر الكتابة اليدوية:</span>
                <select
                  value={form.handwritingLinesCount}
                  onChange={(e) =>
                    updateForm({ handwritingLinesCount: Number(e.target.value) || 6 })
                  }
                  className="rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-extrabold text-slate-900 cursor-pointer"
                >
                  <option value={4}>4 أسطر (مسافة واسعة جداً)</option>
                  <option value={5}>5 أسطر (مسافة واسعة)</option>
                  <option value={6}>6 أسطر (موصى به)</option>
                  <option value={7}>7 أسطر</option>
                  <option value={8}>8 أسطر</option>
                </select>
              </label>
            </div>

            <textarea
              rows={4}
              value={form.beneficiaryNotes}
              onChange={(e) => updateForm({ beneficiaryNotes: e.target.value })}
              placeholder={
                form.fillMode === 'print_blank'
                  ? 'اترك هذا الحقل فارغاً لتظهر أسطر مسطّرة بمسافة مريحة للكتابة اليدوية بالقلم عند الطباعة...'
                  : 'اكتب ملاحظات مسؤول الجهة المستفيدة في الموقع (أو اتركه فارغاً للكتابة اليدوية بعد الطباعة)...'
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 leading-relaxed outline-none focus:border-teal-600"
            />
          </section>

          {/* 6. Official Signatures (Beneficiary Director + Field Survey Technician) */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <UserCheck className="h-4 w-4 text-teal-700" />
              <h2 className="text-xs font-black text-slate-900">
                خامساً: الاعتماد والتوقيعات الرسمية
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Director Signature Card */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                <div className="text-xs font-black text-slate-900">توقيع مدير الجهة المستفيدة</div>
                <input
                  type="text"
                  value={form.directorName}
                  onChange={(e) => updateForm({ directorName: e.target.value })}
                  placeholder="اسم مدير الجهة المستفيدة"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-teal-600"
                />
                <input
                  type="text"
                  value={form.directorTitle}
                  onChange={(e) => updateForm({ directorTitle: e.target.value })}
                  placeholder="المسمى الوظيفي"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 outline-none focus:border-teal-600"
                />
                <input
                  type="date"
                  value={form.directorSignatureDate}
                  onChange={(e) => updateForm({ directorSignatureDate: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-teal-600"
                />
              </div>

              {/* Technician Signature Card */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                <div className="text-xs font-black text-slate-900">
                  توقيع الفني القائم بالمسح الميداني
                </div>
                <input
                  type="text"
                  value={form.technicianName}
                  onChange={(e) => updateForm({ technicianName: e.target.value })}
                  placeholder="اسم الفني القائم بالمسح الميداني"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-teal-600"
                />
                <input
                  type="text"
                  value={form.technicianTitle}
                  onChange={(e) => updateForm({ technicianTitle: e.target.value })}
                  placeholder="الصفة الفنية"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 outline-none focus:border-teal-600"
                />
                <input
                  type="date"
                  value={form.technicianSignatureDate}
                  onChange={(e) => updateForm({ technicianSignatureDate: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-teal-600"
                />
              </div>
            </div>
          </section>

          {/* 7. Platform Digital Seal Issuance & Verification Panel */}
          <section className="rounded-xl border-2 border-teal-200 bg-gradient-to-l from-teal-50/80 to-white p-4 shadow-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
                  <ShieldCheck className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-xs font-black text-teal-950">
                    الختم الرقمي الموثّق عند التعبئة بالمنصة (SHA-256)
                  </h2>
                  <p className="text-[11px] font-medium text-teal-800">
                    يُنشئ ختماً رقمياً دائرياً ورمز تحقق مشفر يمنع التلاعب بالبيانات بعد الاعتماد ويُحفظ تلقائياً في السجل.
                  </p>
                </div>
              </div>
            </div>

            {form.digitalSeal && (
              <div
                className={`rounded-lg border p-2.5 text-[11px] space-y-1 ${
                  sealVerification.valid
                    ? 'border-emerald-300 bg-emerald-50/80 text-emerald-950'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold">
                  <span className="flex items-center gap-1.5">
                    {sealVerification.valid ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                    )}
                    {sealVerification.reasonAr}
                  </span>
                  <span className="font-mono text-[10.5px] bg-white/80 px-2 py-0.5 rounded border border-current/20">
                    {form.digitalSeal.sealCode}
                  </span>
                </div>
                <div className="font-mono text-[10px] opacity-80 break-all">
                  SHA-256: {form.digitalSeal.integrityHash}
                </div>
                <div className="text-[10.5px] font-semibold opacity-85">
                  أصدره: {form.digitalSeal.issuedByUser} • بتاريخ:{' '}
                  {new Date(form.digitalSeal.issuedAtIso).toLocaleString('ar-SA')}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleApproveAndSeal()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-800 disabled:opacity-50 transition cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {saving
                  ? 'جاري إنشاء الختم الرقمي وحفظ النموذج...'
                  : form.digitalSeal
                  ? 'إعادة الاعتماد وتحديث الختم الرقمي وحفظ النموذج'
                  : 'اعتماد النموذج وإنشاء الختم الرقمي وحفظه في المنصة'}
              </span>
            </button>
          </section>
        </div>

        {/* Left Pane: Live A4 Sheet Preview + Saved Handover Forms Archive */}
        <div className="lg:col-span-6 xl:col-span-7 flex min-h-0 flex-col bg-slate-200/80 overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-300 bg-white px-4 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRightTab('preview')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  rightTab === 'preview'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>معاينة ورقة الطباعة A4 مباشرة</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('archive')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  rightTab === 'archive'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Archive className="h-3.5 w-3.5" />
                <span>سجل النماذج المحفوظة ({savedForms.length})</span>
              </button>
            </div>

            <div className="text-[11px] font-bold text-slate-500">
              {rightTab === 'preview'
                ? `مقاس A4 عمودي • ${
                    form.fillMode === 'print_blank' ? 'نموذج فارغ للطباعة اليدوية' : 'معبّأ رقمياً'
                  }`
                : 'النماذج المعتمدة والمختومة رقمياً في قاعدة البيانات'}
            </div>
          </div>

          {rightTab === 'preview' ? (
            <div className="flex-1 overflow-auto p-5 flex items-start justify-center">
              <div className="w-full max-w-[780px] rounded-lg bg-white shadow-xl ring-1 ring-slate-300 overflow-hidden">
                <canvas
                  ref={previewCanvasRef}
                  className="block w-full h-auto"
                  aria-label="معاينة نموذج المسح الميداني وتسليم الموقع A4"
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {archiveLoading ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
                  جاري تحميل سجل نماذج المسح الميداني...
                </div>
              ) : savedForms.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
                  <FileText className="mx-auto h-9 w-9 text-slate-300" />
                  <div className="text-sm font-black text-slate-800">
                    لا توجد نماذج مسح ميداني محفوظة بعد
                  </div>
                  <p className="text-xs font-medium text-slate-500">
                    قم بتعبئة النموذج والضغط على «اعتماد النموذج وإنشاء الختم الرقمي» ليُحفظ هنا بشكل دائم.
                  </p>
                </div>
              ) : (
                savedForms.map((item) => {
                  const check = verifyHandoverDigitalSeal(item);
                  const isCurrent = item.id === form.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border bg-white p-3.5 shadow-2xs transition ${
                        isCurrent ? 'border-teal-500 ring-2 ring-teal-100' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-slate-900">
                              {item.beneficiaryEntity}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {item.formNumber}
                            </span>
                            {item.digitalSeal && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                                  check.valid
                                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                                    : 'bg-amber-50 border border-amber-200 text-amber-800'
                                }`}
                              >
                                <ShieldCheck className="h-3 w-3" />
                                {item.digitalSeal.sealCode}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                            <span>الموقع: {item.siteName}</span>
                            <span>• المواقع المرتبطة: {item.linkedSitesCount}</span>
                            <span>• النقاط: {item.plannedNetworkPointsCount}</span>
                            <span>• السويتشات: {item.plannedSwitchesCount}</span>
                            <span>• الكبائن: {item.plannedRacksCount}</span>
                            <span>• المكاتب: {item.plannedBeneficiaryOfficesCount}</span>
                            <span>• الفايبر: {item.hasFiberExtension ? '✓ يوجد' : 'لا يوجد'}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span
                              className={`rounded px-2 py-0.5 ${
                                item.pointsOperationalStatus === 'working'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : item.pointsOperationalStatus === 'not_working'
                                  ? 'bg-rose-100 text-rose-900'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              الحالة:{' '}
                              {item.pointsOperationalStatus === 'working'
                                ? 'تعمل'
                                : item.pointsOperationalStatus === 'not_working'
                                ? 'لا تعمل'
                                : 'غير محدد'}
                            </span>
                            {item.directorName && (
                              <span className="text-slate-600">المدير: {item.directorName}</span>
                            )}
                            {item.technicianName && (
                              <span className="text-slate-600">الفني: {item.technicianName}</span>
                            )}
                            <span className="text-slate-400">
                              التاريخ: {item.surveyDate || item.updatedAt.slice(0, 10)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setForm(item);
                              setRightTab('preview');
                              setNotice({
                                kind: 'ok',
                                text: `تم فتح النموذج (${item.formNumber}) للمعاينة أو الطباعة.`,
                              });
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
                          >
                            فتح
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePrint(item)}
                            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-slate-900 cursor-pointer"
                          >
                            طباعة
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExportPdf(item)}
                            className="rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-sky-800 cursor-pointer"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSavedForm(item.id)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                            title="حذف النموذج"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
