import { useState, useEffect, useRef, useCallback } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Ellipse, Text } from 'react-konva';
import Erlenmeyer from './Erlenmeyer';
import PrecipitateEffect from './PrecipitateEffect';
import FoilCover from './FoilCover';
import PourAnimation from './PourAnimation';
import DropAnimation from './DropAnimation';
import GraduatedCylinder from './GraduatedCylinder';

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

  // Flask: neck mouth at (flaskX, flaskY); body bottom at flaskY + 160
  const flaskX = Math.round(width * 0.62);  // ≈ 310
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

  return (
    <Stage width={width} height={height}>
      <Layer>

        {/* ── Bench surface ─────────────────────────────────────────────── */}
        <Rect
          x={0} y={benchY} width={width} height={20}
          fill="#E2E8F0" cornerRadius={[4, 4, 0, 0]}
        />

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

        {/* ── Beaker 250 mL ── */}
        <Group opacity={containerShape === 'beaker' ? 1 : 0} listening={false}>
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
              fill={containerColor}
              opacity={0.85}
            />
          </Group>
          {/* Meniscus */}
          <Line
            points={[flaskX - 46, benchY - 2 - beakerLiquidH, flaskX + 46, benchY - 2 - beakerLiquidH]}
            stroke="#8EAAB8" strokeWidth={0.8}
            opacity={displayFill > 0.02 ? 0.5 : 0}
          />
          {/* Glass body */}
          <Line
            points={[
              flaskX - 48, beakerTopY,
              flaskX + 48, beakerTopY,
              flaskX + 52, benchY - 4,
              flaskX + 48, benchY,
              flaskX - 48, benchY,
              flaskX - 52, benchY - 4,
            ]}
            closed
            fill="rgba(232,244,253,0.30)"
            stroke="#94A3B8"
            strokeWidth={1.5}
          />
          {/* Rim + pour spout notch */}
          <Line points={[flaskX - 48, beakerTopY, flaskX + 48, beakerTopY]} stroke="#94A3B8" strokeWidth={2.2} lineCap="round" />
          <Line points={[flaskX - 48, beakerTopY, flaskX - 57, beakerTopY - 8, flaskX - 38, beakerTopY]} closed stroke="#94A3B8" strokeWidth={1.2} fill="rgba(208,216,224,0.55)" />
          {/* Graduations */}
          <Line points={[flaskX + 30, beakerTopY + 24, flaskX + 42, beakerTopY + 24]} stroke="#5A6F82" strokeWidth={1} opacity={0.55} />
          <Line points={[flaskX + 32, beakerTopY + 46, flaskX + 44, beakerTopY + 46]} stroke="#5A6F82" strokeWidth={1} opacity={0.55} />
          <Line points={[flaskX + 34, beakerTopY + 68, flaskX + 46, beakerTopY + 68]} stroke="#5A6F82" strokeWidth={1} opacity={0.55} />
          <Text x={flaskX + 8} y={beakerTopY + 18} text="200" fontSize={7.5} fill="#5A6F82" fontFamily="IBM Plex Mono" opacity={0.7} />
          <Text x={flaskX + 10} y={beakerTopY + 40} text="150" fontSize={7.5} fill="#5A6F82" fontFamily="IBM Plex Mono" opacity={0.7} />
          <Text x={flaskX + 12} y={beakerTopY + 62} text="100" fontSize={7.5} fill="#5A6F82" fontFamily="IBM Plex Mono" opacity={0.7} />
          {/* Glass highlight */}
          <Rect x={flaskX - 44} y={beakerTopY + 8} width={4} height={92} fill="white" opacity={0.25} cornerRadius={2} />
        </Group>

        {/* ── Volumetric flask 250 mL ── */}
        <Group opacity={containerShape === 'volumetric' ? 1 : 0} listening={false}>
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
              fill={containerColor}
              opacity={0.85}
            />
          </Group>
          {/* Glass outline (smooth pear silhouette) */}
          <Line
            points={[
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
            ]}
            closed
            tension={0.28}
            fill="rgba(232,244,253,0.30)"
            stroke="#94A3B8"
            strokeWidth={1.5}
          />
          {/* Mouth rim */}
          <Line points={[flaskX - 11, flaskY + 2, flaskX + 11, flaskY + 2]} stroke="#94A3B8" strokeWidth={2.2} lineCap="round" />
          {/* Aforo mark (calibration line on the neck) */}
          <Line points={[flaskX - 11, flaskY + 28, flaskX + 11, flaskY + 28]} stroke="#1D4ED8" strokeWidth={1.5} />
          <Text x={flaskX + 14} y={flaskY + 23} text="250 mL" fontSize={8} fill="#1D4ED8" fontFamily="IBM Plex Mono" opacity={0.85} />
          {/* Glass highlight on bulb */}
          <Rect x={flaskX - 36} y={flaskY + 110} width={5} height={38} fill="white" opacity={0.25} cornerRadius={2.5} />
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

        {/* ── Blue glow ring on Erlenmeyer while vessel is dragged near it ── */}
        {/* Always rendered, opacity-toggled */}
        <Circle
          x={flaskX}
          y={flaskCY}
          radius={85}
          fill="#3B82F6"
          opacity={glowOnTarget ? 0.12 : 0}
          listening={false}
        />

        {/* ── Source volumetric flask (two-stage pipette steps: P6 step 5) ──
            The aforada solution the pipette extracts the sample from. Always
            rendered, opacity-toggled; its level drops during aspiration. */}
        <Circle
          x={srcX}
          y={srcMouthY + 90}
          radius={75}
          fill="#3B82F6"
          opacity={glowOnSource ? 0.12 : 0}
          listening={false}
        />
        <Group
          opacity={practiceId === 6 && currentStepIndex === 4 ? 1 : 0}
          listening={false}
        >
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
              fill="#D9EAF5" opacity={0.85}
            />
            {/* Neck liquid */}
            <Rect x={srcX - 6} y={srcMouthY + 2} width={12} height={58}
              fill="#D9EAF5" opacity={0.85} />
          </Group>
          {/* Neck glass */}
          <Rect x={srcX - 8} y={srcMouthY} width={16} height={60}
            fill="rgba(232,244,253,0.30)" stroke="#94A3B8" strokeWidth={1.4} />
          {/* Bulb glass (pear silhouette) */}
          <Line
            points={[
              srcX - 8, srcMouthY + 58,
              srcX + 8, srcMouthY + 58,
              srcX + 34, benchY - 28,
              srcX + 28, benchY,
              srcX - 28, benchY,
              srcX - 34, benchY - 28,
            ]}
            closed tension={0.32}
            fill="rgba(232,244,253,0.20)" stroke="#94A3B8" strokeWidth={1.5}
          />
          {/* Mouth rim */}
          <Line points={[srcX - 8, srcMouthY, srcX + 8, srcMouthY]}
            stroke="#94A3B8" strokeWidth={2.2} lineCap="round" />
          {/* Aforo mark — the meniscus starts exactly on it (solución aforada) */}
          <Line points={[srcX - 8, benchY - 150 * srcFillStart, srcX + 8, benchY - 150 * srcFillStart]}
            stroke="#1D4ED8" strokeWidth={1.4} />
          {/* Glass highlight */}
          <Rect x={srcX - 26} y={benchY - 52} width={4} height={34}
            fill="white" opacity={0.25} cornerRadius={2} />
          {/* Caption */}
          <Text x={srcX - 55} y={benchY + 5} text="Matraz aforado 250 mL"
            fontSize={9} fill="#64748B" fontFamily="IBM Plex Sans"
            width={110} align="center" />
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
            {/* Single step: K₂CrO₄ dropper */}
            <Group opacity={practiceId === 3 ? 1 : 0} listening={practiceId === 3}>
              {/* Dropper bottle — K₂CrO₄ indicator (yellow) */}
              <Rect x={-11} y={-88} width={22} height={54}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[2, 2, 4, 4]} />
              {/* Yellow liquid — K₂CrO₄ */}
              <Rect x={-9} y={-62} width={18} height={28}
                fill="#FFD700" opacity={liquidAlpha + 0.15}
                cornerRadius={[0, 0, 3, 3]} />
              {/* Glass highlight */}
              <Rect x={-9} y={-85} width={2} height={50}
                fill="white" opacity={0.22} cornerRadius={1} />
              {/* Label */}
              <Rect x={-9} y={-75} width={18} height={14}
                fill="#FEF08A" opacity={0.85} />
              <Text x={-9} y={-73} text="K₂CrO₄" fontSize={6}
                fill="#78350F" fontFamily="IBM Plex Mono" width={18} align="center" />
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
              {/* Transparent hit area */}
              <Rect x={-14} y={-95} width={28} height={95}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ─── P4 Vessels (Volhard) ─────────────────────────────────── */}

            {/* ── P4 Step 0: Graduated cylinder — water 10 mL ────────── */}
            <Group opacity={practiceId === 4 && currentStepIndex === 0 ? 1 : 0} listening={practiceId === 4 && currentStepIndex === 0}>
              <GraduatedCylinder
                x={0} y={-200}
                capacity={10} currentVolume={10}
                tubeWidth={28} tubeHeight={190} baseWidth={42}
                showGraduations={true}
                isFlowing={false}
              />
            </Group>

            {/* ── P4 Step 1: Small reagent bottle — HNO₃ 1:1 ────────── */}
            <Group opacity={practiceId === 4 && currentStepIndex === 1 ? 1 : 0} listening={practiceId === 4 && currentStepIndex === 1}>
              {/* Body */}
              <Rect x={-14} y={-88} width={28} height={58}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[2, 2, 4, 4]} />
              {/* Liquid (colorless acid) */}
              <Rect x={-12} y={-63} width={24} height={34}
                fill="#F4F6EC" opacity={liquidAlpha}
                cornerRadius={[0, 0, 3, 3]} />
              {/* Glass highlights */}
              <Rect x={-11} y={-86} width={2.5} height={54}
                fill="white" opacity={0.22} cornerRadius={1} />
              {/* Label stripe (red — corrosive reagent) */}
              <Rect x={-12} y={-76} width={24} height={15}
                fill="#FEE2E2" opacity={0.7} />
              <Text x={-11} y={-74} text="HNO₃" fontSize={7}
                fill="#DC2626" fontFamily="IBM Plex Mono" width={22} align="center" />
              {/* Neck */}
              <Rect x={-5} y={-32} width={10} height={21}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
              {/* Metal cap */}
              <Rect x={-7} y={-33} width={14} height={8}
                fill="#A0A8B0" stroke="#808890" strokeWidth={1}
                cornerRadius={2} />
            </Group>

            {/* ── P4 Step 2: Beaker — AgNO₃ 0.10 M, 50 mL ──────────── */}
            <Group opacity={practiceId === 4 && currentStepIndex === 2 ? 1 : 0} listening={practiceId === 4 && currentStepIndex === 2}>
              {/* Beaker body — slight trapezoid shape */}
              <Line
                points={[-22, -110, 24, -110, 28, 0, -26, 0]}
                closed fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
              />
              {/* Liquid (colorless AgNO₃, ~70% full) */}
              <Line
                points={[-20, -74, 22, -74, 26, -2, -24, -2]}
                closed fill="#F0F0F0" opacity={liquidAlpha}
              />
              {/* Glass highlight */}
              <Rect x={-20} y={-106} width={3} height={98}
                fill="white" opacity={0.18} cornerRadius={1} />
              {/* Label on beaker */}
              <Rect x={-18} y={-95} width={38} height={16}
                fill="#EFF6FF" opacity={0.8} />
              <Text x={-18} y={-93} text="AgNO₃" fontSize={8}
                fill="#1D4ED8" fontFamily="IBM Plex Mono" width={38} align="center" />
              {/* Beaker rim */}
              <Line
                points={[-22, -110, 24, -110]}
                stroke="#8BA8B8" strokeWidth={2.5} lineCap="round"
              />
              {/* Pour lip notch */}
              <Line
                points={[-22, -110, -31, -120, -11, -110]}
                closed stroke="#8BA8B8" strokeWidth={1.5} fill="#D0D8E0"
              />
            </Group>

            {/* ── P4 Step 3: Aluminum foil sheet (DRAGGABLE) ─────────── */}
            <Group
              opacity={practiceId === 4 && currentStepIndex === 3 && !foilCovered && !(isAnimating && isCoverAction) ? 1 : 0}
              listening={practiceId === 4 && currentStepIndex === 3 && !foilCovered && !isAnimating}
            >
              {/* Foil sheet — crinkled silver rectangle */}
              <Rect x={-28} y={-55} width={56} height={50}
                fill="#C8C8C8" stroke="#A0A0A0" strokeWidth={1.2}
                cornerRadius={3} />
              {/* Foil crinkle highlights */}
              <Line
                points={[-22, -48, -16, -38, -8, -50, 0, -35, 8, -48, 16, -38, 22, -48]}
                stroke="#D8D8D8" strokeWidth={1} opacity={0.7}
              />
              <Line
                points={[-20, -28, -12, -20, -4, -30, 4, -18, 12, -28, 20, -20]}
                stroke="#B0B0B0" strokeWidth={0.8} opacity={0.5}
              />
              {/* Foil sheen */}
              <Rect x={-22} y={-52} width={14} height={42}
                fill="white" opacity={0.15} cornerRadius={1} />
              {/* Label */}
              <Text x={-26} y={-16} text="Aluminio" fontSize={7.5}
                fill="#64748B" fontFamily="IBM Plex Mono" width={52} align="center" />
              {/* Hit area */}
              <Rect x={-32} y={-60} width={64} height={65}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P4 Step 4: Small reagent bottle — nitrobenzene ─────── */}
            <Group opacity={practiceId === 4 && currentStepIndex === 4 ? 1 : 0} listening={practiceId === 4 && currentStepIndex === 4}>
              {/* Body */}
              <Rect x={-14} y={-88} width={28} height={58}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[2, 2, 4, 4]} />
              {/* Liquid (slight yellow — nitrobenzene) */}
              <Rect x={-12} y={-63} width={24} height={34}
                fill="#F8F8C0" opacity={liquidAlpha + 0.05}
                cornerRadius={[0, 0, 3, 3]} />
              {/* Glass highlights */}
              <Rect x={-11} y={-86} width={2.5} height={54}
                fill="white" opacity={0.22} cornerRadius={1} />
              {/* Label stripe (yellow — organic reagent) */}
              <Rect x={-12} y={-76} width={24} height={15}
                fill="#FEF08A" opacity={0.75} />
              <Text x={-12} y={-74} text="NPhNO₂" fontSize={6.5}
                fill="#78350F" fontFamily="IBM Plex Mono" width={24} align="center" />
              {/* Neck */}
              <Rect x={-5} y={-32} width={10} height={21}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
              {/* Metal cap */}
              <Rect x={-7} y={-33} width={14} height={8}
                fill="#A0A8B0" stroke="#808890" strokeWidth={1}
                cornerRadius={2} />
            </Group>

            {/* ── P4 Step 5: Dropper bottle — alumbre férrico (DRAGGABLE) */}
            <Group
              opacity={practiceId === 4 && currentStepIndex === 5 ? 1 : 0}
              listening={practiceId === 4 && currentStepIndex === 5}
            >
              {/* Bottle body (amber/cream glass) */}
              <Rect x={-11} y={-88} width={22} height={54}
                fill="#FEF3C7" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[2, 2, 4, 4]} />
              {/* Amber liquid — ferric alum solution */}
              <Rect x={-9} y={-62} width={18} height={28}
                fill="#D4900A" opacity={liquidAlpha + 0.1}
                cornerRadius={[0, 0, 3, 3]} />
              {/* Glass highlight */}
              <Rect x={-9} y={-85} width={2} height={50}
                fill="white" opacity={0.22} cornerRadius={1} />
              {/* Label */}
              <Rect x={-9} y={-75} width={18} height={14}
                fill="#FDE68A" opacity={0.85} />
              <Text x={-9} y={-74} text="Fe³⁺" fontSize={8}
                fill="#92400E" fontFamily="IBM Plex Mono" width={18} align="center" />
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
              {/* Transparent hit area — ensures clicks register anywhere on bottle */}
              <Rect x={-14} y={-95} width={28} height={95}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ─── P6 Vessels (Pureza de MgCl₂·6H₂O) ───────────────────── */}

            {/* ── P6 Step 0: Sample jar with weighed white salt ────────── */}
            <Group opacity={practiceId === 6 && currentStepIndex === 0 ? 1 : 0} listening={practiceId === 6 && currentStepIndex === 0}>
              {/* Glass jar body (open mouth) */}
              <Rect x={-20} y={-74} width={40} height={60}
                fill="#EDF4FA" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[3, 3, 5, 5]} />
              {/* White crystalline powder */}
              <Rect x={-17} y={-44} width={34} height={27}
                fill="#FFFFFF" opacity={0.95 * (liquidAlpha / 0.62)}
                cornerRadius={[0, 0, 4, 4]} />
              {/* Crystal sparkle dots */}
              <Circle x={-8} y={-32} radius={1.5} fill="#DCE4EC" opacity={0.9} />
              <Circle x={2} y={-27} radius={1.2} fill="#DCE4EC" opacity={0.9} />
              <Circle x={9} y={-35} radius={1.4} fill="#DCE4EC" opacity={0.9} />
              <Circle x={-3} y={-38} radius={1.1} fill="#DCE4EC" opacity={0.9} />
              {/* Jar rim */}
              <Rect x={-22} y={-77} width={44} height={5}
                fill="#D5DEE8" stroke="#8BA8B8" strokeWidth={1} cornerRadius={2} />
              {/* Label */}
              <Rect x={-16} y={-68} width={32} height={16}
                fill="#EFF6FF" opacity={0.9} />
              <Text x={-16} y={-65} text="MgCl₂" fontSize={7.5}
                fill="#1D4ED8" fontFamily="IBM Plex Mono" width={32} align="center" />
              {/* Glass highlight */}
              <Rect x={-16} y={-70} width={3} height={52}
                fill="white" opacity={0.25} cornerRadius={1.5} />
              {/* Hit area */}
              <Rect x={-24} y={-82} width={48} height={82}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 2: Beaker with dissolved MgCl₂ solution ──────── */}
            <Group opacity={practiceId === 6 && currentStepIndex === 2 ? 1 : 0} listening={practiceId === 6 && currentStepIndex === 2}>
              {/* Beaker body — slight trapezoid */}
              <Line
                points={[-22, -110, 24, -110, 28, 0, -26, 0]}
                closed fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
              />
              {/* Colorless solution (~60% full) */}
              <Line
                points={[-20, -68, 22, -68, 26, -2, -24, -2]}
                closed fill="#DAE8F4" opacity={liquidAlpha + 0.1}
              />
              {/* Glass highlight */}
              <Rect x={-20} y={-106} width={3} height={98}
                fill="white" opacity={0.18} cornerRadius={1} />
              {/* Label */}
              <Rect x={-18} y={-98} width={40} height={16}
                fill="#EFF6FF" opacity={0.85} />
              <Text x={-18} y={-95} text="MgCl₂(ac)" fontSize={7}
                fill="#1D4ED8" fontFamily="IBM Plex Mono" width={40} align="center" />
              {/* Rim */}
              <Line points={[-22, -110, 24, -110]} stroke="#8BA8B8" strokeWidth={2.5} lineCap="round" />
              {/* Pour lip notch */}
              <Line points={[-22, -110, -31, -120, -11, -110]}
                closed stroke="#8BA8B8" strokeWidth={1.5} fill="#D0D8E0" />
              {/* Hit area */}
              <Rect x={-30} y={-122} width={62} height={122}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 3: Wash bottle (pizeta) — fill to the mark ───── */}
            <Group opacity={practiceId === 6 && currentStepIndex === 3 ? 1 : 0} listening={practiceId === 6 && currentStepIndex === 3}>
              {/* Squeeze bottle body (translucent plastic) */}
              <Rect x={-17} y={-80} width={34} height={72}
                fill="#F0F6FA" stroke="#94A3B8" strokeWidth={1.2}
                cornerRadius={8} />
              {/* Water inside */}
              <Rect x={-14} y={-58} width={28} height={47}
                fill="#C8E4F4" opacity={0.7} cornerRadius={6} />
              {/* Label */}
              <Rect x={-14} y={-70} width={28} height={14}
                fill="#FFFFFF" opacity={0.85} />
              <Text x={-14} y={-67} text="H₂O d." fontSize={7}
                fill="#1D4ED8" fontFamily="IBM Plex Mono" width={28} align="center" />
              {/* Screw cap */}
              <Rect x={-8} y={-92} width={16} height={13}
                fill="#2563EB" stroke="#1E40AF" strokeWidth={1} cornerRadius={2} />
              {/* Bent dispensing tube */}
              <Line points={[0, -92, 0, -102, 15, -108]}
                stroke="#94A3B8" strokeWidth={2.5} lineCap="round" />
              {/* Plastic highlight */}
              <Rect x={-13} y={-76} width={3} height={62}
                fill="white" opacity={0.35} cornerRadius={1.5} />
              {/* Hit area */}
              <Rect x={-21} y={-112} width={42} height={112}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 4: Volumetric pipette 25 mL (two-stage sample
                transfer: aspirates from the source flask, drains into the
                Erlenmeyer) ─────────────────────────────────────────────── */}
            <Group opacity={practiceId === 6 && currentStepIndex === 4 ? 1 : 0} listening={practiceId === 6 && currentStepIndex === 4}>
              {/* Upper stem */}
              <Rect x={-3} y={-200} width={6} height={60}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
              {/* Central bulb */}
              <Ellipse x={0} y={-116} radiusX={13} radiusY={26}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.2} />
              {/* Lower stem */}
              <Rect x={-3} y={-92} width={6} height={80}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
              {/* Tapered tip */}
              <Line points={[-3, -12, 0, 0, 3, -12]}
                closed fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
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
                  fill="#BBD9F0" opacity={liquidAlpha + 0.2} />
                <Ellipse x={0} y={-116} radiusX={10.5} radiusY={23.5}
                  fill="#BBD9F0" opacity={liquidAlpha + 0.2} />
                <Rect x={-1.5} y={-92} width={3} height={86}
                  fill="#BBD9F0" opacity={liquidAlpha + 0.2} />
              </Group>
              {/* Aforo ring */}
              <Line points={[-6, -186, 6, -186]} stroke="#DC2626" strokeWidth={1.4} />
              {/* Capacity text */}
              <Text x={-16} y={-140} text="25" fontSize={8}
                fill="#475569" fontFamily="IBM Plex Mono" width={32} align="center" />
              {/* Hit area */}
              <Rect x={-16} y={-205} width={32} height={205}
                fill="rgba(0,0,0,0.001)" />
            </Group>

            {/* ── P6 Step 6: Dropper bottle — NET indicator ────────────── */}
            <Group opacity={practiceId === 6 && currentStepIndex === 6 ? 1 : 0} listening={practiceId === 6 && currentStepIndex === 6}>
              {/* Dropper bottle body */}
              <Rect x={-11} y={-88} width={22} height={54}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1.5}
                cornerRadius={[2, 2, 4, 4]} />
              {/* Dark blue-violet liquid — NET */}
              <Rect x={-9} y={-62} width={18} height={28}
                fill="#1A1A5E" opacity={liquidAlpha + 0.2}
                cornerRadius={[0, 0, 3, 3]} />
              {/* Glass highlight */}
              <Rect x={-9} y={-85} width={2} height={50}
                fill="white" opacity={0.22} cornerRadius={1} />
              {/* Label */}
              <Rect x={-9} y={-75} width={18} height={14}
                fill="#E0E7FF" opacity={0.9} />
              <Text x={-9} y={-72} text="NET" fontSize={7}
                fill="#3730A3" fontFamily="IBM Plex Mono" width={18} align="center" />
              {/* Neck */}
              <Rect x={-4} y={-36} width={8} height={22}
                fill="#E8F4FD" stroke="#8BA8B8" strokeWidth={1} />
              {/* Rubber dropper bulb */}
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

        {/* ── Flask content label (below flask) ─────────────────────────── */}
        <Text
          x={flaskX - 85}
          y={benchY - 30}
          text={label}
          fontSize={11}
          fill="#64748B"
          fontFamily="IBM Plex Sans"
          width={170}
          align="center"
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
          opacity={completed ? 0 : 1}
        />

        {/* ── Reagent label for the current step ────────────────────────── */}
        <Text
          x={12}
          y={33}
          text={stepCfg.label || ''}
          fontSize={10.5}
          fill="#475569"
          fontFamily="IBM Plex Sans"
          width={210}
          opacity={completed ? 0 : 1}
        />

        {/* ── Drag / click hint text (always rendered, opacity-toggled) ──── */}
        <Text
          x={12}
          y={54}
          text={isDropStep ? 'Haz clic sobre el frasco para agregar gotas →' : hint}
          fontSize={10.5}
          fill="#3B82F6"
          fontFamily="IBM Plex Sans"
          width={220}
          opacity={!isAnimating && !isDropping && !completed && (!!hint || isDropStep) ? 0.85 : 0}
        />

        {/* ── "Cubriendo con aluminio..." — cover step animation hint ───── */}
        <Text
          x={flaskX - 85}
          y={flaskY - 55}
          text="Envolviendo con aluminio..."
          fontSize={10.5}
          fill="#F59E0B"
          fontFamily="IBM Plex Sans"
          width={170}
          align="center"
          opacity={isAnimating && isCoverAction ? 0.9 : 0}
        />

        {/* ── "Listo para titular" indicator (all steps done) ───────────── */}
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
