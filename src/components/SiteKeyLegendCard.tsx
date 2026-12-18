import { forwardRef, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Cable,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  HardDrive,
  KeyRound,
  Network,
  Pencil,
  PlugZap,
  Server,
  XCircle,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { SiteFloorPlan, SubFacility } from '../types/network';
import { computeSiteKeyLegendStats, SiteKeyLegendScope } from '../utils/siteLegend';
import { formatDecimal } from '../utils/numberFormat';

interface SiteKeyLegendCardProps {
  activeSite: SiteFloorPlan;
  allSites: SiteFloorPlan[];
  subFacilities: SubFacility[];
  defaultScope?: SiteKeyLegendScope;
  /** Starts in compact 1-line bar mode (e.g. on narrower viewports so it never overlaps other controls) */
  defaultCollapsed?: boolean;
  className?: string;
}

/**
 * Floating Blueprint Site Key / Legend Card (لوحة مفاتيح الموقع) displayed cleanly
 * on the 2D & 2.5D engineering canvases showing all 6 live site metrics:
 * 1. إجمالي عدد الغرف
 * 2. عدد الغرف المستفيدة من نقاط الشبكة
 * 3. عدد النقاط التي تم تأسيسها في الغرف
 * 4. عدد الكبائن في الموقع
 * 5. عدد السويتشات
 * 6. هل تم توصيل ألياف
 */
export const SiteKeyLegendCard = forwardRef<HTMLDivElement, SiteKeyLegendCardProps>(
  (
    {
      activeSite,
      allSites,
      subFacilities,
      defaultScope = 'site',
      defaultCollapsed = false,
      className = '',
    },
    ref
  ) => {
    const [scope, setScope] = useState<SiteKeyLegendScope>(defaultScope);
    const [collapsed, setCollapsed] = useState(defaultCollapsed);
    const [editingExternal, setEditingExternal] = useState(false);

    const updateSubFacilityCampusLayout = usePlannerStore((s) => s.updateSubFacilityCampusLayout);
    const activeSub = useMemo(
      () => subFacilities.find((sf) => sf.id === activeSite.subFacilityId),
      [subFacilities, activeSite.subFacilityId]
    );
    const [fedFromDraft, setFedFromDraft] = useState(activeSub?.fedFromExternal ?? '');
    const [feedsDraft, setFeedsDraft] = useState(activeSub?.feedsExternal ?? '');

    useEffect(() => {
      setFedFromDraft(activeSub?.fedFromExternal ?? '');
      setFeedsDraft(activeSub?.feedsExternal ?? '');
      setEditingExternal(false);
    }, [activeSub?.id, activeSub?.fedFromExternal, activeSub?.feedsExternal]);

    const stats = useMemo(
      () => computeSiteKeyLegendStats(activeSite, allSites, subFacilities, scope),
      [activeSite, allSites, subFacilities, scope]
    );

    const handleSaveExternalFeed = () => {
      if (activeSub) {
        updateSubFacilityCampusLayout(activeSub.id, {
          fedFromExternal: fedFromDraft.trim() || undefined,
          feedsExternal: feedsDraft.trim() || undefined,
        });
      }
      setEditingExternal(false);
    };

    return (
      <div
        ref={ref}
        dir="rtl"
        className={`pointer-events-auto w-[285px] rounded-xl border border-slate-300 bg-white/95 text-slate-900 shadow-lg backdrop-blur-xs overflow-hidden ${className}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-1.5 text-white">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="flex min-w-0 items-center gap-1.5 text-right cursor-pointer"
            title={collapsed ? 'توسيع لوحة مفاتيح الموقع' : 'طي لوحة مفاتيح الموقع'}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate text-[11px] font-black">لوحة مفاتيح الموقع</span>
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-300" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-300" />
            )}
          </button>

          {!collapsed && (
            <div className="flex items-center gap-0.5 rounded-md bg-slate-800 p-0.5 text-[9.5px] font-bold">
              {(
                [
                  { id: 'floor', label: 'الدور' },
                  { id: 'site', label: 'الموقع' },
                  { id: 'entity', label: 'الكيان' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                    scope === opt.id
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Compact Collapsed Summary Strip */}
        {collapsed ? (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] font-bold text-slate-800">
            <span>
              غرف: <b className="font-mono-tech">{stats.beneficiaryRoomsCount}/{stats.totalRoomsCount}</b>
            </span>
            <span>
              نقاط: <b className="font-mono-tech text-sky-800">{stats.roomNetworkPointsCount}</b>
            </span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                stats.hasFiberConnected
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              ألياف: {stats.hasFiberConnected ? 'نعم' : 'لا'}
            </span>
          </div>
        ) : (
          <div className="p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 px-0.5">
              <span className="truncate">{stats.scopeTitleAr}</span>
              <span className="font-mono-tech shrink-0">
                {stats.floorsCount} {stats.floorsCount === 1 ? 'دور' : 'أدوار'}
              </span>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/70 text-[11px]">
              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <DoorOpen className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                  <span>إجمالي عدد الغرف</span>
                </span>
                <span className="font-mono-tech rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-black text-slate-900">
                  {stats.totalRoomsCount}
                </span>
              </div>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <Network className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                  <span>الغرف المستفيدة من الشبكة</span>
                </span>
                <span className="font-mono-tech rounded bg-teal-50 border border-teal-200 px-2 py-0.5 text-xs font-black text-teal-900">
                  {stats.beneficiaryRoomsCount}
                </span>
              </div>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <PlugZap className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                  <span>النقاط المؤسسة في الغرف</span>
                </span>
                <span
                  className="font-mono-tech rounded bg-sky-50 border border-sky-200 px-2 py-0.5 text-xs font-black text-sky-900"
                  title={`منافذ RJ45 بالغرف: ${stats.roomKeystonePortsCount} • إجمالي نقاط النطاق: ${stats.totalNetworkPointsCount}`}
                >
                  {stats.roomNetworkPointsCount}
                </span>
              </div>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <Server className="h-3.5 w-3.5 text-indigo-700 shrink-0" />
                  <span>عدد الكبائن في الموقع</span>
                </span>
                <span className="font-mono-tech rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-black text-indigo-900">
                  {stats.racksCount}
                </span>
              </div>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <HardDrive className="h-3.5 w-3.5 text-violet-700 shrink-0" />
                  <span>عدد السويتشات</span>
                </span>
                <span className="font-mono-tech rounded bg-violet-50 border border-violet-200 px-2 py-0.5 text-xs font-black text-violet-900">
                  {stats.switchesCount}
                </span>
              </div>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <Cable
                    className={`h-3.5 w-3.5 shrink-0 ${
                      stats.hasFiberConnected ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  />
                  <span>هل تم توصيل ألياف</span>
                </span>
                {stats.hasFiberConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-black text-emerald-900">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                    <span>
                      نعم{stats.fiberMeters > 0 ? ` (${formatDecimal(stats.fiberMeters, 0)}م)` : ''}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[10.5px] font-extrabold text-slate-600">
                    <XCircle className="h-3 w-3 text-slate-400 shrink-0" />
                    <span>لا</span>
                  </span>
                )}
              </div>

              {/* Feeding Relationships: الجهة التي يتغذّى منها والجهة التي يُغذّيها */}
              <div className="px-2.5 py-1.5 space-y-1.5 bg-white/80">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-slate-600">
                    التغذية الشبكية (يُغذّي / يتغذّى من)
                  </span>
                  {activeSub && scope !== 'entity' && (
                    <button
                      type="button"
                      onClick={() => setEditingExternal((v) => !v)}
                      className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-bold text-sky-700 hover:bg-sky-50 cursor-pointer"
                      title="إضافة أو تعديل جهة تغذية خارجية"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                      <span>{editingExternal ? 'إغلاق' : 'جهة خارجية'}</span>
                    </button>
                  )}
                </div>

                {editingExternal && activeSub ? (
                  <div className="space-y-1.5 rounded-lg border border-sky-200 bg-sky-50/50 p-1.5">
                    <input
                      type="text"
                      value={fedFromDraft}
                      onChange={(e) => setFedFromDraft(e.target.value)}
                      placeholder="يتغذّى من جهة (مثال: مركز البيانات الرئيسي)"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-900 outline-none focus:border-sky-600"
                    />
                    <input
                      type="text"
                      value={feedsDraft}
                      onChange={(e) => setFeedsDraft(e.target.value)}
                      placeholder="يُغذّي جهة (مثال: مبنى الطوارئ / البوابة)"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-900 outline-none focus:border-sky-600"
                    />
                    <button
                      type="button"
                      onClick={handleSaveExternalFeed}
                      className="flex w-full items-center justify-center gap-1 rounded bg-sky-700 py-1 text-[10px] font-extrabold text-white hover:bg-sky-800 cursor-pointer"
                    >
                      <Check className="h-3 w-3" />
                      <span>حفظ بيانات التغذية</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2 text-[10.5px]">
                      <span className="flex items-center gap-1 font-bold text-amber-900 shrink-0">
                        <ArrowDownLeft className="h-3 w-3 text-amber-600 shrink-0" />
                        <span>يتغذّى من:</span>
                      </span>
                      <div className="flex flex-wrap justify-end gap-1">
                        {stats.fedFromEntities.length > 0 ? (
                          stats.fedFromEntities.map((name) => (
                            <span
                              key={`from-${name}`}
                              className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950 leading-tight"
                            >
                              {name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">
                            لا يوجد
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2 text-[10.5px]">
                      <span className="flex items-center gap-1 font-bold text-emerald-900 shrink-0">
                        <ArrowUpRight className="h-3 w-3 text-emerald-600 shrink-0" />
                        <span>{scope === 'entity' ? 'توزيع التغذية:' : 'يُغذّي:'}</span>
                      </span>
                      <div className="flex flex-wrap justify-end gap-1">
                        {stats.feedsEntities.length > 0 ? (
                          stats.feedsEntities.map((name) => (
                            <span
                              key={`to-${name}`}
                              className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-950 leading-tight"
                            >
                              {name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">
                            لا يوجد
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

SiteKeyLegendCard.displayName = 'SiteKeyLegendCard';
