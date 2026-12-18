import React from 'react';
import {
  Activity,
  Cable,
  Cpu,
  Factory,
  GripHorizontal,
  HardDrive,
  MapPin,
  Monitor,
  Network,
  PlugZap,
  Printer,
  RotateCcw,
  Ruler,
  Server,
  Wifi,
  X,
} from 'lucide-react';
import {
  FIBER_ROLE_LABELS,
  getCableExtensionSpec,
  getCableTypeSpec,
} from '../data/fiberCatalog';
import {
  getDefaultHardwareMetadata,
  matchDiscoveredDeviceToCatalog,
} from '../data/deviceCatalog';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { usePlannerStore } from '../store/usePlannerStore';
import { getSwitchPowerAndPorts } from '../utils/bomCalculator';
import { RACK_MOUNT_TYPE_SPECS, resolveRackMountType } from '../utils/rackPower';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  getCableFullPoints,
  resolveBuildingElement,
  resolveCableAnchor,
} from '../utils/geometry';
import { computeDeviceLocationAndDistance } from '../utils/networkDistance';
import { formatDecimal } from '../utils/numberFormat';
import { findContainingRoomId } from '../utils/roomLayout';

export const DeviceSpecSheetModal: React.FC = () => {
  const target = usePlannerStore((s) => s.inspectedSpecTarget);
  const setTarget = usePlannerStore((s) => s.setInspectedSpecTarget);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const deviceCatalog = usePlannerStore((s) => s.deviceCatalog);
  const deviceTypes = usePlannerStore((s) => s.deviceTypes);
  const latestScan = usePlannerStore((s) => s.latestNetworkScan);
  const networkMonitor = usePlannerStore((s) => s.networkMonitor);
  const { windowRef, windowStyle, dragHandleProps, isMoved, resetPosition } = useDraggableWindow({
    padding: 12,
    storageKey: 'netplan-modal-pos-specs',
    activeKey: Boolean(target),
  });

  if (!target) return null;

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];

  // Resolve target entities depending on source (canvas element / catalog entry / scanned device)
  const discoveredDev =
    target.kind === 'discovered'
      ? latestScan?.devices.find((d) => d.id === target.deviceId)
      : target.kind === 'element'
      ? latestScan?.devices.find((d) => d.matchedElementId === target.elementId)
      : undefined;

  let element =
    target.kind === 'element'
      ? activeSite.elements.find((e) => e.id === target.elementId)
      : undefined;
  let elementFloor = element ? activeSite : undefined;

  if (!element && discoveredDev?.matchedElementId) {
    for (const s of sites) {
      const hit = s.elements.find((e) => e.id === discoveredDev.matchedElementId);
      if (hit) {
        element = hit;
        elementFloor = s;
        break;
      }
    }
  }

  const catalogEntry =
    target.kind === 'catalog'
      ? deviceCatalog.find((c) => c.id === target.catalogId)
      : discoveredDev
      ? matchDiscoveredDeviceToCatalog(discoveredDev, deviceCatalog).entry ?? undefined
      : element
      ? deviceCatalog.find(
          (c) =>
            c.manufacturer === element?.manufacturer && c.modelName === element?.modelName
        )
      : undefined;

  if (!element && !catalogEntry && !discoveredDev) return null;

  const inferredDiscoveredBase =
    discoveredDev?.isGateway
      ? 'switch'
      : discoveredDev?.deviceCategory === 'computer'
      ? 'computer'
      : discoveredDev?.deviceCategory === 'printer'
      ? 'printer'
      : discoveredDev?.deviceCategory === 'wifiAp'
      ? 'wifiAp'
      : discoveredDev?.deviceCategory === 'server'
      ? 'rack'
      : discoveredDev?.deviceCategory === 'switch' || discoveredDev?.deviceCategory === 'router'
      ? 'switch'
      : 'wallJack';

  const baseType =
    element?.type ??
    catalogEntry?.baseElementType ??
    inferredDiscoveredBase;

  const fallbackMeta = getDefaultHardwareMetadata(baseType, {
    ports: element?.ports ?? catalogEntry?.defaultPorts,
    isPoe: element?.isPoe ?? catalogEntry?.defaultIsPoe,
    jackVariant: element?.jackVariant ?? catalogEntry?.defaultJackVariant,
    powerWatts: element?.powerWatts ?? catalogEntry?.defaultPowerWatts,
  });

  const isPureDiscovered = target.kind === 'discovered' && !element && !catalogEntry;

  const typeLabel =
    isPureDiscovered && discoveredDev?.deviceCategory === 'mobile'
      ? 'هاتف / جهاز لوحي'
      : isPureDiscovered && discoveredDev?.deviceCategory === 'camera'
      ? 'كاميرا IP / مراقبة'
      : deviceTypes.find((dt) => dt.code === (catalogEntry?.type ?? baseType))?.label ??
        catalogEntry?.type ??
        baseType;

  const title =
    element?.name ||
    discoveredDev?.hostname ||
    (catalogEntry ? `${catalogEntry.manufacturer} ${catalogEntry.modelName}` : '') ||
    discoveredDev?.ipAddress ||
    'جهاز شبكة';

  const manufacturer =
    element?.manufacturer ||
    (discoveredDev?.vendor && !/غير معروف|غير مسجل/.test(discoveredDev.vendor)
      ? discoveredDev.vendor
      : '') ||
    catalogEntry?.manufacturer ||
    discoveredDev?.vendor ||
    (isPureDiscovered ? 'غير معروف' : fallbackMeta.manufacturer) ||
    'غير محدد';
  const modelName =
    element?.modelName ||
    catalogEntry?.modelName ||
    discoveredDev?.hardwareModel ||
    discoveredDev?.recognizedModel ||
    (isPureDiscovered ? 'غير محدد من الفحص' : fallbackMeta.modelName) ||
    '—';
  const partNumber =
    element?.partNumber ||
    catalogEntry?.partNumber ||
    (isPureDiscovered ? '—' : fallbackMeta.partNumber) ||
    '—';
  const specsSummary =
    element?.specsSummary ||
    catalogEntry?.specsSummary ||
    discoveredDev?.detectedDetails ||
    (isPureDiscovered ? '' : fallbackMeta.specsSummary) ||
    '';
  const macOrSerial = discoveredDev?.macAddress || element?.serialOrMac || '—';
  const ipAddress = discoveredDev?.ipAddress || element?.ipAddress || '';
  const detectedOs = discoveredDev?.detectedOs || '';

  // Engineering metrics when placed on floorplan (including cross-floor & cross-building links)
  const scopeSites = sites.length > 0 ? sites : elementFloor ? [elementFloor] : [];
  const projectElements = scopeSites.flatMap((s) => s.elements);
  const projectCables = scopeSites.flatMap((s) => s.cables);

  const switchStats =
    element && element.type === 'switch' && elementFloor
      ? getSwitchPowerAndPorts(element, projectElements, projectCables)
      : null;

  const linkedCable =
    element && elementFloor
      ? elementFloor.cables.find(
          (c) => c.targetElementId === element!.id || c.sourceSwitchId === element!.id
        )
      : undefined;

  const linkedAnchor =
    linkedCable && elementFloor
      ? resolveCableAnchor(linkedCable, elementFloor.elements, elementFloor, sites)
      : null;

  const cableMetrics =
    linkedCable && elementFloor
      ? calculateCableMetrics(
          getCableFullPoints(linkedCable, elementFloor.elements, elementFloor, sites),
          elementFloor.pixelsPerMeter,
          CABLE_SLACK_MULTIPLIER,
          linkedCable.cableType,
          linkedAnchor?.verticalMeters ?? 0,
          linkedAnchor?.interBuildingMeters ?? 0,
          Boolean(linkedAnchor?.isCrossBuilding)
        )
      : null;

  const elementRoomName =
    element && elementFloor
      ? elementFloor.rooms.find(
          (r) => r.id === findContainingRoomId(element!.x, element!.y, elementFloor!.rooms)
        )?.name ?? null
      : null;

  const scannedLocation = discoveredDev
    ? computeDeviceLocationAndDistance(discoveredDev, sites, subFacilities)
    : null;

  const hostHw = discoveredDev?.isLocalHost ? networkMonitor?.hostHardware : undefined;

  // Build uniform technical parameter rows cleanly
  const specRows: Array<{ label: string; value: string }> = [];
  const ports = element?.ports ?? catalogEntry?.defaultPorts;
  const isPoe = element?.isPoe ?? catalogEntry?.defaultIsPoe;
  const poeBudget = element?.poeBudgetWatts ?? catalogEntry?.defaultPoeBudgetWatts;
  const rackUnits = element?.rackUnits ?? catalogEntry?.defaultRackUnits;
  const jackVariant = element?.jackVariant ?? catalogEntry?.defaultJackVariant;
  const powerWatts = element?.powerWatts ?? catalogEntry?.defaultPowerWatts;
  const coverageMeters =
    element?.coverageRadiusMeters ?? catalogEntry?.defaultCoverageRadiusMeters;

  if (ports) specRows.push({ label: 'عدد المنافذ', value: `${ports} منفذ Gigabit` });
  if (isPoe !== undefined) {
    specRows.push({
      label: 'دعم PoE / الميزانية',
      value: isPoe ? `مفعّل (${poeBudget ?? 370}W)` : 'Non-PoE (بيانات فقط)',
    });
  }
  if (switchStats) {
    specRows.push({
      label: 'المنافذ والطاقة المستهلكة',
      value: `${switchStats.usedPorts}/${switchStats.totalPorts} منفذ • ${switchStats.usedWatts}/${switchStats.budgetWatts}W`,
    });
  }
  if (rackUnits) {
    const mountType =
      element?.rackMountType ??
      catalogEntry?.defaultRackMountType ??
      resolveRackMountType({ rackUnits, modelName });
    specRows.push({
      label: 'نوع تثبيت الكابينة',
      value: RACK_MOUNT_TYPE_SPECS[mountType].labelAr,
    });
    specRows.push({ label: 'سعة الكابينة', value: `${rackUnits}U` });
  }
  if (jackVariant) {
    specRows.push({
      label: 'نوع المخرج الشبكي',
      value: jackVariant === 'dual' ? 'مزدوج (2× RJ45)' : 'مفرد (1× RJ45)',
    });
  }
  if (powerWatts) specRows.push({ label: 'استهلاك الطاقة', value: `${powerWatts}W PoE` });
  if (coverageMeters) {
    specRows.push({ label: 'نطاق التغطية اللاسلكية', value: `${coverageMeters} متر` });
  }
  const pcSpecs = element?.computerSpecs ?? catalogEntry?.computerSpecs;
  if (pcSpecs) {
    if (pcSpecs.cpu) specRows.push({ label: 'المعالج (CPU)', value: pcSpecs.cpu });
    if (pcSpecs.ramGb) specRows.push({ label: 'الذاكرة (RAM)', value: `${pcSpecs.ramGb} GB` });
    if (pcSpecs.storage) specRows.push({ label: 'سعة التخزين', value: pcSpecs.storage });
    if (detectedOs || pcSpecs.os) {
      specRows.push({ label: 'نظام التشغيل', value: detectedOs || pcSpecs.os || '' });
    }
    if (pcSpecs.nicSpeed) specRows.push({ label: 'بطاقة الشبكة', value: pcSpecs.nicSpeed });
  } else if (detectedOs) {
    specRows.push({ label: 'نظام التشغيل المكتشف', value: detectedOs });
  }
  if (discoveredDev?.ttl != null) {
    specRows.push({ label: 'بصمة الشبكة (ICMP TTL)', value: `TTL=${discoveredDev.ttl}` });
  }
  const prtSpecs = element?.printerSpecs ?? catalogEntry?.printerSpecs;
  if (prtSpecs) {
    if (prtSpecs.releaseYear) {
      specRows.push({ label: 'سنة الإصدار (الجيل)', value: `${prtSpecs.releaseYear}` });
    }
    if (prtSpecs.printTech) specRows.push({ label: 'تقنية الطباعة', value: prtSpecs.printTech });
    specRows.push({
      label: 'النمط والوظائف',
      value: `${prtSpecs.isColor ? 'ملون (Color)' : 'أحادي (Mono)'}${
        prtSpecs.hasDuplexScanner ? ' • متعددة المهام (Duplex/Scan)' : ''
      }`,
    });
    if (prtSpecs.protocols) specRows.push({ label: 'البروتوكولات الشبكية', value: prtSpecs.protocols });
    if (prtSpecs.nicSpeed) specRows.push({ label: 'منفذ الشبكة', value: prtSpecs.nicSpeed });
  }
  if (element?.type === 'fiber') {
    const fSpec = getCableTypeSpec(element.cableType ?? 'SMF_OS2');
    specRows.push({ label: 'نوع الألياف والمعيار', value: fSpec.labelAr });
    specRows.push({ label: 'القطر والطول الموجي', value: `${fSpec.coreSpec} • ${fSpec.wavelength}` });
    specRows.push({ label: 'دور الرمز الضوئي', value: FIBER_ROLE_LABELS[element.fiberRole ?? 'termination'] });
    specRows.push({
      label: 'الشعيرات والموصل',
      value: `${element.fiberCoreCount ?? 4} شعيرات • موصل ${element.fiberConnector ?? 'LC'}`,
    });
  }
  if (cableMetrics) {
    const linkedSpec = getCableTypeSpec(linkedCable?.cableType ?? 'Cat6');
    const extNote = linkedCable?.extensionMethod
      ? ` • ${getCableExtensionSpec(linkedCable.extensionMethod).shortLabelAr}`
      : '';
    specRows.push({
      label: 'طول مسار الكيبل الفعلي',
      value: `${formatDecimal(cableMetrics.totalMeters, 1)} متر${
        cableMetrics.isCrossBuilding
          ? ` (+${formatDecimal(cableMetrics.interBuildingMeters, 1)}m بين المباني)`
          : cableMetrics.isCrossFloor
          ? ` (+${formatDecimal(cableMetrics.verticalMeters, 1)}m صاعد رأسي)`
          : ''
      } (${linkedSpec.labelAr}${extNote})`,
    });
  }

  return (
    <div
      dir="rtl"
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs text-black"
    >
      <div
        id="spec-print-area"
        ref={windowRef}
        style={windowStyle}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Header */}
        <div
          {...dragHandleProps}
          className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <GripHorizontal className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-700 text-white">
              {baseType === 'rack' && <Server className="h-5 w-5" />}
              {baseType === 'switch' && <Network className="h-5 w-5" />}
              {baseType === 'wallJack' && <PlugZap className="h-5 w-5" />}
              {baseType === 'wifiAp' && <Wifi className="h-5 w-5" />}
              {baseType === 'computer' && <Monitor className="h-5 w-5" />}
              {baseType === 'printer' && <Printer className="h-5 w-5" />}
              {baseType === 'fiber' && <Server className="h-5 w-5" />}
            </div>
            <div>
              <div className="text-[11px] font-bold text-sky-800">{typeLabel}</div>
              <h2 className="font-mono-tech text-base font-extrabold text-black">{title}</h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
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
              onClick={() => setTarget(null)}
              className="rounded-xl p-2 text-black hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto print:overflow-visible p-6 text-xs">
          {/* Identity & Manufacturer Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-extrabold text-black">
              <Factory className="h-4 w-4 text-sky-700" />
              <span>بيانات الهوية والشركة المصنّعة</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-semibold text-neutral-800">الشركة المصنّعة:</span>
                <span className="font-extrabold text-black">{manufacturer}</span>
              </div>
              <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-semibold text-neutral-800">الموديل:</span>
                <span className="font-mono-tech font-extrabold text-black">{modelName}</span>
              </div>
              <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-semibold text-neutral-800">رقم القطعة (Part No):</span>
                <span className="font-mono-tech font-bold text-black">{partNumber}</span>
              </div>
              <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-semibold text-neutral-800">الرقم التسلسلي / MAC:</span>
                <span className="font-mono-tech font-bold text-black">{macOrSerial}</span>
              </div>
              {detectedOs && (
                <div className="flex justify-between rounded-lg border border-indigo-300 bg-indigo-50/70 px-3 py-2 sm:col-span-2">
                  <span className="font-bold text-indigo-950">نظام التشغيل المكتشف من الشبكة:</span>
                  <span className="font-mono-tech font-extrabold text-indigo-900">
                    {detectedOs}
                    {discoveredDev?.ttl != null ? ` (TTL=${discoveredDev.ttl})` : ''}
                  </span>
                </div>
              )}
              {ipAddress && (
                <div className="flex justify-between rounded-lg border border-sky-300 bg-sky-50/70 px-3 py-2 sm:col-span-2">
                  <span className="font-bold text-sky-950">عنوان IP الخاص بالجهاز:</span>
                  <span className="font-mono-tech font-extrabold text-sky-900">{ipAddress}</span>
                </div>
              )}
            </div>
          </div>

          {/* Technical Hardware Specs */}
          {specRows.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-extrabold text-black">
                <Cpu className="h-4 w-4 text-sky-700" />
                <span>المواصفات الفنية والهندسية</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {specRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                  >
                    <span className="font-semibold text-neutral-800">{row.label}:</span>
                    <span className="font-mono-tech font-extrabold text-black">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Local Host Real OS Hardware Telemetry */}
          {hostHw && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2.5">
              <div className="flex items-center gap-2 border-b border-indigo-200 pb-2 text-xs font-extrabold text-black">
                <HardDrive className="h-4 w-4 text-indigo-700" />
                <span>مواصفات العتاد ونظام التشغيل للجهاز الحالي</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="font-semibold text-neutral-800">المعالج (CPU):</span>
                  <span className="font-mono-tech truncate font-bold text-black">
                    {hostHw.cpuModel} ({hostHw.cpuCores} أنوية)
                  </span>
                </div>
                <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="font-semibold text-neutral-800">الذاكرة (RAM):</span>
                  <span className="font-mono-tech font-bold text-black">{hostHw.totalMemoryGb} GB</span>
                </div>
                <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="font-semibold text-neutral-800">النظام والمعمارية:</span>
                  <span className="font-mono-tech font-bold text-black">
                    {hostHw.platform} ({hostHw.arch}) • {hostHw.release}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="font-semibold text-neutral-800">اسم المضيف والطراز:</span>
                  <span className="font-mono-tech font-bold text-black">
                    {hostHw.hostname}
                    {hostHw.hardwareModel ? ` (${hostHw.hardwareModel})` : ''}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Network & Physical Floorplan Location / Distance */}
          {(discoveredDev || element) && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-2.5">
              <div className="flex items-center gap-2 border-b border-sky-200 pb-2 text-xs font-extrabold text-black">
                <Activity className="h-4 w-4 text-sky-700" />
                <span>بيانات الشبكة والموقع الفعلي والمسافة عن الشبكة الرئيسية</span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {discoveredDev && (
                  <>
                    <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="font-semibold text-neutral-800">عنوان IP:</span>
                      <span className="font-mono-tech font-extrabold text-black">
                        {discoveredDev.ipAddress}
                      </span>
                    </div>
                    {discoveredDev.deviceCategory && discoveredDev.deviceCategory !== 'unknown' && (
                      <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <span className="font-semibold text-neutral-800">التصنيف المتعرف عليه:</span>
                        <span className="font-extrabold text-sky-900">
                          {discoveredDev.deviceCategory === 'computer'
                            ? 'كمبيوتر / محطة عمل'
                            : discoveredDev.deviceCategory === 'printer'
                            ? 'طابعة شبكية'
                            : discoveredDev.deviceCategory === 'mobile'
                            ? 'هاتف / جهاز لوحي'
                            : discoveredDev.deviceCategory === 'camera'
                            ? 'كاميرا IP / مراقبة'
                            : discoveredDev.deviceCategory === 'router'
                            ? 'راوتر / بوابة رئيسية'
                            : discoveredDev.deviceCategory === 'wifiAp'
                            ? 'نقطة وصول Wi-Fi'
                            : discoveredDev.deviceCategory === 'server'
                            ? 'خادم شبكة (Server)'
                            : 'سويتش شبكة'}
                        </span>
                      </div>
                    )}
                    {discoveredDev.detectedDetails && (
                      <div className="flex justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                        <span className="font-semibold text-neutral-800 shrink-0">بصمة التعرف الشبكي:</span>
                        <span className="font-mono-tech text-left font-bold text-black">
                          {discoveredDev.detectedDetails}
                        </span>
                      </div>
                    )}
                    {discoveredDev.detectedServices && discoveredDev.detectedServices.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                        <span className="font-semibold text-neutral-800">البروتوكولات والمنافذ النشطة:</span>
                        <div className="flex flex-wrap gap-1">
                          {discoveredDev.detectedServices.map((svc) => (
                            <span
                              key={svc}
                              className="font-mono-tech rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-950"
                            >
                              {svc}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {discoveredDev.deviceStatus && (
                      <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <span className="font-semibold text-neutral-800">حالة الاتصال:</span>
                        <span className="font-extrabold text-black">
                          {discoveredDev.deviceStatus === 'active'
                            ? 'نشط ومتجاوب'
                            : discoveredDev.deviceStatus === 'silent_idle'
                            ? 'صامت / سكون متصل (Ping محجوب)'
                            : 'خامل / غير متصل حالياً (من سجل سابق)'}
                        </span>
                      </div>
                    )}
                    {discoveredDev.discoveryMethod && (
                      <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <span className="font-semibold text-neutral-800">آلية الاكتشاف:</span>
                        <span className="font-mono-tech font-bold text-sky-900">
                          {discoveredDev.discoveryMethod}
                        </span>
                      </div>
                    )}
                    {discoveredDev.subnetRange && (
                      <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <span className="font-semibold text-neutral-800">نطاق IP (IP Range):</span>
                        <span className="font-mono-tech font-bold text-sky-800">
                          {discoveredDev.subnetRange}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="font-semibold text-neutral-800">نوع الاتصال:</span>
                      <span className="font-bold text-black">
                        {discoveredDev.interfaceName} ({discoveredDev.isWired ? 'سلكي Ethernet' : 'Wi-Fi'})
                      </span>
                    </div>
                    <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="font-semibold text-neutral-800">زمن الاستجابة والقفزات:</span>
                      <span className="font-mono-tech font-bold text-black">
                        {discoveredDev.rttMs !== null ? `${discoveredDev.rttMs} ms` : 'ARP Cached'}
                        {discoveredDev.hops !== null ? ` • ${discoveredDev.hops} Hops` : ''}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                  <span className="flex items-center gap-1 font-semibold text-neutral-800 shrink-0">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                    <span>المبنى والموقع داخل المبنى:</span>
                  </span>
                  <span className="font-bold text-black text-left">
                    {scannedLocation?.isMapped
                      ? [
                          scannedLocation.subFacilityName,
                          scannedLocation.floorName,
                          scannedLocation.roomName,
                          scannedLocation.deskName,
                          scannedLocation.locationNote,
                        ]
                          .filter(Boolean)
                          .join(' / ')
                      : elementFloor
                      ? [
                          subFacilities.find((sf) => sf.id === elementFloor?.subFacilityId)?.name,
                          elementFloor.name,
                          elementRoomName,
                        ]
                          .filter(Boolean)
                          .join(' / ')
                      : 'غير محدد الموقع بعد'}
                  </span>
                </div>

                {(scannedLocation?.cableMeters !== null ||
                  scannedLocation?.directMeters !== null ||
                  cableMetrics) && (
                  <div className="flex justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                    <span className="flex items-center gap-1 font-semibold text-neutral-800">
                      <Ruler className="h-3.5 w-3.5 text-sky-700" />
                      <span>المسافة بين الجهاز والشبكة الرئيسية:</span>
                    </span>
                    <span className="font-mono-tech font-extrabold text-sky-900">
                      {cableMetrics
                        ? `${formatDecimal(cableMetrics.totalMeters, 1)} متر (مسار الكيبل الفعلي)`
                        : scannedLocation?.cableMeters !== null && scannedLocation?.cableMeters !== undefined
                        ? `${formatDecimal(scannedLocation.cableMeters, 1)} متر (مسار الكيبل الفعلي)`
                        : scannedLocation?.directMeters !== null && scannedLocation?.directMeters !== undefined
                        ? `${formatDecimal(scannedLocation.directMeters, 1)} متر (مسافة هندسية إلى ${scannedLocation.coreLabel ?? 'النواة الرئيسية'})`
                        : '—'}
                    </span>
                  </div>
                )}

                {linkedCable && elementFloor && (() => {
                  const src = resolveBuildingElement(linkedCable.sourceSwitchId, elementFloor, sites);
                  const jackUpstream =
                    src?.element.type === 'wallJack'
                      ? (() => {
                          const upCable = src.floor.cables.find(
                            (c) => c.targetElementId === src.element.id
                          );
                          const upId = upCable?.sourceSwitchId ?? src.element.connectedSwitchId;
                          return upId ? resolveBuildingElement(upId, src.floor, sites) : null;
                        })()
                      : null;
                  return (
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-black sm:col-span-2">
                      <Cable className="h-3.5 w-3.5 text-emerald-700" />
                      <span>
                        {src?.element.type === 'wallJack'
                          ? 'مرتبط بنقطة الشبكة (مخرج جداري في الغرفة): '
                          : 'مرتبط بسويتش/كابينة: '}
                        {src
                          ? `${src.element.name}${
                              jackUpstream ? ` ← ${jackUpstream.element.name}` : ''
                            }${
                              src.isCrossBuilding
                                ? ` (${
                                    subFacilities.find((sf) => sf.id === src.floor.subFacilityId)
                                      ?.name ?? src.floor.name
                                  } / ${src.floor.name})`
                                : src.isCrossFloor
                                ? ` (${src.floor.name})`
                                : ''
                            }`
                          : 'سويتش'}
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Full Specs Summary */}
          {specsSummary && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-1 text-xs font-extrabold text-black">الملخص الفني والمواصفات:</div>
              <p className="leading-relaxed font-medium text-neutral-900">{specsSummary}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
