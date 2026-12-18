import { useState, useEffect, useRef, useCallback } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Ellipse, Text } from 'react-konva';
import Erlenmeyer from './Erlenmeyer';
import PourAnimation from './PourAnimation';
import DropAnimation from './DropAnimation';
import LabEnvironment from './LabEnvironment';
import {
  PALETTE, MONO, SANS, shade, withAlpha,
  glassBodyFill, glassStroke, glassInnerStroke, liquidBodyFill,
  steelFillH, steelFillV, ironFillV, housingFillV, panelFillV,
  sphereFill, contactShadow, vGradient, hGradient,
} from './labTheme';

/**
 * Canvas for Practice 2 reflux assembly.
 *
 * Enhanced visuals:
 * - Condenser installation: animated descent with clamp and water line connection.
 * - Reflux: hot plate glowing under the flask, liquid bubbles, vapor rising into condenser,
 *   condensate dripping back, water flow particles in condenser jacket.
 *
 * react-konva rules:
 *   - No conditional rendering inside Layer — opacity toggle only.
 *   - All decorative elements always rendered.
 *   - setState deferred via setTimeout(fn, 0) inside Konva handlers.
 *   - getStage() wrapped in try-catch.
 */

const SNAP_DISTANCE = 110;
// Horizontal distance from the condenser axis to the support-stand rod. Must
// clear the flask body (half-width 70) and the hot plate (half-width 88).
const STAND_ROD_DX = 98;

function setCursor(e, cursor) {
  try {
    const stage = e.target?.getStage?.();
    if (stage) stage.container().style.cursor = cursor;
  } catch { /* ignore */ }
}

function easeInOut(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }
function sub(p, start, end) { return Math.max(0, Math.min(1, (p - start) / (end - start))); }

// Linear hex blend (RGB) — used to tint the solution as it saponifies during reflux.
function blendHex(h1, h2, t) {
  const p = (h) => { const c = h.replace('#', ''); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; };
  const [r1, g1, b1] = p(h1);
  const [r2, g2, b2] = p(h2);
  const k = Math.max(0, Math.min(1, t));
  const m = (a, b) => Math.round(a + (b - a) * k).toString(16).padStart(2, '0');
  return `#${m(r1, r2)}${m(g1, g2)}${m(b1, b2)}`;
}

// Per-step vessel configs for P2 assembly
const STEP_CONFIGS = [
  // Step 0: Fat sample — small dish
  {
    vesselType: 'dish',
    label: 'Grasa pesada',
    pourColor: '#FFFDE0',
    tiltAngle: 100,
    vesselH: 60,
    baseX: 120,
    baseY: 352, // watch glass rests on the bench top (was floating at 320)
    hint: 'Arrastra la grasa al matraz →',
  },
  // Step 1: 25 mL volumetric pipette of KOH (drawn vertically; tip at local 0,0)
  {
    vesselType: 'pipette',
    label: 'Pipeta vol. 25 mL — KOH 0.50 M',
    pourColor: '#C2DCF0', // visible aqua tint so the drain + stream read clearly
    tiltAngle: 0,
    vesselH: 150,
    baseX: 108,
    baseY: 235,
    hint: 'Arrastra la pipeta de KOH al matraz →',
  },
  // Steps 2–4: no vessel (button-only)
  { vesselType: 'none', label: '', pourColor: null, tiltAngle: 0, vesselH: 0, baseX: 0, baseY: 0, hint: '' },
  { vesselType: 'none', label: '', pourColor: null, tiltAngle: 0, vesselH: 0, baseX: 0, baseY: 0, hint: '' },
  { vesselType: 'none', label: '', pourColor: null, tiltAngle: 0, vesselH: 0, baseX: 0, baseY: 0, hint: '' },
  // Step 5: Phenolphthalein dropper (clickable)
  {
    vesselType: 'dropper',
    label: 'Fenolftaleína',
    pourColor: '#E91E8C',
    tiltAngle: 100,
    vesselH: 88,
    baseX: 120,
    baseY: 280,
    hint: 'Haz clic sobre el gotero para agregar gotas',
  },
];

// Seed-based pseudo-random for deterministic particles
function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Accent used for step/hint text (sober technical blue).
const ACCENT = '#1F5FAD';

// Allihn condenser inner tube: half-width along its length (t = 0 top → 1
// bottom). Narrow stem with five spherical bulbs.
const ALLIHN_BULBS = [0.17, 0.33, 0.49, 0.65, 0.81];
function allihnHalf(t) {
  let bulge = 0;
  for (const c of ALLIHN_BULBS) {
    const d = (t - c) / 0.068;
    if (Math.abs(d) < 1) bulge = Math.max(bulge, Math.sqrt(1 - d * d));
  }
  return 2.6 + bulge * 6.2;
}

// Outline of the KOH volumetric pipette (outer glass), tip at local (0,0).
function pipetteOuterHalf(y) {
  const ay = -y;
  if (ay <= 14) return 0.9 + (4.4 - 0.9) * (ay / 14);
  if (ay <= 44) return 4.4;
  if (ay <= 92) { const tt = (ay - 44) / 48; return 4.4 + Math.sin(tt * Math.PI) * 6.4; }
  return 4.6;
}
const PIPETTE_OUTLINE = (() => {
  const ys = [];
  for (let y = -150; y <= 0; y += 2) ys.push(y);
  const left = [];
  const right = [];
  ys.forEach((y) => { left.push(-pipetteOuterHalf(y), y); });
  [...ys].reverse().forEach((y) => { right.push(pipetteOuterHalf(y), y); });
  return [...left, ...right];
})();

