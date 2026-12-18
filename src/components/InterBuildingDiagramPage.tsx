import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Circle as KonvaCircle,
  Group,
  Label,
  Layer,
  Line,
  Rect,
  Stage,
  Tag,
  Text,
} from 'react-konva';
import {
  AlertTriangle,
  Box,
  Building2,
  Cable,
  ExternalLink,
  FileDown,
  GitBranch,
  Layers,
  LayoutGrid,
  Maximize2,
  MousePointer2,
  Plus,
  Printer,
  Route,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CABLE_CATEGORY_GROUPS,
  CABLE_EXTENSION_SPECS,
  CABLE_TYPE_SPECS,
  DEFAULT_INTER_BUILDING_METERS,
  getCableTypeSpec,
} from '../data/fiberCatalog';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  BuildingGraphicStyle,
  CableExtensionMethod,
  CableType,
  Point,
  SubFacility,
} from '../types/network';
import {
  BUILDING_GRAPHIC_STYLE_OPTIONS,
  BuildingCampusNode,
  buildCampusTopologyLayout,
  CAMPUS_CANVAS_H,
  CAMPUS_CANVAS_W,
  getCampusDiagramBounds,
} from '../utils/campusLayout';
import { CampusBuilding25D } from './CampusBuilding25D';
import { midpointOfPolyline } from '../utils/geometry';
import { formatDecimal, parseLocaleNumber } from '../utils/numberFormat';
import { exportCampusDiagramPdf } from '../utils/projectExport';

type CampusToolMode = 'select' | 'drawLink';

const CABLE_COLOR_SWATCHES = [
  '#0284c7',
  '#ca8a04',
  '#d97706',
  '#059669',
  '#7c3aed',
  '#0f766e',
  '#dc2626',
  '#334155',
];

function snapCampusCoord(val: number): number {
  return Math.round(val / 10) * 10;
}

