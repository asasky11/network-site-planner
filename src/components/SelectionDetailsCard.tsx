import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpToLine,
  BrickWall,
  Building,
  Cable,
  CheckCircle2,
  Eye,
  GripHorizontal,
  LayoutGrid,
  Maximize2,
  PlugZap,
  RotateCcw,
  StickyNote,
  X,
} from 'lucide-react';
import {
  FIBER_ROLE_LABELS,
  getCableExtensionSpec,
  getCableTypeSpec,
} from '../data/fiberCatalog';
import { getDefaultHardwareMetadata } from '../data/deviceCatalog';
import { ANNOTATION_PRESETS, BUILDING_SYMBOL_PRESETS } from '../data/librariesCatalog';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import {
  BuildingSymbol,
  BuildingSymbolType,
  CableLink,
  CanvasAnnotation,
  ElementType,
  FloorRoom,
  NetworkElement,
  NetworkScanSession,
  SiteFloorPlan,
  SubFacility,
  ArchitecturalWall,
} from '../types/network';
import { getSwitchPowerAndPorts } from '../utils/bomCalculator';
import {
  computeRackPowerSummary,
  RACK_MOUNT_TYPE_SPECS,
  resolveRackMountType,
} from '../utils/rackPower';
import {
  CABLE_SLACK_MULTIPLIER,
  calculateCableMetrics,
  getCableFullPoints,
  getCableRouteColor,
  pixelsToMeters,
  resolveBuildingElement,
  resolveCableAnchor,
} from '../utils/geometry';
import { formatDecimal } from '../utils/numberFormat';
import { getWallJackIdentitySummary } from '../utils/networkPointIdentity';
import { isSingleStoryExtension, resolveRoomExtensionWingId } from '../utils/buildingExtensions';
import {
  findContainingRoomId,
  getRoomAreaSqMeters,
  getRoomZoneSpec,
} from '../utils/roomLayout';
import {
  pickNonOverlappingDockCorner,
  ViewportRect,
} from '../utils/floatingWindowLayout';

interface SelectionDetailsCardProps {
  activeSite: SiteFloorPlan;
  sites?: readonly SiteFloorPlan[];
  subFacilities?: readonly SubFacility[];
  latestNetworkScan: NetworkScanSession | null;
  selectedElement?: NetworkElement;
  selectedBuildingSymbol?: BuildingSymbol;
  selectedRoom?: FloorRoom;
  selectedCable?: CableLink;
  selectedWall?: ArchitecturalWall;
  selectedAnnotation?: CanvasAnnotation;
  onClose: () => void;
  onInspectElement: (elementId: string) => void;
  onTestAndDefinePoint?: (elementId: string) => void;
  onReorderRoom?: (roomId: string, action: 'toFront' | 'toBack' | 'forward' | 'backward') => void;
  onConvertRoomToBuildingSymbol?: (roomId: string, symbolType: BuildingSymbolType) => void;
  onConvertRoomToExtension?: (roomIds: string[]) => void;
  /** Live viewport container width/height for non-overlapping smart corner placement */
  containerWidth?: number;
  containerHeight?: number;
  /** Measured height of top HUD dock so card never overlaps top banners */
  topSafeInset?: number;
  /** Measured height of bottom dock so card never overlaps bottom controls */
  bottomSafeInset?: number;
  /** Screen-space rects to avoid covering (selected item being edited, legend, bottom dock) */
  avoidRects?: readonly ViewportRect[];
  /** Completely hides card while a modal or drawing/multi-select tool is active */
  hidden?: boolean;
  /** Compact minimized mode (e.g. when PropertiesPanel is already open or user clicked X without deselecting) */
  isMinimized?: boolean;
  onToggleMinimized?: (minimized: boolean) => void;
}

const ELEMENT_TYPE_LABEL: Record<ElementType, string> = {
  rack: 'كبينة / راك (MDF/IDF)',
  switch: 'سويتش شبكة',
  server: 'خادم / سيرفر (Server)',
  wallJack: 'نقطة شبكة جدارية',
  wifiAp: 'نقطة وصول Wi-Fi',
  computer: 'كمبيوتر / محطة عمل',
  printer: 'طابعة شبكية',
  fiber: 'ألياف بصرية وموزع ضوئي',
};

/**
 * Floating bottom-right details card displaying structured specifications for whichever
 * component is currently selected, keeping the CAD canvas itself clear of overlapping text boxes.
 */
