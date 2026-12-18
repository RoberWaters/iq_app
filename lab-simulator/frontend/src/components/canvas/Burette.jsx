import { Group, Rect, Line, Text, Circle, Ellipse } from 'react-konva';
import {
  PALETTE, MONO, glassBodyFill, glassStroke, liquidBodyFill, shade,
  steelFillH, steelFillV, ironFillV, hGradient, contactShadow,
} from './labTheme';

export default function Burette({
  x, y, volumeAdded, maxVolume = 50, liquidColor = '#C8D8E8',
  // Where the support stand meets the bench. Defaults to the old floating base;
  // LabBench passes the bench level so the rod stands on the table.
  standBaseY = null,
  // Horizontal offset of the stand rod from the burette axis (negative = left).
  rodOffset = -60,
}) {
  const tubeWidth = 24;
  const tubeHeight = 260;
  const baseY = standBaseY ?? (y + tubeHeight + 50);
  const rodX = x + rodOffset;
  const tubeTop = y + 15;
  const liquidFraction = Math.max(0, Math.min(1, (maxVolume - volumeAdded) / maxVolume));
  const liquidHeight = liquidFraction * tubeHeight;
  const hasLiquid = liquidFraction > 0;

  // Liquid geometry
  const liquidTopY = tubeTop + (tubeHeight - liquidHeight);
  const liquidBottomY = tubeTop + tubeHeight;
  const liquidLeftX = x - tubeWidth / 2 + 2;
  const liquidRightX = x + tubeWidth / 2 - 2;
  const liquidW = liquidRightX - liquidLeftX;

  // Meniscus curve points (concave — edges higher, center lower)
  const meniscusDepth = 3;
  const meniscusSegs = 8;
  const meniscusPts = [];
  for (let i = 0; i <= meniscusSegs; i++) {
    const t = i / meniscusSegs;
    const px = liquidLeftX + t * liquidW;
    // Concave meniscus (water): edges curve up, center tangent to dashed line
    const curve = -meniscusDepth * (1 - 4 * t * (1 - t));
    meniscusPts.push(px, liquidTopY + curve);
  }

  // Build liquid polygon with meniscus top surface
  const liquidPts = [...meniscusPts];
  liquidPts.push(liquidRightX, liquidBottomY);
  liquidPts.push(liquidLeftX, liquidBottomY);

  // Graduation marks (top-down: 0 at top, maxVolume at bottom — standard burette)
  // Drawn inside the tube (from left wall inward) like a real burette
  const graduations = [];
  const tubeLeftInner = x - tubeWidth / 2 + 2;
  for (let i = 0; i <= maxVolume; i++) {
    const gradPad = 6;
    const yPos = (tubeTop + gradPad) + (i / maxVolume) * (tubeHeight - 2 * gradPad);
    const isMajor = i % 10 === 0 || i === maxVolume;
    const isMid = i % 5 === 0;
    const lineLen = isMajor ? 10 : isMid ? 7 : 3;

    graduations.push(
      <Line
        key={`grad-${i}`}
        points={[tubeLeftInner, yPos, tubeLeftInner + lineLen, yPos]}
        stroke={PALETTE.engrave}
        strokeWidth={isMajor ? 1 : 0.55}
        listening={false}
      />
    );

    if (isMajor) {
      graduations.push(
        <Text
          key={`label-${i}`}
          x={tubeLeftInner + lineLen + 1}
          y={yPos - 4}
          text={String(i)}
          fontSize={7}
          fill={PALETTE.engraveText}
          fontFamily={MONO}
          fontStyle="500"
          listening={false}
        />
      );
    }
  }

  const tubeL = x - tubeWidth / 2;
  const tubeR = x + tubeWidth / 2;
  const stopY = y + tubeHeight + 20; // stopcock axis (unchanged geometry)
  const accent = '#1F5FAD';

  return (
    <Group>
      {/* ── Support stand ─────────────────────────────────────────── */}
      {/* Cast-iron base with contact shadow and levelling feet */}
      <Ellipse x={rodX + 2} y={baseY + 1} {...contactShadow(40)} />
      <Line
        points={[
          rodX - 32, baseY + 1, rodX - 28, baseY - 8, rodX + 32, baseY - 8, rodX + 36, baseY + 1,
        ]}
        closed
        {...ironFillV(baseY - 8, baseY + 1)}
        stroke="#1E2227"
        strokeWidth={0.8}
        listening={false}
      />
      <Line points={[rodX - 28, baseY - 7.5, rodX + 32, baseY - 7.5]} stroke={PALETTE.ironHi} strokeWidth={1} opacity={0.9} />
      <Rect x={rodX - 4} y={baseY - 12} width={12} height={5} cornerRadius={1.5} {...steelFillH(rodX - 4, rodX + 8)} />
      {/* Stainless rod */}
      <Rect x={rodX} y={y} width={4.5} height={baseY - y - 10} cornerRadius={2} {...steelFillH(rodX, rodX + 4.5)} />
      <Circle x={rodX + 2.25} y={y + 1} radius={2.3} {...steelFillH(rodX, rodX + 4.5)} />

      {/* Boss head (cast) + thumb screw */}
      <Rect x={rodX - 4} y={y + 34} width={12.5} height={18} cornerRadius={2} {...ironFillV(y + 34, y + 52)} stroke="#1E2227" strokeWidth={0.6} />
      <Rect x={rodX - 12} y={y + 40} width={8} height={4} cornerRadius={1} {...steelFillV(y + 40, y + 44)} />
      <Circle x={rodX - 13} y={y + 42} radius={3.6} {...ironFillV(y + 38, y + 46)} stroke="#1E2227" strokeWidth={0.5} />
      {/* Clamp arm */}
      <Rect x={rodX + 8} y={y + 40} width={Math.max(0, tubeL - rodX - 12)} height={5} cornerRadius={1.5} {...steelFillV(y + 40, y + 45)} />
      {/* Burette clamp jaws with rubber pads */}
      <Rect x={tubeL - 6} y={y + 35} width={6} height={15} cornerRadius={1.5} {...ironFillV(y + 35, y + 50)} />
      <Rect x={tubeR} y={y + 35} width={6} height={15} cornerRadius={1.5} {...ironFillV(y + 35, y + 50)} />
      <Rect x={tubeL - 1.5} y={y + 36} width={2} height={13} fill="#2A2018" opacity={0.9} />
      <Rect x={tubeR - 0.5} y={y + 36} width={2} height={13} fill="#2A2018" opacity={0.9} />

      {/* ── Glass tube ─────────────────────────────────────────────── */}
      <Rect
        x={tubeL}
        y={tubeTop - 5}
        width={tubeWidth}
        height={tubeHeight + 10}
        cornerRadius={[2, 2, 0, 0]}
        {...glassBodyFill(tubeL, tubeR)}
      />
      {/* Schellbach stripe on the back wall (white band, blue centre line):
          makes the meniscus read as a sharp "arrow" like on a real burette */}
      <Rect x={x + 2} y={tubeTop - 2} width={7} height={tubeHeight + 4} fill="white" opacity={0.55} listening={false} />
      <Rect x={x + 4.8} y={tubeTop - 2} width={1.5} height={tubeHeight + 4} fill="#2C5FA8" opacity={0.55} listening={false} />

      {/* Liquid with concave meniscus */}
      <Line
        points={liquidPts}
        closed
        {...liquidBodyFill(liquidColor, liquidLeftX, liquidRightX, 0.78)}
        opacity={hasLiquid ? 1 : 0}
        listening={false}
      />
      <Line
        points={meniscusPts}
        stroke={shade(liquidColor, -0.5, 0.95)}
        strokeWidth={1.3}
        opacity={hasLiquid ? 0.85 : 0}
        lineCap="round"
        listening={false}
      />
      <Line
        points={meniscusPts}
        y={1.6}
        stroke="white"
        strokeWidth={0.8}
        opacity={hasLiquid ? 0.6 : 0}
        lineCap="round"
        listening={false}
      />

      {/* Graduations (engraved, left) */}
      {graduations}

      {/* Wall thickness + outline + speculars */}
      <Rect x={tubeL + 1.8} y={tubeTop - 4} width={tubeWidth - 3.6} height={tubeHeight + 8}
        stroke="rgba(255,255,255,0.5)" strokeWidth={0.8} listening={false} />
      <Rect x={tubeL} y={tubeTop - 5} width={tubeWidth} height={tubeHeight + 10}
        cornerRadius={[2, 2, 0, 0]} {...glassStroke} listening={false} />
      <Rect x={tubeL + 3} y={tubeTop} width={2.4} height={tubeHeight} fill="white" opacity={0.5} cornerRadius={1.2} listening={false} />
      <Rect x={tubeR - 4} y={tubeTop + 4} width={1.2} height={tubeHeight - 8} fill="white" opacity={0.28} listening={false} />
      {/* Fire-polished lip */}
      <Rect x={tubeL - 1.5} y={tubeTop - 8} width={tubeWidth + 3} height={4} cornerRadius={2}
        {...hGradient(tubeL - 1.5, tubeR + 1.5, [0, 'rgba(120,150,168,0.9)', 0.3, 'rgba(240,246,250,0.95)', 1, 'rgba(120,150,168,0.9)'])}
        stroke={PALETTE.glassEdge} strokeWidth={0.7} listening={false} />

      {/* Level marker + reading (functional overlay) */}
      <Line
        points={[tubeL - 6, liquidTopY, tubeR + 6, liquidTopY]}
        stroke={accent}
        strokeWidth={1}
        dash={[3, 2]}
        opacity={hasLiquid ? 0.8 : 0}
        listening={false}
      />
      <Text
        x={tubeL - 38}
        y={liquidTopY - 5}
        text={volumeAdded.toFixed(1)}
        fontSize={9}
        fill={accent}
        fontFamily={MONO}
        fontStyle="bold"
        opacity={hasLiquid ? 0.95 : 0}
        listening={false}
      />

      {/* ── PTFE stopcock and tip ──────────────────────────────────── */}
      {/* Glass funnel from tube to barrel */}
      <Line
        points={[tubeL, stopY - 15, tubeR, stopY - 15, x + 5, stopY - 3, x - 5, stopY - 3]}
        closed
        {...glassBodyFill(tubeL, tubeR)}
        {...glassStroke}
        listening={false}
      />
      {/* Barrel (glass) */}
      <Rect x={x - 9} y={stopY - 4} width={18} height={9} cornerRadius={4}
        {...glassBodyFill(x - 9, x + 9)} {...glassStroke} listening={false} />
      {/* PTFE key + handle */}
      <Rect x={x - 6} y={stopY - 2.5} width={12} height={6} cornerRadius={3}
        {...steelFillV(stopY - 2.5, stopY + 3.5)} opacity={0.9} listening={false} />
      <Rect x={x + 8} y={stopY - 3} width={16} height={7} cornerRadius={2}
        fill="#E8EEF3" stroke="#8FA0AE" strokeWidth={0.8} listening={false} />
      <Rect x={x + 19} y={stopY - 5} width={4} height={11} cornerRadius={1.5}
        fill="#D7E0E7" stroke="#8FA0AE" strokeWidth={0.8} listening={false} />
      {/* Tapered glass tip */}
      <Line
        points={[x - 2.6, stopY + 5, x + 2.6, stopY + 5, x + 1.2, y + tubeHeight + 36, x - 1.2, y + tubeHeight + 36]}
        closed
        {...glassBodyFill(x - 2.6, x + 2.6)}
        stroke={PALETTE.glassEdge}
        strokeWidth={0.8}
        listening={false}
      />
      <Line points={[x - 1.2, stopY + 7, x - 0.6, y + tubeHeight + 33]} stroke="white" strokeWidth={0.8} opacity={0.6} listening={false} />
    </Group>
  );
}
