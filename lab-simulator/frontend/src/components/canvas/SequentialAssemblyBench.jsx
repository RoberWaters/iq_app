import { useState, useEffect, useRef, useCallback } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Ellipse, Text } from 'react-konva';
import Erlenmeyer from './Erlenmeyer';
import PrecipitateEffect from './PrecipitateEffect';
import FoilCover from './FoilCover';
import PourAnimation from './PourAnimation';
import DropAnimation from './DropAnimation';
import GraduatedCylinder from './GraduatedCylinder';
import LabEnvironment from './LabEnvironment';
import {
  PALETTE, MONO, SANS, glassBodyFill, glassStroke, glassInnerStroke,
  liquidBodyFill, liquidDepthFill, shade, sphereFill, contactShadow,
  hGradient, vGradient, steelFillH, steelFillV,
} from './labTheme';

/**
 * Canvas for sequential assembly (P4 Volhard and similar).
 *
 * Each step shows the appropriate vessel on the left. For pour-type steps
 * the vessel uses PRESS-AND-HOLD: while the pointer is held down the vessel
 * slides toward the flask, tilts, and pours; releasing early returns it to
 * rest without executing the step. Once the pour phase completes, the step
 * commits and the vessel returns on its own. The cover (foil) step executes
 * on click, and indicator steps use the click-per-drop dropper mode.
 *
 * react-konva rules enforced:
 *   - NEVER conditional rendering inside Layer — use opacity toggle.
 *   - All vessel sub-Groups always rendered; only the active one is visible.
 *   - setCursor wraps getStage() in try-catch (can return null during reconciliation).
 *   - onExecuteStep is deferred with setTimeout(fn, 0) to avoid setState
 *     inside a Konva event handler.
 */

// Hold-to-pour timeline (fraction of HOLD_TOTAL_MS):
//   0.00–0.18 slide to flask · 0.18–0.32 tilt · 0.32–0.72 pour ·
//   0.72–0.84 un-tilt · 0.84–1.00 slide back
const HOLD_TOTAL_MS = 2500;
const COMMIT_POINT = 0.72;   // pour finished — step executes here
const RELEASE_RETURN_MS = 900; // ramp-back speed after an early release

function setCursor(e, cursor) {
  try {
    const stage = e.target?.getStage?.();
    if (stage) stage.container().style.cursor = cursor;
  } catch { /* ignore */ }
}

// ─── Per-practice step configurations ─────────────────────────────────────────
// Each practice defines its own vessel visuals, hints, and layout for assembly.
// `restBottom` is the vessel's lowest local-y point: when present the vessel is
// grounded on the bench (baseY = benchY − restBottom). Vessels held in the air
// (droppers hovering over the flask) use an absolute `baseY` instead.
const STEP_CONFIGS_BY_PRACTICE = {
  3: [
    {
      label: 'K₂CrO₄ — 3-4 gotas',
      vesselType: 'dropper',
      pourColor: '#FFD700',
      tiltAngle: 100,
      vesselH: 88,
      baseX: 310,
      baseY: 185,
      hint: 'Haz clic sobre el gotero para agregar gotas',
    },
  ],
  4: [
    {
      label: 'Agua destilada — 10 mL',
      vesselType: 'cylinder',
      pourColor: '#C8E4F4',
      tiltAngle: 100,
      vesselH: 200,
      baseX: 128,
      restBottom: 0,
      hint: 'Mantén presionada la probeta para verter →',
    },
    {
      label: 'HNO₃ 1:1 — 1 mL',
      vesselType: 'bottle_sm',
      pourColor: '#F4F6EC',
      tiltAngle: 100,
      vesselH: 88,
      baseX: 150,
      restBottom: -11,
      hint: 'Mantén presionado el frasco de HNO₃ para verter →',
    },
    {
      label: 'AgNO₃ 0.10 M — 50 mL',
      vesselType: 'beaker',
      pourColor: '#F0F0F0',
      tiltAngle: 100,
      vesselH: 110,
      baseX: 128,
      restBottom: 0,
      hint: 'Mantén presionado el vaso de AgNO₃ para verter →',
    },
    {
      label: 'Papel aluminio',
      vesselType: 'foil',
      pourColor: null,
      tiltAngle: 0,
      vesselH: 60,
      baseX: 150,
      restBottom: -5,
      hint: 'Haz clic sobre el papel aluminio para colocar →',
    },
    {
      label: 'Nitrobenceno — 1 mL',
      vesselType: 'bottle_sm',
      pourColor: '#F8F8C0',
      tiltAngle: 100,
      vesselH: 88,
      baseX: 150,
      restBottom: -11,
      hint: 'Mantén presionado el frasco de nitrobenceno para verter →',
    },
    {
      label: 'Alumbre férrico — 1 mL',
      vesselType: 'dropper',
      pourColor: '#C07808',
      tiltAngle: 100,
      vesselH: 88,
      baseX: 310,
      baseY: 185,
      hint: 'Haz clic sobre el gotero para agregar gotas',
    },
  ],
  6: [
    {
      label: 'MgCl₂·6H₂O — muestra pesada',
      vesselType: 'sample_jar',
      pourColor: '#E2E8F0',
      tiltAngle: 100,
      vesselH: 74,
      baseX: 140,
      restBottom: -14,
      hint: 'Mantén presionado el frasco de muestra para verter al beaker →',
    },
    {
      // Step 2 (agua destilada 150 mL) runs on BottleBench — placeholder only
      label: 'Agua destilada — 150 mL',
      vesselType: 'none',
      pourColor: '#C8E4F4',
      tiltAngle: 0,
      vesselH: 0,
      baseX: 0,
      baseY: 0,
      hint: '',
    },
    {
      label: 'Solución de MgCl₂ — beaker 250 mL',
      vesselType: 'beaker',
      pourColor: '#DAE8F4',
      tiltAngle: 100,
      vesselH: 110,
      baseX: 128,
      restBottom: 0,
      hint: 'Mantén presionado el beaker para verter al matraz aforado →',
    },
    {
      label: 'Pizeta con agua destilada — aforar a 250.0 mL',
      vesselType: 'pizeta',
      pourColor: '#C8E4F4',
      tiltAngle: 35,
      vesselH: 104,
      baseX: 150,
      restBottom: -8,
      hint: 'Mantén presionada la pizeta para completar hasta el aforo →',
    },
    {
      label: 'Pipeta volumétrica 25 mL — muestra',
      vesselType: 'pipette',
      // Pipettes DRAIN by gravity — they never tip over. drainVertical keeps
      // the pipette upright, lowers the tip over the flask mouth, and empties
      // the internal liquid out the tip (mirrors PipetteBench).
      drainVertical: true,
      // Two-stage transfer: first hold ASPIRATES from the source volumetric
      // flask (liquid rises into the pipette), second hold drains into the
      // Erlenmeyer. The source flask renders at sourceX during this step.
      twoStage: true,
      sourceX: 100,
      pourColor: '#BBD9F0',
      tiltAngle: 0,
      vesselH: 205,   // tip-to-top length (tip at local origin)
      baseX: 210,
      restBottom: 0,
      hint: 'Mantén presionada la pipeta para extraer la muestra del matraz aforado ←',
      hintLoaded: 'Mantén presionada la pipeta para vaciar la muestra en el Erlenmeyer →',
    },
    {
      // Step 6 (tampón pH 10) runs on BottleBench — placeholder only
      label: 'Tampón pH 10 — 10 mL',
      vesselType: 'none',
      pourColor: '#E8E0D0',
      tiltAngle: 0,
      vesselH: 0,
      baseX: 0,
      baseY: 0,
      hint: '',
    },
    {
      label: 'Indicador NET — 5 gotas',
      vesselType: 'dropper',
      pourColor: '#3A2A6E',
      tiltAngle: 100,
      vesselH: 88,
      baseX: 310,
      baseY: 185,
      hint: 'Haz clic sobre el gotero para agregar gotas',
    },
  ],
};

// Fallback config for unknown practices
const FALLBACK_STEP = {
  label: 'Reactivo',
  vesselType: 'bottle_sm',
  pourColor: '#C0D0DA',
  tiltAngle: 100,
  vesselH: 88,
  baseX: 150,
  restBottom: -11,
  hint: 'Mantén presionado el reactivo para verter →',
};

function easeOutQuad(t) { return t * (2 - t); }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }
/** Map a global progress value into a sub-range, returning 0–1 within that range. */
function sub(p, start, end) { return Math.max(0, Math.min(1, (p - start) / (end - start))); }

