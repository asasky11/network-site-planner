import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Circle as KonvaCircle,
  Group,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
} from 'react-konva';
import {
  ArrowUpDown,
  Box,
  Building2,
  CheckCircle2,
  DoorOpen,
  ExternalLink,
  Grid2X2,
  Layers,
  Map as MapIcon,
  Maximize2,
  MousePointer2,
  PenTool,
  Plus,
  RotateCcw,
  Snowflake,
  Square,
  Trash2,
  Wifi,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DEFAULT_CANVAS_FONT } from '../data/deviceCatalog';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import { isStairSymbolType } from '../utils/staircase';
import {
  BuildingAngledFacadeConfig,
  BuildingFacadeShape,
  BuildingFootprint,
  BuildingGraphicStyle,
  BuildingSymbol,
  Point,
} from '../types/network';
import { BUILDING_GRAPHIC_STYLE_OPTIONS } from '../utils/campusLayout';
import { formatDecimal } from '../utils/numberFormat';
import {
  buildAngledFacadeOutlinePoints,
  extractAngledFacadeSegments,
} from '../utils/angledFacade';
import { computePolygonEdgeInwardRotationDeg } from '../utils/wallSnap';
import { renderBuildingSymbolVector } from './BuildingSymbolVector';

const SHEET_W = 1200;
const SHEET_H = 760;
const DESIGNER_PPM = 25;

type DesignerTool =
  | 'select'
  | 'drawRect'
  | 'drawPolygon'
  | 'door_double'
  | 'door_single'
  | 'window'
  | 'elevator'
  | 'hvac_unit'
  | 'fiberEntry';

interface DraftExteriorSymbol extends Omit<BuildingSymbol, 'id'> {
  localId: string;
}

type ExteriorPresetKind =
  | 'rect'
  | 'angled_corner'
  | 'angled_double'
  | 'angled_slanted'
  | 'angled_bay'
  | 'l_shape'
  | 'u_shape'
  | 'square';

function makePresetFootprint(kind: ExteriorPresetKind): BuildingFootprint {
  if (
    kind === 'angled_corner' ||
    kind === 'angled_double' ||
    kind === 'angled_slanted' ||
    kind === 'angled_bay'
  ) {
    const w = 750; // 30m
    const h = 450; // 18m
    const shape: BuildingFacadeShape =
      kind === 'angled_corner'
        ? 'corner_chamfer'
        : kind === 'angled_double'
        ? 'double_chamfer'
        : kind === 'angled_slanted'
        ? 'slanted_facade'
        : 'angled_bay';
    const angledFacade: BuildingAngledFacadeConfig = {
      shape,
      facadeSide: 'front',
      corner: 'right',
      cutWidthMeters: shape === 'double_chamfer' ? 5 : 6,
      cutDepthMeters: shape === 'angled_bay' ? 4.5 : 6,
      bayDirection: 'outward',
    };
    const outlinePoints = buildAngledFacadeOutlinePoints(w, h, DESIGNER_PPM, angledFacade);
    return {
      x: Math.round((SHEET_W - w) / 2 / 10) * 10,
      y: Math.round((SHEET_H - h) / 2 / 10) * 10,
      width: w,
      height: h,
      name:
        kind === 'angled_corner'
          ? 'مسطح مبنى بواجهة مشطوفة بزاوية'
          : kind === 'angled_double'
          ? 'مسطح مبنى بواجهة مشطوفة مزدوجة'
          : kind === 'angled_slanted'
          ? 'مسطح مبنى بواجهة مائلة بزاوية'
          : 'مسطح مبنى بواجهة زاوية بارزة',
      angledFacade,
      outlinePoints,
    };
  }
  if (kind === 'square') {
    const w = 550; // 22m
    const h = 550; // 22m
    return {
      x: Math.round((SHEET_W - w) / 2 / 10) * 10,
      y: Math.round((SHEET_H - h) / 2 / 10) * 10,
      width: w,
      height: h,
      name: 'مسطح برج مربع',
    };
  }
  if (kind === 'l_shape') {
    const w = 750; // 30m
    const h = 500; // 20m
    return {
      x: Math.round((SHEET_W - w) / 2 / 10) * 10,
      y: Math.round((SHEET_H - h) / 2 / 10) * 10,
      width: w,
      height: h,
      name: 'مسطح مبنى حرف L',
      outlinePoints: [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: 220 },
        { x: 320, y: 220 },
        { x: 320, y: h },
        { x: 0, y: h },
      ],
    };
  }
  if (kind === 'u_shape') {
    const w = 800; // 32m
    const h = 500; // 20m
    return {
      x: Math.round((SHEET_W - w) / 2 / 10) * 10,
      y: Math.round((SHEET_H - h) / 2 / 10) * 10,
      width: w,
      height: h,
      name: 'مسطح مبنى حرف U',
      outlinePoints: [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: w - 220, y: h },
        { x: w - 220, y: 220 },
        { x: 220, y: 220 },
        { x: 220, y: h },
        { x: 0, y: h },
      ],
    };
  }
  const w = 750; // 30m
  const h = 450; // 18m
  return {
    x: Math.round((SHEET_W - w) / 2 / 10) * 10,
    y: Math.round((SHEET_H - h) / 2 / 10) * 10,
    width: w,
    height: h,
    name: 'مسطح مبنى قياسي',
  };
}

function getFootprintWorldVertices(fp: BuildingFootprint): Point[] {
  if (fp.outlinePoints && fp.outlinePoints.length >= 3) {
    return fp.outlinePoints.map((pt) => ({ x: fp.x + pt.x, y: fp.y + pt.y }));
  }
  return [
    { x: fp.x, y: fp.y },
    { x: fp.x + fp.width, y: fp.y },
    { x: fp.x + fp.width, y: fp.y + fp.height },
    { x: fp.x, y: fp.y + fp.height },
  ];
}