export const InterBuildingDiagramPage: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeCableType = usePlannerStore((s) => s.activeCableType);
  const layers = usePlannerStore((s) => s.layers);
  const toggleLayer = usePlannerStore((s) => s.toggleLayer);
  const campusViewMode = usePlannerStore((s) => s.campusViewMode);
  const setCampusViewMode = usePlannerStore((s) => s.setCampusViewMode);
  const setFloorplanViewMode = usePlannerStore((s) => s.setFloorplanViewMode);

  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const switchSubFacility = usePlannerStore((s) => s.switchSubFacility);
  const switchSite = usePlannerStore((s) => s.switchSite);
  const addSubFacility = usePlannerStore((s) => s.addSubFacility);
  const updateSubFacilityCampusLayout = usePlannerStore(
    (s) => s.updateSubFacilityCampusLayout
  );
  const autoArrangeCampusBuildings = usePlannerStore(
    (s) => s.autoArrangeCampusBuildings
  );
  const createInterBuildingLink = usePlannerStore((s) => s.createInterBuildingLink);
  const updateCableMeta = usePlannerStore((s) => s.updateCableMeta);
  const deleteCable = usePlannerStore((s) => s.deleteCable);

  const canDesign = !currentUser || userHasPermission(currentUser, 'workspace:design');
  const canCreateFacility = userHasPermission(currentUser, 'facility:create');

  const [toolMode, setToolMode] = useState<CampusToolMode>('select');
  const [draftCableType, setDraftCableType] = useState<CableType>(() =>
    activeCableType === 'Cat6' ? 'SMF_OS2' : activeCableType
  );
  const [draftExtMethod, setDraftExtMethod] = useState<CableExtensionMethod>(() =>
    activeCableType === 'FIBER_ADSS' ? 'aerial_messenger' : 'underground_duct'
  );
  const [draftOutdoorMeters, setDraftOutdoorMeters] = useState<number>(
    DEFAULT_INTER_BUILDING_METERS
  );

  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [expandAllCutaway, setExpandAllCutaway] = useState<boolean>(false);
  const [cutawaySubIds, setCutawaySubIds] = useState<Set<string>>(() => new Set());
  const [drawSourceNode, setDrawSourceNode] = useState<BuildingCampusNode | null>(null);
  const [drawWaypoints, setDrawWaypoints] = useState<Point[]>([]);
  const [pointerCampusPos, setPointerCampusPos] = useState<Point | null>(null);

  const [dragOverrides, setDragOverrides] = useState<Record<string, Point>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [isExporting, setIsExporting] = useState(false);

  // Quick Link Builder form state
  const [quickSrcId, setQuickSrcId] = useState<string>('');
  const [quickDstId, setQuickDstId] = useState<string>('');
  const [quickMetersStr, setQuickMetersStr] = useState<string>(
    String(DEFAULT_INTER_BUILDING_METERS)
  );

  // Add Building modal state
  const activeLocalModalId = usePlannerStore((s) => s.activeLocalModalId);
  const setActiveLocalModal = usePlannerStore((s) => s.setActiveLocalModal);
  const [showAddBuildingModal, setShowAddBuildingModal] = useState(false);

  useEffect(() => {
    if (activeLocalModalId !== 'campus:addBuilding' && showAddBuildingModal) {
      setShowAddBuildingModal(false);
    }
  }, [activeLocalModalId, showAddBuildingModal]);
  const [newBldName, setNewBldName] = useState('');
  const [newBldCode, setNewBldCode] = useState('');
  const [newBldFloors, setNewBldFloors] = useState(2);
  const [newBldStyle, setNewBldStyle] = useState<BuildingGraphicStyle>('auto');

  const toggleBuildingCutaway = useCallback((subId: string) => {
    setCutawaySubIds((prev) => {
      const next = new Set(prev);
      if (next.has(subId)) {
        next.delete(subId);
      } else {
        next.add(subId);
      }
      return next;
    });
  }, []);

  // Viewport & Zoom state
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [stageSize, setStageSize] = useState({ width: 920, height: 640 });
  const [viewScale, setViewScale] = useState(0.85);
  const [stagePos, setStagePos] = useState({ x: 40, y: 20 });

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(t);
  }, [notice]);

  // Apply transient drag offsets on subFacilities so Konva links update at 60fps during drag
  const effectiveSubFacilities = useMemo<SubFacility[]>(
    () =>
      subFacilities.map((sf) => {
        const over = dragOverrides[sf.id];
        return over ? { ...sf, campusX: over.x, campusY: over.y } : sf;
      }),
    [dragOverrides, subFacilities]
  );

  const layout = useMemo(
    () =>
      buildCampusTopologyLayout({
        subFacilities: effectiveSubFacilities,
        sites,
        viewMode: campusViewMode,
        cutawaySubIds,
        expandAllCutaway,
      }),
    [campusViewMode, cutawaySubIds, effectiveSubFacilities, expandAllCutaway, sites]
  );

  // Clean up stale selections
  const selectedLink = useMemo(
    () => layout.links.find((l) => l.cable.id === selectedLinkId) ?? null,
    [layout.links, selectedLinkId]
  );
  const selectedBlock = useMemo(
    () => layout.blocks.find((b) => b.subFacility.id === selectedSubId) ?? null,
    [layout.blocks, selectedSubId]
  );

  // Local controlled inputs for selected items
  const [editLinkMeters, setEditLinkMeters] = useState<string>('');
  useEffect(() => {
    if (selectedLink) {
      setEditLinkMeters(String(selectedLink.interBuildingMeters));
    }
  }, [selectedLink?.cable.id, selectedLink?.interBuildingMeters]);

  const [editBldName, setEditBldName] = useState('');
  const [editBldCode, setEditBldCode] = useState('');
  const [editBldNotes, setEditBldNotes] = useState('');
  useEffect(() => {
    if (selectedBlock) {
      setEditBldName(selectedBlock.subFacility.name);
      setEditBldCode(selectedBlock.subFacility.code);
      setEditBldNotes(selectedBlock.subFacility.notes ?? '');
    }
  }, [
    selectedBlock?.subFacility.id,
    selectedBlock?.subFacility.name,
    selectedBlock?.subFacility.code,
    selectedBlock?.subFacility.notes,
  ]);

  const fitDiagramToViewport = useCallback(
    (boxWidth?: number, boxHeight?: number) => {
      const w = boxWidth ?? stageSize.width;
      const h = boxHeight ?? stageSize.height;
      const bounds = getCampusDiagramBounds(layout);
      const scaleX = (w - 48) / Math.max(420, bounds.width);
      const scaleY = (h - 48) / Math.max(280, bounds.height);
      const nextScale = Math.max(0.35, Math.min(1.4, Math.min(scaleX, scaleY)));
      const drawW = bounds.width * nextScale;
      const drawH = bounds.height * nextScale;
      setViewScale(nextScale);
      setStagePos({
        x: Math.round((w - drawW) / 2 - bounds.x * nextScale),
        y: Math.round((h - drawH) / 2 - bounds.y * nextScale),
      });
    },
    [layout, stageSize.height, stageSize.width]
  );

  // Measure Stage container & auto-center on viewport resize
  const prevStageSizeRef = useRef({ width: 0, height: 0 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 50 && rect.height > 50) {
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        setStageSize({ width: w, height: h });
        if (
          Math.abs(prevStageSizeRef.current.width - w) > 2 ||
          Math.abs(prevStageSizeRef.current.height - h) > 2
        ) {
          prevStageSizeRef.current = { width: w, height: h };
          fitDiagramToViewport(w, h);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitDiagramToViewport]);

  const prevBuildingCountRef = useRef(subFacilities.length);
  useEffect(() => {
    if (stageSize.width > 120 && prevBuildingCountRef.current !== subFacilities.length) {
      prevBuildingCountRef.current = subFacilities.length;
      fitDiagramToViewport(stageSize.width, stageSize.height);
    }
  }, [fitDiagramToViewport, stageSize.height, stageSize.width, subFacilities.length]);

  // Cancel draw draft on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawSourceNode(null);
        setDrawWaypoints([]);
        setPointerCampusPos(null);
        setToolMode('select');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toCampusCoords = (stage: Konva.Stage): Point | null => {
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    const scaleX = stage.scaleX() || 1;
    const scaleY = stage.scaleY() || 1;
    return {
      x: snapCampusCoord((pos.x - stage.x()) / scaleX),
      y: snapCampusCoord((pos.y - stage.y()) / scaleY),
    };
  };

  const handleStageWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const oldScale = viewScale;
    const zoomFactor = e.evt.deltaY > 0 ? 0.92 : 1.09;
    const newScale = Math.max(0.3, Math.min(2.4, oldScale * zoomFactor));
    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };
    setViewScale(newScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    });
  };

  const handleNodeClick = (node: BuildingCampusNode) => {
    if (toolMode !== 'drawLink') {
      setSelectedLinkId(null);
      setSelectedSubId(node.subFacilityId);
      return;
    }

    if (!canDesign) return;

    if (!drawSourceNode) {
      setDrawSourceNode(node);
      setDrawWaypoints([]);
      setSelectedLinkId(null);
      setSelectedSubId(null);
      return;
    }

    if (drawSourceNode.element.id === node.element.id) {
      setDrawSourceNode(null);
      setDrawWaypoints([]);
      return;
    }

    if (drawSourceNode.subFacilityId === node.subFacilityId) {
      showToast(
        'err',
        'اختر سويتش أو لوحة ألياف (ODF) في مبنى آخر لإتمام مسار التوصيل الخارجي.'
      );
      return;
    }

    const newId = createInterBuildingLink({
      sourceSwitchId: drawSourceNode.element.id,
      targetElementId: node.element.id,
      cableType: draftCableType,
      extensionMethod: draftExtMethod,
      interBuildingMeters: draftOutdoorMeters,
      campusWaypoints: drawWaypoints,
    });

    if (newId) {
      setSelectedLinkId(newId);
      setSelectedSubId(null);
      setDrawSourceNode(null);
      setDrawWaypoints([]);
      setPointerCampusPos(null);
      showToast(
        'ok',
        `تم إنشاء مسار ربط بين "${drawSourceNode.element.name}" و"${node.element.name}" — يمكنك رسم مسار آخر مباشرة`
      );
    }
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (toolMode !== 'drawLink' || !drawSourceNode) return;
    const stage = e.target.getStage();
    if (!stage) return;
    const pt = toCampusCoords(stage);
    if (pt) setPointerCampusPos(pt);
  };

  const handleStageBackgroundClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const clickedStage = e.target === e.target.getStage() || e.target.name() === 'campus-bg';
    if (!clickedStage) return;

    if (toolMode === 'drawLink' && drawSourceNode) {
      const stage = e.target.getStage();
      if (!stage) return;
      const pt = toCampusCoords(stage);
      if (pt) {
        setDrawWaypoints((prev) => [...prev, pt]);
      }
      return;
    }

    setSelectedLinkId(null);
    setSelectedSubId(null);
  };

  const handleQuickCreateLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canDesign || !quickSrcId || !quickDstId) return;
    const parsedMeters = parseLocaleNumber(quickMetersStr);
    const meters =
      parsedMeters !== null && parsedMeters >= 0
        ? parsedMeters
        : DEFAULT_INTER_BUILDING_METERS;
    const createdId = createInterBuildingLink({
      sourceSwitchId: quickSrcId,
      targetElementId: quickDstId,
      cableType: draftCableType,
      extensionMethod: draftExtMethod,
      interBuildingMeters: meters,
    });
    if (createdId) {
      setSelectedLinkId(createdId);
      setSelectedSubId(null);
      showToast('ok', 'تم إنشاء مسار التوصيل بين المبنيين بنجاح');
    } else {
      showToast('err', 'تعذر إنشاء الربط — تأكد من اختيار جهازين مختلفين');
    }
  };

  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const filename = await exportCampusDiagramPdf({
        facility,
        subFacilities,
        sites,
        showCableLengths: layers.showCableLengths,
        viewMode: campusViewMode,
        expandAllCutaway,
      });
      showToast('ok', `تم تصدير مخطط الربط الهندسي (PDF): ${filename}`);
    } catch (err) {
      showToast('err', (err as Error).message || 'تعذر تصدير مخطط الربط');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    window.dispatchEvent(new CustomEvent('netplan:prepare-print'));
    window.print();
  };

  const handleCreateBuilding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBldName.trim()) return;
    addSubFacility(
      newBldName,
      newBldCode || `B${subFacilities.length + 1}`,
      newBldFloors,
      newBldStyle
    );
    setNewBldName('');
    setNewBldCode('');
    setNewBldFloors(2);
    setNewBldStyle('auto');
    setShowAddBuildingModal(false);
    setActiveLocalModal(null, 'campus:addBuilding');
    showToast('ok', 'تمت إضافة المبنى الجديد للموقع العام وربطه بقاعدة البيانات');
  };

  const allNodes = useMemo(() => layout.blocks.flatMap((b) => b.nodes), [layout.blocks]);
  const quickSrcNode = allNodes.find((n) => n.element.id === quickSrcId);
  const validQuickTargets = quickSrcNode
    ? allNodes.filter((n) => n.subFacilityId !== quickSrcNode.subFacilityId)
    : allNodes;

  const totalFiberMeters = layout.links
    .filter((l) => l.cableSpec.isFiber)
    .reduce((sum, l) => sum + l.totalMeters, 0);
  const totalCopperMeters = layout.links
    .filter((l) => !l.cableSpec.isFiber)
    .reduce((sum, l) => sum + l.totalMeters, 0);

  // Build site grid lines cleanly
  const gridVerticals = useMemo(() => {
    const arr: number[] = [];
    for (let x = -400; x <= CAMPUS_CANVAS_W + 600; x += 40) arr.push(x);
    return arr;
  }, []);
  const gridHorizontals = useMemo(() => {
    const arr: number[] = [];
    for (let y = -300; y <= CAMPUS_CANVAS_H + 500; y += 40) arr.push(y);
    return arr;
  }, []);

  return (
    <div dir="rtl" className="flex min-h-0 flex-1 flex-col bg-slate-100 text-black">
      {/* Sub-header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-white px-3 py-1.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => {
                setToolMode('select');
                setDrawSourceNode(null);
                setDrawWaypoints([]);
              }}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                toolMode === 'select'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-black hover:bg-slate-200'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              <span>تحديد وتحريك المباني</span>
            </button>

            {canDesign && (
              <button
                type="button"
                onClick={() => {
                  setToolMode('drawLink');
                  setSelectedLinkId(null);
                  setSelectedSubId(null);
                }}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  toolMode === 'drawLink'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-black hover:bg-amber-50'
                }`}
              >
                <Route className="h-3.5 w-3.5" />
                <span>رسم ربط بين مبنيين</span>
              </button>
            )}
          </div>

          {canDesign && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2 py-1 text-xs">
              <label className="font-bold text-slate-700">الكيبل:</label>
              <select
                aria-label="نوع التوصيل بين المباني"
                value={draftCableType}
                onChange={(e) => {
                  const nextType = e.target.value as CableType;
                  setDraftCableType(nextType);
                  if (nextType === 'FIBER_ADSS') {
                    setDraftExtMethod('aerial_messenger');
                  }
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {CABLE_CATEGORY_GROUPS.map((grp) => (
                  <optgroup key={grp.category} label={grp.label}>
                    {CABLE_TYPE_SPECS.filter((sp) => sp.category === grp.category).map(
                      (sp) => (
                        <option key={sp.type} value={sp.type}>
                          {sp.shortCode} — {sp.labelAr}
                        </option>
                      )
                    )}
                  </optgroup>
                ))}
              </select>

              <label className="font-bold text-slate-700">التمديد:</label>
              <select
                aria-label="طريقة التمديد بين المباني"
                value={draftExtMethod}
                onChange={(e) =>
                  setDraftExtMethod(e.target.value as CableExtensionMethod)
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
              >
                {CABLE_EXTENSION_SPECS.map((ext) => (
                  <option key={ext.method} value={ext.method}>
                    {ext.isOutdoor ? 'خارجي: ' : 'داخلي: '}
                    {ext.labelAr}
                  </option>
                ))}
              </select>

              <label className="font-bold text-slate-700">الخارجي (م):</label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={draftOutdoorMeters}
                onChange={(e) =>
                  setDraftOutdoorMeters(Math.max(0, Number(e.target.value) || 0))
                }
                className="font-mono-tech w-16 rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-center text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 2.5D Graphic Campus vs 2D Engineering Schematic Toggle */}
          <div className="flex items-center gap-0.5 rounded-xl border border-indigo-300 bg-indigo-50/70 p-0.5">
            <button
              type="button"
              onClick={() => setCampusViewMode('graphic25d')}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                campusViewMode === 'graphic25d'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-indigo-950 hover:bg-white'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>مباني 2.5D رسومية</span>
            </button>
            <button
              type="button"
              onClick={() => setCampusViewMode('schematic2d')}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                campusViewMode === 'schematic2d'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-slate-800 hover:bg-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>مخطط 2D</span>
            </button>
          </div>

          {campusViewMode === 'graphic25d' && (
            <button
              type="button"
              onClick={() => {
                setExpandAllCutaway((prev) => !prev);
                setCutawaySubIds(new Set());
              }}
              title="فتح أو إغلاق المقطع الداخلي لجميع المباني لعرض الأدوار والصاعد الرأسي"
              className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                expandAllCutaway
                  ? 'border-amber-500 bg-amber-100 text-amber-950 shadow-2xs'
                  : 'border-slate-300 bg-white text-black hover:bg-amber-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-amber-700" />
              <span>{expandAllCutaway ? 'إغلاق المقطع الداخلي' : 'المقطع الداخلي (Cutaway)'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => toggleLayer('showCableLengths')}
            title="إظهار أو إخفاء أطوال ومقاسات المسارات بين المباني"
            className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
              layers.showCableLengths
                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                : 'border-slate-300 bg-white text-black hover:bg-slate-100'
            }`}
          >
            <Cable className="h-3.5 w-3.5 text-emerald-700" />
            <span>{layers.showCableLengths ? 'إخفاء الأطوال والمقاسات' : 'إظهار الأطوال والمقاسات'}</span>
          </button>

          {canDesign && (
            <button
              type="button"
              onClick={() => {
                autoArrangeCampusBuildings();
                setTimeout(() => fitDiagramToViewport(), 40);
                showToast('ok', 'تم إعادة ترتيب مواقع المباني هندسياً');
              }}
              className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-sky-700" />
              <span>ترتيب تلقائي</span>
            </button>
          )}

          {canCreateFacility && (
            <button
              type="button"
              onClick={() => {
                setActiveLocalModal('campus:addBuilding');
                setShowAddBuildingModal(true);
              }}
              className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" />
              <span>إضافة مبنى جديد</span>
            </button>
          )}

          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportPdf()}
            className="flex items-center gap-1 rounded-xl bg-rose-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{isExporting ? 'جارٍ التصدير...' : 'تصدير PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-black hover:bg-sky-50 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-sky-700" />
            <span>طباعة المخطط</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Interactive Campus Canvas + Properties/Quick-Connect Sidebar */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Konva Campus Site Schematic Stage */}
        <div
          ref={containerRef}
          className="relative flex-1 overflow-hidden bg-slate-50"
        >
          {/* Helper Banner during Link Drawing */}
          {toolMode === 'drawLink' && (
            <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-400 bg-amber-50/95 px-4 py-2 text-xs font-bold text-amber-950 shadow-lg backdrop-blur">
              <GitBranch className="h-4 w-4 text-amber-700 shrink-0" />
              {!drawSourceNode ? (
                <span>
                  الخطوة 1: انقر على السويتش أو لوحة الألياف (ODF) أو الكابينة في
                  المبنى المصدر
                </span>
              ) : (
                <>
                  <span>
                    المصدر: <strong>{drawSourceNode.element.name}</strong> — انقر في
                    الساحة لإضافة منعطف/منهول ({drawWaypoints.length}) أو انقر على جهاز في
                    مبنى آخر للإتمام
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawSourceNode(null);
                      setDrawWaypoints([]);
                      setPointerCampusPos(null);
                    }}
                    className="rounded-lg border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    إلغاء المسار
                  </button>
                </>
              )}
            </div>
          )}

          <Stage
            ref={stageRef}
            width={stageSize.width}
            height={stageSize.height}
            scaleX={viewScale}
            scaleY={viewScale}
            x={stagePos.x}
            y={stagePos.y}
            draggable={toolMode === 'select'}
            onDragEnd={(e) => {
              if (e.target === stageRef.current) {
                setStagePos({ x: e.target.x(), y: e.target.y() });
              }
            }}
            onWheel={handleStageWheel}
            onMouseMove={handleStageMouseMove}
            onClick={handleStageBackgroundClick}
          >
            <Layer>
              {/* Background Canvas Hit Surface */}
              <Rect
                name="campus-bg"
                x={-800}
                y={-600}
                width={CAMPUS_CANVAS_W + 1800}
                height={CAMPUS_CANVAS_H + 1400}
                fill="#f8fafc"
              />

              {/* Engineering Site Plan Grid */}
              {gridVerticals.map((gx) => (
                <Line
                  key={`gv-${gx}`}
                  points={[gx, -300, gx, CAMPUS_CANVAS_H + 500]}
                  stroke={gx % 200 === 0 ? '#cbd5e1' : '#e2e8f0'}
                  strokeWidth={gx % 200 === 0 ? 1.1 : 0.7}
                  listening={false}
                />
              ))}
              {gridHorizontals.map((gy) => (
                <Line
                  key={`gh-${gy}`}
                  points={[-400, gy, CAMPUS_CANVAS_W + 600, gy]}
                  stroke={gy % 200 === 0 ? '#cbd5e1' : '#e2e8f0'}
                  strokeWidth={gy % 200 === 0 ? 1.1 : 0.7}
                  listening={false}
                />
              ))}

              {/* Cross-Building Links */}
              {layout.links.map((lnk) => {
                const flatPts = lnk.points.flatMap((p) => [p.x, p.y]);
                const isSelected = lnk.cable.id === selectedLinkId;
                const strokeColor = lnk.exceedsLimit
                  ? '#dc2626'
                  : lnk.routeColor;
                const mid = midpointOfPolyline(lnk.points);
                const pillText = `${lnk.cableSpec.shortCode} • ${lnk.extensionSpec.shortLabelAr} • ${formatDecimal(lnk.totalMeters, 1)}م`;
                const dash =
                  lnk.extensionSpec.method === 'aerial_messenger'
                    ? [12, 6]
                    : lnk.cableSpec.isFiber
                    ? [14, 4, 3, 4]
                    : undefined;

                return (
                  <Group key={lnk.cable.id}>
                    {/* Outer Trench/Conduit Sheath */}
                    {(lnk.extensionSpec.method === 'underground_duct' ||
                      lnk.extensionSpec.method === 'conduit_wall') && (
                      <Line
                        points={flatPts}
                        stroke={
                          lnk.extensionSpec.method === 'underground_duct'
                            ? '#f59e0b'
                            : '#94a3b8'
                        }
                        opacity={isSelected ? 0.45 : 0.28}
                        strokeWidth={isSelected ? 14 : 11}
                        lineCap="round"
                        lineJoin="round"
                        listening={false}
                      />
                    )}

                    {/* Selection halo */}
                    {isSelected && (
                      <Line
                        points={flatPts}
                        stroke="#0ea5e9"
                        opacity={0.35}
                        strokeWidth={9}
                        lineCap="round"
                        lineJoin="round"
                        listening={false}
                      />
                    )}

                    {/* Main Cable Polyline */}
                    <Line
                      points={flatPts}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 4.2 : 3.2}
                      hitStrokeWidth={18}
                      dash={dash}
                      lineCap="round"
                      lineJoin="round"
                      onClick={(e) => {
                        e.cancelBubble = true;
                        setSelectedLinkId(lnk.cable.id);
                        setSelectedSubId(null);
                      }}
                    />

                    {/* Endpoints */}
                    {[lnk.points[0], lnk.points[lnk.points.length - 1]].map(
                      (pt, idx) => (
                        <KonvaCircle
                          key={`${lnk.cable.id}-ep-${idx}`}
                          x={pt.x}
                          y={pt.y}
                          radius={isSelected ? 6 : 5}
                          fill={strokeColor}
                          stroke="#ffffff"
                          strokeWidth={1.6}
                          listening={false}
                        />
                      )
                    )}

                    {/* Intermediate Manhole / Pole Diamond Waypoints */}
                    {(lnk.cable.campusWaypoints ?? []).map((wp, wIdx) => (
                      <Rect
                        key={`${lnk.cable.id}-mh-${wIdx}`}
                        x={wp.x}
                        y={wp.y}
                        width={12}
                        height={12}
                        offsetX={6}
                        offsetY={6}
                        rotation={45}
                        fill={
                          lnk.extensionSpec.method === 'aerial_messenger'
                            ? '#ecfeff'
                            : '#fef3c7'
                        }
                        stroke={
                          lnk.extensionSpec.method === 'aerial_messenger'
                            ? '#0891b2'
                            : '#d97706'
                        }
                        strokeWidth={2}
                        draggable={isSelected && canDesign}
                        onDragEnd={(ev) => {
                          const nextX = snapCampusCoord(ev.target.x());
                          const nextY = snapCampusCoord(ev.target.y());
                          const nextWps = (lnk.cable.campusWaypoints ?? []).map(
                            (p, pIdx) =>
                              pIdx === wIdx ? { x: nextX, y: nextY } : p
                          );
                          updateCableMeta(lnk.cable.id, {
                            campusWaypoints: nextWps,
                          });
                        }}
                        onClick={(ev) => {
                          ev.cancelBubble = true;
                          setSelectedLinkId(lnk.cable.id);
                          setSelectedSubId(null);
                        }}
                      />
                    ))}

                    {/* Non-clipping CAD Pill Label */}
                    {layers.showCableLengths && (
                      <Label
                        x={mid.x}
                        y={mid.y}
                        onClick={(e) => {
                          e.cancelBubble = true;
                          setSelectedLinkId(lnk.cable.id);
                          setSelectedSubId(null);
                        }}
                      >
                        <Tag
                          fill={isSelected ? '#e0f2fe' : '#ffffff'}
                          stroke={lnk.exceedsLimit ? '#dc2626' : strokeColor}
                          strokeWidth={isSelected ? 2 : 1.4}
                          cornerRadius={6}
                          pointerDirection="none"
                          offsetX={0}
                          offsetY={0}
                        />
                        <Text
                          text={pillText}
                          fontFamily="Arial, Tahoma, sans-serif"
                          fontSize={11}
                          fontStyle="bold"
                          fill={lnk.exceedsLimit ? '#b91c1c' : '#0f172a'}
                          padding={5}
                          align="center"
                        />
                      </Label>
                    )}
                  </Group>
                );
              })}

              {/* Interactive Draft Polyline while Drawing a Link */}
              {toolMode === 'drawLink' && drawSourceNode && (
                <Group listening={false}>
                  <Line
                    points={[
                      drawSourceNode.slotX,
                      drawSourceNode.slotY,
                      ...drawWaypoints.flatMap((p) => [p.x, p.y]),
                      ...(pointerCampusPos
                        ? [pointerCampusPos.x, pointerCampusPos.y]
                        : []),
                    ]}
                    stroke={getCableTypeSpec(draftCableType).defaultColor}
                    strokeWidth={3}
                    dash={[8, 5]}
                    lineCap="round"
                  />
                  {drawWaypoints.map((wp, idx) => (
                    <Rect
                      key={`draft-wp-${idx}`}
                      x={wp.x}
                      y={wp.y}
                      width={11}
                      height={11}
                      offsetX={5.5}
                      offsetY={5.5}
                      rotation={45}
                      fill="#fef3c7"
                      stroke="#d97706"
                      strokeWidth={2}
                    />
                  ))}
                </Group>
              )}

              {/* Campus Buildings */}
              {layout.blocks.map((block) => {
                const isSelectedBld = block.subFacility.id === selectedSubId;

                if (campusViewMode === 'graphic25d') {
                  return (
                    <CampusBuilding25D
                      key={block.subFacility.id}
                      block={block}
                      isSelected={isSelectedBld}
                      canDesign={canDesign}
                      toolMode={toolMode}
                      drawSourceNode={drawSourceNode}
                      onSelectBuilding={(subId) => {
                        setSelectedSubId(subId);
                        setSelectedLinkId(null);
                      }}
                      onToggleCutaway={toggleBuildingCutaway}
                      onNodeClick={handleNodeClick}
                      onDragMove={(subId, rawX, rawY) => {
                        setDragOverrides((prev) => ({
                          ...prev,
                          [subId]: {
                            x: snapCampusCoord(rawX),
                            y: snapCampusCoord(rawY),
                          },
                        }));
                      }}
                      onDragEnd={(subId, rawX, rawY) => {
                        const nextX = snapCampusCoord(rawX);
                        const nextY = snapCampusCoord(rawY);
                        setDragOverrides((prev) => {
                          const copy = { ...prev };
                          delete copy[subId];
                          return copy;
                        });
                        updateSubFacilityCampusLayout(subId, {
                          campusX: nextX,
                          campusY: nextY,
                        });
                      }}
                    />
                  );
                }

                return (
                  <Group
                    key={block.subFacility.id}
                    x={block.x}
                    y={block.y}
                    draggable={toolMode === 'select' && canDesign}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      if (toolMode === 'select') {
                        setSelectedSubId(block.subFacility.id);
                        setSelectedLinkId(null);
                      }
                    }}
                    onDragMove={(e) => {
                      setDragOverrides((prev) => ({
                        ...prev,
                        [block.subFacility.id]: {
                          x: snapCampusCoord(e.target.x()),
                          y: snapCampusCoord(e.target.y()),
                        },
                      }));
                    }}
                    onDragEnd={(e) => {
                      const nextX = snapCampusCoord(e.target.x());
                      const nextY = snapCampusCoord(e.target.y());
                      setDragOverrides((prev) => {
                        const copy = { ...prev };
                        delete copy[block.subFacility.id];
                        return copy;
                      });
                      updateSubFacilityCampusLayout(block.subFacility.id, {
                        campusX: nextX,
                        campusY: nextY,
                      });
                    }}
                  >
                    {/* Building Footprint Card */}
                    <Rect
                      width={block.width}
                      height={block.height}
                      fill="#ffffff"
                      stroke={isSelectedBld ? '#0284c7' : '#0369a1'}
                      strokeWidth={isSelectedBld ? 3 : 2}
                      cornerRadius={10}
                      shadowColor="rgba(15,23,42,0.12)"
                      shadowBlur={10}
                      shadowOffsetY={3}
                    />

                    {/* Building Header Bar */}
                    <Rect
                      width={block.width}
                      height={42}
                      fill={isSelectedBld ? '#0284c7' : '#0369a1'}
                      cornerRadius={[10, 10, 0, 0]}
                    />
                    <Text
                      x={12}
                      y={12}
                      width={block.width - 78}
                      text={`${block.subFacility.name} [${block.subFacility.code}]`}
                      fontFamily="Arial, Tahoma, sans-serif"
                      fontSize={13}
                      fontStyle="bold"
                      fill="#ffffff"
                      align="right"
                      ellipsis
                    />
                    <Text
                      x={10}
                      y={14}
                      width={60}
                      text={`${block.floors.length} أدوار`}
                      fontFamily="Arial, Tahoma, sans-serif"
                      fontSize={11}
                      fontStyle="bold"
                      fill="#e0f2fe"
                      align="left"
                    />

                    {/* Sub-summary Strip */}
                    <Text
                      x={12}
                      y={48}
                      width={block.width - 24}
                      text={`${block.nodes.length} نقاط ربط رئيسية • ${block.totalDevicesEndpointsCount} نقاط/أجهزة`}
                      fontFamily="Arial, Tahoma, sans-serif"
                      fontSize={10}
                      fill="#475569"
                      align="right"
                    />

                    {/* Empty or Connectable Switch/Rack/ODF Slots */}
                    {block.nodes.length === 0 ? (
                      <Text
                        x={16}
                        y={block.height / 2 + 12}
                        width={block.width - 32}
                        text="أضف سويتش أو نقطة ألياف داخل هذا المبنى للربط"
                        fontFamily="Arial, Tahoma, sans-serif"
                        fontSize={11}
                        fill="#64748b"
                        align="center"
                      />
                    ) : (
                      block.nodes.map((node) => {
                        const localY = node.slotY - block.y - 14;
                        const chipW = block.width - 24;
                        const isDraftSrc =
                          drawSourceNode?.element.id === node.element.id;
                        const isValidTarget =
                          toolMode === 'drawLink' &&
                          drawSourceNode &&
                          drawSourceNode.subFacilityId !== node.subFacilityId;
                        const chipBg = isDraftSrc
                          ? '#fef08a'
                          : isValidTarget
                          ? '#dcfce7'
                          : node.element.type === 'rack'
                          ? '#f1f5f9'
                          : node.element.type === 'fiber'
                          ? '#fffbeb'
                          : '#e0f2fe';
                        const chipBorder = isDraftSrc
                          ? '#ca8a04'
                          : isValidTarget
                          ? '#16a34a'
                          : node.element.type === 'rack'
                          ? '#475569'
                          : node.element.type === 'fiber'
                          ? '#d97706'
                          : '#0284c7';

                        return (
                          <Group
                            key={node.element.id}
                            x={12}
                            y={localY}
                            onClick={(e) => {
                              e.cancelBubble = true;
                              handleNodeClick(node);
                            }}
                          >
                            <Rect
                              width={chipW}
                              height={28}
                              fill={chipBg}
                              stroke={chipBorder}
                              strokeWidth={isDraftSrc || isValidTarget ? 2.2 : 1.3}
                              cornerRadius={6}
                            />
                            <Text
                              x={82}
                              y={8}
                              width={chipW - 92}
                              text={node.element.name}
                              fontFamily="Arial, Tahoma, sans-serif"
                              fontSize={11}
                              fontStyle="bold"
                              fill="#0f172a"
                              align="right"
                              ellipsis
                            />
                            <Text
                              x={8}
                              y={8}
                              width={70}
                              text={node.floor.name}
                              fontFamily="Arial, Tahoma, sans-serif"
                              fontSize={10}
                              fontStyle="bold"
                              fill="#475569"
                              align="left"
                              ellipsis
                            />
                          </Group>
                        );
                      })
                    )}
                  </Group>
                );
              })}
            </Layer>
          </Stage>

          {/* Unified Non-Overlapping Bottom Overlay Stack (Toast above Legend + Zoom row) */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col gap-2">
            {notice && (
              <div className="flex justify-center">
                <div
                  className={`pointer-events-auto rounded-xl border px-4 py-2 text-xs font-bold shadow-lg ${
                    notice.kind === 'err'
                      ? 'border-rose-300 bg-rose-50 text-rose-900'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  }`}
                >
                  {notice.text}
                </div>
              </div>
            )}

            <div className="flex flex-wrap-reverse items-end justify-between gap-2">
              {/* Bottom-Right CAD Symbology Legend */}
              <div className="pointer-events-auto hidden sm:flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-md backdrop-blur">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-6 rounded bg-amber-400/50 border border-amber-600" />
                  <span>حفر أرضي / HDPE</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-teal-700" />
                  <span>معلّق هوائي (ADSS)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rotate-45 bg-amber-200 border border-amber-700" />
                  <span>منهول / منعطف (MH)</span>
                </span>
              </div>

              {/* Bottom-Left Zoom Controls */}
              <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-300 bg-white/95 p-1 text-xs shadow-md backdrop-blur">
                <button
                  type="button"
                  title="تكبير"
                  onClick={() => setViewScale((s) => Math.min(2.4, s * 1.15))}
                  className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomIn className="h-4 w-4 text-slate-800" />
                </button>
                <span className="font-mono-tech min-w-[44px] text-center text-[11px] font-bold">
                  {Math.round(viewScale * 100)}%
                </span>
                <button
                  type="button"
                  title="تصغير"
                  onClick={() => setViewScale((s) => Math.max(0.3, s / 1.15))}
                  className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomOut className="h-4 w-4 text-slate-800" />
                </button>
                <button
                  type="button"
                  title="ملاءمة المخطط للشاشة"
                  onClick={() => fitDiagramToViewport()}
                  className="flex items-center gap-1 rounded-lg border-r border-slate-200 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-50 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>ملاءمة</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Left Properties & Inter-Building Inspector Sidebar (last flex child in RTL) */}
        <aside className="w-80 shrink-0 overflow-y-auto border-r border-slate-300 bg-white p-3 text-xs">
          {/* Selected Inter-Building Link Inspector */}
          {selectedLink ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1.5 font-extrabold text-sky-900">
                  <Cable className="h-4 w-4 text-sky-700" />
                  <span>خصائص مسار الربط بين المباني</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLinkId(null)}
                  className="rounded p-1 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                <div>
                  <span className="text-[10px] font-bold text-slate-500">المبنى والجهاز المصدر:</span>
                  <div className="font-extrabold text-slate-900">
                    {selectedLink.sourceBuilding.subFacility.name} •{' '}
                    {selectedLink.sourceNode.element.name}
                  </div>
                  <div className="text-[10.5px] text-slate-600">
                    الدور: {selectedLink.sourceFloor.name}
                  </div>
                </div>
                <div className="h-px bg-slate-200" />
                <div>
                  <span className="text-[10px] font-bold text-slate-500">المبنى والجهاز الهدف:</span>
                  <div className="font-extrabold text-slate-900">
                    {selectedLink.targetBuilding.subFacility.name} •{' '}
                    {selectedLink.targetNode.element.name}
                  </div>
                  <div className="text-[10.5px] text-slate-600">
                    الدور: {selectedLink.targetFloor.name}
                  </div>
                </div>
              </div>

              {selectedLink.exceedsLimit && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-[11px] font-bold text-rose-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    تحذير: الطول الإجمالي ({formatDecimal(selectedLink.totalMeters, 1)}م)
                    يتجاوز الحد القياسي لـ {selectedLink.cableSpec.shortCode} (
                    {selectedLink.cableSpec.maxMeters}م). يُنصح باستخدام الألياف البصرية.
                  </span>
                </div>
              )}

              <div className="space-y-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    نوع الكيبل / الألياف البصرية
                  </label>
                  <select
                    disabled={!canDesign}
                    value={selectedLink.cableSpec.type}
                    onChange={(e) =>
                      updateCableMeta(selectedLink.cable.id, {
                        cableType: e.target.value as CableType,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black focus:border-sky-600 focus:outline-none"
                  >
                    {CABLE_CATEGORY_GROUPS.map((grp) => (
                      <optgroup key={grp.category} label={grp.label}>
                        {CABLE_TYPE_SPECS.filter(
                          (sp) => sp.category === grp.category
                        ).map((sp) => (
                          <option key={sp.type} value={sp.type}>
                            {sp.labelAr}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    طريقة التمديد الإنشائي
                  </label>
                  <select
                    disabled={!canDesign}
                    value={selectedLink.extensionSpec.method}
                    onChange={(e) =>
                      updateCableMeta(selectedLink.cable.id, {
                        extensionMethod: e.target.value as CableExtensionMethod,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black focus:border-sky-600 focus:outline-none"
                  >
                    {CABLE_EXTENSION_SPECS.map((ext) => (
                      <option key={ext.method} value={ext.method}>
                        {ext.labelAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    المسافة الخارجية بين المبنيين (متر)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!canDesign}
                    value={editLinkMeters}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setEditLinkMeters(raw);
                      const num = parseLocaleNumber(raw);
                      if (num !== null && num >= 0) {
                        updateCableMeta(selectedLink.cable.id, {
                          interBuildingMeters: num,
                        });
                      }
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2 text-[11px]">
                  <div>أفقي داخلي: {formatDecimal(selectedLink.horizontalMeters, 1)} م</div>
                  <div>رأسي أدوار: {formatDecimal(selectedLink.verticalMeters, 1)} م</div>
                  <div>خارجي: {formatDecimal(selectedLink.interBuildingMeters, 1)} م</div>
                  <div className="font-extrabold text-sky-900">
                    الإجمالي (+15%): {formatDecimal(selectedLink.totalMeters, 1)} م
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    لون المسار في المخطط
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CABLE_COLOR_SWATCHES.map((clr) => (
                      <button
                        key={clr}
                        type="button"
                        disabled={!canDesign}
                        onClick={() =>
                          updateCableMeta(selectedLink.cable.id, { color: clr })
                        }
                        className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                          selectedLink.routeColor === clr
                            ? 'border-black scale-110'
                            : 'border-white shadow-xs'
                        }`}
                        style={{ backgroundColor: clr }}
                      />
                    ))}
                  </div>
                </div>

                {canDesign && (selectedLink.cable.campusWaypoints?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateCableMeta(selectedLink.cable.id, {
                        campusWaypoints: [],
                      })
                    }
                    className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    مسح المنعطفات / المناهيل ({selectedLink.cable.campusWaypoints?.length})
                  </button>
                )}

                {canDesign && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteCable(selectedLink.cable.id);
                      setSelectedLinkId(null);
                      showToast('ok', 'تم حذف مسار الربط بين المبنيين');
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>حذف مسار الربط</span>
                  </button>
                )}
              </div>
            </div>
          ) : selectedBlock ? (
            /* Selected Building Inspector */
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1.5 font-extrabold text-sky-900">
                  <Building2 className="h-4 w-4 text-sky-700" />
                  <span>بيانات المبنى / الموقع</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSubId(null)}
                  className="rounded p-1 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">اسم المبنى</label>
                  <input
                    type="text"
                    disabled={!canDesign}
                    value={editBldName}
                    onChange={(e) => setEditBldName(e.target.value)}
                    onBlur={() => {
                      if (editBldName.trim() && editBldName !== selectedBlock.subFacility.name) {
                        updateSubFacilityCampusLayout(selectedBlock.subFacility.id, {
                          name: editBldName.trim(),
                        });
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">رمز المبنى (Code)</label>
                  <input
                    type="text"
                    disabled={!canDesign}
                    value={editBldCode}
                    onChange={(e) => setEditBldCode(e.target.value)}
                    onBlur={() => {
                      if (editBldCode.trim() && editBldCode !== selectedBlock.subFacility.code) {
                        updateSubFacilityCampusLayout(selectedBlock.subFacility.id, {
                          code: editBldCode.trim().toUpperCase(),
                        });
                      }
                    }}
                    className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold uppercase text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    نمط المبنى الرسومي (2.5D Isometric)
                  </label>
                  <select
                    disabled={!canDesign}
                    value={selectedBlock.subFacility.buildingGraphicStyle ?? 'auto'}
                    onChange={(e) => {
                      const nextStyle = e.target.value as BuildingGraphicStyle;
                      updateSubFacilityCampusLayout(selectedBlock.subFacility.id, {
                        buildingGraphicStyle: nextStyle,
                      });
                    }}
                    className="w-full rounded-lg border border-indigo-300 bg-indigo-50/40 px-2.5 py-1.5 font-bold text-black focus:border-indigo-600 focus:outline-none"
                  >
                    {BUILDING_GRAPHIC_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labelAr}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-slate-600">
                    <span>النمط الفعلي: {selectedBlock.preset.shortLabelAr}</span>
                    {campusViewMode === 'graphic25d' && (
                      <button
                        type="button"
                        onClick={() => toggleBuildingCutaway(selectedBlock.subFacility.id)}
                        className="font-bold text-amber-800 hover:underline cursor-pointer"
                      >
                        {selectedBlock.isCutaway ? 'إغلاق المقطع الداخلي' : 'فتح المقطع الداخلي'}
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">ملاحظات هندسية</label>
                  <textarea
                    rows={2}
                    disabled={!canDesign}
                    value={editBldNotes}
                    onChange={(e) => setEditBldNotes(e.target.value)}
                    onBlur={() => {
                      if (editBldNotes !== (selectedBlock.subFacility.notes ?? '')) {
                        updateSubFacilityCampusLayout(selectedBlock.subFacility.id, {
                          notes: editBldNotes,
                        });
                      }
                    }}
                    placeholder="ملاحظات البنية التحتية، غرفة الدخول (ER)..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    switchSubFacility(selectedBlock.subFacility.id);
                    setFloorplanViewMode('iso25d');
                    setActivePage('canvas');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-3 py-2 font-bold text-white hover:bg-indigo-800 cursor-pointer"
                >
                  <Box className="h-4 w-4" />
                  <span>تحويل وعرض المبنى بالأيزومتري (2.5D)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    switchSubFacility(selectedBlock.subFacility.id);
                    setFloorplanViewMode('2d');
                    setActivePage('canvas');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-3 py-2 font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>فتح المخطط الداخلي للمبنى (2D)</span>
                </button>
              </div>

              <div>
                <div className="mb-1.5 font-bold text-slate-700">
                  أدوار المبنى ({selectedBlock.floors.length})
                </div>
                <div className="space-y-1">
                  {selectedBlock.floors.map((fl) => (
                    <button
                      key={fl.id}
                      type="button"
                      onClick={() => {
                        switchSite(fl.id);
                        setActivePage('canvas');
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right font-bold hover:border-sky-400 hover:bg-sky-50 cursor-pointer"
                    >
                      <span>{fl.name}</span>
                      <span className="font-mono-tech text-[10px] text-slate-600">
                        {fl.elements.length} عنصر
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* Default Overview + Quick Link Builder */
            <div className="space-y-3">
              <div className="border-b border-slate-200 pb-2 font-extrabold text-sky-900">
                ملخص الربط الهندسي بين المباني
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-center">
                  <div className="text-[10px] font-bold text-slate-600">المباني</div>
                  <div className="font-mono-tech text-base font-extrabold text-black">
                    {layout.blocks.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-center">
                  <div className="text-[10px] font-bold text-slate-600">مسارات الربط</div>
                  <div className="font-mono-tech text-base font-extrabold text-sky-800">
                    {layout.links.length}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2 text-center">
                  <div className="text-[10px] font-bold text-amber-900">ألياف بصرية</div>
                  <div className="font-mono-tech text-sm font-extrabold text-amber-950">
                    {formatDecimal(totalFiberMeters, 1)} م
                  </div>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2 text-center">
                  <div className="text-[10px] font-bold text-sky-900">كيابل نحاسية</div>
                  <div className="font-mono-tech text-sm font-extrabold text-sky-950">
                    {formatDecimal(totalCopperMeters, 1)} م
                  </div>
                </div>
              </div>

              {canDesign && (
                <form
                  onSubmit={handleQuickCreateLink}
                  className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-2.5"
                >
                  <div className="flex items-center gap-1.5 font-extrabold text-sky-900">
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>ربط سريع بين مبنيين</span>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[11px] font-bold text-slate-700">
                      السويتش / ODF المصدر
                    </label>
                    <select
                      value={quickSrcId}
                      onChange={(e) => {
                        setQuickSrcId(e.target.value);
                        setQuickDstId('');
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                    >
                      <option value="">-- اختر الجهاز المصدر --</option>
                      {layout.blocks.map((b) =>
                        b.nodes.length > 0 ? (
                          <optgroup key={b.subFacility.id} label={b.subFacility.name}>
                            {b.nodes.map((n) => (
                              <option key={n.element.id} value={n.element.id}>
                                {n.element.name} ({n.floor.name})
                              </option>
                            ))}
                          </optgroup>
                        ) : null
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[11px] font-bold text-slate-700">
                      السويتش / ODF الهدف (في مبنى آخر)
                    </label>
                    <select
                      value={quickDstId}
                      onChange={(e) => setQuickDstId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                    >
                      <option value="">-- اختر الجهاز الهدف --</option>
                      {validQuickTargets.map((n) => {
                        const bName =
                          layout.blocks.find(
                            (b) => b.subFacility.id === n.subFacilityId
                          )?.subFacility.name ?? '';
                        return (
                          <option key={n.element.id} value={n.element.id}>
                            {bName}: {n.element.name} ({n.floor.name})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[11px] font-bold text-slate-700">
                      المسافة الخارجية (متر)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={quickMetersStr}
                      onChange={(e) => setQuickMetersStr(e.target.value)}
                      className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-black"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!quickSrcId || !quickDstId}
                    className="w-full rounded-lg bg-sky-700 px-3 py-1.5 font-bold text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                  >
                    إنشاء مسار الربط
                  </button>
                </form>
              )}

              <div>
                <div className="mb-1.5 font-bold text-slate-700">
                  المسارات المرسومة ({layout.links.length})
                </div>
                {layout.links.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-3 text-center text-[11px] text-slate-500">
                    لا توجد مسارات ربط بين المباني بعد. اختر أداة &quot;رسم ربط بين
                    مبنيين&quot; أو استخدم النموذج أعلاه.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {layout.links.map((lnk) => (
                      <button
                        key={lnk.cable.id}
                        type="button"
                        onClick={() => setSelectedLinkId(lnk.cable.id)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-right hover:border-sky-400 hover:bg-sky-50 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-extrabold text-slate-900">
                            {lnk.sourceBuilding.subFacility.code} ⟵{' '}
                            {lnk.targetBuilding.subFacility.code}
                          </span>
                          <span
                            className="font-mono-tech rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                            style={{ backgroundColor: lnk.routeColor }}
                          >
                            {formatDecimal(lnk.totalMeters, 1)}م
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] font-semibold text-slate-600">
                          {lnk.cableSpec.shortCode} • {lnk.extensionSpec.shortLabelAr}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Add Building Modal */}
      {showAddBuildingModal && activeLocalModalId === 'campus:addBuilding' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateBuilding}
            className="w-full max-w-sm rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="text-sm font-extrabold text-sky-900">
                إضافة مبنى / موقع جديد للكيان
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddBuildingModal(false);
                  setActiveLocalModal(null, 'campus:addBuilding');
                }}
                className="rounded p-1 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block font-bold">اسم المبنى / الموقع</label>
              <input
                type="text"
                required
                value={newBldName}
                onChange={(e) => setNewBldName(e.target.value)}
                placeholder="مثال: المبنى الإداري أو المستودع الشمالي"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-bold">الرمز (Code)</label>
                <input
                  type="text"
                  value={newBldCode}
                  onChange={(e) => setNewBldCode(e.target.value)}
                  placeholder={`B${subFacilities.length + 1}`}
                  className="font-mono-tech w-full rounded-lg border border-slate-300 px-3 py-1.5 font-bold uppercase"
                />
              </div>
                <div>
                  <label className="mb-1 block font-bold">عدد الأدوار</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={newBldFloors}
                    onChange={(e) =>
                      setNewBldFloors(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="font-mono-tech w-full rounded-lg border border-slate-300 px-3 py-1.5 font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold">نمط المبنى الرسومي (2.5D)</label>
                <select
                  value={newBldStyle}
                  onChange={(e) => setNewBldStyle(e.target.value as BuildingGraphicStyle)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-black"
                >
                  {BUILDING_GRAPHIC_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddBuildingModal(false);
                  setActiveLocalModal(null, 'campus:addBuilding');
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-bold hover:bg-slate-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-1.5 font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                إضافة المبنى
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