export default function SequentialAssemblyBench({
  width = 500,
  height = 480,
  flaskState = {},
  isAnimating = false,
  currentStepIndex = 0,
  currentAction = '',
  completed = false,
  pendingAdvance = false,
  onExecuteStep,       // callback — called when the hold-pour commits or the foil is clicked
  practiceId = 4,      // determines which step visual configs to use
  // Fill level the flask reaches when the current step completes (drives the
  // live fill while the student holds the pour)
  targetFillLevel = null,
  // Precipitate the current step will deposit (visualAfter.precipitate) —
  // grown progressively during the pour instead of appearing at commit
  targetPrecipitate = null,
  // Working flask capacity (mL) — scales the Erlenmeyer graduations
  flaskCapacity = 250,
  // Drop mode props (for add_indicator steps)
  isDropStep = false,
  isDropping = false,
  onAddDrop,           // callback — adds one drop
  dropColor = '#C07808',
}) {
  const benchY = height - 20;

  // The apparatus is laid out on a 500 px design width. On a wider canvas the
  // lab environment spans the full width and the apparatus shifts right so
  // the working flask lines up with BottleBench's flask (canvas centre +120),
  // keeping the scene steady when S4 alternates between the two benches.
  const DESIGN_W = 500;
  const contentOffsetX = width > DESIGN_W ? Math.round(width / 2 - 190) : 0;

  // Flask: neck mouth at (flaskX, flaskY); body bottom at flaskY + 160
  const flaskX = Math.round(DESIGN_W * 0.62);  // 310 in design coordinates
  const flaskY = benchY - 160;              // flask sits on the bench
  const flaskCY = flaskY + 80;              // visual centre of flask body

  // ── Hold-to-pour state ──────────────────────────────────────────────────────
  // holdProgress runs the slide→tilt→pour→return timeline. It advances while
  // the pointer is held (or after the pour committed) and ramps back to rest
  // on an early release.
  const [holdProgress, setHoldProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdRef = useRef(0);
  const holdingRef = useRef(false);
  const committedRef = useRef(false);
  const holdRafRef = useRef(null);
  const onExecuteStepRef = useRef(onExecuteStep);
  onExecuteStepRef.current = onExecuteStep;

  // Two-stage pipette steps (aspirate → drain): pipLoaded marks that the
  // first hold (extraction from the source flask) already completed. While
  // phaseAdvanceRef is set, a committed hold completes the aspirate phase
  // on settle instead of executing the step.
  const [pipLoaded, setPipLoaded] = useState(false);
  const phaseAdvanceRef = useRef(null);

  // ── Foil descent animation ──────────────────────────────────────────────────
  const [foilDescend, setFoilDescend] = useState(0);
  const foilDescendRef = useRef(0);
  const foilRafRef = useRef(null);

  const isHoldPourAction =
    currentAction === 'add_reagent' ||
    currentAction === 'measure_and_transfer' ||
    currentAction === 'transfer' ||
    currentAction === 'weigh_and_transfer';

  const isCoverAction = currentAction === 'cover';

  // Single self-continuing rAF loop: runs while holding, while committed, or
  // while ramping back to rest after an early release.
  const ensureHoldLoop = useCallback(() => {
    if (holdRafRef.current != null) return;
    let last = null;
    const frame = (ts) => {
      const dt = last != null ? Math.min(ts - last, 50) : 0;
      last = ts;

      let p = holdRef.current;
      if (holdingRef.current || committedRef.current) {
        p = Math.min(1, p + dt / HOLD_TOTAL_MS);
      } else {
        p = Math.max(0, p - dt / RELEASE_RETURN_MS);
      }

      // Pour phase finished while held → commit exactly once. During the
      // aspirate leg of a two-stage pipette step (phaseAdvanceRef set) the
      // step does NOT execute yet — the phase completes on settle instead.
      if (!committedRef.current && p >= COMMIT_POINT) {
        committedRef.current = true;
        if (!phaseAdvanceRef.current && onExecuteStepRef.current) {
          setTimeout(onExecuteStepRef.current, 0);
        }
      }

      holdRef.current = p;
      setHoldProgress(p);

      const settled = committedRef.current
        ? p >= 1
        : (!holdingRef.current && p <= 0);
      if (!settled) {
        holdRafRef.current = requestAnimationFrame(frame);
      } else {
        holdRafRef.current = null;
        if (committedRef.current && phaseAdvanceRef.current) {
          setTimeout(phaseAdvanceRef.current, 0);
        }
      }
    };
    holdRafRef.current = requestAnimationFrame(frame);
  }, []);

  // Aspirate leg finished (pipette returned to rest, loaded): reset the hold
  // machinery so the second hold runs the drain leg.
  const completeAspirate = useCallback(() => {
    committedRef.current = false;
    holdingRef.current = false;
    holdRef.current = 0;
    setHolding(false);
    setHoldProgress(0);
    setPipLoaded(true);
  }, []);

  const startHold = useCallback(() => {
    if (committedRef.current) return;
    holdingRef.current = true;
    setHolding(true);
    ensureHoldLoop();
  }, [ensureHoldLoop]);

  const stopHold = useCallback(() => {
    holdingRef.current = false;
    setHolding(false);
  }, []);

  // Release anywhere on the page stops the pour (pointer can leave the canvas)
  useEffect(() => {
    window.addEventListener('pointerup', stopHold);
    window.addEventListener('mouseup', stopHold);
    window.addEventListener('touchend', stopHold);
    return () => {
      window.removeEventListener('pointerup', stopHold);
      window.removeEventListener('mouseup', stopHold);
      window.removeEventListener('touchend', stopHold);
    };
  }, [stopHold]);

  // Reset hold state whenever the step changes; capture the fill level the
  // flask starts this step with (drives the live fill during the pour).
  const stepStartFillRef = useRef(flaskState.fillLevel || 0);
  useEffect(() => {
    holdingRef.current = false;
    committedRef.current = false;
    holdRef.current = 0;
    setHolding(false);
    setHoldProgress(0);
    setPipLoaded(false);
    stepStartFillRef.current = flaskState.fillLevel || 0;
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStepIndex]);

  // Cancel the loop on unmount
  useEffect(() => () => {
    if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
  }, []);

  // Foil descent: ramps 0 → 1 over 600 ms during cover action
  useEffect(() => {
    const shouldDescend = isAnimating && isCoverAction;
    if (!shouldDescend) {
      if (foilRafRef.current) cancelAnimationFrame(foilRafRef.current);
      foilRafRef.current = null;
      foilDescendRef.current = 0;
      setFoilDescend(0);
      return;
    }

    foilDescendRef.current = 0;
    let lastTs = null;
    let running = true;

    const frame = (ts) => {
      if (!running) return;
      const dt = lastTs !== null ? Math.min(ts - lastTs, 50) : 0;
      lastTs = ts;
      const raw = Math.min(1, foilDescendRef.current + dt / 600);
      foilDescendRef.current = raw;
      setFoilDescend(easeOutQuad(raw));
      if (raw < 1) {
        foilRafRef.current = requestAnimationFrame(frame);
      } else {
        foilRafRef.current = null;
      }
    };

    if (foilRafRef.current) cancelAnimationFrame(foilRafRef.current);
    foilRafRef.current = requestAnimationFrame(frame);

    return () => {
      running = false;
      if (foilRafRef.current) cancelAnimationFrame(foilRafRef.current);
    };
  }, [isAnimating, isCoverAction]);

  // ── Flask state ─────────────────────────────────────────────────────────────
  const fillLevel = flaskState.fillLevel || 0;
  const containerColor = flaskState.containerColor || '#DCE8F5';
  const label = flaskState.label || '';
  const precipitate = flaskState.precipitate;
  const foilCovered = flaskState.foilCovered || false;
  // Working container shape (P6 moves between beaker → volumetric flask → Erlenmeyer)
  const containerShape = flaskState.containerShape || 'erlenmeyer';

  // Live fill while the pour is held: interpolate from the step's starting
  // fill toward targetFillLevel during the pour phase (0.32–0.72). The hook's
  // own fill animation (post-commit) never exceeds the target, so max() keeps
  // the visual monotonic and free of double animation.
  // ── Step config (per-practice) — needed by the fill/precipitate logic ──────
  const practiceSteps = STEP_CONFIGS_BY_PRACTICE[practiceId] || [];
  const stepCfg = practiceSteps[Math.min(currentStepIndex, practiceSteps.length - 1)] || FALLBACK_STEP;

  // Two-stage pipette step, first leg pending: the hold ASPIRATES from the
  // source flask — nothing lands in the working container yet. While this
  // phase is active, a committed hold completes it (via completeAspirate)
  // instead of executing the step.
  const isAspiratePhase = !!(stepCfg.twoStage && !pipLoaded);
  phaseAdvanceRef.current = isAspiratePhase ? completeAspirate : null;

  let displayFill = fillLevel;
  if (isHoldPourAction && !isAspiratePhase && typeof targetFillLevel === 'number') {
    const pourFrac = sub(holdProgress, 0.32, 0.72);
    const heldFill = stepStartFillRef.current +
      (targetFillLevel - stepStartFillRef.current) * pourFrac;
    displayFill = Math.max(fillLevel, heldFill);
  }

  // Beaker geometry (mouth lower than the Erlenmeyer's)
  const beakerTopY = benchY - 112;
  const beakerLiquidH = displayFill * 104;
  // Volumetric flask: mouth at flaskY like the Erlenmeyer; interior 150 px tall
  const volLiquidTop = flaskY + 158 - displayFill * 150;
  // Etched calibration ring: where the meniscus ends when the flask is made
  // up to the mark (P6 step 4 → visualAfter.fillLevel 0.88).
  const volMarkY = flaskY + 158 - 0.88 * 150 + 0.8;
  // Pour/drop target: the mouth of whichever container is active
  const mouthY = containerShape === 'beaker' ? beakerTopY : flaskY;

  // Live precipitate growth while the pour is held: when this step deposits a
  // precipitate the flask doesn't have yet (P6 salt into the beaker, P4 AgCl),
  // the mound accumulates with the pour instead of popping in at commit. The
  // same 0.32–0.72 window as displayFill keeps solid and liquid in sync; an
  // early release shrinks it back along with the fill.
  const pourFrac = (isHoldPourAction && !isAspiratePhase) ? sub(holdProgress, 0.32, 0.72) : 0;
  const pendingPrecipitate = (!precipitate && targetPrecipitate && pourFrac > 0)
    ? targetPrecipitate
    : null;
  const precipGrowth = precipitate ? 1 : pourFrac;

  const precipSource = precipitate || pendingPrecipitate;
  const precipitateLayers = precipSource
    ? [{ type: precipSource.type, color: precipSource.color, opacity: precipSource.opacity, density: precipSource.density || 0.65 }]
    : [];

  // Rest position: grounded vessels sit on the bench (restBottom = lowest
  // local-y point of the vessel drawing); hovering vessels use absolute baseY.
  const restX = stepCfg.baseX;
  const restY = stepCfg.restBottom !== undefined
    ? benchY - stepCfg.restBottom
    : stepCfg.baseY;

  // ── Compute vessel position / rotation from the hold-pour timeline ─────────
  let vesselX = restX;
  let vesselY = restY;
  let vesselRotation = 0;
  let liquidAlpha = 0.62;
  // Fraction of a pipette's internal liquid that has drained out (0 full → 1
  // empty). Only meaningful for drainVertical vessels; drives the meniscus.
  let pipetteDrain = 0;
  // Spout (pour origin) — set per branch below.
  let spoutX = vesselX;
  let spoutY = vesselY - stepCfg.vesselH;

  // Source volumetric flask geometry (two-stage pipette steps). The flask is
  // ~150 px tall; its aforo mark sits where the liquid starts (aforada).
  const srcX = stepCfg.sourceX ?? 100;
  const srcMouthY = benchY - 150;
  const srcFillStart = 0.80;  // meniscus on the aforo mark
  const srcFillEnd = 0.73;    // after the 25 mL sample is withdrawn
  // How much of the sample has been aspirated (drives pipette + source levels)
  let aspirateFrac = pipLoaded ? 1 : 0;

  if (isHoldPourAction && stepCfg.drainVertical && isAspiratePhase) {
    // ── Aspirate leg: extract the sample from the source flask ────────────
    // 0.00–0.18  Slide upright over the source flask mouth
    // 0.18–0.28  Lower tip into the neck, below the meniscus
    // 0.30–0.72  Liquid rises into the pipette — source level drops
    // 0.72–0.82  Lift tip out of the neck
    // 0.82–1.00  Return to rest, loaded
    const p = holdProgress;
    const slideIn   = easeInOut(sub(p, 0.00, 0.18));
    const dip       = easeInOut(sub(p, 0.18, 0.28));
    const lift      = easeInOut(sub(p, 0.72, 0.82));
    const slideBack = easeInOut(sub(p, 0.82, 1.00));
    const moveFrac  = slideIn * (1 - slideBack);
    const dipFrac   = dip * (1 - lift);

    vesselX = restX + (srcX - restX) * moveFrac;
    vesselY = restY + ((srcMouthY - 6) - restY) * moveFrac + 52 * dipFrac;
    vesselRotation = 0;

    aspirateFrac = sub(p, 0.30, 0.72);
    pipetteDrain = 1 - aspirateFrac;  // meniscus climbs from the tip
  } else if (isHoldPourAction && holdProgress > 0 && stepCfg.drainVertical) {
    // ── Drain leg (volumetric pipette) — never tips over ───────────────────
    // 0.00–0.20  Slide upright to hover over the flask mouth
    // 0.30–0.72  Liquid drains out the tip — stream visible — flask fills
    // 0.80–1.00  Slide back to rest
    const p = holdProgress;
    const slideIn   = easeInOut(sub(p, 0.00, 0.20));
    const slideBack = easeInOut(sub(p, 0.80, 1.00));
    const moveFrac  = slideIn * (1 - slideBack);

    // Target: pipette tip (its local origin) hovers just above the mouth.
    // Kept close to the mouth so the ~205px-tall pipette stays fully on canvas.
    const pourTipX = flaskX;
    const pourTipY = mouthY - 12;
    vesselX = restX + (pourTipX - restX) * moveFrac;
    vesselY = restY + (pourTipY - restY) * moveFrac;
    vesselRotation = 0;

    pipetteDrain = easeInOut(sub(p, 0.30, 0.72));
    // Stream leaves the tip, which sits at the vessel's local origin.
    spoutX = vesselX;
    spoutY = vesselY;
  } else if (stepCfg.drainVertical && isAspiratePhase) {
    // At rest before the first hold: the pipette is still empty.
    pipetteDrain = 1;
  } else if (isHoldPourAction && holdProgress > 0) {
    const p = holdProgress;
    // Sub-phases (mirrors PipetteBench pattern):
    // 0.00–0.18  Slide vessel from rest to near flask
    // 0.18–0.32  Tilt to pour angle
    // 0.32–0.72  Pour stream visible — flask fills
    // 0.72–0.84  Un-tilt back to vertical
    // 0.84–1.00  Slide back to rest
    const slideIn   = easeInOut(sub(p, 0.00, 0.18));
    const tiltUp    = easeInOut(sub(p, 0.18, 0.32));
    const tiltDown  = easeInOut(sub(p, 0.72, 0.84));
    const slideBack = easeInOut(sub(p, 0.84, 1.00));

    const moveFrac = slideIn * (1 - slideBack);
    const tiltFrac = tiltUp * (1 - tiltDown);

    // Target: position so tilted spout ends up just above the flask mouth.
    // We compute targetX/targetY so that after rotating by tiltAngle,
    // the spout (at vesselH distance from the rotation center) lands
    // right above the flask opening.
    const maxTiltRad = stepCfg.tiltAngle * Math.PI / 180;
    const spoutGoalX = flaskX - 8;
    const spoutGoalY = mouthY - 15;
    const targetX = spoutGoalX - stepCfg.vesselH * Math.sin(maxTiltRad);
    const targetY = spoutGoalY + stepCfg.vesselH * Math.cos(maxTiltRad);

    vesselX = restX + (targetX - restX) * moveFrac;
    vesselY = restY + (targetY - restY) * moveFrac;
    vesselRotation = stepCfg.tiltAngle * tiltFrac;
    liquidAlpha = Math.max(0.18, 0.62 - tiltFrac * 0.38);

    // Spout position after tilt (for PourAnimation)
    const tiltRad = vesselRotation * Math.PI / 180;
    spoutX = vesselX + stepCfg.vesselH * Math.sin(tiltRad);
    spoutY = vesselY - stepCfg.vesselH * Math.cos(tiltRad);
  }

  // Liquid level in the source flask: drops as the sample is aspirated.
  const srcFill = srcFillStart + (srcFillEnd - srcFillStart) * aspirateFrac;

  // Stream shows only while pouring forward (held or committed), never while
  // the vessel ramps back after an early release, and never during the
  // aspirate leg (suction — nothing falls). Pipettes drain over a slightly
  // wider window that matches the meniscus descent.
  const pourWindow = stepCfg.drainVertical
    ? (!isAspiratePhase && holdProgress > 0.32 && holdProgress < 0.72)
    : (holdProgress > 0.34 && holdProgress < 0.70);
  const isPouringStream = isHoldPourAction &&
    (holding || committedRef.current) && pourWindow;

  // Glow ring feedback while the vessel approaches / pours into the flask.
  // During the aspirate leg the glow marks the SOURCE flask instead.
  const nearTarget = isHoldPourAction && holding && holdProgress > 0.15;
  const glowOnTarget = nearTarget && !isAspiratePhase;
  const glowOnSource = nearTarget && isAspiratePhase;

  // Foil wrap animation: fade-in at flask position (0 → 1 opacity over 600ms)
  const foilAnimOpacity = foilDescend;

  const bodyWidth = 140;
  const bodyHeight = 120;
  const neckHeight = 40;

  // ── Vessel interaction ──────────────────────────────────────────────────────
  // Pour-type steps use press-and-hold; the foil (cover) executes on click;
  // drop mode (add_indicator) uses the click-per-drop handlers below.
  const isVesselStep = !completed && !isAnimating && !pendingAdvance &&
    !isDropStep && stepCfg.vesselType !== 'none';

  const holdHandlers = (isVesselStep && isHoldPourAction) ? {
    onPointerDown: () => setTimeout(startHold, 0),
    onMouseEnter: (e) => setCursor(e, 'grab'),
    onMouseLeave: (e) => setCursor(e, 'default'),
  } : {};

  const clickHandlers = (isVesselStep && !isHoldPourAction) ? {
    onClick: () => {
      if (onExecuteStep) setTimeout(onExecuteStep, 0);
    },
    onTap: () => {
      if (onExecuteStep) setTimeout(onExecuteStep, 0);
    },
    onMouseEnter: (e) => setCursor(e, 'pointer'),
    onMouseLeave: (e) => setCursor(e, 'default'),
  } : {};

  // Click handlers for drop mode (add_indicator step)
  const dropClickHandlers = (isDropStep && !completed && !isDropping) ? {
    onClick: () => {
      if (onAddDrop) setTimeout(onAddDrop, 0);
    },
    onMouseEnter: (e) => setCursor(e, 'pointer'),
    onMouseLeave: (e) => setCursor(e, 'default'),
  } : {};

  const hint = (stepCfg.twoStage && pipLoaded && stepCfg.hintLoaded)
    ? stepCfg.hintLoaded
    : (stepCfg.hint || '');

  // Contact shadow of a grounded vessel: full while it rests on the bench,
  // fading out as soon as it is lifted toward the flask.
  const liftDist = Math.hypot(vesselX - restX, vesselY - restY);
  const restShadow = Math.max(0, 1 - liftDist / 22);
  const showP4 = (i) => practiceId === 4 && currentStepIndex === i;
  const showP6 = (i) => practiceId === 6 && currentStepIndex === i;
  const salt = 0.95 * Math.min(1, liquidAlpha / 0.62);

  // Beaker (working container) outline, reused by fill, wall and stroke
  const beakerPts = [
    flaskX - 48, beakerTopY,
    flaskX + 48, beakerTopY,
    flaskX + 52, benchY - 4,
    flaskX + 48, benchY,
    flaskX - 48, benchY,
    flaskX - 52, benchY - 4,
  ];
  const beakerInnerPts = [
    flaskX - 45.5, beakerTopY + 2,
    flaskX + 45.5, beakerTopY + 2,
    flaskX + 49.5, benchY - 5,
    flaskX + 46, benchY - 2.5,
    flaskX - 46, benchY - 2.5,
    flaskX - 49.5, benchY - 5,
  ];
  const volPts = [
    flaskX - 9, flaskY + 2,
    flaskX - 9, flaskY + 68,
    flaskX - 30, flaskY + 93,
    flaskX - 46, flaskY + 116,
    flaskX - 49, flaskY + 139,
    flaskX - 40, flaskY + 154,
    flaskX - 19, flaskY + 160,
    flaskX + 19, flaskY + 160,
    flaskX + 40, flaskY + 154,
    flaskX + 49, flaskY + 139,
    flaskX + 46, flaskY + 116,
    flaskX + 30, flaskY + 93,
    flaskX + 9, flaskY + 68,
    flaskX + 9, flaskY + 2,
  ];
  const srcBulbPts = [
    srcX - 8, srcMouthY + 58,
    srcX + 8, srcMouthY + 58,
    srcX + 34, benchY - 28,
    srcX + 28, benchY,
    srcX - 28, benchY,
    srcX - 34, benchY - 28,
  ];

  return (
    <Stage width={width} height={height}>
      <Layer>

        {/* ── Lab room: wall + epoxy bench (decorative, always mounted) ─── */}
        <LabEnvironment width={width} height={height} benchY={benchY} frontDepth={10} edgeH={8} />

        {/* Apparatus (design-width coordinates, shifted on wide canvases) */}
        <Group x={contentOffsetX}>

        {/* ── Working container: Erlenmeyer / beaker / volumetric flask ── */}
        {/* All three are ALWAYS rendered; only the active shape is visible
            (opacity toggle per react-konva rules). */}
        <Group opacity={containerShape === 'erlenmeyer' ? 1 : 0} listening={false}>
          <Erlenmeyer
            x={flaskX}
            y={flaskY}
            liquidColor={containerColor}
            fillLevel={displayFill}
            capacity={flaskCapacity}
          />
        </Group>

        {/* ── Beaker 250 mL (borosilicate, white enamel scale) ── */}
        <Group opacity={containerShape === 'beaker' ? 1 : 0} listening={false}>
          <Ellipse x={flaskX} y={benchY} {...contactShadow(58)} />
          {/* Back glass */}
          <Line points={beakerPts} closed {...glassBodyFill(flaskX - 52, flaskX + 52)} />
          {/* Liquid clipped to the beaker interior */}
          <Group
            clipFunc={(ctx) => {
              ctx.beginPath();
              ctx.moveTo(flaskX - 45, beakerTopY + 2);
              ctx.lineTo(flaskX + 45, beakerTopY + 2);
              ctx.lineTo(flaskX + 49, benchY - 2);
              ctx.lineTo(flaskX - 49, benchY - 2);
              ctx.closePath();
            }}
          >
            <Rect
              x={flaskX - 50}
              y={benchY - 2 - beakerLiquidH}
              width={100}
              height={Math.max(0.01, beakerLiquidH)}
              {...liquidBodyFill(containerColor, 0, 100, 0.8)}
            />
            <Rect
              x={flaskX - 50}
              y={benchY - 2 - beakerLiquidH}
              width={100}
              height={Math.max(0.01, beakerLiquidH)}
              {...liquidDepthFill(0, Math.max(1, beakerLiquidH), containerColor)}
            />
          </Group>
          {/* Concave meniscus: dark contact line + bright surface band */}
          <Line
            points={[flaskX - 46, benchY - 3.5 - beakerLiquidH, flaskX - 30, benchY - 2 - beakerLiquidH,
              flaskX + 30, benchY - 2 - beakerLiquidH, flaskX + 46, benchY - 3.5 - beakerLiquidH]}
            tension={0.4}
            stroke={shade(containerColor, -0.45, 0.85)} strokeWidth={1.3}
            opacity={displayFill > 0.02 ? 1 : 0}
          />
          <Line
            points={[flaskX - 40, benchY - beakerLiquidH, flaskX + 40, benchY - beakerLiquidH]}
            stroke="rgba(255,255,255,0.55)" strokeWidth={1}
            opacity={displayFill > 0.02 ? 1 : 0}
          />
          {/* Thick base */}
          <Rect x={flaskX - 48} y={benchY - 5} width={96} height={4}
            {...hGradient(0, 96, [0, 'rgba(110,140,160,0.45)', 0.5, 'rgba(220,234,242,0.25)', 1, 'rgba(110,140,160,0.45)'])} />
          {/* White enamel graduations (outlined so they read on any liquid) */}
          {[24, 46, 68].map((dy, i) => (
            <Group key={`bk-g${i}`}>
              <Line points={[flaskX + 30 + i * 2, beakerTopY + dy, flaskX + 42 + i * 2, beakerTopY + dy]}
                stroke="rgba(30,42,52,0.32)" strokeWidth={2} />
              <Line points={[flaskX + 30 + i * 2, beakerTopY + dy, flaskX + 42 + i * 2, beakerTopY + dy]}
                stroke="#FFFFFF" strokeWidth={1.1} />
              <Line points={[flaskX + 36 + i * 2, beakerTopY + dy + 11, flaskX + 42 + i * 2, beakerTopY + dy + 11]}
                stroke="rgba(30,42,52,0.3)" strokeWidth={1.7} />
              <Line points={[flaskX + 36 + i * 2, beakerTopY + dy + 11, flaskX + 42 + i * 2, beakerTopY + dy + 11]}
                stroke="#FFFFFF" strokeWidth={0.9} />
            </Group>
          ))}
          {['200', '150', '100'].map((t, i) => (
            <Text key={`bk-t${i}`} x={flaskX + 8 + i * 2} y={beakerTopY + 19 + i * 22} text={t}
              fontSize={7.5} fill="#FFFFFF" fontFamily={MONO} fontStyle="bold"
              shadowColor="rgba(20,30,40,0.9)" shadowBlur={1.5} shadowOffsetX={0} shadowOffsetY={0} />
          ))}
          <Text x={flaskX - 40} y={beakerTopY + 10} text="250 mL" fontSize={7} fill="#FFFFFF"
            fontFamily={MONO} fontStyle="bold" shadowColor="rgba(20,30,40,0.9)" shadowBlur={1.5} />
          {/* Enamel marking spot */}
          <Rect x={flaskX - 40} y={beakerTopY + 22} width={24} height={13} cornerRadius={1}
            fill="rgba(255,255,255,0.86)" stroke="rgba(40,52,62,0.25)" strokeWidth={0.5} />
          {/* Inner wall (glass thickness) + outline */}
          <Line points={beakerInnerPts} closed {...glassInnerStroke} />
          <Line points={beakerPts} closed {...glassStroke} />
          {/* Beaded rim + pour spout */}
          <Line points={[flaskX - 48, beakerTopY, flaskX + 48, beakerTopY]}
            stroke={PALETTE.glassRim} strokeWidth={3} lineCap="round" />
          <Line points={[flaskX - 48, beakerTopY - 1.2, flaskX + 48, beakerTopY - 1.2]}
            stroke="rgba(255,255,255,0.9)" strokeWidth={0.8} lineCap="round" />
          <Line points={[flaskX - 48, beakerTopY, flaskX - 57, beakerTopY - 8, flaskX - 38, beakerTopY]}
            closed {...glassStroke} {...glassBodyFill(flaskX - 57, flaskX - 38)} />
          {/* Specular streaks + rim light */}
          <SpecularStreak x={flaskX - 43} y={beakerTopY + 8} h={92} w={3.2} o={0.6} />
          <SpecularStreak x={flaskX - 37} y={beakerTopY + 14} h={60} w={1.2} o={0.35} />
          <SpecularStreak x={flaskX + 44} y={beakerTopY + 10} h={88} w={1.4} o={0.4} />
        </Group>

        {/* ── Volumetric flask 250 mL (class A, etched ring, stopper) ── */}
        <Group opacity={containerShape === 'volumetric' ? 1 : 0} listening={false}>
          <Ellipse x={flaskX} y={benchY} {...contactShadow(46)} />
          <Line points={volPts} closed tension={0.28} {...glassBodyFill(flaskX - 49, flaskX + 49)} />
          {/* Liquid clipped to the pear-shaped interior */}
          <Group
            clipFunc={(ctx) => {
              ctx.beginPath();
              ctx.moveTo(flaskX - 7.5, flaskY + 3);
              ctx.lineTo(flaskX - 7.5, flaskY + 68);
              ctx.lineTo(flaskX - 28, flaskY + 92);
              ctx.lineTo(flaskX - 44, flaskY + 115);
              ctx.lineTo(flaskX - 47, flaskY + 138);
              ctx.lineTo(flaskX - 38, flaskY + 153);
              ctx.lineTo(flaskX - 18, flaskY + 158);
              ctx.lineTo(flaskX + 18, flaskY + 158);
              ctx.lineTo(flaskX + 38, flaskY + 153);
              ctx.lineTo(flaskX + 47, flaskY + 138);
              ctx.lineTo(flaskX + 44, flaskY + 115);
              ctx.lineTo(flaskX + 28, flaskY + 92);
              ctx.lineTo(flaskX + 7.5, flaskY + 68);
              ctx.lineTo(flaskX + 7.5, flaskY + 3);
              ctx.closePath();
            }}
          >
            <Rect
              x={flaskX - 50}
              y={volLiquidTop}
              width={100}
              height={Math.max(0.01, flaskY + 158 - volLiquidTop)}
              {...liquidBodyFill(containerColor, 0, 100, 0.8)}
            />
            {/* Meniscus line across the neck / bulb surface */}
            <Rect x={flaskX - 50} y={volLiquidTop} width={100} height={1.4}
              fill={shade(containerColor, -0.45, 0.85)} />
            <Rect x={flaskX - 50} y={volLiquidTop + 1.6} width={100} height={1}
              fill="rgba(255,255,255,0.5)" />
          </Group>
          {/* Ground-glass (frosted) mouth */}
          <Rect x={flaskX - 9} y={flaskY + 2} width={18} height={9} fill="rgba(255,255,255,0.42)" />
          {/* Etched calibration ring: back half faint, front half crisp */}
          <Ellipse x={flaskX} y={volMarkY - 1} radiusX={9} radiusY={1.8}
            stroke="rgba(30,42,51,0.35)" strokeWidth={0.8} />
          <Line points={[flaskX - 9, volMarkY - 1, flaskX, volMarkY + 0.8, flaskX + 9, volMarkY - 1]}
            tension={0.5} stroke="#1E2A33" strokeWidth={1.3} />
          {/* Engraved inscription on the bulb */}
          <Text x={flaskX - 30} y={flaskY + 100} width={60} align="center"
            text={'250 mL\nIn 20 °C  A'} fontSize={7} lineHeight={1.25}
            fill={PALETTE.engraveText} fontFamily={MONO} opacity={0.85} />
          {/* Outline, inner wall, highlights */}
          <Line points={volPts} closed tension={0.28} {...glassStroke} />
          <Line points={[flaskX - 6.8, flaskY + 6, flaskX - 6.8, flaskY + 66]} {...glassInnerStroke} />
          <Line points={[flaskX - 9, flaskY + 2, flaskX + 9, flaskY + 2]}
            stroke={PALETTE.glassRim} strokeWidth={2.6} lineCap="round" />
          <Line
            points={[flaskX - 33, flaskY + 104, flaskX - 41, flaskY + 121, flaskX - 41, flaskY + 139, flaskX - 34, flaskY + 150]}
            tension={0.5} stroke="rgba(255,255,255,0.6)" strokeWidth={3} lineCap="round" />
          <Line
            points={[flaskX + 36, flaskY + 112, flaskX + 42, flaskY + 128, flaskX + 41, flaskY + 142]}
            tension={0.5} stroke="rgba(255,255,255,0.35)" strokeWidth={1.3} lineCap="round" />
          <SpecularStreak x={flaskX - 7} y={flaskY + 10} h={54} w={1.6} o={0.55} />
          {/* PE stopper resting on the bench next to the flask */}
          <StopperOnBench x={flaskX + 66} y={benchY} />
        </Group>

        {/* ── Precipitate inside flask (always rendered, opacity-controlled).
            The clip reveals the mound bottom-up as precipGrowth advances, so
            poured solid accumulates as a thin wide layer that thickens —
            instead of the full mound appearing at once. At growth 1 the clip
            covers the whole flask interior (no visual effect). */}
        <Group
          clipFunc={(ctx) => {
            const pBottom = flaskY + neckHeight + bodyHeight + 4;
            const clipH = precipGrowth >= 1
              ? bodyHeight + 60
              : bodyHeight * 0.35 * precipGrowth;
            ctx.rect(flaskX - bodyWidth, pBottom - clipH, bodyWidth * 2, clipH + 4);
          }}
        >
          <PrecipitateEffect
            x={flaskX}
            y={flaskY + neckHeight}
            width={bodyWidth * 0.7}
            height={bodyHeight}
            layers={precipitateLayers}
            visible={precipitateLayers.length > 0}
          />
        </Group>

        {/* ── Permanent foil cover (after cover step completes) ──────────── */}
        <FoilCover
          x={flaskX}
          y={flaskY}
          neckWidth={30}
          visible={foilCovered}
        />

        {/* ── Foil wrap animation (during cover step only) ──────────────── */}
        <Group opacity={isAnimating && isCoverAction ? foilAnimOpacity : 0}>
          <FoilCover
            x={flaskX}
            y={flaskY}
            neckWidth={30}
            visible={true}
          />
        </Group>

        {/* ── Target ring on the working container while a vessel approaches ── */}
        {/* Always rendered, opacity-toggled */}
        <Circle
          x={flaskX}
          y={flaskCY}
          radius={85}
          fill="rgba(31,95,173,0.05)"
          stroke={ACCENT}
          strokeWidth={1.2}
          dash={[5, 4]}
          opacity={glowOnTarget ? 0.75 : 0}
          listening={false}
        />

        {/* ── Source volumetric flask (two-stage pipette steps: P6 step 5) ──
            The aforada solution the pipette extracts the sample from. Always
            rendered, opacity-toggled; its level drops during aspiration. */}
        <Circle
          x={srcX}
          y={srcMouthY + 90}
          radius={75}
          fill="rgba(31,95,173,0.05)"
          stroke={ACCENT}
          strokeWidth={1.2}
          dash={[5, 4]}
          opacity={glowOnSource ? 0.75 : 0}
          listening={false}
        />
        <Group
          opacity={practiceId === 6 && currentStepIndex === 4 ? 1 : 0}
          listening={false}
        >
          <Ellipse x={srcX} y={benchY} {...contactShadow(36)} />
          {/* Back glass */}
          <Line points={srcBulbPts} closed tension={0.32} {...glassBodyFill(srcX - 34, srcX + 34)} />
          <Rect x={srcX - 8} y={srcMouthY} width={16} height={60} {...glassBodyFill(0, 16)} />
          {/* Liquid — clipped to the flask silhouette, top edge = meniscus */}
          <Group
            clipFunc={(ctx) => {
              const liqTop = benchY - 150 * srcFill;
              ctx.rect(srcX - 36, liqTop, 72, benchY - liqTop - 1);
            }}
          >
            {/* Bulb liquid */}
            <Line
              points={[
                srcX - 8, srcMouthY + 56,
                srcX + 8, srcMouthY + 56,
                srcX + 33, benchY - 26,
                srcX + 27, benchY - 2,
                srcX - 27, benchY - 2,
                srcX - 33, benchY - 26,
              ]}
              closed tension={0.32}
              {...liquidBodyFill('#D9EAF5', srcX - 33, srcX + 33, 0.82)}
            />
            {/* Neck liquid */}
            <Rect x={srcX - 6} y={srcMouthY + 2} width={12} height={58}
              {...liquidBodyFill('#D9EAF5', 0, 12, 0.82)} />
            {/* Meniscus */}
            {/* Meniscus (the level always sits in the neck: 0.80 → 0.73) */}
            <Rect x={srcX - 6} y={benchY - 150 * srcFill} width={12} height={1.3}
              fill="rgba(70,100,120,0.8)" />
          </Group>
          {/* Ground-glass mouth */}
          <Rect x={srcX - 8} y={srcMouthY} width={16} height={8} fill="rgba(255,255,255,0.42)" />
          {/* Outlines */}
          <Line points={[srcX - 8, srcMouthY + 59, srcX - 8, srcMouthY, srcX + 8, srcMouthY, srcX + 8, srcMouthY + 59]}
            {...glassStroke} />
          <Line points={srcBulbPts} closed tension={0.32} {...glassStroke} />
          {/* Mouth rim */}
          <Line points={[srcX - 8, srcMouthY, srcX + 8, srcMouthY]}
            stroke={PALETTE.glassRim} strokeWidth={2.6} lineCap="round" />
          {/* Etched aforo ring — the meniscus starts exactly on it (solución aforada) */}
          <Ellipse x={srcX} y={benchY - 150 * srcFillStart} radiusX={8} radiusY={1.6}
            stroke="rgba(30,42,51,0.35)" strokeWidth={0.8} />
          <Line points={[srcX - 8, benchY - 150 * srcFillStart, srcX, benchY - 150 * srcFillStart + 1.6, srcX + 8, benchY - 150 * srcFillStart]}
            tension={0.5} stroke="#1E2A33" strokeWidth={1.2} />
          {/* Highlights */}
          <Line points={[srcX - 22, benchY - 62, srcX - 29, benchY - 44, srcX - 28, benchY - 22]}
            tension={0.5} stroke="rgba(255,255,255,0.6)" strokeWidth={2.6} lineCap="round" />
          <SpecularStreak x={srcX - 6} y={srcMouthY + 10} h={46} w={1.4} o={0.5} />
          <Text x={srcX - 20} y={benchY - 36} width={40} align="center" text="250 mL"
            fontSize={6.5} fill={PALETTE.engraveText} fontFamily={MONO} opacity={0.8} />
          {/* Caption */}
          <Text x={srcX - 55} y={benchY + 5} text="Matraz aforado 250 mL"
            fontSize={9} fill={PALETTE.labelOnBench} fontFamily={SANS}
            width={110} align="center" />
        </Group>

        {/* ── Pipette stand (P6 step 5): the volumetric pipette rests upright
            in a spring clip instead of balancing on its tip. Decorative. ── */}
        <Group opacity={showP6(4) ? 1 : 0} listening={false}>
          <Ellipse x={restX + 14} y={benchY} {...contactShadow(20)} />
          <Ellipse x={restX + 14} y={benchY - 2} radiusX={18} radiusY={4}
            {...hGradient(restX - 4, restX + 32, [0, '#2C3238', 0.4, '#555D66', 1, '#22272C'])} />
          <Rect x={restX + 12.5} y={benchY - 178} width={3.4} height={176} {...steelFillH(0, 3.4)} />
          {/* Upper and lower spring clips */}
          {[benchY - 160, benchY - 60].map((cy) => (
            <Group key={cy}>
              <Rect x={restX + 2} y={cy - 2.5} width={13} height={5} cornerRadius={1}
                {...steelFillV(0, 5)} stroke="rgba(60,68,76,0.7)" strokeWidth={0.5} />
              <Line points={[restX + 3, cy - 3.5, restX - 1, cy, restX + 3, cy + 3.5]}
                stroke="#6F7881" strokeWidth={1.2} lineCap="round" lineJoin="round" />
            </Group>
          ))}
          {/* Drip tray under the tip */}
          <Rect x={restX - 9} y={benchY - 4} width={18} height={4} cornerRadius={1}
            {...hGradient(0, 18, [0, '#B9C2CA', 0.5, '#EEF1F4', 1, '#A3ADB6'])} />
        </Group>

        {/* ════════════════════════════════════════════════════════════════
            Draggable vessel wrapper (Group at (0,0)).
            Drag handlers live here; the inner group handles rotation/position.
            The wrapper is invisible (no fill) so only the actual vessel
            primitives capture pointer events — empty canvas space does not.
            Hidden when all steps are completed.

            Per react-konva rules, ALL practice vessel blocks are ALWAYS
            rendered and toggled by opacity — never conditional rendering.
        ════════════════════════════════════════════════════════════════ */}
        <Group
          x={0}
          y={0}
          opacity={completed ? 0 : 1}
          {...holdHandlers}
          {...clickHandlers}
          {...dropClickHandlers}
        >
          {/* Inner group: animated position + rotation */}
          <Group
            x={vesselX}
            y={vesselY}
            rotation={vesselRotation}
          >

            {/* ─── P3 Vessels (Argentometry — Mohr) ─────────────────────── */}
            {/* Single step: K₂CrO₄ dropping bottle (clear glass), held tip-down */}
            <Group opacity={practiceId === 3 ? 1 : 0} listening={practiceId === 3}>
              <DropperBottle amber={false} liquidColor="#F2C500" liquidAlpha={liquidAlpha}
                title="K₂CrO₄" sub="5 % p/v" stripe="#C99A06" />
            </Group>

            {/* ─── P4 Vessels (Volhard) ─────────────────────────────────── */}

            {/* ── P4 Step 0: Graduated cylinder — water 10 mL ────────── */}
            <Group opacity={showP4(0) ? 1 : 0} listening={showP4(0)}>
              <Ellipse x={0} y={0} {...contactShadow(24)} opacity={restShadow} />
              <GraduatedCylinder
                x={0} y={-200}
                capacity={10} currentVolume={10}
                tubeWidth={28} tubeHeight={190} baseWidth={42}
                showGraduations={true}
                isFlowing={false}
              />
            </Group>

            {/* ── P4 Step 1: Reagent bottle — HNO₃ 1:1 (clear glass) ──── */}
            <Group opacity={showP4(1) ? 1 : 0} listening={showP4(1)}>
              <Ellipse x={0} y={-11} {...contactShadow(17)} opacity={restShadow} />
              <ReagentBottle amber={false} liquidColor="#F1F3E4" liquidAlpha={liquidAlpha}
                title="HNO₃" sub="1:1 (v/v)" stripe="#B42318" hazard />
            </Group>

            {/* ── P4 Step 2: Beaker — AgNO₃ 0.10 M, 50 mL ──────────── */}
            <Group opacity={showP4(2) ? 1 : 0} listening={showP4(2)}>
              <Ellipse x={1} y={0} {...contactShadow(30)} opacity={restShadow} />
              <HandBeaker liquidColor="#EEF0F2" liquidTop={-74} liquidAlpha={liquidAlpha}
                title="AgNO₃" sub="0.10 M" />
            </Group>

            {/* ── P4 Step 3: Aluminium foil sheet ─────────────────────── */}
            <Group
              opacity={practiceId === 4 && currentStepIndex === 3 && !foilCovered && !(isAnimating && isCoverAction) ? 1 : 0}
              listening={practiceId === 4 && currentStepIndex === 3 && !foilCovered && !isAnimating}
            >
              <Ellipse x={0} y={-5} {...contactShadow(32)} opacity={restShadow} />
              <FoilSheet />
              {/* Caption on the bench front */}
              <Text x={-34} y={4} text="Papel aluminio" fontSize={7.5}
                fill={PALETTE.labelOnBench} fontFamily={MONO} width={68} align="center" />
              {/* Hit area */}
              <Rect x={-32} y={-60} width={64} height={65}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P4 Step 4: Reagent bottle — nitrobenzene (amber) ────── */}
            <Group opacity={showP4(4) ? 1 : 0} listening={showP4(4)}>
              <Ellipse x={0} y={-11} {...contactShadow(17)} opacity={restShadow} />
              <ReagentBottle amber liquidColor="#EDE79A" liquidAlpha={liquidAlpha}
                title="C₆H₅NO₂" sub="nitrobenceno" stripe="#B45309" hazard />
            </Group>

            {/* ── P4 Step 5: Dropping bottle — alumbre férrico (amber) ─── */}
            <Group opacity={showP4(5) ? 1 : 0} listening={showP4(5)}>
              <DropperBottle amber liquidColor="#C98210" liquidAlpha={liquidAlpha}
                title="Fe³⁺" sub="alumbre" stripe="#9A5B0B" />
            </Group>

            {/* ─── P6 Vessels (Pureza de MgCl₂·6H₂O) ───────────────────── */}

            {/* ── P6 Step 0: Weighing bottle with the weighed salt ──────── */}
            <Group opacity={showP6(0) ? 1 : 0} listening={showP6(0)}>
              <Ellipse x={0} y={-14} {...contactShadow(24)} opacity={restShadow} />
              <SampleJar saltOpacity={salt} />
              {/* Hit area */}
              <Rect x={-24} y={-82} width={48} height={82}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 2: Beaker with dissolved MgCl₂ solution ──────── */}
            <Group opacity={showP6(2) ? 1 : 0} listening={showP6(2)}>
              <Ellipse x={1} y={0} {...contactShadow(30)} opacity={restShadow} />
              <HandBeaker liquidColor="#DAE8F4" liquidTop={-68} liquidAlpha={liquidAlpha}
                title="MgCl₂(ac)" sub="250 mL" />
              {/* Hit area */}
              <Rect x={-30} y={-122} width={62} height={122}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 3: Wash bottle (pizeta) — fill to the mark ───── */}
            <Group opacity={showP6(3) ? 1 : 0} listening={showP6(3)}>
              <Ellipse x={0} y={-8} {...contactShadow(21)} opacity={restShadow} />
              <WashBottle />
              {/* Hit area */}
              <Rect x={-21} y={-112} width={42} height={112}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 4: Volumetric pipette 25 mL (two-stage sample
                transfer: aspirates from the source flask, drains into the
                Erlenmeyer) ─────────────────────────────────────────────── */}
            <Group opacity={showP6(4) ? 1 : 0} listening={showP6(4)}>
              {/* Glass back fills */}
              <Rect x={-3} y={-200} width={6} height={60} {...glassBodyFill(0, 6)} />
              <Ellipse x={0} y={-116} radiusX={13} radiusY={26}
                {...hGradient(-13, 13, [
                  0, 'rgba(118,150,170,0.45)', 0.15, 'rgba(206,224,234,0.22)',
                  0.5, 'rgba(255,255,255,0.06)', 0.85, 'rgba(196,218,230,0.24)',
                  1, 'rgba(110,140,160,0.5)',
                ])} />
              <Rect x={-3} y={-92} width={6} height={80} {...glassBodyFill(0, 6)} />
              <Line points={[-3, -12, 0, 0, 3, -12]} closed {...glassBodyFill(-3, 3)} />
              {/* Liquid (sample fills stems + bulb). The meniscus moves
                  between the top (−196, full) and the tip (−6, empty): it
                  climbs while aspirating and descends while draining; the
                  clip rect hides everything above it. */}
              <Group
                clipFunc={(ctx) => {
                  const liqTop = -196, liqTipEnd = -6;
                  const meniscusY = liqTop + pipetteDrain * (liqTipEnd - liqTop);
                  ctx.rect(-14, meniscusY, 28, Math.max(0, liqTipEnd - meniscusY));
                }}
              >
                <Rect x={-1.5} y={-196} width={3} height={56}
                  fill="#A9CDEA" opacity={Math.min(1, liquidAlpha + 0.25)} />
                <Ellipse x={0} y={-116} radiusX={10.5} radiusY={23.5}
                  {...liquidBodyFill('#BBD9F0', -10.5, 10.5, 0.85)}
                  opacity={Math.min(1, (liquidAlpha + 0.25) / 0.87)} />
                <Rect x={-1.5} y={-92} width={3} height={86}
                  fill="#A9CDEA" opacity={Math.min(1, liquidAlpha + 0.25)} />
              </Group>
              {/* Outlines (thin borosilicate walls) */}
              <Line points={[-3, -140, -3, -200, 3, -200, 3, -140]} {...glassStroke} strokeWidth={0.9} />
              <Ellipse x={0} y={-116} radiusX={13} radiusY={26} {...glassStroke} strokeWidth={0.9} />
              <Ellipse x={0} y={-116} radiusX={11} radiusY={24} {...glassInnerStroke} strokeWidth={0.6} />
              <Line points={[-3, -92, -3, -12, 0, 0, 3, -12, 3, -92]} {...glassStroke} strokeWidth={0.9} />
              {/* Fire-polished mouthpiece + colour-code band (25 mL = blue) */}
              <Rect x={-3.4} y={-201} width={6.8} height={2.2} cornerRadius={1}
                fill={PALETTE.glassRim} />
              <Rect x={-3.2} y={-178} width={6.4} height={3}
                {...hGradient(0, 6.4, [0, '#1E4F8C', 0.4, '#4B86C9', 1, '#1A4479'])} />
              {/* Etched calibration ring */}
              <Ellipse x={0} y={-186} radiusX={3.6} radiusY={0.9}
                stroke="rgba(30,42,51,0.35)" strokeWidth={0.6} />
              <Line points={[-3.6, -186, 0, -185, 3.6, -186]} tension={0.5}
                stroke="#1E2A33" strokeWidth={1.1} />
              {/* Engraved inscription on the bulb */}
              <Text x={-12} y={-128} text={'25 mL\nEx 20°C\nA'} fontSize={5.2} lineHeight={1.2}
                fill={PALETTE.engraveText} fontFamily={MONO} width={24} align="center" opacity={0.85} />
              {/* Specular highlights */}
              <Line points={[-8, -132, -10.5, -116, -8, -100]} tension={0.5}
                stroke="rgba(255,255,255,0.75)" strokeWidth={2} lineCap="round" />
              <SpecularStreak x={-2.2} y={-196} h={52} w={1} o={0.7} />
              <SpecularStreak x={-2.2} y={-88} h={72} w={1} o={0.7} />
              {/* Hit area */}
              <Rect x={-16} y={-205} width={32} height={205}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 6: Dropping bottle — NET indicator (amber) ───── */}
            <Group opacity={showP6(6) ? 1 : 0} listening={showP6(6)}>
              <DropperBottle amber liquidColor="#2A1F5E" liquidAlpha={liquidAlpha}
                title="NET" sub="indicador" stripe="#3B2E7E" />
            </Group>

          </Group>
        </Group>
        {/* ════════════════════════════════════════════════════════════════ */}

        {/* ── Pour animation: spout → container mouth ───────────────────── */}
        <PourAnimation
          fromX={spoutX}
          fromY={spoutY}
          toX={flaskX}
          toY={mouthY + 6}
          isPouring={isPouringStream}
          color={stepCfg.pourColor || '#C0D0DA'}
        />

        {/* ── Drop animation: dropper tip → container mouth (drop mode) ── */}
        <DropAnimation
          x={flaskX}
          startY={stepCfg.baseY ?? restY}
          endY={mouthY + 6}
          isDropping={isDropStep && isDropping}
          color={dropColor}
        />

        {/* ── Flask content label (on the bench front, under the flask) ── */}
        <Text
          x={flaskX - 95}
          y={benchY + 4}
          text={label}
          fontSize={10}
          fill={PALETTE.labelOnBench}
          fontFamily={SANS}
          width={190}
          align="center"
          listening={false}
        />
        </Group>

        {/* ── Step number ────────────────────────────────────────────────── */}
        <Text
          x={12}
          y={14}
          text={`PASO ${currentStepIndex + 1}`}
          fontSize={11}
          letterSpacing={1.2}
          fill={ACCENT}
          fontFamily={MONO}
          fontStyle="bold"
          opacity={completed ? 0 : 1}
        />

        {/* ── Reagent label for the current step ────────────────────────── */}
        <Text
          x={12}
          y={31}
          text={stepCfg.label || ''}
          fontSize={11}
          fill={PALETTE.labelOnWall}
          fontFamily={SANS}
          fontStyle="600"
          width={Math.max(210, width - 24)}
          opacity={completed ? 0 : 1}
        />

        {/* ── Drag / click hint text (always rendered, opacity-toggled) ──── */}
        <Text
          x={12}
          y={54}
          text={isDropStep ? 'Haz clic sobre el frasco para agregar gotas →' : hint}
          fontSize={10.5}
          fill={ACCENT}
          fontFamily={SANS}
          width={Math.max(300, width - 24)}
          opacity={!isAnimating && !isDropping && !completed && !pendingAdvance && (!!hint || isDropStep) ? 0.9 : 0}
        />

        {/* ── "Cubriendo con aluminio..." — cover step animation hint ───── */}
        <Text
          x={contentOffsetX + flaskX - 85}
          y={flaskY - 55}
          text="Envolviendo con aluminio..."
          fontSize={10.5}
          fill="#A15C07"
          fontFamily={SANS}
          width={170}
          align="center"
          opacity={isAnimating && isCoverAction ? 0.95 : 0}
        />

        {/* ── "Listo para titular" indicator (all steps done) ───────────── */}
        <Text
          x={contentOffsetX + flaskX - 70}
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

