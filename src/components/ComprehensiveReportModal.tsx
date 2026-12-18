import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Cable,
  CheckCircle2,
  Database,
  Download,
  FileBarChart2,
  FileDown,
  FileSpreadsheet,
  GitBranch,
  GripHorizontal,
  Layers,
  MapPin,
  Network,
  Printer,
  RotateCcw,
  Search,
  Table2,
  Waypoints,
  X,
} from 'lucide-react';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { workspaceApi } from '../services/api';
import { usePlannerStore } from '../store/usePlannerStore';
import { BlueprintSortMode, SavedEntityReportRow } from '../types/network';
import {
  buildComprehensiveEntityReport,
  comprehensiveReportToCsv,
  comprehensiveReportToExcelXml,
} from '../utils/entityReport';
import { formatDecimal } from '../utils/numberFormat';
import {
  BLUEPRINT_SORT_MODE_OPTIONS,
  EntityDataTablePdfMode,
  exportComprehensiveReportPdf,
  exportEntityDataTablesPdf,
} from '../utils/projectExport';

type ReportTab =
  | 'all'
  | 'roomsData'
  | 'fiber'
  | 'switches'
  | 'sites'
  | 'cabling'
  | 'links'
  | 'bom'
  | 'entities';

export const ComprehensiveReportModal: React.FC = () => {
  const isOpen = usePlannerStore((s) => s.isEntityReportModalOpen);
  const setOpen = usePlannerStore((s) => s.setEntityReportModalOpen);
  const setPrintModalOpen = usePlannerStore((s) => s.setPrintModalOpen);
  const activeEntityId = usePlannerStore((s) => s.activeEntityId);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const layers = usePlannerStore((s) => s.layers);

  const [tab, setTab] = useState<ReportTab>('all');
  const [roomSiteFilter, setRoomSiteFilter] = useState<string>('all');
  const [roomSearchQuery, setRoomSearchQuery] = useState<string>('');
  const [includeBlueprints, setIncludeBlueprints] = useState(true);
  const [blueprintSortMode, setBlueprintSortMode] =
    useState<BlueprintSortMode>('building_floor_asc');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [systemEntities, setSystemEntities] = useState<SavedEntityReportRow[]>([]);

  const { windowRef, windowStyle, dragHandleProps, isMoved, resetPosition } = useDraggableWindow({
    padding: 12,
    storageKey: 'netplan-modal-pos-entity-report',
    activeKey: isOpen,
  });

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    workspaceApi
      .getEntitiesReportSummary()
      .then((res) => {
        if (!cancelled && Array.isArray(res.entities)) {
          setSystemEntities(res.entities);
        }
      })
      .catch(() => {
        // Ignore offline/local mode gracefully; active entity report renders from local state
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const report = useMemo(() => {
    if (!isOpen) return null;
    return buildComprehensiveEntityReport({
      entityId: activeEntityId,
      facility,
      subFacilities,
      sites,
    });
  }, [activeEntityId, facility, isOpen, sites, subFacilities]);

  if (!isOpen || !report) return null;

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];
  const systemTotals = systemEntities.reduce(
    (acc, e) => ({
      sitesCount: acc.sitesCount + e.sitesCount,
      floorsCount: acc.floorsCount + e.floorsCount,
      elementsCount: acc.elementsCount + e.elementsCount,
      cablesCount: acc.cablesCount + e.cablesCount,
      totalCableMeters: acc.totalCableMeters + e.totalCableMeters,
    }),
    { sitesCount: 0, floorsCount: 0, elementsCount: 0, cablesCount: 0, totalCableMeters: 0 }
  );

  const handleDownloadCsv = () => {
    const csv = comprehensiveReportToCsv(
      report,
      systemEntities.length > 0 ? systemEntities : undefined
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Report-${report.facility.siteCode || 'Entity'}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadExcel = () => {
    const xlsXml = comprehensiveReportToExcelXml(
      report,
      systemEntities.length > 0 ? systemEntities : undefined
    );
    const blob = new Blob([`\uFEFF${xlsXml}`], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `NetPlan-DataTables-${report.facility.siteCode || 'Entity'}-${new Date().toISOString().slice(0, 10)}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      await exportComprehensiveReportPdf({
        entityId: activeEntityId,
        facility,
        subFacilities,
        sites,
        activeSiteId: activeSite?.id ?? '',
        layers,
        includeBlueprints,
        blueprintSortMode,
        systemEntities: systemEntities.length > 0 ? systemEntities : undefined,
        reportOverride: report,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportSpecializedPdf = async (mode: EntityDataTablePdfMode) => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportEntityDataTablesPdf({
        report,
        mode,
        systemEntities: systemEntities.length > 0 ? systemEntities : undefined,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const filteredRoomRows = report.roomNetworkBreakdowns.filter((rm) => {
    if (roomSiteFilter !== 'all' && rm.subFacilityId !== roomSiteFilter) return false;
    const q = roomSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return `${rm.siteName} ${rm.siteCode} ${rm.floorName} ${rm.roomName} ${rm.pointsSummaryAr}`
      .toLowerCase()
      .includes(q);
  });

  const filteredRoomTotals = filteredRoomRows.reduce(
    (acc, rm) => ({
      totalNetworkPoints: acc.totalNetworkPoints + rm.totalNetworkPoints,
      wallJacksCount: acc.wallJacksCount + rm.wallJacksCount,
      keystonePortsCount: acc.keystonePortsCount + rm.keystonePortsCount,
      wifiApsCount: acc.wifiApsCount + rm.wifiApsCount,
      fiberNodesCount: acc.fiberNodesCount + rm.fiberNodesCount,
      endpointsCount: acc.endpointsCount + rm.computersCount + rm.printersCount + rm.serversCount,
      switchesCount: acc.switchesCount + rm.switchesCount,
      cablesCount: acc.cablesCount + rm.cablesCount,
      totalCableMeters: acc.totalCableMeters + rm.totalCableMeters,
    }),
    {
      totalNetworkPoints: 0,
      wallJacksCount: 0,
      keystonePortsCount: 0,
      wifiApsCount: 0,
      fiberNodesCount: 0,
      endpointsCount: 0,
      switchesCount: 0,
      cablesCount: 0,
      totalCableMeters: 0,
    }
  );

  const showSection = (key: Exclude<ReportTab, 'all'>) => tab === 'all' || tab === key;

  return (
    <div
      dir="rtl"
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs text-black"
    >
      <div
        id="entity-report-print-area"
        ref={windowRef}
        style={windowStyle}
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Header */}
        <div
          {...dragHandleProps}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <GripHorizontal
              className="h-4 w-4 shrink-0 text-slate-400 print:hidden"
              aria-hidden="true"
            />
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-300 bg-indigo-50 text-indigo-700">
              <FileBarChart2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-black">
                التقرير الشامل للكيان والمواقع وإجمالي التمديدات
              </h2>
              <p className="text-xs font-medium text-neutral-800">
                {facility.organizationName} —{' '}
                <span className="font-bold text-black">{facility.facilityName}</span> (
                <span className="font-mono-tech font-bold">{facility.siteCode}</span>) •{' '}
                {report.sitesCount} مواقع • {report.floorsCount} أدوار •{' '}
                <span className="font-mono-tech font-bold text-sky-900">
                  {formatDecimal(report.totalCableMeters, 1)}م تمديدات
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <label className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black cursor-pointer">
              <input
                type="checkbox"
                checked={includeBlueprints}
                onChange={(e) => setIncludeBlueprints(e.target.checked)}
                className="accent-indigo-700"
              />
              <span>إرفاق المخططات في PDF</span>
            </label>

            {includeBlueprints && (
              <select
                aria-label="فرز المخططات المرفقة بالتقرير"
                value={blueprintSortMode}
                onChange={(e) => setBlueprintSortMode(e.target.value as BlueprintSortMode)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black focus:border-indigo-600 focus:outline-none cursor-pointer"
              >
                {BLUEPRINT_SORT_MODE_OPTIONS.filter((o) => o.id !== 'custom').map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    فرز المخططات: {opt.labelAr}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void handleExportPdf()}
              className="flex items-center gap-1.5 rounded-xl bg-rose-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60 transition cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              <span>{isExportingPdf ? 'جارٍ إصدار PDF...' : 'إصدار تقرير PDF شامل'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              title="تصدير مصنف Excel متعدد الأوراق يشمل جدول الجهات والغرف والنقاط والألياف واتصال السويتشات"
              className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>تصدير Excel</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-100 transition cursor-pointer"
            >
              <Download className="h-4 w-4 text-emerald-700" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setPrintModalOpen(true, {
                  scope: 'entity',
                  sortMode: blueprintSortMode,
                  includeEntitySummaryCover: true,
                  includeCampusDiagram: subFacilities.length > 1,
                  includeBomTable: true,
                });
              }}
              className="flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-950 hover:bg-sky-100 transition cursor-pointer"
            >
              <Printer className="h-4 w-4 text-sky-700" />
              <span>طباعة وفرز مخططات الكيان</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-slate-100 transition cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة التقرير</span>
            </button>

            {isMoved && (
              <button
                type="button"
                onClick={resetPosition}
                title="استعادة الموضع الافتراضي للنافذة"
                className="rounded-xl p-2 text-sky-700 hover:bg-sky-50 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl p-2 text-black hover:bg-slate-200/70 transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Filter Tabs (Screen only — Print outputs full report) */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-6 py-2.5 print:hidden">
          {[
            { id: 'all' as ReportTab, label: 'التقرير الكامل (شامل)' },
            {
              id: 'roomsData' as ReportTab,
              label: `جدول الجهات والغرف والنقاط (${report.roomNetworkBreakdowns.length})`,
            },
            {
              id: 'fiber' as ReportTab,
              label: `تمديدات الألياف والجهات (${report.fiberExtensions.length})`,
            },
            {
              id: 'switches' as ReportTab,
              label: `اتصال سويتش بسويتش (${report.switchToSwitchLinks.length})`,
            },
            { id: 'sites' as ReportTab, label: `المواقع والمباني (${report.sitesCount})` },
            {
              id: 'cabling' as ReportTab,
              label: `التمديدات والأنواع (${report.totalCablesCount})`,
            },
            ...(report.crossBuildingLinks.length > 0
              ? [
                  {
                    id: 'links' as ReportTab,
                    label: `الربط بين المباني (${report.crossBuildingLinks.length})`,
                  },
                ]
              : []),
            { id: 'bom' as ReportTab, label: 'جدول الكميات الموحد' },
            ...(systemEntities.length > 0
              ? [
                  {
                    id: 'entities' as ReportTab,
                    label: `كافة الكيانات في النظام (${systemEntities.length})`,
                  },
                ]
              : []),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                tab === item.id
                  ? 'bg-indigo-700 text-white shadow-2xs'
                  : 'bg-slate-100 text-black hover:bg-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Report Body */}
        <div className="flex-1 space-y-6 overflow-y-auto print:overflow-visible p-6">
          {/* Official Entity Metadata Banner */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-300 bg-slate-50 p-4 text-xs sm:grid-cols-4">
            <div>
              <div className="flex items-center gap-1 text-[10.5px] font-bold text-neutral-700">
                <Building2 className="h-3.5 w-3.5 text-indigo-700" />
                <span>الجهة المالكة</span>
              </div>
              <div className="mt-0.5 font-extrabold text-black">{facility.organizationName}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold text-neutral-700">اسم الكيان والنوع</div>
              <div className="mt-0.5 font-extrabold text-black">
                {facility.facilityName} ({facility.facilityType})
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-[10.5px] font-bold text-neutral-700">
                <MapPin className="h-3.5 w-3.5 text-sky-700" />
                <span>الموقع والمدينة</span>
              </div>
              <div className="mt-0.5 font-bold text-black">
                {facility.city || '—'}
                {facility.address ? ` — ${facility.address}` : ''}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold text-neutral-700">المهندس والمرجع</div>
              <div className="mt-0.5 font-bold text-black">
                {facility.contactEngineer || '—'}
                {facility.referenceNumber ? ` • ${facility.referenceNumber}` : ''}
              </div>
            </div>
          </div>

          {/* Executive KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
              <div className="text-[11px] font-bold text-sky-900">عدد المواقع والأدوار</div>
              <div className="font-mono-tech mt-1 text-xl font-extrabold text-black">
                {report.sitesCount} <span className="text-xs font-bold">مواقع</span>
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-neutral-800">
                {report.floorsCount} أدوار • {report.roomsCount} غرفة
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
              <div className="text-[11px] font-bold text-emerald-900">إجمالي التمديدات (+15%)</div>
              <div className="font-mono-tech mt-1 text-xl font-extrabold text-black">
                {formatDecimal(report.totalCableMeters, 1)}m
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-neutral-800">
                {report.totalCablesCount} مسار ربط
              </div>
            </div>

            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold text-neutral-800">التمديدات النحاسية</div>
              <div className="font-mono-tech mt-1 text-xl font-extrabold text-black">
                {formatDecimal(report.totalCopperMeters, 1)}m
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-neutral-800">
                {report.cableRolls305m} لفة قياسية (305م)
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <div className="text-[11px] font-bold text-amber-900">الألياف البصرية</div>
              <div className="font-mono-tech mt-1 text-xl font-extrabold text-black">
                {formatDecimal(report.totalFiberMeters, 1)}m
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-neutral-800">
                {report.fiberNodesCount} موزع/نقطة ضوئية
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
              <div className="text-[11px] font-bold text-indigo-900">توزيع المسارات</div>
              <div className="font-mono-tech mt-1 text-sm font-extrabold text-black">
                {report.sameFloorCablesCount} بنفس الدور
              </div>
              <div className="mt-0.5 text-[11px] font-bold text-indigo-950">
                {report.crossFloorCablesCount} صاعد • {report.crossBuildingCablesCount} بين المباني
              </div>
            </div>

            <div
              className={`rounded-xl border p-3.5 ${
                report.overLimitCablesCount + report.overPoeSwitchesCount > 0
                  ? 'border-rose-300 bg-rose-50'
                  : 'border-emerald-300 bg-emerald-50'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-bold text-black">
                {report.overLimitCablesCount + report.overPoeSwitchesCount > 0 ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                )}
                <span>الحالة الهندسية</span>
              </div>
              <div className="mt-1 text-base font-extrabold text-black">
                {report.overLimitCablesCount + report.overPoeSwitchesCount > 0
                  ? `${report.overLimitCablesCount + report.overPoeSwitchesCount} تنبيه`
                  : 'مطابق 100%'}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-neutral-800">
                {report.switchesCount} سويتش • {report.keystoneJacksCount} RJ45
              </div>
            </div>
          </div>

          {/* Section 1: Sites / Buildings Breakdown */}
          <section className={showSection('sites') ? 'block space-y-2.5' : 'hidden print:block print:space-y-2.5'}>
            <div className="flex items-center gap-2 text-sm font-extrabold text-black">
              <Layers className="h-4 w-4 text-sky-700" />
              <span>1. تفصيل المواقع / المباني التابعة للكيان ({report.sitesCount} مواقع)</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-300">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 bg-slate-100 text-black">
                  <tr>
                    <th className="px-3 py-2.5 font-extrabold">الموقع / المبنى</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">الكود</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">الأدوار</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">الغرف/المساحات</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">كبائن/سويتشات</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">RJ45 / Wi-Fi</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">المسارات</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">نحاسي (م)</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">ألياف (م)</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">إجمالي التمديدات (+15%)</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">لفات 305م</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white text-black">
                  {report.siteBreakdowns.map((s) => (
                    <tr key={s.subFacilityId} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-bold text-black">{s.siteName}</td>
                      <td className="font-mono-tech px-3 py-2.5 text-center font-bold">{s.siteCode}</td>
                      <td className="font-mono-tech px-3 py-2.5 text-center">{s.floorsCount}</td>
                      <td className="font-mono-tech px-3 py-2.5 text-center">{s.roomsCount}</td>
                      <td className="font-mono-tech px-3 py-2.5 text-center">
                        {s.racksCount} كابينة / {s.switchesCount} سويتش
                      </td>
                      <td className="font-mono-tech px-3 py-2.5 text-center">
                        {s.wallJacksCount} نقطة • {s.wifiApsCount} AP
                      </td>
                      <td className="font-mono-tech px-3 py-2.5 text-center font-bold">
                        {s.cablesCount}
                        {s.crossBuildingCablesCount > 0 && (
                          <span className="mr-1 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] text-teal-900">
                            {s.crossBuildingCablesCount} مباني
                          </span>
                        )}
                      </td>
                      <td className="font-mono-tech px-3 py-2.5 text-center">
                        {formatDecimal(s.copperMeters, 1)}m
                      </td>
                      <td className="font-mono-tech px-3 py-2.5 text-center text-amber-900">
                        {formatDecimal(s.fiberMeters, 1)}m
                      </td>
                      <td className="font-mono-tech px-3 py-2.5 text-center font-extrabold text-sky-900">
                        {formatDecimal(s.totalCableMeters, 1)}m
                      </td>
                      <td className="font-mono-tech px-3 py-2.5 text-center font-bold">
                        {s.cableRolls305m}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 2: Cabling Totals by Type & Extension Method */}
          <section className={showSection('cabling') ? 'block space-y-4' : 'hidden print:block print:space-y-4'}>
            <div className="flex items-center gap-2 text-sm font-extrabold text-black">
              <Cable className="h-4 w-4 text-emerald-700" />
              <span>2. إجمالي التمديدات حسب النوع وطريقة التمديد الهندسي</span>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="overflow-hidden rounded-xl border border-slate-300">
                <div className="border-b border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-extrabold text-black">
                  التوزيع حسب نوع الكيبل / الألياف البصرية
                </div>
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-black">
                    <tr>
                      <th className="px-3 py-2 font-bold">النوع</th>
                      <th className="px-3 py-2 text-center font-bold">المسارات</th>
                      <th className="px-3 py-2 text-center font-bold">أفقي / رأسي / خارجي</th>
                      <th className="px-3 py-2 text-center font-bold">الإجمالي (+15%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {report.cablingByType.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-4 text-center text-neutral-600">
                          لا توجد تمديدات مرسومة بعد.
                        </td>
                      </tr>
                    ) : (
                      report.cablingByType.map((t) => (
                        <tr key={t.cableType}>
                          <td className="px-3 py-2 font-bold text-black">
                            {t.labelAr}{' '}
                            <span className="font-mono-tech text-[10px] text-neutral-600">
                              ({t.shortCode})
                            </span>
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center font-bold">
                            {t.count}
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center text-[11px] text-neutral-700">
                            {formatDecimal(t.horizontalMeters, 1)}m / +{formatDecimal(t.verticalMeters, 1)}m / +{formatDecimal(t.interBuildingMeters, 1)}m
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-sky-900">
                            {formatDecimal(t.totalMeters, 1)}m
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-300">
                <div className="border-b border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-extrabold text-black">
                  التوزيع حسب طريقة التمديد الهندسي (Tray / Conduit / Trench / Aerial)
                </div>
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-black">
                    <tr>
                      <th className="px-3 py-2 font-bold">طريقة التمديد</th>
                      <th className="px-3 py-2 text-center font-bold">المسارات</th>
                      <th className="px-3 py-2 text-center font-bold">بين المباني</th>
                      <th className="px-3 py-2 text-center font-bold">الإجمالي (+15%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {report.cablingByExtension.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-4 text-center text-neutral-600">
                          لا توجد تمديدات مرسومة بعد.
                        </td>
                      </tr>
                    ) : (
                      report.cablingByExtension.map((ex) => (
                        <tr key={ex.method}>
                          <td className="px-3 py-2 font-bold text-black">{ex.labelAr}</td>
                          <td className="font-mono-tech px-3 py-2 text-center font-bold">
                            {ex.count}
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center text-teal-800">
                            {formatDecimal(ex.interBuildingMeters, 1)}m
                          </td>
                          <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-emerald-800">
                            {formatDecimal(ex.totalMeters, 1)}m
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Section 3: Cross-Building Links */}
          {report.crossBuildingLinks.length > 0 && (
            <section className={showSection('links') ? 'block space-y-2.5' : 'hidden print:block print:space-y-2.5'}>
              <div className="flex items-center gap-2 text-sm font-extrabold text-black">
                <GitBranch className="h-4 w-4 text-teal-700" />
                <span>
                  3. مسارات الربط بين المواقع والمباني ({report.crossBuildingLinks.length} مسار)
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-300">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 bg-teal-50 text-black">
                    <tr>
                      <th className="px-3 py-2 font-extrabold">المصدر والموقع</th>
                      <th className="px-3 py-2 font-extrabold">الهدف والموقع</th>
                      <th className="px-3 py-2 font-extrabold">نوع التوصيل</th>
                      <th className="px-3 py-2 font-extrabold">طريقة التمديد</th>
                      <th className="px-3 py-2 text-center font-extrabold">خارجي (م)</th>
                      <th className="px-3 py-2 text-center font-extrabold">الطول الكلي (+15%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {report.crossBuildingLinks.map((lnk) => (
                      <tr key={lnk.cableId}>
                        <td className="px-3 py-2 font-bold text-black">
                          {lnk.sourceName}{' '}
                          <span className="text-[11px] font-medium text-neutral-700">
                            ({lnk.sourceSiteName})
                          </span>
                        </td>
                        <td className="px-3 py-2 font-bold text-black">
                          {lnk.targetName}{' '}
                          <span className="text-[11px] font-medium text-neutral-700">
                            ({lnk.targetSiteName})
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold">{lnk.cableTypeLabel}</td>
                        <td className="px-3 py-2 font-semibold">{lnk.extensionMethodLabel}</td>
                        <td className="font-mono-tech px-3 py-2 text-center text-teal-900">
                          {formatDecimal(lnk.interBuildingMeters, 1)}m
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-teal-900">
                          {formatDecimal(lnk.totalMeters, 1)}m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Section 3B: Fiber Extensions & Connected Entities Report */}
          <section
            className={
              showSection('fiber') ? 'block space-y-3' : 'hidden print:block print:space-y-3'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-black">
                <Waypoints className="h-4 w-4 text-amber-700" />
                <span>
                  تقرير تمديدات الألياف البصرية والجهات الموصلة إليها ({report.fiberExtensions.length}{' '}
                  مسار • {report.fiberDestinations.length} جهة/مبنى)
                </span>
              </div>
              <div className="flex items-center gap-1.5 print:hidden">
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => void handleExportSpecializedPdf('fiber')}
                  className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5 text-amber-700" />
                  <span>PDF الألياف</span>
                </button>
              </div>
            </div>

            {/* Sub-table A: Entities / Buildings Connected via Fiber */}
            <div className="overflow-x-auto rounded-xl border border-amber-300">
              <div className="border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-extrabold text-amber-950">
                أولاً: الجهات والمباني التي تم توصيل الألياف البصرية إليها
              </div>
              <table className="w-full text-right text-xs">
                <thead className="border-b border-amber-200 bg-amber-50/50 text-black">
                  <tr>
                    <th className="px-3 py-2 font-extrabold">الجهة / المبنى الموصل إليه</th>
                    <th className="px-3 py-2 text-center font-extrabold">الكود</th>
                    <th className="px-3 py-2 font-extrabold">المصادر المرتبطة</th>
                    <th className="px-3 py-2 font-extrabold">الغرف الموصل إليها</th>
                    <th className="px-3 py-2 text-center font-extrabold">عدد المسارات</th>
                    <th className="px-3 py-2 text-center font-extrabold">أنواع الألياف</th>
                    <th className="px-3 py-2 text-center font-extrabold">خارجي (م)</th>
                    <th className="px-3 py-2 text-center font-extrabold">إجمالي الألياف (+15%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {report.fiberDestinations.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-4 text-center text-neutral-600">
                        لا توجد جهات أو مبانٍ موصلة بتمديدات ألياف بصرية حالياً.
                      </td>
                    </tr>
                  ) : (
                    report.fiberDestinations.map((fd) => (
                      <tr key={fd.destinationSubFacilityId} className="hover:bg-amber-50/40">
                        <td className="px-3 py-2 font-bold text-black">
                          {fd.destinationEntityName}{' '}
                          <span className="text-[11px] font-medium text-neutral-600">
                            ({fd.organizationName})
                          </span>
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center font-bold">
                          {fd.destinationSiteCode}
                        </td>
                        <td className="px-3 py-2 font-semibold text-neutral-800">
                          {fd.connectedFromSites.join(' ، ')}
                        </td>
                        <td className="px-3 py-2 text-neutral-700">
                          {fd.destinationRooms.length > 0 ? fd.destinationRooms.join(' ، ') : '—'}
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold">
                          {fd.fiberLinksCount}
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center text-[11px] font-bold text-amber-900">
                          {fd.cableTypesUsed.join(' • ')}
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center text-teal-900">
                          {formatDecimal(fd.interBuildingFiberMeters, 1)}m
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-amber-900">
                          {formatDecimal(fd.totalFiberMeters, 1)}m
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Sub-table B: Detailed Fiber Cable Runs */}
            <div className="overflow-x-auto rounded-xl border border-slate-300">
              <div className="border-b border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-extrabold text-black">
                ثانياً: تفاصيل مسارات تمديدات الألياف البصرية
              </div>
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-black">
                  <tr>
                    <th className="px-3 py-2 font-extrabold">المصدر (المبنى / الدور / النقطة)</th>
                    <th className="px-3 py-2 font-extrabold">الجهة / المبنى الموصل إليه</th>
                    <th className="px-3 py-2 font-extrabold">الدور / الغرفة / النقطة</th>
                    <th className="px-3 py-2 text-center font-extrabold">نطاق التمديد</th>
                    <th className="px-3 py-2 font-extrabold">نوع الألياف</th>
                    <th className="px-3 py-2 font-extrabold">طريقة التمديد</th>
                    <th className="px-3 py-2 text-center font-extrabold">الطول (+15%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {report.fiberExtensions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-neutral-600">
                        لا توجد مسارات ألياف بصرية مرسومة في المخطط بعد.
                      </td>
                    </tr>
                  ) : (
                    report.fiberExtensions.map((fe) => (
                      <tr key={fe.cableId} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-bold text-black">
                          {fe.sourceElementName}
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            {fe.sourceSiteName} • {fe.sourceFloorName} • {fe.sourceRoomName}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-bold text-amber-950">
                          {fe.destinationEntityName}{' '}
                          <span className="font-mono-tech text-[10.5px] text-neutral-600">
                            ({fe.destinationSiteCode})
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold text-black">
                          {fe.destinationElementName}
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            {fe.destinationFloorName} • {fe.destinationRoomName}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-950">
                            {fe.connectionScopeLabelAr}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold">{fe.cableTypeLabel}</td>
                        <td className="px-3 py-2 text-neutral-800">{fe.extensionMethodLabel}</td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-amber-900">
                          {formatDecimal(fe.totalMeters, 1)}m
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3C: Switch-to-Switch Interconnection Report */}
          <section
            className={
              showSection('switches') ? 'block space-y-2.5' : 'hidden print:block print:space-y-2.5'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-black">
                <Network className="h-4 w-4 text-indigo-700" />
                <span>
                  تقرير اتصال سويتش بسويتش آخر ({report.switchToSwitchLinks.length} اتصال)
                </span>
              </div>
              <div className="flex items-center gap-1.5 print:hidden">
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => void handleExportSpecializedPdf('switches')}
                  className="flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-950 hover:bg-indigo-100 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5 text-indigo-700" />
                  <span>PDF السويتشات</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-indigo-300">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-indigo-200 bg-indigo-50 text-black">
                  <tr>
                    <th className="px-3 py-2 font-extrabold">السويتش المصدر والموقع</th>
                    <th className="px-3 py-2 font-extrabold">السويتش الهدف والموقع</th>
                    <th className="px-3 py-2 text-center font-extrabold">نطاق الاتصال</th>
                    <th className="px-3 py-2 font-extrabold">نوع الكيبل / الوسط</th>
                    <th className="px-3 py-2 font-extrabold">طريقة التمديد</th>
                    <th className="px-3 py-2 text-center font-extrabold">الطول (+15%)</th>
                    <th className="px-3 py-2 text-center font-extrabold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {report.switchToSwitchLinks.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-neutral-600">
                        لا توجد وصلات ربط مباشرة بين سويتش وسويتش آخر حالياً.
                      </td>
                    </tr>
                  ) : (
                    report.switchToSwitchLinks.map((sw) => (
                      <tr
                        key={sw.cableId}
                        className={sw.exceedsLimit ? 'bg-rose-50/70' : 'hover:bg-indigo-50/30'}
                      >
                        <td className="px-3 py-2 font-bold text-black">
                          {sw.sourceSwitchName}{' '}
                          <span className="font-mono-tech rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                            {sw.sourceSwitchPorts}P
                          </span>
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            {sw.sourceSiteName} • {sw.sourceFloorName} • {sw.sourceRoomName}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-bold text-black">
                          {sw.targetSwitchName}{' '}
                          <span className="font-mono-tech rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                            {sw.targetSwitchPorts}P
                          </span>
                          <div className="text-[10.5px] font-medium text-neutral-600">
                            {sw.targetSiteName} • {sw.targetFloorName} • {sw.targetRoomName}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10.5px] font-bold text-indigo-950">
                            {sw.connectionScopeLabelAr}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          {sw.cableTypeLabel}{' '}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              sw.isFiber
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-sky-100 text-sky-900'
                            }`}
                          >
                            {sw.isFiber ? 'ألياف' : 'نحاسي'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-neutral-800">{sw.extensionMethodLabel}</td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-indigo-900">
                          {formatDecimal(sw.totalMeters, 1)}m
                        </td>
                        <td className="px-3 py-2 text-center font-bold">
                          {sw.exceedsLimit ? (
                            <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[10.5px] text-rose-800">
                              تجاوز الحد
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10.5px] text-emerald-900">
                              مطابق
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3D: Entities, Rooms, Per-Room Network Points & Extended Meters Data Table */}
          <section
            className={
              showSection('roomsData')
                ? 'block space-y-3'
                : 'hidden print:block print:space-y-3'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-black">
                <Table2 className="h-4 w-4 text-sky-700" />
                <span>
                  جدول بيانات الجهات والغرف وعدد كل نقطة شبكية والأمتار الممددة (
                  {filteredRoomRows.length} غرفة / نطاق)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                {subFacilities.length > 1 && (
                  <select
                    aria-label="تصفية جدول الغرف حسب المبنى"
                    value={roomSiteFilter}
                    onChange={(e) => setRoomSiteFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                  >
                    <option value="all">كل المباني ({subFacilities.length})</option>
                    {subFacilities.map((sf) => (
                      <option key={sf.id} value={sf.id}>
                        {sf.name} ({sf.code})
                      </option>
                    ))}
                  </select>
                )}
                <div className="relative">
                  <Search className="pointer-events-none absolute right-2 top-1.5 h-3.5 w-3.5 text-neutral-500" />
                  <input
                    type="text"
                    value={roomSearchQuery}
                    onChange={(e) => setRoomSearchQuery(e.target.value)}
                    placeholder="بحث بالغرفة أو الدور..."
                    className="w-40 rounded-lg border border-slate-300 bg-white py-1 pr-7 pl-2 text-[11px] font-bold text-black"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>تصدير Excel</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => void handleExportSpecializedPdf('rooms_data')}
                  className="flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>تصدير PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-sky-300">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-sky-200 bg-sky-50 text-black">
                  <tr>
                    <th className="px-2.5 py-2 font-extrabold">الجهة / المبنى</th>
                    <th className="px-2.5 py-2 font-extrabold">الدور</th>
                    <th className="px-2.5 py-2 font-extrabold">الغرفة / المساحة</th>
                    <th className="px-2 py-2 text-center font-extrabold">إجمالي النقاط</th>
                    <th className="px-2 py-2 text-center font-extrabold">مخارج جدارية</th>
                    <th className="px-2 py-2 text-center font-extrabold">منافذ RJ45</th>
                    <th className="px-2 py-2 text-center font-extrabold">Wi-Fi</th>
                    <th className="px-2 py-2 text-center font-extrabold">ألياف</th>
                    <th className="px-2 py-2 text-center font-extrabold">أجهزة</th>
                    <th className="px-2 py-2 text-center font-extrabold">سويتشات</th>
                    <th className="px-2 py-2 text-center font-extrabold">المسارات</th>
                    <th className="px-2.5 py-2 text-center font-extrabold">الأمتار الممددة (+15%)</th>
                    <th className="px-2.5 py-2 font-extrabold">تفصيل النقاط في الغرفة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredRoomRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="px-3 py-5 text-center text-neutral-600">
                        لا توجد غرف أو مساحات مطابقة للعرض حالياً.
                      </td>
                    </tr>
                  ) : (
                    filteredRoomRows.map((rm) => (
                      <tr key={rm.rowKey} className="hover:bg-sky-50/40">
                        <td className="px-2.5 py-2 font-bold text-black">
                          {rm.siteName}{' '}
                          <span className="font-mono-tech text-[10px] text-neutral-600">
                            ({rm.siteCode})
                          </span>
                        </td>
                        <td className="px-2.5 py-2 font-semibold text-neutral-800">{rm.floorName}</td>
                        <td className="px-2.5 py-2 font-bold text-black">
                          {rm.roomName}
                          <div className="text-[10px] font-medium text-neutral-600">
                            {rm.roomZoneLabel}
                            {rm.roomAreaSqM > 0 ? ` • ${formatDecimal(rm.roomAreaSqM, 1)} م²` : ''}
                          </div>
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-extrabold text-sky-900">
                          {rm.totalNetworkPoints}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center">{rm.wallJacksCount}</td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {rm.keystonePortsCount}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center">{rm.wifiApsCount}</td>
                        <td className="font-mono-tech px-2 py-2 text-center text-amber-900">
                          {rm.fiberNodesCount}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center">
                          {rm.computersCount + rm.printersCount + rm.serversCount}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center">{rm.switchesCount}</td>
                        <td className="font-mono-tech px-2 py-2 text-center">{rm.cablesCount}</td>
                        <td className="font-mono-tech px-2.5 py-2 text-center font-extrabold text-emerald-800">
                          {formatDecimal(rm.totalCableMeters, 1)}m
                        </td>
                        <td className="px-2.5 py-2 text-[11px] font-medium text-neutral-800">
                          {rm.pointsSummaryAr}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredRoomRows.length > 0 && (
                  <tfoot className="border-t-2 border-sky-300 bg-emerald-50/80 font-extrabold text-black">
                    <tr>
                      <td colSpan={3} className="px-2.5 py-2 text-emerald-950">
                        الإجمالي ({filteredRoomRows.length} غرفة / نطاق)
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center text-sky-950">
                        {filteredRoomTotals.totalNetworkPoints}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.wallJacksCount}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.keystonePortsCount}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.wifiApsCount}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.fiberNodesCount}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.endpointsCount}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.switchesCount}
                      </td>
                      <td className="font-mono-tech px-2 py-2 text-center">
                        {filteredRoomTotals.cablesCount}
                      </td>
                      <td className="font-mono-tech px-2.5 py-2 text-center text-emerald-900">
                        {formatDecimal(filteredRoomTotals.totalCableMeters, 1)}m
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-emerald-950">
                        شامل هامش أمان التمديد (+15%)
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>

          {/* Section 4: System-wide Saved Entities Summary (SQLite) */}
          {systemEntities.length > 0 && (
            <section className={showSection('entities') ? 'block space-y-2.5' : 'hidden print:block print:space-y-2.5'}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-black">
                  <Database className="h-4 w-4 text-indigo-700" />
                  <span>
                    ملخص كافة الكيانات المسجلة في النظام ({systemEntities.length} كيانات)
                  </span>
                </div>
                <span className="font-mono-tech rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-extrabold text-indigo-950">
                  الإجمالي العام: {systemTotals.sitesCount} مواقع • {systemTotals.floorsCount} أدوار •{' '}
                  {systemTotals.cablesCount} مسار ({formatDecimal(systemTotals.totalCableMeters, 1)}m)
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-300">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 text-black">
                    <tr>
                      <th className="px-3 py-2 font-extrabold">الجهة</th>
                      <th className="px-3 py-2 font-extrabold">الكيان / المنشأة</th>
                      <th className="px-3 py-2 text-center font-extrabold">الكود</th>
                      <th className="px-3 py-2 text-center font-extrabold">عدد المواقع</th>
                      <th className="px-3 py-2 text-center font-extrabold">الأدوار</th>
                      <th className="px-3 py-2 text-center font-extrabold">المكونات</th>
                      <th className="px-3 py-2 text-center font-extrabold">المسارات</th>
                      <th className="px-3 py-2 text-center font-extrabold">إجمالي التمديدات (+15%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {systemEntities.map((ent) => (
                      <tr
                        key={ent.id}
                        className={ent.isActiveWorkspace ? 'bg-sky-50/70' : 'hover:bg-slate-50'}
                      >
                        <td className="px-3 py-2 font-bold">{ent.organizationName}</td>
                        <td className="px-3 py-2 font-bold">
                          {ent.facilityName}
                          {ent.isActiveWorkspace && (
                            <span className="mr-1.5 rounded bg-sky-700 px-1.5 py-0.5 text-[10px] text-white">
                              الكيان النشط
                            </span>
                          )}
                        </td>
                        <td className="font-mono-tech px-3 py-2 text-center font-bold">{ent.siteCode}</td>
                        <td className="font-mono-tech px-3 py-2 text-center font-bold">{ent.sitesCount}</td>
                        <td className="font-mono-tech px-3 py-2 text-center">{ent.floorsCount}</td>
                        <td className="font-mono-tech px-3 py-2 text-center">{ent.elementsCount}</td>
                        <td className="font-mono-tech px-3 py-2 text-center">{ent.cablesCount}</td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-sky-900">
                          {formatDecimal(ent.totalCableMeters, 1)}m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Section 5: Consolidated BOM */}
          <section className={showSection('bom') ? 'block space-y-2.5' : 'hidden print:block print:space-y-2.5'}>
            <div className="text-sm font-extrabold text-black">
              بنود جدول الكميات والتجهيزات الهندسية الموحد ({report.bomReport.lineItems.length} بند)
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-300">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 bg-slate-100 text-black">
                  <tr>
                    <th className="px-3 py-2.5 font-extrabold">الفئة</th>
                    <th className="px-3 py-2.5 font-extrabold">البند / التجهيز</th>
                    <th className="px-3 py-2.5 font-extrabold">المواصفات الفنية</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">الكمية</th>
                    <th className="px-3 py-2.5 text-center font-extrabold">الوحدة</th>
                    <th className="px-3 py-2.5 font-extrabold">ملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {report.bomReport.lineItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-neutral-600">
                        لا توجد بنود مضافة بعد.
                      </td>
                    </tr>
                  ) : (
                    report.bomReport.lineItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-bold text-black">{item.category}</td>
                        <td className="px-3 py-2 font-bold text-black">{item.itemName}</td>
                        <td className="px-3 py-2 font-medium text-neutral-800">{item.spec}</td>
                        <td className="font-mono-tech px-3 py-2 text-center font-extrabold text-sky-900">
                          {item.unit === 'متر'
                            ? formatDecimal(item.quantity, 1)
                            : formatDecimal(item.quantity, 0)}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold">{item.unit}</td>
                        <td className="px-3 py-2 font-medium text-neutral-700">{item.notes ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