export const SelectionDetailsCard: React.FC<SelectionDetailsCardProps> = ({
  activeSite,
  sites,
  subFacilities,
  latestNetworkScan,
  selectedElement,
  selectedBuildingSymbol,
  selectedRoom,
  selectedCable,
  selectedWall,
  selectedAnnotation,
  onClose,
  onInspectElement,
  onTestAndDefinePoint,
  onReorderRoom,
  onConvertRoomToBuildingSymbol,
  onConvertRoomToExtension,
  containerWidth = 960,
  containerHeight = 640,
  topSafeInset = 58,
  bottomSafeInset = 68,
  avoidRects,
  hidden = false,
  isMinimized = false,
  onToggleMinimized,
}) => {
  const activeSelectionKey =
    selectedElement?.id ??
    selectedBuildingSymbol?.id ??
    selectedRoom?.id ??
    selectedCable?.id ??
    selectedWall?.id ??
    selectedAnnotation?.id ??
    null;

  const {
    windowRef,
    windowStyle,
    dragHandleProps,
    isMoved,
    resetPosition,
    clampCurrentOffset,
  } = useDraggableWindow({
    constrainToParent: true,
    padding: 10,
    resetKey: activeSelectionKey,
  });

  const [measuredCardSize, setMeasuredCardSize] = useState<{ width: number; height: number }>({
    width: 356,
    height: 300,
  });

  useEffect(() => {
    const el = windowRef.current;
    if (!el || isMinimized || hidden || !activeSelectionKey) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setMeasuredCardSize((prev) =>
          Math.abs(prev.width - rect.width) > 4 || Math.abs(prev.height - rect.height) > 4
            ? { width: Math.round(rect.width), height: Math.round(rect.height) }
            : prev
        );
      }
    };
    syncSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [activeSelectionKey, hidden, isMinimized, windowRef]);

  useEffect(() => {
    if (activeSelectionKey && !isMinimized && !hidden) {
      clampCurrentOffset();
    }
  }, [activeSelectionKey, clampCurrentOffset, hidden, isMinimized]);

  const safePlacement = useMemo(
    () =>
      pickNonOverlappingDockCorner({
        containerWidth,
        containerHeight,
        cardWidth: measuredCardSize.width,
        cardHeight: measuredCardSize.height,
        topInset: Math.max(12, topSafeInset),
        bottomInset: Math.max(12, bottomSafeInset),
        leftInset: 12,
        rightInset: 12,
        avoidRects,
        preferredCorner: 'bottom-right',
      }),
    [
      avoidRects,
      bottomSafeInset,
      containerHeight,
      containerWidth,
      measuredCardSize.height,
      measuredCardSize.width,
      topSafeInset,
    ]
  );

  interface CardShellConfig {
    widthClass: string;
    borderClass: string;
    subtitle: React.ReactNode;
    title: string;
    icon?: React.ReactNode;
    body: React.ReactNode;
  }

  let cardConfig: CardShellConfig | null = null;

  if (selectedElement) {
    const fallbackMeta = getDefaultHardwareMetadata(selectedElement.type, {
      ports: selectedElement.ports,
      isPoe: selectedElement.isPoe,
      jackVariant: selectedElement.jackVariant,
      powerWatts: selectedElement.powerWatts,
    });
    const manufacturer = selectedElement.manufacturer || fallbackMeta.manufacturer || 'غير محدد';
    const modelName = selectedElement.modelName || fallbackMeta.modelName || '—';
    const partNumber = selectedElement.partNumber || fallbackMeta.partNumber || '';
    const specsSummary = selectedElement.specsSummary || fallbackMeta.specsSummary || '';

    const roomId = findContainingRoomId(selectedElement.x, selectedElement.y, activeSite.rooms);
    const roomName = roomId
      ? activeSite.rooms.find((r) => r.id === roomId)?.name
      : undefined;
    const scopeSites = sites && sites.length > 0 ? sites : [activeSite];
    const projectElements = scopeSites.flatMap((s) => s.elements);
    const projectCables = scopeSites.flatMap((s) => s.cables);

    const switchStats =
      selectedElement.type === 'switch'
        ? getSwitchPowerAndPorts(selectedElement, projectElements, projectCables)
        : null;
    const rackSummary =
      selectedElement.type === 'rack'
        ? computeRackPowerSummary(selectedElement, projectElements, projectCables)
        : null;
    const hostRackForDevice =
      (selectedElement.type === 'switch' || selectedElement.type === 'server') &&
      selectedElement.rackId
        ? projectElements.find((r) => r.type === 'rack' && r.id === selectedElement.rackId)
        : undefined;
    const connectedSwitchIdsList =
      selectedElement.type === 'rack'
        ? []
        : Array.from(
            new Set([
              ...(selectedElement.connectedSwitchIds ?? []),
              ...(selectedElement.connectedSwitchId ? [selectedElement.connectedSwitchId] : []),
              ...projectCables
                .filter((c) => c.targetElementId === selectedElement.id)
                .map((c) => c.sourceSwitchId),
              ...(selectedElement.type === 'switch' || selectedElement.type === 'fiber'
                ? projectCables
                    .filter((c) => c.sourceSwitchId === selectedElement.id)
                    .map((c) => c.targetElementId)
                    .filter((tid) => {
                      const te = projectElements.find((e) => e.id === tid);
                      return te && (te.type === 'switch' || te.type === 'fiber');
                    })
                : []),
            ])
          );
    const connectedSwitchesResolved = connectedSwitchIdsList
      .map((id) => resolveBuildingElement(id, activeSite, sites))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    const connectedSwitchResolved = connectedSwitchesResolved[0] ?? null;
    const linkedCable = activeSite.cables.find(
      (c) =>
        c.targetElementId === selectedElement.id ||
        c.sourceSwitchId === selectedElement.id
    );
    const linkedAnchor = linkedCable
      ? resolveCableAnchor(linkedCable, activeSite.elements, activeSite, sites)
      : null;
    const cableMetrics = linkedCable
      ? calculateCableMetrics(
          getCableFullPoints(linkedCable, activeSite.elements, activeSite, sites),
          activeSite.pixelsPerMeter,
          CABLE_SLACK_MULTIPLIER,
          linkedCable.cableType,
          linkedAnchor?.verticalMeters ?? 0,
          linkedAnchor?.interBuildingMeters ?? 0,
          Boolean(linkedAnchor?.isCrossBuilding)
        )
      : null;
    const cableMeters = cableMetrics ? cableMetrics.totalMeters : null;
    const matchedScanDev = latestNetworkScan?.devices.find(
      (d) =>
        d.matchedElementId === selectedElement.id ||
        (selectedElement.ipAddress &&
          d.ipAddress.trim() === selectedElement.ipAddress.trim()) ||
        (selectedElement.serialOrMac &&
          d.macAddress.toLowerCase() === selectedElement.serialOrMac.trim().toLowerCase())
    );
    const resolvedIpAddress = selectedElement.ipAddress || matchedScanDev?.ipAddress || '';

    cardConfig = {
      widthClass: 'w-80',
      borderClass: 'border-slate-300',
      subtitle: (
        <span className="text-[10px] font-bold text-sky-800">
          {ELEMENT_TYPE_LABEL[selectedElement.type]}
        </span>
      ),
      title: selectedElement.name,
      body: (
        <div className="mt-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الشركة المصنّعة:</span>
            <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-bold text-black">
              {manufacturer}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الموديل:</span>
            <span className="font-mono-tech truncate font-bold text-black">{modelName}</span>
          </div>
          {partNumber && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">رقم القطعة:</span>
              <span className="font-mono-tech text-[11px] font-bold text-black">
                {partNumber}
              </span>
            </div>
          )}
          {resolvedIpAddress && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">عنوان IP:</span>
              <span className="font-mono-tech rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[11px] font-extrabold text-sky-950">
                {resolvedIpAddress}
              </span>
            </div>
          )}
          {selectedElement.serialOrMac && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">MAC / التسلسلي:</span>
              <span className="font-mono-tech text-[11px] font-bold text-black">
                {selectedElement.serialOrMac}
              </span>
            </div>
          )}
          {selectedElement.type === 'switch' && switchStats && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">المنافذ / PoE:</span>
              <span className="font-mono-tech text-[11px] font-extrabold text-black">
                {switchStats.usedPorts}/{switchStats.totalPorts} منفذ • {switchStats.usedWatts}/
                {switchStats.budgetWatts}W
              </span>
            </div>
          )}
          {hostRackForDevice && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">الكابينة (كهرباء PDU):</span>
              <span className="font-mono-tech rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-extrabold text-amber-950">
                ⚡ {hostRackForDevice.name}
              </span>
            </div>
          )}
          {selectedElement.type === 'rack' && rackSummary && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-800">نوع الكابينة:</span>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10.5px] font-extrabold ${
                    resolveRackMountType(selectedElement) === 'wall_mounted'
                      ? 'border-teal-300 bg-teal-50 text-teal-950'
                      : 'border-indigo-300 bg-indigo-50 text-indigo-950'
                  }`}
                >
                  {RACK_MOUNT_TYPE_SPECS[resolveRackMountType(selectedElement)].shortLabelAr}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-800">السعة / الاستغلال:</span>
                <span className="font-mono-tech font-bold text-black">
                  {rackSummary.usedUnits}U / {rackSummary.totalUnits}U
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-800">الأجهزة بالداخل:</span>
                <span className="font-mono-tech rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10.5px] font-extrabold text-indigo-950">
                  {rackSummary.mountedSwitches.length} سويتش
                  {rackSummary.mountedServers.length > 0
                    ? ` • ${rackSummary.mountedServers.length} سيرفر`
                    : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-800">تغذية الكهرباء (PDU):</span>
                <span className="font-mono-tech rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-extrabold text-amber-950">
                  ⚡ {rackSummary.totalElectricalWatts}W • كهرباء فقط
                </span>
              </div>
            </>
          )}
          {selectedElement.type === 'wallJack' && (() => {
            const idSummary = getWallJackIdentitySummary(selectedElement);
            const testColor =
              idSummary.testStatus === 'passed'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                : idSummary.testStatus === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : idSummary.testStatus === 'failed'
                ? 'border-rose-300 bg-rose-50 text-rose-950'
                : 'border-slate-200 bg-slate-50 text-neutral-700';
            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">رقم النقطة والترميز:</span>
                  <span className="font-mono-tech font-extrabold text-emerald-900">
                    #{idSummary.pointNumber} • {idSummary.pointCode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">نوع المخرج:</span>
                  <span className="font-bold text-black">
                    {selectedElement.jackVariant === 'dual' ? 'مزدوج (2× RJ45)' : 'مفرد (1× RJ45)'}
                  </span>
                </div>
                {selectedElement.pointLocation && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-800">موقع التركيب:</span>
                    <span className="truncate font-bold text-black">
                      {selectedElement.pointLocation}
                    </span>
                  </div>
                )}
                {(selectedElement.patchPanelPort || selectedElement.switchPort) && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-800">اللوحة / المنفذ:</span>
                    <span className="font-mono-tech font-bold text-black">
                      {[selectedElement.patchPanelPort, selectedElement.switchPort]
                        .filter(Boolean)
                        .join(' • ')}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">حالة الاختبار:</span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${testColor}`}
                  >
                    {idSummary.testStatusLabel}
                  </span>
                </div>
              </>
            );
          })()}
          {connectedSwitchesResolved.length === 1 && connectedSwitchResolved && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">المصدر المغذي:</span>
              <span className="font-mono-tech font-bold text-sky-900 text-left">
                {connectedSwitchResolved.element.name}
                {connectedSwitchResolved.isCrossBuilding
                  ? ` (${
                      subFacilities?.find(
                        (sf) => sf.id === connectedSwitchResolved.floor.subFacilityId
                      )?.name ?? connectedSwitchResolved.floor.name
                    })`
                  : connectedSwitchResolved.isCrossFloor
                  ? ` (${connectedSwitchResolved.floor.name})`
                  : ''}
              </span>
            </div>
          )}
          {connectedSwitchesResolved.length > 1 && (
            <div className="space-y-1">
              <span className="block font-semibold text-neutral-800">
                السويتشات / الألياف المربوطة ({connectedSwitchesResolved.length}):
              </span>
              <div className="flex flex-wrap gap-1">
                {connectedSwitchesResolved.map((res) => (
                  <span
                    key={res.element.id}
                    className="font-mono-tech rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-bold text-sky-950"
                  >
                    {res.element.name}
                    {res.element.type === 'fiber' ? ' [ألياف]' : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
          {selectedElement.type === 'wifiAp' && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">الطاقة والتغطية:</span>
              <span className="font-mono-tech font-bold text-black">
                {selectedElement.powerWatts ?? 15}W • {selectedElement.coverageRadiusMeters ?? 12}m
              </span>
            </div>
          )}
          {selectedElement.type === 'computer' && selectedElement.computerSpecs && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">العتاد والنظام:</span>
              <span className="font-mono-tech truncate font-bold text-black">
                {[
                  selectedElement.computerSpecs.cpu,
                  selectedElement.computerSpecs.ramGb
                    ? `${selectedElement.computerSpecs.ramGb}GB`
                    : '',
                  selectedElement.computerSpecs.os,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </span>
            </div>
          )}
          {selectedElement.type === 'printer' && selectedElement.printerSpecs && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">الطباعة والشبكة:</span>
              <span className="truncate font-bold text-black">
                {selectedElement.printerSpecs.printTech || 'طابعة شبكية'} •{' '}
                {selectedElement.printerSpecs.isColor ? 'ملون' : 'أحادي'}
              </span>
            </div>
          )}
          {selectedElement.type === 'fiber' && (() => {
            const spec = getCableTypeSpec(selectedElement.cableType ?? 'SMF_OS2');
            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">نوع الألياف:</span>
                  <span
                    className="font-mono-tech rounded border px-1.5 py-0.5 text-[10.5px] font-extrabold text-black bg-amber-50"
                    style={{ borderColor: spec.defaultColor }}
                  >
                    {spec.labelAr}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">النواة والموصل:</span>
                  <span className="font-mono-tech font-bold text-black">
                    {spec.coreSpec} • {selectedElement.fiberCoreCount ?? 4}C •{' '}
                    {selectedElement.fiberConnector ?? 'LC'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">الدور:</span>
                  <span className="truncate font-bold text-black">
                    {FIBER_ROLE_LABELS[selectedElement.fiberRole ?? 'termination']}
                  </span>
                </div>
              </>
            );
          })()}
          {(selectedElement.rotationDeg ?? 0) !== 0 && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">زاوية التدوير:</span>
              <span className="font-mono-tech font-bold text-sky-900">
                {Math.round(selectedElement.rotationDeg ?? 0)}°
              </span>
            </div>
          )}
          {roomName && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">الموقع (الغرفة):</span>
              <span className="font-bold text-emerald-800">{roomName}</span>
            </div>
          )}
          {cableMeters !== null && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">طول الكيبل:</span>
              <span className="font-mono-tech font-bold text-black">
                {formatDecimal(cableMeters, 1)} متر
                {cableMetrics?.isCrossFloor
                  ? ` (+${formatDecimal(cableMetrics.verticalMeters, 1)}m صاعد)`
                  : ''}
              </span>
            </div>
          )}
          {matchedScanDev && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">IP الشبكة:</span>
              <span className="font-mono-tech font-bold text-sky-800">
                {matchedScanDev.ipAddress}
                {matchedScanDev.rttMs !== null ? ` (${matchedScanDev.rttMs}ms)` : ''}
              </span>
            </div>
          )}
          {specsSummary && (
            <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] font-medium leading-relaxed text-black">
              {specsSummary}
            </div>
          )}
          {selectedElement.type === 'wallJack' && onTestAndDefinePoint && (
            <button
              type="button"
              onClick={() => onTestAndDefinePoint(selectedElement.id)}
              className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800 transition cursor-pointer"
            >
              <PlugZap className="h-3.5 w-3.5" />
              <span>اختبار وتعريف النقطة الشبكية</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onInspectElement(selectedElement.id)}
            className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-600 bg-sky-50 py-1.5 text-[11px] font-bold text-black hover:bg-sky-700 hover:text-white transition cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>عرض المواصفات والبيانات الكاملة</span>
          </button>
        </div>
      ),
    };
  } else if (selectedBuildingSymbol) {
    const presetMeta = BUILDING_SYMBOL_PRESETS.find(
      (p) => p.symbolType === selectedBuildingSymbol.symbolType
    );
    const widthM = pixelsToMeters(selectedBuildingSymbol.width, activeSite.pixelsPerMeter);
    const heightM = pixelsToMeters(selectedBuildingSymbol.height, activeSite.pixelsPerMeter);

    cardConfig = {
      widthClass: 'w-76',
      borderClass: 'border-emerald-300',
      icon: <Building className="h-4 w-4 text-emerald-700 shrink-0" />,
      subtitle: (
        <span className="text-[10px] font-bold text-emerald-800">
          {presetMeta?.title ?? 'رمز معماري / ملحق مبنى'}
        </span>
      ),
      title: selectedBuildingSymbol.name,
      body: (
        <div className="mt-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">التصنيف:</span>
            <span className="font-bold text-black">
              {presetMeta?.group === 'mep' ? 'ملحقات وخدمات المباني' : 'عناصر معمارية'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الأبعاد:</span>
            <span className="font-mono-tech font-bold text-black">
              {formatDecimal(widthM, 2)}×{formatDecimal(heightM, 2)}m ({Math.round(selectedBuildingSymbol.width)}×
              {Math.round(selectedBuildingSymbol.height)}px)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">زاوية الدوران:</span>
            <span className="font-mono-tech font-bold text-black">
              {selectedBuildingSymbol.rotationDeg ?? 0}°
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الموقع على المخطط:</span>
            <span className="font-mono-tech font-bold text-black">
              X:{Math.round(selectedBuildingSymbol.x)} • Y:{Math.round(selectedBuildingSymbol.y)}
              {selectedBuildingSymbol.positionLocked ? ' 📌 مثبت' : ''}
            </span>
          </div>
          {selectedBuildingSymbol.verticalCoreGroupId &&
            selectedBuildingSymbol.syncAcrossBuildingFloors !== false && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10.5px] font-bold text-indigo-900">
                ⇅ متصل تلقائياً بجميع طوابق المبنى صعوداً ونزولاً
              </div>
            )}
          {presetMeta?.subtitle && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] font-medium text-black">
              {presetMeta.subtitle}
            </div>
          )}
        </div>
      ),
    };
  } else if (selectedRoom) {
    const widthM = pixelsToMeters(selectedRoom.width, activeSite.pixelsPerMeter);
    const heightM = pixelsToMeters(selectedRoom.height, activeSite.pixelsPerMeter);
    const areaM2 = getRoomAreaSqMeters(selectedRoom, activeSite.pixelsPerMeter);
    const zoneSpec = getRoomZoneSpec(selectedRoom.zoneKind);
    const roomElements = activeSite.elements.filter(
      (el) => findContainingRoomId(el.x, el.y, [selectedRoom]) === selectedRoom.id
    );
    const roomOrderIdx = activeSite.rooms.findIndex((r) => r.id === selectedRoom.id);
    const isAtBack = roomOrderIdx === 0;
    const isAtFront = roomOrderIdx === activeSite.rooms.length - 1;
    const ownerExtId = resolveRoomExtensionWingId(
      selectedRoom,
      activeSite.buildingExtensions,
      activeSite.buildingFootprint
    );
    const ownerExt = ownerExtId
      ? (activeSite.buildingExtensions ?? []).find((e) => e.id === ownerExtId)
      : undefined;

    cardConfig = {
      widthClass: 'w-80',
      borderClass: ownerExt ? 'border-teal-400' : 'border-slate-300',
      icon: <LayoutGrid className={`h-4 w-4 shrink-0 ${ownerExt ? 'text-teal-700' : 'text-sky-700'}`} />,
      subtitle: (
        <span className={`text-[10px] font-bold ${ownerExt ? 'text-teal-800' : 'text-sky-800'}`}>
          {ownerExt
            ? `${zoneSpec.labelAr} • 🏗️ ${ownerExt.name} (${isSingleStoryExtension(ownerExt) ? 'دور واحد' : `${ownerExt.storiesCount} أدوار`})`
            : zoneSpec.labelAr}
        </span>
      ),
      title: selectedRoom.name,
      body: (
        <div className="mt-2.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الأبعاد والمساحة:</span>
            <span className="font-mono-tech font-bold text-black">
              {selectedRoom.outlinePoints && selectedRoom.outlinePoints.length >= 3
                ? `${formatDecimal(areaM2, 1)} م² (${formatDecimal(widthM, 1)}×${formatDecimal(heightM, 1)}m)`
                : `${formatDecimal(widthM, 1)}×${formatDecimal(heightM, 1)}m (${formatDecimal(areaM2, 1)} م²)`}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الأجهزة والنقاط داخل المساحة:</span>
            <span className="font-bold text-emerald-800">{roomElements.length} مكونات</span>
          </div>
          {ownerExt ? (
            <div className="rounded-lg border border-teal-200 bg-teal-50/80 px-2 py-1 text-[10.5px] font-bold text-teal-950">
              🏗️ ضمن الجزء المستحدث «{ownerExt.name}» ({isSingleStoryExtension(ownerExt) ? 'دور واحد فقط — خارج مسطح المبنى الرئيسي' : `${ownerExt.storiesCount} أدوار`})
            </div>
          ) : (
            onConvertRoomToExtension && (
              <button
                type="button"
                onClick={() => onConvertRoomToExtension([selectedRoom.id])}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2 py-1 text-[10.5px] font-extrabold text-teal-950 hover:bg-teal-100 transition cursor-pointer"
              >
                <span>🏗️ تعيين كجزء مستحدث (دور واحد فقط)</span>
              </button>
            )
          )}
          {onConvertRoomToBuildingSymbol && (
            <div className="space-y-1.5 border-t border-slate-200 pt-2">
              <label className="block text-[10.5px] font-extrabold text-teal-900">
                🔄 تغيير الغرفة إلى ملحق بناء:
              </label>
              <select
                aria-label="تغيير الغرفة إلى ملحق بناء"
                value=""
                onChange={(e) => {
                  const val = e.target.value as BuildingSymbolType;
                  if (val) onConvertRoomToBuildingSymbol(selectedRoom.id, val);
                }}
                className="w-full rounded-lg border border-teal-300 bg-teal-50/70 px-2 py-1.5 text-[11px] font-bold text-teal-950 focus:border-teal-600 focus:outline-none cursor-pointer"
              >
                <option value="">اختر نوع الملحق للتحويل إليه...</option>
                {BUILDING_SYMBOL_PRESETS.map((preset) => (
                  <option key={preset.symbolType} value={preset.symbolType}>
                    {preset.title} ({preset.badge})
                  </option>
                ))}
              </select>
            </div>
          )}
          {onReorderRoom && activeSite.rooms.length > 1 && (
            <div className="grid grid-cols-2 gap-1.5 border-t border-slate-200 pt-2">
              <button
                type="button"
                disabled={isAtFront}
                onClick={() => onReorderRoom(selectedRoom.id, 'toFront')}
                className="flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-[11px] font-bold text-sky-950 hover:bg-sky-100 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
              >
                <ArrowUpToLine className="h-3.5 w-3.5 text-sky-700" />
                <span>وضع في المقدمة</span>
              </button>
              <button
                type="button"
                disabled={isAtBack}
                onClick={() => onReorderRoom(selectedRoom.id, 'toBack')}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-black hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
              >
                <ArrowDownToLine className="h-3.5 w-3.5 text-slate-700" />
                <span>وضع في المؤخرة</span>
              </button>
            </div>
          )}
        </div>
      ),
    };
  } else if (selectedCable) {
    const anchor = resolveCableAnchor(selectedCable, activeSite.elements, activeSite, sites);
    const pts = getCableFullPoints(selectedCable, activeSite.elements, activeSite, sites);
    const metrics = calculateCableMetrics(
      pts,
      activeSite.pixelsPerMeter,
      CABLE_SLACK_MULTIPLIER,
      selectedCable.cableType,
      anchor?.verticalMeters ?? 0,
      anchor?.interBuildingMeters ?? 0,
      Boolean(anchor?.isCrossBuilding)
    );
    const cableSpec = getCableTypeSpec(selectedCable.cableType);
    const extSpec = selectedCable.extensionMethod
      ? getCableExtensionSpec(selectedCable.extensionMethod)
      : null;
    const sw =
      anchor?.sourceElement ??
      resolveBuildingElement(selectedCable.sourceSwitchId, activeSite, sites)?.element;
    const swBuilding =
      anchor?.isCrossBuilding && anchor.sourceFloor?.subFacilityId
        ? subFacilities?.find((sf) => sf.id === anchor.sourceFloor?.subFacilityId)?.name
        : undefined;
    const swFloor = anchor?.isCrossFloor || anchor?.isCrossBuilding ? anchor.sourceFloor : undefined;
    const target = activeSite.elements.find((e) => e.id === selectedCable.targetElementId);
    const routeColor = getCableRouteColor(selectedCable, undefined, activeSite.cables);

    cardConfig = {
      widthClass: 'w-80',
      borderClass: 'border-slate-300',
      icon: <Cable className="h-4 w-4 shrink-0" style={{ color: routeColor }} />,
      subtitle: (
        <span className="flex items-center gap-1.5 text-[10px] font-bold text-sky-800">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: routeColor }}
          />
          <span>
            {cableSpec.isFiber ? 'مسار ألياف بصرية' : 'مسار كيبل شبكة'} ({cableSpec.shortCode})
            {swBuilding ? ` • من ${swBuilding}` : swFloor ? ` • من ${swFloor.name}` : ''}
          </span>
        </span>
      ),
      title: `${sw?.name ?? 'Source'}${swBuilding ? ` (${swBuilding})` : swFloor ? ` (${swFloor.name})` : ''} ← ${target?.name ?? 'Target'}`,
      body: (
        <div className="mt-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">المواصفة القياسية:</span>
            <span className="font-bold text-black truncate">
              {cableSpec.labelAr} ({cableSpec.coreSpec})
            </span>
          </div>
          {extSpec && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">نوع التمديد:</span>
              <span className="font-bold text-teal-900 truncate">{extSpec.shortLabelAr}</span>
            </div>
          )}
          {metrics.isCrossBuilding && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">المسار بين المباني:</span>
              <span className="font-mono-tech font-bold text-teal-800">
                +{formatDecimal(metrics.interBuildingMeters, 1)}m خارجي
              </span>
            </div>
          )}
          {metrics.isCrossFloor && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800">ربط صاعد بين الأدوار:</span>
              <span className="font-mono-tech font-bold text-indigo-800">
                +{formatDecimal(metrics.verticalMeters, 1)}m رأسي ({anchor?.floorDelta ?? 1} دور)
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">الطول الصافي / الإجمالي:</span>
            <span className="font-mono-tech font-bold text-black">
              {formatDecimal(metrics.rawMeters, 1)}m / {formatDecimal(metrics.totalMeters, 1)}m (+15%)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-800">
              معيار {cableSpec.shortCode} ({cableSpec.maxMeters >= 1000 ? `${cableSpec.maxMeters / 1000}km` : `${cableSpec.maxMeters}m`}):
            </span>
            <span
              className={`inline-flex items-center gap-1 font-bold ${
                metrics.exceedsCat6Limit ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {metrics.exceedsCat6Limit ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>يتجاوز {cableSpec.maxMeters}m</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>مطابق</span>
                </>
              )}
            </span>
          </div>
        </div>
      ),
    };
  } else if (selectedWall) {
    cardConfig = {
      widthClass: 'w-72',
      borderClass: 'border-slate-300',
      icon: <BrickWall className="h-4 w-4 text-slate-700 shrink-0" />,
      subtitle: <span className="text-[10px] font-bold text-slate-700">مكون معماري</span>,
      title: 'جدار / قاطع معماري',
      body: (
        <p className="mt-2 text-[11px] font-medium text-neutral-800">
          جدار أو قاطع معماري مرسوم على المخطط؛ اسحب طرفيه لتعديل المسار والاتجاه.
        </p>
      ),
    };
  } else if (selectedAnnotation) {
    const presetMeta = ANNOTATION_PRESETS.find((p) => p.kind === selectedAnnotation.kind);

    cardConfig = {
      widthClass: 'w-76',
      borderClass: 'border-amber-300',
      icon: <StickyNote className="h-4 w-4 text-amber-700 shrink-0" />,
      subtitle: (
        <span className="text-[10px] font-bold text-amber-800">
          {presetMeta?.title ?? 'نص وملاحظة هندسية'}
        </span>
      ),
      title: selectedAnnotation.title || selectedAnnotation.text,
      body: (
        <div className="mt-2 space-y-1 text-xs">
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] font-semibold text-black">
            {selectedAnnotation.text}
          </p>
          <div className="flex items-center justify-between text-[11px] text-neutral-700">
            <span>الحجم والاتجاه:</span>
            <span className="font-mono-tech font-bold text-black">
              {Math.round(selectedAnnotation.width)}×{Math.round(selectedAnnotation.height)}px •{' '}
              {selectedAnnotation.orientation === 'vertical' ? 'عمودي' : 'أفقي'}
              {(selectedAnnotation.rotationDeg ?? 0) !== 0
                ? ` • ${Math.round(selectedAnnotation.rotationDeg ?? 0)}°`
                : ''}
            </span>
          </div>
        </div>
      ),
    };
  }

  if (!cardConfig || hidden) return null;

  if (isMinimized) {
    return (
      <button
        type="button"
        dir="rtl"
        onClick={() => onToggleMinimized?.(false)}
        style={{
          right: 12,
          bottom: Math.max(12, bottomSafeInset),
        }}
        title="إظهار بطاقة تفاصيل العنصر المحدد بدون حجب منطقة العمل"
        className={`absolute z-20 flex max-w-[260px] items-center gap-2 rounded-xl border ${cardConfig.borderClass} bg-white/95 px-3 py-1.5 text-xs font-extrabold text-black shadow-md hover:bg-sky-50 transition cursor-pointer`}
      >
        <Maximize2 className="h-3.5 w-3.5 shrink-0 text-sky-700" />
        <span className="truncate">تفاصيل: {cardConfig.title}</span>
      </button>
    );
  }

  return (
    <div
      ref={windowRef}
      dir="rtl"
      style={{
        left: safePlacement.x,
        top: safePlacement.y,
        maxHeight: safePlacement.maxHeight,
        ...windowStyle,
      }}
      className={`absolute z-20 flex flex-col overflow-hidden ${cardConfig.widthClass} max-w-[calc(100%-24px)] rounded-2xl border ${cardConfig.borderClass} bg-white/98 p-3.5 text-black shadow-xl`}
    >
      <div
        {...dragHandleProps}
        className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-200 pb-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
            aria-hidden="true"
          />
          {cardConfig.icon}
          <div className="min-w-0">
            <div>{cardConfig.subtitle}</div>
            <div className="font-mono-tech truncate text-xs sm:text-sm font-extrabold text-black">
              {cardConfig.title}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isMoved && (
            <button
              type="button"
              onClick={resetPosition}
              title="إعادة التموضع التلقائي بعيداً عن منطقة العمل"
              className="rounded-lg p-1 text-sky-700 hover:bg-sky-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (onToggleMinimized) {
                onToggleMinimized(true);
              } else {
                onClose();
              }
            }}
            title="تصغير بطاقة التفاصيل دون إلغاء التحديد"
            className="rounded-lg p-1 text-black hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {cardConfig.body}
      </div>
    </div>
  );
};