// ═══════════════════════════════════════════════════════════════════════════
// Local visual primitives (decorative only — no state, stable node trees)
// ═══════════════════════════════════════════════════════════════════════════

const ACCENT = '#1F5FAD';

/** Amber (actinic) glass seen in transmission: dark walls, warm centre. */
function amberGlassFill(x0, x1) {
  return hGradient(x0, x1, [
    0, 'rgba(52, 22, 4, 0.97)',
    0.1, 'rgba(104, 48, 10, 0.92)',
    0.3, 'rgba(160, 86, 24, 0.80)',
    0.55, 'rgba(146, 76, 20, 0.82)',
    0.85, 'rgba(96, 44, 10, 0.92)',
    1, 'rgba(46, 20, 4, 0.97)',
  ]);
}

/** Translucent LDPE / PP plastic (wash bottle, dropper nozzle, stopper). */
function ldpeFill(x0, x1) {
  return hGradient(x0, x1, [
    0, 'rgba(172, 182, 190, 0.96)',
    0.14, 'rgba(222, 228, 233, 0.95)',
    0.4, 'rgba(248, 250, 251, 0.93)',
    0.72, 'rgba(234, 238, 241, 0.93)',
    1, 'rgba(166, 176, 184, 0.96)',
  ]);
}

/** Matte label paper, slightly warm white, darker towards the bottom. */
function paperFill(h) {
  return vGradient(0, h, [0, '#FCFBF7', 1, '#E7E4DB']);
}