export default function RefluxBench({
  width = 500,
  height = 480,
  flaskState = {},
  isAnimating = false,
  currentAction = '',
  currentStepIndex = 0,
  completed = false,
  pendingAdvance = false,
  onExecuteStep,
  isDropStep = false,
  isDropping = false,
  onAddDrop,
  dropColor = '#E91E8C',
  refluxProgress = 0,
  coolProgress = 0,
}) {
  const {
    fillLevel = 0,
    containerColor = '#DCE8F5',
    condenserOn = false,
  } = flaskState;

  // ── Master animation clock (RAF-driven) ──────────────────────────────────
  const [animTime, setAnimTime] = useState(0);
  const masterRaf = useRef(null);

  const isRefluxing = currentAction === 'reflux' && isAnimating;
  const isCooling = currentAction === 'cool' && isAnimating;
  const isInstallingCondenser = currentAction === 'attach_condenser' && isAnimating;
  const needsAnimation = isRefluxing || isInstallingCondenser;
  // Temperature readout during cooling: ~65 °C (just off reflux) → 24 °C (room temp).
  const coolTemp = Math.round(65 - 41 * coolProgress);

  useEffect(() => {
    if (!needsAnimation) {
      if (masterRaf.current) cancelAnimationFrame(masterRaf.current);
      masterRaf.current = null;
      return;
    }
    let running = true;
    const tick = (ts) => {
      if (!running) return;
      setAnimTime(ts * 0.001);
      masterRaf.current = requestAnimationFrame(tick);
    };
    masterRaf.current = requestAnimationFrame(tick);
    return () => {
      running = false;
      if (masterRaf.current) cancelAnimationFrame(masterRaf.current);
    };
  }, [needsAnimation]);

  // ── Condenser installation animation (0→1 over 1000ms) ──────────────────
  const [condenserInstallProgress, setCondenserInstallProgress] = useState(0);
  const condenserInstallRaf = useRef(null);

  useEffect(() => {
    if (!isInstallingCondenser) {
      if (condenserInstallRaf.current) cancelAnimationFrame(condenserInstallRaf.current);
      condenserInstallRaf.current = null;
      return;
    }
    let startTime = null;
    let running = true;
    const animate = (ts) => {
      if (!running) return;
      if (!startTime) startTime = ts;
      const p = Math.min(1, (ts - startTime) / 1000);
      setCondenserInstallProgress(p);
      if (p < 1) {
        condenserInstallRaf.current = requestAnimationFrame(animate);
      } else {
        condenserInstallRaf.current = null;
      }
    };
    condenserInstallRaf.current = requestAnimationFrame(animate);
    return () => {
      running = false;
      if (condenserInstallRaf.current) cancelAnimationFrame(condenserInstallRaf.current);
    };
  }, [isInstallingCondenser]);

  // Layout
  const benchY = height - 24;
  const flaskX = width / 2;
  const flaskY = height * 0.52;
  const flaskCY = flaskY + 80;
  const flaskBottomY = flaskY + 160; // Erlenmeyer neck (40) + body (120) — interior floor
  // Liquid surface inside the Erlenmeyer (LiquidFill: fillLevel = fraction of
  // the 120 px body). Bubbles, condensate and indicator drops land here.
  const liquidSurfaceY = flaskY + 40 + 120 * (1 - Math.max(0, Math.min(1, fillLevel)));
  // Inner half-width of the Erlenmeyer body at a given y (neck 15 → base 70).
  const flaskHalfAt = (yy) => 15 + 55 * Math.max(0, Math.min(1, (yy - (flaskY + 40)) / 120)) - 3;

  // Condenser geometry — the lower stopper must sit IN the flask neck (it was
  // floating ~50 px above the mouth). Anchor the bottom to the neck and keep
  // the original condenser length.
  const condenserX = flaskX;
  const condenserBottomY = flaskY + 8;            // lower stopper inside the flask neck
  const condenserTopY = condenserBottomY - 145;   // preserve original length (145)
  const condenserH = condenserBottomY - condenserTopY;

  // Show condenser: either permanently on, or during installation animation
  const showCondenser = condenserOn || isInstallingCondenser;
  const installEase = easeInOut(condenserInstallProgress);

  // During installation: condenser slides down from above
  const condenserOffsetY = isInstallingCondenser
    ? -120 * (1 - installEase)
    : 0;
  const condenserAlpha = isInstallingCondenser
    ? Math.min(1, condenserInstallProgress * 2)
    : (condenserOn ? 1 : 0);

  // Water line connection appears in second half of installation
  const waterLineAlpha = isInstallingCondenser
    ? Math.max(0, (condenserInstallProgress - 0.5) * 2)
    : (condenserOn ? 1 : 0);

  // ── Reflux animation parameters ─────────────────────────────────────────
  const t = animTime;

  // Reflux intensity grows with elapsed progress and drives bubble/wobble strength.
  // MUST be declared before the particle arrays below (they reference it) — otherwise
  // it is accessed in its temporal-dead-zone and the canvas crashes when reflux starts.
  const refluxIntensity = isRefluxing ? 0.5 + refluxProgress * 0.5 : 0;
  const liquidWobble = isRefluxing ? Math.sin(t * 3) * 0.008 * refluxIntensity : 0;

  // Boiling bubbles: nucleate on the flask floor and rise to the (shallow)
  // liquid surface, where they burst.
  const NUM_BUBBLES = 14;
  const bubbleFloorY = flaskBottomY - 3;
  const bubbleTopY = Math.min(bubbleFloorY - 4, liquidSurfaceY + 2);
  const bubbles = Array.from({ length: NUM_BUBBLES }, (_, i) => {
    const speed = 1.2 + seededRand(i * 3) * 1.1;
    const phase = ((t * speed + i / NUM_BUBBLES) % 1);
    const xOff = (seededRand(i * 7 + 1) - 0.5) * 2 * flaskHalfAt(bubbleFloorY) * 0.82;
    const r = 0.9 + seededRand(i * 5) * 1.5 * (0.4 + phase * 0.6); // grow while rising
    return {
      x: flaskX + xOff + Math.sin(t * 6 + i) * 0.8,
      y: bubbleFloorY - phase * (bubbleFloorY - bubbleTopY),
      r,
      opacity: isRefluxing ? 0.85 * refluxIntensity * Math.min(1, Math.sin(phase * Math.PI) * 1.6) : 0,
    };
  });

  // Vapour: rises from the hot liquid up through the body and neck into the
  // condenser (narrowing towards the neck).
  const NUM_VAPORS = 6;
  const vaporTopY = condenserBottomY + condenserOffsetY + 10;
  const vapors = Array.from({ length: NUM_VAPORS }, (_, i) => {
    const speed = 0.35 + seededRand(i * 11) * 0.3;
    const phase = ((t * speed + i / NUM_VAPORS) % 1);
    const y = liquidSurfaceY - 4 - (liquidSurfaceY - 4 - vaporTopY) * phase;
    const spread = flaskHalfAt(y) * 0.55;
    const xWobble = Math.sin(t * 1.7 + i * 1.9) * spread;
    return {
      x: flaskX + xWobble,
      y,
      r: 7 - phase * 3,
      opacity: isRefluxing ? 0.22 * refluxIntensity * Math.sin(phase * Math.PI) : 0,
    };
  });

  // Condensate: drops form at the condenser drip tip and fall back into the
  // boiling liquid.
  const NUM_CONDENSATE = 3;
  const dripTipY = condenserBottomY + 16;
  const condensate = Array.from({ length: NUM_CONDENSATE }, (_, i) => {
    const speed = 0.55 + seededRand(i * 17) * 0.25;
    const phase = ((t * speed + i / NUM_CONDENSATE) % 1);
    const startY = dripTipY + condenserOffsetY;
    const fall = Math.pow(phase, 1.8);
    return {
      x: flaskX + (seededRand(i * 23) - 0.5) * 1.5,
      y: startY + (liquidSurfaceY - 2 - startY) * fall,
      opacity: isRefluxing ? 0.9 * Math.min(1, Math.sin(phase * Math.PI) * 2.5) : 0,
    };
  });

  // Cooling water inside the jacket — counter-current: enters through the
  // lower side arm and leaves through the upper one, so it flows upward.
  const NUM_WATER_PARTICLES = 10;
  const waterParticles = Array.from({ length: NUM_WATER_PARTICLES }, (_, i) => {
    const speed = 0.45 + seededRand(i * 31) * 0.35;
    const phase = ((t * speed + i / NUM_WATER_PARTICLES) % 1);
    const side = i % 2 === 0 ? -1 : 1;
    const xOff = side * (9.5 + seededRand(i * 37) * 2.2);
    const topY = condenserTopY + 16;
    const botY = condenserBottomY - 18;
    return {
      x: condenserX + xOff,
      y: botY - (botY - topY) * phase,
      opacity: (isRefluxing || condenserOn) ? 0.55 * (1 - Math.abs(phase - 0.5) * 2) : 0,
    };
  });

  // Reflux ring: condensate beads running down the walls of the lower bulbs.
  const NUM_BEADS = 6;
  const condenserBeads = Array.from({ length: NUM_BEADS }, (_, i) => {
    const bulbT = ALLIHN_BULBS[2 + (i % 3)];
    const side = i < 3 ? -1 : 1;
    const run = ((t * (0.25 + seededRand(i * 41) * 0.2) + i * 0.27) % 1);
    const by = condenserTopY + 4 + (condenserH - 4) * bulbT;
    return {
      x: condenserX + side * (4.5 + run * 0.8),
      y: by - 5 + run * 10,
      opacity: isRefluxing ? 0.75 * Math.sin(run * Math.PI) : 0,
    };
  });

  // Hot plate heat flicker; the plate top is where the flask base rests
  // (Erlenmeyer: 40 px neck + 120 px body below the mouth at flaskY).
  const flameFlicker = isRefluxing ? Math.sin(t * 8) * 0.08 + Math.sin(t * 13) * 0.04 : 0;
  const plateTopY = flaskY + 160;
  const burnerX = flaskX;

  // Status label
  let statusText = '';
  if (isRefluxing) statusText = 'Reflujo en curso...';
  else if (currentAction === 'cool' && isAnimating) statusText = 'Enfriando...';
  else if (isInstallingCondenser) statusText = 'Instalando condensador...';
  else if (currentAction === 'add_indicator' && isAnimating) statusText = 'Añadiendo indicador...';
  else if (currentAction === 'weigh_and_transfer' && isAnimating) statusText = 'Transfiriendo...';
  else if (currentAction === 'add_reagent' && isAnimating) statusText = 'Agregando KOH...';

  // ── Step config ──────────────────────────────────────────────────────────
  const stepCfg = STEP_CONFIGS[Math.min(currentStepIndex, STEP_CONFIGS.length - 1)] || STEP_CONFIGS[2];

  // ── Pour animation ───────────────────────────────────────────────────────
  const [pourAnimProgress, setPourAnimProgress] = useState(0);
  const pourRafRef = useRef(null);

  const isPourAction =
    currentAction === 'weigh_and_transfer' ||
    currentAction === 'add_reagent';

  useEffect(() => {
    if (!(isAnimating && isPourAction)) {
      setPourAnimProgress(0);
      if (pourRafRef.current) cancelAnimationFrame(pourRafRef.current);
      pourRafRef.current = null;
      return;
    }

    const duration = 2500;
    let startTime = null;
    let running = true;

    const frame = (ts) => {
      if (!running) return;
      if (!startTime) startTime = ts;
      const raw = Math.min(1, (ts - startTime) / duration);
      setPourAnimProgress(raw);
      if (raw < 1) {
        pourRafRef.current = requestAnimationFrame(frame);
      } else {
        pourRafRef.current = null;
      }
    };

    if (pourRafRef.current) cancelAnimationFrame(pourRafRef.current);
    pourRafRef.current = requestAnimationFrame(frame);

    return () => {
      running = false;
      if (pourRafRef.current) cancelAnimationFrame(pourRafRef.current);
    };
  }, [isAnimating, isPourAction]);

  // ── Drag proximity state ──────────────────────────────────────────────────
  const [nearTarget, setNearTarget] = useState(false);

  const isDragStep = !completed && !isAnimating && !isDropStep &&
    stepCfg.vesselType !== 'none' && stepCfg.vesselType !== 'dropper';

  const vesselCX = stepCfg.baseX;
  const vesselCY = stepCfg.baseY - stepCfg.vesselH * 0.5;

  const checkProximity = useCallback((groupPos) => {
    const ax = vesselCX + groupPos.x;
    const ay = vesselCY + groupPos.y;
    return Math.hypot(ax - flaskX, ay - flaskCY) < SNAP_DISTANCE;
  }, [vesselCX, vesselCY, flaskX, flaskCY]);

  const dragHandlers = isDragStep ? {
    draggable: true,
    onDragMove: (e) => {
      setNearTarget(checkProximity(e.target.position()));
    },
    onDragEnd: (e) => {
      const near = checkProximity(e.target.position());
      e.target.position({ x: 0, y: 0 });
      e.target.getLayer()?.batchDraw();
      setNearTarget(false);
      if (near && onExecuteStep) setTimeout(onExecuteStep, 0);
    },
    onMouseEnter: (e) => setCursor(e, 'grab'),
    onMouseLeave: (e) => setCursor(e, 'default'),
    onDragStart: (e) => setCursor(e, 'grabbing'),
  } : {};

  // Click handlers for drop mode (add_indicator step)
  const dropClickHandlers = (isDropStep && !completed && !isDropping) ? {
    onClick: () => {
      if (onAddDrop) setTimeout(onAddDrop, 0);
    },
    onMouseEnter: (e) => setCursor(e, 'pointer'),
    onMouseLeave: (e) => setCursor(e, 'default'),
  } : {};

  // ── Compute vessel position / rotation from pour animation ───────────────
  let vesselX = stepCfg.baseX;
  let vesselY = stepCfg.baseY;
  let vesselRotation = 0;
  let liquidAlpha = 0.62;

  // The phenolphthalein dropper is held over the open flask mouth (the
  // condenser has been removed by then), so each drop falls straight from its
  // tip into the solution.
  const dropperTipY = flaskY - 24;
  if (currentStepIndex === 5) {
    vesselX = flaskX;
    vesselY = dropperTipY;
  }

  if (isAnimating && isPourAction) {
    const p = pourAnimProgress;

    if (currentStepIndex === 1) {
      // Volumetric pipette: stays vertical, slides above the flask so its tip
      // (local 0,0) sits exactly at the mouth, drains, then lifts away.
      const slideIn   = easeInOut(sub(p, 0.00, 0.22));
      const slideBack = easeInOut(sub(p, 0.86, 1.00));
      const moveFrac  = slideIn * (1 - slideBack);
      const targetX = flaskX;
      const targetY = flaskY - 2; // tip aligns with the flask mouth (el pico del matraz)
      vesselX = stepCfg.baseX + (targetX - stepCfg.baseX) * moveFrac;
      vesselY = stepCfg.baseY + (targetY - stepCfg.baseY) * moveFrac;
      vesselRotation = 0;
    } else {
      const slideIn   = easeInOut(sub(p, 0.00, 0.18));
      const tiltUp    = easeInOut(sub(p, 0.18, 0.32));
      const tiltDown  = easeInOut(sub(p, 0.72, 0.84));
      const slideBack = easeInOut(sub(p, 0.84, 1.00));

      const moveFrac = slideIn * (1 - slideBack);
      const tiltFrac = tiltUp * (1 - tiltDown);

      const maxTiltRad = stepCfg.tiltAngle * Math.PI / 180;
      const spoutGoalX = flaskX - 25;
      let targetX = spoutGoalX - stepCfg.vesselH * Math.sin(maxTiltRad);
      let targetY = stepCfg.baseY - 8;
      // The fat dish is a short vessel; the generic low target leaves it below
      // the flask neck. Lift it up to the mouth so the fat drops in at the rim.
      if (currentStepIndex === 0) {
        targetX = flaskX - 30;
        targetY = flaskY + 2;
      }

      vesselX = stepCfg.baseX + (targetX - stepCfg.baseX) * moveFrac;
      vesselY = stepCfg.baseY + (targetY - stepCfg.baseY) * moveFrac;
      vesselRotation = stepCfg.tiltAngle * tiltFrac;
      liquidAlpha = Math.max(0.18, 0.62 - tiltFrac * 0.38);
    }
  }

  // Stream source + landing depth. The pipette drains straight down from its
  // tip; tilting vessels (dish/bottle) pour from the computed spout.
  let spoutX, spoutY, pourToY;
  if (currentStepIndex === 1) {
    spoutX = vesselX;
    spoutY = vesselY + 2;
    pourToY = flaskY + 26; // stream passes through the mouth into the flask
  } else {
    const tiltRad = vesselRotation * Math.PI / 180;
    spoutX = vesselX + stepCfg.vesselH * Math.sin(tiltRad);
    spoutY = vesselY - stepCfg.vesselH * Math.cos(tiltRad);
    pourToY = flaskY + 6;
  }

  // Liquid stream is only for actual liquids (KOH). The fat (step 0) is a
  // solid — it gets a falling-clump animation instead, not a liquid pour.
  const isFatStep = currentStepIndex === 0;
  const isPipetteStep = currentStepIndex === 1;
  const isPouringStream = isPourAction && isAnimating && !isFatStep && (
    isPipetteStep
      ? (pourAnimProgress > 0.30 && pourAnimProgress < 0.84)
      : (pourAnimProgress > 0.34 && pourAnimProgress < 0.70)
  );

  // ── KOH volumetric pipette: liquid drains from the bulb toward the tip ────
  // Like the fat, fillLevel hitting the step-1 target (0.10) closes the gap
  // before pendingAdvance so the pipette doesn't refill while waiting.
  const kohTransferred = isPipetteStep && (pendingAdvance || fillLevel >= 0.095);
  let kohDrain = 0; // 0 = full pipette, 1 = empty
  if (isPipetteStep) {
    if (kohTransferred) kohDrain = 1;
    else if (isAnimating && isPourAction) kohDrain = sub(pourAnimProgress, 0.30, 0.82);
  }
  // Interior half-width of the pipette at a given local y (tip at 0, body up).
  const pipetteHalfWidth = (y) => {
    const ay = -y;
    if (ay <= 14) return 1.8;          // tip taper
    if (ay <= 44) return 3.2;          // lower stem
    if (ay <= 92) { const tt = (ay - 44) / 48; return 3.2 + Math.sin(tt * Math.PI) * 6.3; } // bulb
    return 3.2;                        // upper stem
  };
  const PIP_FULL_TOP = -90;
  const PIP_EMPTY_TOP = -12;
  const kohLiqTopY = PIP_FULL_TOP + (PIP_EMPTY_TOP - PIP_FULL_TOP) * kohDrain;
  const kohLiquidPts = [];
  {
    const bottomY = -3;
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const yy = bottomY + (kohLiqTopY - bottomY) * (i / steps);
      kohLiquidPts.push(pipetteHalfWidth(yy), yy);
    }
    for (let i = steps; i >= 0; i--) {
      const yy = bottomY + (kohLiqTopY - bottomY) * (i / steps);
      kohLiquidPts.push(-pipetteHalfWidth(yy), yy);
    }
  }
  const kohLiquidOpacity = 0.82 * (1 - sub(kohDrain, 0.86, 1.0));
  const kohMeniscusHW = pipetteHalfWidth(kohLiqTopY);

  // The fat is considered transferred once the pour animation finishes. The hook
  // sets fillLevel to the step-0 target (0.01) exactly when the animation ends, so
  // it closes the ~100 ms gap before pendingAdvance flips true (which would
  // otherwise flash the fat back onto the paper). After step 0 it's always true.
  const fatTransferred =
    (currentStepIndex === 0 && (pendingAdvance || fillLevel >= 0.009)) ||
    currentStepIndex >= 1;

  // How much fat is still sitting on the weighing paper (1 = full, 0 = emptied).
  // Empties as the dish tips; stays empty after transfer (must NOT pop back).
  let fatInDish = 0;
  if (isFatStep && !fatTransferred) {
    fatInDish = (isAnimating && isPourAction)
      ? 1 - sub(pourAnimProgress, 0.36, 0.74)
      : 1;
  }

  // How much fat is resting at the bottom of the flask (1 = visible lump, 0 = none).
  // The fat stays a solid lump through KOH addition + condenser; it only goes into
  // solution during the reflux (saponification), so it fades as the reflux runs and
  // is gone afterwards (cooled / indicator steps).
  let fatInFlask = 0;
  if (isFatStep && isAnimating && isPourAction) {
    fatInFlask = sub(pourAnimProgress, 0.5, 0.92);     // grows as the clumps land
  } else if (fatTransferred) {
    if (currentStepIndex <= 2) {
      fatInFlask = 1;                                    // rests through KOH + condenser
    } else if (currentStepIndex === 3) {
      // Reflux saponifies the fat: full before it starts, fades while it runs,
      // gone once finished (pendingAdvance).
      fatInFlask = pendingAdvance ? 0 : (isRefluxing ? 1 - refluxProgress : 1);
    }
    // steps 4–5 (cooled / indicator): fully saponified → fatInFlask stays 0
  }

  // ── Solid fat clumps falling from the dish into the flask (step 0) ────────
  // Fixed-count array (opacity-toggled) to respect react-konva node rules.
  const FAT_CLUMP_COUNT = 3;
  const fatClumps = Array.from({ length: FAT_CLUMP_COUNT }, (_, i) => {
    let x = flaskX, y = flaskY, opacity = 0, rotation = 0, scale = 1;
    if (isFatStep && isAnimating && isPourAction) {
      const local = sub(pourAnimProgress, 0.40, 0.80);
      const ph = local - i * 0.16;
      if (ph > 0 && ph < 1) {
        const fall = Math.pow(ph, 1.7); // accelerating drop (gravity)
        const srcX = vesselX + 6;
        const srcY = vesselY - 6;
        x = srcX + (flaskX - srcX) * ph + Math.sin(i * 2.1) * 3;
        y = srcY + (flaskY + 16 - srcY) * fall;
        opacity = Math.sin(ph * Math.PI) * 0.95;
        rotation = ph * 160 + i * 50;
        scale = 1 - ph * 0.22;
      }
    }
    return { x, y, opacity, rotation, scale };
  });

  // Whether a vessel should be visible
  const showVessel = stepCfg.vesselType !== 'none';
  const hint = stepCfg.hint || '';

  // Effective fill level with wobble during reflux
  const effectiveFill = fillLevel + liquidWobble;

  // Solution tints from the aqua KOH toward a saponified pale yellow as reflux runs.
  const SAPONIFIED_COLOR = '#E6D98F';
  const liquidColor = isRefluxing
    ? blendHex(containerColor, SAPONIFIED_COLOR, refluxProgress * 0.9)
    : containerColor;

  // ── Static geometry for the redrawn apparatus ────────────────────────────
  const plateBottomY = benchY + 6;          // hot plate feet (in front of the stand base)
  const rodX = condenserX + STAND_ROD_DX;
  const clampY = condenserTopY + condenserH * 0.35;
  const cx = condenserX;
  const cT = condenserTopY;
  const cB = condenserBottomY;

  // Water jacket outline (sealed onto the inner tube at both ends).
  const jacketLeft = [
    cx - 4.6, cT - 1, cx - 4.6, cT + 3, cx - 9, cT + 6, cx - 13, cT + 10, cx - 14, cT + 14,
    cx - 14, cB - 20, cx - 13, cB - 15, cx - 9, cB - 10, cx - 5, cB - 7, cx - 5, cB - 3,
  ];
  const jacketPts = [...jacketLeft];
  for (let i = jacketLeft.length - 2; i >= 0; i -= 2) jacketPts.push(2 * cx - jacketLeft[i], jacketLeft[i + 1]);

  // Inner (Allihn) tube with bulbs, running from the top socket to the drip tip.
  const innerPts = (() => {
    const y0 = cT + 4;
    const y1 = cB - 6;
    const left = [-2.6, cT - 4];
    for (let k = 0; k <= 48; k++) {
      const tt = k / 48;
      left.push(-allihnHalf(tt), y0 + (y1 - y0) * tt);
    }
    left.push(-2.6, cB + 12, -1.3, dripTipY);
    const pts = [];
    for (let i = 0; i < left.length; i += 2) pts.push(cx + left[i], left[i + 1]);
    for (let i = left.length - 2; i >= 0; i -= 2) pts.push(cx - left[i], left[i + 1]);
    return pts;
  })();

  // Latex cooling-water hoses leaving to the left (outlet = upper arm,
  // inlet = lower arm, counter-current).
  const armTopY = cT + 20;
  const armBotY = cB - 26;
  const hx = cx - 25;
  const hoseOut = [hx, armTopY, hx - 20, armTopY + 1, hx - 60, armTopY + 16, hx - 120, armTopY + 26, hx - 190, armTopY + 22, -30, armTopY + 16];
  const hoseIn = [hx, armBotY, hx - 18, armBotY - 2, hx - 40, armBotY - 20, hx - 70, armBotY - 44, hx - 130, armBotY - 56, hx - 200, armBotY - 58, -30, armBotY - 56];

  // Heating state of the plate: on during reflux, residual glow while cooling.
  const plateHeat = isRefluxing
    ? Math.min(1, 0.75 + flameFlicker)
    : (isCooling ? 0.45 * (1 - coolProgress) : 0);
  const shimmerLines = [-82, -75, 75, 82].map((dx, i) => {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const yy = plateTopY - 3 - k * 3.2;
      pts.push(flaskX + dx + Math.sin(t * 7 + k * 0.9 + i * 1.7) * 1.6, yy);
    }
    return pts;
  });

  const hoseStyle = (pts, key, alpha) => (
    <Group key={key} opacity={alpha} listening={false}>
      <Line points={pts} tension={0.45} stroke="rgba(110, 62, 28, 0.95)" strokeWidth={6.6} lineCap="round" lineJoin="round" />
      <Line points={pts} tension={0.45} stroke="rgba(176, 108, 54, 0.96)" strokeWidth={4.6} lineCap="round" lineJoin="round" />
      <Line points={pts} tension={0.45} y={-1.3} stroke="rgba(255, 214, 170, 0.5)" strokeWidth={1.1} lineCap="round" lineJoin="round" />
    </Group>
  );

  return (
    <Stage width={width} height={height}>
      <Layer>

        {/* Lab backdrop: tiled wall, epoxy bench, front edge */}
        <LabEnvironment width={width} height={height} benchY={benchY} backDepth={44} frontDepth={22} edgeH={10} />

        {/* ════════════════════════════════════════════════════════════════
            Support stand (static): cast-iron base + stainless rod. Drawn
            behind the flask/plate; the base sits on the bench, further back
            than the plate (so it never overlaps it).
        ════════════════════════════════════════════════════════════════ */}
        <Group opacity={showCondenser ? condenserAlpha : 0} listening={false}>
          <Ellipse x={rodX + 22} y={benchY - 1} {...contactShadow(42)} />
          <Rect
            x={rodX - 8} y={benchY - 8} width={62} height={8}
            {...ironFillV(0, 8)} cornerRadius={[2.5, 2.5, 1, 1]}
          />
          <Rect x={rodX - 8} y={benchY - 8} width={62} height={1.6} fill="#7C858E" cornerRadius={1} />
          <Rect x={rodX - 8} y={benchY - 8} width={62} height={8} stroke="rgba(150,160,170,0.55)" strokeWidth={0.6} cornerRadius={[2.5, 2.5, 1, 1]} />
          {/* Rod collar */}
          <Rect x={rodX - 2.5} y={benchY - 12} width={10} height={4.5} {...steelFillH(0, 10)} cornerRadius={1} />
          {/* Rod */}
          <Rect
            x={rodX} y={condenserTopY - 20}
            width={5} height={benchY - 10 - (condenserTopY - 20)}
            {...steelFillH(0, 5)}
          />
          <Rect x={rodX - 0.4} y={condenserTopY - 22} width={5.8} height={3} {...steelFillV(0, 3)} cornerRadius={1.4} />
        </Group>

        {/* ════════════════════════════════════════════════════════════════
            Hot plate: always on the bench under the flask (the flask rests
            on its glass-ceramic top). Heats (glow, LED) only during reflux;
            a residual glow fades while cooling.
        ════════════════════════════════════════════════════════════════ */}
        <Group listening={false}>
          <Ellipse x={flaskX} y={plateBottomY} {...contactShadow(100)} />
          {/* Enamel housing */}
          <Rect
            x={burnerX - 90} y={plateTopY + 1}
            width={180} height={plateBottomY - plateTopY - 1}
            {...housingFillV(0, plateBottomY - plateTopY - 1, '#DADFE3')}
            stroke="rgba(60, 70, 80, 0.55)" strokeWidth={0.6}
            cornerRadius={[1, 1, 3, 3]}
          />
          {/* Control fascia */}
          <Rect
            x={burnerX - 86} y={plateTopY + 4.5}
            width={172} height={plateBottomY - plateTopY - 7}
            {...panelFillV(0, plateBottomY - plateTopY - 7)}
            cornerRadius={1.5}
          />
          {/* Display */}
          <Rect x={burnerX - 68} y={plateTopY + 5.6} width={26} height={7} fill="#0A0F0C" cornerRadius={1} />
          <Text
            x={burnerX - 68} y={plateTopY + 6.6} width={26} align="center"
            text={isRefluxing ? '300 °C' : 'OFF'}
            fontSize={5.4} fontFamily={MONO}
            fill={isRefluxing ? '#FF9E7A' : '#5C6670'}
          />
          {/* Heating LED */}
          <Circle
            x={burnerX - 78} y={plateTopY + 9} radius={1.7}
            fill={isRefluxing ? '#FF5A3C' : '#3A2C2A'}
            shadowColor="#FF5A3C" shadowBlur={isRefluxing ? 6 : 0} shadowOpacity={0.9}
          />
          <Text
            x={burnerX - 36} y={plateTopY + 7} width={72} align="center"
            text="PLACA CALEFACTORA" fontSize={4.8} letterSpacing={0.8}
            fill="#8D96A0" fontFamily={SANS}
          />
          {/* Knobs (temperature / stirring) */}
          <Circle x={burnerX + 60} y={plateTopY + 9} radius={3.6} {...sphereFill(3.6, '#C9CFD5')} stroke="#2A2F35" strokeWidth={0.5} />
          <Line points={[burnerX + 60, plateTopY + 9, burnerX + 61.6, plateTopY + 6.3]} stroke="#2A2F35" strokeWidth={0.8} lineCap="round" />
          <Circle x={burnerX + 74} y={plateTopY + 9} radius={3.6} {...sphereFill(3.6, '#C9CFD5')} stroke="#2A2F35" strokeWidth={0.5} />
          <Line points={[burnerX + 74, plateTopY + 9, burnerX + 72.4, plateTopY + 6.3]} stroke="#2A2F35" strokeWidth={0.8} lineCap="round" />
          {/* Glass-ceramic top */}
          <Rect
            x={burnerX - 88} y={plateTopY - 2}
            width={176} height={4}
            {...vGradient(0, 4, [0, '#F1F3F5', 0.5, '#D9DDE1', 1, '#AEB5BC'])}
            cornerRadius={1.5}
          />
          {/* Heating zone glowing through the ceramic */}
          <Ellipse
            x={burnerX} y={plateTopY}
            radiusX={78} radiusY={2.4}
            fillRadialGradientStartPoint={{ x: 0, y: 0 }}
            fillRadialGradientStartRadius={0}
            fillRadialGradientEndPoint={{ x: 0, y: 0 }}
            fillRadialGradientEndRadius={78}
            fillRadialGradientColorStops={[0, 'rgba(255, 96, 40, 0.95)', 0.7, 'rgba(232, 70, 30, 0.7)', 1, 'rgba(200, 50, 20, 0)']}
            scaleY={1}
            opacity={plateHeat}
          />
          {/* Warm light spilling up around the flask base */}
          <Rect
            x={burnerX - 84} y={plateTopY - 12}
            width={168} height={11}
            {...vGradient(0, 11, [0, 'rgba(255, 120, 50, 0)', 1, 'rgba(255, 110, 45, 0.32)'])}
            opacity={plateHeat}
          />
          {/* Heat shimmer at the exposed plate edges */}
          {shimmerLines.map((pts, i) => (
            <Line
              key={`shimmer-${i}`}
              points={pts}
              stroke="rgba(255, 236, 220, 0.55)" strokeWidth={0.9}
              tension={0.5} lineCap="round"
              opacity={isRefluxing ? 0.5 + flameFlicker : 0}
            />
          ))}
        </Group>

        {/* ── Flask ─────────────────────────────────────────────────────── */}
        <Erlenmeyer
          x={flaskX}
          y={flaskY}
          liquidColor={liquidColor}
          fillLevel={effectiveFill}
        />

        {/* ── Boiling bubbles in the liquid during reflux ──────────────── */}
        {bubbles.map((b, i) => (
          <Circle
            key={`bubble-${i}`}
            x={b.x} y={b.y} radius={b.r}
            fill="rgba(255, 255, 255, 0.38)"
            stroke={shade(liquidColor, -0.35, 0.75)}
            strokeWidth={0.5}
            opacity={b.opacity}
            listening={false}
          />
        ))}

        {/* ── Transferred fat resting at the bottom of the flask ─────────── */}
        <Group x={flaskX} y={flaskBottomY} opacity={fatInFlask} listening={false}>
          <Ellipse x={0} y={-0.5} radiusX={22} radiusY={2} fill="rgba(80, 60, 20, 0.18)" />
          <Line
            points={[-23, -1, -18, -8, -8, -12, 2, -13, 12, -11, 20, -5, 23, -1]}
            closed tension={0.35}
            {...vGradient(-13, -1, [0, '#F6EDC8', 0.55, '#E6D38E', 1, '#C9B064'])}
            stroke="rgba(150, 122, 50, 0.7)" strokeWidth={0.6}
          />
          <Line
            points={[-10, -8, -2, -11.2, 6, -9.6]}
            stroke="rgba(255, 252, 232, 0.75)" strokeWidth={1.2}
            tension={0.5} lineCap="round"
          />
        </Group>

        {/* ── Digital thermometer during cooling (opacity-toggled) ─────── */}
        <Group x={Math.max(14, flaskX - 224)} y={flaskCY - 26} opacity={isCooling ? 1 : 0} listening={false}>
          <Rect x={2} y={3} width={96} height={54} fill="rgba(0,0,0,0.18)" cornerRadius={5} />
          <Rect x={0} y={0} width={96} height={54}
            {...panelFillV(0, 54)} stroke="#14181C" strokeWidth={1} cornerRadius={4} />
          <Text x={0} y={5.5} text="TEMPERATURA" width={96} align="center"
            fontSize={7} letterSpacing={0.8} fill="#AEB6BE" fontFamily={SANS} />
          <Rect x={7} y={16} width={82} height={31} fill="#0B110E" stroke="#2B3238" strokeWidth={1} cornerRadius={2} />
          <Text x={7} y={21} text={`${coolTemp} °C`} width={82} align="center"
            fontSize={19} fill="#9BE7C4" fontFamily={MONO}
            shadowColor="#9BE7C4" shadowBlur={5} shadowOpacity={0.45} />
        </Group>

        {/* ── Vapour rising from the boiling liquid into the condenser ─── */}
        {vapors.map((v, i) => (
          <Circle
            key={`vapor-${i}`}
            x={v.x} y={v.y} radius={v.r}
            fillRadialGradientStartPoint={{ x: 0, y: 0 }}
            fillRadialGradientStartRadius={0}
            fillRadialGradientEndPoint={{ x: 0, y: 0 }}
            fillRadialGradientEndRadius={v.r}
            fillRadialGradientColorStops={[0, 'rgba(255,255,255,0.95)', 1, 'rgba(255,255,255,0)']}
            opacity={v.opacity}
            listening={false}
          />
        ))}

        {/* ════════════════════════════════════════════════════════════════
            Allihn condenser: borosilicate water jacket, inner tube with
            five bulbs, ground-glass joint seated in the flask neck, side
            arms with latex hoses (counter-current water) and a 3-finger
            clamp on a boss head. Always rendered, opacity-toggled.
        ════════════════════════════════════════════════════════════════ */}
        <Group
          y={condenserOffsetY}
          opacity={showCondenser ? condenserAlpha : 0}
          listening={false}
        >
          {/* Side arms (glass olives) */}
          <Rect x={cx - 25} y={armTopY - 2.6} width={12} height={5.2}
            {...vGradient(0, 5.2, [0, 'rgba(230,240,246,0.9)', 0.5, 'rgba(170,196,212,0.6)', 1, 'rgba(110,140,160,0.8)'])}
            stroke={PALETTE.glassEdge} strokeWidth={0.7} cornerRadius={1.5} />
          <Rect x={cx - 25} y={armBotY - 2.6} width={12} height={5.2}
            {...vGradient(0, 5.2, [0, 'rgba(230,240,246,0.9)', 0.5, 'rgba(170,196,212,0.6)', 1, 'rgba(110,140,160,0.8)'])}
            stroke={PALETTE.glassEdge} strokeWidth={0.7} cornerRadius={1.5} />

          {/* Latex hoses to the tap (connect in the 2nd half of the install) */}
          {hoseStyle(hoseOut, 'hose-out', waterLineAlpha)}
          {hoseStyle(hoseIn, 'hose-in', waterLineAlpha)}

          {/* Outer jacket glass */}
          <Line points={jacketPts} closed {...glassBodyFill(cx - 14, cx + 14)} />
          {/* Cooling water filling the jacket */}
          <Line points={jacketPts} closed fill="rgba(118, 168, 206, 0.24)" opacity={waterLineAlpha} />

          {/* Water flow flecks (upward, counter-current) */}
          {waterParticles.map((wp, i) => (
            <Ellipse
              key={`water-${i}`}
              x={wp.x} y={wp.y}
              radiusX={0.9} radiusY={2.6}
              fill="rgba(236, 246, 252, 0.95)"
              opacity={wp.opacity * waterLineAlpha}
            />
          ))}

          {/* Inner tube with bulbs */}
          <Line points={innerPts} closed
            fill="rgba(246, 250, 252, 0.62)"
            stroke="rgba(96, 122, 140, 0.8)" strokeWidth={0.8} lineJoin="round" />
          {/* Condensate beads on the bulb walls (reflux ring) */}
          {condenserBeads.map((bd, i) => (
            <Circle
              key={`bead-${i}`}
              x={bd.x} y={bd.y} radius={1.2}
              {...sphereFill(1.2, '#E8F1F6')}
              opacity={bd.opacity}
            />
          ))}

          {/* Jacket outline, inner wall and speculars */}
          <Line points={jacketPts} closed {...glassStroke} />
          <Line points={[cx - 12.2, cT + 15, cx - 12.2, cB - 20]} {...glassInnerStroke} />
          <Line points={[cx + 12.2, cT + 15, cx + 12.2, cB - 20]} {...glassInnerStroke} opacity={0.6} />
          <Rect x={cx - 10.6} y={cT + 18} width={2.2} height={condenserH - 44}
            fill="white" opacity={0.5} cornerRadius={1} />
          <Rect x={cx + 9.6} y={cT + 22} width={0.9} height={condenserH - 52}
            fill="white" opacity={0.35} cornerRadius={0.5} />

          {/* Top ground-glass socket (open to air) */}
          <Rect x={cx - 7} y={cT - 9} width={14} height={9}
            {...hGradient(0, 14, [0, 'rgba(196,204,210,0.95)', 0.45, 'rgba(244,246,248,0.95)', 1, 'rgba(176,186,194,0.95)'])}
            stroke={PALETTE.glassEdge} strokeWidth={0.7} cornerRadius={[2, 2, 0, 0]} />
          <Rect x={cx - 7.6} y={cT - 10} width={15.2} height={2.2} fill={PALETTE.glassRim} stroke={PALETTE.glassEdge} strokeWidth={0.5} cornerRadius={1} />

          {/* Lower ground-glass cone seated in the flask neck */}
          <Line
            points={[cx - 9.5, cB - 3, cx + 9.5, cB - 3, cx + 7, cB + 9, cx - 7, cB + 9]}
            closed
            {...hGradient(cx - 9.5, cx + 9.5, [0, 'rgba(190,198,205,0.92)', 0.45, 'rgba(240,243,245,0.92)', 1, 'rgba(172,182,190,0.92)'])}
            stroke={PALETTE.glassEdge} strokeWidth={0.7} lineJoin="round"
          />
          {[0, 1, 2].map((k) => (
            <Line key={`frost-${k}`}
              points={[cx - 8.5 + k * 0.8, cB + k * 3, cx + 8.5 - k * 0.8, cB + k * 3]}
              stroke="rgba(150,160,168,0.35)" strokeWidth={0.6} />
          ))}

          {/* Three-finger clamp + boss head on the rod */}
          <Rect x={cx + 19} y={clampY - 2.5} width={rodX - (cx + 19)} height={5}
            {...steelFillV(0, 5)} cornerRadius={1} />
          <Rect x={cx - 20} y={clampY - 7.5} width={36} height={2.2} {...steelFillV(0, 2.2)} cornerRadius={1} />
          <Rect x={cx - 20} y={clampY + 5.3} width={36} height={2.2} {...steelFillV(0, 2.2)} cornerRadius={1} />
          <Rect x={cx - 21.5} y={clampY - 7} width={6} height={14}
            {...hGradient(0, 6, [0, '#7A5A3A', 0.5, '#A88458', 1, '#6E5034'])} cornerRadius={1.5} />
          <Rect x={cx + 14} y={clampY - 8} width={8} height={16} {...ironFillV(0, 16)} cornerRadius={1.5} />
          <Circle x={cx + 25} y={clampY + 0.2} radius={2.4} {...sphereFill(2.4, '#C9CFD5')} />
          <Rect x={rodX - 4} y={clampY - 8} width={13} height={16} {...ironFillV(0, 16)} cornerRadius={1.5} />
          <Rect x={rodX + 9} y={clampY - 1.2} width={5} height={2.4} {...steelFillV(0, 2.4)} />
          <Circle x={rodX + 16} y={clampY} radius={3.4} {...sphereFill(3.4, '#B8C0C7')} stroke="#4A525B" strokeWidth={0.4} />

          {/* Labels (on the wall) */}
          <Text
            x={cx + 24} y={clampY + 16}
            text={'Condensador\nde Allihn'}
            fontSize={8} fill={PALETTE.labelOnWall}
            fontFamily={SANS} lineHeight={1.3} width={70}
            opacity={0.85}
          />
          <Text
            x={Math.max(14, hx - 203)} y={armTopY + 2}
            text="Salida H₂O"
            fontSize={7.5} fill={PALETTE.labelOnWall} fontFamily={MONO}
            opacity={waterLineAlpha * 0.85}
          />
          <Text
            x={Math.max(14, hx - 203)} y={armBotY - 46}
            text="Entrada H₂O"
            fontSize={7.5} fill={PALETTE.labelOnWall} fontFamily={MONO}
            opacity={waterLineAlpha * 0.85}
          />
        </Group>

        {/* ── Condensate drops falling from the drip tip into the liquid ── */}
        {condensate.map((c, i) => (
          <Circle
            key={`condensate-${i}`}
            x={c.x} y={c.y}
            radius={1.7}
            {...sphereFill(1.7, '#E2ECF2')}
            stroke="rgba(96,122,140,0.5)" strokeWidth={0.3}
            opacity={c.opacity}
            scaleY={1.35}
            listening={false}
          />
        ))}

        {/* ── Drop-zone highlight on the flask while a vessel is dragged ── */}
        <Circle
          x={flaskX}
          y={flaskCY}
          radius={85}
          fill={withAlpha(ACCENT, 0.08)}
          stroke={ACCENT} strokeWidth={1.2} dash={[6, 5]}
          opacity={nearTarget ? 1 : 0}
          listening={false}
        />

        {/* ════════════════════════════════════════════════════════════════
            Draggable / clickable vessel wrapper.
            All vessel sub-Groups always rendered, opacity-toggled.
        ════════════════════════════════════════════════════════════════ */}
        <Group
          x={0}
          y={0}
          opacity={completed || !showVessel ? 0 : 1}
          listening={!completed && showVessel}
          {...dragHandlers}
          {...dropClickHandlers}
        >
          {/* Inner group: animated position + rotation */}
          <Group
            x={vesselX}
            y={vesselY}
            rotation={vesselRotation}
          >

            {/* ─── Step 0: watch glass with the weighed fat (draggable) ─── */}
            <Group
              opacity={currentStepIndex === 0 ? 1 : 0}
              listening={currentStepIndex === 0}
            >
              <Ellipse x={0} y={0.5} {...contactShadow(24)} opacity={isAnimating && isPourAction ? 0 : 0.9} />
              {/* Watch glass (side view: thin concave lens) */}
              <Line
                points={[-26, -11, -13, -3.4, 0, -1, 13, -3.4, 26, -11, 26, -12.6, 13, -5.4, 0, -3, -13, -5.4, -26, -12.6]}
                closed tension={0.3}
                {...hGradient(-26, 26, [0, 'rgba(170,196,212,0.75)', 0.3, 'rgba(226,236,242,0.45)', 0.7, 'rgba(214,228,236,0.4)', 1, 'rgba(150,178,196,0.8)'])}
                stroke="rgba(214, 228, 238, 0.9)" strokeWidth={0.7} lineJoin="round"
              />
              {/* Fat on the glass — empties out (shrinks, slides to the rim,
                  fades) as the glass tips and the clumps fall into the flask. */}
              <Group
                x={(1 - fatInDish) * 6}
                y={(1 - fatInDish) * -2}
                scaleX={0.5 + fatInDish * 0.5}
                scaleY={0.5 + fatInDish * 0.5}
                opacity={fatInDish}
              >
                <Line
                  points={[-14, -3, -10, -12, 0, -14, 10, -12, 14, -3]}
                  closed tension={0.35}
                  {...vGradient(-14, -3, [0, '#F7EFCD', 0.6, '#E9D79A', 1, '#CDB46C'])}
                  stroke="rgba(150, 122, 50, 0.6)" strokeWidth={0.5}
                />
                <Line
                  points={[-7, -9, -1, -12, 5, -10]}
                  stroke="rgba(255, 252, 232, 0.8)" strokeWidth={1.3}
                  tension={0.5} lineCap="round"
                />
              </Group>
              {/* Specular on the glass rim */}
              <Line points={[-22, -10.5, -12, -5.2]} stroke="white" strokeWidth={0.9} opacity={0.7} lineCap="round" />
              {/* Label on the bench */}
              <Text x={-20} y={6} text="Grasa" fontSize={8}
                fill={PALETTE.labelOnBench} fontFamily={MONO} width={40} align="center"
                opacity={isAnimating && isPourAction ? 0 : 1} />
              {/* Hit area */}
              <Rect x={-28} y={-20} width={56} height={35}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ─── Step 1: 25 mL volumetric KOH pipette (draggable) ─────── */}
            {/* Drawn vertically: tip at local (0,0), body extends upward. */}
            <Group
              opacity={currentStepIndex === 1 ? 1 : 0}
              listening={currentStepIndex === 1}
            >
              {/* Glass body */}
              <Line points={PIPETTE_OUTLINE} closed {...glassBodyFill(-11, 11)} />

              {/* KOH liquid inside (drains from the bulb toward the tip) */}
              <Line points={kohLiquidPts} closed
                {...liquidBodyFill(stepCfg.pourColor || '#C2DCF0', -9.5, 9.5, 0.8)}
                opacity={kohLiquidOpacity} />
              {/* Meniscus — the moving surface that shows the liquid being spent */}
              <Line
                points={[-kohMeniscusHW, kohLiqTopY, kohMeniscusHW, kohLiqTopY]}
                stroke={shade(stepCfg.pourColor || '#C2DCF0', -0.45)} strokeWidth={1.2} opacity={kohLiquidOpacity}
                lineCap="round"
              />
              <Line
                points={[-kohMeniscusHW + 0.6, kohLiqTopY + 1.3, kohMeniscusHW - 0.6, kohLiqTopY + 1.3]}
                stroke="white" strokeWidth={0.7} opacity={kohLiquidOpacity * 0.7}
              />

              {/* Outline, colour-code band, calibration ring, speculars */}
              <Line points={PIPETTE_OUTLINE} closed {...glassStroke} strokeWidth={0.9} />
              <Rect x={-4.6} y={-143} width={9.2} height={3} fill="#2F6DB5" opacity={0.9} />
              <Line points={[-4.6, -118, 4.6, -118]} stroke={PALETTE.engrave} strokeWidth={0.9} />
              <Rect x={-2.6} y={-147} width={1.3} height={52} fill="white" opacity={0.55} cornerRadius={0.6} />
              <Line points={[-6.5, -84, -8.6, -70, -7, -56]} stroke="white" strokeWidth={1.4} opacity={0.5} tension={0.5} lineCap="round" />
              <Rect x={-2.4} y={-42} width={1.1} height={26} fill="white" opacity={0.5} />
              {/* Volume label beside the bulb */}
              <Text x={-42} y={-72} text="25 mL" fontSize={8} fill={PALETTE.labelOnWall}
                fontFamily={MONO} width={24} align="right" />

              {/* Hit area */}
              <Rect x={-13} y={-152} width={26} height={156}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ─── Step 5: phenolphthalein dropper over the flask (click) ── */}
            <Group
              opacity={currentStepIndex === 5 ? 1 : 0}
              listening={currentStepIndex === 5}
            >
              {/* Rubber bulb */}
              <Rect x={-6} y={-95} width={12} height={30}
                {...hGradient(0, 12, [0, '#4A1C19', 0.3, '#9A3F36', 0.55, '#83352E', 1, '#3E1714'])}
                cornerRadius={[6, 6, 2.5, 2.5]} />
              <Rect x={-3.6} y={-91} width={1.6} height={20} fill="white" opacity={0.28} cornerRadius={0.8} />
              <Rect x={-5} y={-66} width={10} height={4} fill="#3A1714" cornerRadius={1} />
              {/* Glass barrel + tapered tip */}
              <Line points={[-3.6, -62, 3.6, -62, 3.6, -18, 1, -0.5, -1, -0.5, -3.6, -18]}
                closed {...glassBodyFill(-4, 4)} />
              {/* Indicator solution */}
              <Line points={[-2.6, -40, 2.6, -40, 2.6, -18, 0.6, -2, -0.6, -2, -2.6, -18]}
                closed {...liquidBodyFill(stepCfg.pourColor || '#E91E8C', -3, 3, 0.8)}
                opacity={liquidAlpha + 0.1} />
              <Line points={[-2.6, -40, 2.6, -40]} stroke={shade(stepCfg.pourColor || '#E91E8C', -0.4)} strokeWidth={0.9} opacity={0.8} />
              <Line points={[-3.6, -62, 3.6, -62, 3.6, -18, 1, -0.5, -1, -0.5, -3.6, -18]}
                closed {...glassStroke} strokeWidth={0.8} />
              <Rect x={-2.5} y={-60} width={1} height={40} fill="white" opacity={0.55} />
              {/* Hit area */}
              <Rect x={-14} y={-95} width={28} height={95}
                fill="rgba(0,0,0,0.001)" />
            </Group>

          </Group>
        </Group>

        {/* ── Pour animation: spout → flask mouth ───────────────────────── */}
        <PourAnimation
          fromX={spoutX}
          fromY={spoutY}
          toX={flaskX}
          toY={pourToY}
          isPouring={isPouringStream}
          color={stepCfg.pourColor || '#C0D0DA'}
        />

        {/* ── Solid fat clumps dropping into the flask (step 0) ──────────── */}
        {fatClumps.map((c, i) => (
          <Group
            key={`fat-clump-${i}`}
            x={c.x} y={c.y}
            rotation={c.rotation}
            scaleX={c.scale} scaleY={c.scale}
            opacity={c.opacity}
            listening={false}
          >
            <Line
              points={[-5, -3, -2, -5, 3, -4, 5, 0, 3, 4, -2, 5, -5, 2]}
              closed tension={0.3}
              {...vGradient(-5, 5, [0, '#F6EDC8', 1, '#CDB46C'])}
              stroke="rgba(150, 122, 50, 0.6)" strokeWidth={0.5}
            />
            <Line
              points={[-2, -2, 1, -3.5, 2.5, -1]}
              closed fill="#FFF8DC" opacity={0.6}
            />
          </Group>
        ))}

        {/* ── Drop animation: dropper tip → liquid surface (drop mode) ─── */}
        <DropAnimation
          x={flaskX}
          startY={dropperTipY + 1}
          endY={liquidSurfaceY}
          isDropping={isDropStep && isDropping}
          color={dropColor}
        />

        {/* ── Status text ───────────────────────────────────────────────── */}
        <Text
          x={width / 2 - 120} y={14}
          text={statusText}
          fontSize={11}
          fill={isAnimating ? '#A0560A' : PALETTE.labelOnWall}
          fontFamily={SANS}
          fontStyle="bold"
          letterSpacing={0.3}
          width={240} align="center"
          opacity={statusText ? 1 : 0}
        />

        {/* ── Step number ────────────────────────────────────────────────── */}
        <Text
          x={12}
          y={14}
          text={`Paso ${currentStepIndex + 1}`}
          fontSize={13}
          fill={ACCENT}
          fontFamily={SANS}
          fontStyle="bold"
          opacity={completed ? 0 : (showVessel ? 1 : 0)}
        />

        {/* ── Vessel label ───────────────────────────────────────────────── */}
        <Text
          x={12}
          y={33}
          text={stepCfg.label || ''}
          fontSize={10.5}
          fill={PALETTE.labelOnWall}
          fontFamily={SANS}
          width={210}
          opacity={completed ? 0 : (showVessel ? 1 : 0)}
        />

        {/* ── Drag / click hint ──────────────────────────────────────────── */}
        <Text
          x={12}
          y={54}
          text={isDropStep ? 'Haz clic sobre el gotero para agregar gotas →' : hint}
          fontSize={10.5}
          fill={ACCENT}
          fontFamily={SANS}
          width={220}
          opacity={!isAnimating && !isDropping && !completed && showVessel && (!!hint || isDropStep) ? 0.9 : 0}
        />

        {/* ── Flask label (on the bench, in front of the plate) ─────────── */}
        <Text
          x={flaskX - 80} y={benchY + 9}
          text={flaskState.label || 'Matraz de saponificación'}
          fontSize={9} fill={PALETTE.labelOnBench}
          fontFamily={SANS}
          width={160} align="center"
          listening={false}
        />

        {/* ── "Listo para titular" indicator ──────────────────────────── */}
        <Text
          x={flaskX - 70}
          y={flaskY - 55}
          text="Listo para titular"
          fontSize={12}
          fill="#15803D"
          fontFamily={SANS}
          fontStyle="bold"
          width={140}
          align="center"
          opacity={completed ? 1 : 0}
        />

      </Layer>
    </Stage>
  );
}
