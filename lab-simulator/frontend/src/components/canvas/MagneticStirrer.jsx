import { Group, Rect, Line, Circle, Text, Ellipse } from 'react-konva';
import { MONO, housingFillV, panelFillV, steelFillV, contactShadow, vGradient } from './labTheme';

/**
 * Magnetic stirrer plate with built-in interactive controls.
 *
 * Layout (top to bottom):
 *   - Ceramic top surface (where flask sits)
 *   - Front control panel: power button, speed knob (−/+), LED, display
 *
 * react-konva rules:
 *   - Always rendered, no conditional nodes inside Layer
 *   - setState deferred via setTimeout in event handlers
 *   - Hit areas use rgba(0,0,0,0.001)
 *   - getStage() wrapped in try-catch
 */

function setCursor(e, cursor) {
  try {
    const stage = e.target?.getStage?.();
    if (stage) stage.container().style.cursor = cursor;
  } catch { /* ignore */ }
}

export default function MagneticStirrer({
  x = 250,
  y = 522,
  width = 200,
  isOn = false,
  speed = 3,
  stirBarInFlask = false,
  onToggle,
  onSpeedUp,
  onSpeedDown,
}) {
  const halfW = width / 2;
  const topH = 24;      // ceramic surface height
  const panelH = 32;    // front control panel height
  const totalH = topH + panelH;
  const panelY = y + topH;

  const ledColor = isOn ? '#22C55E' : '#6B7280';

  // Power button position (moved right to avoid brand text)
  const pwrX = x - halfW + 58;
  const pwrY = panelY + panelH / 2;

  // Speed display position
  const dispX = x + 16;
  const dispY = panelY + 6;

  // Speed −/+ button positions
  const btnMinusX = x - 8;
  const btnPlusX = x + 48;
  const btnY = panelY + panelH / 2;

  return (
    <Group>
      {/* Contact shadow on the bench */}
      <Ellipse x={x} y={y + totalH + 1} {...contactShadow(halfW + 8)} />

      {/* ── Main housing (white enamelled steel) ──────────────────── */}
      <Rect
        x={x - halfW} y={y}
        width={width} height={totalH}
        {...housingFillV(y, y + totalH, '#E3E7EA')}
        stroke="#8C959D" strokeWidth={0.8}
        cornerRadius={[6, 6, 4, 4]}
      />
      {/* Rubber feet */}
      <Rect x={x - halfW + 8} y={y + totalH - 1} width={16} height={3} fill="#1C1F22" cornerRadius={1} />
      <Rect x={x + halfW - 24} y={y + totalH - 1} width={16} height={3} fill="#1C1F22" cornerRadius={1} />

      {/* ── Top plate (brushed aluminium, slightly inset) ─────────── */}
      <Rect
        x={x - halfW + 5} y={y + 2.5}
        width={width - 10} height={topH - 5}
        {...steelFillV(y + 2.5, y + topH - 2.5)}
        stroke="#7D868E" strokeWidth={0.6}
        cornerRadius={3}
      />
      {/* Brushed texture */}
      {[0, 1, 2, 3, 4].map((i) => (
        <Line
          key={`brush-${i}`}
          points={[x - halfW + 9, y + 6 + i * 3, x + halfW - 9, y + 6 + i * 3]}
          stroke="white" strokeWidth={0.4} opacity={0.18} listening={false}
        />
      ))}
      {/* Engraved centring rings */}
      <Circle x={x} y={y + topH / 2} radius={28} scaleY={0.22} stroke="#5E676F" strokeWidth={1.4} opacity={0.35} listening={false} />
      <Circle x={x} y={y + topH / 2} radius={16} scaleY={0.22} stroke="#5E676F" strokeWidth={1.4} opacity={0.3} listening={false} />

      {/* ── Divider between top and panel ──────────────────────────── */}
      <Line
        points={[x - halfW + 2, y + topH, x + halfW - 2, y + topH]}
        stroke="#7D868E" strokeWidth={0.8} opacity={0.8}
      />

      {/* Dark anodised control fascia */}
      <Rect
        x={x - halfW + 4} y={panelY + 2}
        width={width - 8} height={panelH - 5}
        {...panelFillV(panelY + 2, panelY + panelH - 3)}
        cornerRadius={3}
        listening={false}
      />

      {/* ── Front control panel ───────────────────────────────────── */}

      {/* Brand label */}
      <Text
        x={x - halfW + 8} y={panelY + 6}
        text="STIR" fontSize={7} fill="#C9D0D6"
        fontFamily={MONO} fontStyle="bold" letterSpacing={1.5}
      />
      <Text
        x={x - halfW + 8} y={panelY + 16}
        text="PLATE" fontSize={6} fill="#8A939B"
        fontFamily={MONO} letterSpacing={1}
      />

      {/* ── Power button (circular, clickable) ────────────────────── */}
      <Circle
        x={pwrX} y={pwrY}
        radius={10}
        {...vGradient(-10, 10, isOn
          ? [0, '#3C5446', 0.5, '#1F3528', 1, '#14231A']
          : [0, '#5A626B', 0.5, '#353B42', 1, '#22272C'])}
        stroke={isOn ? '#3DDC84' : '#14181C'}
        strokeWidth={1.2}
        onClick={() => {
          if ((stirBarInFlask || isOn) && onToggle) setTimeout(onToggle, 0);
        }}
        onTap={() => {
          if ((stirBarInFlask || isOn) && onToggle) setTimeout(onToggle, 0);
        }}
        onMouseEnter={(e) => setCursor(e, 'pointer')}
        onMouseLeave={(e) => setCursor(e, 'default')}
      />
      {/* Power icon (circle with line) */}
      <Circle
        x={pwrX} y={pwrY + 1}
        radius={5} stroke={isOn ? '#4ADE80' : '#9CA3AF'}
        strokeWidth={1.2} listening={false}
      />
      <Line
        points={[pwrX, pwrY - 5, pwrX, pwrY - 1]}
        stroke={isOn ? '#4ADE80' : '#9CA3AF'}
        strokeWidth={1.5} lineCap="round" listening={false}
      />
      {/* LED glow around power button */}
      <Circle
        x={pwrX} y={pwrY}
        radius={13} fill="#22C55E"
        opacity={isOn ? 0.15 : 0} listening={false}
      />

      {/* ── Speed minus button ────────────────────────────────────── */}
      <Circle
        x={btnMinusX} y={btnY}
        radius={9}
        {...vGradient(-9, 9, [0, '#646C75', 0.45, '#3A4047', 1, '#23282D'])}
        stroke="#14181C" strokeWidth={1}
        onClick={() => { if (isOn && onSpeedDown) setTimeout(onSpeedDown, 0); }}
        onTap={() => { if (isOn && onSpeedDown) setTimeout(onSpeedDown, 0); }}
        onMouseEnter={(e) => { if (isOn) setCursor(e, 'pointer'); }}
        onMouseLeave={(e) => setCursor(e, 'default')}
      />
      <Line
        points={[btnMinusX - 4, btnY, btnMinusX + 4, btnY]}
        stroke={isOn ? '#E5E7EB' : '#6B7280'}
        strokeWidth={2} lineCap="round" listening={false}
      />

      {/* ── Speed display (digital-style) ─────────────────────────── */}
      <Rect
        x={dispX - 8} y={dispY}
        width={28} height={20}
        fill="#0A0F0C" stroke="#14181C" strokeWidth={1}
        cornerRadius={2}
      />
      <Text
        x={dispX - 8} y={dispY + 3}
        width={28} align="center"
        text={isOn ? String(speed) : '-'}
        fontSize={13} fill={isOn ? '#5CF29A' : '#1E2A22'}
        fontFamily={MONO} fontStyle="bold"
        shadowColor="#3DDC84" shadowBlur={isOn ? 6 : 0} shadowOpacity={0.7}
        listening={false}
      />

      {/* ── Speed plus button ─────────────────────────────────────── */}
      <Circle
        x={btnPlusX} y={btnY}
        radius={9}
        {...vGradient(-9, 9, [0, '#646C75', 0.45, '#3A4047', 1, '#23282D'])}
        stroke="#14181C" strokeWidth={1}
        onClick={() => { if (isOn && onSpeedUp) setTimeout(onSpeedUp, 0); }}
        onTap={() => { if (isOn && onSpeedUp) setTimeout(onSpeedUp, 0); }}
        onMouseEnter={(e) => { if (isOn) setCursor(e, 'pointer'); }}
        onMouseLeave={(e) => setCursor(e, 'default')}
      />
      <Line
        points={[btnPlusX - 4, btnY, btnPlusX + 4, btnY]}
        stroke={isOn ? '#E5E7EB' : '#6B7280'}
        strokeWidth={2} lineCap="round" listening={false}
      />
      <Line
        points={[btnPlusX, btnY - 4, btnPlusX, btnY + 4]}
        stroke={isOn ? '#E5E7EB' : '#6B7280'}
        strokeWidth={2} lineCap="round" listening={false}
      />

      {/* ── Speed indicator dots ──────────────────────────────────── */}
      {[1, 2, 3, 4, 5].map(i => (
        <Circle
          key={`dot-${i}`}
          x={x + halfW - 38 + i * 7}
          y={panelY + panelH - 7}
          radius={2}
          fill={isOn && i <= speed ? '#4ADE80' : '#4B5563'}
          stroke={isOn && i <= speed ? '#22C55E' : '#374151'}
          strokeWidth={0.5}
          listening={false}
        />
      ))}

      {/* ── LED indicator ─────────────────────────────────────────── */}
      <Circle
        x={x + halfW - 14} y={panelY + 10}
        radius={3} fill={ledColor} opacity={0.9}
        listening={false}
      />
      <Circle
        x={x + halfW - 14} y={panelY + 10}
        radius={6} fill="#22C55E"
        opacity={isOn ? 0.3 : 0} listening={false}
      />
    </Group>
  );
}