/** Soft vertical specular streak (glass reflection of the overhead light). */
function SpecularStreak({ x, y, h, w = 2.2, o = 0.55 }) {
  return (
    <Rect
      x={x} y={y} width={w} height={h} cornerRadius={w / 2} listening={false}
      {...vGradient(0, h, [
        0, 'rgba(255,255,255,0)',
        0.18, `rgba(255,255,255,${o})`,
        0.8, `rgba(255,255,255,${o})`,
        1, 'rgba(255,255,255,0)',
      ])}
    />
  );
}

/** Small technical label: colour stripe, formula, concentration, GHS mark. */
function ReagentLabel({ x, y, w, h, title, sub, stripe, hazard = false, titleSize: maxTitle = 6.4 }) {
  // Fit the formula on one line (mono glyph ≈ 0.62 em wide)
  const titleSize = Math.min(maxTitle, (w - 2) / (Math.max(1, title.length) * 0.62));
  return (
    <Group x={x} y={y}>
      <Rect width={w} height={h} {...paperFill(h)} stroke="rgba(30,40,50,0.22)" strokeWidth={0.5} />
      <Rect width={w} height={2.6} fill={stripe} />
      <Text y={4.4} width={w} align="center" text={title} fontSize={titleSize}
        fontStyle="bold" fill="#1B2630" fontFamily={MONO} wrap="none" />
      <Text y={4.6 + titleSize + 1.2} width={w} align="center" text={sub} fontSize={4.4}
        fill="#4B5863" fontFamily={SANS} wrap="none" />
      {/* GHS diamond (always rendered, opacity-toggled) */}
      <Rect x={w - 4.2} y={h - 4.4} width={3.6} height={3.6} rotation={45} offsetX={0} offsetY={0}
        fill="#FFFFFF" stroke="#C81E1E" strokeWidth={0.7} opacity={hazard ? 1 : 0} />
    </Group>
  );
}

