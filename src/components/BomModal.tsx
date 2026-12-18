import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  FileDown,
  GripHorizontal,
  Printer,
  RotateCcw,
  Server,
  X,
} from 'lucide-react';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { usePlannerStore } from '../store/usePlannerStore';
import {
  bomReportToCsv,
  generateBomReport,
  generateMultiSiteBomReport,
} from '../utils/bomCalculator';
import { formatDecimal } from '../utils/numberFormat';
import { exportProjectToPdf } from '../utils/projectExport';

export const BomModal: React.FC = () => {
  const isOpen = usePlannerStore((s) => s.isBomModalOpen);
  const setBomModalOpen = usePlannerStore((s) => s.setBomModalOpen);
  const setPrintModalOpen = usePlannerStore((s) => s.setPrintModalOpen);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const layers = usePlannerStore((s) => s.layers);
  const [scope, setScope] = useState<'floor' | 'subFacility' | 'entity'>('floor');
  const { windowRef, windowStyle, dragHandleProps, isMoved, resetPosition } = useDraggableWindow({
    padding: 12,
    storageKey: 'netplan-modal-pos-bom',
    activeKey: isOpen,
  });

  if (!isOpen) return null;

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];
  const activeSubFacility = subFacilities.find((sf) => sf.id === activeSite.subFacilityId);
  const subFacilitySites = activeSubFacility
    ? sites.filter((s) => s.subFacilityId === activeSubFacility.id)
    : [activeSite];

  const report =
    scope === 'floor'
      ? generateBomReport(activeSite, facility, activeSubFacility?.name, sites)
      : scope === 'subFacility'
      ? generateMultiSiteBomReport(
          subFacilitySites,
          `جميع أدوار ${activeSubFacility?.name ?? 'المرفق'} (${subFacilitySites.length} أدوار)`,
          activeSubFacility?.code ?? activeSite.siteCode,
          facility,
          activeSubFacility?.name
        )
      : generateMultiSiteBomReport(
          sites,
          `كامل الكيان (${subFacilities.length} مرافق • ${sites.length} أدوار)`,
          facility.siteCode,
          facility
        );

  const handleDownloadCsv = () => {
    const csvContent = bomReportToCsv(report);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BOM-${report.siteCode}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs text-black">
      <div
        id="bom-print-area"
        ref={windowRef}
        style={windowStyle}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Formal Header */}
        <div
          {...dragHandleProps}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <GripHorizontal className="h-4 w-4 text-slate-400 shrink-0 print:hidden" aria-hidden="true" />
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-black">
                جدول الكميات والمواصفات الهندسية (Auto-BOM)
              </h2>
              <p className="text-xs font-medium text-neutral-800">
                {facility.organizationName} • {facility.facilityName}
                {report.subFacilityName ? ` / ${report.subFacilityName}` : ''} —{' '}
                <span className="font-bold text-black">{report.siteName}</span> (
                <span className="font-mono-tech">{report.siteCode}</span>)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="flex items-center rounded-xl border border-slate-300 bg-white p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setScope('floor')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  scope === 'floor' ? 'bg-sky-700 text-white' : 'text-black hover:bg-slate-100'
                }`}
              >
                الدور الحالي
              </button>
              <button
                type="button"
                onClick={() => setScope('subFacility')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  scope === 'subFacility'
                    ? 'bg-sky-700 text-white'
                    : 'text-black hover:bg-slate-100'
                }`}
              >
                المرفق الحالي ({subFacilitySites.length})
              </button>
              <button
                type="button"
                onClick={() => setScope('entity')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  scope === 'entity' ? 'bg-sky-700 text-white' : 'text-black hover:bg-slate-100'
                }`}
              >
                كامل الكيان ({subFacilities.length} مرافق)
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>تصدير CSV / Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void exportProjectToPdf({
                  facility,
                  subFacilities,
                  sites,
                  activeSiteId: activeSite.id,
                  layers,
                  printConfig: {
                    scope:
                      scope === 'floor'
                        ? 'floor'
                        : scope === 'subFacility'
                        ? 'building'
                        : 'entity',
                    targetBuildingId: activeSubFacility?.id,
                    sortMode: 'building_floor_asc',
                    includeBomTable: true,
                    showFloorKpiBar: true,
                  },
                })
              }
              className="flex items-center gap-1.5 rounded-xl bg-rose-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-800 transition cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              <span>تصدير ملف PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBomModalOpen(false);
                setPrintModalOpen(true, {
                  scope:
                    scope === 'floor'
                      ? 'floor'
                      : scope === 'subFacility'
                      ? 'building'
                      : 'entity',
                  targetBuildingId: activeSubFacility?.id,
                  includeBomTable: true,
                });
              }}
              className="flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-950 hover:bg-sky-100 transition cursor-pointer"
            >
              <Printer className="h-4 w-4 text-sky-700" />
              <span>فرز وطباعة المخططات</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-slate-100 transition cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة الجدول</span>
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
              onClick={() => setBomModalOpen(false)}
              className="rounded-xl p-2 text-black hover:bg-slate-200/70 transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto print:overflow-visible p-6">
          {/* Official Facility Metadata Strip */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-4">
            <div>
              <div className="flex items-center gap-1 text-[10px] font-bold text-neutral-800">
                <Building2 className="h-3 w-3 text-sky-700" />
                <span>الجهة</span>
              </div>
              <div className="mt-0.5 font-bold text-black">{facility.organizationName}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-neutral-800">المنشأة والنوع</div>
              <div className="mt-0.5 font-bold text-black">
                {facility.facilityName} ({facility.facilityType})
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-neutral-800">المرافق والأدوار</div>
              <div className="mt-0.5 font-bold text-black">
                {subFacilities.length} مرافق • {sites.length} أدوار
                {facility.city ? ` • ${facility.city}` : ''}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-neutral-800">المهندس / المرجع</div>
              <div className="mt-0.5 font-bold text-black">
                {facility.contactEngineer || '—'}
                {facility.referenceNumber ? ` (${facility.referenceNumber})` : ''}
              </div>
            </div>
          </div>

          {report.overLimitCablesCount > 0 || report.overPoeSwitchesCount > 0 ? (
            <div className="flex items-start gap-3 rounded-xl border border-rose-400 bg-rose-50 p-3.5 text-xs text-black">
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <div className="font-bold text-rose-900">تنبيهات هندسية يجب معالجتها قبل الاعتماد:</div>
                <ul className="mt-1 list-disc space-y-0.5 pr-4 font-medium">
                  {report.overLimitCablesCount > 0 && (
                    <li>
                      يوجد {report.overLimitCablesCount} مسار كيبل يتجاوز الحد القياسي المعياري للمسار (90م للنحاسي / حد الألياف).
                    </li>
                  )}
                  {report.overPoeSwitchesCount > 0 && (
                    <li>
                      يوجد {report.overPoeSwitchesCount} سويتش يتجاوز ميزانية طاقة PoE المتاحة.
                    </li>
                  )}
                </ul>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-black">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>جميع المسارات (النحاسية والألياف البصرية) وميزانيات الطاقة مطابقة للمعايير الهندسية.</span>
            </div>
          )}

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-neutral-800">أطوال الكابلات (+15%)</div>
              <div className="font-mono-tech mt-1 text-lg font-extrabold text-black">
                {formatDecimal(report.totalCableMeters, 1)}m
              </div>
              <div className="text-[11px] text-black">
                نحاسي: <span className="font-bold">{formatDecimal(report.cableRolls305m, 0)} لفة</span>
                {(report.totalFiberMeters ?? 0) > 0 && (
                  <>
                    {' • '}ألياف: <span className="font-bold text-amber-800">{formatDecimal(report.totalFiberMeters ?? 0, 1)}m</span>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-neutral-800">نقاط الشبكة (Faceplates)</div>
              <div className="font-mono-tech mt-1 text-lg font-extrabold text-black">
                {report.faceplatesCount} علبة
              </div>
              <div className="text-[11px] text-black">
                Keystone Jacks: <span className="font-bold">{report.keystoneJacksCount}</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-neutral-800">السويتشات ولوحات التوزيع</div>
              <div className="font-mono-tech mt-1 text-lg font-extrabold text-black">
                {report.totalSwitches} سويتش
              </div>
              <div className="text-[11px] text-black">
                Patch Panels:{' '}
                <span className="font-bold">
                  {report.patchPanels24Total + report.patchPanels48Total} لوحة
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-neutral-800">نقاط التغطية اللاسلكية (Wi-Fi)</div>
              <div className="font-mono-tech mt-1 text-lg font-extrabold text-black">
                {report.wifiAp15wCount + report.wifiAp30wCount} AP
              </div>
              <div className="text-[11px] text-black">
                الكبائن: <span className="font-bold">{report.racksCount} Rack</span>
              </div>
            </div>
          </div>

          {/* Main Formal BOM Table */}
          <div className="overflow-hidden rounded-xl border border-slate-300">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-300 bg-slate-100 text-black">
                <tr>
                  <th className="px-4 py-3 font-extrabold">الفئة</th>
                  <th className="px-4 py-3 font-extrabold">البند / التجهيز</th>
                  <th className="px-4 py-3 font-extrabold">المواصفات الفنية</th>
                  <th className="px-4 py-3 text-center font-extrabold">الكمية</th>
                  <th className="px-4 py-3 text-center font-extrabold">الوحدة</th>
                  <th className="px-4 py-3 font-extrabold">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white text-black">
                {report.lineItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center font-semibold text-black">
                      لا توجد عناصر مضافة على المخطط بعد.
                    </td>
                  </tr>
                ) : (
                  report.lineItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-black">{item.category}</td>
                      <td className="px-4 py-3 font-bold text-black">{item.itemName}</td>
                      <td className="px-4 py-3 font-medium text-black">{item.spec}</td>
                      <td className="font-mono-tech px-4 py-3 text-center text-sm font-extrabold text-black">
                        {item.unit === 'متر'
                          ? formatDecimal(item.quantity, 1)
                          : formatDecimal(item.quantity, 0)}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-black">{item.unit}</td>
                      <td className="px-4 py-3 font-medium text-neutral-800">{item.notes ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Rack Patch Panel Breakdown */}
          {report.rackRecommendations.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold text-black">
                <Server className="h-4 w-4 text-indigo-700" />
                <span>توصية لوحات التوزيع (Patch Panels) لكل راك</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {report.rackRecommendations.map((rec) => (
                  <div
                    key={rec.rackId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-mono-tech font-bold text-black">{rec.rackName}</div>
                      <div className="text-[11px] font-medium text-neutral-800">
                        المنافذ المنتهية: {rec.terminatedPorts} منفذ
                      </div>
                    </div>
                    <div className="text-left font-bold text-black">
                      {rec.patchPanels48 > 0 && <div>{rec.patchPanels48} × Patch Panel 48P</div>}
                      {rec.patchPanels24 > 0 && <div>{rec.patchPanels24} × Patch Panel 24P</div>}
                      {rec.patchPanels24 === 0 && rec.patchPanels48 === 0 && (
                        <span className="text-neutral-700">لا يوجد</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
