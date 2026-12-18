import { useState, useEffect, useRef } from 'react';
import { Stage, Layer, Group, Rect, Line, Text, Ellipse } from 'react-konva';
import GraduatedCylinder from './GraduatedCylinder';
import Erlenmeyer from './Erlenmeyer';
import PrecipitateEffect from './PrecipitateEffect';
import PourAnimation from './PourAnimation';
import FoilCover from './FoilCover';
import LabEnvironment from './LabEnvironment';
import {
  PALETTE, MONO, glassBodyFill, glassStroke, glassInnerStroke, liquidBodyFill,
  liquidDepthFill, shade, hGradient, vGradient, contactShadow,
} from './labTheme';

/**
 * Interactive bottle-to-graduated-cylinder-to-flask measurement canvas.
 *
 * Phase 1: Hold the BOTTLE to pour water into the graduated cylinder.
 * Phase 2: Hold the CYLINDER to pour water into the Erlenmeyer flask.
 *
 * Both interactions are press-and-hold on the canvas objects.
 * Tilt animations ramp smoothly via requestAnimationFrame.
 *
 * react-konva rules enforced:
 *   - No conditional rendering inside Layer — opacity toggle only.
 *   - setState deferred in Konva event handlers via setTimeout(fn, 0).
 *   - getStage() wrapped in try-catch.
 *   - Hit areas use "rgba(0,0,0,0.001)" fill.
 */

function setCursor(e, cursor) {
  try {
    const stage = e.target?.getStage?.();
    if (stage) stage.container().style.cursor = cursor;
  } catch { /* ignore */ }
}