/**
 * Upright reagent bottle (narrow mouth, open for pouring). Local origin =
 * rotation pivot; base sits at y = −11, mouth (pour spout) at y = −88.
 */
function ReagentBottle({ amber, liquidColor, liquidAlpha, title, sub, stripe, hazard }) {
  const outline = [
    -6, -85, -6, -73, -12.5, -64, -14, -57, -14, -14,
    -12, -11, 12, -11, 14, -14, 14, -57, 12.5, -64, 6, -73, 6, -85,
  ];
  const liqOpacity = Math.min(1, liquidAlpha / 0.62);
  return (
    <Group>
      {/* Clear glass back wall */}
      <Line points={outline} closed {...glassBodyFill(-14, 14)} opacity={amber ? 0 : 1} />
      {/* Liquid */}
      <Rect x={-12.2} y={-46} width={24.4} height={33} cornerRadius={[0, 0, 2.5, 2.5]}
        {...liquidBodyFill(liquidColor, 0, 24.4, 0.85)} opacity={liqOpacity} />
      <Line points={[-12.2, -46, 12.2, -46]} stroke={shade(liquidColor, -0.45, 0.8)}
        strokeWidth={1} opacity={liqOpacity} />
      {/* Amber glass over the liquid (tints it, as in reality) */}
      <Line points={outline} closed {...amberGlassFill(-14, 14)} opacity={amber ? 0.9 : 0} />
      {/* Ground-glass neck */}
      <Rect x={-6} y={-84} width={12} height={7} fill="rgba(255,255,255,0.32)" />
      {/* Label */}
      <ReagentLabel x={-12} y={-58} w={24} h={24} title={title} sub={sub}
        stripe={stripe} hazard={hazard} titleSize={title.length > 6 ? 5.2 : 6.4} />
      {/* Specular streak + rim light */}
      <SpecularStreak x={-11.6} y={-62} h={46} w={2.4} o={amber ? 0.45 : 0.6} />
      <SpecularStreak x={10.4} y={-56} h={38} w={1.2} o={0.35} />
      <Line points={[-4.5, -82, -4.5, -73]} stroke="rgba(255,255,255,0.6)" strokeWidth={1.1} lineCap="round" />
      {/* Outline */}
      <Line points={outline} closed {...glassStroke}
        stroke={amber ? 'rgba(48,22,4,0.95)' : PALETTE.glassEdge} />
      {/* Fire-polished lip */}
      <Rect x={-7.6} y={-89} width={15.2} height={4.4} cornerRadius={1.8}
        {...(amber ? amberGlassFill(0, 15.2) : hGradient(0, 15.2, [
          0, '#8FA6B4', 0.3, '#E9F1F6', 0.55, '#FFFFFF', 0.8, '#C3D2DB', 1, '#7F96A4',
        ]))}
        stroke={amber ? 'rgba(48,22,4,0.9)' : PALETTE.glassEdge} strokeWidth={0.7} />
      {/* Hit area (same footprint as the bottle) */}
      <Rect x={-15} y={-90} width={30} height={80} fill="rgba(0,0,0,0.001)" />
    </Group>
  );
}

