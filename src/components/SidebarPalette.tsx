import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpFromLine,
  Bath,
  Building2,
  Cable,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Factory,
  Flame,
  Grid2X2,
  Layers,
  Lock,
  Maximize2,
  MessageSquarePlus,
  Monitor,
  Network,
  PanelRightClose,
  PanelTop,
  Plus,
  PlugZap,
  Printer,
  Radio,
  RotateCw,
  Server,
  ShieldAlert,
  Snowflake,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  CABLE_TYPE_SPECS,
  FIBER_SYMBOL_PRESETS,
  FiberPaletteCategory,
  FiberSymbolPreset,
} from '../data/fiberCatalog';
import {
  ANNOTATION_PRESETS,
  BUILDING_SYMBOL_PRESETS,
} from '../data/librariesCatalog';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  AnnotationKind,
  BuildingAngledBayDirection,
  BuildingAngledFacadeConfig,
  BuildingExtensionAlignment,
  BuildingExtensionSide,
  BuildingFacadeCorner,
  BuildingFacadeShape,
  BuildingFacadeSide,
  BuildingOpenSpaceConfig,
  BuildingSymbol,
  BuildingSymbolType,
  ElementType,
  NetworkElement,
  OpenSpaceKind,
  OpenSpacePlacement,
} from '../types/network';
import {
  analyzeAngledFacade,
  ANGLED_FACADE_SHAPES,
  BUILDING_BAY_DIRECTION_LABELS,
  BUILDING_FACADE_CORNER_LABELS,
  BUILDING_FACADE_SHAPE_META,
  BUILDING_FACADE_SIDE_LABELS,
  computeCutDepthForAngleDeg,
  QUICK_FACADE_ANGLES_DEG,
} from '../utils/angledFacade';
import { generateBomReport } from '../utils/bomCalculator';
import { findNonOverlappingPointPosition } from '../utils/networkDistribution';
import { formatDecimal } from '../utils/numberFormat';
import { computeRoomDoorsGeometry } from '../utils/roomDoor';
import { computeFloorAreaSummary } from '../utils/roomLayout';
import {
  computeOpenSpaceDepthFromArea,
  OPEN_SPACE_KIND_META,
  OPEN_SPACE_PLACEMENT_LABELS,
  resolveSiteOpenSpaceGeometry,
} from '../utils/sitePlotSpace';
import {
  BUILDING_EXTENSION_ALIGNMENT_LABELS,
  BUILDING_EXTENSION_SIDE_LABELS,
  isSingleStoryExtension,
} from '../utils/buildingExtensions';
import {
  isWallMountedSymbolType,
  snapDoorOrWindowToNearestWall,
} from '../utils/wallSnap';

type PaletteLibraryTab = 'networks' | 'annotations' | 'building';

interface PaletteItem {
  id: string;
  type: ElementType;
  initialPatch?: Partial<NetworkElement>;
  title: string;
  subtitle: string;
  badge: string;
  accentClass: string;
  iconBgClass: string;
  icon: React.ReactNode;
}

const WallMountRackMiniSvg = () => (
  <svg viewBox="0 0 32 28" className="h-6 w-6 shrink-0" aria-hidden="true">
    <rect x="1.5" y="2" width="29" height="4" rx="1" fill="#64748b" stroke="#334155" strokeWidth="0.8" />
    <circle cx="4" cy="4" r="1" fill="#f1f5f9" />
    <circle cx="28" cy="4" r="1" fill="#f1f5f9" />
    <rect x="4" y="5.5" width="24" height="19.5" rx="2.2" fill="#0f766e" stroke="#115e59" strokeWidth="1.2" />
    <rect x="6.5" y="8" width="19" height="14.5" rx="1" fill="#020617" stroke="#5eead4" strokeWidth="0.6" />
    <rect x="8" y="9.8" width="16" height="3.2" rx="0.5" fill="#1e293b" />
    <circle cx="21.5" cy="11.4" r="0.8" fill="#34d399" />
    <rect x="8" y="14.2" width="16" height="3.2" rx="0.5" fill="#334155" />
    <circle cx="21.5" cy="15.8" r="0.8" fill="#38bdf8" />
    <rect x="8" y="18.6" width="16" height="2.4" rx="0.5" fill="#d97706" />
  </svg>
);

const RackCabinetMiniSvg = () => (
  <svg viewBox="0 0 28 34" className="h-6 w-6 shrink-0" aria-hidden="true">
    <rect x="3" y="1" width="22" height="30" rx="2.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.4" />
    <rect x="5.5" y="4.5" width="17" height="23.5" rx="1" fill="#020617" stroke="#475569" strokeWidth="0.8" />
    <rect x="6.8" y="6" width="14.4" height="3.2" rx="0.6" fill="#334155" />
    <circle cx="19.3" cy="7.6" r="0.8" fill="#38bdf8" />
    <rect x="6.8" y="10.4" width="14.4" height="3.8" rx="0.6" fill="#475569" />
    <circle cx="8.6" cy="12.3" r="0.7" fill="#22c55e" />
    <circle cx="11.2" cy="12.3" r="0.7" fill="#f59e0b" />
    <circle cx="13.8" cy="12.3" r="0.7" fill="#22c55e" />
    <rect x="6.8" y="15.5" width="14.4" height="5.2" rx="0.6" fill="#1e293b" stroke="#64748b" strokeWidth="0.5" />
    <rect x="16.2" y="16.6" width="4" height="2.2" rx="0.4" fill="#0284c7" />
    <circle cx="18.2" cy="19.8" r="0.7" fill="#22c55e" />
    <rect x="6.8" y="22" width="14.4" height="4.8" rx="0.6" fill="#111827" />
    <rect x="16.4" y="23.4" width="3.8" height="2" rx="0.4" fill="#22c55e" />
    <rect x="21.2" y="13" width="1.4" height="7" rx="0.6" fill="#cbd5e1" />
    <rect x="5" y="31" width="4" height="2" rx="0.6" fill="#0f172a" />
    <rect x="19" y="31" width="4" height="2" rx="0.6" fill="#0f172a" />
  </svg>
);

const NetworkSwitchMiniSvg = () => (
  <svg viewBox="0 0 36 20" className="h-6 w-6 shrink-0" aria-hidden="true">
    <rect x="1" y="4" width="2.5" height="12" rx="0.6" fill="#94a3b8" />
    <rect x="32.5" y="4" width="2.5" height="12" rx="0.6" fill="#94a3b8" />
    <rect x="3.5" y="2.5" width="29" height="15" rx="1.8" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
    <rect x="4.5" y="3.5" width="27" height="3" rx="0.8" fill="#334155" />
    <rect x="5.5" y="4.3" width="4" height="1.3" rx="0.4" fill="#06b6d4" />
    <circle cx="6.2" cy="9.2" r="0.8" fill="#22c55e" />
    <circle cx="6.2" cy="12.2" r="0.8" fill="#38bdf8" />
    <circle cx="6.2" cy="15.0" r="0.7" fill="#f59e0b" />
    <rect x="8.8" y="7.8" width="16.2" height="8.4" rx="0.8" fill="#020617" />
    {[10, 13, 16, 19, 22].map((px) => (
      <g key={px}>
        <rect x={px} y="8.6" width="2" height="2.6" rx="0.3" fill="#334155" />
        <rect x={px} y="12.8" width="2" height="2.6" rx="0.3" fill="#334155" />
        <circle cx={px + 1} cy="12" r="0.45" fill="#22c55e" />
      </g>
    ))}
    <rect x="26" y="7.8" width="5.2" height="8.4" rx="0.8" fill="#475569" />
    <rect x="27" y="8.8" width="3.2" height="2.6" rx="0.3" fill="#020617" stroke="#38bdf8" strokeWidth="0.5" />
    <rect x="27" y="12.6" width="3.2" height="2.6" rx="0.3" fill="#020617" stroke="#f59e0b" strokeWidth="0.5" />
  </svg>
);

const EnterpriseServerMiniSvg = () => (
  <svg viewBox="0 0 36 22" className="h-6 w-6 shrink-0" aria-hidden="true">
    <rect x="1" y="3" width="2.6" height="16" rx="0.6" fill="#94a3b8" />
    <rect x="1.5" y="7.5" width="1.6" height="7" rx="0.4" fill="#0284c7" />
    <rect x="32.4" y="3" width="2.6" height="16" rx="0.6" fill="#94a3b8" />
    <rect x="32.9" y="7.5" width="1.6" height="7" rx="0.4" fill="#0284c7" />
    <rect x="3.5" y="2" width="29" height="18" rx="1.8" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
    <rect x="4.8" y="4.5" width="26.4" height="14" rx="1" fill="#020617" />
    {[6, 11.4, 16.8].map((dx) => (
      <g key={dx}>
        <rect x={dx} y="5.6" width="4.4" height="5.2" rx="0.5" fill="#1e293b" stroke="#475569" strokeWidth="0.5" />
        <rect x={dx + 3.1} y="6.3" width="0.9" height="3.8" fill="#94a3b8" />
        <circle cx={dx + 1.2} cy="9.9" r="0.45" fill="#22c55e" />
        <rect x={dx} y="12" width="4.4" height="5.2" rx="0.5" fill="#1e293b" stroke="#475569" strokeWidth="0.5" />
        <rect x={dx + 3.1} y="12.7" width="0.9" height="3.8" fill="#0ea5e9" />
        <circle cx={dx + 1.2} cy="16.3" r="0.45" fill="#38bdf8" />
      </g>
    ))}
    <rect x="23" y="5.8" width="7.2" height="4.2" rx="0.6" fill="#0284c7" stroke="#38bdf8" strokeWidth="0.5" />
    <circle cx="24.8" cy="13.5" r="1.2" fill="#22c55e" />
    <circle cx="28.2" cy="13.5" r="0.9" fill="#3b82f6" />
  </svg>
);

const PALETTE_ITEMS: PaletteItem[] = [
  {
    id: 'rack-floor-standing',
    type: 'rack',
    initialPatch: { rackMountType: 'floor_standing', rackUnits: 42 },
    title: 'كابينة أرضية / دولاب (Floor 42U)',
    subtitle: 'دولاب أرضي لاحتواء السيرفرات والسويتشات (تغذية كهربائية PDU فقط)',
    badge: 'Floor 42U',
    accentClass: 'border-slate-300 hover:border-indigo-700 hover:shadow-xs',
    iconBgClass: 'bg-indigo-50 text-indigo-900 border border-indigo-200',
    icon: <RackCabinetMiniSvg />,
  },
  {
    id: 'rack-wall-mounted',
    type: 'rack',
    initialPatch: { rackMountType: 'wall_mounted', rackUnits: 12 },
    title: 'كابينة معلّقة بالجدار (Wall 12U)',
    subtitle: 'كابينة جدارية معلّقة للسويتشات والباتش بانل (تغذية كهربائية PDU فقط)',
    badge: 'Wall 12U',
    accentClass: 'border-slate-300 hover:border-teal-700 hover:shadow-xs',
    iconBgClass: 'bg-teal-50 text-teal-900 border border-teal-200',
    icon: <WallMountRackMiniSvg />,
  },
  {
    id: 'switch',
    type: 'switch',
    title: 'سويتش شبكة (Switch 1U)',
    subtitle: 'يُركّب داخل الكابينة (كهرباء PDU فقط) وتتصل به نقاط الشبكة والأجهزة',
    badge: 'Switch',
    accentClass: 'border-slate-300 hover:border-sky-600 hover:shadow-xs',
    iconBgClass: 'bg-sky-50 text-sky-800 border border-sky-200',
    icon: <NetworkSwitchMiniSvg />,
  },
  {
    id: 'server',
    type: 'server',
    title: 'خادم / سيرفر (Server 2U)',
    subtitle: 'يُركّب داخل الكابينة (دولاب 24U/42U) • كهرباء PDU وربط شبكي بالسويتش',
    badge: 'Server',
    accentClass: 'border-slate-300 hover:border-cyan-600 hover:shadow-xs',
    iconBgClass: 'bg-cyan-50 text-cyan-800 border border-cyan-200',
    icon: <EnterpriseServerMiniSvg />,
  },
  {
    id: 'wallJack',
    type: 'wallJack',
    title: 'نقطة شبكة (Wall Jack)',
    subtitle: 'RJ45 مفرد / مزدوج + ترقيم تلقائي (تتصل بالسويتش)',
    badge: 'RJ45',
    accentClass: 'border-slate-300 hover:border-emerald-500 hover:shadow-xs',
    iconBgClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    icon: <PlugZap className="h-5 w-5" />,
  },
  {
    id: 'wifiAp',
    type: 'wifiAp',
    title: 'نقطة وصول (Wi-Fi AP)',
    subtitle: '15W / 30W + دائرة نطاق التغطية',
    badge: 'Wi-Fi',
    accentClass: 'border-slate-300 hover:border-blue-500 hover:shadow-xs',
    iconBgClass: 'bg-blue-50 text-blue-700 border border-blue-200',
    icon: <Wifi className="h-5 w-5" />,
  },
  {
    id: 'computer',
    type: 'computer',
    title: 'كمبيوتر / محطة عمل (PC)',
    subtitle: 'جهاز موظف متصل بنقطة الشبكة في نفس الغرفة',
    badge: 'PC',
    accentClass: 'border-slate-300 hover:border-teal-500 hover:shadow-xs',
    iconBgClass: 'bg-teal-50 text-teal-700 border border-teal-200',
    icon: <Monitor className="h-5 w-5" />,
  },
  {
    id: 'printer',
    type: 'printer',
    title: 'طابعة شبكية (Network Printer)',
    subtitle: 'طابعة ليزر / MFP متصلة بنقطة الشبكة في نفس الغرفة',
    badge: 'Printer',
    accentClass: 'border-slate-300 hover:border-amber-500 hover:shadow-xs',
    iconBgClass: 'bg-amber-50 text-amber-700 border border-amber-200',
    icon: <Printer className="h-5 w-5" />,
  },
];