function computePolygonAreaM2(verts: Point[], ppm: number): number {
  if (verts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2 / (ppm * ppm);
}

function snapPointToPerimeter(pt: Point, verts: Point[]): { x: number; y: number; angleDeg: number } {
  let bestDist = Infinity;
  let bestX = pt.x;
  let bestY = pt.y;
  let bestAngle = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) continue;
    const t = Math.max(0.06, Math.min(0.94, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const d = Math.hypot(pt.x - px, pt.y - py);
    if (d < bestDist) {
      bestDist = d;
      bestX = Math.round(px);
      bestY = Math.round(py);
      bestAngle = computePolygonEdgeInwardRotationDeg(a, b, verts, false).rotationDeg;
    }
  }
  return { x: bestX, y: bestY, angleDeg: bestAngle };
}

export const ExteriorBuildingDesignerPage: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const publishExteriorBuildingPlan = usePlannerStore((s) => s.publishExteriorBuildingPlan);
  const enterBuildingInteriorPlan = usePlannerStore((s) => s.enterBuildingInteriorPlan);
  const deleteSubFacility = usePlannerStore((s) => s.deleteSubFacility);
  const setActivePage = usePlannerStore((s) => s.setActivePage);

  const canDesign = !currentUser || userHasPermission(currentUser, 'workspace:design');

  const [tool, setTool] = useState<DesignerTool>('select');
  const [buildingName, setBuildingName] = useState(() => `مبنى ${subFacilities.length + 1}`);
  const [buildingCode, setBuildingCode] = useState(() => `B${subFacilities.length + 1}`);
  const [floorsCount, setFloorsCount] = useState<number>(2);
  const [graphicStyle, setGraphicStyle] = useState<BuildingGraphicStyle>('auto');
  const [buildingNotes, setBuildingNotes] = useState('');

  const [footprint, setFootprint] = useState<BuildingFootprint>(() => makePresetFootprint('rect'));
  const [symbols, setSymbols] = useState<DraftExteriorSymbol[]>(() => {
    const initialFp = makePresetFootprint('rect');
    return [
      {
        localId: 'init-door-main',
        symbolType: 'door_double',
        name: 'المدخل الرئيسي',
        x: Math.round(initialFp.x + initialFp.width / 2),
        y: initialFp.y + initialFp.height,
        width: 48,
        height: 22,
        rotationDeg: 0,
      },
      {
        localId: 'init-win-1',
        symbolType: 'window',
        name: 'نافذة واجهة 1',
        x: Math.round(initialFp.x + initialFp.width * 0.25),
        y: initialFp.y + initialFp.height,
        width: 42,
        height: 12,
        rotationDeg: 0,
      },
      {
        localId: 'init-win-2',
        symbolType: 'window',
        name: 'نافذة واجهة 2',
        x: Math.round(initialFp.x + initialFp.width * 0.75),
        y: initialFp.y + initialFp.height,
        width: 42,
        height: 12,
        rotationDeg: 0,
      },
    ];
  });
  const [fiberEntryPt, setFiberEntryPt] = useState<Point | null>(() => {
    const initialFp = makePresetFootprint('rect');
    return { x: initialFp.x + 48, y: initialFp.y + 48 };
  });

  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  const [rectDraftStart, setRectDraftStart] = useState<Point | null>(null);
  const [rectDraftCurr, setRectDraftCurr] = useState<Point | null>(null);
  const [polyDraftPts, setPolyDraftPts] = useState<Point[]>([]);
  const [pointerWorld, setPointerWorld] = useState<Point | null>(null);

  const [lastPublishedSubId, setLastPublishedSubId] = useState<string | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [draftDirty, setDraftDirty] = useState<boolean>(true);
  const [toast, setToast] = useState<string | null>(null);

  // Viewport zoom & pan
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [stageSize, setStageSize] = useState({ width: 900, height: 640 });
  const [viewScale, setViewScale] = useState(0.88);
  const [stagePos, setStagePos] = useState({ x: 30, y: 20 });

  const fitSheet = useCallback(
    (w?: number, h?: number) => {
      const bw = w ?? stageSize.width;
      const bh = h ?? stageSize.height;
      const sx = (bw - 44) / SHEET_W;
      const sy = (bh - 44) / SHEET_H;
      const sc = Math.max(0.38, Math.min(1.35, Math.min(sx, sy)));
      setViewScale(sc);
      setStagePos({
        x: Math.round((bw - SHEET_W * sc) / 2),
        y: Math.round((bh - SHEET_H * sc) / 2),
      });
    },
    [stageSize.height, stageSize.width]
  );

  const prevSizeRef = useRef({ width: 0, height: 0 });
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
          Math.abs(prevSizeRef.current.width - w) > 2 ||
          Math.abs(prevSizeRef.current.height - h) > 2
        ) {
          prevSizeRef.current = { width: w, height: h };
          fitSheet(w, h);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitSheet]);

  const worldVerts = useMemo(() => getFootprintWorldVertices(footprint), [footprint]);
  const areaM2 = useMemo(() => computePolygonAreaM2(worldVerts, DESIGNER_PPM), [worldVerts]);
  const widthM = Math.round((footprint.width / DESIGNER_PPM) * 10) / 10;
  const depthM = Math.round((footprint.height / DESIGNER_PPM) * 10) / 10;

  const snap10 = (v: number) => Math.round(v / 10) * 10;

  const getWorldPos = (e: Konva.KonvaEventObject<MouseEvent>): Point | null => {
    const st = e.target.getStage();
    const pos = st?.getPointerPosition();
    if (!st || !pos) return null;
    return {
      x: Math.max(30, Math.min(SHEET_W - 30, snap10((pos.x - st.x()) / (st.scaleX() || 1)))),
      y: Math.max(30, Math.min(SHEET_H - 30, snap10((pos.y - st.y()) / (st.scaleY() || 1)))),
    };
  };

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const applyPreset = (kind: ExteriorPresetKind) => {
    const fp = makePresetFootprint(kind);
    setFootprint(fp);
    setPolyDraftPts([]);
    const angledSegs = extractAngledFacadeSegments(
      fp.outlinePoints,
      DESIGNER_PPM,
      fp.angledFacade?.facadeSide
    );
    const primaryAngledSeg = angledSegs[0];
    const fpWorldVerts = getFootprintWorldVertices(fp);
    const doorX = primaryAngledSeg
      ? Math.round(fp.x + primaryAngledSeg.mid.x)
      : Math.round(fp.x + fp.width * 0.25);
    const doorY = primaryAngledSeg
      ? Math.round(fp.y + primaryAngledSeg.mid.y)
      : fp.y + fp.height;
    const doorRotDeg = primaryAngledSeg
      ? computePolygonEdgeInwardRotationDeg(
          { x: fp.x + primaryAngledSeg.a.x, y: fp.y + primaryAngledSeg.a.y },
          { x: fp.x + primaryAngledSeg.b.x, y: fp.y + primaryAngledSeg.b.y },
          fpWorldVerts,
          false
        ).rotationDeg
      : 0;
    const winSnap = snapPointToPerimeter(
      { x: Math.round(fp.x + fp.width * 0.5), y: fp.y },
      fpWorldVerts
    );
    setSymbols([
      {
        localId: `door-${Date.now()}`,
        symbolType: 'door_double',
        name: primaryAngledSeg ? 'مدخل الواجهة المائلة' : 'المدخل الرئيسي',
        x: doorX,
        y: doorY,
        width: 48,
        height: 22,
        rotationDeg: doorRotDeg,
      },
      {
        localId: `win-${Date.now() + 1}`,
        symbolType: 'window',
        name: 'نافذة واجهة 1',
        x: winSnap.x,
        y: winSnap.y,
        width: 42,
        height: 12,
        rotationDeg: winSnap.angleDeg,
      },
    ]);
    setFiberEntryPt({ x: fp.x + 48, y: fp.y + 48 });
    setSelectedSymbolId(null);
    setDraftDirty(true);
    setTool('select');
  };

  const commitPolygonDraft = (pts: Point[]) => {
    if (pts.length < 3) return;
    const minX = Math.min(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxX = Math.max(...pts.map((p) => p.x));
    const maxY = Math.max(...pts.map((p) => p.y));
    const w = Math.max(100, maxX - minX);
    const h = Math.max(80, maxY - minY);
    const rel = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));
    setFootprint({
      x: minX,
      y: minY,
      width: w,
      height: h,
      name: `مسطح ${buildingName || 'المبنى الجديد'}`,
      outlinePoints: rel,
    });
    setSymbols((prev) =>
      prev.map((s) => {
        if (
          s.symbolType === 'door_double' ||
          s.symbolType === 'door_single' ||
          s.symbolType === 'window'
        ) {
          const snapped = snapPointToPerimeter({ x: s.x, y: s.y }, pts);
          return { ...s, x: snapped.x, y: snapped.y, rotationDeg: snapped.angleDeg };
        }
        return s;
      })
    );
    setPolyDraftPts([]);
    setDraftDirty(true);
    setTool('select');
    showNotice('تم اعتماد شكل المضلع الخارجي للمبنى');
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!canDesign) return;
    const pt = getWorldPos(e);
    if (!pt) return;

    if (tool === 'drawRect') {
      setRectDraftStart(pt);
      setRectDraftCurr(pt);
      return;
    }

    if (tool === 'drawPolygon') {
      if (polyDraftPts.length >= 3) {
        const first = polyDraftPts[0];
        if (Math.hypot(pt.x - first.x, pt.y - first.y) <= 18) {
          commitPolygonDraft(polyDraftPts);
          return;
        }
      }
      setPolyDraftPts((prev) => [...prev, pt]);
      return;
    }

    if (tool === 'fiberEntry') {
      setFiberEntryPt(pt);
      setDraftDirty(true);
      showNotice('تم تحديد نقطة دخول الألياف الرئيسية (ER / ODF) للمبنى');
      return;
    }

    if (
      tool === 'door_double' ||
      tool === 'door_single' ||
      tool === 'window' ||
      tool === 'elevator' ||
      tool === 'hvac_unit'
    ) {
      const isPerimeterItem = tool === 'door_double' || tool === 'door_single' || tool === 'window';
      const snapped = isPerimeterItem
        ? snapPointToPerimeter(pt, worldVerts)
        : { x: pt.x, y: pt.y, angleDeg: 0 };
      const labelMap: Record<string, string> = {
        door_double: 'مدخل رئيسي',
        door_single: 'مخرج فرعي',
        window: 'نافذة واجهة',
        elevator: 'مصعد / بيت درج',
        hvac_unit: 'تكييف سطح HVAC',
      };
      const sizeMap: Record<string, { w: number; h: number }> = {
        door_double: { w: 48, h: 22 },
        door_single: { w: 34, h: 18 },
        window: { w: 42, h: 12 },
        elevator: { w: 46, h: 46 },
        hvac_unit: { w: 48, h: 34 },
      };
      const id = `extsym-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const count = symbols.filter((s) => s.symbolType === tool).length + 1;
      setSymbols((prev) => [
        ...prev,
        {
          localId: id,
          symbolType: tool,
          name: `${labelMap[tool]} ${count}`,
          x: snapped.x,
          y: snapped.y,
          width: sizeMap[tool].w,
          height: sizeMap[tool].h,
          rotationDeg: snapped.angleDeg,
        },
      ]);
      setSelectedSymbolId(id);
      setDraftDirty(true);
      return;
    }

    if (e.target === e.target.getStage() || e.target.name() === 'ext-sheet-bg') {
      setSelectedSymbolId(null);
    }
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const pt = getWorldPos(e);
    if (!pt) return;
    setPointerWorld(pt);
    if (tool === 'drawRect' && rectDraftStart) {
      setRectDraftCurr(pt);
    }
  };

  const handleStageMouseUp = () => {
    if (tool === 'drawRect' && rectDraftStart && rectDraftCurr) {
      const x = Math.min(rectDraftStart.x, rectDraftCurr.x);
      const y = Math.min(rectDraftStart.y, rectDraftCurr.y);
      const w = Math.max(150, Math.abs(rectDraftCurr.x - rectDraftStart.x));
      const h = Math.max(125, Math.abs(rectDraftCurr.y - rectDraftStart.y));
      setFootprint({
        x,
        y,
        width: w,
        height: h,
        name: `مسطح ${buildingName || 'المبنى الجديد'}`,
      });
      setRectDraftStart(null);
      setRectDraftCurr(null);
      setDraftDirty(true);
      setTool('select');
      showNotice(
        `تم رسم المسطح الخارجي (${Math.round((w / DESIGNER_PPM) * 10) / 10}×${
          Math.round((h / DESIGNER_PPM) * 10) / 10
        }م)`
      );
    }
  };

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const st = stageRef.current;
    const pointer = st?.getPointerPosition();
    if (!st || !pointer) return;
    const oldScale = viewScale;
    const nextScale = Math.max(0.35, Math.min(2.4, oldScale * (e.evt.deltaY > 0 ? 0.92 : 1.09)));
    const worldPt = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };
    setViewScale(nextScale);
    setStagePos({
      x: pointer.x - worldPt.x * nextScale,
      y: pointer.y - worldPt.y * nextScale,
    });
  };

  const handlePublish = (destination: 'stay' | 'entityMap' | 'iso25d' | 'canvas2d') => {
    if (!canDesign) return;
    const cleanName = buildingName.trim() || `مبنى ${subFacilities.length + 1}`;
    const cleanCode = (buildingCode.trim() || `B${subFacilities.length + 1}`).toUpperCase();
    const newId = publishExteriorBuildingPlan({
      name: cleanName,
      code: cleanCode,
      floorsCount,
      buildingGraphicStyle: graphicStyle,
      notes: buildingNotes,
      footprint: {
        ...footprint,
        name: `مسطح ${cleanName}`,
      },
      pixelsPerMeter: DESIGNER_PPM,
      exteriorSymbols: symbols.map(({ localId: _lid, ...rest }) => rest),
      includeFiberEntryPoint: fiberEntryPt,
      destination,
    });
    setLastPublishedSubId(newId);
    setDraftDirty(false);
    const nextNum = subFacilities.length + 2;
    setBuildingName(`مبنى ${nextNum}`);
    setBuildingCode(`B${nextNum}`);
    showNotice(
      `تمت إضافة "${cleanName}" بنجاح إلى الخريطة التفاعلية ومخطط 2.5D والمخطط الداخلي`
    );
  };

  const handleEnterBuildingInterior = () => {
    if (!draftDirty && lastPublishedSubId) {
      enterBuildingInteriorPlan(lastPublishedSubId, '2d');
      return;
    }
    if (!canDesign) {
      if (lastPublishedSubId) {
        enterBuildingInteriorPlan(lastPublishedSubId, '2d');
      }
      return;
    }
    handlePublish('canvas2d');
  };

  const doorsCount = symbols.filter(
    (s) => s.symbolType === 'door_double' || s.symbolType === 'door_single'
  ).length;
  const windowsCount = symbols.filter((s) => s.symbolType === 'window').length;
  const hvacCount = symbols.filter((s) => s.symbolType === 'hvac_unit').length;
  const elevCount = symbols.filter(
    (s) =>
      s.symbolType === 'elevator' || isStairSymbolType(s.symbolType)
  ).length;

  return (
    <div dir="rtl" className="flex min-h-0 flex-1 flex-col bg-slate-100 text-black">
      {/* Top Designer Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-white px-3 py-1.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-xl border border-slate-300 bg-slate-50 p-0.5">
            {(
              [
                { id: 'select', label: 'تحديد', icon: MousePointer2, activeCls: 'bg-sky-700 text-white' },
                { id: 'drawRect', label: 'رسم مستطيل', icon: Square, activeCls: 'bg-indigo-700 text-white' },
                { id: 'drawPolygon', label: 'رسم مضلع حر', icon: PenTool, activeCls: 'bg-indigo-700 text-white' },
              ] as const
            ).map((btn) => {
              const IconC = btn.icon;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setTool(btn.id);
                    setPolyDraftPts([]);
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    tool === btn.id ? `${btn.activeCls} shadow-xs` : 'text-black hover:bg-slate-200'
                  }`}
                >
                  <IconC className="h-3.5 w-3.5" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          {/* Architectural Exterior Feature Stamps */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/70 px-1.5 py-0.5 text-[11px]">
            {(
              [
                { id: 'door_double', label: 'مدخل رئيسي', icon: DoorOpen },
                { id: 'door_single', label: 'مخرج فرعي', icon: DoorOpen },
                { id: 'window', label: 'نافذة', icon: Grid2X2 },
                { id: 'elevator', label: 'مصعد/درج', icon: ArrowUpDown },
                { id: 'hvac_unit', label: 'تكييف HVAC', icon: Snowflake },
                { id: 'fiberEntry', label: 'مدخل ألياف ER', icon: Wifi },
              ] as const
            ).map((btn) => {
              const IconC = btn.icon;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setTool(tool === btn.id ? 'select' : btn.id)}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 font-bold transition cursor-pointer ${
                    tool === btn.id
                      ? 'bg-amber-700 text-white shadow-xs'
                      : 'border border-amber-200 bg-white text-slate-900 hover:bg-amber-100'
                  }`}
                >
                  <IconC className="h-3 w-3" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          {/* Ready Architectural Building Shapes */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/60 px-2 py-0.5 text-[11px]">
            <span className="font-extrabold text-indigo-950">قوالب:</span>
            {(
              [
                { k: 'rect', l: 'مستطيل', accent: false },
                { k: 'angled_corner', l: '◿ واجهة بزاوية', accent: true },
                { k: 'angled_double', l: 'شطف زاويتين', accent: true },
                { k: 'angled_slanted', l: 'واجهة مائلة', accent: true },
                { k: 'angled_bay', l: 'زاوية بارزة V', accent: true },
                { k: 'l_shape', l: 'حرف L', accent: false },
                { k: 'u_shape', l: 'حرف U', accent: false },
                { k: 'square', l: 'برج مربع', accent: false },
              ] as const
            ).map((p) => (
              <button
                key={p.k}
                type="button"
                onClick={() => applyPreset(p.k)}
                className={`rounded-lg border px-2 py-0.5 font-bold cursor-pointer ${
                  p.accent
                    ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'border-indigo-200 bg-white text-indigo-950 hover:bg-indigo-100'
                }`}
              >
                {p.l}
              </button>
            ))}
          </div>
        </div>

        {/* Right/End Quick Actions */}
        <div className="flex items-center gap-1.5">
          {polyDraftPts.length >= 3 && tool === 'drawPolygon' && (
            <button
              type="button"
              onClick={() => commitPolygonDraft(polyDraftPts)}
              className="flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1 text-xs font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>إغلاق المضلع ({polyDraftPts.length} نقاط)</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canDesign && !lastPublishedSubId}
            onClick={handleEnterBuildingInterior}
            title="التحول مباشرة إلى داخل المبنى لرسم الغرف والمخارج وملحقات المبنى"
            className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1 text-xs font-extrabold text-white shadow-xs hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>داخل المبنى (رسم الغرف والملحقات)</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('rect')}
            title="إعادة ضبط اللوحة لمخطط خارجي جديد"
            className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>مخطط جديد</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Exterior Drafting Canvas + Building Spec & Publish Panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Drafting Sheet */}
        <div ref={containerRef} className="relative flex-1 overflow-hidden bg-slate-200/70">
          {/* Active Tool Hint Banner */}
          {tool !== 'select' && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-xl border border-indigo-300 bg-indigo-50/95 px-4 py-1.5 text-xs font-bold text-indigo-950 shadow-md backdrop-blur">
              {tool === 'drawRect'
                ? 'اسحب مستطيلاً على اللوحة لتحديد المسطح الخارجي للمبنى الجديد'
                : tool === 'drawPolygon'
                ? 'انقر لوضع زوايا المبنى الخارجي ثم انقر على نقطة البداية أو زر «إغلاق المضلع»'
                : tool === 'fiberEntry'
                ? 'انقر داخل أو على حافة المبنى لتحديد نقطة دخول الألياف الرئيسية (ER / ODF)'
                : 'انقر على جدار أو سطح المبنى لإضافة العنصر الخارجي (يلتقط تلقائياً على الجدار)'}
            </div>
          )}

          {/* Published Confirmation Bar with 1-Click Jump to Interactive Map, 2.5D, or Interior 2D */}
          {lastPublishedSubId && (
            <div className="pointer-events-auto absolute bottom-14 left-1/2 z-30 flex flex-wrap items-center gap-2 -translate-x-1/2 rounded-2xl border border-emerald-400 bg-emerald-50/98 px-4 py-2 text-xs font-bold text-emerald-950 shadow-xl backdrop-blur">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>تمت إضافة المبنى إلى الخريطة التفاعلية ومخطط 2.5D!</span>
              <button
                type="button"
                onClick={() => setActivePage('entityMap')}
                className="flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-sky-800 cursor-pointer"
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>الخريطة التفاعلية</span>
              </button>
              <button
                type="button"
                onClick={() => enterBuildingInteriorPlan(lastPublishedSubId, 'iso25d')}
                className="flex items-center gap-1 rounded-lg bg-indigo-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-indigo-800 cursor-pointer"
              >
                <Box className="h-3.5 w-3.5" />
                <span>مخطط 2.5D</span>
              </button>
              <button
                type="button"
                onClick={() => enterBuildingInteriorPlan(lastPublishedSubId, '2d')}
                className="flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-teal-800 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>الدخول لداخل المبنى (الغرف والمخارج والملحقات)</span>
              </button>
              {subFacilities.length > 1 && canDesign && (
                <button
                  type="button"
                  title="حذف هذا المبنى إذا أُضيف بالخطأ"
                  onClick={() => {
                    deleteSubFacility(lastPublishedSubId);
                    setLastPublishedSubId(null);
                    setDraftDirty(true);
                    showNotice('تم حذف المبنى المضاف بالخطأ من الكيان');
                  }}
                  className="flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-extrabold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف المبنى</span>
                </button>
              )}
            </div>
          )}

          {toast && !lastPublishedSubId && (
            <div className="pointer-events-none absolute bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-sky-300 bg-sky-50 px-4 py-1.5 text-xs font-bold text-sky-950 shadow-lg">
              {toast}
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
            draggable={tool === 'select'}
            onDragEnd={(e) => {
              if (e.target === stageRef.current) {
                setStagePos({ x: e.target.x(), y: e.target.y() });
              }
            }}
            onWheel={handleWheel}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onMouseUp={handleStageMouseUp}
            onDblClick={() => {
              if (tool === 'drawPolygon' && polyDraftPts.length >= 3) {
                commitPolygonDraft(polyDraftPts);
              }
            }}
          >
            <Layer>
              {/* Clean Engineering Drafting Sheet */}
              <Rect
                name="ext-sheet-bg"
                x={0}
                y={0}
                width={SHEET_W}
                height={SHEET_H}
                fill="#ffffff"
                stroke="#94a3b8"
                strokeWidth={2}
                cornerRadius={10}
                shadowColor="rgba(15,23,42,0.12)"
                shadowBlur={16}
              />

              {/* Metric Grid (1m = 25px, bold lines every 5m) */}
              <Group listening={false}>
                {Array.from({ length: Math.floor(SHEET_W / 25) }).map((_, i) => (
                  <Line
                    key={`gv-${i}`}
                    points={[(i + 1) * 25, 0, (i + 1) * 25, SHEET_H]}
                    stroke={(i + 1) % 5 === 0 ? '#cbd5e1' : '#f1f5f9'}
                    strokeWidth={(i + 1) % 5 === 0 ? 1.1 : 0.7}
                  />
                ))}
                {Array.from({ length: Math.floor(SHEET_H / 25) }).map((_, i) => (
                  <Line
                    key={`gh-${i}`}
                    points={[0, (i + 1) * 25, SHEET_W, (i + 1) * 25]}
                    stroke={(i + 1) % 5 === 0 ? '#cbd5e1' : '#f1f5f9'}
                    strokeWidth={(i + 1) % 5 === 0 ? 1.1 : 0.7}
                  />
                ))}
              </Group>

              {/* Drawn Exterior Building Shell (Supports Rectangles, L-Shape, U-Shape & Custom Polygons) */}
              <Group listening={false}>
                <Line
                  points={worldVerts.flatMap((p) => [p.x, p.y])}
                  closed
                  fill="#f8fafc"
                  stroke="#0f172a"
                  strokeWidth={6}
                  lineJoin="miter"
                  shadowColor="rgba(15,23,42,0.15)"
                  shadowBlur={14}
                  shadowOffset={{ x: 6, y: 6 }}
                />
                <Line
                  points={worldVerts.flatMap((p) => [p.x, p.y])}
                  closed
                  fill="rgba(224, 242, 254, 0.35)"
                  stroke="#0369a1"
                  strokeWidth={1.6}
                  dash={[10, 5]}
                />

                {/* Side-by-Side Live Architectural Edge Dimensions (in Meters) */}
                {worldVerts.map((vA, idx) => {
                  const vB = worldVerts[(idx + 1) % worldVerts.length];
                  const segPx = Math.hypot(vB.x - vA.x, vB.y - vA.y);
                  if (segPx < 30) return null;
                  const segM = Math.round((segPx / DESIGNER_PPM) * 10) / 10;
                  const mx = (vA.x + vB.x) / 2;
                  const my = (vA.y + vB.y) / 2;
                  return (
                    <Group key={`dim-${idx}`} x={mx} y={my}>
                      <Rect x={-26} y={-9} width={52} height={18} fill="#0f172a" cornerRadius={4} />
                      <Text
                        x={-24}
                        y={-5}
                        width={48}
                        text={`${formatDecimal(segM, 1)}م`}
                        fontSize={9.5}
                        fontStyle="bold"
                        fontFamily={DEFAULT_CANVAS_FONT}
                        fill="#ffffff"
                        align="center"
                      />
                    </Group>
                  );
                })}

                {/* Center Building Blueprint Stamp */}
                <Group x={footprint.x + footprint.width / 2} y={footprint.y + footprint.height / 2}>
                  <Text
                    x={-140}
                    y={-20}
                    width={280}
                    text={buildingName || 'المبنى الجديد'}
                    fontSize={18}
                    fontStyle="bold"
                    fontFamily={DEFAULT_CANVAS_FONT}
                    fill="#0f172a"
                    align="center"
                  />
                  <Text
                    x={-140}
                    y={6}
                    width={280}
                    text={`مسطح خارجي: ${formatDecimal(widthM, 1)}×${formatDecimal(depthM, 1)}م (${formatDecimal(areaM2, 0)}م²) • ${floorsCount} أدوار`}
                    fontSize={11.5}
                    fontStyle="bold"
                    fontFamily={DEFAULT_CANVAS_FONT}
                    fill="#0369a1"
                    align="center"
                  />
                </Group>
              </Group>

              {/* Draggable Corner Vertices when in Select Mode */}
              {tool === 'select' &&
                worldVerts.map((v, idx) => (
                  <KonvaCircle
                    key={`vert-${idx}`}
                    x={v.x}
                    y={v.y}
                    radius={6.5}
                    fill="#ffffff"
                    stroke="#4338ca"
                    strokeWidth={2.2}
                    draggable={canDesign}
                    onDragMove={(e) => {
                      e.cancelBubble = true;
                      const nx = Math.max(30, Math.min(SHEET_W - 30, snap10(e.target.x())));
                      const ny = Math.max(30, Math.min(SHEET_H - 30, snap10(e.target.y())));
                      e.target.x(nx);
                      e.target.y(ny);
                      const nextVerts = worldVerts.map((pt, i) =>
                        i === idx ? { x: nx, y: ny } : pt
                      );
                      const minX = Math.min(...nextVerts.map((p) => p.x));
                      const minY = Math.min(...nextVerts.map((p) => p.y));
                      const maxX = Math.max(...nextVerts.map((p) => p.x));
                      const maxY = Math.max(...nextVerts.map((p) => p.y));
                      setFootprint({
                        ...footprint,
                        x: minX,
                        y: minY,
                        width: Math.max(80, maxX - minX),
                        height: Math.max(60, maxY - minY),
                        outlinePoints: nextVerts.map((p) => ({ x: p.x - minX, y: p.y - minY })),
                      });
                      setSymbols((prev) =>
                        prev.map((s) => {
                          if (
                            s.symbolType === 'door_double' ||
                            s.symbolType === 'door_single' ||
                            s.symbolType === 'window'
                          ) {
                            const snapped = snapPointToPerimeter({ x: s.x, y: s.y }, nextVerts);
                            return { ...s, x: snapped.x, y: snapped.y, rotationDeg: snapped.angleDeg };
                          }
                          return s;
                        })
                      );
                      setDraftDirty(true);
                    }}
                  />
                ))}

              {/* Placed Exterior Doors, Windows, Elevators, and Rooftop HVAC */}
              {symbols.map((sym) => {
                const isSel = sym.localId === selectedSymbolId;
                const fullSym: BuildingSymbol = { ...sym, id: sym.localId };
                return (
                  <Group
                    key={sym.localId}
                    x={sym.x}
                    y={sym.y}
                    rotation={sym.rotationDeg}
                    draggable={tool === 'select' && canDesign}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      setSelectedSymbolId(sym.localId);
                    }}
                    onDragEnd={(e) => {
                      e.cancelBubble = true;
                      const raw = { x: snap10(e.target.x()), y: snap10(e.target.y()) };
                      const isPerim =
                        sym.symbolType === 'door_double' ||
                        sym.symbolType === 'door_single' ||
                        sym.symbolType === 'window';
                      const snapped = isPerim
                        ? snapPointToPerimeter(raw, worldVerts)
                        : { x: raw.x, y: raw.y, angleDeg: sym.rotationDeg };
                      setSymbols((prev) =>
                        prev.map((s) =>
                          s.localId === sym.localId
                            ? { ...s, x: snapped.x, y: snapped.y, rotationDeg: snapped.angleDeg }
                            : s
                        )
                      );
                      setDraftDirty(true);
                    }}
                  >
                    {isSel && (
                      <Rect
                        x={-sym.width / 2 - 5}
                        y={-sym.height / 2 - 5}
                        width={sym.width + 10}
                        height={sym.height + 10}
                        stroke="#0284c7"
                        strokeWidth={1.6}
                        dash={[4, 3]}
                        cornerRadius={4}
                        listening={false}
                      />
                    )}
                    {renderBuildingSymbolVector(fullSym, isSel)}
                  </Group>
                );
              })}

              {/* Fiber Optic Entry Demarcation Point (ER / ODF) */}
              {fiberEntryPt && (
                <Group
                  x={fiberEntryPt.x}
                  y={fiberEntryPt.y}
                  draggable={tool === 'select' && canDesign}
                  onDragEnd={(e) => {
                    e.cancelBubble = true;
                    setFiberEntryPt({ x: snap10(e.target.x()), y: snap10(e.target.y()) });
                    setDraftDirty(true);
                  }}
                >
                  <KonvaCircle radius={14} fill="#fef3c7" stroke="#d97706" strokeWidth={2.2} />
                  <Text
                    x={-16}
                    y={-5}
                    width={32}
                    text="ER"
                    fontSize={9.5}
                    fontStyle="bold"
                    fill="#92400e"
                    align="center"
                    listening={false}
                  />
                  <Text
                    x={-48}
                    y={16}
                    width={96}
                    text="مدخل ألياف (ODF)"
                    fontSize={9}
                    fontStyle="bold"
                    fontFamily={DEFAULT_CANVAS_FONT}
                    fill="#92400e"
                    align="center"
                    listening={false}
                  />
                </Group>
              )}

              {/* Live Rectangle Draft Preview */}
              {tool === 'drawRect' && rectDraftStart && rectDraftCurr && (() => {
                const x = Math.min(rectDraftStart.x, rectDraftCurr.x);
                const y = Math.min(rectDraftStart.y, rectDraftCurr.y);
                const w = Math.max(20, Math.abs(rectDraftCurr.x - rectDraftStart.x));
                const h = Math.max(20, Math.abs(rectDraftCurr.y - rectDraftStart.y));
                return (
                  <Group x={x} y={y} listening={false}>
                    <Rect
                      width={w}
                      height={h}
                      fill="rgba(79, 70, 229, 0.14)"
                      stroke="#4338ca"
                      strokeWidth={2.5}
                      dash={[8, 4]}
                    />
                    <Text
                      x={0}
                      y={h / 2 - 7}
                      width={w}
                      text={`${formatDecimal(w / DESIGNER_PPM, 1)}×${formatDecimal(h / DESIGNER_PPM, 1)}م`}
                      fontSize={12}
                      fontStyle="bold"
                      fill="#312e81"
                      align="center"
                    />
                  </Group>
                );
              })()}

              {/* Live Freehand Polygon Draft Preview */}
              {tool === 'drawPolygon' && polyDraftPts.length > 0 && (
                <Group listening={false}>
                  <Line
                    points={[
                      ...polyDraftPts.flatMap((p) => [p.x, p.y]),
                      ...(pointerWorld ? [pointerWorld.x, pointerWorld.y] : []),
                    ]}
                    stroke="#4338ca"
                    strokeWidth={2.5}
                    dash={[8, 4]}
                  />
                  {polyDraftPts.map((pt, i) => (
                    <KonvaCircle
                      key={`pd-${i}`}
                      x={pt.x}
                      y={pt.y}
                      radius={i === 0 ? 7 : 4.5}
                      fill={i === 0 ? '#10b981' : '#4338ca'}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  ))}
                </Group>
              )}
            </Layer>
          </Stage>

          {/* Bottom-Right Zoom Controls */}
          <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-xl border border-slate-300 bg-white/95 p-1 shadow-md backdrop-blur">
            <button
              type="button"
              onClick={() => setViewScale((s) => Math.min(2.4, s * 1.15))}
              className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
              title="تكبير"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-tech min-w-[42px] text-center text-[11px] font-bold">
              {Math.round(viewScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setViewScale((s) => Math.max(0.35, s / 1.15))}
              className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
              title="تصغير"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fitSheet()}
              className="rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer"
              title="ملاءمة اللوحة"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Left Properties & Publish Panel */}
        <aside className="w-80 shrink-0 overflow-y-auto border-r border-slate-300 bg-white p-3 text-xs space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-700 text-white">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <div className="font-extrabold text-slate-950">مصمم المخطط الخارجي للمبنى</div>
              <div className="text-[10px] font-semibold text-slate-600">
                ارسم هيكل المبنى ثم أضفه للخريطة التفاعلية و 2.5D
              </div>
            </div>
          </div>

          {/* Building Metadata Form */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div>
              <label className="mb-0.5 block font-bold text-slate-800">اسم المبنى الجديد</label>
              <input
                type="text"
                value={buildingName}
                onChange={(e) => setBuildingName(e.target.value)}
                placeholder="مثال: مبنى الإدارة / مبنى المختبرات"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="mb-0.5 block font-bold text-slate-800">رمز المبنى</label>
                <input
                  type="text"
                  dir="ltr"
                  value={buildingCode}
                  onChange={(e) => setBuildingCode(e.target.value.toUpperCase())}
                  className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                />
              </div>
              <div>
                <label className="mb-0.5 block font-bold text-slate-800">عدد الأدوار</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  dir="ltr"
                  value={floorsCount}
                  onChange={(e) => setFloorsCount(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                  className="font-mono-tech w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                />
              </div>
            </div>
            <div>
              <label className="mb-0.5 block font-bold text-slate-800">نمط الواجهة ثلاثية الأبعاد</label>
              <select
                value={graphicStyle}
                onChange={(e) => setGraphicStyle(e.target.value as BuildingGraphicStyle)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-bold text-black"
              >
                {BUILDING_GRAPHIC_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-0.5 block font-bold text-slate-800">ملاحظات (اختياري)</label>
              <input
                type="text"
                value={buildingNotes}
                onChange={(e) => setBuildingNotes(e.target.value)}
                placeholder="مثال: يرتبط بألياف SM مع المبنى الرئيسي"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-black"
              />
            </div>
          </div>

          {/* Live Exterior Spec Summary */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-2.5 space-y-1.5">
            <div className="font-extrabold text-sky-950">ملخص المخطط الخارجي المرسوم</div>
            <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
              <div className="rounded-lg border border-slate-200 bg-white p-1">
                <div className="text-slate-500">الأبعاد</div>
                <div className="font-mono-tech font-extrabold">
                  {widthM}×{depthM}م
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1">
                <div className="text-slate-500">المساحة</div>
                <div className="font-mono-tech font-extrabold">{Math.round(areaM2)}م²</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1">
                <div className="text-slate-500">المخارج</div>
                <div className="font-mono-tech font-extrabold">{doorsCount}</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1">
                <div className="text-slate-500">النوافذ</div>
                <div className="font-mono-tech font-extrabold">{windowsCount}</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1">
                <div className="text-slate-500">مصعد/درج</div>
                <div className="font-mono-tech font-extrabold">{elevCount}</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1">
                <div className="text-slate-500">التكييف</div>
                <div className="font-mono-tech font-extrabold">{hvacCount}</div>
              </div>
            </div>
            {selectedSymbolId && (
              <button
                type="button"
                onClick={() => {
                  setSymbols((prev) => prev.filter((s) => s.localId !== selectedSymbolId));
                  setSelectedSymbolId(null);
                  setDraftDirty(true);
                }}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-rose-300 bg-rose-50 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>حذف العنصر الخارجي المحدد</span>
              </button>
            )}
          </div>

          {/* Primary Publish Actions: Add to Interactive Map + 2.5D Isometric + Enter Building Interior */}
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={!canDesign}
              onClick={() => handlePublish('stay')}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة للخريطة التفاعلية ومخطط 2.5D ✓</span>
            </button>
            <button
              type="button"
              disabled={!canDesign && !lastPublishedSubId}
              onClick={handleEnterBuildingInterior}
              title="التحول مباشرة إلى داخل المبنى لرسم الغرف والمخارج وملحقات المبنى"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              <ExternalLink className="h-4 w-4 shrink-0" />
              <span>
                {!draftDirty && lastPublishedSubId
                  ? 'التحول لداخل المبنى (رسم الغرف والمخارج والملحقات) ←'
                  : 'اعتماد والتحول لداخل المبنى (الغرف والمخارج والملحقات) ←'}
              </span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!canDesign}
                onClick={() => handlePublish('entityMap')}
                className="flex items-center justify-center gap-1 rounded-xl bg-sky-700 px-2 py-2 text-[11px] font-bold text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>إضافة وفتح الخريطة</span>
              </button>
              <button
                type="button"
                disabled={!canDesign}
                onClick={() => handlePublish('iso25d')}
                className="flex items-center justify-center gap-1 rounded-xl bg-indigo-700 px-2 py-2 text-[11px] font-bold text-white hover:bg-indigo-800 disabled:opacity-50 cursor-pointer"
              >
                <Box className="h-3.5 w-3.5" />
                <span>إضافة وفتح 2.5D</span>
              </button>
            </div>
          </div>

          {/* Existing Buildings in Entity */}
          <div className="space-y-1.5 border-t border-slate-200 pt-2.5">
            <div className="flex items-center justify-between font-extrabold text-slate-800">
              <span className="flex items-center gap-1">
                <Layers className="h-3.5 w-3.5 text-sky-700" />
                <span>المباني المضافة للكيان ({subFacilities.length})</span>
              </span>
            </div>
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {subFacilities.map((sf) => {
                const isConfirmingDel = confirmDeleteSubId === sf.id;
                return (
                  <div
                    key={sf.id}
                    className={`rounded-lg border px-2 py-1.5 ${
                      isConfirmingDel
                        ? 'border-rose-300 bg-rose-50/70'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-extrabold text-slate-900">
                          {sf.name} ({sf.code})
                        </div>
                        <div className="text-[10px] font-semibold text-slate-600">
                          {sf.floorsCount} أدوار
                          {sf.exteriorWidthM && sf.exteriorDepthM
                            ? ` • ${sf.exteriorWidthM}×${sf.exteriorDepthM}م`
                            : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          title="عرض هذا المبنى في مخطط 2.5D"
                          onClick={() => enterBuildingInteriorPlan(sf.id, 'iso25d')}
                          className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                        >
                          2.5D
                        </button>
                        <button
                          type="button"
                          title="التحول لداخل المبنى لرسم الغرف والمخارج وملحقات المبنى"
                          onClick={() => enterBuildingInteriorPlan(sf.id, '2d')}
                          className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                        >
                          داخل المبنى
                        </button>
                        {canDesign && subFacilities.length > 1 && (
                          <button
                            type="button"
                            title={`حذف المبنى "${sf.name}"`}
                            onClick={() =>
                              setConfirmDeleteSubId(isConfirmingDel ? null : sf.id)
                            }
                            className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    {isConfirmingDel && (
                      <div className="mt-1.5 flex items-center justify-between gap-1 border-t border-rose-200 pt-1.5 text-[10.5px]">
                        <span className="font-bold text-rose-900">تأكيد حذف المبنى؟</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteSubFacility(sf.id);
                              if (lastPublishedSubId === sf.id) setLastPublishedSubId(null);
                              setConfirmDeleteSubId(null);
                              showNotice(`تم حذف المبنى "${sf.name}" بنجاح`);
                            }}
                            className="rounded bg-rose-700 px-2 py-0.5 font-extrabold text-white hover:bg-rose-800 cursor-pointer"
                          >
                            نعم، حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSubId(null)}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