/**
 * Dropping bottle held inverted over the flask (tip at local origin).
 * Body (bottom of the bottle) at the top, screw cap + LDPE nozzle below.
 */
function DropperBottle({ amber, liquidColor, liquidAlpha, title, sub, stripe }) {
  const liqOpacity = Math.min(1, (liquidAlpha + 0.15) / 0.77);
  return (
    <Group>
      {/* Clear glass back wall */}
      <Rect x={-11} y={-88} width={22} height={50} cornerRadius={[6, 6, 3, 3]}
        {...glassBodyFill(0, 22)} opacity={amber ? 0 : 1} />
      <Line points={[-11, -39, 11, -39, 5.5, -32, -5.5, -32]} closed
        {...glassBodyFill(-11, 11)} opacity={amber ? 0 : 1} />
      {/* Liquid collects towards the (downward) neck */}
      <Rect x={-9.2} y={-60} width={18.4} height={21.5}
        {...liquidBodyFill(liquidColor, 0, 18.4, 0.9)} opacity={liqOpacity} />
      <Line points={[-9.2, -39, 9.2, -39, 4.6, -33, -4.6, -33]} closed
        fill={shade(liquidColor, -0.15, 0.9)} opacity={liqOpacity} />
      <Line points={[-9.2, -60, 9.2, -60]} stroke={shade(liquidColor, -0.5, 0.85)}
        strokeWidth={1} opacity={liqOpacity} />
      {/* Amber overlay */}
      <Rect x={-11} y={-88} width={22} height={50} cornerRadius={[6, 6, 3, 3]}
        {...amberGlassFill(0, 22)} opacity={amber ? 0.88 : 0} />
      <Line points={[-11, -39, 11, -39, 5.5, -32, -5.5, -32]} closed
        {...amberGlassFill(-11, 11)} opacity={amber ? 0.88 : 0} />
      {/* Label */}
      <ReagentLabel x={-9.5} y={-85} w={19} h={21} title={title} sub={sub}
        stripe={stripe} titleSize={title.length > 4 ? 5.4 : 6.6} />
      {/* Highlights */}
      <SpecularStreak x={-9.8} y={-84} h={42} w={2} o={amber ? 0.45 : 0.6} />
      <SpecularStreak x={8.6} y={-80} h={34} w={1} o={0.35} />
      {/* Glass outline */}
      <Rect x={-11} y={-88} width={22} height={50} cornerRadius={[6, 6, 3, 3]}
        stroke={amber ? 'rgba(48,22,4,0.95)' : PALETTE.glassEdge} strokeWidth={1} />
      <Line points={[-11, -39, -5.5, -32, 5.5, -32, 11, -39]}
        stroke={amber ? 'rgba(48,22,4,0.95)' : PALETTE.glassEdge} strokeWidth={1} lineJoin="round" />
      {/* Ribbed screw cap (white PP) */}
      <Rect x={-6.6} y={-33.5} width={13.2} height={11.5} cornerRadius={1.2}
        {...hGradient(0, 13.2, [0, '#A9B1B8', 0.25, '#EEF1F3', 0.55, '#FFFFFF', 0.85, '#D3D9DE', 1, '#9AA3AB'])}
        stroke="rgba(70,80,90,0.55)" strokeWidth={0.6} />
      {[-4.2, -1.6, 1, 3.6].map((rx) => (
        <Line key={rx} points={[rx, -32.5, rx, -23]} stroke="rgba(60,70,80,0.18)" strokeWidth={0.6} />
      ))}
      {/* LDPE dropping nozzle → fine tip */}
      <Line points={[-4, -22, 4, -22, 1.3, -1.2, -1.3, -1.2]} closed {...ldpeFill(-4, 4)}
        stroke="rgba(110,122,132,0.7)" strokeWidth={0.6} lineJoin="round" />
      <Line points={[-1.8, -20, -0.6, -4]} stroke="rgba(255,255,255,0.8)" strokeWidth={0.7} />
      {/* Hanging droplet at the tip */}
      <Circle x={0} y={0.6} radius={1.5} {...sphereFill(1.5, liquidColor)} opacity={0.9} />
      {/* Transparent hit area */}
      <Rect x={-14} y={-95} width={28} height={95} fill="rgba(0,0,0,0.001)" />
    </Group>
  );
}