interface RackEquipmentPaletteItem {
  catalogId: string;
  title: string;
  subtitle: string;
  badge: string;
  accentClass: string;
  iconBgClass: string;
  icon: React.ReactNode;
}

const WallFaceplateMiniSvg: React.FC<{ dual?: boolean; withPatchCord?: boolean }> = ({
  dual = false,
  withPatchCord = false,
}) => (
  <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
    {/* 86x86 Wall Back-Box & Faceplate Frame */}
    <rect x="3" y="3" width="22" height="22" rx="3" fill="#ffffff" stroke="#0f766e" strokeWidth="1.8" />
    <rect x="6" y="6" width="16" height="16" rx="1.5" fill="#f0fdfa" stroke="#94a3b8" strokeWidth="1" />
    {/* Screw dots */}
    <circle cx="5.2" cy="14" r="0.9" fill="#64748b" />
    <circle cx="22.8" cy="14" r="0.9" fill="#64748b" />
    {/* RJ45 Port(s) */}
    {dual ? (
      <>
        <rect x="8" y="9.5" width="5" height="6.5" rx="0.8" fill="#0f172a" />
        <rect x="15" y="9.5" width="5" height="6.5" rx="0.8" fill="#0f172a" />
        <rect x="9.3" y="10.8" width="2.4" height="1.5" fill="#f59e0b" />
        <rect x="16.3" y="10.8" width="2.4" height="1.5" fill="#f59e0b" />
      </>
    ) : (
      <>
        <rect x="10.5" y="9.5" width="7" height="7" rx="1" fill="#0f172a" />
        <rect x="12.2" y="11" width="3.6" height="1.8" fill="#f59e0b" />
      </>
    )}
    {/* Optional Patch Cord tail emerging from faceplate */}
    {withPatchCord && (
      <path
        d="M14 17 L14 23 Q14 26 19 26 L25 26"
        fill="none"
        stroke="#0284c7"
        strokeWidth="2"
        strokeLinecap="round"
      />
    )}
  </svg>
);

const WALL_OUTLET_LIBRARY_ITEMS: RackEquipmentPaletteItem[] = [
  {
    catalogId: 'wallbox-faceplate-single',
    title: 'علبة جدارية + فيس بليت مفرد (1× RJ45)',
    subtitle: 'علبة تأسيس 86×86 + فيس بليت 1 منفذ Cat6 جاهز لتركيب باتش كورد',
    badge: 'WallBox 1P',
    accentClass: 'border-emerald-300 hover:border-emerald-600 hover:shadow-xs',
    iconBgClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    icon: <WallFaceplateMiniSvg />,
  },
  {
    catalogId: 'wallbox-faceplate-dual',
    title: 'علبة جدارية + فيس بليت مزدوج (2× RJ45)',
    subtitle: 'علبة تأسيس 86×86 + فيس بليت منفذين Cat6 لتركيب 2 باتش كورد',
    badge: 'WallBox 2P',
    accentClass: 'border-emerald-300 hover:border-emerald-600 hover:shadow-xs',
    iconBgClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    icon: <WallFaceplateMiniSvg dual />,
  },
  {
    catalogId: 'faceplate-patchcord-3m',
    title: 'فيس بليت + باتش كورد (Faceplate + Patch Cord)',
    subtitle: 'فيس بليت Cat6A مع سلك باتش كورد 3م جاهز لتوصيل الكمبيوتر/الهاتف',
    badge: 'Patch Cord',
    accentClass: 'border-sky-300 hover:border-sky-600 hover:shadow-xs',
    iconBgClass: 'bg-sky-50 text-sky-800 border border-sky-200',
    icon: <WallFaceplateMiniSvg withPatchCord />,
  },
  {
    catalogId: 'wallbox-conduit-prep',
    title: 'علبة تأسيس جدارية بمسار مواسير (Back-Box)',
    subtitle: 'علبة تأسيس مدفونة 86×86مم مع مدخل مواسير التمديدات لنقاط الشبكة',
    badge: 'Back-Box',
    accentClass: 'border-teal-300 hover:border-teal-600 hover:shadow-xs',
    iconBgClass: 'bg-teal-50 text-teal-800 border border-teal-200',
    icon: <WallFaceplateMiniSvg />,
  },
];

const RACK_EQUIPMENT_ITEMS: RackEquipmentPaletteItem[] = [
  {
    catalogId: 'sw-aruba-48p',
    title: 'سويتش Aruba 48 منفذ (CX 6100 48G PoE+)',
    subtitle: 'HPE Aruba JL675A • 48× 1G PoE+ (740W) + 4× 10G SFP+ Uplinks',
    badge: 'Aruba 48P',
    accentClass: 'border-slate-300 hover:border-orange-500 hover:shadow-xs',
    iconBgClass: 'bg-orange-50 text-orange-800 border border-orange-200',
    icon: <NetworkSwitchMiniSvg />,
  },
  {
    catalogId: 'sw-hp-procurve-6200yl-24g',
    title: 'ProCurve Switch 6200yl-24G (سويتش ألياف 24P)',
    subtitle: 'HP ProCurve 6200yl-24G-mGBIC (J8992A) • 24 منفذ Mini-GBIC / SFP ألياف',
    badge: '6200yl-24G',
    accentClass: 'border-slate-300 hover:border-amber-600 hover:shadow-xs',
    iconBgClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    icon: <Network className="h-5 w-5" />,
  },
  {
    catalogId: 'sw-hp-procurve-4204vl',
    title: 'ProCurve Switch 4204vl (سويتش معياري 4-Slot)',
    subtitle: '4-Slot Modular Chassis (J8770A) مع وحدات SFP ألياف',
    badge: '4204vl',
    accentClass: 'border-slate-300 hover:border-cyan-600 hover:shadow-xs',
    iconBgClass: 'bg-cyan-50 text-cyan-800 border border-cyan-200',
    icon: <Network className="h-5 w-5" />,
  },
  {
    catalogId: 'rtr-cisco-isr-4331',
    title: 'راوتر خدمات متكاملة (Cisco ISR 4300)',
    subtitle: 'Cisco 4300 Series (1U) لربط الفروع والـ WAN',
    badge: 'Router',
    accentClass: 'border-slate-300 hover:border-sky-600 hover:shadow-xs',
    iconBgClass: 'bg-sky-50 text-sky-800 border border-sky-200',
    icon: <Network className="h-5 w-5" />,
  },
  {
    catalogId: 'vgw-cisco-2911-voice',
    title: 'بوابة هاتف وسنترال (Cisco 2911 Voice)',
    subtitle: 'Cisco 2911 (2U) + كروت EHWIC-4FXS/FXO للخطوط الهاتفية',
    badge: 'Voice GW',
    accentClass: 'border-slate-300 hover:border-indigo-600 hover:shadow-xs',
    iconBgClass: 'bg-indigo-50 text-indigo-800 border border-indigo-200',
    icon: <Radio className="h-5 w-5" />,
  },
  {
    catalogId: 'ont-alcatel-gpon-g24240e',
    title: 'طرفية ألياف مؤسسية (GPON ONT 24-Port)',
    subtitle: 'Alcatel-Lucent G-24240E-Q • 24× GE + SC/APC 2.5G/1.25G',
    badge: 'GPON ONT',
    accentClass: 'border-slate-300 hover:border-emerald-600 hover:shadow-xs',
    iconBgClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    icon: <Layers className="h-5 w-5" />,
  },
  {
    catalogId: 'sw-cisco-2960x-24ps',
    title: 'سويتش توزيع (Cisco Catalyst 2960-X)',
    subtitle: '24 منفذ Gigabit PoE+ مع 4 منافذ SFP Uplink',
    badge: '2960-X',
    accentClass: 'border-slate-300 hover:border-teal-600 hover:shadow-xs',
    iconBgClass: 'bg-teal-50 text-teal-800 border border-teal-200',
    icon: <Network className="h-5 w-5" />,
  },
  {
    catalogId: 'fiber-odf-24-sc-duplex',
    title: 'لوحة توزيع ألياف راك (1U 24-Port SC ODF)',
    subtitle: 'لوحة ألياف 24 منفذ SC Duplex مرقمة (1–24) + لوحة زاوية مائلة',
    badge: '24P ODF',
    accentClass: 'border-slate-300 hover:border-amber-600 hover:shadow-xs',
    iconBgClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    icon: <Layers className="h-5 w-5" />,
  },
  {
    catalogId: 'pp-commscope-systimax-24p',
    title: 'لوحة توزيع نحاسية (SYSTIMAX 24P Patch Panel)',
    subtitle: 'CommScope SYSTIMAX 1U 24-Port RJ45 Cat6/Cat6A',
    badge: 'Patch Panel',
    accentClass: 'border-slate-300 hover:border-slate-600 hover:shadow-xs',
    iconBgClass: 'bg-slate-100 text-slate-800 border border-slate-300',
    icon: <Server className="h-5 w-5" />,
  },
  {
    catalogId: 'cm-netbox-2u-duct',
    title: 'منظم كيابل راك (NetBox Cable Manager)',
    subtitle: 'منظم أفقي بحلقات توجيه لتنظيم أسلاك الباتش كورد',
    badge: 'Organizer',
    accentClass: 'border-slate-300 hover:border-slate-600 hover:shadow-xs',
    iconBgClass: 'bg-slate-100 text-slate-800 border border-slate-300',
    icon: <Server className="h-5 w-5" />,
  },
];

