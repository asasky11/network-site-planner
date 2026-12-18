import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Edit3,
  Eye,
  Factory,
  Layers,
  Monitor,
  Network,
  PlugZap,
  Plus,
  Printer,
  Search,
  Server,
  Trash2,
  Wifi,
} from 'lucide-react';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  DeviceCatalogEntry,
  ElementType,
  RackMountType,
  RackUnitSize,
} from '../types/network';

const BASE_TYPE_LABELS: Record<ElementType, string> = {
  switch: 'سويتش / موزع شبكة',
  rack: 'كبينة / راك (MDF/IDF)',
  server: 'خادم / سيرفر (Server)',
  wallJack: 'نقطة شبكة جدارية / طرفي',
  wifiAp: 'نقطة وصول لاسلكية Wi-Fi',
  computer: 'كمبيوتر / محطة عمل (PC)',
  printer: 'طابعة شبكية (Network Printer)',
  fiber: 'ألياف بصرية وموزعات ضوئية (Fiber Optics)',
};

export const DeviceCatalogPage: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const deviceTypes = usePlannerStore((s) => s.deviceTypes);
  const deviceCatalog = usePlannerStore((s) => s.deviceCatalog);
  const addCatalogDeviceType = usePlannerStore((s) => s.addCatalogDeviceType);
  const removeCatalogDeviceType = usePlannerStore((s) => s.removeCatalogDeviceType);
  const saveCatalogEntry = usePlannerStore((s) => s.saveCatalogEntry);
  const removeCatalogEntry = usePlannerStore((s) => s.removeCatalogEntry);
  const addElementFromCatalog = usePlannerStore((s) => s.addElementFromCatalog);
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const setInspectedSpecTarget = usePlannerStore((s) => s.setInspectedSpecTarget);

  const canManageCatalog = userHasPermission(currentUser, 'catalog:manage');
  const canDesign = userHasPermission(currentUser, 'workspace:design');

  // Search & filter
  const [filterType, setFilterType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Add Device Type Form
  const [newTypeLabel, setNewTypeLabel] = useState('');
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeBase, setNewTypeBase] = useState<ElementType>('switch');

  // Register / Edit Model Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formType, setFormType] = useState<string>('switch');
  const [manufacturer, setManufacturer] = useState('');
  const [modelName, setModelName] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [specsSummary, setSpecsSummary] = useState('');
  const [defaultPorts, setDefaultPorts] = useState<24 | 48>(24);
  const [defaultIsPoe, setDefaultIsPoe] = useState(true);
  const [defaultPoeBudget, setDefaultPoeBudget] = useState(370);
  const [defaultRackUnits, setDefaultRackUnits] = useState<RackUnitSize>(42);
  const [defaultRackMountType, setDefaultRackMountType] =
    useState<RackMountType>('floor_standing');
  const [defaultJackVariant, setDefaultJackVariant] = useState<'single' | 'dual'>('dual');
  const [defaultPowerWatts, setDefaultPowerWatts] = useState(15);
  const [defaultCoverageMeters, setDefaultCoverageMeters] = useState(12);
  // Computer specs
  const [pcCpu, setPcCpu] = useState('Intel Core i5');
  const [pcRamGb, setPcRamGb] = useState(16);
  const [pcStorage, setPcStorage] = useState('512GB NVMe SSD');
  const [pcOs, setPcOs] = useState('Windows 11 Pro');
  const [pcNicSpeed, setPcNicSpeed] = useState('1Gbps Ethernet');
  // Network printer specs
  const [prtReleaseYear, setPrtReleaseYear] = useState<number>(2024);
  const [prtTech, setPrtTech] = useState('ليزر أحادي (Monochrome Laser)');
  const [prtIsColor, setPrtIsColor] = useState(false);
  const [prtDuplexScanner, setPrtDuplexScanner] = useState(true);
  const [prtProtocols, setPrtProtocols] = useState('RAW 9100, IPP 631, LPD 515');
  const [prtNicSpeed, setPrtNicSpeed] = useState('1Gbps Ethernet');

  const selectedTypeDef =
    deviceTypes.find((t) => t.code === formType) ?? deviceTypes[0];
  const formBaseElement: ElementType = selectedTypeDef?.baseElementType ?? 'switch';

  const typeLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of deviceTypes) {
      map.set(t.code, t.label);
    }
    return map;
  }, [deviceTypes]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deviceCatalog.filter((item) => {
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (!q) return true;
      return (
        item.manufacturer.toLowerCase().includes(q) ||
        item.modelName.toLowerCase().includes(q) ||
        item.partNumber.toLowerCase().includes(q) ||
        (typeLabelMap.get(item.type) ?? item.type).toLowerCase().includes(q)
      );
    });
  }, [deviceCatalog, filterType, searchQuery, typeLabelMap]);

  const resetModelForm = () => {
    setEditingId(null);
    setManufacturer('');
    setModelName('');
    setPartNumber('');
    setSpecsSummary('');
    setPcCpu('Intel Core i5');
    setPcRamGb(16);
    setPcStorage('512GB NVMe SSD');
    setPcOs('Windows 11 Pro');
    setPcNicSpeed('1Gbps Ethernet');
    setPrtReleaseYear(2024);
    setPrtTech('ليزر أحادي (Monochrome Laser)');
    setPrtIsColor(false);
    setPrtDuplexScanner(true);
    setPrtProtocols('RAW 9100, IPP 631, LPD 515');
    setPrtNicSpeed('1Gbps Ethernet');
  };

  const handleAddType = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await addCatalogDeviceType({
        label: newTypeLabel,
        code: newTypeCode || undefined,
        baseElementType: newTypeBase,
      });
      setNewTypeLabel('');
      setNewTypeCode('');
      setFeedback({
        kind: 'ok',
        text: 'تم تسجيل نوع الجهاز الجديد في SQLite وإضافته للقوائم المنسدلة.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر إضافة نوع الجهاز',
      });
    }
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const autoSummary =
        specsSummary.trim() ||
        (formBaseElement === 'computer'
          ? `${pcCpu}، ذاكرة ${pcRamGb}GB، تخزين ${pcStorage}، نظام ${pcOs}، ${pcNicSpeed}`
          : formBaseElement === 'printer'
          ? `${prtTech}، ${prtIsColor ? 'ألوان' : 'أحادي'}، ${prtProtocols}، ${prtNicSpeed}`
          : '');
      const payload: Omit<DeviceCatalogEntry, 'id'> & { id?: string } = {
        id: editingId ?? undefined,
        type: formType,
        baseElementType: formBaseElement,
        manufacturer,
        modelName,
        partNumber,
        specsSummary: autoSummary,
        ...(formBaseElement === 'switch'
          ? {
              defaultPorts,
              defaultIsPoe,
              defaultPoeBudgetWatts: defaultIsPoe ? defaultPoeBudget : 0,
            }
          : {}),
        ...(formBaseElement === 'rack'
          ? { defaultRackUnits, defaultRackMountType }
          : {}),
        ...(formBaseElement === 'wallJack' ? { defaultJackVariant } : {}),
        ...(formBaseElement === 'wifiAp'
          ? {
              defaultPowerWatts,
              defaultCoverageRadiusMeters: defaultCoverageMeters,
            }
          : {}),
        ...(formBaseElement === 'computer'
          ? {
              computerSpecs: {
                cpu: pcCpu,
                ramGb: pcRamGb,
                storage: pcStorage,
                os: pcOs,
                nicSpeed: pcNicSpeed,
              },
            }
          : {}),
        ...(formBaseElement === 'printer'
          ? {
              printerSpecs: {
                releaseYear:
                  Number.isFinite(prtReleaseYear) && prtReleaseYear >= 1984 && prtReleaseYear <= 2035
                    ? Math.round(prtReleaseYear)
                    : undefined,
                printTech: prtTech,
                isColor: prtIsColor,
                hasDuplexScanner: prtDuplexScanner,
                protocols: prtProtocols,
                nicSpeed: prtNicSpeed,
              },
            }
          : {}),
      };
      await saveCatalogEntry(payload);
      setFeedback({
        kind: 'ok',
        text: editingId
          ? 'تم تحديث بيانات الموديل في قاعدة البيانات SQLite.'
          : 'تم تسجيل الجهاز والموديل في SQLite وأصبح متاحاً في جميع القوائم المنسدلة وفي التعرف الشبكي.',
      });
      resetModelForm();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر حفظ الموديل',
      });
    }
  };

  const startEdit = (item: DeviceCatalogEntry) => {
    setEditingId(item.id);
    setFormType(item.type);
    setManufacturer(item.manufacturer);
    setModelName(item.modelName);
    setPartNumber(item.partNumber);
    setSpecsSummary(item.specsSummary);
    if (item.defaultPorts) setDefaultPorts(item.defaultPorts);
    if (item.defaultIsPoe !== undefined) setDefaultIsPoe(item.defaultIsPoe);
    if (item.defaultPoeBudgetWatts !== undefined) setDefaultPoeBudget(item.defaultPoeBudgetWatts);
    if (item.defaultRackUnits) setDefaultRackUnits(item.defaultRackUnits);
    if (item.defaultRackMountType) {
      setDefaultRackMountType(item.defaultRackMountType);
    } else if (item.defaultRackUnits) {
      setDefaultRackMountType(item.defaultRackUnits <= 18 ? 'wall_mounted' : 'floor_standing');
    }
    if (item.defaultJackVariant) setDefaultJackVariant(item.defaultJackVariant);
    if (item.defaultPowerWatts) setDefaultPowerWatts(item.defaultPowerWatts);
    if (item.defaultCoverageRadiusMeters) setDefaultCoverageMeters(item.defaultCoverageRadiusMeters);
    if (item.computerSpecs) {
      if (item.computerSpecs.cpu) setPcCpu(item.computerSpecs.cpu);
      if (item.computerSpecs.ramGb) setPcRamGb(item.computerSpecs.ramGb);
      if (item.computerSpecs.storage) setPcStorage(item.computerSpecs.storage);
      if (item.computerSpecs.os) setPcOs(item.computerSpecs.os);
      if (item.computerSpecs.nicSpeed) setPcNicSpeed(item.computerSpecs.nicSpeed);
    }
    if (item.printerSpecs) {
      if (item.printerSpecs.releaseYear) setPrtReleaseYear(item.printerSpecs.releaseYear);
      if (item.printerSpecs.printTech) setPrtTech(item.printerSpecs.printTech);
      if (item.printerSpecs.isColor !== undefined) setPrtIsColor(item.printerSpecs.isColor);
      if (item.printerSpecs.hasDuplexScanner !== undefined) {
        setPrtDuplexScanner(item.printerSpecs.hasDuplexScanner);
      }
      if (item.printerSpecs.protocols) setPrtProtocols(item.printerSpecs.protocols);
      if (item.printerSpecs.nicSpeed) setPrtNicSpeed(item.printerSpecs.nicSpeed);
    }
  };

  const renderBaseIcon = (base: ElementType) => {
    switch (base) {
      case 'rack':
        return <Server className="h-4 w-4 text-slate-800" />;
      case 'switch':
        return <Network className="h-4 w-4 text-sky-700" />;
      case 'server':
        return <Server className="h-4 w-4 text-cyan-700" />;
      case 'wallJack':
        return <PlugZap className="h-4 w-4 text-emerald-700" />;
      case 'wifiAp':
        return <Wifi className="h-4 w-4 text-blue-700" />;
      case 'computer':
        return <Monitor className="h-4 w-4 text-teal-700" />;
      case 'printer':
        return <Printer className="h-4 w-4 text-amber-700" />;
      case 'fiber':
        return <Layers className="h-4 w-4 text-amber-600" />;
    }
  };

  return (
    <div dir="rtl" className="flex-1 overflow-y-auto bg-slate-100 p-6 text-black">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-300 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-700 text-white">
              <Factory className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-black">
                صفحة تسجيل بيانات الأجهزة وموديلاتها وأنواعها
              </h1>
              <p className="mt-0.5 text-xs font-medium text-neutral-800">
                تُحفظ جميع الأنواع والموديلات المسجلة في قاعدة بيانات SQLite وتظهر مباشرة داخل القوائم المنسدلة في المخطط الهندسي ونظام المسح الشبكي.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5">
              الأنواع: <span className="font-mono-tech text-sky-800">{deviceTypes.length}</span>
            </span>
            <span className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5">
              الموديلات المسجلة:{' '}
              <span className="font-mono-tech text-emerald-800">{deviceCatalog.length}</span>
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.kind === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                : 'border-rose-300 bg-rose-50 text-rose-950'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left Form Column: Register Types & Models */}
          <div className="space-y-5 lg:col-span-4">
            {/* Register Custom Device Type */}
            <form
              onSubmit={handleAddType}
              className="space-y-3 rounded-2xl border border-slate-300 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-extrabold text-black">
                <Layers className="h-4 w-4 text-sky-700" />
                <span>تسجيل نوع جهاز جديد</span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">
                  اسم النوع (يظهر في القوائم المنسدلة) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={!canManageCatalog}
                  value={newTypeLabel}
                  onChange={(e) => setNewTypeLabel(e.target.value)}
                  placeholder="مثال: جدار حماية (Firewall) / طابعة شبكة"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    الرمز الإنجليزي (اختياري)
                  </label>
                  <input
                    type="text"
                    disabled={!canManageCatalog}
                    value={newTypeCode}
                    onChange={(e) => setNewTypeCode(e.target.value)}
                    placeholder="firewall"
                    className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    التمثيل الهندسي بالمخطط
                  </label>
                  <select
                    disabled={!canManageCatalog}
                    value={newTypeBase}
                    onChange={(e) => setNewTypeBase(e.target.value as ElementType)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                  >
                    {(Object.keys(BASE_TYPE_LABELS) as ElementType[]).map((key) => (
                      <option key={key} value={key}>
                        {BASE_TYPE_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={!canManageCatalog}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-700 bg-sky-50 py-2 text-xs font-bold text-black hover:bg-sky-700 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة نوع الجهاز</span>
              </button>

              {/* Existing custom types quick strip */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {deviceTypes.map((dt) => (
                  <span
                    key={dt.code}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-black"
                  >
                    <span>{dt.label}</span>
                    {!dt.isSystem && canManageCatalog && (
                      <button
                        type="button"
                        onClick={() => void removeCatalogDeviceType(dt.code)}
                        title="حذف النوع المخصص"
                        className="text-rose-700 hover:text-rose-900 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </form>

            {/* Register / Edit Hardware Model */}
            <form
              onSubmit={handleSaveModel}
              className="space-y-3 rounded-2xl border border-slate-300 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="flex items-center gap-2 text-xs font-extrabold text-black">
                  <Cpu className="h-4 w-4 text-sky-700" />
                  <span>{editingId ? 'تعديل بيانات الموديل' : 'تسجيل جهاز وموديل جديد'}</span>
                </span>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetModelForm}
                    className="text-[11px] font-bold text-sky-800 hover:underline cursor-pointer"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">نوع الجهاز</label>
                <select
                  disabled={!canManageCatalog}
                  value={formType}
                  onChange={(e) => setFormType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none disabled:opacity-50"
                >
                  {deviceTypes.map((dt) => (
                    <option key={dt.code} value={dt.code}>
                      {dt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    الشركة المصنّعة <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canManageCatalog}
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    placeholder="Cisco / Fortinet / HP"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    الموديل <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canManageCatalog}
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    placeholder="Catalyst 9300-24P"
                    className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-black">رقم القطعة (Part No)</label>
                <input
                  type="text"
                  disabled={!canManageCatalog}
                  value={partNumber}
                  onChange={(e) => setPartNumber(e.target.value)}
                  placeholder="C9300-24P-E"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none disabled:opacity-50"
                />
              </div>

              {/* Dynamic Technical Specs according to base CAD category */}
              {formBaseElement === 'switch' && (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">المنافذ</label>
                    <select
                      disabled={!canManageCatalog}
                      value={defaultPorts}
                      onChange={(e) => setDefaultPorts(Number(e.target.value) as 24 | 48)}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    >
                      <option value={24}>24</option>
                      <option value={48}>48</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">PoE</label>
                    <select
                      disabled={!canManageCatalog}
                      value={defaultIsPoe ? 'yes' : 'no'}
                      onChange={(e) => setDefaultIsPoe(e.target.value === 'yes')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    >
                      <option value="yes">مفعّل</option>
                      <option value="no">بدون</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">الطاقة (W)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManageCatalog || !defaultIsPoe}
                      value={defaultIsPoe ? defaultPoeBudget : 0}
                      onChange={(e) => setDefaultPoeBudget(Number(e.target.value) || 0)}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    />
                  </div>
                </div>
              )}

              {formBaseElement === 'rack' && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-black">نوع التثبيت</label>
                    <select
                      disabled={!canManageCatalog}
                      value={defaultRackMountType}
                      onChange={(e) => {
                        const mt = e.target.value as RackMountType;
                        setDefaultRackMountType(mt);
                        if (mt === 'wall_mounted' && defaultRackUnits > 18) {
                          setDefaultRackUnits(12);
                        } else if (mt === 'floor_standing' && defaultRackUnits < 24) {
                          setDefaultRackUnits(42);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-black"
                    >
                      <option value="floor_standing">دولاب أرضي (Floor-Standing)</option>
                      <option value="wall_mounted">معلّقة بالجدار (Wall-Mounted)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-black">سعة الكبينة (U)</label>
                    <select
                      disabled={!canManageCatalog}
                      value={defaultRackUnits}
                      onChange={(e) => setDefaultRackUnits(Number(e.target.value) as RackUnitSize)}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-black"
                    >
                      {(defaultRackMountType === 'wall_mounted'
                        ? ([6, 9, 12, 15, 18] as const)
                        : ([24, 32, 42, 47] as const)
                      ).map((u) => (
                        <option key={u} value={u}>
                          {u}U
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {formBaseElement === 'wallJack' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <label className="mb-1 block text-[11px] font-bold text-black">نوع المخرج / المنفذ</label>
                  <select
                    disabled={!canManageCatalog}
                    value={defaultJackVariant}
                    onChange={(e) => setDefaultJackVariant(e.target.value as 'single' | 'dual')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black"
                  >
                    <option value="single">مفرد (Single Port)</option>
                    <option value="dual">مزدوج (Dual Port)</option>
                  </select>
                </div>
              )}

              {formBaseElement === 'wifiAp' && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">استهلاك PoE (W)</label>
                    <input
                      type="number"
                      min={5}
                      disabled={!canManageCatalog}
                      value={defaultPowerWatts}
                      onChange={(e) => setDefaultPowerWatts(Number(e.target.value) || 15)}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">نطاق التغطية (م)</label>
                    <input
                      type="number"
                      min={4}
                      max={40}
                      disabled={!canManageCatalog}
                      value={defaultCoverageMeters}
                      onChange={(e) => setDefaultCoverageMeters(Number(e.target.value) || 12)}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    />
                  </div>
                </div>
              )}

              {formBaseElement === 'computer' && (
                <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5">
                  <div className="text-[11px] font-extrabold text-teal-950">
                    مواصفات جهاز الكمبيوتر / محطة العمل
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">المعالج (CPU)</label>
                      <input
                        type="text"
                        disabled={!canManageCatalog}
                        value={pcCpu}
                        onChange={(e) => setPcCpu(e.target.value)}
                        placeholder="Intel Core i7"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">الذاكرة (RAM GB)</label>
                      <input
                        type="number"
                        min={2}
                        max={512}
                        disabled={!canManageCatalog}
                        value={pcRamGb}
                        onChange={(e) => setPcRamGb(Number(e.target.value) || 8)}
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">التخزين (SSD/NVMe)</label>
                      <input
                        type="text"
                        disabled={!canManageCatalog}
                        value={pcStorage}
                        onChange={(e) => setPcStorage(e.target.value)}
                        placeholder="512GB NVMe SSD"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">نظام التشغيل</label>
                      <input
                        type="text"
                        disabled={!canManageCatalog}
                        value={pcOs}
                        onChange={(e) => setPcOs(e.target.value)}
                        placeholder="Windows 11 Pro / macOS"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold text-black">بطاقة الشبكة والسرعة</label>
                    <input
                      type="text"
                      disabled={!canManageCatalog}
                      value={pcNicSpeed}
                      onChange={(e) => setPcNicSpeed(e.target.value)}
                      placeholder="1Gbps Ethernet + Wi-Fi 6"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                    />
                  </div>
                </div>
              )}

              {formBaseElement === 'printer' && (
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5">
                  <div className="text-[11px] font-extrabold text-amber-950">
                    مواصفات الطابعة الشبكية (Network Printer)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="mb-0.5 block text-[10px] font-bold text-black">تقنية الطباعة</label>
                      <input
                        type="text"
                        disabled={!canManageCatalog}
                        value={prtTech}
                        onChange={(e) => setPrtTech(e.target.value)}
                        placeholder="ليزر أحادي / ليزر ملون MFP"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">سنة الإصدار</label>
                      <input
                        type="number"
                        min={1984}
                        max={2035}
                        disabled={!canManageCatalog}
                        value={prtReleaseYear}
                        onChange={(e) => setPrtReleaseYear(Number(e.target.value) || 2024)}
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">نمط الطباعة</label>
                      <select
                        disabled={!canManageCatalog}
                        value={prtIsColor ? 'color' : 'mono'}
                        onChange={(e) => setPrtIsColor(e.target.value === 'color')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      >
                        <option value="mono">أحادي (أسود فقط)</option>
                        <option value="color">ملون (Color)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">ماسح مزدوج (Duplex/MFP)</label>
                      <select
                        disabled={!canManageCatalog}
                        value={prtDuplexScanner ? 'yes' : 'no'}
                        onChange={(e) => setPrtDuplexScanner(e.target.value === 'yes')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      >
                        <option value="yes">نعم (متعددة المهام)</option>
                        <option value="no">طباعة فقط</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">بروتوكولات الشبكة</label>
                      <input
                        type="text"
                        disabled={!canManageCatalog}
                        value={prtProtocols}
                        onChange={(e) => setPrtProtocols(e.target.value)}
                        placeholder="RAW 9100, IPP 631, LPD"
                        className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold text-black">منفذ الشبكة</label>
                      <input
                        type="text"
                        disabled={!canManageCatalog}
                        value={prtNicSpeed}
                        onChange={(e) => setPrtNicSpeed(e.target.value)}
                        placeholder="1Gbps Ethernet"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-black">المواصفات الفنية</label>
                <textarea
                  rows={2}
                  disabled={!canManageCatalog}
                  value={specsSummary}
                  onChange={(e) => setSpecsSummary(e.target.value)}
                  placeholder="وصف المنافذ، السرعات، ومميزات الجهاز..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={!canManageCatalog}
                className="w-full rounded-xl bg-sky-700 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-sky-800 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
              >
                {editingId ? 'حفظ التعديلات في SQLite' : 'تسجيل الموديل وإضافته للقوائم'}
              </button>

              {!canManageCatalog && (
                <p className="text-[11px] font-semibold text-rose-800">
                  ملاحظة: صلاحية تعديل الكتالوج متاحة لدور مدير النظام (Admin).
                </p>
              )}
            </form>
          </div>

          {/* Right List Column: Live Registered Models Table */}
          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-2xl border border-slate-300 bg-white p-4 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-neutral-600" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث باسم الشركة المصنّعة، الموديل، رقم القطعة..."
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  aria-label="تصفية حسب نوع الجهاز"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                >
                  <option value="all">جميع الأنواع ({deviceCatalog.length})</option>
                  {deviceTypes.map((dt) => (
                    <option key={dt.code} value={dt.code}>
                      {dt.label} ({deviceCatalog.filter((c) => c.type === dt.code).length})
                    </option>
                  ))}
                </select>
              </div>
              {filterType === 'printer' && (
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-[11px] font-bold text-amber-950">
                  <span>
                    📅 قائمة الطابعات الشبكية مرتّبة زمنياً من أقدم موديل إلى أحدث موديل (1993 → 2024+)
                  </span>
                  <span className="font-mono-tech text-[10.5px] text-amber-800">
                    {filteredCatalog.length} موديل
                  </span>
                </div>
              )}

              <div className="overflow-hidden rounded-xl border border-slate-300">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 text-black">
                    <tr>
                      <th className="px-3.5 py-2.5 font-extrabold">النوع</th>
                      <th className="px-3.5 py-2.5 font-extrabold">الشركة المصنّعة</th>
                      <th className="px-3.5 py-2.5 font-extrabold">الموديل ورقم القطعة</th>
                      <th className="px-3.5 py-2.5 font-extrabold">المواصفات</th>
                      <th className="px-3.5 py-2.5 text-center font-extrabold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white text-black">
                    {filteredCatalog.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center font-bold text-neutral-700">
                          لا توجد موديلات مطابقة للبحث.
                        </td>
                      </tr>
                    ) : (
                      filteredCatalog.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-1.5 font-bold">
                              {renderBaseIcon(item.baseElementType)}
                              <span>{typeLabelMap.get(item.type) ?? item.type}</span>
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 font-extrabold">{item.manufacturer}</td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-mono-tech font-bold">{item.modelName}</div>
                            {item.partNumber && (
                              <div className="font-mono-tech text-[10px] text-neutral-700">
                                PN: {item.partNumber}
                              </div>
                            )}
                          </td>
                          <td className="max-w-[260px] px-3.5 py-2.5 text-[11px] text-neutral-800 space-y-1">
                            <div className="flex flex-wrap gap-1">
                              {item.defaultPorts && (
                                <span className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                  {item.defaultPorts} منفذ
                                </span>
                              )}
                              {item.defaultIsPoe !== undefined && (
                                <span className="font-mono-tech rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                  {item.defaultIsPoe ? `PoE ${item.defaultPoeBudgetWatts ?? 370}W` : 'Non-PoE'}
                                </span>
                              )}
                              {item.defaultRackUnits && (
                                <span className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                  {item.defaultRackUnits}U
                                </span>
                              )}
                              {item.defaultJackVariant && (
                                <span className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                  {item.defaultJackVariant === 'dual' ? 'مزدوج RJ45' : 'مفرد RJ45'}
                                </span>
                              )}
                              {item.defaultPowerWatts && (
                                <span className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                  {item.defaultPowerWatts}W • {item.defaultCoverageRadiusMeters ?? 12}m
                                </span>
                              )}
                              {item.computerSpecs && (
                                <>
                                  {item.computerSpecs.cpu && (
                                    <span className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                      {item.computerSpecs.cpu}
                                    </span>
                                  )}
                                  {item.computerSpecs.ramGb && (
                                    <span className="font-mono-tech rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                      {item.computerSpecs.ramGb}GB RAM
                                    </span>
                                  )}
                                  {item.computerSpecs.os && (
                                    <span className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                      {item.computerSpecs.os}
                                    </span>
                                  )}
                                </>
                              )}
                              {item.printerSpecs && (
                                <>
                                  {item.printerSpecs.releaseYear && (
                                    <span className="font-mono-tech rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                      {item.printerSpecs.releaseYear}
                                    </span>
                                  )}
                                  {item.printerSpecs.printTech && (
                                    <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                      {item.printerSpecs.printTech}
                                    </span>
                                  )}
                                  <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                    {item.printerSpecs.isColor ? 'ملون' : 'أحادي'}
                                  </span>
                                  {item.printerSpecs.protocols && (
                                    <span className="font-mono-tech rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                      {item.printerSpecs.protocols}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            <div>{item.specsSummary || '—'}</div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setInspectedSpecTarget({ kind: 'catalog', catalogId: item.id })
                                }
                                title="عرض بيانات ومواصفات الجهاز"
                                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                              >
                                <Eye className="h-3 w-3 text-sky-700" />
                                <span>المواصفات</span>
                              </button>
                              {canDesign && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    addElementFromCatalog(item.id, 540, 320);
                                    setActivePage('canvas');
                                  }}
                                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-black hover:bg-emerald-600 hover:text-white cursor-pointer"
                                >
                                  إدراج بالمخطط
                                </button>
                              )}
                              {canManageCatalog && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEdit(item)}
                                    title="تعديل"
                                    className="rounded-lg p-1.5 text-sky-800 hover:bg-sky-50 cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void removeCatalogEntry(item.id)}
                                    title="حذف"
                                    className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