/**
 * Hand-held 100 mL beaker with spout (base at local y = 0, mouth at −110).
 * The spout points right — the side that goes down when the beaker tilts.
 */
function HandBeaker({ liquidColor, liquidTop, liquidAlpha, title, sub }) {
  const body = [-22, -110, 24, -110, 28, 0, -26, 0];
  const liqOpacity = Math.min(1, liquidAlpha / 0.62);
  const t = (liquidTop + 110) / 110;   // wall interpolation at the liquid level
  const lx0 = -22 + (-26 + 22) * t + 2;
  const lx1 = 24 + (28 - 24) * t - 2;
  return (
    <Group>
      <Line points={body} closed {...glassBodyFill(-26, 28)} />
      {/* Liquid */}
      <Line points={[lx0, liquidTop, lx1, liquidTop, 26, -2.5, -24, -2.5]} closed
        {...liquidBodyFill(liquidColor, -24, 26, 0.8)} opacity={liqOpacity} />
      <Line points={[lx0, liquidTop - 1.2, lx0 + 6, liquidTop, lx1 - 6, liquidTop, lx1, liquidTop - 1.2]}
        tension={0.4} stroke={shade(liquidColor, -0.45, 0.85)} strokeWidth={1.1} opacity={liqOpacity} />
      {/* Thick base */}
      <Rect x={-25} y={-4} width={52} height={3.2}
        {...hGradient(0, 52, [0, 'rgba(110,140,160,0.5)', 0.5, 'rgba(220,234,242,0.25)', 1, 'rgba(110,140,160,0.5)'])} />
      {/* White enamel graduations on the left */}
      {[-30, -50, -70].map((gy, i) => (
        <Group key={gy}>
          <Line points={[-20 + i * 0.7, gy, -13 + i * 0.7, gy]} stroke="rgba(30,42,52,0.45)" strokeWidth={2.1} lineCap="round" />
          <Line points={[-20 + i * 0.7, gy, -13 + i * 0.7, gy]} stroke="#FFFFFF" strokeWidth={1} lineCap="round" />
        </Group>
      ))}
      {/* Label (adhesive, technical) */}
      <ReagentLabel x={-8} y={-100} w={28} h={20} title={title} sub={sub}
        stripe="#5B6B7A" titleSize={title.length > 6 ? 5.6 : 6.6} />
      {/* Inner wall + outline */}
      <Line points={[-20, -107, 22, -107, 25.6, -2.5, -23.6, -2.5]} closed {...glassInnerStroke} />
      <Line points={body} closed {...glassStroke} />
      {/* Beaded rim + spout on the right */}
      <Line points={[-22, -110, 24, -110]} stroke={PALETTE.glassRim} strokeWidth={2.8} lineCap="round" />
      <Line points={[-22, -111.2, 24, -111.2]} stroke="rgba(255,255,255,0.9)" strokeWidth={0.7} lineCap="round" />
      <Line points={[13, -110, 32, -119, 24, -110]} closed
        {...glassBodyFill(13, 32)} {...glassStroke} />
      {/* Highlights */}
      <SpecularStreak x={-20} y={-104} h={96} w={2.8} o={0.6} />
      <SpecularStreak x={22} y={-100} h={90} w={1.2} o={0.38} />
      {/* Hit area — same footprint as before (rim notch included) */}
      <Rect x={-31} y={-120} width={64} height={120} fill="rgba(0,0,0,0.001)" />
    </Group>
  );
}