// ── Reagent bottle (drawn in local coords, base centre at 0,0) ───────────────
//
// clear → borosilicate reagent bottle with a blue PP screw cap
// amber → amber-glass dropper bottle with a black collar and rubber teat
function ReagentBottle({
  isAmber, bodyW, bodyH, neckW, neckH, capH, bulbH,
  liquidColor, liquidOffset, label, showCap = true, showShadow = false,
}) {
  const hw = bodyW / 2;
  const nw = neckW / 2;
  const top = -bodyH;
  const neckTop = top - neckH;
  // Rounded heel, straight wall, sloped shoulder, neck with thread bead.
  const outline = [
    -hw + 4, 0, hw - 4, 0, hw, -4,
    hw, top + 6,
    hw - 3, top - 1,
    nw + 3, neckTop + 8,
    nw, neckTop + 4,
    nw, neckTop,
    -nw, neckTop,
    -nw, neckTop + 4,
    -nw - 3, neckTop + 8,
    -hw + 3, top - 1,
    -hw, top + 6,
    -hw, -4,
  ];

  const bodyFill = isAmber
    ? hGradient(-hw, hw, [
      0, 'rgba(46, 20, 6, 0.95)',
      0.12, 'rgba(110, 54, 18, 0.9)',
      0.3, 'rgba(150, 82, 32, 0.82)',
      0.6, 'rgba(126, 64, 22, 0.86)',
      0.88, 'rgba(84, 38, 12, 0.92)',
      1, 'rgba(40, 16, 4, 0.96)',
    ])
    : glassBodyFill(-hw, hw);
  const edge = isAmber ? 'rgba(36, 16, 4, 0.9)' : PALETTE.glassEdge;

  const liqTop = top + liquidOffset;
  const liqW = bodyW - 5;
  const labelW = isAmber ? 28 : 42;
  const labelH = isAmber ? 28 : 38;
  const labelY = top + bodyH * (isAmber ? 0.22 : 0.28);

  return (
    <Group>
      <Ellipse x={0} y={0} {...contactShadow(hw + 10)} opacity={showShadow ? 1 : 0} />

      {/* Liquid (behind the glass so it reads as being inside it) */}
      <Rect
        x={-liqW / 2} y={liqTop} width={liqW} height={Math.max(0.01, -3 - liqTop)}
        {...liquidBodyFill(liquidColor, 0, liqW, isAmber ? 0.5 : 0.6)}
        cornerRadius={[0, 0, 3, 3]}
      />
      <Rect
        x={-nw + 1.5} y={neckTop + 3} width={neckW - 3} height={Math.max(0.01, neckH + 2)}
        {...liquidBodyFill(liquidColor, 0, neckW - 3, isAmber ? 0.45 : 0.5)}
      />

      {/* Glass body */}
      <Line points={outline} closed {...bodyFill} stroke={edge} strokeWidth={1} lineJoin="round" />
      {/* Thick base */}
      <Line points={[-hw + 3, -2, hw - 3, -2]} stroke={isAmber ? 'rgba(30,12,2,0.6)' : 'rgba(150,178,194,0.6)'} strokeWidth={2.6} />

      {/* Meniscus */}
      <Line
        points={[-liqW / 2, liqTop - 1.4, -liqW / 4, liqTop, liqW / 4, liqTop, liqW / 2, liqTop - 1.4]}
        stroke={isAmber ? 'rgba(20, 8, 2, 0.55)' : shade(liquidColor, -0.45, 0.8)}
        strokeWidth={0.9} tension={0.3}
      />

      {/* Technical label */}
      <Rect
        x={-labelW / 2} y={labelY} width={labelW} height={labelH} cornerRadius={1}
        {...vGradient(0, labelH, [0, '#FCFCF9', 1, '#E7E8E3'])}
        stroke="rgba(50,60,70,0.35)" strokeWidth={0.5}
      />
      <Rect x={-labelW / 2} y={labelY} width={labelW} height={isAmber ? 3 : 4} fill="#3F5E7A" />
      <Text
        x={-labelW / 2} y={labelY + (isAmber ? 6 : 8)} width={labelW}
        text={label} fontSize={isAmber ? 6.5 : 7.5} fill="#1F2A33" fontStyle="bold"
        fontFamily={MONO} align="center" lineHeight={1.25}
      />
      <Line
        points={[-labelW / 2 + 3, labelY + labelH - 4, labelW / 2 - 3, labelY + labelH - 4]}
        stroke="rgba(60,70,80,0.35)" strokeWidth={0.5}
      />

      {/* Speculars */}
      <Line points={[-hw + 4, top + 8, -hw + 4, -8]} stroke="white" strokeWidth={isAmber ? 2 : 3}
        opacity={isAmber ? 0.28 : 0.5} lineCap="round" />
      <Line points={[-hw + 8.5, top + 12, -hw + 8.5, -14]} stroke="white" strokeWidth={0.8}
        opacity={isAmber ? 0.15 : 0.3} lineCap="round" />
      <Line points={[hw - 3, top + 10, hw - 3, -10]} stroke={isAmber ? '#E0A060' : 'white'} strokeWidth={1}
        opacity={0.3} lineCap="round" />
      <Line points={[-nw + 1.5, neckTop + 2, -nw + 1.5, neckTop + neckH - 2]} stroke="white" strokeWidth={1}
        opacity={0.4} lineCap="round" />

      {/* Neck lip */}
      <Rect
        x={-nw - 1} y={neckTop - 2} width={neckW + 2} height={4} cornerRadius={2}
        fill={isAmber ? '#5A2A0C' : 'rgba(214, 226, 234, 0.9)'} stroke={edge} strokeWidth={0.7}
      />

      {/* === Blue PP screw cap (clear style) === */}
      <Group opacity={!isAmber && showCap ? 1 : 0}>
        <Rect
          x={-nw - 2.5} y={neckTop - capH - 3} width={neckW + 5} height={Math.max(1, capH + 1)}
          cornerRadius={[2.5, 2.5, 1, 1]}
          {...hGradient(-nw - 2.5, nw + 2.5, [0, '#142F5A', 0.3, '#3A6DB5', 0.55, '#2A5598', 1, '#10264A'])}
          stroke="#0C1D38" strokeWidth={0.6}
        />
        {Array.from({ length: 6 }, (_, i) => (
          <Line
            key={`rib-${i}`}
            points={[-nw - 0.5 + i * ((neckW + 1) / 5), neckTop - capH - 1.5, -nw - 0.5 + i * ((neckW + 1) / 5), neckTop - 2.5]}
            stroke="rgba(8, 20, 40, 0.45)" strokeWidth={0.6}
          />
        ))}
      </Group>

      {/* === Dropper: black collar + rubber teat (amber style) === */}
      <Group opacity={isAmber ? 1 : 0}>
        <Rect x={-0.9} y={neckTop - bulbH + 4} width={1.8} height={bulbH + neckH - 2}
          fill="rgba(220, 200, 170, 0.5)" />
        <Rect
          x={-nw - 1.5} y={neckTop - 6} width={neckW + 3} height={7} cornerRadius={1}
          {...vGradient(0, 7, [0, '#4A4F55', 0.4, '#24272B', 1, '#0F1113'])}
        />
        <Rect
          x={-6.5} y={neckTop - bulbH + 1} width={13} height={bulbH - 6}
          cornerRadius={[6.5, 6.5, 3, 3]}
          {...hGradient(-6.5, 6.5, [0, '#141516', 0.3, '#3A3C3F', 0.55, '#26282A', 1, '#0C0D0E'])}
        />
        <Line points={[-3.5, neckTop - bulbH + 5, -3.5, neckTop - 8]} stroke="white" strokeWidth={1}
          opacity={0.18} lineCap="round" />
      </Group>
    </Group>
  );
}