export const SidebarPalette: React.FC = React.memo(() => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const deviceTypes = usePlannerStore((s) => s.deviceTypes);
  const deviceCatalog = usePlannerStore((s) => s.deviceCatalog);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const selectedRoomId = usePlannerStore((s) => s.selectedRoomId);
  const addElement = usePlannerStore((s) => s.addElement);
  const addFiberElement = usePlannerStore((s) => s.addFiberElement);
  const addElementFromCatalog = usePlannerStore((s) => s.addElementFromCatalog);
  const addAnnotation = usePlannerStore((s) => s.addAnnotation);
  const addBuildingSymbol = usePlannerStore((s) => s.addBuildingSymbol);
  const quickInsertNextPlannedRoom = usePlannerStore((s) => s.quickInsertNextPlannedRoom);
  const quickInsertCorridor = usePlannerStore((s) => s.quickInsertCorridor);
  const createBuildingFootprint = usePlannerStore((s) => s.createBuildingFootprint);
  const removeBuildingFootprint = usePlannerStore((s) => s.removeBuildingFootprint);
  const fitBuildingFootprintToBounds = usePlannerStore((s) => s.fitBuildingFootprintToBounds);
  const addBuildingExtension = usePlannerStore((s) => s.addBuildingExtension);
  const addRoomToExtension = usePlannerStore((s) => s.addRoomToExtension);
  const removeBuildingExtension = usePlannerStore((s) => s.removeBuildingExtension);
  const setSelectedExtensionWing = usePlannerStore((s) => s.setSelectedExtensionWing);
  const selectedExtensionWingId = usePlannerStore((s) => s.selectedExtensionWingId);
  const generateRoomsOnActiveFloor = usePlannerStore((s) => s.generateRoomsOnActiveFloor);
  const distributeNetworkOnActiveFloor = usePlannerStore((s) => s.distributeNetworkOnActiveFloor);
  const togglePaletteSidebar = usePlannerStore((s) => s.togglePaletteSidebar);
  const setToolMode = usePlannerStore((s) => s.setToolMode);
  const toolMode = usePlannerStore((s) => s.toolMode);
  const activeCableType = usePlannerStore((s) => s.activeCableType);
  const setActiveCableType = usePlannerStore((s) => s.setActiveCableType);
  const setActivePage = usePlannerStore((s) => s.setActivePage);

  const [libraryTab, setLibraryTab] = useState<PaletteLibraryTab>('networks');
  const [fiberFilter, setFiberFilter] = useState<'all' | FiberPaletteCategory>('all');
  const [selectedTypeCode, setSelectedTypeCode] = useState<string>('switch');
  const filteredCatalog = useMemo(
    () => deviceCatalog.filter((c) => c.type === selectedTypeCode),
    [deviceCatalog, selectedTypeCode]
  );
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('');
  const [fpWidthM, setFpWidthM] = useState<number>(30);
  const [fpHeightM, setFpHeightM] = useState<number>(18);
  const [facadeShape, setFacadeShape] = useState<BuildingFacadeShape>('rectangular');
  const [facadeSide, setFacadeSide] = useState<BuildingFacadeSide>('front');
  const [facadeCorner, setFacadeCorner] = useState<BuildingFacadeCorner>('right');
  const [facadeCutWidthM, setFacadeCutWidthM] = useState<number>(6);
  const [facadeCutDepthM, setFacadeCutDepthM] = useState<number>(6);
  const [facadeBayDirection, setFacadeBayDirection] =
    useState<BuildingAngledBayDirection>('outward');
  const [applyFootprintToAllFloors, setApplyFootprintToAllFloors] = useState<boolean>(true);
  const [openSpaceEnabled, setOpenSpaceEnabled] = useState<boolean>(false);
  const [openSpaceKind, setOpenSpaceKind] = useState<OpenSpaceKind>('parking');
  const [openSpacePlacement, setOpenSpacePlacement] = useState<OpenSpacePlacement>('front');
  const [openSpaceFrontM, setOpenSpaceFrontM] = useState<number>(12);
  const [openSpaceBackM, setOpenSpaceBackM] = useState<number>(4);
  const [openSpaceRightM, setOpenSpaceRightM] = useState<number>(5);
  const [openSpaceLeftM, setOpenSpaceLeftM] = useState<number>(5);
  const [autoRoomsCount, setAutoRoomsCount] = useState<number>(4);
  const [autoDesksCount, setAutoDesksCount] = useState<number>(8);
  const [extWingName, setExtWingName] = useState<string>('الجزء المستحدث (دور واحد)');
  const [extAttachSide, setExtAttachSide] = useState<BuildingExtensionSide>('right');
  const [extAlignment, setExtAlignment] =
    useState<Exclude<BuildingExtensionAlignment, 'custom'>>('center');
  const [extWidthM, setExtWidthM] = useState<number>(10);
  const [extDepthM, setExtDepthM] = useState<number>(8);
  const [extPopulateRooms, setExtPopulateRooms] = useState<boolean>(true);
  const [extRoomsCount, setExtRoomsCount] = useState<number>(2);
  const [showFootprintBuilder, setShowFootprintBuilder] = useState<boolean>(false);
  const [confirmRemoveFootprint, setConfirmRemoveFootprint] = useState<boolean>(false);
  const [showRoomsSection, setShowRoomsSection] = useState<boolean>(true);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const effectiveCatalogId =
    filteredCatalog.find((c) => c.id === selectedCatalogId)?.id ?? filteredCatalog[0]?.id ?? '';

  const isPlanLocked = usePlannerStore((s) => s.isPlanLocked);
  const togglePlanLocked = usePlannerStore((s) => s.togglePlanLocked);
  const hasDesignPermission = !currentUser || userHasPermission(currentUser, 'workspace:design');
  const canDesign = hasDesignPermission && !isPlanLocked;

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];

  // Keep Building Area & Open Space (Parking) builder inputs synchronized with the active floor's actual footprint
  useEffect(() => {
    const fp = activeSite?.buildingFootprint;
    const ppm = Math.max(5, activeSite?.pixelsPerMeter || 25);
    if (fp && fp.width > 0 && fp.height > 0) {
      setFpWidthM(Math.max(1, Math.round((fp.width / ppm) * 10) / 10));
      setFpHeightM(Math.max(1, Math.round((fp.height / ppm) * 10) / 10));
      if (fp.angledFacade && fp.angledFacade.shape !== 'rectangular') {
        setFacadeShape(fp.angledFacade.shape);
        setFacadeSide(fp.angledFacade.facadeSide ?? 'front');
        setFacadeCorner(fp.angledFacade.corner ?? 'right');
        setFacadeCutWidthM(Math.max(1, Number(fp.angledFacade.cutWidthMeters) || 6));
        setFacadeCutDepthM(Math.max(1, Number(fp.angledFacade.cutDepthMeters) || 6));
        setFacadeBayDirection(fp.angledFacade.bayDirection ?? 'outward');
      } else {
        setFacadeShape('rectangular');
      }
      if (fp.openSpace) {
        setOpenSpaceEnabled(Boolean(fp.openSpace.enabled));
        setOpenSpaceKind(fp.openSpace.kind ?? 'parking');
        setOpenSpacePlacement(fp.openSpace.placement ?? 'front');
        setOpenSpaceFrontM(Number(fp.openSpace.frontMeters) || 0);
        setOpenSpaceBackM(Number(fp.openSpace.backMeters) || 0);
        setOpenSpaceRightM(Number(fp.openSpace.rightMeters) || 0);
        setOpenSpaceLeftM(Number(fp.openSpace.leftMeters) || 0);
      } else {
        setOpenSpaceEnabled(false);
        setOpenSpaceKind('parking');
        setOpenSpacePlacement('front');
        setOpenSpaceFrontM(12);
        setOpenSpaceBackM(4);
        setOpenSpaceRightM(5);
        setOpenSpaceLeftM(5);
      }
    } else {
      setOpenSpaceEnabled(false);
    }
  }, [
    activeSite?.id,
    activeSite?.pixelsPerMeter,
    activeSite?.buildingFootprint?.width,
    activeSite?.buildingFootprint?.height,
    activeSite?.buildingFootprint?.angledFacade?.shape,
    activeSite?.buildingFootprint?.angledFacade?.facadeSide,
    activeSite?.buildingFootprint?.angledFacade?.corner,
    activeSite?.buildingFootprint?.angledFacade?.cutWidthMeters,
    activeSite?.buildingFootprint?.angledFacade?.cutDepthMeters,
    activeSite?.buildingFootprint?.angledFacade?.bayDirection,
    activeSite?.buildingFootprint?.openSpace?.enabled,
    activeSite?.buildingFootprint?.openSpace?.kind,
    activeSite?.buildingFootprint?.openSpace?.placement,
    activeSite?.buildingFootprint?.openSpace?.frontMeters,
    activeSite?.buildingFootprint?.openSpace?.backMeters,
    activeSite?.buildingFootprint?.openSpace?.rightMeters,
    activeSite?.buildingFootprint?.openSpace?.leftMeters,
  ]);

  const draftOpenSpaceConfig: BuildingOpenSpaceConfig | null = useMemo(() => {
    if (!openSpaceEnabled) return null;
    return {
      enabled: true,
      kind: openSpaceKind,
      placement: openSpacePlacement,
      frontMeters: openSpaceFrontM,
      backMeters: openSpaceBackM,
      rightMeters: openSpaceRightM,
      leftMeters: openSpaceLeftM,
    };
  }, [
    openSpaceEnabled,
    openSpaceKind,
    openSpacePlacement,
    openSpaceFrontM,
    openSpaceBackM,
    openSpaceRightM,
    openSpaceLeftM,
  ]);

  const draftAngledFacadeConfig: BuildingAngledFacadeConfig | null = useMemo(() => {
    if (facadeShape === 'rectangular') return null;
    return {
      shape: facadeShape,
      facadeSide,
      corner: facadeCorner,
      cutWidthMeters: facadeCutWidthM,
      cutDepthMeters: facadeCutDepthM,
      bayDirection: facadeBayDirection,
    };
  }, [
    facadeShape,
    facadeSide,
    facadeCorner,
    facadeCutWidthM,
    facadeCutDepthM,
    facadeBayDirection,
  ]);

  const draftAngledAnalysis = useMemo(
    () =>
      analyzeAngledFacade(
        fpWidthM,
        fpHeightM,
        draftAngledFacadeConfig,
        Math.max(5, activeSite?.pixelsPerMeter || 25)
      ),
    [fpWidthM, fpHeightM, draftAngledFacadeConfig, activeSite?.pixelsPerMeter]
  );

  const buildingFloorsCount = useMemo(() => {
    if (!activeSite?.subFacilityId) return 1;
    return sites.filter((s) => s.subFacilityId === activeSite.subFacilityId).length;
  }, [activeSite?.subFacilityId, sites]);

  const draftPlotPreview = useMemo(() => {
    const ppm = Math.max(5, activeSite?.pixelsPerMeter || 25);
    const buildingAreaM2 = draftAngledAnalysis.netAreaM2;
    const fakeFp = {
      x: 0,
      y: 0,
      width: Math.max(1, fpWidthM) * ppm,
      height: Math.max(1, fpHeightM) * ppm,
      outlinePoints: draftAngledAnalysis.outlinePoints,
      angledFacade: draftAngledFacadeConfig,
      openSpace: draftOpenSpaceConfig,
    };
    const geom = resolveSiteOpenSpaceGeometry(fakeFp, ppm);
    return {
      buildingAreaM2,
      openSpaceAreaM2: geom?.openSpaceAreaM2 ?? 0,
      totalPlotAreaM2: geom ? geom.totalPlotAreaM2 : buildingAreaM2,
      totalPlotWidthM: geom?.totalPlotWidthM ?? fpWidthM,
      totalPlotHeightM: geom?.totalPlotHeightM ?? fpHeightM,
      buildingCoveragePercent: geom?.buildingCoveragePercent ?? 100,
      openSpacePercent: geom?.openSpacePercent ?? 0,
      parkingSpotsCount: geom?.parkingSpotsCount ?? 0,
    };
  }, [
    activeSite?.pixelsPerMeter,
    fpWidthM,
    fpHeightM,
    draftAngledAnalysis,
    draftAngledFacadeConfig,
    draftOpenSpaceConfig,
  ]);

  const activeSingleSideDepthM =
    openSpacePlacement === 'front'
      ? openSpaceFrontM
      : openSpacePlacement === 'back'
      ? openSpaceBackM
      : openSpacePlacement === 'right'
      ? openSpaceRightM
      : openSpaceLeftM;

  const setActiveSingleSideDepthM = (meters: number) => {
    const safe = Number.isFinite(meters) ? Math.max(0, Math.min(180, Math.round(meters * 10) / 10)) : 0;
    if (openSpacePlacement === 'front') setOpenSpaceFrontM(safe);
    else if (openSpacePlacement === 'back') setOpenSpaceBackM(safe);
    else if (openSpacePlacement === 'right') setOpenSpaceRightM(safe);
    else if (openSpacePlacement === 'left') setOpenSpaceLeftM(safe);
  };
  const bom = useMemo(
    () => generateBomReport(activeSite, undefined, undefined, sites),
    [activeSite, sites]
  );
  const totalAlerts = bom.overLimitCablesCount + bom.overPoeSwitchesCount;

  const { builtRooms, builtCorridors } = useMemo(() => {
    let rooms = 0;
    let corridors = 0;
    for (const r of activeSite.rooms) {
      if (r.zoneKind === 'corridor') corridors += 1;
      else rooms += 1;
    }
    return { builtRooms: rooms, builtCorridors: corridors };
  }, [activeSite.rooms]);

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    type: ElementType,
    initialPatch?: Partial<NetworkElement>
  ) => {
    e.dataTransfer.setData('application/netplan-element', type);
    if (initialPatch) {
      e.dataTransfer.setData('application/netplan-element-patch', JSON.stringify(initialPatch));
    }
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleFiberDragStart = (e: React.DragEvent<HTMLDivElement>, presetId: string) => {
    e.dataTransfer.setData('application/netplan-fiber', presetId);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleQuickAddFiber = (preset: FiberSymbolPreset) => {
    const obstacles = [
      ...activeSite.elements.map((e) => ({ x: e.x, y: e.y })),
      ...(activeSite.buildingSymbols ?? []).map((b) => ({ x: b.x, y: b.y })),
    ];
    const pos = findNonOverlappingPointPosition(560, 340, obstacles, 58, activeSite.rooms);
    setToolMode('select');
    addFiberElement(preset.id, pos.x, pos.y);
  };

  const handleAnnotationDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    kind: AnnotationKind
  ) => {
    e.dataTransfer.setData('application/netplan-annotation', kind);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleBuildingDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    symbolType: BuildingSymbolType
  ) => {
    e.dataTransfer.setData('application/netplan-building', symbolType);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const resolveQuickAddPosition = (
    fallbackX: number,
    fallbackY: number,
    preferSelectedRoom: boolean
  ) => {
    const obstacles = [
      ...activeSite.elements.map((e) => ({ x: e.x, y: e.y })),
      ...(activeSite.buildingSymbols ?? []).map((b) => ({ x: b.x, y: b.y })),
    ];
    if (preferSelectedRoom && selectedRoomId) {
      const selRoom = activeSite.rooms.find((r) => r.id === selectedRoomId);
      if (selRoom) {
        const cx = Math.round(selRoom.x + selRoom.width / 2);
        const cy = Math.round(selRoom.y + selRoom.height / 2);
        const pos = findNonOverlappingPointPosition(cx, cy, obstacles, 34, [selRoom]);
        // Clamp safely inside the selected room so the computer/printer links to its wall jack
        return {
          x: Math.round(Math.max(selRoom.x + 18, Math.min(selRoom.x + selRoom.width - 18, pos.x))),
          y: Math.round(Math.max(selRoom.y + 18, Math.min(selRoom.y + selRoom.height - 18, pos.y))),
        };
      }
    }
    return findNonOverlappingPointPosition(fallbackX, fallbackY, obstacles, 58, activeSite.rooms);
  };

  const handleQuickAdd = (type: ElementType, initialPatch?: Partial<NetworkElement>) => {
    const pos = resolveQuickAddPosition(560, 340, type === 'computer' || type === 'printer');
    setToolMode('select');
    addElement(type, pos.x, pos.y, initialPatch);
  };

  const handleCatalogDragStart = (e: React.DragEvent<HTMLDivElement>, catalogId: string) => {
    e.dataTransfer.setData('application/netplan-catalog', catalogId);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleQuickAddCatalogItem = (catalogId: string) => {
    const entry = deviceCatalog.find((c) => c.id === catalogId);
    const isEndDevice =
      entry?.baseElementType === 'computer' ||
      entry?.baseElementType === 'printer' ||
      entry?.type === 'computer' ||
      entry?.type === 'printer';
    const pos = resolveQuickAddPosition(560, 340, isEndDevice);
    setToolMode('select');
    addElementFromCatalog(catalogId, pos.x, pos.y);
  };

  const handleQuickAddAnnotation = (kind: AnnotationKind) => {
    const obstacles = (activeSite.annotations ?? []).map((a) => ({ x: a.x, y: a.y }));
    const pos = findNonOverlappingPointPosition(520, 280, obstacles, 85, []);
    setToolMode('select');
    addAnnotation(kind, pos.x, pos.y);
  };

  const handleQuickAddBuilding = (
    symbolType: BuildingSymbolType,
    initialPatch?: Partial<BuildingSymbol>
  ) => {
    const obstacles = [
      ...activeSite.elements.map((e) => ({ x: e.x, y: e.y })),
      ...(activeSite.buildingSymbols ?? []).map((b) => ({ x: b.x, y: b.y })),
    ];
    const selRoom = selectedRoomId
      ? activeSite.rooms.find((r) => r.id === selectedRoomId)
      : undefined;

    if (selRoom) {
      if (isWallMountedSymbolType(symbolType)) {
        // Collect ALL existing door/window centers on this room (both integrated room doors AND standalone building symbols)
        // so adding a 2nd/3rd door or window from the library NEVER stacks on top of an existing door!
        const occupiedWallPts = [
          ...computeRoomDoorsGeometry(selRoom, activeSite.pixelsPerMeter).map((dg) => ({
            x: selRoom.x + dg.center.x,
            y: selRoom.y + dg.center.y,
          })),
          ...(activeSite.buildingSymbols ?? [])
            .filter((b) => isWallMountedSymbolType(b.symbolType))
            .map((b) => ({ x: b.x, y: b.y })),
        ];
        const openEdgeSet = new Set(selRoom.openWallEdges ?? []);
        const wallCandidates =
          selRoom.outlinePoints && selRoom.outlinePoints.length >= 3
            ? selRoom.outlinePoints
                .map((pt, idx) => {
                  if (openEdgeSet.has(idx)) return null;
                  const nxt = selRoom.outlinePoints![(idx + 1) % selRoom.outlinePoints!.length];
                  return {
                    x: Math.round(selRoom.x + (pt.x + nxt.x) / 2),
                    y: Math.round(selRoom.y + (pt.y + nxt.y) / 2),
                  };
                })
                .filter((p): p is { x: number; y: number } => p !== null)
            : [
                { x: Math.round(selRoom.x + selRoom.width * 0.5), y: Math.round(selRoom.y + selRoom.height) },
                { x: Math.round(selRoom.x + selRoom.width * 0.5), y: Math.round(selRoom.y) },
                { x: Math.round(selRoom.x + selRoom.width), y: Math.round(selRoom.y + selRoom.height * 0.5) },
                { x: Math.round(selRoom.x), y: Math.round(selRoom.y + selRoom.height * 0.5) },
                { x: Math.round(selRoom.x + selRoom.width * 0.24), y: Math.round(selRoom.y + selRoom.height) },
                { x: Math.round(selRoom.x + selRoom.width * 0.76), y: Math.round(selRoom.y + selRoom.height) },
                { x: Math.round(selRoom.x + selRoom.width * 0.24), y: Math.round(selRoom.y) },
                { x: Math.round(selRoom.x + selRoom.width * 0.76), y: Math.round(selRoom.y) },
              ];
        if (wallCandidates.length === 0) {
          wallCandidates.push({
            x: Math.round(selRoom.x + selRoom.width * 0.5),
            y: Math.round(selRoom.y + selRoom.height),
          });
        }
        let targetPt = wallCandidates[0];
        let bestMinClearance = -1;
        for (const cand of wallCandidates) {
          const minDist =
            occupiedWallPts.length === 0
              ? Infinity
              : Math.min(...occupiedWallPts.map((op) => Math.hypot(op.x - cand.x, op.y - cand.y)));
          if (minDist >= 42) {
            targetPt = cand;
            bestMinClearance = minDist;
            break;
          }
          if (minDist > bestMinClearance) {
            bestMinClearance = minDist;
            targetPt = cand;
          }
        }
        const wallSnap = snapDoorOrWindowToNearestWall(
          { ...activeSite, rooms: [selRoom], walls: [] },
          targetPt,
          48,
          Math.max(selRoom.width, selRoom.height) + 60
        );
        const pos = wallSnap.snapped ? { x: wallSnap.x, y: wallSnap.y } : targetPt;
        setToolMode('select');
        addBuildingSymbol(symbolType, pos.x, pos.y);
        return;
      }
      const cx = Math.round(selRoom.x + selRoom.width / 2);
      const cy = Math.round(selRoom.y + selRoom.height / 2);
      const rawPos = findNonOverlappingPointPosition(cx, cy, obstacles, 42, [selRoom]);
      const clampedPos = {
        x: Math.round(Math.max(selRoom.x + 20, Math.min(selRoom.x + selRoom.width - 20, rawPos.x))),
        y: Math.round(Math.max(selRoom.y + 20, Math.min(selRoom.y + selRoom.height - 20, rawPos.y))),
      };
      setToolMode('select');
      addBuildingSymbol(symbolType, clampedPos.x, clampedPos.y, initialPatch);
      return;
    }

    const basePos = findNonOverlappingPointPosition(520, 300, obstacles, 62, activeSite.rooms);
    const wallSnap = isWallMountedSymbolType(symbolType)
      ? snapDoorOrWindowToNearestWall(activeSite, basePos, 48, 450)
      : null;
    const pos = wallSnap?.snapped ? { x: wallSnap.x, y: wallSnap.y } : basePos;
    setToolMode('select');
    addBuildingSymbol(symbolType, pos.x, pos.y, initialPatch);
  };

  const renderAnnotationIcon = (kind: AnnotationKind) => {
    switch (kind) {
      case 'text':
        return <Type className="h-5 w-5" />;
      case 'callout':
        return <MessageSquarePlus className="h-5 w-5" />;
      case 'note':
        return <StickyNote className="h-5 w-5" />;
    }
  };

  const renderBuildingIcon = (symbolType: BuildingSymbolType) => {
    switch (symbolType) {
      case 'door_single':
      case 'door_double':
        return <DoorOpen className="h-5 w-5" />;
      case 'window':
        return <PanelTop className="h-5 w-5" />;
      case 'staircase':
      case 'staircase_l':
      case 'staircase_u':
      case 'staircase_three_flight':
      case 'staircase_winder_u':
      case 'stairwell':
        return <ArrowUpDown className="h-5 w-5" />;
      case 'staircase_curved':
      case 'spiral_staircase':
        return <RotateCw className="h-5 w-5" />;
      case 'elevator':
        return <Building2 className="h-5 w-5" />;
      case 'column':
        return <Grid2X2 className="h-5 w-5" />;
      case 'riser_shaft':
        return <ArrowUpFromLine className="h-5 w-5" />;
      case 'electrical_panel':
        return <Zap className="h-5 w-5" />;
      case 'grounding_point':
        return <ShieldAlert className="h-5 w-5" />;
      case 'hvac_unit':
        return <Snowflake className="h-5 w-5" />;
      case 'fire_safety':
        return <Flame className="h-5 w-5" />;
      case 'restroom':
        return <Bath className="h-5 w-5" />;
      case 'gypsum_partition':
        return <Layers className="h-5 w-5" />;
    }
  };

  return (
    <aside className="flex h-full min-h-0 w-76 shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-white text-black">
      {/* Compact Fixed Sidebar Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-black">
        <button
          type="button"
          onClick={() => setShowRoomsSection((v) => !v)}
          className="flex min-w-0 items-center gap-1.5 hover:text-sky-800 transition cursor-pointer"
          title={showRoomsSection ? 'طي قسم الغرف والمسطح لتوسيع المكتبة' : 'إظهار قسم الغرف والمسطح'}
        >
          <DoorOpen className="h-3.5 w-3.5 shrink-0 text-sky-700" />
          <span className="truncate font-extrabold">المكتبة والبناء</span>
          {showRoomsSection ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          )}
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="font-mono-tech text-[10px] font-bold text-black">
            {builtRooms}/{activeSite.plannedRoomsCount} غرف
            {builtCorridors > 0 ? ` • ${builtCorridors} ممر` : ''}
          </span>
          <button
            type="button"
            onClick={togglePaletteSidebar}
            title="إخفاء القائمة الجانبية لتوسيع مساحة عرض المخطط"
            aria-label="إخفاء القائمة الجانبية"
            className="rounded-md border border-slate-300 bg-white p-1 text-neutral-700 hover:border-sky-500 hover:bg-sky-50 hover:text-sky-800 transition cursor-pointer"
          >
            <PanelRightClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Unified Full-Height Scrollable Sidebar Body (Zero Overlap, Smooth Scrolling) */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {isPlanLocked && (
          <div className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-950 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <Lock className="h-3.5 w-3.5 shrink-0 text-rose-700" />
              <span className="truncate">مخطط «{activeSite.name}» مقفل لوحده</span>
            </span>
            <button
              type="button"
              onClick={() => togglePlanLocked()}
              className="shrink-0 rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-rose-700 transition cursor-pointer"
            >
              فتح القفل
            </button>
          </div>
        )}
        {/* Rooms & Footprint Builder Section (Collapsible & Scrolls Cleanly with Sidebar) */}
        {showRoomsSection && (
          <div className="border-b border-slate-200 bg-slate-50/80 px-3 py-2.5 space-y-2">
            {!hasDesignPermission && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-black">
                وضع استعراض فقط — ليس لديك صلاحية التعديل على المخطط
              </div>
            )}

        {/* Building Footprint (مسطح البناء) & Distribute Rooms/Desks On Top */}
        <div className="rounded-xl border border-slate-300 bg-white p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setShowFootprintBuilder((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-900 hover:text-sky-700 cursor-pointer"
            >
              <Building2 className="h-3.5 w-3.5 text-slate-700" />
              <span>
                مسطح البناء{' '}
                {activeSite.buildingFootprint
                  ? `(${Math.round(activeSite.buildingFootprint.width / (activeSite.pixelsPerMeter || 25))}×${Math.round(activeSite.buildingFootprint.height / (activeSite.pixelsPerMeter || 25))}م)`
                  : '(غير محدد)'}
              </span>
            </button>
            <div className="flex items-center gap-1">
              {(activeSite.rooms.length > 0 ||
                activeSite.walls.length > 0 ||
                (activeSite.buildingSymbols?.length ?? 0) > 0) && (
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() => fitBuildingFootprintToBounds(true)}
                  title="إزالة الجزء الفارغ من مسطح البناء ليظهر المسطح على الجزء المبني فقط (الغرف وملحقات البناء)"
                  aria-label="إزالة الجزء الفارغ من مسطح البناء"
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-500 hover:bg-emerald-100 disabled:opacity-45 cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              )}
              {activeSite.buildingFootprint && (
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() => setConfirmRemoveFootprint((v) => !v)}
                  title="إزالة مسطح البناء من هذا الدور"
                  aria-label="إزالة مسطح البناء"
                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition disabled:opacity-45 cursor-pointer ${
                    confirmRemoveFootprint
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400 hover:bg-rose-100'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                disabled={!canDesign}
                onClick={() => setShowFootprintBuilder((v) => !v)}
                className="rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-900 hover:bg-sky-50 disabled:opacity-45 cursor-pointer"
              >
                {showFootprintBuilder ? 'إخفاء' : 'تعديل وتوزيع'}
              </button>
            </div>
          </div>

          {activeSite.buildingFootprint && (() => {
            const area = computeFloorAreaSummary(activeSite);
            const roomsPct =
              area.footprintAreaM2 > 0
                ? Math.min(100, (area.roomsAreaM2 / area.footprintAreaM2) * 100)
                : 0;
            const accPct =
              area.footprintAreaM2 > 0
                ? Math.min(100 - roomsPct, (area.accessoriesAreaM2 / area.footprintAreaM2) * 100)
                : 0;
            return (
              <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50/90 px-2 py-1.5 text-[10px]">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>استغلال مسطح البناء ({area.utilizationPercent}%)</span>
                  <span
                    className={`font-mono-tech font-extrabold ${
                      area.overFootprintAreaM2 > 0 ? 'text-rose-700' : 'text-emerald-800'
                    }`}
                  >
                    {area.overFootprintAreaM2 > 0
                      ? `تجاوز +${formatDecimal(area.overFootprintAreaM2, 1)}م²`
                      : `متبقي: ${formatDecimal(area.remainingFootprintAreaM2, 1)}م²`}
                  </span>
                </div>
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${roomsPct}%` }}
                    title={`الغرف والممرات: ${formatDecimal(area.roomsAreaM2, 1)} م²`}
                  />
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${accPct}%` }}
                    title={`ملحقات البناء: ${formatDecimal(area.accessoriesAreaM2, 1)} م²`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-semibold text-slate-700">
                  <span>
                    غرف ({area.roomsCount}):{' '}
                    <strong className="font-mono-tech text-sky-900">
                      {formatDecimal(area.roomsAreaM2, 1)}م²
                    </strong>
                  </span>
                  <span>
                    ملحقات ({area.accessoriesCount}):{' '}
                    <strong className="font-mono-tech text-amber-900">
                      {formatDecimal(area.accessoriesAreaM2, 1)}م²
                    </strong>
                  </span>
                  <span>
                    البناء:{' '}
                    <strong className="font-mono-tech text-black">
                      {formatDecimal(area.footprintAreaM2, 1)}م²
                    </strong>
                  </span>
                </div>
                {area.remainingFootprintAreaM2 > 0.5 &&
                  (activeSite.rooms.length > 0 || activeSite.walls.length > 0) && (
                    <div className="mt-1 flex items-center justify-between gap-1.5 rounded-md border border-emerald-300 bg-emerald-50/90 px-1.5 py-1 text-[9.5px]">
                      <span className="font-bold text-emerald-950">
                        جزء فارغ بدون بنيان:{' '}
                        <strong className="font-mono-tech">
                          {formatDecimal(area.remainingFootprintAreaM2, 1)}م²
                        </strong>
                      </span>
                      <button
                        type="button"
                        disabled={!canDesign}
                        onClick={() => fitBuildingFootprintToBounds(true)}
                        title="قص وإزالة الجزء الفارغ ليظهر مسطح البناء في الجزء الذي يحتوي على بنيان فقط"
                        className="shrink-0 rounded bg-emerald-700 px-1.5 py-0.5 text-[9px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
                      >
                        ✂ إزالة الجزء الفارغ
                      </button>
                    </div>
                  )}
                {area.extensionsCount > 0 && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 border-t border-teal-200 pt-1 text-[9.5px] font-bold text-teal-950">
                    <span>
                      🏗️ الجزء المستحدث (دور واحد ×{area.extensionsCount}):{' '}
                      <strong className="font-mono-tech text-teal-800">
                        {formatDecimal(area.extensionsAreaM2, 1)}م²
                      </strong>
                      {area.extensionRoomsCount > 0 ? ` (${area.extensionRoomsCount} غرفة/ممر)` : ''}
                    </span>
                    <span className="font-mono-tech text-[9px] text-slate-700">
                      إجمالي المبني: {formatDecimal(area.combinedBuiltAreaM2, 1)}م²
                    </span>
                  </div>
                )}
                {area.hasOpenSpace && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 border-t border-slate-200 pt-1 text-[9.5px] font-bold text-slate-800">
                    <span className="inline-flex items-center gap-1 text-slate-900">
                      <Car className="h-3 w-3 text-sky-700" />
                      <span>
                        {OPEN_SPACE_KIND_META[area.openSpaceKind ?? 'parking'].labelAr}:{' '}
                        <strong className="font-mono-tech text-sky-900">
                          {formatDecimal(area.openSpaceAreaM2, 1)}م²
                        </strong>
                        {area.parkingSpotsCount > 0 ? ` (${area.parkingSpotsCount} موقف)` : ''}
                      </span>
                    </span>
                    <span className="font-mono-tech text-[9px] text-slate-600">
                      الإجمالي: {formatDecimal(area.totalPlotAreaM2, 1)}م² ({area.buildingCoveragePercent}% بناء)
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {confirmRemoveFootprint && activeSite.buildingFootprint && (
            <div className="flex items-center justify-between gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1.5 text-[10px]">
              <span className="font-bold text-rose-900">إزالة مسطح البناء من هذا الدور؟</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveFootprint(false)}
                  className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-bold text-black hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removeBuildingFootprint();
                    setConfirmRemoveFootprint(false);
                  }}
                  className="rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  تأكيد الإزالة
                </button>
              </div>
            </div>
          )}

          {showFootprintBuilder && (
            <div className="space-y-2 border-t border-slate-200 pt-2 text-[10.5px]">
              <p className="rounded-md bg-slate-50 px-2 py-1 text-[9.5px] font-semibold text-slate-600">
                حدّد <strong className="text-slate-900">مساحة البناء</strong> (أرضية الغرف والممرات) و
                <strong className="text-sky-900">مساحة الفضاء الخارجية</strong> (كمواقف سيارات أو ساحة) بشكل مستقل ودقيق.
              </p>

              {(activeSite.rooms.length > 0 ||
                activeSite.walls.length > 0 ||
                (activeSite.buildingSymbols?.length ?? 0) > 0) && (
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() => fitBuildingFootprintToBounds(true)}
                  className="flex w-full items-center justify-center gap-1 rounded-lg border border-emerald-400 bg-emerald-50 px-2 py-1 text-[10.5px] font-extrabold text-emerald-900 hover:bg-emerald-100 disabled:opacity-45 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>✂ إزالة الجزء الفارغ — إظهار المسطح على البنيان فقط</span>
                </button>
              )}

              {/* Section 1: Built-up Building Area (مساحة البناء) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold text-slate-900">
                    1) مساحة البناء (المسطح المبني)
                  </span>
                  <span className="font-mono-tech rounded bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                    {formatDecimal(draftPlotPreview.buildingAreaM2, 1)} م²
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block">
                    <span className="font-bold text-slate-600">عرض البناء (م)</span>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      step={0.5}
                      value={fpWidthM}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setFpWidthM(Number.isFinite(v) && v >= 1 ? Math.min(300, v) : 1);
                      }}
                      className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-600">طول البناء (م)</span>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      step={0.5}
                      value={fpHeightM}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setFpHeightM(Number.isFinite(v) && v >= 1 ? Math.min(300, v) : 1);
                      }}
                      className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                    />
                  </label>
                </div>

                {/* Angled Facade Option (إنشاء مبنى بواجهة بها زاوية) */}
                <div className="space-y-1.5 border-t border-slate-200 pt-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-extrabold text-slate-800">شكل واجهة المبنى</span>
                    {draftAngledAnalysis.isAngled && (
                      <span className="font-mono-tech rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-950">
                        زاوية {formatDecimal(draftAngledAnalysis.primaryAngleDeg, 1)}°
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setFacadeShape('rectangular')}
                      className={`rounded-md border px-1.5 py-1 text-[10px] font-extrabold cursor-pointer ${
                        facadeShape === 'rectangular'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      مستقيم (قياسي)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (facadeShape === 'rectangular') setFacadeShape('corner_chamfer');
                      }}
                      className={`rounded-md border px-1.5 py-1 text-[10px] font-extrabold cursor-pointer ${
                        facadeShape !== 'rectangular'
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                      }`}
                    >
                      ◿ واجهة بها زاوية
                    </button>
                  </div>

                  {facadeShape !== 'rectangular' && (
                    <div className="space-y-1.5 rounded-lg border border-amber-300/90 bg-amber-50/70 p-1.5">
                      {/* Angled Facade Style Grid */}
                      <div className="grid grid-cols-2 gap-1">
                        {ANGLED_FACADE_SHAPES.map((shapeKey) => (
                          <button
                            key={shapeKey}
                            type="button"
                            onClick={() => setFacadeShape(shapeKey)}
                            title={BUILDING_FACADE_SHAPE_META[shapeKey].descriptionAr}
                            className={`rounded-md border px-1.5 py-1 text-[9.5px] font-extrabold cursor-pointer ${
                              facadeShape === shapeKey
                                ? 'border-sky-700 bg-sky-700 text-white'
                                : 'border-slate-300 bg-white text-slate-800 hover:border-sky-500'
                            }`}
                          >
                            {BUILDING_FACADE_SHAPE_META[shapeKey].shortLabelAr}
                          </button>
                        ))}
                      </div>

                      {/* Facade Side + Corner/Bay Direction */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="block">
                          <span className="text-[9.5px] font-bold text-slate-700">جهة الواجهة</span>
                          <select
                            aria-label="جهة الواجهة ذات الزاوية"
                            value={facadeSide}
                            onChange={(e) => setFacadeSide(e.target.value as BuildingFacadeSide)}
                            className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1 py-0.5 text-[9.5px] font-bold text-slate-900"
                          >
                            {(Object.keys(BUILDING_FACADE_SIDE_LABELS) as BuildingFacadeSide[]).map(
                              (side) => (
                                <option key={side} value={side}>
                                  {BUILDING_FACADE_SIDE_LABELS[side]}
                                </option>
                              )
                            )}
                          </select>
                        </label>

                        {facadeShape === 'angled_bay' ? (
                          <label className="block">
                            <span className="text-[9.5px] font-bold text-slate-700">اتجاه الزاوية</span>
                            <select
                              aria-label="اتجاه الزاوية المركزية"
                              value={facadeBayDirection}
                              onChange={(e) =>
                                setFacadeBayDirection(e.target.value as BuildingAngledBayDirection)
                              }
                              className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1 py-0.5 text-[9.5px] font-bold text-slate-900"
                            >
                              {(
                                Object.keys(
                                  BUILDING_BAY_DIRECTION_LABELS
                                ) as BuildingAngledBayDirection[]
                              ).map((dir) => (
                                <option key={dir} value={dir}>
                                  {BUILDING_BAY_DIRECTION_LABELS[dir]}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : facadeShape !== 'double_chamfer' ? (
                          <label className="block">
                            <span className="text-[9.5px] font-bold text-slate-700">موقع الزاوية</span>
                            <select
                              aria-label="موقع الزاوية على الواجهة"
                              value={facadeCorner}
                              onChange={(e) =>
                                setFacadeCorner(e.target.value as BuildingFacadeCorner)
                              }
                              className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1 py-0.5 text-[9.5px] font-bold text-slate-900"
                            >
                              {(
                                Object.keys(
                                  BUILDING_FACADE_CORNER_LABELS
                                ) as BuildingFacadeCorner[]
                              ).map((c) => (
                                <option key={c} value={c}>
                                  {BUILDING_FACADE_CORNER_LABELS[c]}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <div className="flex items-end pb-1 text-[9.5px] font-bold text-amber-950">
                            زاويتان متماثلتان
                          </div>
                        )}
                      </div>

                      {/* Cut Width / Depth (meters) + Quick Angle Presets (30° / 45° / 60°) */}
                      <div className="grid grid-cols-2 gap-1.5">
                        {(facadeShape === 'corner_chamfer' || facadeShape === 'double_chamfer') && (
                          <label className="block">
                            <span className="text-[9.5px] font-bold text-slate-700">عرض الزاوية (م)</span>
                            <input
                              type="number"
                              min={1}
                              max={150}
                              step={0.5}
                              value={facadeCutWidthM}
                              onChange={(e) =>
                                setFacadeCutWidthM(
                                  Math.max(1, Math.min(150, Number(e.target.value) || 1))
                                )
                              }
                              className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                            />
                          </label>
                        )}
                        <label
                          className={`block ${
                            facadeShape === 'slanted_facade' || facadeShape === 'angled_bay'
                              ? 'col-span-2'
                              : ''
                          }`}
                        >
                          <span className="text-[9.5px] font-bold text-slate-700">
                            {facadeShape === 'angled_bay'
                              ? 'بروز / عمق الزاوية (م)'
                              : facadeShape === 'slanted_facade'
                              ? 'ميلان الواجهة (م)'
                              : 'عمق الزاوية (م)'}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={150}
                            step={0.5}
                            value={facadeCutDepthM}
                            onChange={(e) =>
                              setFacadeCutDepthM(
                                Math.max(1, Math.min(150, Number(e.target.value) || 1))
                              )
                            }
                            className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                          />
                        </label>
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] font-bold text-slate-700">زوايا سريعة:</span>
                        <div className="flex items-center gap-1">
                          {QUICK_FACADE_ANGLES_DEG.map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              onClick={() => {
                                const nextDepth = computeCutDepthForAngleDeg(
                                  deg,
                                  fpWidthM,
                                  fpHeightM,
                                  {
                                    shape: facadeShape,
                                    facadeSide,
                                    cutWidthMeters: facadeCutWidthM,
                                  }
                                );
                                setFacadeCutDepthM(nextDepth);
                              }}
                              className="font-mono-tech rounded border border-amber-400 bg-white px-1.5 py-0.5 text-[9.5px] font-extrabold text-amber-950 hover:bg-amber-600 hover:text-white cursor-pointer"
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Live Mini Architectural SVG Preview of the Angled Facade */}
                      {draftAngledAnalysis.outlinePoints &&
                        draftAngledAnalysis.outlinePoints.length >= 3 && (() => {
                          const ppmPrev = Math.max(5, activeSite?.pixelsPerMeter || 25);
                          const wPx = Math.max(1, fpWidthM) * ppmPrev;
                          const hPx = Math.max(1, fpHeightM) * ppmPrev;
                          const svgW = 140;
                          const svgH = 74;
                          const pad = 8;
                          const sc = Math.min((svgW - pad * 2) / wPx, (svgH - pad * 2) / hPx);
                          const ox = (svgW - wPx * sc) / 2;
                          const oy = (svgH - hPx * sc) / 2;
                          const polyStr = draftAngledAnalysis.outlinePoints
                            .map((p) => `${(ox + p.x * sc).toFixed(1)},${(oy + p.y * sc).toFixed(1)}`)
                            .join(' ');
                          return (
                            <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-white px-2 py-1">
                              <svg
                                width={svgW}
                                height={svgH}
                                viewBox={`0 0 ${svgW} ${svgH}`}
                                className="shrink-0"
                                aria-label="معاينة شكل واجهة المبنى ذات الزاوية"
                              >
                                <rect
                                  x={ox}
                                  y={oy}
                                  width={wPx * sc}
                                  height={hPx * sc}
                                  fill="none"
                                  stroke="#cbd5e1"
                                  strokeWidth={1}
                                  strokeDasharray="3 2"
                                />
                                <polygon
                                  points={polyStr}
                                  fill="#e0f2fe"
                                  stroke="#0f172a"
                                  strokeWidth={1.8}
                                  strokeLinejoin="round"
                                />
                                {draftAngledAnalysis.angledSegments.map((seg, sIdx) => (
                                  <line
                                    key={`prev-seg-${sIdx}`}
                                    x1={ox + seg.a.x * sc}
                                    y1={oy + seg.a.y * sc}
                                    x2={ox + seg.b.x * sc}
                                    y2={oy + seg.b.y * sc}
                                    stroke="#d97706"
                                    strokeWidth={3}
                                    strokeLinecap="round"
                                  />
                                ))}
                              </svg>
                              <div className="min-w-0 flex-1 space-y-0.5 text-[9px] font-bold text-slate-700">
                                <div className="font-extrabold text-amber-950">
                                  {BUILDING_FACADE_SHAPE_META[facadeShape].shortLabelAr}
                                </div>
                                <div className="font-mono-tech">
                                  ضلع مائل: {formatDecimal(draftAngledAnalysis.primaryDiagonalMeters, 1)}م
                                </div>
                                <div className="font-mono-tech text-sky-900">
                                  صافي: {formatDecimal(draftAngledAnalysis.netAreaM2, 1)} م²
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                    </div>
                  )}

                  {buildingFloorsCount > 1 && (
                    <label className="flex items-center gap-1.5 text-[9.5px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyFootprintToAllFloors}
                        onChange={(e) => setApplyFootprintToAllFloors(e.target.checked)}
                        className="h-3.5 w-3.5 accent-sky-700 cursor-pointer"
                      />
                      <span>تطبيق شكل المسطح على جميع أدوار المبنى ({buildingFloorsCount})</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Section 2: Outdoor Open Space & Parking Lot (مساحة الفضاء كمواقف سيارات) */}
              <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2 space-y-1.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-sky-950">
                    <Car className="h-3.5 w-3.5 text-sky-700" />
                    <span>2) مساحة الفضاء (مواقف سيارات)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={openSpaceEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setOpenSpaceEnabled(next);
                      if (next && openSpacePlacement === 'front' && openSpaceFrontM <= 0) {
                        setOpenSpaceFrontM(12);
                      }
                    }}
                    className="h-3.5 w-3.5 rounded border-sky-400 text-sky-700 accent-sky-700 cursor-pointer"
                  />
                </label>

                {openSpaceEnabled && (
                  <div className="space-y-1.5 pt-1 border-t border-sky-200/80">
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="font-bold text-slate-700">نوع الفضاء</span>
                        <select
                          value={openSpaceKind}
                          onChange={(e) => setOpenSpaceKind(e.target.value as OpenSpaceKind)}
                          className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900"
                        >
                          {(Object.keys(OPEN_SPACE_KIND_META) as OpenSpaceKind[]).map((k) => (
                            <option key={k} value={k}>
                              {OPEN_SPACE_KIND_META[k].iconText} {OPEN_SPACE_KIND_META[k].labelAr}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="font-bold text-slate-700">موقع الفضاء</span>
                        <select
                          value={openSpacePlacement}
                          onChange={(e) => {
                            const nextPlace = e.target.value as OpenSpacePlacement;
                            setOpenSpacePlacement(nextPlace);
                            if (nextPlace === 'back' && openSpaceBackM <= 0) setOpenSpaceBackM(12);
                            if (nextPlace === 'right' && openSpaceRightM <= 0) setOpenSpaceRightM(12);
                            if (nextPlace === 'left' && openSpaceLeftM <= 0) setOpenSpaceLeftM(12);
                            if (nextPlace === 'front' && openSpaceFrontM <= 0) setOpenSpaceFrontM(12);
                            if (nextPlace === 'surrounding') {
                              if (openSpaceFrontM <= 0) setOpenSpaceFrontM(12);
                              if (openSpaceBackM <= 0) setOpenSpaceBackM(5);
                              if (openSpaceRightM <= 0) setOpenSpaceRightM(6);
                              if (openSpaceLeftM <= 0) setOpenSpaceLeftM(6);
                            }
                          }}
                          className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900"
                        >
                          {(Object.keys(OPEN_SPACE_PLACEMENT_LABELS) as OpenSpacePlacement[]).map(
                            (p) => (
                              <option key={p} value={p}>
                                {OPEN_SPACE_PLACEMENT_LABELS[p]}
                              </option>
                            )
                          )}
                        </select>
                      </label>
                    </div>

                    {openSpacePlacement === 'surrounding' ? (
                      <div className="space-y-1">
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block">
                            <span className="font-bold text-slate-600">أمام المبنى (م)</span>
                            <input
                              type="number"
                              min={0}
                              max={180}
                              step={0.5}
                              value={openSpaceFrontM}
                              onChange={(e) =>
                                setOpenSpaceFrontM(Math.max(0, Math.min(180, Number(e.target.value) || 0)))
                              }
                              className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                            />
                          </label>
                          <label className="block">
                            <span className="font-bold text-slate-600">خلف المبنى (م)</span>
                            <input
                              type="number"
                              min={0}
                              max={180}
                              step={0.5}
                              value={openSpaceBackM}
                              onChange={(e) =>
                                setOpenSpaceBackM(Math.max(0, Math.min(180, Number(e.target.value) || 0)))
                              }
                              className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                            />
                          </label>
                          <label className="block">
                            <span className="font-bold text-slate-600">يمين المبنى (م)</span>
                            <input
                              type="number"
                              min={0}
                              max={180}
                              step={0.5}
                              value={openSpaceRightM}
                              onChange={(e) =>
                                setOpenSpaceRightM(Math.max(0, Math.min(180, Number(e.target.value) || 0)))
                              }
                              className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                            />
                          </label>
                          <label className="block">
                            <span className="font-bold text-slate-600">يسار المبنى (م)</span>
                            <input
                              type="number"
                              min={0}
                              max={180}
                              step={0.5}
                              value={openSpaceLeftM}
                              onChange={(e) =>
                                setOpenSpaceLeftM(Math.max(0, Math.min(180, Number(e.target.value) || 0)))
                              }
                              className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                            />
                          </label>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="block">
                          <span className="font-bold text-slate-600">عمق الفضاء (م)</span>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            step={0.5}
                            value={activeSingleSideDepthM}
                            onChange={(e) => setActiveSingleSideDepthM(Number(e.target.value))}
                            className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                          />
                        </label>
                        <label className="block">
                          <span className="font-bold text-slate-600">مساحة الفضاء (م²)</span>
                          <input
                            type="number"
                            min={10}
                            max={50000}
                            step={10}
                            value={Math.round(draftPlotPreview.openSpaceAreaM2)}
                            onChange={(e) => {
                              const targetArea = Number(e.target.value);
                              if (Number.isFinite(targetArea) && targetArea > 0) {
                                const computedDepth = computeOpenSpaceDepthFromArea(
                                  targetArea,
                                  fpWidthM,
                                  fpHeightM,
                                  openSpacePlacement
                                );
                                setActiveSingleSideDepthM(computedDepth);
                              }
                            }}
                            className="font-mono-tech mt-0.5 w-full rounded-md border border-sky-300 bg-white px-1.5 py-0.5 font-bold text-sky-950"
                          />
                        </label>
                      </div>
                    )}

                    {/* Live Site Plot Breakdown (Built-up vs Open Space / Parking) */}
                    <div className="rounded-md border border-sky-200 bg-white px-2 py-1.5 text-[9.5px] space-y-0.5">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span>إجمالي مساحة الأرض:</span>
                        <span className="font-mono-tech">
                          {formatDecimal(draftPlotPreview.totalPlotAreaM2, 1)} م² ({formatDecimal(draftPlotPreview.totalPlotWidthM, 1)}×{formatDecimal(draftPlotPreview.totalPlotHeightM, 1)}م)
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-700">
                        <span>مساحة البناء ({draftPlotPreview.buildingCoveragePercent}%):</span>
                        <span className="font-mono-tech font-bold text-slate-900">
                          {formatDecimal(draftPlotPreview.buildingAreaM2, 1)} م²
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sky-900">
                        <span>
                          مساحة الفضاء ({draftPlotPreview.openSpacePercent}%):
                        </span>
                        <span className="font-mono-tech font-extrabold text-sky-950">
                          {formatDecimal(draftPlotPreview.openSpaceAreaM2, 1)} م²
                          {openSpaceKind === 'parking'
                            ? ` • ${draftPlotPreview.parkingSpotsCount} موقف`
                            : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Attached Single-Story Extension / Annex Wing (الجزء المستحدث — دور واحد مرتبط بالمبنى) */}
              <div className="rounded-lg border border-teal-300 bg-teal-50/55 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-extrabold text-teal-950">
                    3) الجزء المستحدث (ملحق دور واحد)
                  </span>
                  <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                    دور واحد فقط
                  </span>
                </div>
                <p className="text-[9.5px] font-semibold text-teal-900 leading-relaxed">
                  مساحة إضافية خارج المبنى متعدد الطوابق لكنها مرتبطة به بممرات وغرف ولا تمتد للأدوار العليا.
                </p>
                <input
                  type="text"
                  value={extWingName}
                  onChange={(e) => setExtWingName(e.target.value)}
                  placeholder="اسم الجزء المستحدث..."
                  className="w-full rounded-md border border-teal-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-black"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block">
                    <span className="font-bold text-slate-700">جهة الالتصاق بالمبنى</span>
                    <select
                      value={extAttachSide}
                      onChange={(e) => setExtAttachSide(e.target.value as BuildingExtensionSide)}
                      className="mt-0.5 w-full rounded-md border border-teal-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900"
                    >
                      {(Object.keys(BUILDING_EXTENSION_SIDE_LABELS) as BuildingExtensionSide[]).map(
                        (side) => (
                          <option key={side} value={side}>
                            {BUILDING_EXTENSION_SIDE_LABELS[side]}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-700">المحاذاة على الجدار</span>
                    <select
                      value={extAlignment}
                      onChange={(e) =>
                        setExtAlignment(
                          e.target.value as Exclude<BuildingExtensionAlignment, 'custom'>
                        )
                      }
                      className="mt-0.5 w-full rounded-md border border-teal-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900"
                    >
                      {(
                        Object.keys(BUILDING_EXTENSION_ALIGNMENT_LABELS) as Array<
                          Exclude<BuildingExtensionAlignment, 'custom'>
                        >
                      ).map((al) => (
                        <option key={al} value={al}>
                          {BUILDING_EXTENSION_ALIGNMENT_LABELS[al]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block">
                    <span className="font-bold text-slate-600">عرض الملحق (م)</span>
                    <input
                      type="number"
                      min={2}
                      max={150}
                      step={0.5}
                      value={extWidthM}
                      onChange={(e) =>
                        setExtWidthM(Math.max(2, Math.min(150, Number(e.target.value) || 2)))
                      }
                      className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-600">طول/عمق الملحق (م)</span>
                    <input
                      type="number"
                      min={2}
                      max={150}
                      step={0.5}
                      value={extDepthM}
                      onChange={(e) =>
                        setExtDepthM(Math.max(2, Math.min(150, Number(e.target.value) || 2)))
                      }
                      className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <label className="flex items-center gap-1.5 text-[9.5px] font-bold text-teal-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extPopulateRooms}
                      onChange={(e) => setExtPopulateRooms(e.target.checked)}
                      className="h-3.5 w-3.5 accent-teal-700 cursor-pointer"
                    />
                    <span>تأسيس ممر ربط + غرف تلقائياً</span>
                  </label>
                  {extPopulateRooms && (
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={extRoomsCount}
                      onChange={(e) =>
                        setExtRoomsCount(Math.max(1, Math.min(12, Math.round(Number(e.target.value) || 1))))
                      }
                      title="عدد غرف الجزء المستحدث"
                      className="font-mono-tech w-12 rounded border border-teal-300 bg-white px-1 py-0.5 text-center text-[10px] font-bold"
                    />
                  )}
                </div>
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() =>
                    addBuildingExtension({
                      name: extWingName,
                      attachSide: extAttachSide,
                      alignment: extAlignment,
                      widthMeters: extWidthM,
                      depthMeters: extDepthM,
                      storiesCount: 1,
                      singleStoryOnly: true,
                      connectedToMainBuilding: true,
                      populateLayout: extPopulateRooms
                        ? { roomsCount: extRoomsCount, includeCorridor: true }
                        : null,
                    })
                  }
                  className="flex w-full items-center justify-center gap-1 rounded-lg bg-teal-700 px-2 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-teal-800 disabled:opacity-45 transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>
                    إضافة الجزء المستحدث ({formatDecimal(extWidthM * extDepthM, 1)} م²)
                  </span>
                </button>

                {(activeSite.buildingExtensions ?? []).length > 0 && (
                  <div className="space-y-1 border-t border-teal-200 pt-1.5">
                    <div className="text-[9.5px] font-extrabold text-teal-900">
                      الأجزاء المستحدثة على هذا الدور ({(activeSite.buildingExtensions ?? []).length}):
                    </div>
                    {(activeSite.buildingExtensions ?? []).map((ext) => {
                      const ppm = Math.max(1, activeSite.pixelsPerMeter || 25);
                      const isSel = selectedExtensionWingId === ext.id;
                      return (
                        <div
                          key={ext.id}
                          className={`rounded-md border p-1.5 text-[9.5px] ${
                            isSel
                              ? 'border-teal-600 bg-white ring-1 ring-teal-500'
                              : 'border-teal-200 bg-white/90'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedExtensionWing(ext.id)}
                              className="min-w-0 flex-1 truncate text-right font-extrabold text-teal-950 hover:underline cursor-pointer"
                            >
                              🏗️ {ext.name} ({isSingleStoryExtension(ext) ? 'دور واحد' : `${ext.storiesCount} أدوار`})
                            </button>
                            <span className="font-mono-tech shrink-0 text-[9px] font-bold text-slate-600">
                              {formatDecimal(ext.width / ppm, 1)}×{formatDecimal(ext.height / ppm, 1)}م
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!canDesign}
                              onClick={() => addRoomToExtension(ext.id, 'room')}
                              className="flex-1 rounded border border-teal-300 bg-teal-50 px-1 py-0.5 text-[9px] font-bold text-teal-900 hover:bg-teal-100 disabled:opacity-45 cursor-pointer"
                            >
                              + غرفة
                            </button>
                            <button
                              type="button"
                              disabled={!canDesign}
                              onClick={() => addRoomToExtension(ext.id, 'corridor')}
                              className="flex-1 rounded border border-sky-300 bg-sky-50 px-1 py-0.5 text-[9px] font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-45 cursor-pointer"
                            >
                              + ممر ربط
                            </button>
                            <button
                              type="button"
                              disabled={!canDesign}
                              onClick={() => removeBuildingExtension(ext.id, false)}
                              title="إزالة الجزء المستحدث"
                              className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-45 cursor-pointer"
                            >
                              حذف
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="block">
                  <span className="font-bold text-slate-600">عدد الغرف للتوزيع</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={autoRoomsCount}
                    onChange={(e) => setAutoRoomsCount(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 px-1.5 py-0.5 font-bold"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-600">عدد المكاتب</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={autoDesksCount}
                    onChange={(e) => setAutoDesksCount(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-tech mt-0.5 w-full rounded-md border border-slate-300 px-1.5 py-0.5 font-bold"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() =>
                    createBuildingFootprint(fpWidthM, fpHeightM, {
                      openSpace: draftOpenSpaceConfig,
                      angledFacade: draftAngledFacadeConfig,
                      applyToAllFloors: buildingFloorsCount > 1 && applyFootprintToAllFloors,
                    })
                  }
                  className="rounded-lg border border-slate-400 bg-slate-800 px-2 py-1 text-[10.5px] font-bold text-white hover:bg-slate-900 disabled:opacity-45 cursor-pointer"
                >
                  {openSpaceEnabled
                    ? 'تطبيق البناء والفضاء'
                    : draftAngledFacadeConfig
                    ? 'بناء واجهة بزاوية'
                    : 'إنشاء المسطح'}
                </button>
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() => {
                    createBuildingFootprint(fpWidthM, fpHeightM, {
                      openSpace: draftOpenSpaceConfig,
                      angledFacade: draftAngledFacadeConfig,
                      applyToAllFloors: buildingFloorsCount > 1 && applyFootprintToAllFloors,
                    });
                    generateRoomsOnActiveFloor(autoRoomsCount, autoDesksCount, {
                      includeCorridor: autoRoomsCount >= 2,
                    });
                  }}
                  className="rounded-lg bg-sky-700 px-2 py-1 text-[10.5px] font-bold text-white hover:bg-sky-800 disabled:opacity-45 cursor-pointer"
                >
                  توزيع فوق البناء
                </button>
              </div>
              {activeSite.buildingFootprint && (
                <button
                  type="button"
                  disabled={!canDesign}
                  onClick={() => {
                    removeBuildingFootprint();
                    setConfirmRemoveFootprint(false);
                  }}
                  className="flex w-full items-center justify-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[10.5px] font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-45 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>إزالة مسطح البناء من هذا الدور</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!canDesign}
            onClick={quickInsertNextPlannedRoom}
            className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-sky-700" />
            <span>إدراج غرفة</span>
          </button>
          <button
            type="button"
            disabled={!canDesign}
            onClick={() => setToolMode('drawRoom')}
            className="flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
          >
            <Grid2X2 className="h-3.5 w-3.5" />
            <span>رسم غرفة بالسحب</span>
          </button>
        </div>

        {/* Corridor Insertion & Drawing Controls */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            disabled={!canDesign}
            onClick={() => quickInsertCorridor('horizontal')}
            title="إدراج ممر أفقي تلقائياً بين الغرف أو وسط البناء"
            className="flex items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50/80 px-1.5 py-1.5 text-[10.5px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
          >
            <Plus className="h-3 w-3 text-amber-700 shrink-0" />
            <span>إدراج ممر أفقي</span>
          </button>
          <button
            type="button"
            disabled={!canDesign}
            onClick={() => quickInsertCorridor('vertical')}
            title="إدراج ممر عمودي في البناء"
            className="flex items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50/80 px-1.5 py-1.5 text-[10.5px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
          >
            <ArrowUpDown className="h-3 w-3 text-amber-700 shrink-0" />
            <span>إدراج ممر عمودي</span>
          </button>
          <button
            type="button"
            disabled={!canDesign}
            onClick={() => setToolMode('drawCorridor')}
            title="رسم ممر بالسحب الحر على المخطط"
            className={`flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-[10.5px] font-bold transition disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${
              toolMode === 'drawCorridor'
                ? 'border-amber-700 bg-amber-600 text-white shadow-xs'
                : 'border-amber-300 bg-white text-amber-950 hover:bg-amber-50'
            }`}
          >
            <Grid2X2 className="h-3 w-3 shrink-0" />
            <span>رسم ممر</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!canDesign}
          onClick={() => {
            setToolMode('select');
            distributeNetworkOnActiveFloor();
          }}
          title="توزيع تلقائي متباعد لنقاط الشبكة والواي فاي والكيابل على غرف الدور دون تداخل"
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-950 hover:bg-emerald-100 disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
        >
            <Network className="h-3.5 w-3.5 text-emerald-700" />
            <span>توزيع النقاط والشبكة تلقائياً</span>
          </button>
          </div>
        )}

        {/* Sticky 3-Library Tab Switcher */}
        <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-xs">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 text-[10px] font-extrabold">
            <button
              type="button"
              onClick={() => setLibraryTab('networks')}
              className={`rounded-lg py-1.5 px-1 transition cursor-pointer ${
                libraryTab === 'networks'
                  ? 'bg-white text-sky-800 shadow-xs'
                  : 'text-neutral-800 hover:text-black'
              }`}
            >
              الرموز الهندسية
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab('annotations')}
              className={`rounded-lg py-1.5 px-1 transition cursor-pointer ${
                libraryTab === 'annotations'
                  ? 'bg-white text-amber-800 shadow-xs'
                  : 'text-neutral-800 hover:text-black'
              }`}
            >
              نصوص وملاحظات
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab('building')}
              className={`rounded-lg py-1.5 px-1 transition cursor-pointer ${
                libraryTab === 'building'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-neutral-800 hover:text-black'
              }`}
            >
              مباني وملحقات
            </button>
          </div>
        </div>

        {/* Active Library Header & Catalog Picker */}
        <div className="border-b border-slate-200 bg-white px-3 py-2.5 space-y-2">
          {libraryTab === 'networks' && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold text-black">مكتبة الرموز الهندسية</h2>
              <button
                type="button"
                onClick={() => setActivePage('catalog')}
                className="flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100 cursor-pointer"
              >
                <Factory className="h-3 w-3" />
                <span>سجل الموديلات</span>
              </button>
            </div>

            {/* Registered Device Type & Model Dropdowns from SQLite */}
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2">
              <div className="text-[10px] font-bold text-black">إدراج من الأجهزة والموديلات المسجلة:</div>
              <select
                aria-label="اختيار نوع الجهاز من الكتالوج"
                value={selectedTypeCode}
                onChange={(e) => {
                  setSelectedTypeCode(e.target.value);
                  setSelectedCatalogId('');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {deviceTypes.map((dt) => (
                  <option key={dt.code} value={dt.code}>
                    {dt.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1">
                <select
                  aria-label="اختيار الموديل من الكتالوج"
                  value={effectiveCatalogId}
                  onChange={(e) => setSelectedCatalogId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black focus:border-sky-600 focus:outline-none"
                >
                  {filteredCatalog.length === 0 ? (
                    <option value="">لا توجد موديلات مسجلة لهذا النوع</option>
                  ) : (
                    filteredCatalog.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.printerSpecs?.releaseYear ? `[${item.printerSpecs.releaseYear}] ` : ''}
                        {item.manufacturer} — {item.modelName}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={!canDesign || !effectiveCatalogId}
                  onClick={() => {
                    const entry = deviceCatalog.find((c) => c.id === effectiveCatalogId);
                    const isEndDevice =
                      entry?.baseElementType === 'computer' ||
                      entry?.baseElementType === 'printer' ||
                      entry?.type === 'computer' ||
                      entry?.type === 'printer';
                    const pos = resolveQuickAddPosition(540, 320, isEndDevice);
                    setToolMode('select');
                    addElementFromCatalog(effectiveCatalogId, pos.x, pos.y);
                  }}
                  className="shrink-0 rounded-lg bg-sky-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-sky-800 disabled:opacity-40 cursor-pointer"
                >
                  إدراج
                </button>
              </div>
            </div>
          </>
        )}

        {libraryTab === 'annotations' && (
          <div>
            <h2 className="text-xs font-extrabold text-black">
              مكتبة إضافة النصوص والتعليقات والملاحظات
            </h2>
            <p className="mt-0.5 text-[10px] font-medium text-neutral-800">
              اسحب العنصر للمخطط أو اضغط إضافة؛ مع تحكم كامل بالحجم والخط والاتجاه.
            </p>
          </div>
        )}

        {libraryTab === 'building' && (
          <div>
            <h2 className="text-xs font-extrabold text-black">
              مكتبة الرموز الهندسية للمباني وملحقات البناء
            </h2>
            <p className="mt-0.5 text-[10px] font-medium text-neutral-800">
              أبواب ونوافذ ودرج ومصاعد وأعمدة وخدمات المبنى (قابلة للتدوير وتغيير المقاس من 8 اتجاهات).
            </p>
          </div>
        )}
      </div>

        {/* Library Items List */}
        <div className="space-y-2.5 p-3">
        {libraryTab === 'networks' && (
          <div className="space-y-3">
            <div className="rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-extrabold text-black">
              مكونات الشبكة النحاسية واللاسلكية
            </div>

            {PALETTE_ITEMS.map((item) => (
              <div
                key={item.id}
                draggable={canDesign}
                onDragStart={(e) => canDesign && handleDragStart(e, item.type, item.initialPatch)}
                className={`group flex items-start gap-3 rounded-xl border bg-slate-50/70 p-3 transition ${
                  canDesign ? 'cursor-grab active:cursor-grabbing hover:bg-white' : 'opacity-50'
                } ${item.accentClass}`}
              >
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.iconBgClass}`}>
                  {item.icon}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-bold text-black">{item.title}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-800">
                    {item.subtitle}
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="font-mono-tech rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-black">
                      {item.badge}
                    </span>
                    <button
                      type="button"
                      disabled={!canDesign}
                      onClick={() => handleQuickAdd(item.type, item.initialPatch)}
                      title={`إضافة ${item.title} إلى المخطط`}
                      className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black hover:border-sky-700 hover:bg-sky-700 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>إضافة</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Wall Boxes, Faceplates & Patch Cord Library */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-emerald-950">
                  <PlugZap className="h-3.5 w-3.5 text-emerald-700" />
                  <span>علب جدارية وفيس بليت لتركيب باتش كورد</span>
                </span>
                <span className="font-mono-tech rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-emerald-900 border border-emerald-200">
                  {WALL_OUTLET_LIBRARY_ITEMS.length}
                </span>
              </div>

              {WALL_OUTLET_LIBRARY_ITEMS.map((item) => (
                <div
                  key={item.catalogId}
                  draggable={canDesign}
                  onDragStart={(e) => canDesign && handleCatalogDragStart(e, item.catalogId)}
                  className={`group flex items-start gap-2.5 rounded-xl border bg-slate-50/70 p-2.5 transition ${
                    canDesign ? 'cursor-grab active:cursor-grabbing hover:bg-white' : 'opacity-50'
                  } ${item.accentClass}`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.iconBgClass}`}
                  >
                    {item.icon}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-black">{item.title}</div>
                    <p className="mt-0.5 text-[10px] leading-snug text-neutral-800">
                      {item.subtitle}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="font-mono-tech rounded border border-emerald-200 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-900">
                        {item.badge}
                      </span>
                      <button
                        type="button"
                        disabled={!canDesign}
                        onClick={() => handleQuickAddCatalogItem(item.catalogId)}
                        title={`إضافة ${item.title} إلى المخطط`}
                        className="flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-950 hover:border-emerald-700 hover:bg-emerald-700 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>إضافة</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Enterprise Rack Equipment & Telecom Devices (from Rack Hardware Photos) */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-indigo-950">
                  <Server className="h-3.5 w-3.5 text-indigo-700" />
                  <span>أجهزة ومعدات الراك والاتصالات (Rack Hardware)</span>
                </span>
                <span className="font-mono-tech rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-indigo-900 border border-indigo-200">
                  {RACK_EQUIPMENT_ITEMS.length}
                </span>
              </div>

              {RACK_EQUIPMENT_ITEMS.map((item) => (
                <div
                  key={item.catalogId}
                  draggable={canDesign}
                  onDragStart={(e) => canDesign && handleCatalogDragStart(e, item.catalogId)}
                  className={`group flex items-start gap-2.5 rounded-xl border bg-slate-50/70 p-2.5 transition ${
                    canDesign ? 'cursor-grab active:cursor-grabbing hover:bg-white' : 'opacity-50'
                  } ${item.accentClass}`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.iconBgClass}`}
                  >
                    {item.icon}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-black">{item.title}</div>
                    <p className="mt-0.5 text-[10px] leading-snug text-neutral-800">
                      {item.subtitle}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="font-mono-tech rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-black">
                        {item.badge}
                      </span>
                      <button
                        type="button"
                        disabled={!canDesign}
                        onClick={() => handleQuickAddCatalogItem(item.catalogId)}
                        title={`إضافة ${item.title} إلى المخطط`}
                        className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-black hover:border-indigo-700 hover:bg-indigo-700 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>إضافة</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Optical Fiber Engineering Symbols & Sub-types Section */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-amber-950">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  <span>الألياف البصرية وأنواعها (Fiber Optics)</span>
                </span>
                <span className="font-mono-tech rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-amber-900 border border-amber-200">
                  {FIBER_SYMBOL_PRESETS.length}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 text-[9.5px] font-bold">
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'single_mode', label: 'أحادي SMF' },
                    { id: 'multi_mode', label: 'متعدد MMF' },
                    { id: 'other', label: 'أخرى FO' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFiberFilter(tab.id)}
                    className={`rounded-md py-1 transition cursor-pointer ${
                      fiberFilter === tab.id
                        ? 'bg-white text-amber-900 shadow-xs'
                        : 'text-neutral-700 hover:text-black'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {FIBER_SYMBOL_PRESETS.filter(
                (p) => fiberFilter === 'all' || p.category === fiberFilter
              ).map((preset) => (
                <div
                  key={preset.id}
                  draggable={canDesign}
                  onDragStart={(e) => canDesign && handleFiberDragStart(e, preset.id)}
                  className={`group flex items-start gap-2.5 rounded-xl border border-slate-300 bg-slate-50/70 p-2.5 transition ${
                    canDesign
                      ? 'cursor-grab active:cursor-grabbing hover:border-amber-500 hover:bg-white hover:shadow-xs'
                      : 'opacity-50'
                  }`}
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-mono-tech text-[10px] font-extrabold"
                    style={{
                      backgroundColor: preset.bgColor,
                      borderColor: preset.accentColor,
                      color: preset.accentColor,
                    }}
                  >
                    <Layers className="h-4 w-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-black">{preset.title}</div>
                    <p className="mt-0.5 text-[10px] leading-snug text-neutral-800">
                      {preset.subtitle}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span
                        className="font-mono-tech rounded border px-1.5 py-0.5 text-[9px] font-extrabold"
                        style={{
                          backgroundColor: preset.bgColor,
                          borderColor: preset.accentColor,
                          color: preset.accentColor,
                        }}
                      >
                        {preset.badge}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!canDesign}
                          onClick={() => {
                            setActiveCableType(preset.cableType);
                            setToolMode('drawCable');
                          }}
                          title={`توصيل مسار كيبل ${preset.badge} مباشرة`}
                          className="flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-black hover:border-amber-600 hover:bg-amber-50 disabled:opacity-45 cursor-pointer"
                        >
                          <Cable className="h-3 w-3 text-amber-700" />
                          <span>مسار</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canDesign}
                          onClick={() => handleQuickAddFiber(preset)}
                          title={`إضافة ${preset.title} إلى المخطط`}
                          className="flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-black hover:border-amber-700 hover:bg-amber-700 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>إضافة</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Copper Ethernet Cable Categories (Cat5 -> Cat8.2 Oldest to Newest) */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-sky-950">
                  <Cable className="h-3.5 w-3.5 text-sky-700" />
                  <span>كيابل الشبكة النحاسية (Cat5 ← Cat8.2)</span>
                </span>
                <span className="font-mono-tech rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-sky-900 border border-sky-200">
                  8 أجيال
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {CABLE_TYPE_SPECS.filter((c) => c.category === 'copper').map((cSpec) => {
                  const isActiveDraw = toolMode === 'drawCable' && activeCableType === cSpec.type;
                  return (
                    <button
                      key={cSpec.type}
                      type="button"
                      disabled={!canDesign}
                      title={cSpec.description}
                      onClick={() => {
                        setActiveCableType(cSpec.type);
                        setToolMode('drawCable');
                      }}
                      className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-right transition disabled:opacity-45 cursor-pointer ${
                        isActiveDraw
                          ? 'border-sky-700 bg-sky-100/90 shadow-xs'
                          : 'border-slate-300 bg-slate-50/70 hover:border-sky-500 hover:bg-white'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="font-mono-tech text-[11px] font-extrabold text-black">
                          {cSpec.shortCode}
                        </span>
                        <span className="font-mono-tech text-[9px] font-bold text-sky-800">
                          {cSpec.wavelength}
                        </span>
                      </div>
                      <span className="mt-0.5 truncate w-full text-[9.5px] font-semibold text-neutral-700">
                        حد {cSpec.maxMeters}م • {cSpec.coreSpec.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {libraryTab === 'annotations' &&
          ANNOTATION_PRESETS.map((preset) => (
            <div
              key={preset.kind}
              draggable={canDesign}
              onDragStart={(e) => canDesign && handleAnnotationDragStart(e, preset.kind)}
              className={`group flex items-start gap-3 rounded-xl border border-slate-300 bg-slate-50/70 p-3 transition ${
                canDesign
                  ? 'cursor-grab active:cursor-grabbing hover:border-amber-500 hover:bg-white'
                  : 'opacity-50'
              }`}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-800">
                {renderAnnotationIcon(preset.kind)}
              </div>

              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-black">{preset.title}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-800">
                  {preset.subtitle}
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-mono-tech rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-black">
                    {preset.badge}
                  </span>
                  <button
                    type="button"
                    disabled={!canDesign}
                    onClick={() => handleQuickAddAnnotation(preset.kind)}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-black hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>إضافة</span>
                  </button>
                </div>
              </div>
            </div>
          ))}

        {libraryTab === 'building' && (
          <div className="space-y-3">
            {([
              { group: 'architectural', label: 'العناصر المعمارية والفتحات' },
              { group: 'mep', label: 'ملحقات البناء والخدمات الهندسية' },
            ] as const).map((sec) => (
              <div key={sec.group} className="space-y-2">
                <div className="rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-extrabold text-black">
                  {sec.label}
                </div>
                {BUILDING_SYMBOL_PRESETS.filter((s) => s.group === sec.group).map((sym) => (
                  <div
                    key={sym.symbolType}
                    draggable={canDesign}
                    onDragStart={(e) => canDesign && handleBuildingDragStart(e, sym.symbolType)}
                    className={`group flex items-start gap-2.5 rounded-xl border border-slate-300 bg-slate-50/70 p-2.5 transition ${
                      canDesign
                        ? 'cursor-grab active:cursor-grabbing hover:border-emerald-500 hover:bg-white'
                        : 'opacity-50'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800">
                      {renderBuildingIcon(sym.symbolType)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-black">{sym.title}</div>
                      <p className="mt-0.5 text-[10px] leading-snug text-neutral-800">
                        {sym.subtitle}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between">
                        <span className="font-mono-tech rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[9px] font-bold text-black">
                          {sym.badge}
                        </span>
                        <button
                          type="button"
                          disabled={!canDesign}
                          onClick={() => handleQuickAddBuilding(sym.symbolType)}
                          className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-black hover:border-emerald-700 hover:bg-emerald-700 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{sym.symbolType === 'gypsum_partition' ? 'فاصل خطي' : 'إضافة'}</span>
                        </button>
                      </div>
                      {sym.symbolType === 'gypsum_partition' && (
                        <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-slate-200/90 pt-1.5">
                          <button
                            type="button"
                            disabled={!canDesign}
                            onClick={() =>
                              handleQuickAddBuilding('gypsum_partition', {
                                name: 'غرفة جبس بدون باب',
                                width: 140,
                                height: 110,
                                gypsumLayout: 'enclosure',
                                gypsumDoorMode: 'none',
                                gypsumStyle: 'full_height',
                              })
                            }
                            className="flex items-center justify-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-1.5 py-1 text-[9.5px] font-extrabold text-sky-950 hover:bg-sky-700 hover:text-white disabled:opacity-45 transition cursor-pointer"
                            title="إضافة غرفة جبس بورد بدون باب (4 جدران كاملة)"
                          >
                            <Plus className="h-2.5 w-2.5 shrink-0" />
                            <span>غرفة بدون باب</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canDesign}
                            onClick={() =>
                              handleQuickAddBuilding('gypsum_partition', {
                                name: 'ساتر مناطق عمل',
                                width: 165,
                                height: 95,
                                gypsumLayout: 'divider_screen',
                                gypsumDividerShape: 'bays',
                                gypsumWorkZonesCount: 3,
                                gypsumStyle: 'half_height',
                              })
                            }
                            className="flex items-center justify-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-1 text-[9.5px] font-extrabold text-amber-950 hover:bg-amber-600 hover:text-white disabled:opacity-45 transition cursor-pointer"
                            title="إضافة ساتر/حاجز جبس بورد لتقسيم المساحة إلى عدة مناطق عمل"
                          >
                            <Plus className="h-2.5 w-2.5 shrink-0" />
                            <span>ساتر مناطق عمل</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* Compact Collapsible Live Engineering Diagnostics Footer */}
      <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-3 py-2">
        <button
          type="button"
          onClick={() => setShowDiagnostics((v) => !v)}
          className="flex w-full items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-1.5 text-xs font-bold text-black">
            <Radio className="h-3.5 w-3.5 text-sky-700" />
            <span>الفحص الهندسي التلقائي</span>
          </span>
          <div className="flex items-center gap-1.5">
            {!showDiagnostics && (
              <span className="font-mono-tech text-[10px] font-bold text-slate-700">
                {bom.totalCableMeters}m
              </span>
            )}
            {totalAlerts === 0 ? (
              <span className="flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3 w-3" />
                سليم
              </span>
            ) : (
              <span className="flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                <AlertTriangle className="h-3 w-3" />
                {totalAlerts} تنبيه
              </span>
            )}
            {showDiagnostics ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-slate-500" />
            )}
          </div>
        </button>

        {showDiagnostics && (
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="font-semibold text-neutral-800">إجمالي الكابلات</div>
              <div className="font-mono-tech mt-0.5 font-bold text-black">
                {bom.totalCableMeters}m ({bom.cableRolls305m} لفة)
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="font-semibold text-neutral-800">تجاوز الحد المعياري</div>
              <div
                className={`font-mono-tech mt-0.5 font-bold ${
                  bom.overLimitCablesCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {bom.overLimitCablesCount} مسار
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="font-semibold text-neutral-800">عجز طاقة PoE</div>
              <div
                className={`font-mono-tech mt-0.5 font-bold ${
                  bom.overPoeSwitchesCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {bom.overPoeSwitchesCount} سويتش
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="font-semibold text-neutral-800">نقاط ومخارج</div>
              <div className="font-mono-tech mt-0.5 font-bold text-black">
                {bom.keystoneJacksCount} RJ45
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
});