/** Wash bottle (pizeta) in translucent LDPE with bent delivery tube. */
function WashBottle() {
  return (
    <Group>
      {/* Water seen through the milky plastic */}
      <Rect x={-17} y={-80} width={34} height={72} cornerRadius={[10, 10, 5, 5]} {...ldpeFill(-0, 34)} />
      <Rect x={-14.5} y={-57} width={29} height={46.5} cornerRadius={[2, 2, 4, 4]}
        {...hGradient(0, 29, [0, 'rgba(120,170,205,0.45)', 0.5, 'rgba(190,220,240,0.28)', 1, 'rgba(120,170,205,0.45)'])} />
      <Line points={[-14.5, -57, 14.5, -57]} stroke="rgba(90,130,160,0.55)" strokeWidth={0.9} />
      {/* Moulded shoulder lines */}
      <Line points={[-15, -72, 15, -72]} stroke="rgba(120,130,140,0.25)" strokeWidth={0.8} />
      {/* Label */}
      <Group x={-13} y={-71}>
        <Rect width={26} height={14} {...paperFill(14)} stroke="rgba(30,40,50,0.2)" strokeWidth={0.5} />
        <Rect width={26} height={2.4} fill="#2C6CB0" />
        <Text y={4.2} width={26} align="center" text="H₂O dest." fontSize={5.8}
          fontStyle="bold" fill="#1B2630" fontFamily={MONO} />
      </Group>
      {/* Highlights */}
      <SpecularStreak x={-14} y={-76} h={62} w={3} o={0.55} />
      <SpecularStreak x={12.6} y={-72} h={52} w={1.2} o={0.3} />
      {/* Outline */}
      <Rect x={-17} y={-80} width={34} height={72} cornerRadius={[10, 10, 5, 5]}
        stroke="rgba(120,132,142,0.85)" strokeWidth={1} />
      {/* Screw cap (PP, ribbed) */}
      <Rect x={-8} y={-92} width={16} height={13} cornerRadius={1.6}
        {...hGradient(0, 16, [0, '#1F4E86', 0.3, '#3D78BC', 0.55, '#5A92D0', 0.85, '#2E63A3', 1, '#1A4373'])}
        stroke="rgba(15,35,65,0.8)" strokeWidth={0.7} />
      {[-5, -2, 1, 4].map((rx) => (
        <Line key={rx} points={[rx, -91, rx, -80]} stroke="rgba(10,25,50,0.25)" strokeWidth={0.6} />
      ))}
      {/* Bent delivery tube (LDPE) */}
      <Line points={[0, -92, 0, -102, 15, -108]} stroke="rgba(150,160,170,0.95)" strokeWidth={3}
        lineCap="round" lineJoin="round" />
      <Line points={[0, -92, 0, -102, 15, -108]} stroke="rgba(244,247,249,0.95)" strokeWidth={1.6}
        lineCap="round" lineJoin="round" />
    </Group>
  );
}

/** Glass weighing bottle with the weighed MgCl₂·6H₂O crystals. */
function SampleJar({ saltOpacity }) {
  // Deterministic crystal facets on top of the salt bed
  const crystals = [
    [-12, -44, 4], [-6, -46, 3.4], [0, -45, 4.2], [7, -46, 3.2], [12, -44, 3.6],
    [-9, -40, 3], [3, -41, 3.4], [10, -39, 2.8], [-3, -37, 3],
  ];
  const sparkles = [[-7, -43], [5, -44], [11, -40], [-1, -38]];
  return (
    <Group>
      {/* Back glass */}
      <Rect x={-20} y={-74} width={40} height={60} cornerRadius={[3, 3, 5, 5]} {...glassBodyFill(0, 40)} />
      {/* Salt bed (white crystalline, fades as it is poured) */}
      <Group opacity={saltOpacity}>
        <Rect x={-17.5} y={-44} width={35} height={27.5} cornerRadius={[0, 0, 4, 4]}
          {...vGradient(0, 27.5, [0, '#FFFFFF', 0.5, '#EEF2F5', 1, '#C9D2DA'])} />
        {crystals.map(([cx, cy, r], i) => (
          <Line key={i} closed
            points={[cx - r, cy + r * 0.4, cx - r * 0.3, cy - r * 0.6, cx + r * 0.7, cy - r * 0.3, cx + r, cy + r * 0.5]}
            fill={i % 2 ? '#F7FAFC' : '#E3E9EE'} stroke="rgba(150,165,178,0.6)" strokeWidth={0.5} />
        ))}
        {sparkles.map(([sx, sy], i) => (
          <Group key={`s${i}`} x={sx} y={sy}>
            <Line points={[-2, 0, 2, 0]} stroke="#FFFFFF" strokeWidth={0.7} />
            <Line points={[0, -2, 0, 2]} stroke="#FFFFFF" strokeWidth={0.7} />
            <Circle radius={0.8} fill="#FFFFFF" />
          </Group>
        ))}
      </Group>
      {/* Label */}
      <ReagentLabel x={-16} y={-70} w={32} h={20} title="MgCl₂·6H₂O" sub="muestra pesada"
        stripe="#5B6B7A" titleSize={5.2} />
      {/* Highlights */}
      <SpecularStreak x={-18} y={-70} h={52} w={2.8} o={0.6} />
      <SpecularStreak x={16.8} y={-68} h={48} w={1.2} o={0.35} />
      {/* Thick base + outline */}
      <Rect x={-19} y={-18} width={38} height={3} fill="rgba(140,168,186,0.35)" />
      <Rect x={-20} y={-74} width={40} height={60} cornerRadius={[3, 3, 5, 5]} {...glassStroke} />
      {/* Ground-glass rim */}
      <Rect x={-22} y={-77} width={44} height={5} cornerRadius={2}
        {...hGradient(0, 44, [0, '#8FA6B4', 0.3, '#E9F1F6', 0.55, '#FFFFFF', 0.8, '#C3D2DB', 1, '#7F96A4'])}
        stroke={PALETTE.glassEdge} strokeWidth={0.7} />
    </Group>
  );
}

/** Crumpled aluminium foil sheet standing against the bench. */
function FoilSheet() {
  const facets = [
    [[-28, -55, -8, -55, -14, -40, -28, -44], 0.16],
    [[-8, -55, 12, -55, 4, -42, -14, -40], -0.1],
    [[12, -55, 28, -55, 28, -46, 4, -42], 0.2],
    [[-28, -44, -14, -40, -18, -24, -28, -26], -0.12],
    [[-14, -40, 4, -42, 6, -26, -18, -24], 0.24],
    [[4, -42, 28, -46, 28, -28, 6, -26], -0.08],
    [[-28, -26, -18, -24, -10, -5, -28, -5], 0.1],
    [[-18, -24, 6, -26, 12, -5, -10, -5], -0.14],
    [[6, -26, 28, -28, 28, -5, 12, -5], 0.18],
  ];
  return (
    <Group>
      <Rect x={-28} y={-55} width={56} height={50} cornerRadius={1.5}
        {...hGradient(0, 56, [
          0, '#8F979E', 0.12, '#D7DDE2', 0.28, '#A9B1B8', 0.46, '#EEF1F4',
          0.62, '#B2BAC1', 0.8, '#DDE2E6', 1, '#959DA4',
        ])} />
      {facets.map(([pts, k], i) => (
        <Line key={i} points={pts} closed
          fill={k > 0 ? `rgba(255,255,255,${k})` : `rgba(40,50,60,${-k})`} />
      ))}
      {/* Crease highlights / shadows */}
      <Line points={[-28, -44, -14, -40, 4, -42, 28, -46]} stroke="rgba(255,255,255,0.75)" strokeWidth={0.8} />
      <Line points={[-28, -43, -14, -39, 4, -41, 28, -45]} stroke="rgba(60,70,80,0.35)" strokeWidth={0.6} />
      <Line points={[-28, -26, -18, -24, 6, -26, 28, -28]} stroke="rgba(255,255,255,0.7)" strokeWidth={0.8} />
      <Line points={[-28, -25, -18, -23, 6, -25, 28, -27]} stroke="rgba(60,70,80,0.3)" strokeWidth={0.6} />
      <Line points={[-14, -40, -18, -24, -10, -5]} stroke="rgba(255,255,255,0.6)" strokeWidth={0.7} />
      <Line points={[4, -42, 6, -26, 12, -5]} stroke="rgba(60,70,80,0.3)" strokeWidth={0.6} />
      {/* Edge */}
      <Rect x={-28} y={-55} width={56} height={50} cornerRadius={1.5}
        stroke="rgba(92,100,108,0.85)" strokeWidth={0.8} />
    </Group>
  );
}

/** Polyethylene stopper of the volumetric flask, lying on the bench. */
function StopperOnBench({ x, y }) {
  return (
    <Group x={x} y={y} listening={false}>
      <Ellipse x={0} y={0} {...contactShadow(11)} />
      <Line points={[-9, -1, -9, -8, -5, -10, 5, -10, 9, -8, 9, -1]} closed
        {...ldpeFill(-9, 9)} stroke="rgba(110,122,132,0.8)" strokeWidth={0.7} lineJoin="round" />
      <Line points={[9, -2, 15, -3, 15, -8, 9, -9]} closed
        {...ldpeFill(9, 15)} stroke="rgba(110,122,132,0.8)" strokeWidth={0.7} lineJoin="round" />
      <Line points={[-6, -8.5, 5, -8.5]} stroke="rgba(255,255,255,0.8)" strokeWidth={0.8} />
    </Group>
  );
}