/** Loose cap lying on the bench while the bottle is poured. */
function LooseCap({ x, y, w, h, opacity }) {
  return (
    <Group x={x} y={y} opacity={opacity} listening={false}>
      <Ellipse x={w / 2} y={h + 0.5} {...contactShadow(w * 0.7)} />
      <Rect
        x={0} y={0} width={w} height={h} cornerRadius={[2.5, 2.5, 1, 1]}
        {...hGradient(0, w, [0, '#142F5A', 0.3, '#3A6DB5', 0.55, '#2A5598', 1, '#10264A'])}
        stroke="#0C1D38" strokeWidth={0.6}
      />
    </Group>
  );
}

export default function BottleBench({
  width = 600,
  height = 480,
  currentVolume = 0,
  maxVolume = 25,
  isFilling = false,
  liquidColor = '#DCE8F5',
  sampleName = 'Agua\nDestilada',
  // Flask props
  showFlask = false,
  flaskFillLevel = 0.08,
  flaskLiquidColor = '#DCE8F5',
  flaskShape = 'erlenmeyer',        // 'erlenmeyer' | 'beaker'
  flaskCapacity = 250,              // mL — scales the Erlenmeyer graduations
  flaskLabel = 'Matraz 100 mL',
  flaskContentLabel = '10 mL\nmuestra',
  // Existing precipitate dissolves as the pour progresses (0 → no fade, 1 → gone)
  existingPrecipitateFade = 0,
  // Drain (cylinder → flask) props
  isDraining = false,
  // Canvas interaction callbacks
  onBottlePress = null,
  onCylinderPress = null,
  // Bottle appearance
  bottleStyle = 'clear',
  showBottle = true,
  // Precipitate (grows during drain for current step)
  precipitate = null,
  precipitateProgress = 0,
  // Existing precipitate from previous steps (always visible)
  existingPrecipitate = null,
  // Foil cover
  foilCovered = false,
}) {
  // ── Bottle style (clear vs amber) ────────────────────────────
  const isAmber = bottleStyle === 'amber';
  // ── Layout (shifts left when flask is visible) ─────────────────
  const benchY = height - 20;
  // The layout below is designed for a 600 px canvas; a wider canvas (it
  // fills its card) just centres the apparatus. Purely a translation, so
  // every hold target, tilt pivot and pour stream keeps its relative geometry.
  const contentOffsetX = Math.max(0, (width - 600) / 2);

  const bottleStandX = showFlask ? 88 : 120;
  const cylX = showFlask ? 235 : 320;
  const flaskCenterX = 420;

  const cylTubeW = maxVolume <= 10 ? 28 : maxVolume >= 100 ? 44 : 36;
  const cylTubeH = showFlask ? 210 : 240;
  const cylBaseH = 10;
  const cylY = benchY - cylTubeH - cylBaseH;
  const cylSpoutY = cylY;

  // ── Bottle geometry (dropper bottle when amber) ───────────────
  const bottleBodyW = isAmber ? 34 : 50;
  const bottleBodyH = isAmber ? 70 : 130;
  const bottleNeckW = isAmber ? 10 : 18;
  const bottleNeckH = isAmber ? 14 : 34;
  const bottleCapH = isAmber ? 0 : 10;
  const bottleBulbH = 20; // rubber dropper bulb height (amber only)
  const bottleTopH = isAmber ? bottleBulbH : bottleCapH;
  const bottleTotalH = bottleBodyH + bottleNeckH + bottleTopH;
  // Distance from the base to the point the liquid leaves the bottle: the
  // open neck lip for the screw-cap bottle (the cap is set aside while
  // pouring), the dropper top for the amber dropper bottle.
  const bottleSpoutLen = isAmber ? bottleTotalH : bottleBodyH + bottleNeckH + 2;

  const bottleBaseY = benchY - 4;

  // ── Flask geometry (matches Erlenmeyer component defaults) ────
  const flaskTotalH = 160; // 120 body + 40 neck
  const flaskMouthY = benchY - flaskTotalH;
  // Beaker variant: shorter, open cylinder — mouth sits lower
  const beakerTopY = benchY - 112;
  const beakerLiquidH = flaskFillLevel * 104;
  const flaskPourTargetY = flaskShape === 'beaker' ? beakerTopY : flaskMouthY;

  // ── Bottle tilt animation (bottle → cylinder) ─────────────────
  const [tiltProgress, setTiltProgress] = useState(0);
  const [animTime, setAnimTime] = useState(0);
  const tiltRef = useRef(0);
  const rafRef = useRef(null);
  const directionRef = useRef('idle');

  useEffect(() => {
    let lastTs = null;
    let running = true;
    const RAMP_UP_MS = 800;
    const RAMP_DOWN_MS = 700;

    directionRef.current = isFilling ? 'up' : 'down';

    const frame = (ts) => {
      if (!running) return;
      const dt = lastTs !== null ? Math.min(ts - lastTs, 50) : 0;
      lastTs = ts;

      const current = tiltRef.current;
      const dir = directionRef.current;

      if (dir === 'up' && current < 1) {
        tiltRef.current = Math.min(1, current + dt / RAMP_UP_MS);
      } else if (dir === 'down' && current > 0) {
        tiltRef.current = Math.max(0, current - dt / RAMP_DOWN_MS);
      }

      const t = tiltRef.current;
      const eased = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
      setTiltProgress(eased);
      setAnimTime(ts * 0.001);

      if ((dir === 'up' && tiltRef.current < 1) || (dir === 'down' && tiltRef.current > 0)) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        rafRef.current = null;
      }
    };

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const target = isFilling ? 1 : 0;
    if (tiltRef.current !== target) {
      rafRef.current = requestAnimationFrame(frame);
    } else if (isFilling) {
      const pourFrame = (ts) => {
        if (!running) return;
        setAnimTime(ts * 0.001);
        rafRef.current = requestAnimationFrame(pourFrame);
      };
      rafRef.current = requestAnimationFrame(pourFrame);
    }

    return () => {
      running = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isFilling]);

  // ── Cylinder tilt animation (cylinder → flask) ────────────────
  const [cylTiltProgress, setCylTiltProgress] = useState(0);
  const cylTiltRef = useRef(0);
  const cylRafRef = useRef(null);
  const cylDirRef = useRef('idle');

  useEffect(() => {
    let lastTs = null;
    let running = true;
    const RAMP_UP_MS = 600;
    const RAMP_DOWN_MS = 500;

    cylDirRef.current = isDraining ? 'up' : 'down';

    const frame = (ts) => {
      if (!running) return;
      const dt = lastTs !== null ? Math.min(ts - lastTs, 50) : 0;
      lastTs = ts;

      const current = cylTiltRef.current;
      const dir = cylDirRef.current;

      if (dir === 'up' && current < 1) {
        cylTiltRef.current = Math.min(1, current + dt / RAMP_UP_MS);
      } else if (dir === 'down' && current > 0) {
        cylTiltRef.current = Math.max(0, current - dt / RAMP_DOWN_MS);
      }

      const t = cylTiltRef.current;
      const eased = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
      setCylTiltProgress(eased);
      setAnimTime(ts * 0.001);

      if ((dir === 'up' && cylTiltRef.current < 1) || (dir === 'down' && cylTiltRef.current > 0)) {
        cylRafRef.current = requestAnimationFrame(frame);
      } else {
        cylRafRef.current = null;
      }
    };

    if (cylRafRef.current) cancelAnimationFrame(cylRafRef.current);
    const target = isDraining ? 1 : 0;
    if (cylTiltRef.current !== target) {
      cylRafRef.current = requestAnimationFrame(frame);
    } else if (isDraining) {
      const holdFrame = (ts) => {
        if (!running) return;
        setAnimTime(ts * 0.001);
        cylRafRef.current = requestAnimationFrame(holdFrame);
      };
      cylRafRef.current = requestAnimationFrame(holdFrame);
    }

    return () => {
      running = false;
      if (cylRafRef.current) cancelAnimationFrame(cylRafRef.current);
    };
  }, [isDraining]);

  // ── Derived values ─────────────────────────────────────────────

  // Bottle tilt (bottle → cylinder)
  const tiltDeg = tiltProgress * 100;
  const tiltRad = tiltDeg * Math.PI / 180;

  const targetSpoutX = cylX - cylTubeW / 2 - 5;
  const targetSpoutY = cylSpoutY;
  const targetPivotX = targetSpoutX - bottleSpoutLen * Math.sin(tiltRad);
  const targetPivotY = targetSpoutY + bottleSpoutLen * Math.cos(tiltRad);

  const bottlePivotX = bottleStandX + tiltProgress * (targetPivotX - bottleStandX);
  const bottlePivotY = bottleBaseY + tiltProgress * (targetPivotY - bottleBaseY);

  const bottleSpoutX = bottlePivotX + bottleSpoutLen * Math.sin(tiltRad);
  const bottleSpoutY = bottlePivotY - bottleSpoutLen * Math.cos(tiltRad);

  // Cylinder tilt for pour-to-flask
  const cylMaxTiltDeg = 100;
  const cylTiltDeg = cylTiltProgress * cylMaxTiltDeg;
  const cylTiltRad = cylTiltDeg * Math.PI / 180;
  const cylTotalH = cylTubeH + cylBaseH;

  // Slide cylinder toward flask during tilt so spout reaches flask mouth
  const maxCylTiltRad = cylMaxTiltDeg * Math.PI / 180;
  const spoutGoalX = flaskCenterX - 25;
  const spoutGoalY = flaskPourTargetY - 18;
  const cylSlideX = spoutGoalX - cylX - cylTotalH * Math.sin(maxCylTiltRad);
  const cylSlideY = spoutGoalY - benchY + cylTotalH * Math.cos(maxCylTiltRad);
  const cylAnimX = cylX + cylTiltProgress * cylSlideX;
  const cylAnimY = benchY + cylTiltProgress * cylSlideY;

  // Cylinder spout world position when tilted + slid
  const cylSpoutWorldX = cylAnimX + cylTotalH * Math.sin(cylTiltRad);
  const cylSpoutWorldY = cylAnimY - cylTotalH * Math.cos(cylTiltRad);

  // Pour streams land on the liquid surface inside the receiving vessel
  // (not on its rim/mouth), as drawn.
  const cylSurfaceY = cylY + cylTubeH * (1 - Math.min(1, Math.max(0, currentVolume / maxVolume))) - 2;
  const flaskSurfaceY = flaskShape === 'beaker'
    ? benchY - 3 - beakerLiquidH
    : flaskMouthY + 158 - Math.max(0.015, flaskFillLevel) * 120;

  // Pour streams
  const bottlePourActive = tiltProgress > 0.55 && isFilling;
  const cylPourActive = isDraining && cylTiltProgress > 0.5 && currentVolume > 0;

  // Bottle interactive (not while filling or draining)
  const bottleListening = showBottle && !isDraining && cylTiltProgress < 0.01;
  // Cylinder interactive (has volume and not currently filling from bottle)
  const cylinderListening = currentVolume > 0 || isDraining;

  return (
    <Stage width={width} height={height}>
      <Layer>
        {/* Lab wall + epoxy bench (always the first child) */}
        <LabEnvironment width={width} height={height} benchY={benchY} frontDepth={14} edgeH={6} />

        {/* Apparatus, centred when the canvas is wider than its 600 px layout */}
        <Group x={contentOffsetX}>

          {/* ── FLASK (Erlenmeyer or beaker, always rendered) ───── */}
          <Group opacity={showFlask ? 1 : 0}>
            <Group opacity={flaskShape === 'erlenmeyer' ? 1 : 0}>
              <Erlenmeyer
                x={flaskCenterX}
                y={flaskMouthY}
                fillLevel={flaskFillLevel}
                liquidColor={flaskLiquidColor}
                capacity={flaskCapacity}
              />
            </Group>

            {/* Beaker variant (P6 dissolution step) */}
            <Group opacity={flaskShape === 'beaker' ? 1 : 0}>
              <Ellipse x={flaskCenterX} y={benchY} {...contactShadow(62)} />
              {/* Liquid clipped to beaker interior */}
              <Group
                clipFunc={(ctx) => {
                  ctx.beginPath();
                  ctx.moveTo(flaskCenterX - 45, beakerTopY + 2);
                  ctx.lineTo(flaskCenterX + 45, beakerTopY + 2);
                  ctx.lineTo(flaskCenterX + 49, benchY - 2);
                  ctx.lineTo(flaskCenterX - 49, benchY - 2);
                  ctx.closePath();
                }}
              >
                <Rect
                  x={flaskCenterX - 50}
                  y={benchY - 2 - beakerLiquidH}
                  width={100}
                  height={Math.max(0.01, beakerLiquidH)}
                  {...liquidBodyFill(flaskLiquidColor, 0, 100, 0.72)}
                />
                <Rect
                  x={flaskCenterX - 50}
                  y={benchY - 2 - beakerLiquidH}
                  width={100}
                  height={Math.max(0.01, beakerLiquidH)}
                  {...liquidDepthFill(0, Math.max(1, beakerLiquidH), flaskLiquidColor)}
                />
              </Group>
              {/* Concave meniscus */}
              <Line
                points={[
                  flaskCenterX - 47, benchY - 4 - beakerLiquidH,
                  flaskCenterX - 30, benchY - 2 - beakerLiquidH,
                  flaskCenterX + 30, benchY - 2 - beakerLiquidH,
                  flaskCenterX + 47, benchY - 4 - beakerLiquidH,
                ]}
                tension={0.3}
                stroke={shade(flaskLiquidColor, -0.45, 0.85)} strokeWidth={1.1}
                opacity={beakerLiquidH > 2 ? 1 : 0}
              />
              {/* Glass body */}
              <Line
                points={[
                  flaskCenterX - 48, beakerTopY,
                  flaskCenterX + 48, beakerTopY,
                  flaskCenterX + 52, benchY - 4,
                  flaskCenterX + 48, benchY,
                  flaskCenterX - 48, benchY,
                  flaskCenterX - 52, benchY - 4,
                ]}
                closed
                {...glassBodyFill(flaskCenterX - 52, flaskCenterX + 52)}
                {...glassStroke}
              />
              <Line points={[flaskCenterX - 49, benchY - 2.5, flaskCenterX + 49, benchY - 2.5]} stroke="rgba(150,178,194,0.6)" strokeWidth={2.6} />
              {/* Rim + pour spout */}
              <Line points={[flaskCenterX - 48, beakerTopY, flaskCenterX + 48, beakerTopY]} stroke={PALETTE.glassRim} strokeWidth={2.4} lineCap="round" />
              <Line points={[flaskCenterX - 48, beakerTopY, flaskCenterX - 57, beakerTopY - 8, flaskCenterX - 38, beakerTopY]} closed stroke={PALETTE.glassEdge} strokeWidth={0.8} fill="rgba(200,214,224,0.6)" />
              {/* Engraved graduations */}
              <Line points={[flaskCenterX + 30, beakerTopY + 24, flaskCenterX + 42, beakerTopY + 24]} stroke={PALETTE.engrave} strokeWidth={0.9} />
              <Line points={[flaskCenterX + 35, beakerTopY + 35, flaskCenterX + 43, beakerTopY + 35]} stroke={PALETTE.engrave} strokeWidth={0.6} />
              <Line points={[flaskCenterX + 32, beakerTopY + 46, flaskCenterX + 44, beakerTopY + 46]} stroke={PALETTE.engrave} strokeWidth={0.9} />
              <Line points={[flaskCenterX + 37, beakerTopY + 57, flaskCenterX + 45, beakerTopY + 57]} stroke={PALETTE.engrave} strokeWidth={0.6} />
              <Line points={[flaskCenterX + 34, beakerTopY + 68, flaskCenterX + 46, beakerTopY + 68]} stroke={PALETTE.engrave} strokeWidth={0.9} />
              <Text x={flaskCenterX + 12} y={beakerTopY + 20} text="200" fontSize={6.5} fontFamily={MONO} fill={PALETTE.engraveText} />
              <Text x={flaskCenterX + 14} y={beakerTopY + 42} text="150" fontSize={6.5} fontFamily={MONO} fill={PALETTE.engraveText} />
              <Text x={flaskCenterX + 16} y={beakerTopY + 64} text="100" fontSize={6.5} fontFamily={MONO} fill={PALETTE.engraveText} />
              {/* Inner wall + speculars */}
              <Line points={[flaskCenterX - 45.5, beakerTopY + 3, flaskCenterX - 49.2, benchY - 5]} {...glassInnerStroke} opacity={0.7} />
              <Line points={[flaskCenterX - 42, beakerTopY + 8, flaskCenterX - 45, benchY - 12]} stroke="white" strokeWidth={3} opacity={0.4} lineCap="round" />
              <Line points={[flaskCenterX + 44, beakerTopY + 14, flaskCenterX + 47, benchY - 16]} stroke="white" strokeWidth={1} opacity={0.3} lineCap="round" />
            </Group>

            {/* Precipitate mound — existing from previous steps + growing from current drain */}
            <PrecipitateEffect
              x={flaskCenterX}
              y={flaskMouthY + 40}
              width={140 * 0.7}
              height={120}
              layers={[
                // Existing precipitate from previous steps. Fades out while the
                // current pour dissolves it (P6: salt dissolving in water).
                ...(existingPrecipitate ? [{
                  type: existingPrecipitate.type || 'granular',
                  color: existingPrecipitate.color || '#FFFFFF',
                  opacity: (existingPrecipitate.opacity || 0.8) * Math.max(0, 1 - existingPrecipitateFade),
                  density: existingPrecipitate.density || 0.65,
                }] : []),
                // New precipitate growing during current drain
                ...(precipitate && precipitateProgress > 0 ? [{
                  type: precipitate.type || 'granular',
                  color: precipitate.color || '#FFFFFF',
                  opacity: (precipitate.opacity || 0.8) * Math.min(1, precipitateProgress),
                  density: (0.65) * Math.min(1, precipitateProgress),
                }] : []),
              ]}
              visible={existingPrecipitate != null || (precipitate != null && precipitateProgress > 0)}
            />

            {/* Aluminum foil cover (always rendered, opacity-toggled) */}
            <FoilCover
              x={flaskCenterX}
              y={flaskMouthY}
              visible={foilCovered}
            />

            {/* Flask label */}
            <Text
              x={flaskCenterX - 60}
              y={benchY + 3}
              width={120}
              text={flaskLabel}
              fontSize={10}
              fill={PALETTE.labelOnBench}
              fontFamily="IBM Plex Sans"
              align="center"
            />

            {/* Flask content label */}
            <Text
              x={flaskCenterX - 45}
              y={benchY - 25}
              width={90}
              text={flaskContentLabel}
              fontSize={9}
              fill={PALETTE.engraveText}
              fontFamily="IBM Plex Sans"
              align="center"
              opacity={0.7}
              lineHeight={1.2}
            />
          </Group>

          {/* ── BOTTLE (upright, hidden while tilting) ─────────────── */}
          <Group
            opacity={showBottle && tiltProgress <= 0.01 ? 1 : 0}
            listening={bottleListening}
            onPointerDown={() => setTimeout(() => onBottlePress?.(), 0)}
            onMouseEnter={(e) => setCursor(e, 'grab')}
            onMouseLeave={(e) => setCursor(e, 'default')}
          >
            <Group x={bottleStandX} y={bottleBaseY}>
              <ReagentBottle
                isAmber={isAmber}
                bodyW={bottleBodyW} bodyH={bottleBodyH}
                neckW={bottleNeckW} neckH={bottleNeckH}
                capH={bottleCapH} bulbH={bottleBulbH}
                liquidColor={liquidColor}
                liquidOffset={isAmber ? 10 : 16}
                label={sampleName}
                showShadow
              />
              {/* Generous press target over the whole bottle */}
              <Rect
                x={-bottleBodyW / 2 - 6} y={-bottleTotalH - 6}
                width={bottleBodyW + 12} height={bottleTotalH + 8}
                fill="rgba(0,0,0,0.001)"
              />
            </Group>
          </Group>

          {/* ── BOTTLE (tilting, visible only while pouring to cylinder) ── */}
          <Group
            x={bottlePivotX}
            y={bottlePivotY}
            rotation={tiltDeg}
            opacity={showBottle && tiltProgress > 0.01 ? 1 : 0}
            listening={false}
          >
            <ReagentBottle
              isAmber={isAmber}
              bodyW={bottleBodyW} bodyH={bottleBodyH}
              neckW={bottleNeckW} neckH={bottleNeckH}
              capH={bottleCapH} bulbH={bottleBulbH}
              liquidColor={liquidColor}
              liquidOffset={isAmber ? 10 : 16}
              label={sampleName}
              showCap={false}
            />
          </Group>

          {/* Cap resting on the bench while the bottle is tilted (clear style only) */}
          <LooseCap
            x={bottleStandX + bottleBodyW / 2 + 10}
            y={benchY - Math.max(1, bottleCapH + 1)}
            w={bottleNeckW + 5} h={Math.max(1, bottleCapH + 1)}
            opacity={showBottle && tiltProgress > 0.01 && !isAmber ? 1 : 0}
          />

          {/* ── POUR STREAM: bottle → cylinder ──────────────────── */}
          <PourAnimation
            fromX={bottleSpoutX}
            fromY={bottleSpoutY}
            toX={cylX}
            toY={cylSurfaceY}
            isPouring={showBottle && bottlePourActive}
            color={liquidColor}
          />

          {/* ── GRADUATED CYLINDER (in rotated group for tilt) ──── */}
          <Group
            x={cylAnimX} y={cylAnimY} rotation={cylTiltDeg}
            listening={cylinderListening}
            onPointerDown={() => setTimeout(() => onCylinderPress?.(), 0)}
            onMouseEnter={(e) => { if (currentVolume > 0) setCursor(e, 'grab'); }}
            onMouseLeave={(e) => setCursor(e, 'default')}
          >
            <GraduatedCylinder
              x={0}
              y={-(cylTubeH + 10)}
              capacity={maxVolume}
              currentVolume={currentVolume}
              liquidColor={liquidColor}
              isFlowing={isFilling}
              animTime={animTime}
              tubeWidth={cylTubeW}
              tubeHeight={cylTubeH}
              baseWidth={50}
              tiltDeg={cylTiltDeg}
            />
          </Group>

          {/* ── POUR STREAM: cylinder → flask ───────────────────── */}
          <PourAnimation
            fromX={cylSpoutWorldX}
            fromY={cylSpoutWorldY}
            toX={flaskCenterX + (flaskShape === 'beaker' ? 0 : 8)}
            toY={flaskSurfaceY}
            isPouring={cylPourActive}
            color={liquidColor}
          />

          {/* Labels */}
          <Text
            x={cylX - 50} y={cylY - 18}
            text={`Probeta ${maxVolume} mL`}
            fontSize={11} fill={PALETTE.labelOnWall}
            fontFamily="IBM Plex Sans" width={100} align="center"
            opacity={cylTiltProgress > 0.3 || tiltProgress > 0.3 ? 0 : 1}
          />
          <Text
            x={bottleStandX - 45} y={benchY + 2}
            text={sampleName.replace('\n', ' ')}
            fontSize={10.5} fill={PALETTE.labelOnBench}
            fontFamily="IBM Plex Sans" width={90} align="center"
            opacity={showBottle ? 1 : 0}
          />
        </Group>
      </Layer>
    </Stage>
  );
}
