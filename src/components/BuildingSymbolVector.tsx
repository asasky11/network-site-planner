import React from 'react';
import { Arc, Circle, Group, Line, Rect, Text } from 'react-konva';
import { BuildingSymbol } from '../types/network';
import {
  formatStairSpanBadge,
  getStairFloorsSpan,
  getStairTravelDirection,
  getStairTurnDirection,
  isStairEnclosed,
} from '../utils/staircase';
import { buildGypsumDividerGeometry, resolveGypsumConfig } from '../utils/gypsumPartition';

/**
 * Renders ultra-realistic architectural & MEP building accessory vector symbols centered at (0, 0),
 * scaled precisely to (sym.width, sym.height).
 */
export function renderBuildingSymbolVector(
  sym: BuildingSymbol,
  isSelected: boolean
): React.ReactNode {
  const w = Math.max(16, sym.width);
  const h = Math.max(14, sym.height);
  const stroke = isSelected ? '#0284c7' : '#1e293b';
  const fillBg = isSelected ? '#e0f2fe' : '#faf8f5';

  switch (sym.symbolType) {
    case 'door_single': {
      const r = Math.min(w, h);
      const doorColor = isSelected ? '#0284c7' : '#92400e';
      const arcColor = isSelected ? '#0ea5e9' : '#b45309';
      return (
        <Group>
          {/* Wall-break passage cut centered strictly on y=0 */}
          <Line points={[-w / 2, 0, w / 2, 0]} stroke="#ffffff" strokeWidth={8} lineCap="butt" />
          {/* Brushed stone floor threshold */}
          <Rect x={-w / 2} y={-2.5} width={w} height={5} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={0.6} />
          {/* Architectural wooden jamb blocks */}
          <Rect x={-w / 2 - 1} y={-4.8} width={3.6} height={9.6} fill={doorColor} cornerRadius={0.8} />
          <Rect x={w / 2 - 2.6} y={-4.8} width={3.6} height={9.6} fill={doorColor} cornerRadius={0.8} />
          {/* Realistic solid thickness timber door leaf standing open */}
          <Rect
            x={-w / 2 - 0.5}
            y={-r}
            width={3.6}
            height={r}
            fill="#d97706"
            stroke={doorColor}
            strokeWidth={1.1}
            cornerRadius={1}
          />
          {/* Brass lever handle */}
          <Circle x={-w / 2 + 3.6} y={-r * 0.8} radius={1.4} fill="#facc15" stroke="#78350f" strokeWidth={0.6} />
          {/* Swing quarter arc */}
          <Arc
            x={-w / 2}
            y={0}
            innerRadius={Math.max(1, r - 0.5)}
            outerRadius={r}
            angle={90}
            rotation={270}
            stroke={arcColor}
            strokeWidth={1.25}
            dash={[4, 3]}
          />
        </Group>
      );
    }

    case 'door_double': {
      const leafW = w / 2;
      const r = Math.min(leafW, h);
      const doorColor = isSelected ? '#0284c7' : '#92400e';
      const arcColor = isSelected ? '#0ea5e9' : '#b45309';
      return (
        <Group>
          <Line points={[-w / 2, 0, w / 2, 0]} stroke="#ffffff" strokeWidth={8} lineCap="butt" />
          <Rect x={-w / 2} y={-2.5} width={w} height={5} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={0.6} />
          <Rect x={-w / 2 - 1} y={-4.8} width={3.6} height={9.6} fill={doorColor} cornerRadius={0.8} />
          <Rect x={w / 2 - 2.6} y={-4.8} width={3.6} height={9.6} fill={doorColor} cornerRadius={0.8} />
          {/* Left solid door leaf & arc */}
          <Rect
            x={-w / 2 - 0.5}
            y={-r}
            width={3.4}
            height={r}
            fill="#d97706"
            stroke={doorColor}
            strokeWidth={1.05}
            cornerRadius={1}
          />
          <Arc
            x={-w / 2}
            y={0}
            innerRadius={Math.max(1, r - 0.5)}
            outerRadius={r}
            angle={90}
            rotation={270}
            stroke={arcColor}
            strokeWidth={1.2}
            dash={[4, 3]}
          />
          {/* Right solid door leaf & arc */}
          <Rect
            x={w / 2 - 2.9}
            y={-r}
            width={3.4}
            height={r}
            fill="#d97706"
            stroke={doorColor}
            strokeWidth={1.05}
            cornerRadius={1}
          />
          <Arc
            x={w / 2}
            y={0}
            innerRadius={Math.max(1, r - 0.5)}
            outerRadius={r}
            angle={90}
            rotation={180}
            stroke={arcColor}
            strokeWidth={1.2}
            dash={[4, 3]}
          />
        </Group>
      );
    }

    case 'window':
      return (
        <Group>
          {/* Protruding granite/aluminum sill backdrop */}
          <Rect
            x={-w / 2 - 1.5}
            y={-h / 2}
            width={w + 3}
            height={h}
            fill="#f1f5f9"
            stroke="#64748b"
            strokeWidth={0.9}
            cornerRadius={1}
          />
          {/* Double-glazed sky glass band */}
          <Rect
            x={-w / 2 + 2}
            y={-h * 0.34}
            width={Math.max(6, w - 4)}
            height={h * 0.68}
            fill="#bae6fd"
            stroke="#0284c7"
            strokeWidth={1.1}
          />
          {/* Double-glazing parallel glass lines */}
          <Line points={[-w / 2 + 3, -1.2, w / 2 - 3, -1.2]} stroke="#0369a1" strokeWidth={0.9} />
          <Line points={[-w / 2 + 3, 1.2, w / 2 - 3, 1.2]} stroke="#0284c7" strokeWidth={0.9} />
          {/* Dark anodized aluminum jambs & center vertical mullion */}
          <Rect x={-w / 2} y={-h / 2} width={3.6} height={h} fill={stroke} />
          <Rect x={w / 2 - 3.6} y={-h / 2} width={3.6} height={h} fill={stroke} />
          <Rect x={-1.4} y={-h * 0.4} width={2.8} height={h * 0.8} fill={stroke} />
        </Group>
      );

    case 'staircase': {
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(18, w - pad * 2);
      const ih = Math.max(14, h - pad * 2);
      const steps = Math.max(6, Math.min(14, Math.floor(iw / 9)));
      const stepW = iw / steps;
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const showRightHead = travel === 'up' || travel === 'both';
      const showLeftHead = travel === 'down' || travel === 'both';

      return (
        <Group>
          {enclosed && (
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              fill="#cbd5e1"
              stroke={stroke}
              strokeWidth={2.8}
              cornerRadius={2}
            />
          )}
          <Rect
            x={-iw / 2}
            y={-ih / 2}
            width={iw}
            height={ih}
            fill={fillBg}
            stroke={stroke}
            strokeWidth={1.6}
          />
          {/* Alternating shaded architectural treads with anti-slip nosing line */}
          {Array.from({ length: steps }, (_, i) => {
            const xPos = -iw / 2 + stepW * i;
            const shade =
              i === steps - 1
                ? '#e0e7ff'
                : i % 2 === 0
                ? '#f8f4ec'
                : '#efe9df';
            return (
              <Group key={i}>
                <Rect x={xPos} y={-ih / 2} width={stepW} height={ih} fill={shade} />
                {i > 0 && (
                  <>
                    <Line points={[xPos, -ih / 2, xPos, ih / 2]} stroke="#475569" strokeWidth={1.05} />
                    <Line
                      points={[xPos + 1.4, -ih / 2 + 1.5, xPos + 1.4, ih / 2 - 1.5]}
                      stroke="#cbd5e1"
                      strokeWidth={0.7}
                    />
                  </>
                )}
              </Group>
            );
          })}
          {/* Side stainless handrail double-rails */}
          <Line points={[-iw / 2, -ih / 2 + 2.4, iw / 2, -ih / 2 + 2.4]} stroke="#334155" strokeWidth={1.3} />
          <Line points={[-iw / 2, ih / 2 - 2.4, iw / 2, ih / 2 - 2.4]} stroke="#334155" strokeWidth={1.3} />
          {/* Outer frame border */}
          <Rect x={-iw / 2} y={-ih / 2} width={iw} height={ih} stroke={stroke} strokeWidth={1.6} />
          {/* Travel direction arrow */}
          <Circle x={-iw * 0.35} y={0} radius={2.2} fill="#0284c7" />
          <Line points={[-iw * 0.35, 0, iw * 0.35, 0]} stroke="#0284c7" strokeWidth={1.9} />
          {showRightHead && (
            <Line
              points={[iw * 0.22, -5.5, iw * 0.35, 0, iw * 0.22, 5.5]}
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {showLeftHead && (
            <Line
              points={[-iw * 0.22, -5.5, -iw * 0.35, 0, -iw * 0.22, 5.5]}
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {span > 1 && (
            <Group x={0} y={-ih / 2 - 9}>
              <Rect x={-26} y={-7} width={52} height={14} cornerRadius={4} fill="#0369a1" />
              <Text
                x={-26}
                y={-4.5}
                width={52}
                align="center"
                text={formatStairSpanBadge(span, travel)}
                fontSize={8}
                fontStyle="bold"
                fill="#ffffff"
              />
            </Group>
          )}
        </Group>
      );
    }

    case 'staircase_l': {
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(24, w - pad * 2);
      const ih = Math.max(24, h - pad * 2);
      const turn = getStairTurnDirection(sym);
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const flightBandX = Math.max(18, iw * 0.42);
      const flightBandY = Math.max(18, ih * 0.42);
      const isCw = turn === 'cw';

      const landX = iw / 2 - flightBandX;
      const landY = isCw ? -ih / 2 : ih / 2 - flightBandY;
      const f1X = -iw / 2;
      const f1Y = landY;
      const f1W = iw - flightBandX;
      const f1H = flightBandY;
      const f2X = landX;
      const f2Y = isCw ? -ih / 2 + flightBandY : -ih / 2;
      const f2W = flightBandX;
      const f2H = ih - flightBandY;

      const f1Steps = Math.max(4, Math.min(8, Math.floor(f1W / 9)));
      const f2Steps = Math.max(4, Math.min(8, Math.floor(f2H / 9)));

      const pStartX = f1X + 6;
      const pStartY = f1Y + f1H / 2;
      const pCornerX = landX + flightBandX / 2;
      const pCornerY = pStartY;
      const pEndX = pCornerX;
      const pEndY = isCw ? ih / 2 - 6 : -ih / 2 + 6;
      const showEndHead = travel === 'up' || travel === 'both';
      const showStartHead = travel === 'down' || travel === 'both';

      return (
        <Group>
          {enclosed && (
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              fill="#cbd5e1"
              stroke={stroke}
              strokeWidth={2.8}
              cornerRadius={2}
            />
          )}
          {/* Flight 1 shaded treads */}
          {Array.from({ length: f1Steps }, (_, i) => {
            const xPos = f1X + (f1W / f1Steps) * i;
            return (
              <Group key={`f1-${i}`}>
                <Rect
                  x={xPos}
                  y={f1Y}
                  width={f1W / f1Steps}
                  height={f1H}
                  fill={i % 2 === 0 ? '#f8f4ec' : '#efe9df'}
                />
                {i > 0 && (
                  <Line points={[xPos, f1Y, xPos, f1Y + f1H]} stroke="#475569" strokeWidth={1} />
                )}
              </Group>
            );
          })}
          <Rect x={f1X} y={f1Y} width={f1W} height={f1H} stroke={stroke} strokeWidth={1.6} />
          <Line points={[f1X, f1Y + 2.2, f1X + f1W, f1Y + 2.2]} stroke="#334155" strokeWidth={1.1} />
          <Line points={[f1X, f1Y + f1H - 2.2, f1X + f1W, f1Y + f1H - 2.2]} stroke="#334155" strokeWidth={1.1} />

          {/* Flight 2 shaded treads */}
          {Array.from({ length: f2Steps }, (_, i) => {
            const yPos = f2Y + (f2H / f2Steps) * i;
            const isLast = isCw ? i === f2Steps - 1 : i === 0;
            return (
              <Group key={`f2-${i}`}>
                <Rect
                  x={f2X}
                  y={yPos}
                  width={f2W}
                  height={f2H / f2Steps}
                  fill={isLast ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df'}
                />
                {i > 0 && (
                  <Line points={[f2X, yPos, f2X + f2W, yPos]} stroke="#475569" strokeWidth={1} />
                )}
              </Group>
            );
          })}
          <Rect x={f2X} y={f2Y} width={f2W} height={f2H} stroke={stroke} strokeWidth={1.6} />
          <Line points={[f2X + 2.2, f2Y, f2X + 2.2, f2Y + f2H]} stroke="#334155" strokeWidth={1.1} />
          <Line points={[f2X + f2W - 2.2, f2Y, f2X + f2W - 2.2, f2Y + f2H]} stroke="#334155" strokeWidth={1.1} />

          {/* Corner Landing (بسطة الزاوية) with stone tile lines */}
          <Rect
            x={landX}
            y={landY}
            width={flightBandX}
            height={flightBandY}
            fill="#e8e2d8"
            stroke={stroke}
            strokeWidth={1.6}
          />
          <Line
            points={[landX + flightBandX / 2, landY, landX + flightBandX / 2, landY + flightBandY]}
            stroke="#cbd5e1"
            strokeWidth={0.75}
          />
          <Line
            points={[landX, landY + flightBandY / 2, landX + flightBandX, landY + flightBandY / 2]}
            stroke="#cbd5e1"
            strokeWidth={0.75}
          />
          {/* Optional hollow concrete structural/elevator core tucked in inner L corner */}
          {sym.stairHasCentralCore && f1W >= 14 && f2H >= 14 && (() => {
            const cX = f1X + 3;
            const cY = isCw ? landY + flightBandY + 2 : -ih / 2 + 3;
            const cW = Math.max(10, f1W - 5);
            const cH = Math.max(10, f2H - 5);
            return (
              <Group>
                <Rect x={cX} y={cY} width={cW} height={cH} fill="#cbd5e1" stroke={stroke} strokeWidth={1.8} />
                <Rect x={cX + 3} y={cY + 3} width={Math.max(4, cW - 6)} height={Math.max(4, cH - 6)} fill="#ffffff" stroke="#475569" strokeWidth={0.9} />
              </Group>
            );
          })()}
          {/* Continuous L-shaped climb arrow */}
          <Circle x={pStartX} y={pStartY} radius={2} fill="#0284c7" />
          <Line
            points={[pStartX, pStartY, pCornerX, pCornerY, pEndX, pEndY]}
            stroke="#0284c7"
            strokeWidth={1.9}
            lineCap="round"
            lineJoin="round"
          />
          {showEndHead && (
            <Line
              points={
                isCw
                  ? [pEndX - 5, pEndY - 6.5, pEndX, pEndY, pEndX + 5, pEndY - 6.5]
                  : [pEndX - 5, pEndY + 6.5, pEndX, pEndY, pEndX + 5, pEndY + 6.5]
              }
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {showStartHead && (
            <Line
              points={[pStartX + 6.5, pStartY - 5, pStartX, pStartY, pStartX + 6.5, pStartY + 5]}
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {span > 1 && (
            <Group x={0} y={-ih / 2 - 9}>
              <Rect x={-26} y={-7} width={52} height={14} cornerRadius={4} fill="#0369a1" />
              <Text
                x={-26}
                y={-4.5}
                width={52}
                align="center"
                text={formatStairSpanBadge(span, travel)}
                fontSize={8}
                fontStyle="bold"
                fill="#ffffff"
              />
            </Group>
          )}
        </Group>
      );
    }

    case 'staircase_u':
    case 'stairwell': {
      const isCoreShaft = sym.symbolType === 'stairwell' || isStairEnclosed(sym);
      const wallThick = isCoreShaft ? 6 : 0;
      const iw = Math.max(28, w - wallThick * 2);
      const ih = Math.max(24, h - wallThick * 2);
      const turn = getStairTurnDirection(sym);
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const isCw = turn === 'cw';

      const landingW = Math.max(16, iw * 0.28);
      const flightW = iw - landingW;
      const gap = Math.max(3.5, ih * 0.09);
      const runH = (ih - gap) / 2;
      const steps = Math.max(5, Math.min(9, Math.floor(flightW / 9)));

      const topRunY = -ih / 2;
      const botRunY = -ih / 2 + runH + gap;
      const firstRunY = isCw ? topRunY : botRunY;
      const secondRunY = isCw ? botRunY : topRunY;
      const landX = -iw / 2 + flightW;

      const p1StartX = -iw / 2 + 6;
      const p1MidY = firstRunY + runH / 2;
      const pTurnX = landX + landingW * 0.52;
      const p2MidY = secondRunY + runH / 2;
      const p2EndX = -iw / 2 + 6;
      const showEndHead = travel === 'up' || travel === 'both';
      const showStartHead = travel === 'down' || travel === 'both';

      return (
        <Group>
          {isCoreShaft && (
            <>
              <Rect
                x={-w / 2}
                y={-h / 2}
                width={w}
                height={h}
                fill="#94a3b8"
                stroke={stroke}
                strokeWidth={2.4}
                cornerRadius={2}
              />
              {/* Entry fire-door gap & swung fire door leaf */}
              <Line
                points={[-w / 2, firstRunY + 3, -w / 2, firstRunY + runH - 3]}
                stroke="#ffffff"
                strokeWidth={6.5}
              />
              <Line
                points={[-w / 2, firstRunY + 3, -w / 2 - 9, firstRunY + runH * 0.68]}
                stroke="#dc2626"
                strokeWidth={2.1}
                lineCap="round"
              />
            </>
          )}
          <Rect x={-iw / 2} y={-ih / 2} width={iw} height={ih} fill={fillBg} stroke={stroke} strokeWidth={1.6} />

          {/* Shaded Flight Treads (Top & Bottom runs) */}
          {Array.from({ length: steps }, (_, i) => {
            const xPos = -iw / 2 + (flightW / steps) * i;
            const sw = flightW / steps;
            const topFinal = !isCw && i === 0;
            const botFinal = isCw && i === 0;
            return (
              <Group key={`u-st-${i}`}>
                <Rect x={xPos} y={topRunY} width={sw} height={runH} fill={topFinal ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                <Rect x={xPos} y={botRunY} width={sw} height={runH} fill={botFinal ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                {i > 0 && (
                  <>
                    <Line points={[xPos, topRunY, xPos, topRunY + runH]} stroke="#475569" strokeWidth={1} />
                    <Line points={[xPos, botRunY, xPos, botRunY + runH]} stroke="#475569" strokeWidth={1} />
                  </>
                )}
              </Group>
            );
          })}
          <Rect x={-iw / 2} y={topRunY} width={flightW} height={runH} stroke={stroke} strokeWidth={1.2} />
          <Rect x={-iw / 2} y={botRunY} width={flightW} height={runH} stroke={stroke} strokeWidth={1.2} />
          {/* Center open stairwell well + inner handrails */}
          <Rect x={-iw / 2} y={topRunY + runH} width={flightW} height={gap} fill="#cbd5e1" stroke="#334155" strokeWidth={1.1} />
          {/* Full-width stone intermediate landing */}
          <Rect x={landX} y={-ih / 2} width={landingW} height={ih} fill="#e8e2d8" stroke={stroke} strokeWidth={1.4} />
          <Line points={[landX, 0, landX + landingW, 0]} stroke="#cbd5e1" strokeWidth={0.8} />
          {/* Continuous U-turn climb arrow */}
          <Circle x={p1StartX} y={p1MidY} radius={2} fill="#0284c7" />
          <Line
            points={[p1StartX, p1MidY, pTurnX, p1MidY, pTurnX, p2MidY, p2EndX, p2MidY]}
            stroke="#0284c7"
            strokeWidth={1.9}
            lineCap="round"
            lineJoin="round"
          />
          {showEndHead && (
            <Line
              points={[p2EndX + 6.5, p2MidY - 5, p2EndX, p2MidY, p2EndX + 6.5, p2MidY + 5]}
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {showStartHead && (
            <Line
              points={[p1StartX + 6.5, p1MidY - 5, p1StartX, p1MidY, p1StartX + 6.5, p1MidY + 5]}
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {(span > 1 || sym.symbolType === 'stairwell') && (
            <Group x={0} y={-h / 2 - 9}>
              <Rect x={-28} y={-7} width={56} height={14} cornerRadius={4} fill={sym.symbolType === 'stairwell' ? '#0f766e' : '#0369a1'} />
              <Text
                x={-28}
                y={-4.5}
                width={56}
                align="center"
                text={formatStairSpanBadge(span, travel)}
                fontSize={8}
                fontStyle="bold"
                fill="#ffffff"
              />
            </Group>
          )}
        </Group>
      );
    }

    case 'staircase_three_flight': {
      // Three-Flight Open-Well Staircase (3 consecutive flights wrapping around central open atrium/elevator core)
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(30, w - pad * 2);
      const ih = Math.max(28, h - pad * 2);
      const isCw = getStairTurnDirection(sym) === 'cw';
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const bandX = Math.max(16, iw * 0.28);
      const bandY = Math.max(16, ih * 0.3);
      const f1W = iw - bandX;
      const f2H = Math.max(14, ih - bandY * 2);
      const topY = -ih / 2;
      const botY = ih / 2 - bandY;
      const landX = iw / 2 - bandX;
      const f1Y = isCw ? topY : botY;
      const f3Y = isCw ? botY : topY;
      const f1Steps = Math.max(4, Math.min(7, Math.floor(f1W / 10)));
      const f2Steps = Math.max(3, Math.min(6, Math.floor(f2H / 9)));

      const p1X = -iw / 2 + 6;
      const p1Y = f1Y + bandY / 2;
      const pTurnX = landX + bandX / 2;
      const p3Y = f3Y + bandY / 2;
      const showEndHead = travel === 'up' || travel === 'both';
      const showStartHead = travel === 'down' || travel === 'both';

      return (
        <Group>
          {enclosed && (
            <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#cbd5e1" stroke={stroke} strokeWidth={2.6} cornerRadius={2} />
          )}
          {/* Central open atrium well or hollow concrete elevator shaft */}
          <Rect
            x={-iw / 2}
            y={topY + bandY}
            width={f1W}
            height={f2H}
            fill={sym.stairHasCentralCore ? '#cbd5e1' : '#f8fafc'}
            stroke={stroke}
            strokeWidth={sym.stairHasCentralCore ? 1.8 : 1}
            dash={sym.stairHasCentralCore ? undefined : [3, 2]}
          />
          {sym.stairHasCentralCore && f1W >= 14 && f2H >= 14 && (
            <Rect
              x={-iw / 2 + 4}
              y={topY + bandY + 4}
              width={f1W - 8}
              height={f2H - 8}
              fill="#ffffff"
              stroke="#475569"
              strokeWidth={0.9}
            />
          )}
          {/* Flight 1 & Flight 3 treads */}
          {Array.from({ length: f1Steps }, (_, i) => {
            const xPos = -iw / 2 + (f1W / f1Steps) * i;
            const sw = f1W / f1Steps;
            return (
              <Group key={`tf-h-${i}`}>
                <Rect x={xPos} y={f1Y} width={sw} height={bandY} fill={i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                <Rect x={xPos} y={f3Y} width={sw} height={bandY} fill={i === 0 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                {i > 0 && (
                  <>
                    <Line points={[xPos, f1Y, xPos, f1Y + bandY]} stroke="#475569" strokeWidth={0.95} />
                    <Line points={[xPos, f3Y, xPos, f3Y + bandY]} stroke="#475569" strokeWidth={0.95} />
                  </>
                )}
              </Group>
            );
          })}
          {/* Flight 2 transverse treads */}
          {Array.from({ length: f2Steps }, (_, i) => {
            const yPos = topY + bandY + (f2H / f2Steps) * i;
            return (
              <Group key={`tf-v-${i}`}>
                <Rect x={landX} y={yPos} width={bandX} height={f2H / f2Steps} fill={i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                {i > 0 && (
                  <Line points={[landX, yPos, landX + bandX, yPos]} stroke="#475569" strokeWidth={0.95} />
                )}
              </Group>
            );
          })}
          <Rect x={-iw / 2} y={f1Y} width={f1W} height={bandY} stroke={stroke} strokeWidth={1.4} />
          <Rect x={-iw / 2} y={f3Y} width={f1W} height={bandY} stroke={stroke} strokeWidth={1.4} />
          <Rect x={landX} y={topY + bandY} width={bandX} height={f2H} stroke={stroke} strokeWidth={1.4} />
          {/* Two corner landings */}
          <Rect x={landX} y={topY} width={bandX} height={bandY} fill="#e8e2d8" stroke={stroke} strokeWidth={1.4} />
          <Rect x={landX} y={botY} width={bandX} height={bandY} fill="#e8e2d8" stroke={stroke} strokeWidth={1.4} />
          {/* 3-Flight continuous directional arrow */}
          <Circle x={p1X} y={p1Y} radius={2} fill="#0284c7" />
          <Line points={[p1X, p1Y, pTurnX, p1Y, pTurnX, p3Y, p1X, p3Y]} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          {showEndHead && (
            <Line points={[p1X + 6.5, p3Y - 5, p1X, p3Y, p1X + 6.5, p3Y + 5]} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          )}
          {showStartHead && (
            <Line points={[p1X + 6.5, p1Y - 5, p1X, p1Y, p1X + 6.5, p1Y + 5]} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          )}
          {span > 1 && (
            <Group x={0} y={-h / 2 - 9}>
              <Rect x={-26} y={-7} width={52} height={14} cornerRadius={4} fill="#0369a1" />
              <Text x={-26} y={-4.5} width={52} align="center" text={formatStairSpanBadge(span, travel)} fontSize={8} fontStyle="bold" fill="#ffffff" />
            </Group>
          )}
        </Group>
      );
    }

    case 'staircase_winder_u': {
      // Half-Turn 180° Radial Winder Staircase (Straight lower -> 180° radial winder fan -> Straight upper)
      const enclosed = isStairEnclosed(sym);
      const pad = enclosed ? 5 : 0;
      const iw = Math.max(28, w - pad * 2);
      const ih = Math.max(24, h - pad * 2);
      const isCw = getStairTurnDirection(sym) === 'cw';
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const turnR = Math.min(ih / 2, iw * 0.44);
      const pivotX = iw / 2 - turnR;
      const straightW = Math.max(14, pivotX - -iw / 2);
      const gap = Math.max(3, ih * 0.06);
      const runH = (ih - gap) / 2;
      const topY = -ih / 2;
      const botY = -ih / 2 + runH + gap;
      const firstY = isCw ? topY : botY;
      const secondY = isCw ? botY : topY;
      const sSteps = Math.max(4, Math.min(7, Math.floor(straightW / 9)));
      const winderSteps = 7;

      const p1X = -iw / 2 + 6;
      const p1Y = firstY + runH / 2;
      const p2Y = secondY + runH / 2;
      const arcR = (runH / 2 + gap / 2);
      const arcPts: number[] = [p1X, p1Y];
      for (let i = 0; i <= 12; i += 1) {
        const ang = isCw ? -Math.PI / 2 + (Math.PI * i) / 12 : Math.PI / 2 - (Math.PI * i) / 12;
        arcPts.push(pivotX + Math.cos(ang) * arcR, Math.sin(ang) * arcR);
      }
      arcPts.push(p1X, p2Y);

      return (
        <Group>
          {enclosed && (
            <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#cbd5e1" stroke={stroke} strokeWidth={2.6} cornerRadius={2} />
          )}
          {/* Straight runs */}
          {Array.from({ length: sSteps }, (_, i) => {
            const xp = -iw / 2 + (straightW / sSteps) * i;
            const sw = straightW / sSteps;
            return (
              <Group key={`wu-s-${i}`}>
                <Rect x={xp} y={firstY} width={sw} height={runH} fill={i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                <Rect x={xp} y={secondY} width={sw} height={runH} fill={i === 0 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df'} />
                {i > 0 && (
                  <>
                    <Line points={[xp, firstY, xp, firstY + runH]} stroke="#475569" strokeWidth={0.95} />
                    <Line points={[xp, secondY, xp, secondY + runH]} stroke="#475569" strokeWidth={0.95} />
                  </>
                )}
              </Group>
            );
          })}
          {/* 180° Radial Winder Fan Wedges */}
          {Array.from({ length: winderSteps }, (_, i) => {
            const a0 = isCw ? -Math.PI / 2 + (Math.PI * i) / winderSteps : Math.PI / 2 - (Math.PI * i) / winderSteps;
            const a1 = isCw ? -Math.PI / 2 + (Math.PI * (i + 1)) / winderSteps : Math.PI / 2 - (Math.PI * (i + 1)) / winderSteps;
            const inR = gap / 2;
            const outR = ih / 2;
            const pts = [
              pivotX + Math.cos(a0) * inR,
              Math.sin(a0) * inR,
              pivotX + Math.cos(a0) * outR,
              Math.sin(a0) * outR,
              pivotX + Math.cos(a1) * outR,
              Math.sin(a1) * outR,
              pivotX + Math.cos(a1) * inR,
              Math.sin(a1) * inR,
            ];
            return (
              <Line
                key={`wu-w-${i}`}
                points={pts}
                closed
                fill={i % 2 === 0 ? '#f8f4ec' : '#efe9df'}
                stroke="#475569"
                strokeWidth={0.95}
              />
            );
          })}
          <Rect x={-iw / 2} y={firstY} width={straightW} height={runH} stroke={stroke} strokeWidth={1.4} />
          <Rect x={-iw / 2} y={secondY} width={straightW} height={runH} stroke={stroke} strokeWidth={1.4} />
          <Rect x={-iw / 2} y={-gap / 2} width={straightW + 2} height={gap} fill="#cbd5e1" stroke="#334155" strokeWidth={1} />
          <Circle x={p1X} y={p1Y} radius={2} fill="#0284c7" />
          <Line points={arcPts} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          {(travel === 'up' || travel === 'both') && (
            <Line points={[p1X + 6.5, p2Y - 5, p1X, p2Y, p1X + 6.5, p2Y + 5]} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          )}
          {span > 1 && (
            <Group x={0} y={-h / 2 - 9}>
              <Rect x={-26} y={-7} width={52} height={14} cornerRadius={4} fill="#0369a1" />
              <Text x={-26} y={-4.5} width={52} align="center" text={formatStairSpanBadge(span, travel)} fontSize={8} fontStyle="bold" fill="#ffffff" />
            </Group>
          )}
        </Group>
      );
    }

    case 'staircase_curved': {
      // Free-Span Swept Curved Architectural Staircase (NO central pole — open floating arc!)
      const enclosed = isStairEnclosed(sym);
      const outerR = Math.max(16, Math.min(w, h) / 2 - (enclosed ? 4 : 1));
      const innerR = Math.max(7, outerR * 0.44);
      const treadCount = 15;
      const dirSign = getStairTurnDirection(sym) === 'ccw' ? -1 : 1;
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const startDeg = -85 * dirSign;
      const sweepDeg = 175 * dirSign;
      const arrowR = (innerR + outerR) * 0.52;
      const arrowPts: number[] = [];
      for (let i = 0; i <= 16; i += 1) {
        const rad = ((startDeg + (sweepDeg * i) / 16) * Math.PI) / 180;
        arrowPts.push(Math.cos(rad) * arrowR, Math.sin(rad) * arrowR);
      }
      const endRad = ((startDeg + sweepDeg) * Math.PI) / 180;
      const tipX = Math.cos(endRad) * arrowR;
      const tipY = Math.sin(endRad) * arrowR;
      const tangentRad = endRad + (Math.PI / 2) * dirSign;
      const headLen = Math.max(5, outerR * 0.17);

      return (
        <Group>
          {enclosed && (
            <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#cbd5e1" stroke={stroke} strokeWidth={2.6} cornerRadius={4} />
          )}
          {/* Radial tapered floating treads along sweeping curved arc */}
          {Array.from({ length: treadCount }, (_, i) => {
            const a0 = ((startDeg + (sweepDeg * i) / treadCount) * Math.PI) / 180;
            const a1 = ((startDeg + (sweepDeg * (i + 1)) / treadCount) * Math.PI) / 180;
            const pts = [
              Math.cos(a0) * innerR,
              Math.sin(a0) * innerR,
              Math.cos(a0) * outerR,
              Math.sin(a0) * outerR,
              Math.cos(a1) * outerR,
              Math.sin(a1) * outerR,
              Math.cos(a1) * innerR,
              Math.sin(a1) * innerR,
            ];
            return (
              <Line
                key={`cs-${i}`}
                points={pts}
                closed
                fill={i === treadCount - 1 ? '#e0e7ff' : i % 2 === 0 ? '#f8f4ec' : '#efe9df'}
                stroke="#475569"
                strokeWidth={0.95}
              />
            );
          })}
          {/* Curved ascending arrow */}
          <Line points={arrowPts} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          {(travel === 'up' || travel === 'both') && (
            <Line
              points={[
                tipX - Math.cos(tangentRad - 0.52) * headLen,
                tipY - Math.sin(tangentRad - 0.52) * headLen,
                tipX,
                tipY,
                tipX - Math.cos(tangentRad + 0.52) * headLen,
                tipY - Math.sin(tangentRad + 0.52) * headLen,
              ]}
              stroke="#0284c7"
              strokeWidth={1.9}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {span > 1 && (
            <Group x={0} y={-h / 2 - 9}>
              <Rect x={-26} y={-7} width={52} height={14} cornerRadius={4} fill="#0369a1" />
              <Text x={-26} y={-4.5} width={52} align="center" text={formatStairSpanBadge(span, travel)} fontSize={8} fontStyle="bold" fill="#ffffff" />
            </Group>
          )}
        </Group>
      );
    }

    case 'spiral_staircase': {
      const enclosed = isStairEnclosed(sym);
      const outerR = Math.max(12, Math.min(w, h) / 2 - (enclosed ? 4 : 1));
      const poleR = Math.max(3.6, outerR * 0.2);
      const treadCount = 14;
      const turn = getStairTurnDirection(sym);
      const travel = getStairTravelDirection(sym);
      const span = getStairFloorsSpan(sym);
      const dirSign = turn === 'ccw' ? -1 : 1;
      const startDeg = 20;
      const sweepDeg = 315 * dirSign;
      const arrowPts: number[] = [];
      const arrowR = outerR * 0.62;
      for (let i = 0; i <= 20; i += 1) {
        const deg = startDeg + 12 * dirSign + ((sweepDeg - 36 * dirSign) * i) / 20;
        const rad = (deg * Math.PI) / 180;
        arrowPts.push(Math.cos(rad) * arrowR, Math.sin(rad) * arrowR);
      }
      const endRad = ((startDeg + sweepDeg - 24 * dirSign) * Math.PI) / 180;
      const tipX = Math.cos(endRad) * arrowR;
      const tipY = Math.sin(endRad) * arrowR;
      const tangentRad = endRad + (Math.PI / 2) * dirSign;
      const headLen = Math.max(5, outerR * 0.19);
      const wing1X = tipX - Math.cos(tangentRad - 0.52) * headLen;
      const wing1Y = tipY - Math.sin(tangentRad - 0.52) * headLen;
      const wing2X = tipX - Math.cos(tangentRad + 0.52) * headLen;
      const wing2Y = tipY - Math.sin(tangentRad + 0.52) * headLen;

      const startArrowRad = ((startDeg + 12 * dirSign) * Math.PI) / 180;
      const sTipX = Math.cos(startArrowRad) * arrowR;
      const sTipY = Math.sin(startArrowRad) * arrowR;
      const sTangentRad = startArrowRad - (Math.PI / 2) * dirSign;
      const sWing1X = sTipX - Math.cos(sTangentRad - 0.52) * headLen;
      const sWing1Y = sTipY - Math.sin(sTangentRad - 0.52) * headLen;
      const sWing2X = sTipX - Math.cos(sTangentRad + 0.52) * headLen;
      const sWing2Y = sTipY - Math.sin(sTangentRad + 0.52) * headLen;

      return (
        <Group>
          {enclosed && (
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              fill="#cbd5e1"
              stroke={stroke}
              strokeWidth={2.8}
              cornerRadius={4}
            />
          )}
          <Circle x={0} y={0} radius={outerR} fill="#f8f4ec" stroke={stroke} strokeWidth={2.0} />
          {/* Inner stainless helical handrail ring */}
          <Circle x={0} y={0} radius={outerR - 2.4} stroke="#334155" strokeWidth={1.1} />
          {/* 14 wedge treads with oak shading */}
          {Array.from({ length: treadCount }, (_, i) => {
            const a0 = ((startDeg + (sweepDeg * i) / treadCount) * Math.PI) / 180;
            const a1 = ((startDeg + (sweepDeg * (i + 1)) / treadCount) * Math.PI) / 180;
            const wedgePts = [
              Math.cos(a0) * poleR,
              Math.sin(a0) * poleR,
              Math.cos(a0) * (outerR - 2.4),
              Math.sin(a0) * (outerR - 2.4),
              Math.cos(a1) * (outerR - 2.4),
              Math.sin(a1) * (outerR - 2.4),
              Math.cos(a1) * poleR,
              Math.sin(a1) * poleR,
            ];
            return (
              <Line
                key={i}
                points={wedgePts}
                closed
                fill={i === treadCount - 1 ? '#e0e7ff' : i % 2 === 0 ? '#f6efe4' : '#eadfce'}
                stroke="#475569"
                strokeWidth={0.95}
              />
            );
          })}
          {/* Curved ascending direction arrow */}
          <Line points={arrowPts} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          {(travel === 'up' || travel === 'both') && (
            <Line points={[wing1X, wing1Y, tipX, tipY, wing2X, wing2Y]} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          )}
          {(travel === 'down' || travel === 'both') && (
            <Line points={[sWing1X, sWing1Y, sTipX, sTipY, sWing2X, sWing2Y]} stroke="#0284c7" strokeWidth={1.9} lineCap="round" lineJoin="round" />
          )}
          {/* Brushed steel central newel pole + flange */}
          <Circle x={0} y={0} radius={poleR} fill="#94a3b8" stroke={stroke} strokeWidth={1.6} />
          <Circle x={0} y={0} radius={Math.max(1.8, poleR * 0.42)} fill="#e2e8f0" stroke="#334155" strokeWidth={0.9} />
          {span > 1 && (
            <Group x={0} y={-h / 2 - 9}>
              <Rect x={-26} y={-7} width={52} height={14} cornerRadius={4} fill="#0369a1" />
              <Text
                x={-26}
                y={-4.5}
                width={52}
                align="center"
                text={formatStairSpanBadge(span, travel)}
                fontSize={8}
                fontStyle="bold"
                fill="#ffffff"
              />
            </Group>
          )}
        </Group>
      );
    }

    case 'elevator': {
      const wallT = Math.max(3.5, Math.min(6, Math.min(w, h) * 0.1));
      const cabW = Math.max(10, w - wallT * 2 - 4);
      const cabH = Math.max(10, h - wallT * 2 - 6);
      return (
        <Group>
          {/* Concrete hoistway shaft perimeter */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#cbd5e1" stroke={stroke} strokeWidth={2.2} cornerRadius={1.5} />
          {/* Dark shaft pit cavity */}
          <Rect x={-w / 2 + wallT} y={-h / 2 + wallT} width={w - wallT * 2} height={h - wallT * 2} fill="#e2e8f0" stroke="#475569" strokeWidth={1} />
          {/* Rear counterweight guide bar */}
          <Rect x={-cabW * 0.35} y={-h / 2 + wallT + 1} width={cabW * 0.7} height={2.4} fill="#64748b" />
          {/* Stainless elevator cab interior */}
          <Rect x={-cabW / 2} y={-cabH / 2 + 1} width={cabW} height={cabH} fill="#f8fafc" stroke="#334155" strokeWidth={1.3} />
          {/* Subtle architectural shaft X crosshairs */}
          <Line points={[-cabW / 2 + 2, -cabH / 2 + 3, cabW / 2 - 2, cabH / 2 - 1]} stroke="#94a3b8" strokeWidth={0.9} dash={[3, 2]} />
          <Line points={[cabW / 2 - 2, -cabH / 2 + 3, -cabW / 2 + 2, cabH / 2 - 1]} stroke="#94a3b8" strokeWidth={0.9} dash={[3, 2]} />
          {/* Front center-parting brushed-steel sliding doors along bottom edge (+Y) */}
          <Line points={[-cabW * 0.36, h / 2 - wallT / 2, cabW * 0.36, h / 2 - wallT / 2]} stroke="#ffffff" strokeWidth={wallT + 1.5} />
          <Rect x={-cabW * 0.36} y={h / 2 - wallT + 0.5} width={cabW * 0.35} height={wallT - 1} fill="#94a3b8" stroke="#1e293b" strokeWidth={0.9} />
          <Rect x={cabW * 0.01} y={h / 2 - wallT + 0.5} width={cabW * 0.35} height={wallT - 1} fill="#cbd5e1" stroke="#1e293b" strokeWidth={0.9} />
        </Group>
      );
    }

    case 'column':
      return (
        <Group>
          {/* Base plinth outline */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#cbd5e1" stroke={stroke} strokeWidth={2.2} cornerRadius={1.5} />
          {/* Inner architectural concrete core */}
          <Rect x={-w / 2 + 2.5} y={-h / 2 + 2.5} width={Math.max(4, w - 5)} height={Math.max(4, h - 5)} fill="#94a3b8" stroke="#334155" strokeWidth={1.1} />
          {/* Diagonal structural hatching */}
          <Line points={[-w / 2 + 2.5, 0, 0, -h / 2 + 2.5]} stroke="#334155" strokeWidth={1} />
          <Line points={[-w / 2 + 2.5, h / 2 - 2.5, w / 2 - 2.5, -h / 2 + 2.5]} stroke="#334155" strokeWidth={1.1} />
          <Line points={[0, h / 2 - 2.5, w / 2 - 2.5, 0]} stroke="#334155" strokeWidth={1} />
          {/* Corner stainless guards */}
          <Circle x={-w / 2 + 2} y={-h / 2 + 2} radius={1.2} fill="#f8fafc" />
          <Circle x={w / 2 - 2} y={-h / 2 + 2} radius={1.2} fill="#f8fafc" />
          <Circle x={w / 2 - 2} y={h / 2 - 2} radius={1.2} fill="#f8fafc" />
          <Circle x={-w / 2 + 2} y={h / 2 - 2} radius={1.2} fill="#f8fafc" />
        </Group>
      );

    case 'riser_shaft': {
      const innerW = Math.max(8, w - 6);
      const innerH = Math.max(8, h - 6);
      const rPipe = Math.max(2.2, Math.min(innerW, innerH) * 0.14);
      return (
        <Group>
          {/* Fire-rated concrete riser chase enclosure */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e2e8f0" stroke="#334155" strokeWidth={2.2} cornerRadius={1.5} />
          <Rect x={-innerW / 2} y={-innerH / 2} width={innerW} height={innerH} fill="#0f172a" stroke="#64748b" strokeWidth={1} />
          {/* Galvanized steel cable ladder rails */}
          <Line points={[-innerW * 0.38, -innerH * 0.3, innerW * 0.38, -innerH * 0.3]} stroke="#94a3b8" strokeWidth={1.3} />
          <Line points={[-innerW * 0.38, innerH * 0.3, innerW * 0.38, innerH * 0.3]} stroke="#94a3b8" strokeWidth={1.3} />
          {/* 3 color-coded vertical fiber & Cat6A conduits */}
          <Circle x={-innerW * 0.28} y={0} radius={rPipe} fill="#f59e0b" stroke="#ffffff" strokeWidth={0.8} />
          <Circle x={0} y={0} radius={rPipe} fill="#06b6d4" stroke="#ffffff" strokeWidth={0.8} />
          <Circle x={innerW * 0.28} y={0} radius={rPipe} fill="#3b82f6" stroke="#ffffff" strokeWidth={0.8} />
        </Group>
      );
    }

    case 'electrical_panel':
      return (
        <Group>
          {/* Powder-coated steel MDB cabinet */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e2e8f0" stroke="#334155" strokeWidth={1.9} cornerRadius={2} />
          {/* Recessed dark DIN breaker bay */}
          <Rect x={-w * 0.38} y={-h * 0.3} width={w * 0.54} height={h * 0.6} fill="#1e293b" stroke="#475569" strokeWidth={0.8} cornerRadius={1} />
          {/* Main red MCCB + row of MCB toggles */}
          <Rect x={-w * 0.33} y={-h * 0.2} width={Math.max(3, w * 0.14)} height={h * 0.4} fill="#dc2626" />
          <Line points={[-w * 0.12, -h * 0.18, -w * 0.12, h * 0.18]} stroke="#e2e8f0" strokeWidth={1.4} />
          <Line points={[-w * 0.02, -h * 0.18, -w * 0.02, h * 0.18]} stroke="#e2e8f0" strokeWidth={1.4} />
          <Line points={[w * 0.08, -h * 0.18, w * 0.08, h * 0.18]} stroke="#e2e8f0" strokeWidth={1.4} />
          {/* 3-phase R/Y/G pilot LEDs + crisp DB ⚡ schematic badge */}
          <Circle x={w * 0.3} y={-h * 0.22} radius={1.6} fill="#ef4444" />
          <Circle x={w * 0.3} y={0} radius={1.6} fill="#f59e0b" />
          <Circle x={w * 0.3} y={h * 0.22} radius={1.6} fill="#22c55e" />
          <Text
            x={-w / 2}
            y={h * 0.26}
            width={w * 0.78}
            align="center"
            text="DB ⚡"
            fontSize={Math.max(6.5, Math.min(8.5, h * 0.26))}
            fontStyle="bold"
            fill="#0f172a"
          />
        </Group>
      );

    case 'grounding_point':
      return (
        <Group>
          {/* Heavy inspection pit frame */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#ecfdf5" stroke="#047857" strokeWidth={1.8} cornerRadius={3} />
          {/* Solid copper Main Earthing Bar (MEB) */}
          <Rect x={-w * 0.36} y={-h * 0.32} width={w * 0.72} height={Math.max(3.2, h * 0.18)} fill="#d97706" stroke="#78350f" strokeWidth={0.8} cornerRadius={1} />
          {/* 3 brass/PE terminal clamps */}
          <Circle x={-w * 0.22} y={-h * 0.23} radius={1.3} fill="#facc15" stroke="#0f172a" strokeWidth={0.5} />
          <Circle x={0} y={-h * 0.23} radius={1.3} fill="#16a34a" stroke="#0f172a" strokeWidth={0.5} />
          <Circle x={w * 0.22} y={-h * 0.23} radius={1.3} fill="#facc15" stroke="#0f172a" strokeWidth={0.5} />
          {/* Crisp IEC earthing symbol */}
          <Line points={[0, -h * 0.12, 0, h * 0.08]} stroke="#047857" strokeWidth={1.9} />
          <Line points={[-w * 0.26, h * 0.08, w * 0.26, h * 0.08]} stroke="#047857" strokeWidth={1.9} />
          <Line points={[-w * 0.16, h * 0.2, w * 0.16, h * 0.2]} stroke="#047857" strokeWidth={1.7} />
          <Line points={[-w * 0.08, h * 0.31, w * 0.08, h * 0.31]} stroke="#047857" strokeWidth={1.5} />
        </Group>
      );

    case 'hvac_unit': {
      const fanCount = w >= 62 ? 2 : 1;
      const fanR = Math.max(5.5, Math.min(h * 0.36, (w / fanCount) * 0.34));
      return (
        <Group>
          {/* Galvanized steel condenser housing */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} cornerRadius={3.5} fill="#e2e8f0" stroke="#334155" strokeWidth={1.8} />
          {/* Copper condenser coil fin strip along back edge */}
          <Rect x={-w / 2 + 2.5} y={-h / 2 + 2} width={w - 5} height={3} fill="#b45309" opacity={0.75} />
          {/* Top exhaust fan shroud(s) with 4 industrial blades + wire grille */}
          {Array.from({ length: fanCount }, (_, fIdx) => {
            const cx = fanCount === 2 ? (fIdx === 0 ? -w * 0.23 : w * 0.23) : 0;
            const cy = 1.5;
            return (
              <Group key={`fan-${fIdx}`} x={cx} y={cy}>
                <Circle radius={fanR} fill="#0f172a" stroke="#475569" strokeWidth={1.5} />
                <Circle radius={fanR * 0.62} stroke="#475569" strokeWidth={0.7} />
                <Line points={[-fanR * 0.8, -fanR * 0.22, fanR * 0.8, fanR * 0.22]} stroke="#cbd5e1" strokeWidth={2.1} lineCap="round" />
                <Line points={[fanR * 0.22, -fanR * 0.8, -fanR * 0.22, fanR * 0.8]} stroke="#cbd5e1" strokeWidth={2.1} lineCap="round" />
                <Circle radius={Math.max(1.8, fanR * 0.24)} fill="#38bdf8" stroke="#0f172a" strokeWidth={0.8} />
              </Group>
            );
          })}
        </Group>
      );
    }

    case 'fire_safety': {
      const rReel = Math.max(4, Math.min(w, h) * 0.24);
      return (
        <Group>
          {/* Crimson enameled steel fire hose & extinguisher cabinet */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} cornerRadius={3} fill="#dc2626" stroke="#7f1d1d" strokeWidth={1.9} />
          {/* Glazed hose reel bay */}
          <Rect x={-w * 0.38} y={-h * 0.36} width={w * 0.76} height={h * 0.72} cornerRadius={2} fill="#fef2f2" stroke="#991b1b" strokeWidth={0.9} />
          {/* Coiled red fire hose drum reel + brass nozzle */}
          <Circle x={-w * 0.08} y={0} radius={rReel} fill="#dc2626" stroke="#991b1b" strokeWidth={1.1} />
          <Circle x={-w * 0.08} y={0} radius={rReel * 0.45} fill="#ffffff" stroke="#b91c1c" strokeWidth={0.8} />
          <Line points={[w * 0.04, 0, w * 0.28, h * 0.2]} stroke="#d97706" strokeWidth={1.6} lineCap="round" />
          {/* Compact extinguisher badge */}
          <Circle x={w * 0.22} y={-h * 0.14} radius={Math.max(1.8, rReel * 0.38)} fill="#ef4444" stroke="#7f1d1d" strokeWidth={0.7} />
        </Group>
      );
    }

    case 'restroom': {
      // Full architectural restroom room matching FloorRoom wall construction:
      // solid black perimeter structural walls + real integrated doorway opening & swing arc + ceramic tile floor + WC stalls + vanity sink(s)
      const hasWalls = sym.hasRestroomWalls !== false;
      const wallT = hasWalls ? Math.max(2.6, Math.min(4.2, Math.min(w, h) * 0.06)) : 0;
      const innerL = -w / 2 + wallT;
      const innerR = w / 2 - wallT;
      const innerT = -h / 2 + wallT;
      const innerB = h / 2 - wallT;
      const innerW = Math.max(12, innerR - innerL);
      const innerH = Math.max(10, innerB - innerT);

      const splitX = innerL + innerW * 0.58;
      const stallCount = innerW >= 74 ? 2 : 1;
      const stallZoneW = Math.max(10, splitX - (innerL + 1.5));
      const singleStallW = stallZoneW / stallCount;
      const vanityX = splitX + 2.4;
      const vanityW = Math.max(6, innerR - 1.5 - vanityX);
      const vanityD = Math.min(13, Math.max(7, innerH * 0.3));
      const pitch = Math.max(9, Math.min(14, Math.round(Math.min(innerW, innerH) / 4)));
      const roomWallStroke = isSelected ? '#0284c7' : '#000000';
      const doorSide = sym.restroomDoorSide ?? 'bottom';
      const doorSwing = sym.restroomDoorSwing ?? 'inward';

      // Compute integrated entry doorway geometry along the chosen perimeter wall
      const doorSpan =
        doorSide === 'bottom' || doorSide === 'top'
          ? Math.max(12, Math.min(24, innerW * 0.36))
          : Math.max(12, Math.min(22, innerH * 0.38));

      const doorGeom = (() => {
        if (!hasWalls) return null;
        const doorStroke = isSelected ? '#0284c7' : '#78350f';
        const arcStroke = isSelected ? '#0ea5e9' : '#b45309';
        if (doorSide === 'bottom' || doorSide === 'top') {
          const yEdge = doorSide === 'bottom' ? h / 2 : -h / 2;
          const minCx = innerL + doorSpan / 2 + 2;
          const maxCx = innerR - doorSpan / 2 - 2;
          const ox = Math.max(minCx, Math.min(maxCx, innerL + innerW * 0.72));
          const x0 = ox - doorSpan / 2;
          const x1 = ox + doorSpan / 2;
          const dirY =
            doorSide === 'bottom'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          const arcRot = dirY < 0 ? 180 : 90;
          return {
            doorStroke,
            arcStroke,
            breakPts: [x0, yEdge, x1, yEdge],
            jambA: [x0, yEdge - wallT * 0.85, x0, yEdge + wallT * 0.85],
            jambB: [x1, yEdge - wallT * 0.85, x1, yEdge + wallT * 0.85],
            hingeX: x1,
            hingeY: yEdge,
            leafPts: [x1, yEdge, x1, yEdge + dirY * doorSpan],
            arcRot,
          };
        }
        const xEdge = doorSide === 'right' ? w / 2 : -w / 2;
        const minCy = innerT + doorSpan / 2 + 2;
        const maxCy = innerB - doorSpan / 2 - 2;
        const oy = Math.max(minCy, Math.min(maxCy, innerT + innerH * 0.68));
        const y0 = oy - doorSpan / 2;
        const y1 = oy + doorSpan / 2;
        const dirX =
          doorSide === 'right'
            ? doorSwing === 'inward'
              ? -1
              : 1
            : doorSwing === 'inward'
            ? 1
            : -1;
        const arcRot = dirX < 0 ? 180 : 270;
        return {
          doorStroke,
          arcStroke,
          breakPts: [xEdge, y0, xEdge, y1],
          jambA: [xEdge - wallT * 0.85, y0, xEdge + wallT * 0.85, y0],
          jambB: [xEdge - wallT * 0.85, y1, xEdge + wallT * 0.85, y1],
          hingeX: xEdge,
          hingeY: y1,
          leafPts: [xEdge, y1, xEdge + dirX * doorSpan, y1],
          arcRot,
        };
      })();

      return (
        <Group>
          {/* Solid Structural Perimeter Wall Core (matching FloorRoom architecture) */}
          {hasWalls ? (
            <>
              <Rect
                x={-w / 2}
                y={-h / 2}
                width={w}
                height={h}
                cornerRadius={2}
                fill="#e2e8f0"
                stroke={roomWallStroke}
                strokeWidth={isSelected ? 3.2 : 2.6}
              />
              {/* Aqua-white ceramic wet tile interior floor inset inside the 4 walls */}
              <Rect
                x={innerL}
                y={innerT}
                width={innerW}
                height={innerH}
                fill="#f0fdfa"
                stroke="#475569"
                strokeWidth={0.85}
              />
            </>
          ) : (
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              cornerRadius={2}
              fill="#f0fdfa"
              stroke={isSelected ? '#0284c7' : '#0f766e'}
              strokeWidth={1.8}
            />
          )}

          {/* Tile grout grid strictly inside interior floor */}
          {Array.from({ length: Math.max(0, Math.floor((innerW - 2) / pitch)) }, (_, idx) => {
            const gx = innerL + pitch * (idx + 1);
            if (gx >= innerR - 1.5) return null;
            return (
              <Line
                key={`vg-${idx}`}
                points={[gx, innerT + 1, gx, innerB - 1]}
                stroke="#ccfbf1"
                strokeWidth={0.7}
              />
            );
          })}
          {Array.from({ length: Math.max(0, Math.floor((innerH - 2) / pitch)) }, (_, idx) => {
            const gy = innerT + pitch * (idx + 1);
            if (gy >= innerB - 1.5) return null;
            return (
              <Line
                key={`hg-${idx}`}
                points={[innerL + 1, gy, innerR - 1, gy]}
                stroke="#ccfbf1"
                strokeWidth={0.7}
              />
            );
          })}

          {/* Back sanitary wet-plumbing wall chase strip along interior -Y wall */}
          <Rect x={innerL} y={innerT} width={innerW} height={2.6} fill="#0369a1" opacity={0.72} />

          {/* Privacy HPL cubicle partition(s) */}
          <Rect
            x={splitX - 1.1}
            y={innerT + 2.6}
            width={2.2}
            height={innerH * 0.56}
            fill="#64748b"
          />
          {stallCount === 2 && (
            <Rect
              x={innerL + 1.5 + stallZoneW / 2 - 0.9}
              y={innerT + 2.6}
              width={1.8}
              height={innerH * 0.56}
              fill="#64748b"
            />
          )}

          {/* Top-down porcelain WC toilet(s): tank + curved seat bowl */}
          {Array.from({ length: stallCount }, (_, st) => {
            const cx = innerL + 1.5 + (st + 0.5) * singleStallW;
            const tankW = Math.min(10.5, singleStallW * 0.5);
            const bowlR = Math.min(4.8, tankW * 0.48);
            return (
              <Group key={`wc-${st}`}>
                <Rect
                  x={cx - tankW / 2}
                  y={innerT + 3.4}
                  width={tankW}
                  height={4}
                  fill="#ffffff"
                  stroke="#475569"
                  strokeWidth={0.95}
                  cornerRadius={1}
                />
                <Circle
                  x={cx}
                  y={innerT + 7.2 + bowlR * 0.85}
                  radius={bowlR}
                  fill="#ffffff"
                  stroke="#475569"
                  strokeWidth={1}
                />
                <Circle
                  x={cx}
                  y={innerT + 7.2 + bowlR * 0.85}
                  radius={bowlR * 0.52}
                  fill="#bae6fd"
                  stroke="#0284c7"
                  strokeWidth={0.65}
                />
              </Group>
            );
          })}

          {/* Marble vanity counter + recessed washbasin sink + chrome tap */}
          {vanityW >= 7 && (
            <Group>
              <Rect
                x={vanityX}
                y={innerT + 2.6}
                width={vanityW}
                height={vanityD}
                fill="#ffffff"
                stroke="#475569"
                strokeWidth={1.0}
                cornerRadius={1}
              />
              <Rect
                x={vanityX + vanityW * 0.16}
                y={innerT + 2.6 + vanityD * 0.24}
                width={vanityW * 0.68}
                height={vanityD * 0.58}
                fill="#e0f2fe"
                stroke="#0284c7"
                strokeWidth={0.85}
                cornerRadius={3}
              />
              <Circle
                x={vanityX + vanityW / 2}
                y={innerT + 4.4}
                radius={1.15}
                fill="#64748b"
              />
            </Group>
          )}

          {/* Integrated Architectural Entry Doorway (wall break + jambs + swung door leaf + 90° swing arc) */}
          {doorGeom && (
            <Group>
              {/* Clean wall break cutting right through the solid room wall */}
              <Line
                points={doorGeom.breakPts}
                stroke="#f0fdfa"
                strokeWidth={wallT * 2.25}
                lineCap="butt"
              />
              {/* Subtle threshold line */}
              <Line
                points={doorGeom.breakPts}
                stroke="#94a3b8"
                strokeWidth={1}
                dash={[2.5, 2.5]}
              />
              {/* Door frame jamb ticks */}
              <Line
                points={doorGeom.jambA}
                stroke={doorGeom.doorStroke}
                strokeWidth={2}
                lineCap="round"
              />
              <Line
                points={doorGeom.jambB}
                stroke={doorGeom.doorStroke}
                strokeWidth={2}
                lineCap="round"
              />
              {/* 90° quarter-circle swing arc */}
              <Arc
                x={doorGeom.hingeX}
                y={doorGeom.hingeY}
                innerRadius={doorSpan}
                outerRadius={doorSpan}
                angle={90}
                rotation={doorGeom.arcRot}
                stroke={doorGeom.arcStroke}
                strokeWidth={1.2}
                dash={[3.5, 2.5]}
              />
              {/* Architectural door leaf */}
              <Line
                points={doorGeom.leafPts}
                stroke={doorGeom.doorStroke}
                strokeWidth={2.2}
                lineCap="round"
              />
            </Group>
          )}
        </Group>
      );
    }

    case 'gypsum_partition': {
      // Architectural Gypsum Board Partition (فواصل جبسية):
      // Supports:
      // 1) 'wall': linear drywall partition
      // 2) 'enclosure': gypsum room (with door, open entrance without door, or fully closed room without door)
      // 3) 'divider_screen': privacy screen / multi-workzone barrier (straight, L, T, Cross +, or 2..6 bays)
      const cfg = resolveGypsumConfig(sym);
      const { layout, style: gStyle, doorMode, doorSide, doorSwing, dividerShape, workZonesCount } = cfg;
      const isGlassTop = gStyle === 'glass_top';
      const isHalf = gStyle === 'half_height';
      const wallStroke = isSelected ? '#0284c7' : isGlassTop ? '#0369a1' : '#475569';
      const coreFill = isGlassTop ? '#f0f9ff' : isHalf ? '#fefce8' : '#f8fafc';

      if (layout === 'wall') {
        const studStep = Math.max(10, Math.min(18, Math.round(w / 6)));
        const zigPts: number[] = [];
        const padX = 4;
        const innerY = Math.max(2, h / 2 - 2.5);
        for (let x = -w / 2 + padX, idx = 0; x <= w / 2 - padX; x += studStep / 2, idx += 1) {
          zigPts.push(x, idx % 2 === 0 ? -innerY : innerY);
        }
        return (
          <Group>
            {/* Double gypsum drywall board body */}
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              cornerRadius={1.5}
              fill={coreFill}
              stroke={wallStroke}
              strokeWidth={isSelected ? 2 : 1.5}
              dash={isHalf ? [5, 3] : undefined}
            />
            {/* Acoustic wool / metal stud diagonal hatch inside gypsum cavity */}
            {zigPts.length >= 4 && (
              <Line
                points={zigPts}
                stroke={isGlassTop ? '#38bdf8' : '#94a3b8'}
                strokeWidth={0.85}
                lineJoin="round"
              />
            )}
            {/* Optional glass transom centerline */}
            {isGlassTop && (
              <Line
                points={[-w / 2 + 3, 0, w / 2 - 3, 0]}
                stroke="#0284c7"
                strokeWidth={1.6}
                dash={[6, 3]}
              />
            )}
            {/* Anodized aluminum end channels */}
            <Rect x={-w / 2} y={-h / 2} width={3.2} height={h} fill="#334155" />
            <Rect x={w / 2 - 3.2} y={-h / 2} width={3.2} height={h} fill="#334155" />
          </Group>
        );
      }

      if (layout === 'divider_screen') {
        const divGeom = buildGypsumDividerGeometry(w, h, dividerShape, workZonesCount);
        const zoneTints = [
          'rgba(241, 245, 249, 0.52)',
          'rgba(224, 242, 254, 0.42)',
          'rgba(240, 253, 250, 0.48)',
          'rgba(254, 249, 195, 0.36)',
        ];
        return (
          <Group>
            {/* Subtle dashed outer workspace boundary for clear selection & zone awareness */}
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              cornerRadius={3}
              fill="rgba(248, 250, 252, 0.16)"
              stroke={isSelected ? '#0284c7' : '#cbd5e1'}
              strokeWidth={isSelected ? 1.4 : 0.8}
              dash={[4, 4]}
            />
            {/* Individual separated workzone floor pads & labels */}
            {divGeom.zones.map((z, idx) => (
              <Group key={`gyp-zone-${idx}`} listening={false}>
                <Rect
                  x={z.x}
                  y={z.y}
                  width={z.width}
                  height={z.height}
                  cornerRadius={2}
                  fill={zoneTints[idx % zoneTints.length]}
                />
                {z.width >= 26 && z.height >= 16 && (
                  <Text
                    x={z.x + 2}
                    y={z.y + z.height / 2 - 4.5}
                    width={z.width - 4}
                    text={z.labelAr}
                    fontSize={Math.max(6.5, Math.min(8.5, z.width * 0.16))}
                    fontStyle="bold"
                    fontFamily="Arial, Tahoma, sans-serif"
                    fill={isGlassTop ? '#0369a1' : '#475569'}
                    align="center"
                  />
                )}
              </Group>
            ))}
            {/* Gypsum screen/barrier wall segments */}
            {divGeom.segments.map((seg, idx) => {
              const isHoriz = Math.abs(seg.y2 - seg.y1) <= Math.abs(seg.x2 - seg.x1);
              const rx = isHoriz ? Math.min(seg.x1, seg.x2) : seg.x1 - seg.thickness / 2;
              const ry = isHoriz ? seg.y1 - seg.thickness / 2 : Math.min(seg.y1, seg.y2);
              const rw = isHoriz ? Math.abs(seg.x2 - seg.x1) : seg.thickness;
              const rh = isHoriz ? seg.thickness : Math.abs(seg.y2 - seg.y1);
              return (
                <Group key={`gyp-seg-${idx}`}>
                  <Rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    cornerRadius={1.5}
                    fill={coreFill}
                    stroke={wallStroke}
                    strokeWidth={isSelected ? 1.8 : 1.35}
                    dash={isHalf ? [5, 2.5] : undefined}
                  />
                  {isGlassTop && (
                    <Line
                      points={[seg.x1, seg.y1, seg.x2, seg.y2]}
                      stroke="#0284c7"
                      strokeWidth={1.3}
                      dash={[5, 3]}
                    />
                  )}
                </Group>
              );
            })}
            {/* Anodized aluminum vertical posts at junctions and ends */}
            {divGeom.posts.map((pt, idx) => {
              const ps = Math.max(3.6, divGeom.thickness * 0.92);
              return (
                <Rect
                  key={`gyp-post-${idx}`}
                  x={pt.x - ps / 2}
                  y={pt.y - ps / 2}
                  width={ps}
                  height={ps}
                  cornerRadius={1}
                  fill="#334155"
                />
              );
            })}
          </Group>
        );
      }

      // Enclosed 4-wall Gypsum Partition Room / Cubicle ('enclosure')
      const wallT = Math.max(3, Math.min(4.6, Math.min(w, h) * 0.05));
      const innerL = -w / 2 + wallT;
      const innerR = w / 2 - wallT;
      const innerT = -h / 2 + wallT;
      const innerB = h / 2 - wallT;
      const innerW = Math.max(12, innerR - innerL);
      const innerH = Math.max(10, innerB - innerT);
      const doorSpan =
        doorSide === 'bottom' || doorSide === 'top'
          ? Math.max(14, Math.min(26, innerW * 0.34))
          : Math.max(14, Math.min(24, innerH * 0.34));

      const studTickCountX = Math.max(2, Math.floor(w / 20));
      const studTickCountY = Math.max(2, Math.floor(h / 20));

      const doorGeom = (() => {
        const doorStroke = isSelected ? '#0284c7' : '#334155';
        const arcStroke = isSelected ? '#0ea5e9' : '#64748b';
        if (doorSide === 'bottom' || doorSide === 'top') {
          const yEdge = doorSide === 'bottom' ? h / 2 : -h / 2;
          const x0 = -doorSpan / 2;
          const x1 = doorSpan / 2;
          const dirY =
            doorSide === 'bottom'
              ? doorSwing === 'inward'
                ? -1
                : 1
              : doorSwing === 'inward'
              ? 1
              : -1;
          return {
            doorStroke,
            arcStroke,
            breakPts: [x0, yEdge, x1, yEdge],
            jambA: [x0, yEdge - wallT * 0.9, x0, yEdge + wallT * 0.9],
            jambB: [x1, yEdge - wallT * 0.9, x1, yEdge + wallT * 0.9],
            hingeX: x1,
            hingeY: yEdge,
            leafPts: [x1, yEdge, x1, yEdge + dirY * doorSpan],
            arcRot: dirY < 0 ? 180 : 90,
          };
        }
        const xEdge = doorSide === 'right' ? w / 2 : -w / 2;
        const y0 = -doorSpan / 2;
        const y1 = doorSpan / 2;
        const dirX =
          doorSide === 'right'
            ? doorSwing === 'inward'
              ? -1
              : 1
            : doorSwing === 'inward'
            ? 1
            : -1;
        return {
          doorStroke,
          arcStroke,
          breakPts: [xEdge, y0, xEdge, y1],
          jambA: [xEdge - wallT * 0.9, y0, xEdge + wallT * 0.9, y0],
          jambB: [xEdge - wallT * 0.9, y1, xEdge + wallT * 0.9, y1],
          hingeX: xEdge,
          hingeY: y1,
          leafPts: [xEdge, y1, xEdge + dirX * doorSpan, y1],
          arcRot: dirX < 0 ? 180 : 270,
        };
      })();

      const cornerBadge =
        doorMode === 'none'
          ? 'غرفة جبس (بدون باب)'
          : doorMode === 'open_entry'
          ? 'غرفة جبس (فتحة مفتوحة)'
          : isGlassTop
          ? 'جبس + زجاج'
          : isHalf
          ? 'فاصل نصفي'
          : 'غرفة جبس بورد';

      return (
        <Group>
          {/* Gypsum drywall outer perimeter band (visually distinct from heavy solid black masonry room walls) */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            cornerRadius={2}
            fill={coreFill}
            stroke={wallStroke}
            strokeWidth={isSelected ? 2.4 : 1.7}
            dash={isHalf ? [6, 3] : [9, 2.5]}
          />
          {/* Clean translucent interior workspace floor inside gypsum partitions */}
          <Rect
            x={innerL}
            y={innerT}
            width={innerW}
            height={innerH}
            fill={isGlassTop ? 'rgba(240, 249, 255, 0.55)' : 'rgba(248, 250, 252, 0.72)'}
            stroke={isGlassTop ? '#38bdf8' : '#94a3b8'}
            strokeWidth={0.95}
          />
          {/* Drywall metal stud ticks along horizontal & vertical gypsum walls */}
          {Array.from({ length: studTickCountX }, (_, idx) => {
            const tx = -w / 2 + ((idx + 1) * w) / (studTickCountX + 1);
            return (
              <Group key={`gst-x-${idx}`}>
                <Line points={[tx, -h / 2, tx, innerT]} stroke="#94a3b8" strokeWidth={0.85} />
                <Line points={[tx, innerB, tx, h / 2]} stroke="#94a3b8" strokeWidth={0.85} />
              </Group>
            );
          })}
          {Array.from({ length: studTickCountY }, (_, idx) => {
            const ty = -h / 2 + ((idx + 1) * h) / (studTickCountY + 1);
            return (
              <Group key={`gst-y-${idx}`}>
                <Line points={[-w / 2, ty, innerL, ty]} stroke="#94a3b8" strokeWidth={0.85} />
                <Line points={[innerR, ty, w / 2, ty]} stroke="#94a3b8" strokeWidth={0.85} />
              </Group>
            );
          })}
          {/* 4 Anodized Aluminum Corner Posts */}
          <Rect x={-w / 2} y={-h / 2} width={wallT} height={wallT} fill="#334155" />
          <Rect x={innerR} y={-h / 2} width={wallT} height={wallT} fill="#334155" />
          <Rect x={-w / 2} y={innerB} width={wallT} height={wallT} fill="#334155" />
          <Rect x={innerR} y={innerB} width={wallT} height={wallT} fill="#334155" />
          {/* Subtle architectural gypsum label badge inside corner */}
          {innerW >= 54 && innerH >= 32 && (
            <Text
              x={innerL + 4}
              y={innerT + 3}
              width={innerW - 8}
              text={cornerBadge}
              fontSize={7.5}
              fontStyle="bold"
              fontFamily="Arial, Tahoma, sans-serif"
              fill={isGlassTop ? '#0369a1' : '#64748b'}
              align="right"
              listening={false}
            />
          )}
          {/* Doorway Opening (only rendered when doorMode !== 'none'; swing leaf only when doorMode === 'door') */}
          {doorMode !== 'none' && (
            <Group>
              <Line
                points={doorGeom.breakPts}
                stroke="#ffffff"
                strokeWidth={wallT * 2.2}
                lineCap="butt"
              />
              <Line
                points={doorGeom.breakPts}
                stroke="#cbd5e1"
                strokeWidth={1}
                dash={[2.5, 2.5]}
              />
              <Line points={doorGeom.jambA} stroke={doorGeom.doorStroke} strokeWidth={1.8} lineCap="round" />
              <Line points={doorGeom.jambB} stroke={doorGeom.doorStroke} strokeWidth={1.8} lineCap="round" />
              {doorMode === 'door' && (
                <>
                  <Arc
                    x={doorGeom.hingeX}
                    y={doorGeom.hingeY}
                    innerRadius={doorSpan}
                    outerRadius={doorSpan}
                    angle={90}
                    rotation={doorGeom.arcRot}
                    stroke={doorGeom.arcStroke}
                    strokeWidth={1.1}
                    dash={[3.5, 2.5]}
                  />
                  <Line
                    points={doorGeom.leafPts}
                    stroke={doorGeom.doorStroke}
                    strokeWidth={2}
                    lineCap="round"
                  />
                </>
              )}
            </Group>
          )}
        </Group>
      );
    }
  }
}
