import { useState, useEffect, useRef, useCallback } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Text } from 'react-konva';
import Erlenmeyer from './Erlenmeyer';
import PourAnimation from './PourAnimation';
import DropAnimation from './DropAnimation';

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
    baseY: 320,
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

  // Bubbles: 6 persistent bubbles at staggered phases
  const NUM_BUBBLES = 6;
  const bubbles = Array.from({ length: NUM_BUBBLES }, (_, i) => {
    const speed = 0.8 + seededRand(i * 3) * 0.6;
    const phase = ((t * speed + i / NUM_BUBBLES) % 1);
    const xOff = (seededRand(i * 7 + 1) - 0.5) * 40;
    const baseY = flaskY + 120;
    const riseH = 80;
    return {
      x: flaskX + xOff,
      y: baseY - phase * riseH,
      r: 2.5 + seededRand(i * 5) * 2.5,
      opacity: isRefluxing ? 0.4 * refluxIntensity * Math.sin(phase * Math.PI) : 0,
    };
  });

  // Vapor wisps: 5 wisps rising from flask mouth into condenser
  const NUM_VAPORS = 5;
  const vapors = Array.from({ length: NUM_VAPORS }, (_, i) => {
    const speed = 0.5 + seededRand(i * 11) * 0.4;
    const phase = ((t * speed + i / NUM_VAPORS) % 1);
    const xWobble = Math.sin(t * 2.5 + i * 1.3) * 4;
    const startY = flaskY + 5;
    const endY = condenserBottomY + condenserOffsetY + 10;
    return {
      x: flaskX + xWobble,
      y: startY + (endY - startY) * phase,
      r: 3 + phase * 2,
      opacity: isRefluxing ? 0.2 * (1 - phase) : 0,
    };
  });

  // Condensate drops: drip back from condenser bottom into flask
  const NUM_CONDENSATE = 3;
  const condensate = Array.from({ length: NUM_CONDENSATE }, (_, i) => {
    const speed = 0.7 + seededRand(i * 17) * 0.3;
    const phase = ((t * speed + i / NUM_CONDENSATE) % 1);
    const startY = condenserBottomY + condenserOffsetY + 5;
    const endY = flaskY + 8;
    const xOff = (seededRand(i * 23) - 0.5) * 6;
    return {
      x: flaskX + xOff,
      y: startY + (endY - startY) * phase,
      opacity: isRefluxing ? 0.5 * Math.sin(phase * Math.PI) : 0,
    };
  });

  // Water flow particles inside condenser jacket
  const NUM_WATER_PARTICLES = 8;
  const waterParticles = Array.from({ length: NUM_WATER_PARTICLES }, (_, i) => {
    const speed = 0.6 + seededRand(i * 31) * 0.4;
    // Water flows downward (inlet at top, outlet at bottom)
    const phase = ((t * speed + i / NUM_WATER_PARTICLES) % 1);
    const side = i % 2 === 0 ? -1 : 1;
    const xOff = side * (8 + seededRand(i * 37) * 3);
    const topY = condenserTopY + condenserOffsetY + 8;
    const botY = condenserBottomY + condenserOffsetY - 8;
    return {
      x: condenserX + xOff,
      y: topY + (botY - topY) * phase,
      opacity: (isRefluxing || condenserOn) ? 0.35 * (1 - Math.abs(phase - 0.5) * 2) : 0,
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

  return (
    <Stage width={width} height={height}>
      <Layer>

        {/* Bench surface */}
        <Rect x={0} y={benchY} width={width} height={24} fill="#E2E8F0" cornerRadius={[4, 4, 0, 0]} />

        {/* ════════════════════════════════════════════════════════════════
            Hot plate under the flask (always rendered, opacity-toggled).
            The flask stands on the bench, so the old Bunsen burner ended up
            drawn INSIDE the flask body; a heating plate sits where the flask
            actually rests and glows while refluxing.
        ════════════════════════════════════════════════════════════════ */}
        <Group opacity={isRefluxing || (currentAction === 'reflux') ? 1 : 0} listening={false}>
          {/* Plate body */}
          <Rect
            x={burnerX - 88} y={plateTopY}
            width={176} height={benchY - plateTopY + 10}
            fill="#475569" stroke="#334155" strokeWidth={1}
            cornerRadius={[3, 3, 2, 2]}
          />
          {/* Front panel stripe */}
          <Rect
            x={burnerX - 84} y={plateTopY + 7}
            width={168} height={benchY - plateTopY - 1}
            fill="#334155" cornerRadius={2}
          />
          {/* Ceramic top — glows red-orange while heating */}
          <Rect
            x={burnerX - 84} y={plateTopY - 2}
            width={168} height={5}
            fill={isRefluxing ? '#F97316' : '#CBD5E1'}
            opacity={isRefluxing ? 0.75 + flameFlicker : 1}
            cornerRadius={2}
          />
          {/* Heat glow spreading under the flask base */}
          <Rect
            x={burnerX - 74} y={plateTopY - 9}
            width={148} height={9}
            fillLinearGradientStartPoint={{ x: 0, y: 9 }}
            fillLinearGradientEndPoint={{ x: 0, y: 0 }}
            fillLinearGradientColorStops={[0, 'rgba(249,115,22,0.45)', 1, 'rgba(249,115,22,0)']}
            opacity={isRefluxing ? 0.7 + flameFlicker * 2 : 0}
          />
          {/* Pilot light + temperature knob */}
          <Circle x={burnerX - 70} y={plateTopY + 13} radius={2.5} fill={isRefluxing ? '#EF4444' : '#64748B'} />
          <Circle x={burnerX + 66} y={plateTopY + 13} radius={5} fill="#1E293B" stroke="#94A3B8" strokeWidth={1} />
          <Line
            points={[burnerX + 66, plateTopY + 13, burnerX + 69, plateTopY + 9]}
            stroke="#E2E8F0" strokeWidth={1.2} lineCap="round"
          />
          <Text
            x={burnerX - 40} y={plateTopY + 9}
            width={80} align="center"
            text="CALENTADOR"
            fontSize={7} letterSpacing={1}
            fill="#CBD5E1" fontFamily="IBM Plex Sans"
          />
        </Group>

        {/* ── Bubbles inside liquid during reflux ───────────────────────── */}
        {bubbles.map((b, i) => (
          <Circle
            key={`bubble-${i}`}
            x={b.x} y={b.y} radius={b.r}
            stroke={containerColor === '#DCE8F5' ? '#B0C4DE' : containerColor}
            strokeWidth={0.8}
            fill="rgba(255,255,255,0.15)"
            opacity={b.opacity}
          />
        ))}

        {/* ── Flask ─────────────────────────────────────────────────────── */}
        <Erlenmeyer
          x={flaskX}
          y={flaskY}
          liquidColor={liquidColor}
          fillLevel={effectiveFill}
        />

        {/* ── Transferred fat resting at the bottom of the flask ─────────── */}
        <Group x={flaskX} y={flaskBottomY} opacity={fatInFlask} listening={false}>
          {/* Fat mound */}
          <Line
            points={[-23, -1, -18, -8, -8, -12, 2, -13, 12, -11, 20, -5, 23, -1]}
            closed fill="#EAD98A" stroke="#C8B060" strokeWidth={0.8}
          />
          {/* Glossy highlight */}
          <Line
            points={[-8, -8, 0, -11, 7, -9]}
            closed fill="#FFF6D0" opacity={0.5}
          />
        </Group>

        {/* ── Temperature readout during cooling (opacity-toggled) ───────── */}
        <Group x={26} y={flaskCY - 26} opacity={isCooling ? 1 : 0} listening={false}>
          <Rect x={0} y={0} width={96} height={54}
            fill="#EFF6FF" stroke="#BFDBFE" strokeWidth={1} cornerRadius={8} />
          <Text x={0} y={9} text="Temperatura" width={96} align="center"
            fontSize={9} fill="#1E40AF" fontFamily="IBM Plex Sans" />
          <Text x={0} y={20} text={`${coolTemp} °C`} width={96} align="center"
            fontSize={22} fontStyle="bold" fill="#2563EB" fontFamily="IBM Plex Mono" />
        </Group>

        {/* ── Vapor wisps from flask mouth into condenser ──────────────── */}
        {vapors.map((v, i) => (
          <Circle
            key={`vapor-${i}`}
            x={v.x} y={v.y} radius={v.r}
            fill="white"
            opacity={v.opacity}
          />
        ))}

        {/* ════════════════════════════════════════════════════════════════
            Condenser (Allihn-style)
            — Detailed: outer jacket, inner tube with bulb shapes,
              rubber stoppers, water flow, clamp.
            — Always rendered, opacity-toggled.
        ════════════════════════════════════════════════════════════════ */}
        <Group
          y={condenserOffsetY}
          opacity={showCondenser ? condenserAlpha : 0}
        >
          {/* Outer glass jacket */}
          <Rect
            x={condenserX - 16}
            y={condenserTopY}
            width={32}
            height={condenserH}
            fill="#D6EAF8"
            stroke="#7BA8C8"
            strokeWidth={1.5}
            cornerRadius={6}
            opacity={0.75}
          />

          {/* Inner tube */}
          <Rect
            x={condenserX - 5}
            y={condenserTopY + 6}
            width={10}
            height={condenserH - 12}
            fill="#EBF5FB"
            stroke="#A9CCE3"
            strokeWidth={1}
            cornerRadius={3}
            opacity={0.9}
          />

          {/* Allihn bulb shapes (3 bulges in the inner tube) */}
          <Circle x={condenserX} y={condenserTopY + condenserH * 0.25} radius={9}
            fill="#E0F0FA" stroke="#A9CCE3" strokeWidth={0.8} opacity={0.7} />
          <Circle x={condenserX} y={condenserTopY + condenserH * 0.50} radius={9}
            fill="#E0F0FA" stroke="#A9CCE3" strokeWidth={0.8} opacity={0.7} />
          <Circle x={condenserX} y={condenserTopY + condenserH * 0.75} radius={9}
            fill="#E0F0FA" stroke="#A9CCE3" strokeWidth={0.8} opacity={0.7} />

          {/* Glass highlight (reflection stripe) */}
          <Rect
            x={condenserX - 14}
            y={condenserTopY + 6}
            width={3}
            height={condenserH - 12}
            fill="white"
            opacity={0.2}
            cornerRadius={1}
          />

          {/* Rubber stopper at bottom (connects to flask neck) */}
          <Rect
            x={condenserX - 10}
            y={condenserBottomY - 2}
            width={20}
            height={10}
            fill="#2D2D2D"
            cornerRadius={2}
            opacity={0.8}
          />

          {/* Rubber stopper at top */}
          <Rect
            x={condenserX - 10}
            y={condenserTopY - 6}
            width={20}
            height={10}
            fill="#2D2D2D"
            cornerRadius={2}
            opacity={0.8}
          />

          {/* ── Lab clamp (holds condenser to stand) ───────────────────── */}
          {/* Clamp ring */}
          <Circle
            x={condenserX + 22}
            y={condenserTopY + condenserH * 0.35}
            radius={6}
            fill="#A0A0A0"
            stroke="#707070"
            strokeWidth={1.2}
          />
          {/* Clamp arm to right (reaches the stand rod) */}
          <Rect
            x={condenserX + 28}
            y={condenserTopY + condenserH * 0.35 - 3}
            width={STAND_ROD_DX - 26}
            height={6}
            fill="#909090"
            stroke="#707070"
            strokeWidth={0.8}
            cornerRadius={1}
          />

          {/* ── Water inlet / outlet with rubber tubes ─────────────────── */}
          {/* Inlet tube (top-left, water enters) */}
          <Line
            points={[
              condenserX - 16, condenserTopY + 25,
              condenserX - 35, condenserTopY + 25,
              condenserX - 35, condenserTopY + 5,
            ]}
            stroke="#5DADE2"
            strokeWidth={4}
            lineCap="round"
            lineJoin="round"
            opacity={waterLineAlpha * 0.85}
          />
          {/* Outlet tube (bottom-right, water exits) */}
          <Line
            points={[
              condenserX + 16, condenserBottomY - 25,
              condenserX + 35, condenserBottomY - 25,
              condenserX + 35, condenserBottomY - 5,
            ]}
            stroke="#5DADE2"
            strokeWidth={4}
            lineCap="round"
            lineJoin="round"
            opacity={waterLineAlpha * 0.85}
          />

          {/* Inlet label */}
          <Text
            x={condenserX - 62} y={condenserTopY + 2}
            text="H₂O ↓"
            fontSize={8} fill="#2E86C1"
            fontFamily="IBM Plex Mono"
            opacity={waterLineAlpha * 0.8}
          />
          {/* Outlet label */}
          <Text
            x={condenserX + 28} y={condenserBottomY - 8}
            text="H₂O ↑"
            fontSize={8} fill="#2E86C1"
            fontFamily="IBM Plex Mono"
            opacity={waterLineAlpha * 0.8}
          />

          {/* Water flow particles inside jacket */}
          {waterParticles.map((wp, i) => (
            <Circle
              key={`water-${i}`}
              x={wp.x} y={wp.y + condenserOffsetY * -1}
              radius={1.8}
              fill="#5DADE2"
              opacity={wp.opacity}
            />
          ))}

          {/* Condenser label */}
          <Text
            x={condenserX - 75}
            y={condenserTopY + condenserH * 0.5 - 5}
            text={"Condensador\nde Allihn"}
            fontSize={8.5} fill="#5D6D7E"
            fontFamily="IBM Plex Sans"
            opacity={0.7}
            lineHeight={1.3}
          />
        </Group>

        {/* ── Support stand (static) ─────────────────────────────────────────
            Outside the descending condenser group so the rod always reaches
            the bench and its base sits ON the table (it used to end mid-air
            and the base was offset by the install animation). */}
        <Group opacity={showCondenser ? condenserAlpha : 0} listening={false}>
          {/* Rod clears the flask body (±70 px) and the hot plate (±88 px) */}
          <Rect
            x={condenserX + STAND_ROD_DX}
            y={condenserTopY - 20}
            width={5}
            height={benchY - (condenserTopY - 20)}
            fill="#808080"
            stroke="#606060"
            strokeWidth={0.8}
            cornerRadius={1}
          />
          <Rect
            x={condenserX + STAND_ROD_DX - 22}
            y={benchY - 5}
            width={50}
            height={6}
            fill="#6B7280"
            cornerRadius={1.5}
          />
        </Group>

        {/* ── Condensate drops (drip from condenser back into flask) ────── */}
        {condensate.map((c, i) => (
          <Circle
            key={`condensate-${i}`}
            x={c.x} y={c.y}
            radius={2}
            fill="#B0C4DE"
            opacity={c.opacity}
            scaleY={1.4}
          />
        ))}

        {/* ── Blue glow ring on flask while vessel is dragged near it ───── */}
        <Circle
          x={flaskX}
          y={flaskCY}
          radius={85}
          fill="#3B82F6"
          opacity={nearTarget ? 0.12 : 0}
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

            {/* ─── Step 0: Fat sample dish (draggable) ─────────────────── */}
            <Group
              opacity={currentStepIndex === 0 ? 1 : 0}
              listening={currentStepIndex === 0}
            >
              {/* Weighing dish / watch glass — shallow oval */}
              <Line
                points={[-24, 0, -20, -12, 0, -16, 20, -12, 24, 0]}
                closed fill="#F0F0F0" stroke="#A0A8B0" strokeWidth={1.2}
              />
              {/* Fat on the paper — empties out (shrinks, slides to the rim,
                  fades) as the dish tips and the clumps fall into the flask. */}
              <Group
                x={(1 - fatInDish) * 6}
                y={(1 - fatInDish) * -2}
                scaleX={0.5 + fatInDish * 0.5}
                scaleY={0.5 + fatInDish * 0.5}
                opacity={fatInDish}
              >
                {/* Fat sample (yellowish blob inside dish) */}
                <Line
                  points={[-14, -2, -10, -12, 0, -14, 10, -12, 14, -2]}
                  closed fill="#F5E6A0"
                />
                {/* Fat surface highlight */}
                <Line
                  points={[-6, -8, 0, -12, 6, -8]}
                  stroke="#FFFDE0" strokeWidth={1.5} opacity={0.5}
                  lineCap="round"
                />
              </Group>
              {/* Label */}
              <Text x={-20} y={6} text="Grasa" fontSize={8}
                fill="#78350F" fontFamily="IBM Plex Mono" width={40} align="center" />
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
              {/* ── Glass body (pale tint behind the liquid) ── */}
              {/* Upper stem */}
              <Rect x={-3.4} y={-150} width={6.8} height={60}
                fill="#EAF4FB" opacity={0.55} stroke="#8BA8B8" strokeWidth={1.2}
                cornerRadius={[3, 3, 0, 0]} />
              {/* Bulb */}
              <Line
                points={[
                  -3.4, -90, -8, -82, -10.5, -68, -9, -54, -3.2, -44,
                  3.2, -44, 9, -54, 10.5, -68, 8, -82, 3.4, -90,
                ]}
                closed fill="#EAF4FB" opacity={0.55} stroke="#8BA8B8" strokeWidth={1.2}
                lineJoin="round"
              />
              {/* Lower stem */}
              <Rect x={-3.2} y={-44} width={6.4} height={30}
                fill="#EAF4FB" opacity={0.55} stroke="#8BA8B8" strokeWidth={1.2} />
              {/* Tip taper */}
              <Line points={[-3.2, -14, 3.2, -14, 0, 0]} closed
                fill="#EAF4FB" opacity={0.6} stroke="#8BA8B8" strokeWidth={1}
                lineJoin="round" />

              {/* ── KOH liquid inside (drains from the bulb toward the tip) ── */}
              <Line points={kohLiquidPts} closed
                fill={stepCfg.pourColor} opacity={kohLiquidOpacity} />
              {/* Meniscus — the moving surface that shows the liquid being spent */}
              <Line
                points={[-kohMeniscusHW, kohLiqTopY, kohMeniscusHW, kohLiqTopY]}
                stroke="#6E97B8" strokeWidth={1.2} opacity={kohLiquidOpacity}
                lineCap="round"
              />

              {/* ── Details on top of the liquid ── */}
              {/* Calibration ring (single graduation mark of a volumetric pipette) */}
              <Line points={[-3.4, -118, 3.4, -118]} stroke="#5A6F82" strokeWidth={0.8} />
              {/* Glass highlight */}
              <Rect x={-2} y={-147} width={1.6} height={54}
                fill="white" opacity={0.3} cornerRadius={1} />
              {/* Volume label beside the bulb */}
              <Text x={-32} y={-72} text="25 mL" fontSize={8} fill="#1D4ED8"
                fontFamily="IBM Plex Mono" width={26} align="right" />

              {/* Hit area */}
              <Rect x={-13} y={-152} width={26} height={156}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ─── Step 5: Phenolphthalein dropper (clickable) ─────────── */}
            <Group
              opacity={currentStepIndex === 5 ? 1 : 0}
              listening={currentStepIndex === 5}
            >
              {/* Dropper bottle body */}
              <Rect x={-11} y={-88} width={22} height={54}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[2, 2, 4, 4]} />
              {/* Pink liquid — phenolphthalein */}
              <Rect x={-9} y={-62} width={18} height={28}
                fill="#E91E8C" opacity={liquidAlpha + 0.1}
                cornerRadius={[0, 0, 3, 3]} />
              {/* Glass highlight */}
              <Rect x={-9} y={-85} width={2} height={50}
                fill="white" opacity={0.22} cornerRadius={1} />
              {/* Label */}
              <Rect x={-9} y={-75} width={18} height={14}
                fill="#FCE4EC" opacity={0.85} />
              <Text x={-9} y={-73} text="PhPh" fontSize={6.5}
                fill="#880E4F" fontFamily="IBM Plex Mono" width={18} align="center" />
              {/* Neck */}
              <Rect x={-4} y={-36} width={8} height={22}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
              {/* Rubber dropper bulb (red) */}
              <Rect x={-5.5} y={-37} width={11} height={11}
                fill="#E05050" stroke="#C03030" strokeWidth={1}
                cornerRadius={5} />
              {/* Fine dropper tip */}
              <Rect x={-1.5} y={-14} width={3} height={14}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={0.8} />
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
            {/* Irregular fat blob */}
            <Line
              points={[-5, -3, -2, -5, 3, -4, 5, 0, 3, 4, -2, 5, -5, 2]}
              closed fill="#EAD98A" stroke="#C8B060" strokeWidth={0.6}
            />
            {/* Glossy highlight */}
            <Line
              points={[-2, -2, 1, -3.5, 2.5, -1]}
              closed fill="#FFF6D0" opacity={0.55}
            />
          </Group>
        ))}

        {/* ── Drop animation: dropper tip → flask mouth (drop mode) ────── */}
        <DropAnimation
          x={flaskX}
          startY={stepCfg.baseY}
          endY={flaskY + 6}
          isDropping={isDropStep && isDropping}
          color={dropColor}
        />

        {/* ── Status text ───────────────────────────────────────────────── */}
        <Text
          x={width / 2 - 120} y={14}
          text={statusText}
          fontSize={11}
          fill={isAnimating ? '#F59E0B' : '#64748B'}
          fontFamily="IBM Plex Sans"
          fontStyle="bold"
          width={240} align="center"
          opacity={statusText ? 1 : 0}
        />

        {/* ── Step number ────────────────────────────────────────────────── */}
        <Text
          x={12}
          y={14}
          text={`Paso ${currentStepIndex + 1}`}
          fontSize={13}
          fill="#2563EB"
          fontFamily="IBM Plex Sans"
          fontStyle="bold"
          opacity={completed ? 0 : (showVessel ? 1 : 0)}
        />

        {/* ── Vessel label ───────────────────────────────────────────────── */}
        <Text
          x={12}
          y={33}
          text={stepCfg.label || ''}
          fontSize={10.5}
          fill="#475569"
          fontFamily="IBM Plex Sans"
          width={210}
          opacity={completed ? 0 : (showVessel ? 1 : 0)}
        />

        {/* ── Drag / click hint ──────────────────────────────────────────── */}
        <Text
          x={12}
          y={54}
          text={isDropStep ? 'Haz clic sobre el gotero para agregar gotas →' : hint}
          fontSize={10.5}
          fill="#3B82F6"
          fontFamily="IBM Plex Sans"
          width={220}
          opacity={!isAnimating && !isDropping && !completed && showVessel && (!!hint || isDropStep) ? 0.85 : 0}
        />

        {/* ── Flask label ───────────────────────────────────────────────── */}
        <Text
          x={flaskX - 70} y={benchY - 20}
          text={flaskState.label || 'Matraz de saponificación'}
          fontSize={9.5} fill="#64748B"
          fontFamily="IBM Plex Sans"
          width={140} align="center"
        />

        {/* ── "Listo para titular" indicator ──────────────────────────── */}
        <Text
          x={flaskX - 70}
          y={flaskY - 55}
          text="Listo para titular"
          fontSize={12}
          fill="#16A34A"
          fontFamily="IBM Plex Sans"
          fontStyle="bold"
          width={140}
          align="center"
          opacity={completed ? 1 : 0}
        />

      </Layer>
    </Stage>
  );
}
