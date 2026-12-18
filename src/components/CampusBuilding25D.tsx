import React from 'react';
import { Circle as KonvaCircle, Group, Line, Rect, Text } from 'react-konva';
import { BuildingCampusBlock, BuildingCampusNode } from '../utils/campusLayout';

interface CampusBuilding25DProps {
  block: BuildingCampusBlock;
  isSelected: boolean;
  canDesign: boolean;
  toolMode: 'select' | 'drawLink';
  drawSourceNode: BuildingCampusNode | null;
  onSelectBuilding: (subId: string) => void;
  onToggleCutaway: (subId: string) => void;
  onNodeClick: (node: BuildingCampusNode) => void;
  onDragMove: (subId: string, x: number, y: number) => void;
  onDragEnd: (subId: string, x: number, y: number) => void;
}

export const CampusBuilding25D: React.FC<CampusBuilding25DProps> = ({
  block,
  isSelected,
  canDesign,
  toolMode,
  drawSourceNode,
  onSelectBuilding,
  onToggleCutaway,
  onNodeClick,
  onDragMove,
  onDragEnd,
}) => {
  const { width: w, height: h, preset, isoDepthX: dx, isoDepthY: dy, isCutaway } = block;
  const strokeColor = isSelected ? '#0ea5e9' : preset.borderStroke;
  const strokeWidth = isSelected ? 3 : 2;

  const renderNodeChip = (
    node: BuildingCampusNode,
    chipX: number,
    chipY: number,
    chipW: number,
    chipH: number
  ) => {
    const isDraftSrc = drawSourceNode?.element.id === node.element.id;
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
    const typeDotColor =
      node.element.type === 'fiber'
        ? '#d97706'
        : node.element.type === 'rack'
        ? '#475569'
        : '#0284c7';

    return (
      <Group
        key={node.element.id}
        x={chipX}
        y={chipY}
        onClick={(e) => {
          e.cancelBubble = true;
          onNodeClick(node);
        }}
      >
        <Rect
          width={chipW}
          height={chipH}
          fill={chipBg}
          stroke={chipBorder}
          strokeWidth={isDraftSrc || isValidTarget ? 2.2 : 1.3}
          cornerRadius={6}
        />
        <KonvaCircle
          x={chipW - 10}
          y={chipH / 2}
          radius={3.5}
          fill={typeDotColor}
          listening={false}
        />
        <Text
          x={isCutaway ? 8 : 74}
          y={Math.round((chipH - 11) / 2)}
          width={isCutaway ? chipW - 26 : chipW - 92}
          text={node.element.name}
          fontFamily="Arial, Tahoma, sans-serif"
          fontSize={10.5}
          fontStyle="bold"
          fill="#0f172a"
          align="right"
          ellipsis
          listening={false}
        />
        {!isCutaway && (
          <Text
            x={8}
            y={Math.round((chipH - 10) / 2)}
            width={64}
            text={node.floor.name}
            fontFamily="Arial, Tahoma, sans-serif"
            fontSize={9.5}
            fontStyle="bold"
            fill="#475569"
            align="left"
            ellipsis
            listening={false}
          />
        )}
      </Group>
    );
  };

  // Facade geometry for exterior 2.5D mode
  const headerH = 42;
  const storyUnitH =
    block.resolvedStyle === 'high_rise'
      ? 28
      : block.resolvedStyle === 'annex_hall'
      ? 40
      : 32;
  const facadeBodyH = Math.max(58, Math.min(200, block.visualFloorsCount * storyUnitH));
  const trayTopY = headerH + facadeBodyH + 14;

  // Render exterior architectural windows per story
  const renderExteriorFacade = () => {
    const stories = Math.max(1, block.visualFloorsCount);
    const storyH = facadeBodyH / stories;
    const windowCols =
      block.resolvedStyle === 'high_rise'
        ? 6
        : block.resolvedStyle === 'annex_hall'
        ? 4
        : 5;
    const padX = 14;
    const gapX = block.resolvedStyle === 'high_rise' ? 5 : 8;
    const winW = (w - padX * 2 - gapX * (windowCols - 1)) / windowCols;
    const winH = Math.max(10, Math.min(18, storyH - 10));

    return (
      <Group listening={false}>
        {/* Main Facade Backing */}
        <Rect
          x={0}
          y={headerH}
          width={w}
          height={facadeBodyH}
          fill={preset.facadeFill}
        />

        {/* Story Bands & Architectural Windows */}
        {Array.from({ length: stories }).map((_, sIdx) => {
          const sy = headerH + sIdx * storyH;
          const isGround = sIdx === stories - 1;
          const isAlt = sIdx % 2 === 1;
          const winY = sy + Math.max(4, (storyH - winH) / 2);

          return (
            <Group key={`story-${sIdx}`}>
              {isAlt && (
                <Rect
                  x={1}
                  y={sy}
                  width={w - 2}
                  height={storyH}
                  fill={preset.facadeAltFill}
                  opacity={0.55}
                />
              )}

              {/* Floor Slab Ledge Line */}
              {sIdx > 0 && (
                <Line
                  points={[2, sy, w - 2, sy]}
                  stroke={preset.borderStroke}
                  opacity={0.28}
                  strokeWidth={1.2}
                />
              )}

              {/* Windows */}
              {Array.from({ length: windowCols }).map((__, cIdx) => {
                // Leave center slot open on ground floor for architectural entrance lobby
                const isEntranceCol =
                  isGround &&
                  (cIdx === Math.floor(windowCols / 2) ||
                    (windowCols % 2 === 0 && cIdx === Math.floor(windowCols / 2) - 1));
                const wx = padX + cIdx * (winW + gapX);

                if (isEntranceCol) {
                  return null;
                }

                return (
                  <Group key={`win-${sIdx}-${cIdx}`}>
                    <Rect
                      x={wx}
                      y={winY}
                      width={winW}
                      height={winH}
                      fill={preset.windowFill}
                      opacity={block.resolvedStyle === 'high_rise' ? 0.42 : 0.34}
                      stroke={preset.windowStroke}
                      strokeWidth={0.9}
                      cornerRadius={2}
                    />
                    {/* Crisp Glass Reflection Highlight */}
                    <Line
                      points={[wx + 3, winY + 2.5, wx + winW - 3, winY + 2.5]}
                      stroke="#ffffff"
                      opacity={0.75}
                      strokeWidth={1.2}
                    />
                  </Group>
                );
              })}

              {/* Ground Floor Main Entrance Canopy & Door */}
              {isGround && (() => {
                const doorW = block.resolvedStyle === 'annex_hall' ? 62 : 44;
                const doorH = Math.min(storyH - 3, 24);
                const doorX = (w - doorW) / 2;
                const doorY = sy + storyH - doorH;
                return (
                  <Group>
                    <Rect
                      x={doorX - 4}
                      y={doorY - 3}
                      width={doorW + 8}
                      height={4}
                      fill={preset.headerFill}
                      cornerRadius={2}
                    />
                    <Rect
                      x={doorX}
                      y={doorY}
                      width={doorW}
                      height={doorH}
                      fill="#1e293b"
                      opacity={0.85}
                      cornerRadius={[3, 3, 0, 0]}
                    />
                    <Line
                      points={[doorX + doorW / 2, doorY, doorX + doorW / 2, doorY + doorH]}
                      stroke="#94a3b8"
                      strokeWidth={1}
                    />
                  </Group>
                );
              })()}
            </Group>
          );
        })}

        {/* Core Hub Fiber Vent & Accent Bar */}
        {block.resolvedStyle === 'core_hub' && (
          <Rect
            x={0}
            y={headerH}
            width={5}
            height={facadeBodyH}
            fill={preset.accentFill}
          />
        )}

        {/* Demarcation / Building Entry Box Badge on Facade Bottom */}
        <Group x={8} y={headerH + facadeBodyH - 15}>
          <Rect
            width={42}
            height={13}
            fill="#fef3c7"
            stroke="#d97706"
            strokeWidth={1}
            cornerRadius={3}
          />
          <Text
            x={0}
            y={2}
            width={42}
            text="ER / NID"
            fontFamily="Arial, Tahoma, sans-serif"
            fontSize={7.5}
            fontStyle="bold"
            fill="#92400e"
            align="center"
          />
        </Group>

        {/* Ground Plinth Separator above Equipment Tray */}
        <Rect
          x={0}
          y={headerH + facadeBodyH}
          width={w}
          height={10}
          fill={preset.plinthFill}
        />
        <Line
          points={[0, headerH + facadeBodyH, w, headerH + facadeBodyH]}
          stroke={preset.borderStroke}
          strokeWidth={1.4}
        />
      </Group>
    );
  };

  // Render architectural Cutaway cross-section with stacked floor slabs & vertical riser
  const renderCutawayInterior = () => {
    const localRiserX = block.riserX - block.x;
    const localRiserTop = block.riserTopY - block.y;
    const localRiserBottom = block.riserBottomY - block.y;

    return (
      <Group>
        {/* Cutaway Interior Backdrop */}
        <Rect
          x={0}
          y={headerH}
          width={w}
          height={h - headerH}
          fill="#f8fafc"
          listening={false}
        />

        {/* Continuous Vertical Riser Shaft Conduit */}
        <Group listening={false}>
          <Rect
            x={localRiserX - 7}
            y={localRiserTop}
            width={14}
            height={Math.max(24, localRiserBottom - localRiserTop)}
            fill="#e0e7ff"
            stroke="#4f46e5"
            strokeWidth={1.3}
            cornerRadius={4}
          />
          <Line
            points={[localRiserX, localRiserTop + 4, localRiserX, localRiserBottom - 4]}
            stroke="#4338ca"
            strokeWidth={2.2}
            dash={[5, 3]}
          />
          {/* Ground Entry Demarcation Box at Base of Riser */}
          <Rect
            x={localRiserX - 11}
            y={localRiserBottom - 10}
            width={22}
            height={14}
            fill="#fef3c7"
            stroke="#d97706"
            strokeWidth={1.2}
            cornerRadius={3}
          />
          <Text
            x={localRiserX - 11}
            y={localRiserBottom - 7}
            width={22}
            text="ER"
            fontFamily="Arial, Tahoma, sans-serif"
            fontSize={8}
            fontStyle="bold"
            fill="#92400e"
            align="center"
          />
        </Group>

        {/* Stacked Floor Slabs (Top Floor -> Ground Floor) */}
        {block.floorBands.map((band, bIdx) => {
          const localBandY = band.bandY - block.y;
          const isGround = bIdx === block.floorBands.length - 1;
          return (
            <Group key={`band-${band.floor.id}`}>
              {/* Floor Interior Room Slab */}
              <Rect
                x={38}
                y={localBandY}
                width={w - 46}
                height={band.bandH}
                fill={isGround ? '#f1f5f9' : '#ffffff'}
                stroke="#cbd5e1"
                strokeWidth={1}
                cornerRadius={5}
                listening={false}
              />
              {/* Thick Concrete Floor Slab Floorplate */}
              <Rect
                x={6}
                y={localBandY + band.bandH - 3}
                width={w - 12}
                height={3.5}
                fill="#64748b"
                opacity={0.65}
                cornerRadius={1}
                listening={false}
              />
              {/* Floor Label Bar */}
              <Text
                x={44}
                y={localBandY + 4}
                width={w - 58}
                text={`${band.floor.name} (${band.nodes.length})`}
                fontFamily="Arial, Tahoma, sans-serif"
                fontSize={9.5}
                fontStyle="bold"
                fill={preset.headerFill}
                align="right"
                ellipsis
                listening={false}
              />

              {/* Floor's Switches / Racks / ODFs with internal branch connection to Vertical Riser */}
              {band.nodes.length === 0 ? (
                <Text
                  x={46}
                  y={localBandY + 22}
                  width={w - 60}
                  text="لا توجد سويتشات أو ألياف بهذا الدور"
                  fontFamily="Arial, Tahoma, sans-serif"
                  fontSize={9}
                  fill="#94a3b8"
                  align="center"
                  listening={false}
                />
              ) : (
                band.nodes.map((node) => {
                  const chipH = 24;
                  const chipX = 44;
                  const chipW = w - 54;
                  const chipY = node.slotY - block.y - chipH / 2;
                  const branchY = node.slotY - block.y;
                  return (
                    <Group key={`cut-node-${node.element.id}`}>
                      {/* Internal Feeder Line from Riser Shaft to Device */}
                      <Line
                        points={[localRiserX, branchY, chipX, branchY]}
                        stroke={node.element.type === 'fiber' ? '#d97706' : '#4f46e5'}
                        strokeWidth={1.8}
                        listening={false}
                      />
                      <KonvaCircle
                        x={localRiserX}
                        y={branchY}
                        radius={3}
                        fill={node.element.type === 'fiber' ? '#d97706' : '#4f46e5'}
                        stroke="#ffffff"
                        strokeWidth={1}
                        listening={false}
                      />
                      {renderNodeChip(node, chipX, chipY, chipW, chipH)}
                    </Group>
                  );
                })
              )}
            </Group>
          );
        })}

        {/* Cutaway Riser Footer Caption */}
        <Text
          x={40}
          y={h - 17}
          width={w - 50}
          text="⇅ مقطع داخلي: صاعد رأسي + توزيع الأدوار"
          fontFamily="Arial, Tahoma, sans-serif"
          fontSize={9}
          fontStyle="bold"
          fill="#4338ca"
          align="right"
          listening={false}
        />
      </Group>
    );
  };

  // Render Architectural Rooftop Details (Antenna, Penthouse, Skylights, Sloped Parapet)
  const renderRoofFeatures = () => {
    const roofCenterX = w / 2 + dx * 0.5;
    const roofCenterY = -dy * 0.55;

    if (preset.roofFeature === 'core_mast') {
      return (
        <Group listening={false}>
          {/* Twin HVAC / Server Cooling Units */}
          <Rect
            x={26}
            y={-dy * 0.72}
            width={24}
            height={11}
            fill="#64748b"
            stroke="#1e293b"
            strokeWidth={1}
            cornerRadius={2}
          />
          <Rect
            x={56}
            y={-dy * 0.72}
            width={24}
            height={11}
            fill="#64748b"
            stroke="#1e293b"
            strokeWidth={1}
            cornerRadius={2}
          />
          {/* Telecom / Fiber Core Rooftop Mast */}
          <Line
            points={[w - 38 + dx * 0.5, -dy * 0.5, w - 38 + dx * 0.5, -dy - 18]}
            stroke="#1e3a8a"
            strokeWidth={2.4}
            lineCap="round"
          />
          <Line
            points={[w - 46 + dx * 0.5, -dy - 10, w - 30 + dx * 0.5, -dy - 10]}
            stroke="#1e3a8a"
            strokeWidth={1.6}
          />
          <KonvaCircle
            x={w - 38 + dx * 0.5}
            y={-dy - 19}
            radius={3.5}
            fill="#f59e0b"
            stroke="#ffffff"
            strokeWidth={1}
          />
        </Group>
      );
    }

    if (preset.roofFeature === 'tower_penthouse') {
      const phW = Math.min(92, w * 0.34);
      const phH = 12;
      const phX = roofCenterX - phW / 2;
      const phY = roofCenterY - phH + 4;
      return (
        <Group listening={false}>
          <Rect
            x={phX}
            y={phY}
            width={phW}
            height={phH}
            fill="#e2e8f0"
            stroke={preset.roofTrimStroke}
            strokeWidth={1.2}
            cornerRadius={2}
          />
          <Line
            points={[phX + phW, phY, phX + phW + 10, phY - 6, phX + phW + 10, phY + phH - 6, phX + phW, phY + phH]}
            closed
            fill="#94a3b8"
            stroke={preset.roofTrimStroke}
            strokeWidth={1}
          />
          <Line
            points={[roofCenterX, phY, roofCenterX, phY - 12]}
            stroke="#0369a1"
            strokeWidth={1.8}
          />
        </Group>
      );
    }

    if (preset.roofFeature === 'hall_skylight') {
      return (
        <Group listening={false}>
          {[0.22, 0.48, 0.74].map((ratio, i) => (
            <Line
              key={`sky-${i}`}
              points={[
                w * ratio - 14,
                -3,
                w * ratio - 14 + dx * 0.65,
                -3 - dy * 0.65,
                w * ratio + 16 + dx * 0.65,
                -3 - dy * 0.65,
                w * ratio + 16,
                -3,
              ]}
              closed
              fill="#fef9c3"
              stroke="#b45309"
              strokeWidth={1}
              opacity={0.85}
            />
          ))}
        </Group>
      );
    }

    if (preset.roofFeature === 'modern_parapet') {
      return (
        <Group listening={false}>
          <Line
            points={[
              18,
              -4,
              18 + dx * 0.6,
              -4 - dy * 0.6,
              w - 18 + dx * 0.6,
              -4 - dy * 0.6,
              w - 18,
              -4,
            ]}
            closed
            fill="#e2e8f0"
            stroke={preset.roofTrimStroke}
            strokeWidth={0.9}
            opacity={0.7}
          />
        </Group>
      );
    }

    // low_rise: subtle garden/pitched roof ridge
    return (
      <Line
        points={[10 + dx * 0.5, -dy * 0.5, w - 10 + dx * 0.5, -dy * 0.5]}
        stroke={preset.roofTrimStroke}
        strokeWidth={1.4}
        opacity={0.65}
        listening={false}
      />
    );
  };

  return (
    <Group
      x={block.x}
      y={block.y}
      draggable={toolMode === 'select' && canDesign}
      onClick={(e) => {
        e.cancelBubble = true;
        if (toolMode === 'select') {
          onSelectBuilding(block.subFacility.id);
        }
      }}
      onDragMove={(e) => {
        onDragMove(block.subFacility.id, e.target.x(), e.target.y());
      }}
      onDragEnd={(e) => {
        onDragEnd(block.subFacility.id, e.target.x(), e.target.y());
      }}
    >
      {/* Ground Isometric Soft Drop Shadow */}
      <Line
        points={[
          -8,
          h + 8,
          w + 8,
          h + 8,
          w + dx + 14,
          h - dy + 8,
          dx + 6,
          h - dy + 8,
        ]}
        closed
        fill="rgba(15, 23, 42, 0.13)"
        listening={false}
      />

      {/* Isometric 3D Roof Face */}
      <Line
        points={[0, 0, dx, -dy, w + dx, -dy, w, 0]}
        closed
        fill={preset.roofFill}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        lineJoin="round"
      />

      {/* Rooftop Architectural Details */}
      {renderRoofFeatures()}

      {/* Isometric 3D Right Side Wall */}
      <Line
        points={[w, 0, w + dx, -dy, w + dx, h - dy, w, h]}
        closed
        fill={preset.sideWallFill}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        lineJoin="round"
      />

      {/* Side Wall Architectural Floor Ribs & Isometric Slit Windows */}
      <Group listening={false}>
        {Array.from({ length: Math.max(1, block.visualFloorsCount) }).map((_, sIdx) => {
          const totalStories = Math.max(1, block.visualFloorsCount);
          const bandTop = headerH + (sIdx * (h - headerH - 22)) / totalStories;
          const slitH = Math.max(8, Math.min(14, (h - headerH - 28) / totalStories - 8));
          return (
            <Group key={`side-s-${sIdx}`}>
              {sIdx > 0 && (
                <Line
                  points={[w + 1, bandTop, w + dx - 1, bandTop - dy]}
                  stroke="#ffffff"
                  opacity={0.28}
                  strokeWidth={1}
                />
              )}
              <Line
                points={[
                  w + dx * 0.22,
                  bandTop + 5 - dy * 0.22,
                  w + dx * 0.78,
                  bandTop + 5 - dy * 0.78,
                  w + dx * 0.78,
                  bandTop + 5 + slitH - dy * 0.78,
                  w + dx * 0.22,
                  bandTop + 5 + slitH - dy * 0.22,
                ]}
                closed
                fill={preset.sideWindowFill}
                opacity={0.55}
              />
            </Group>
          );
        })}
      </Group>

      {/* Main Front Elevation Frame */}
      <Rect
        width={w}
        height={h}
        fill="#ffffff"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        cornerRadius={[4, 4, 6, 6]}
      />

      {/* Building Title Header Bar */}
      <Rect
        width={w}
        height={headerH}
        fill={isSelected ? '#0284c7' : preset.headerFill}
        cornerRadius={[4, 4, 0, 0]}
      />

      {/* Building Name & Code (RTL) */}
      <Text
        x={96}
        y={7}
        width={w - 106}
        text={`${block.subFacility.name} [${block.subFacility.code}]`}
        fontFamily="Arial, Tahoma, sans-serif"
        fontSize={12}
        fontStyle="bold"
        fill="#ffffff"
        align="right"
        ellipsis
        listening={false}
      />

      {/* Sub-badge line: Style Label + Floor Count */}
      <Text
        x={96}
        y={24}
        width={w - 106}
        text={`${preset.shortLabelAr} • ${block.floors.length} أدوار • ${block.nodes.length} ربط`}
        fontFamily="Arial, Tahoma, sans-serif"
        fontSize={9.5}
        fontStyle="bold"
        fill="#e0f2fe"
        align="right"
        ellipsis
        listening={false}
      />

      {/* 1-Click Cutaway Toggle Pill on Building Header */}
      <Group
        x={8}
        y={9}
        onClick={(e) => {
          e.cancelBubble = true;
          onToggleCutaway(block.subFacility.id);
        }}
      >
        <Rect
          width={80}
          height={23}
          fill={isCutaway ? '#fef3c7' : 'rgba(255,255,255,0.16)'}
          stroke={isCutaway ? '#f59e0b' : 'rgba(255,255,255,0.55)'}
          strokeWidth={1.2}
          cornerRadius={6}
        />
        <Text
          x={0}
          y={6}
          width={80}
          text={isCutaway ? 'إغلاق المقطع' : 'مقطع داخلي'}
          fontFamily="Arial, Tahoma, sans-serif"
          fontSize={9.5}
          fontStyle="bold"
          fill={isCutaway ? '#92400e' : '#ffffff'}
          align="center"
          listening={false}
        />
      </Group>

      {/* Body: Either Exterior 2.5D Facade + Ground Trunk Tray, OR Architectural Cutaway */}
      {isCutaway ? (
        renderCutawayInterior()
      ) : (
        <>
          {renderExteriorFacade()}

          {/* Ground Plinth Interactive Switch / ODF Port Tray */}
          <Group>
            {block.nodes.length === 0 ? (
              <Text
                x={12}
                y={trayTopY + 8}
                width={w - 24}
                text="أضف سويتش أو ألياف داخل المبنى للربط"
                fontFamily="Arial, Tahoma, sans-serif"
                fontSize={10}
                fill="#64748b"
                align="center"
                listening={false}
              />
            ) : (
              block.nodes.map((node) => {
                const chipH = 24;
                const chipY = node.slotY - block.y - chipH / 2;
                return renderNodeChip(node, 10, chipY, w - 20, chipH);
              })
            )}
          </Group>
        </>
      )}

      {/* Re-stroke Outer Front Border crisply on top */}
      <Rect
        width={w}
        height={h}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        cornerRadius={[4, 4, 6, 6]}
        listening={false}
      />
    </Group>
  );
};
