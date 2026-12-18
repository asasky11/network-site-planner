import React, { useMemo, useState } from 'react';
import {
  Building2,
  Download,
  FileSpreadsheet,
  FileText,
  Network,
  Printer,
  X,
} from 'lucide-react';
import {
  NETWORK_DEVICE_CATEGORY_LABELS,
  NetworkScanRangeReportBundle,
  networkRangeReportToCsv,
  networkRangeReportToExcelHtml,
} from '../utils/networkRangeReport';
import { exportNetworkRangeReportPdf } from '../utils/projectExport';

interface NetworkRangeReportModalProps {
  bundle: NetworkScanRangeReportBundle;
  initialRangeKey: string | null;
  onClose: () => void;
}

export const NetworkRangeReportModal: React.FC<NetworkRangeReportModalProps> = ({
  bundle,
  initialRangeKey,
  onClose,
}) => {
  const [selectedRangeKey, setSelectedRangeKey] = useState<string>(initialRangeKey ?? 'all');
  const [separatePagesOnPrint, setSeparatePagesOnPrint] = useState<boolean>(true);
  const [pdfExporting, setPdfExporting] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const activeOnlyRangeKey = selectedRangeKey === 'all' ? null : selectedRangeKey;

  const visibleRanges = useMemo(
    () =>
      activeOnlyRangeKey
        ? bundle.rangeReports.filter((r) => r.rangeKey === activeOnlyRangeKey)
        : bundle.rangeReports,
    [bundle.rangeReports, activeOnlyRangeKey]
  );

  const totals = useMemo(() => {
    let totalDevices = 0;
    let active = 0;
    let silent = 0;
    let dormant = 0;
    let computers = 0;
    let printers = 0;
    let infra = 0;
    let camerasMobiles = 0;
    for (const r of visibleRanges) {
      totalDevices += r.totalDevices;
      active += r.activeCount;
      silent += r.silentCount;
      dormant += r.dormantCount;
      computers += r.categoryCounts.computer;
      printers += r.categoryCounts.printer;
      infra +=
        r.categoryCounts.switch +
        r.categoryCounts.router +
        r.categoryCounts.server +
        r.categoryCounts.wifiAp;
      camerasMobiles += r.categoryCounts.camera + r.categoryCounts.mobile;
    }
    return { totalDevices, active, silent, dormant, computers, printers, infra, camerasMobiles };
  }, [visibleRanges]);

  const handleDownloadCsv = () => {
    const csv = networkRangeReportToCsv(bundle, activeOnlyRangeKey);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const tag = (activeOnlyRangeKey || 'all-ranges').replace(/[^a-zA-Z0-9._-]+/g, '_');
    a.href = url;
    a.download = `network-range-report-${tag}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedbackMsg('تم تصدير تقرير نطاقات IP بصيغة CSV بنجاح.');
  };

  const handleDownloadExcel = () => {
    const html = networkRangeReportToExcelHtml(bundle, activeOnlyRangeKey);
    const blob = new Blob([`\uFEFF${html}`], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const tag = (activeOnlyRangeKey || 'all-ranges').replace(/[^a-zA-Z0-9._-]+/g, '_');
    a.href = url;
    a.download = `network-range-report-${tag}-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedbackMsg('تم تصدير تقرير نطاقات IP بصيغة Excel بنجاح.');
  };

  const handleDownloadPdf = async () => {
    setPdfExporting(true);
    setFeedbackMsg(null);
    try {
      const filename = await exportNetworkRangeReportPdf({
        bundle,
        onlyRangeKey: activeOnlyRangeKey,
      });
      setFeedbackMsg(`تم تصدير ملف PDF بنجاح: ${filename}`);
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'تعذر تصدير ملف PDF');
    } finally {
      setPdfExporting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs text-black"
    >
      <div
        id="network-range-report-print-area"
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Top Modal Action Bar (hidden during print) */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-700 text-white">
              <Network className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-black">
                معاينة وطباعة تقارير نطاقات IP وعدد الأجهزة وأنواعها
              </h2>
              <p className="text-[11px] font-semibold text-neutral-700">
                يمكنك طباعة تقرير مخصص لكل نطاق IP على حدة أو تقرير شامل لجميع النطاقات المبحوثة.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="اختيار نطاق IP للتقرير"
              value={selectedRangeKey}
              onChange={(e) => setSelectedRangeKey(e.target.value)}
              className="font-mono-tech rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black"
            >
              <option value="all">
                جميع النطاقات ({bundle.rangeReports.length} نطاق • {bundle.totalDevicesCount} جهاز)
              </option>
              {bundle.rangeReports.map((r) => (
                <option key={r.rangeKey} value={r.rangeKey}>
                  {r.rangeLabel} ({r.totalDevices} جهاز)
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-black transition cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>طباعة التقرير</span>
            </button>

            <button
              type="button"
              disabled={pdfExporting || visibleRanges.length === 0}
              onClick={() => void handleDownloadPdf()}
              className="flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-rose-800 disabled:opacity-50 transition cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{pdfExporting ? 'جاري التصدير...' : 'تصدير PDF'}</span>
            </button>

            <button
              type="button"
              disabled={visibleRanges.length === 0}
              onClick={handleDownloadExcel}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 transition cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              disabled={visibleRanges.length === 0}
              onClick={handleDownloadCsv}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black hover:bg-slate-100 disabled:opacity-50 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة التقرير"
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Print Options Strip (hidden during print) */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-sky-50/60 px-5 py-2 text-[11px]">
          <label className="flex items-center gap-1.5 font-bold text-sky-950 cursor-pointer">
            <input
              type="checkbox"
              checked={separatePagesOnPrint}
              onChange={(e) => setSeparatePagesOnPrint(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
            />
            <span>فصل كل نطاق IP في صفحة طباعة مستقلة عند الطباعة</span>
          </label>
          {feedbackMsg && <span className="font-bold text-emerald-800">{feedbackMsg}</span>}
        </div>

        {/* Printable Document Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
          {/* Official Printable Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border-2 border-slate-900 bg-slate-50 p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-800">
                <Building2 className="h-4 w-4" />
                <span>{bundle.facility.organizationName || 'المنشأة'}</span>
                <span>•</span>
                <span>{bundle.facility.facilityName || 'الموقع'}</span>
              </div>
              <h1 className="text-lg font-extrabold text-black">
                {activeOnlyRangeKey
                  ? `تقرير فحص نطاق IP: ${visibleRanges[0]?.rangeLabel ?? activeOnlyRangeKey}`
                  : 'تقرير فحص الشبكة وتوزيع الأجهزة وأنواعها حسب نطاقات IP'}
              </h1>
              {bundle.searchFilterLabel && (
                <div className="text-xs font-bold text-indigo-900">
                  فلتر بحث النطاق المطبق:{' '}
                  <span className="font-mono-tech rounded bg-indigo-100 px-1.5 py-0.5">
                    {bundle.searchFilterLabel}
                  </span>
                </div>
              )}
            </div>
            <div className="space-y-0.5 text-left text-[11px] font-bold text-slate-700">
              <div>
                التاريخ:{' '}
                <span className="font-mono-tech">
                  {new Date(bundle.generatedAtIso).toLocaleDateString('ar-SA')}
                </span>
              </div>
              <div>
                الوقت:{' '}
                <span className="font-mono-tech">
                  {new Date(bundle.generatedAtIso).toLocaleTimeString('ar-SA')}
                </span>
              </div>
              {bundle.scan && (
                <div>
                  المنفذ:{' '}
                  <span className="font-mono-tech">{bundle.scan.interfaceName}</span>
                </div>
              )}
            </div>
          </div>

          {/* Executive Summary KPI Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
            <div className="rounded-xl border border-slate-300 bg-white p-3 text-center">
              <div className="text-[10.5px] font-bold text-slate-600">نطاقات IP</div>
              <div className="font-mono-tech text-xl font-extrabold text-slate-900">
                {visibleRanges.length}
              </div>
            </div>
            <div className="rounded-xl border border-sky-300 bg-sky-50/70 p-3 text-center">
              <div className="text-[10.5px] font-bold text-sky-900">إجمالي الأجهزة</div>
              <div className="font-mono-tech text-xl font-extrabold text-sky-950">
                {totals.totalDevices}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-center">
              <div className="text-[10.5px] font-bold text-emerald-900">أجهزة نشطة</div>
              <div className="font-mono-tech text-xl font-extrabold text-emerald-950">
                {totals.active}
              </div>
            </div>
            <div className="rounded-xl border border-teal-300 bg-teal-50/70 p-3 text-center">
              <div className="text-[10.5px] font-bold text-teal-900">كمبيوترات</div>
              <div className="font-mono-tech text-xl font-extrabold text-teal-950">
                {totals.computers}
              </div>
            </div>
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-center">
              <div className="text-[10.5px] font-bold text-amber-900">طابعات شبكية</div>
              <div className="font-mono-tech text-xl font-extrabold text-amber-950">
                {totals.printers}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-300 bg-indigo-50/70 p-3 text-center">
              <div className="text-[10.5px] font-bold text-indigo-900">شبكات وخوادم</div>
              <div className="font-mono-tech text-xl font-extrabold text-indigo-950">
                {totals.infra}
              </div>
            </div>
          </div>

          {/* Master Summary Table per IP Range */}
          <div className="space-y-2">
            <h3 className="text-sm font-extrabold text-black">
              1) ملخص جميع نطاقات IP وعدد الأجهزة وتوزيع الأنواع لكل نطاق
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-300">
              <table className="w-full text-right text-[11px]">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="px-2.5 py-2 font-extrabold">نطاق IP / التسمية</th>
                    <th className="px-2 py-2 text-center font-extrabold">الإجمالي</th>
                    <th className="px-2 py-2 text-center font-extrabold">نشط/صامت/خامل</th>
                    <th className="px-2 py-2 text-center font-extrabold">كمبيوتر</th>
                    <th className="px-2 py-2 text-center font-extrabold">طابعة</th>
                    <th className="px-2 py-2 text-center font-extrabold">سويتش</th>
                    <th className="px-2 py-2 text-center font-extrabold">راوتر</th>
                    <th className="px-2 py-2 text-center font-extrabold">خادم</th>
                    <th className="px-2 py-2 text-center font-extrabold">Wi-Fi</th>
                    <th className="px-2 py-2 text-center font-extrabold">كاميرا</th>
                    <th className="px-2 py-2 text-center font-extrabold">جوال</th>
                    <th className="px-2 py-2 text-center font-extrabold">أخرى</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {visibleRanges.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-6 text-center font-bold text-slate-600">
                        لا توجد أجهزة مطابقة لهذا النطاق حالياً.
                      </td>
                    </tr>
                  ) : (
                    visibleRanges.map((r) => (
                      <tr key={r.rangeKey} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 font-bold text-black">
                          <div className="font-mono-tech">{r.rangeLabel}</div>
                          <div className="font-mono-tech text-[10px] text-slate-600">
                            {r.firstIp} ← {r.lastIp}
                          </div>
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-extrabold text-sky-900">
                          {r.totalDevices}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          <span className="text-emerald-700">{r.activeCount}</span> /{' '}
                          <span className="text-amber-700">{r.silentCount}</span> /{' '}
                          <span className="text-slate-600">{r.dormantCount}</span>
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.computer}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold text-amber-800">
                          {r.categoryCounts.printer}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.switch}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.router}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.server}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.wifiAp}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.camera}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.mobile}
                        </td>
                        <td className="font-mono-tech px-2 py-2 text-center font-bold">
                          {r.categoryCounts.unknown}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Individual Per-Range Detailed Reports */}
          {visibleRanges.map((r, idx) => (
            <div
              key={`detail-range-${r.rangeKey}`}
              className={`space-y-3 rounded-xl border border-slate-300 bg-white p-4 ${
                separatePagesOnPrint && idx > 0 ? 'print:break-before-page' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div>
                  <h3 className="text-sm font-extrabold text-black">
                    {idx + 2}) تقرير نطاق IP:{' '}
                    <span className="font-mono-tech text-sky-900">{r.rangeLabel}</span>
                  </h3>
                  <div className="font-mono-tech text-[11px] font-bold text-slate-600">
                    النطاق الفعلي: {r.firstIp} → {r.lastIp} • إجمالي الأجهزة: {r.totalDevices} (نشط:{' '}
                    {r.activeCount} | صامت: {r.silentCount} | خامل: {r.dormantCount})
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {r.categoryBreakdown.map((cb) => (
                    <span
                      key={cb.category}
                      className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[10.5px] font-extrabold text-sky-950"
                    >
                      {cb.labelAr}: <span className="font-mono-tech">{cb.count}</span> ({cb.percent}
                      %)
                    </span>
                  ))}
                </div>
              </div>

              {/* OS & Vendors mini-summary for this range */}
              <div className="flex flex-wrap gap-3 text-[11px] font-bold text-slate-700">
                <div>
                  أنظمة التشغيل:{' '}
                  {r.osBreakdown.map((o) => `${o.labelAr} (${o.count})`).join(' • ') || '—'}
                </div>
                <div>
                  الشركات المصنّعة:{' '}
                  {r.vendorBreakdown
                    .slice(0, 6)
                    .map((v) => `${v.vendor} (${v.count})`)
                    .join(' • ') || '—'}
                </div>
              </div>

              {/* Full Device Table for this Range */}
              <div className="overflow-x-auto rounded-lg border border-slate-300">
                <table className="w-full text-right text-[11px]">
                  <thead className="border-b border-slate-300 bg-slate-100 text-black">
                    <tr>
                      <th className="px-2 py-2 font-extrabold">#</th>
                      <th className="px-2 py-2 font-extrabold">عنوان IP</th>
                      <th className="px-2 py-2 font-extrabold">عنوان MAC</th>
                      <th className="px-2 py-2 font-extrabold">اسم الجهاز</th>
                      <th className="px-2 py-2 font-extrabold">نوع الجهاز</th>
                      <th className="px-2 py-2 font-extrabold">الشركة والموديل</th>
                      <th className="px-2 py-2 font-extrabold">نظام التشغيل</th>
                      <th className="px-2 py-2 font-extrabold">الحالة / RTT</th>
                      <th className="px-2 py-2 font-extrabold">المبنى والموقع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {r.devices.map((d, dIdx) => (
                      <tr key={d.device.id} className={dIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                        <td className="font-mono-tech px-2 py-1.5 font-bold text-slate-600">
                          {dIdx + 1}
                        </td>
                        <td className="font-mono-tech px-2 py-1.5 font-extrabold text-sky-900">
                          {d.ipAddress}
                        </td>
                        <td className="font-mono-tech px-2 py-1.5 text-[10px] text-slate-700">
                          {d.macAddress}
                        </td>
                        <td className="px-2 py-1.5 font-bold text-black">{d.hostname}</td>
                        <td className="px-2 py-1.5 font-bold text-black">
                          {NETWORK_DEVICE_CATEGORY_LABELS[d.effectiveCategory]}
                        </td>
                        <td className="px-2 py-1.5 text-slate-800">
                          <span className="font-bold">{d.vendorDisplay}</span> — {d.modelDisplay}
                        </td>
                        <td className="px-2 py-1.5 text-slate-800">{d.osLabelAr}</td>
                        <td className="font-mono-tech px-2 py-1.5 text-[10px] font-bold">
                          {d.statusLabelAr} ({d.rttDisplay})
                        </td>
                        <td className="px-2 py-1.5 text-slate-800">{d.locationDisplay}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
