import { useState, useEffect, useRef, useCallback } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Text, Ellipse } from 'react-konva';
import Erlenmeyer from './Erlenmeyer';
import PourAnimation from './PourAnimation';
import LabEnvironment from './LabEnvironment';
import {
  PALETTE, MONO, glassBodyFill, glassStroke, glassInnerStroke, liquidBodyFill,
  liquidDepthFill, shade, vGradient, contactShadow, lightness,
} from './labTheme';

/**
 * Drag-based pipette measurement canvas for fixed-volume practices (P4).
 *
 * Two-step interaction:
 * 1. Drag the pipette to the sample beaker → aspiration animation fills the pipette.
 * 2. Drag the filled pipette to the Erlenmeyer flask → pour animation transfers sample.
 *
 * Animations use multi-phase sub-progress for sequential movement:
 *   Aspirate: slide to sample → dip → fill → lift → return
 *   Drain:    slide to flask → tilt → pour → un-tilt → return
 *
 * react-konva rules:
 *   - No conditional rendering inside Layer — all nodes always rendered, opacity-toggled.
 *   - setCursor wraps getStage() in try-catch.
 *   - State changes deferred with setTimeout(fn, 0) inside Konva handlers.
 */

const SNAP_DISTANCE = 100;

function setCursor(e, cursor) {
  try {
    const stage = e.target?.getStage?.();
    if (stage) stage.container().style.cursor = cursor;
  } catch { /* ignore */ }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

/** Map a global progress value into a sub-range, returning 0–1 within that range. */
function sub(p, start, end) {
  return Math.max(0, Math.min(1, (p - start) / (end - start)));
}

// ── Visual helpers (glassware drawn in local coordinates) ───────────────────

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Colourless samples (water, saline, peroxide) still read as liquid through
// glass: a faint blue-grey body, as seen against a light wall.
const visibleTint = (c, k = 0.2) => (lightness(c) > 0.86 ? shade(c, -k) : c);

// Colour-code ring of class-A volumetric pipettes (ISO 1769).
const PIPETTE_CODE = {
  1: '#2F6FB0', 2: '#D9772B', 5: '#E6E6E6', 10: '#B8322A',
  20: '#E2B714', 25: '#2F6FB0', 50: '#3E8E5A',
};

// Volumetric pipette silhouette: upper stem ±3, bulb ellipse (rx 11, ry 17
// centred at y 90), lower stem ±2.5, taper and fine delivery tip to y 207.
function pipetteOutline() {
  const pts = [-3, 0, 3, 0, 3, 68];
  for (let a = -74; a <= 77; a += 8) {
    const r = (a * Math.PI) / 180;
    pts.push(11 * Math.cos(r), 90 + 17 * Math.sin(r));
  }
  pts.push(2.5, 107, 2.5, 167, 1.5, 183, 0.9, 207, -0.9, 207, -1.5, 183, -2.5, 167, -2.5, 107);
  for (let a = 103; a <= 254; a += 8) {
    const r = (a * Math.PI) / 180;
    pts.push(11 * Math.cos(r), 90 + 17 * Math.sin(r));
  }
  pts.push(-3, 68);
  return pts;
}
const PIPETTE_PTS = pipetteOutline();

function clipBulb(ctx) {
  ctx.beginPath();
  for (let a = 0; a <= 360; a += 15) {
    const r = (a * Math.PI) / 180;
    const px = 9.6 * Math.cos(r);
    const py = 90 + 15.6 * Math.sin(r);
    if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Glass volumetric pipette with rubber filler. Liquid rises realistically:
 * delivery stem first, then the bulb, then the upper stem up to the
 * calibration ring (y = 22), where the meniscus sits when full.
 */
function VolumetricPipette({ fill, color: rawColor, volume }) {
  // Thin stems need a little more contrast to read as filled.
  const color = visibleTint(rawColor, 0.34);
  const lower = clamp01(fill / 0.2);
  const bulb = clamp01((fill - 0.2) / 0.55);
  const upper = clamp01((fill - 0.75) / 0.25);
  const has = fill > 0.001;

  const lowerTop = 166 - 58 * lower;
  const bulbTop = 106 - 31 * bulb;
  const upperTop = 74 - 52 * upper;

  let menY = lowerTop;
  let menHW = 1.6;
  if (upper > 0) { menY = upperTop; menHW = 1.9; }
  else if (bulb > 0) {
    menY = bulbTop;
    const t = Math.min(1, Math.abs(bulbTop - 90) / 15.5);
    menHW = Math.max(1.8, 9.6 * Math.sqrt(1 - t * t));
  }

  const code = PIPETTE_CODE[volume] || '#8892A0';

  return (
    <Group>
      {/* Rubber pipette filler */}
      <Ellipse
        x={0} y={-14} radiusX={8.5} radiusY={10}
        fillRadialGradientStartPoint={{ x: -3, y: -4 }}
        fillRadialGradientStartRadius={0}
        fillRadialGradientEndPoint={{ x: 0, y: 0 }}
        fillRadialGradientEndRadius={10}
        fillRadialGradientColorStops={[0, '#D0605A', 0.45, '#9C2F29', 1, '#5E1714']}
      />
      <Rect x={-4.2} y={-6} width={8.4} height={9} cornerRadius={1.2}
        {...vGradient(0, 9, [0, '#7A221D', 1, '#4A1210'])} />
      <Line points={[-5, -19, -2.5, -22, 0.5, -22.5]} stroke="white" strokeWidth={1.2}
        opacity={0.35} lineCap="round" tension={0.4} listening={false} />

      {/* Glass body */}
      <Line points={PIPETTE_PTS} closed fill="rgba(220, 234, 243, 0.30)"
        stroke={PALETTE.glassEdge} strokeWidth={0.9} lineJoin="round" />
      {/* Bulb roundness */}
      <Ellipse
        x={0} y={90} radiusX={10.2} radiusY={16.2}
        fillRadialGradientStartPoint={{ x: -3, y: -5 }}
        fillRadialGradientStartRadius={0}
        fillRadialGradientEndPoint={{ x: 0, y: 0 }}
        fillRadialGradientEndRadius={16}
        fillRadialGradientColorStops={[0, 'rgba(255,255,255,0.18)', 0.7, 'rgba(255,255,255,0)', 1, 'rgba(90,120,140,0.28)']}
        listening={false}
      />

      {/* Liquid: delivery stem + tip */}
      <Line points={[-1.5, 167, 1.5, 167, 0.8, 183, 0.5, 206, -0.5, 206, -0.8, 183]}
        closed fill={shade(color, -0.12, 0.85)} opacity={has ? 1 : 0} />
      <Rect x={-1.6} y={lowerTop} width={3.2} height={Math.max(0.01, 167 - lowerTop)}
        {...liquidBodyFill(color, 0, 3.2, 0.85)} opacity={has ? 1 : 0} />
      {/* Liquid: bulb (clipped to the bulb interior) */}
      <Group clipFunc={clipBulb}>
        <Rect x={-10} y={bulbTop} width={20} height={Math.max(0.01, 107 - bulbTop)}
          {...liquidBodyFill(color, 0, 20, 0.8)} opacity={bulb > 0 ? 1 : 0} />
      </Group>
      {/* Liquid: upper stem */}
      <Rect x={-1.9} y={upperTop} width={3.8} height={Math.max(0.01, 75 - upperTop)}
        {...liquidBodyFill(color, 0, 3.8, 0.85)} opacity={upper > 0 ? 1 : 0} />
      {/* Concave meniscus */}
      <Line
        points={[-menHW, menY - 0.9, 0, menY + 0.5, menHW, menY - 0.9]}
        stroke={shade(color, -0.5, 0.95)} strokeWidth={1} tension={0.5}
        opacity={has ? 1 : 0} listening={false}
      />

      {/* Colour-code ring and calibration ring */}
      <Rect x={-3.3} y={7} width={6.6} height={3} fill={code} opacity={0.92} />
      <Line points={[-4.6, 22, 4.6, 22]} stroke={PALETTE.engrave} strokeWidth={1.1} />
      <Line points={[-3, 21.2, 3, 21.2]} stroke={PALETTE.engrave} strokeWidth={0.5} opacity={0.45} />

      {/* Etched marking on the bulb */}
      <Text x={-11} y={83} width={22} align="center" text={`${volume} mL`}
        fontSize={5.6} fontFamily={MONO} fill={PALETTE.engraveText} listening={false} />
      <Text x={-11} y={90.5} width={22} align="center" text="Ex 20°C"
        fontSize={3.8} fontFamily={MONO} fill={PALETTE.engraveText} opacity={0.8} listening={false} />

      {/* Specular streaks */}
      <Line points={[-1.7, 3, -1.7, 66]} stroke="white" strokeWidth={0.9} opacity={0.6} listening={false} />
      <Line points={[-1.4, 110, -1.4, 165]} stroke="white" strokeWidth={0.8} opacity={0.55} listening={false} />
      <Line points={[-7.5, 79, -8.8, 88, -7.6, 98]} stroke="white" strokeWidth={1.4}
        opacity={0.55} tension={0.5} lineCap="round" listening={false} />
      <Line points={[8.6, 84, 9, 92]} stroke="white" strokeWidth={0.8}
        opacity={0.35} lineCap="round" listening={false} />
    </Group>
  );
}

/** Technical tape label (white, thin rule, mono text). */
function TapeLabel({ x, y, w, h, lines }) {
  return (
    <Group listening={false}>
      <Rect x={x} y={y} width={w} height={h} cornerRadius={1}
        {...vGradient(0, h, [0, '#FBFBF8', 1, '#E9EAE5'])}
        stroke="rgba(60,70,80,0.35)" strokeWidth={0.5} />
      <Rect x={x} y={y} width={w} height={2} fill="#3F5E7A" opacity={0.85} />
      <Text x={x} y={y + 3.5} width={w} align="center" text={lines[0] || ''}
        fontSize={7.5} fontStyle="bold" fontFamily={MONO} fill="#1F2A33" />
      <Text x={x} y={y + 12} width={w} align="center" text={lines[1] || ''}
        fontSize={6.5} fontFamily={MONO} fill="#46525C" />
    </Group>
  );
}

export default function PipetteBench({
  width = 420,
  height = 400,
  // Uniform zoom of the whole scene (drag maths stays in scene units).
  scale = 1,
  onTransferComplete,
  onPhaseChange,
  pipetteVolume = 10,
  flaskLabel = "Matraz 50 mL",
  sampleColor = '#DCE8F5',
  // Receiving flask capacity (mL): sets its graduations and the final level
  // (10 mL in a 50 mL flask → 1/5 of the body, 25 mL → 1/2).
  flaskCapacity = 50,
  // Source-vessel labels: two-line tag on the vessel and caption below it
  sourceTag = ['Sol.', 'Salina'],
  sourceCaption = 'Solución salina',
}) {
  const finalFlaskFill = Math.min(0.9, pipetteVolume / flaskCapacity);
  // Phase: 'idle' → 'aspirating' → 'loaded' → 'draining' → 'done'
  const [phase, setPhase] = useState('idle');
  const [animProgress, setAnimProgress] = useState(0);
  const [nearTarget, setNearTarget] = useState(false);
  const rafRef = useRef(null);

  // Stable callback ref (avoids re-triggering animation when prop changes)
  const onCompleteRef = useRef(onTransferComplete);
  useEffect(() => { onCompleteRef.current = onTransferComplete; }, [onTransferComplete]);

  const benchY = height - 24;

  // ── Layout positions ──────────────────────────────────────────────────────
  const sampleX = 80;
  const sampleTopY = 230;
  const sampleH = benchY - sampleTopY - 2;
  const sampleCY = sampleTopY + sampleH / 2;

  const pipRestX = Math.round(width * 0.47);  // ~197
  const pipRestY = 65;
  const PIPETTE_H = 210;
  const TIP_LOCAL_Y = 207;   // tip at local y=207 from pipette top
  const pipCY = pipRestY + PIPETTE_H * 0.5;

  const flaskX = width - 90;   // ~330
  const flaskY = 195;
  const flaskCY = flaskY + 80;

  // Notify parent of phase changes
  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  // ── Animation driver ──────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'aspirating' && phase !== 'draining') return;

    const duration = phase === 'aspirating' ? 2200 : 3000;
    let startTime = null;
    let running = true;

    const frame = (ts) => {
      if (!running) return;
      if (!startTime) startTime = ts;
      const elapsed = ts - startTime;
      const raw = Math.min(1, elapsed / duration);
      setAnimProgress(raw);  // linear — sub-phases apply their own easing
      if (raw < 1) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        rafRef.current = null;
        if (phase === 'aspirating') {
          setPhase('loaded');
          setAnimProgress(0);
        } else {
          setPhase('done');
          setTimeout(() => onCompleteRef.current?.(), 0);
        }
      }
    };

    setAnimProgress(0);
    rafRef.current = requestAnimationFrame(frame);
    return () => {
      running = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [phase]);

  // ── Proximity check ───────────────────────────────────────────────────────
  const checkProximity = useCallback((groupPos) => {
    const px = pipRestX + groupPos.x;
    const py = pipCY + groupPos.y;
    if (phase === 'idle') {
      return Math.hypot(px - sampleX, py - sampleCY) < SNAP_DISTANCE;
    }
    if (phase === 'loaded') {
      return Math.hypot(px - flaskX, py - flaskCY) < SNAP_DISTANCE;
    }
    return false;
  }, [phase, pipRestX, pipCY, sampleX, sampleCY, flaskX, flaskCY]);

  const isDraggable = phase === 'idle' || phase === 'loaded';

  const dragHandlers = isDraggable ? {
    draggable: true,
    onDragMove: (e) => {
      setNearTarget(checkProximity(e.target.position()));
    },
    onDragEnd: (e) => {
      const near = checkProximity(e.target.position());
      e.target.position({ x: 0, y: 0 });
      e.target.getLayer()?.batchDraw();
      setNearTarget(false);
      if (near) {
        if (phase === 'idle') setTimeout(() => setPhase('aspirating'), 0);
        else if (phase === 'loaded') setTimeout(() => setPhase('draining'), 0);
      }
    },
    onMouseEnter: (e) => setCursor(e, 'grab'),
    onMouseLeave: (e) => setCursor(e, 'default'),
    onDragStart: (e) => setCursor(e, 'grabbing'),
  } : {};

  // ══════════════════════════════════════════════════════════════════════════
  // Compute all visual state from phase + animProgress
  // ══════════════════════════════════════════════════════════════════════════

  let pipX = pipRestX;
  let pipY = pipRestY;
  let tiltAngle = 0;
  let pipetteFillFraction = 0;
  let sampleLiquidFraction = 0.7;
  let flaskFill = 0;
  let isPouring = false;

  const p = animProgress;

  if (phase === 'aspirating') {
    // ── Aspiration sub-phases ──────────────────────────────────────────────
    // 0.00–0.18  Slide to sample beaker
    // 0.18–0.28  Dip tip into liquid
    // 0.28–0.75  Liquid fills pipette
    // 0.75–0.83  Lift tip out of liquid
    // 0.83–1.00  Slide back to rest
    const slideIn   = easeInOut(sub(p, 0.00, 0.18));
    const dip       = easeInOut(sub(p, 0.18, 0.28));
    const fill      = easeInOut(sub(p, 0.28, 0.75));
    const lift      = easeInOut(sub(p, 0.75, 0.83));
    const slideBack = easeInOut(sub(p, 0.83, 1.00));

    // Movement fractions: forward ramps up, return ramps it back down
    const moveFrac = slideIn * (1 - slideBack);
    const dipFrac  = dip * (1 - lift);

    // Target: align pipette center-x with sample beaker, slightly lower
    const targetX = sampleX;
    const targetY = pipRestY + 18;
    const dipAmount = 35;  // px to dip tip into liquid

    pipX = pipRestX + (targetX - pipRestX) * moveFrac;
    pipY = pipRestY + (targetY - pipRestY) * moveFrac + dipAmount * dipFrac;

    pipetteFillFraction = fill;
    sampleLiquidFraction = 0.7 - 0.12 * fill;

  } else if (phase === 'loaded') {
    pipetteFillFraction = 1;
    sampleLiquidFraction = 0.58;

  } else if (phase === 'draining') {
    // ── Drain sub-phases (mirrors aspiration) ─────────────────────────────
    // 0.00–0.18  Slide pipette to flask (vertical, like aspiration)
    // 0.18–0.28  Lower tip into flask mouth
    // 0.28–0.75  Liquid drains by gravity — pour stream visible — flask fills
    // 0.75–0.83  Lift tip out of flask
    // 0.83–1.00  Slide back to rest
    const slideIn   = easeInOut(sub(p, 0.00, 0.18));
    const dip       = easeInOut(sub(p, 0.18, 0.28));
    const drain     = sub(p, 0.28, 0.75);               // linear drain for even flow
    const lift      = easeInOut(sub(p, 0.75, 0.83));
    const slideBack = easeInOut(sub(p, 0.83, 1.00));

    const moveFrac = slideIn * (1 - slideBack);
    const dipFrac  = dip * (1 - lift);

    // Target: align pipette center-x with flask, position so tip reaches flask mouth
    const targetX = flaskX;
    const targetY = flaskY + 10 - TIP_LOCAL_Y;  // position pipette top so tip is at flask mouth
    const dipAmount = 25;  // px to lower tip into flask neck

    pipX = pipRestX + (targetX - pipRestX) * moveFrac;
    pipY = pipRestY + (targetY - pipRestY) * moveFrac + dipAmount * dipFrac;

    pipetteFillFraction = Math.max(0, 1 - easeInOut(drain));
    sampleLiquidFraction = 0.58;
    flaskFill = easeInOut(drain) * finalFlaskFill;

    // Pour stream visible while tip is lowered and liquid is flowing
    isPouring = dipFrac > 0.8 && drain > 0.02 && drain < 0.98;

  } else if (phase === 'done') {
    sampleLiquidFraction = 0.58;
    flaskFill = finalFlaskFill;
  }
  // else: 'idle' — defaults are correct

  // ── Pour animation endpoints (tip of tilted pipette) ──────────────────────
  const tiltRad = tiltAngle * Math.PI / 180;
  const tipX = pipX + TIP_LOCAL_Y * Math.sin(tiltRad);
  const tipY = pipY + TIP_LOCAL_Y * Math.cos(tiltRad);

  // ── Glow target ───────────────────────────────────────────────────────────
  const glowX = phase === 'idle' ? sampleX : flaskX;
  const glowY = phase === 'idle' ? sampleCY : flaskCY;
  const showGlow = nearTarget && isDraggable;

  // Liquid color (saline solution — colorless, matches S4 initial flask state)
  const liquidColor = sampleColor;

  // Status text
  const statusText =
    phase === 'idle' ? 'Arrastra la pipeta hasta la muestra'
    : phase === 'aspirating' ? 'Aspirando muestra...'
    : phase === 'loaded' ? 'Arrastra la pipeta al matraz'
    : phase === 'draining' ? 'Transfiriendo al matraz...'
    : `Muestra transferida — ${pipetteVolume.toFixed(2)} mL`;

  const statusColor =
    phase === 'done' ? '#15803D'
    : phase === 'aspirating' || phase === 'draining' ? '#B45309'
    : '#1F5FAD';

  // ── Source vessel visuals ─────────────────────────────────────────────────
  // A tag such as "~10 mL" means the sample was pre-measured into a graduated
  // cylinder (P7: ~10 mL of peroxide in a 25 mL cylinder); otherwise a beaker.
  const sourceIsCylinder = /mL/.test(String(sourceTag?.[1] || ''));
  // Beaker (local coords, origin at rim centre)
  const bkLiqTop = sampleH * (1 - sampleLiquidFraction);
  // Cylinder (scene coords): 25 mL scale, 0 mL at cylZeroY
  const cylHalf = 14;
  const cylFootTop = benchY - 7;
  const cylZeroY = cylFootTop - 5;
  const cylPxPerMl = 5.28;
  const cylRimY = cylZeroY - 25 * cylPxPerMl - 10;
  const cylVol = Math.max(0, 10 - pipetteVolume * (0.7 - sampleLiquidFraction) / 0.12);
  const cylLiqTop = cylZeroY - cylVol * cylPxPerMl;

  return (
    <Stage width={Math.round(width * scale)} height={Math.round(height * scale)} scaleX={scale} scaleY={scale}>
      <Layer>

        {/* Lab wall + epoxy bench */}
        <LabEnvironment width={width} height={height} benchY={benchY} frontDepth={14} edgeH={10} />

        {/* ── Source: beaker (P3/P4 saline) ─────────────────────────────── */}
        <Group x={sampleX} y={sampleTopY} opacity={sourceIsCylinder ? 0 : 1}>
          <Ellipse x={0} y={sampleH} {...contactShadow(36)} />
          {/* Glass body */}
          <Line
            points={[-24, 0, 24, 0, 28, sampleH - 3, 26, sampleH, -26, sampleH, -28, sampleH - 3]}
            closed {...glassBodyFill(-28, 28)} {...glassStroke}
          />
          {/* Liquid */}
          <Line
            points={[-22.4, bkLiqTop, 22.4, bkLiqTop, 26, sampleH - 3, 24.5, sampleH - 2, -24.5, sampleH - 2, -26, sampleH - 3]}
            closed {...liquidBodyFill(visibleTint(liquidColor), -26, 26, 0.6)}
          />
          <Line
            points={[-22.4, bkLiqTop, 22.4, bkLiqTop, 26, sampleH - 3, -26, sampleH - 3]}
            closed {...liquidDepthFill(bkLiqTop, sampleH, liquidColor)} listening={false}
          />
          <Line
            points={[-22.4, bkLiqTop - 1.5, -16, bkLiqTop, 16, bkLiqTop, 22.4, bkLiqTop - 1.5]}
            stroke={shade(liquidColor, -0.45, 0.85)} strokeWidth={1.1} tension={0.3}
          />
          <Line points={[-20, bkLiqTop + 1.6, 18, bkLiqTop + 1.6]} stroke="white" strokeWidth={0.9} opacity={0.5} />
          {/* Thick base */}
          <Line points={[-26, sampleH - 2.5, 26, sampleH - 2.5]} stroke="rgba(150,178,194,0.6)" strokeWidth={2.4} />
          {/* Engraved graduations */}
          <Line points={[14, sampleH * 0.3, 21, sampleH * 0.3]} stroke={PALETTE.engrave} strokeWidth={0.9} />
          <Line points={[16, sampleH * 0.45, 21.6, sampleH * 0.45]} stroke={PALETTE.engrave} strokeWidth={0.7} />
          <Line points={[14.5, sampleH * 0.6, 22.4, sampleH * 0.6]} stroke={PALETTE.engrave} strokeWidth={0.9} />
          <Line points={[16.5, sampleH * 0.75, 23, sampleH * 0.75]} stroke={PALETTE.engrave} strokeWidth={0.7} />
          {/* Inner wall + speculars */}
          <Line points={[-21.8, 2, -25.6, sampleH - 4]} {...glassInnerStroke} opacity={0.7} />
          <Line points={[-19.5, 6, -22.6, sampleH - 10]} stroke="white" strokeWidth={2.6} opacity={0.45} lineCap="round" />
          <Line points={[20.5, 10, 23.4, sampleH - 14]} stroke="white" strokeWidth={1} opacity={0.35} lineCap="round" />
          {/* Rim with pouring lip */}
          <Line points={[-24, 0, 24, 0]} stroke={PALETTE.glassRim} strokeWidth={2.4} lineCap="round" />
          <Line points={[-24, 0, -29, -4, -20, 0]} closed fill="rgba(200,214,224,0.7)" stroke={PALETTE.glassEdge} strokeWidth={0.8} />
          {/* Label */}
          <TapeLabel x={-19} y={14} w={34} h={20} lines={sourceTag} />
        </Group>

        {/* ── Source: 25 mL graduated cylinder (P7) ─────────────────────── */}
        <Group x={sampleX} y={0} opacity={sourceIsCylinder ? 1 : 0}>
          <Ellipse x={0} y={benchY} {...contactShadow(30)} />
          {/* Hexagonal foot */}
          <Line
            points={[-22, benchY, 22, benchY, 18, cylFootTop, -18, cylFootTop]}
            closed {...glassBodyFill(-22, 22)} {...glassStroke}
          />
          <Line points={[-20, benchY - 1.5, 20, benchY - 1.5]} stroke="rgba(150,178,194,0.55)" strokeWidth={2} />
          {/* Column */}
          <Line
            points={[-cylHalf, cylRimY, cylHalf, cylRimY, cylHalf, cylFootTop, -cylHalf, cylFootTop]}
            closed {...glassBodyFill(-cylHalf, cylHalf)} {...glassStroke}
          />
          {/* Liquid */}
          <Rect
            x={-cylHalf + 1.8} y={cylLiqTop}
            width={(cylHalf - 1.8) * 2} height={Math.max(0.01, cylZeroY - cylLiqTop)}
            {...liquidBodyFill(visibleTint(liquidColor), 0, (cylHalf - 1.8) * 2, 0.7)}
          />
          <Line
            points={[-cylHalf + 1.8, cylLiqTop - 2, -5, cylLiqTop, 5, cylLiqTop, cylHalf - 1.8, cylLiqTop - 2]}
            stroke={shade(liquidColor, -0.5, 0.9)} strokeWidth={1} tension={0.35}
          />
          <Line points={[-cylHalf + 1.8, cylZeroY + 1, cylHalf - 1.8, cylZeroY + 1]} stroke="rgba(150,178,194,0.6)" strokeWidth={2.2} />
          {/* Engraved scale 0–25 mL */}
          {Array.from({ length: 26 }, (_, i) => i).map((ml) => (
            <Line
              key={`cg-${ml}`}
              points={[-cylHalf + 2, cylZeroY - ml * cylPxPerMl, -cylHalf + (ml % 5 === 0 ? 10 : 6), cylZeroY - ml * cylPxPerMl]}
              stroke={PALETTE.engrave} strokeWidth={ml % 5 === 0 ? 0.9 : 0.55}
              opacity={ml === 0 ? 0 : 1}
            />
          ))}
          {[5, 10, 15, 20, 25].map((ml) => (
            <Text
              key={`cn-${ml}`}
              x={-cylHalf + 10.5} y={cylZeroY - ml * cylPxPerMl - 3}
              text={String(ml)} fontSize={5.8} fontFamily={MONO} fill={PALETTE.engraveText}
            />
          ))}
          <Text x={-cylHalf} y={cylRimY + 3} width={cylHalf * 2} align="center"
            text="mL" fontSize={5} fontFamily={MONO} fill={PALETTE.engraveText} />
          {/* Inner wall + speculars */}
          <Line points={[-cylHalf + 2, cylRimY + 2, -cylHalf + 2, cylFootTop - 1]} {...glassInnerStroke} opacity={0.6} />
          <Line points={[cylHalf - 4.5, cylRimY + 8, cylHalf - 4.5, cylFootTop - 8]} stroke="white" strokeWidth={1} opacity={0.35} />
          {/* Rim with spout */}
          <Line points={[-cylHalf - 0.5, cylRimY, cylHalf + 0.5, cylRimY]} stroke={PALETTE.glassRim} strokeWidth={2.2} lineCap="round" />
          <Line points={[-cylHalf, cylRimY, -cylHalf - 5, cylRimY - 4, -cylHalf + 6, cylRimY]} closed fill="rgba(200,214,224,0.7)" stroke={PALETTE.glassEdge} strokeWidth={0.8} />
          {/* Tape label */}
          <TapeLabel x={-cylHalf - 2} y={cylZeroY - 21} w={cylHalf * 2 + 4} h={20} lines={sourceTag} />
        </Group>

        <Text
          x={sampleX - 50} y={benchY + 1}
          text={sourceCaption}
          fontSize={9.5} fill={PALETTE.labelOnBench}
          fontFamily="IBM Plex Sans"
          width={100} align="center"
        />

        {/* ── Erlenmeyer flask (right) ──────────────────────────────────── */}
        <Erlenmeyer
          x={flaskX} y={flaskY}
          liquidColor={liquidColor}
          fillLevel={flaskFill}
          capacity={flaskCapacity}
        />
        <Text
          x={flaskX - 70} y={benchY + 1}
          text={flaskLabel}
          fontSize={9.5} fill={PALETTE.labelOnBench}
          fontFamily="IBM Plex Sans"
          width={140} align="center"
        />

        {/* ── Target proximity feedback ─────────────────────────────────── */}
        <Circle
          x={glowX} y={glowY}
          radius={70}
          fill="rgba(31, 95, 173, 0.10)"
          stroke="rgba(31, 95, 173, 0.55)" strokeWidth={1.2} dash={[5, 4]}
          opacity={showGlow ? 1 : 0}
          listening={false}
        />

        {/* ── Draggable pipette ─────────────────────────────────────────── */}
        <Group x={0} y={0} {...dragHandlers}>
          <Group x={pipX} y={pipY} rotation={tiltAngle}>
            <VolumetricPipette fill={pipetteFillFraction} color={liquidColor} volume={pipetteVolume} />

            {/* Transparent hit area for drag */}
            <Rect x={-14} y={-24} width={28} height={235}
              fill="rgba(0,0,0,0.001)" />
          </Group>
        </Group>

        {/* Front glass of the source vessel (pipette reads as inside it) */}
        <Group listening={false} x={sampleX}>
          <Line points={[-19.5, sampleTopY + 6, -22.6, sampleTopY + sampleH - 10]} stroke="white" strokeWidth={2} opacity={sourceIsCylinder ? 0 : 0.28} lineCap="round" />
          <Line points={[-cylHalf + 4, cylRimY + 6, -cylHalf + 4, cylFootTop - 6]} stroke="white" strokeWidth={2.2} opacity={sourceIsCylinder ? 0.4 : 0} lineCap="round" />
        </Group>

        {/* ── Pour animation: pipette tip (inside the neck) → liquid surface ── */}
        <PourAnimation
          fromX={tipX} fromY={tipY}
          toX={flaskX} toY={flaskY + 158 - Math.max(flaskFill, 0.015) * 120}
          isPouring={isPouring}
          color={liquidColor}
        />

        {/* ── Status text ───────────────────────────────────────────────── */}
        <Text
          x={width / 2 - 130} y={14}
          text={statusText}
          fontSize={11} fill={statusColor}
          fontFamily="IBM Plex Sans" fontStyle="bold"
          width={260} align="center"
        />

        {/* ── Pipette label ─────────────────────────────────────────────── */}
        <Text
          x={pipRestX - 60} y={benchY + 1}
          text={`Pipeta volumétrica ${pipetteVolume} mL`}
          fontSize={9} fill={PALETTE.labelOnBench}
          fontFamily="IBM Plex Sans"
          width={120} align="center"
        />

      </Layer>
    </Stage>
  );
}
