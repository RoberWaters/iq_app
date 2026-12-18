import { useEffect, useRef, useCallback, useMemo } from 'react';
import { Group, Line } from 'react-konva';
import Konva from 'konva';
import { liquidBodyFill, liquidDepthFill, shade } from './labTheme';

/**
 * Liquid fill polygon for the Erlenmeyer flask.
 *
 * When `isStirring` is true the top surface animates with a vortex + wave.
 * When stirring stops the wave dampens gradually (~1.5 s) instead of
 * snapping to flat — simulating a liquid settling.
 *
 * react-konva rules:
 *   - Always rendered, opacity-toggled
 *   - Konva.Animation destroyed on cleanup
 */

const TOP_STEPS = 20;
const SIDE_STEPS = 8;
const SURFACE_LEN = (TOP_STEPS + 1) * 2; // the first TOP_STEPS+1 (x, y) pairs are the surface
const RAMP_UP_SPEED = 2.5;   // intensity 0→1 in ~0.4 s
const DECAY_SPEED = 1.2;     // intensity 1→0 in ~1.5 s (exponential)
const SLOSH_DAMPING = 2.4;   // 1/s — surface settles in ~1.5 s after a level change
const SLOSH_OMEGA = 11;      // rad/s — fundamental sloshing frequency
const SLOSH_MAX = 4.5;       // px — cap on the sloshing amplitude

export default function LiquidFill({
  x, y, bodyWidth, bodyHeight, neckWidth, neckHeight,
  fillLevel, color, isStirring = false, stirSpeed = 3,
}) {
  const lineRef = useRef(null);
  const surfaceRef = useRef(null);
  const depthRef = useRef(null);
  const surfaceHiRef = useRef(null);
  const animRef = useRef(null);
  const angleRef = useRef(0);
  const intensityRef = useRef(0); // 0 = calm, 1 = full stirring

  const halfBody = bodyWidth / 2;
  const halfNeck = neckWidth / 2;
  const totalHeight = neckHeight + bodyHeight;
  // fillLevel is interpreted as fraction of BODY capacity (the neck does not hold
  // liquid in normal use). This keeps the surface aligned with the body graduations.
  const liquidTop = neckHeight + bodyHeight * (1 - fillLevel);

  const getWidthAtY = useCallback((yPos) => {
    if (yPos <= neckHeight) return halfNeck;
    const bodyProgress = (yPos - neckHeight) / bodyHeight;
    return halfNeck + (halfBody - halfNeck) * bodyProgress;
  }, [neckHeight, bodyHeight, halfNeck, halfBody]);

  const topWidth = getWidthAtY(liquidTop);
  const bottomY = y + totalHeight;

  const buildPoints = useCallback((waveOffsets) => {
    const points = [];
    for (let i = 0; i <= TOP_STEPS; i++) {
      const t = i / TOP_STEPS;
      const px = (x - topWidth + 3) + t * (topWidth * 2 - 6);
      const waveDy = waveOffsets ? waveOffsets[i] : 0;
      points.push(px, y + liquidTop + waveDy);
    }
    for (let i = 0; i <= SIDE_STEPS; i++) {
      const t = i / SIDE_STEPS;
      const currentY = liquidTop + (totalHeight - liquidTop) * t;
      const w = getWidthAtY(currentY);
      points.push(x + w - 2, y + currentY);
    }
    points.push(x + halfBody - 2, bottomY - 2);
    points.push(x - halfBody + 2, bottomY - 2);
    for (let i = SIDE_STEPS; i >= 0; i--) {
      const t = i / SIDE_STEPS;
      const currentY = liquidTop + (totalHeight - liquidTop) * t;
      const w = getWidthAtY(currentY);
      points.push(x - w + 2, y + currentY);
    }
    return points;
  }, [x, y, topWidth, liquidTop, totalHeight, halfBody, bottomY, getWidthAtY]);

  // Latest values for the animation loop (avoids re-creating the animation).
  const paramsRef = useRef({ isStirring, stirSpeed, buildPoints });
  const sloshRef = useRef(0);        // current sloshing amplitude (px)
  const sloshPhaseRef = useRef(0);   // oscillation phase (rad)
  const prevFillRef = useRef(fillLevel);

  const ensureRunning = useCallback(() => {
    if (animRef.current) return;
    const node = lineRef.current;
    const layer = node && node.getLayer();
    if (!node || !layer) return;

    const anim = new Konva.Animation((frame) => {
      const { isStirring: stirring, stirSpeed: speed, buildPoints: build } = paramsRef.current;
      const dt = Math.min(frame.timeDiff / 1000, 0.05);

      // Stirring intensity: ramp up while stirring, decay exponentially after.
      if (stirring) {
        intensityRef.current = Math.min(1, intensityRef.current + dt * RAMP_UP_SPEED);
      } else {
        intensityRef.current *= Math.exp(-DECAY_SPEED * dt);
        if (intensityRef.current < 0.005) intensityRef.current = 0;
      }
      const intensity = intensityRef.current;

      // Sloshing from level changes: damped standing wave.
      sloshRef.current *= Math.exp(-SLOSH_DAMPING * dt);
      if (sloshRef.current < 0.05) sloshRef.current = 0;
      sloshPhaseRef.current += SLOSH_OMEGA * dt;
      const slosh = sloshRef.current;

      const n = lineRef.current;
      const s = surfaceRef.current;
      if (intensity < 0.001 && slosh === 0) {
        // Fully calm — snap to flat and stop the loop.
        const flat = build(null);
        if (n) n.points(flat);
        if (depthRef.current) depthRef.current.points(flat);
        if (s) s.points(flat.slice(0, SURFACE_LEN));
        if (surfaceHiRef.current) surfaceHiRef.current.points(flat.slice(0, SURFACE_LEN));
        anim.stop();
        animRef.current = null;
        return;
      }

      angleRef.current += speed * Math.PI * 0.8 * dt * intensity;
      const angle = angleRef.current;
      const sPhase = sloshPhaseRef.current;

      const waveOffsets = [];
      for (let i = 0; i <= TOP_STEPS; i++) {
        const t = i / TOP_STEPS;
        const centerDist = Math.abs(t - 0.5) * 2;
        const vortexDip = (1 - centerDist * centerDist) * (5 + speed * 1.5) * intensity;
        const wobble = Math.sin(angle * 2 + t * Math.PI * 4) * (1.5 + speed * 0.3) * intensity;
        // Fundamental sloshing mode (antisymmetric, cos(πt)) + a weaker 2nd mode.
        const sloshWave =
          slosh * (Math.cos(Math.PI * t) * Math.sin(sPhase)
            + 0.35 * Math.cos(2 * Math.PI * t) * Math.sin(sPhase * 1.9 + 0.8));
        waveOffsets.push(vortexDip + wobble * (1 - centerDist * 0.5) + sloshWave);
      }

      const pts = build(waveOffsets);
      if (n) n.points(pts);
      if (depthRef.current) depthRef.current.points(pts);
      if (s) s.points(pts.slice(0, SURFACE_LEN));
      if (surfaceHiRef.current) surfaceHiRef.current.points(pts.slice(0, SURFACE_LEN));
    }, layer);

    animRef.current = anim;
    anim.start();
  }, []);

  // Keep the loop's view of the props current; wake it if stirring starts.
  useEffect(() => {
    paramsRef.current = { isStirring, stirSpeed, buildPoints };
    if (isStirring || intensityRef.current > 0.001 || sloshRef.current > 0) {
      ensureRunning();
    }
  }, [isStirring, stirSpeed, buildPoints, ensureRunning]);

  // A change in liquid level (pouring in/out) excites the surface.
  useEffect(() => {
    const delta = Math.abs(fillLevel - prevFillRef.current);
    prevFillRef.current = fillLevel;
    if (delta < 0.002) return;
    sloshRef.current = Math.min(SLOSH_MAX, sloshRef.current + 1.2 + delta * 40);
    ensureRunning();
  }, [fillLevel, ensureRunning]);

  // Tear the animation down on unmount.
  useEffect(() => () => {
    if (animRef.current) {
      animRef.current.stop();
      animRef.current = null;
    }
  }, []);

  // Stable static points reference — only changes when geometry changes, not on color/render churn.
  // Without this, every parent re-render produces a new array, react-konva reapplies it,
  // and the imperative wave gets snapped back to flat → flicker.
  const staticPoints = useMemo(() => buildPoints(null), [buildPoints]);

  const staticSurface = useMemo(() => staticPoints.slice(0, SURFACE_LEN), [staticPoints]);

  const visible = fillLevel > 0 ? 1 : 0;
  const bodyFill = useMemo(
    () => liquidBodyFill(color, x - halfBody, x + halfBody, 0.8),
    [color, x, halfBody],
  );
  const depthFill = useMemo(
    () => liquidDepthFill(y + liquidTop, bottomY, color),
    [y, liquidTop, bottomY, color],
  );

  return (
    <Group listening={false}>
      <Line
        ref={lineRef}
        points={staticPoints}
        {...bodyFill}
        opacity={visible}
        closed
      />
      {/* Depth: darker towards the bottom of the column */}
      <Line
        ref={depthRef}
        points={staticPoints}
        {...depthFill}
        opacity={visible}
        closed
      />
      {/* Meniscus: the surface seen edge-on is a darker band (it is what makes
          colourless liquids such as saline, water or KOH readable), with a
          bright reflection just under it. Both follow the waves imperatively. */}
      <Line
        ref={surfaceRef}
        points={staticSurface}
        stroke={shade(color, -0.42, 0.9)}
        strokeWidth={1.6}
        opacity={visible * 0.7}
        lineCap="round"
        lineJoin="round"
      />
      <Line
        ref={surfaceHiRef}
        points={staticSurface}
        y={1.8}
        stroke="white"
        strokeWidth={1}
        opacity={visible * 0.55}
        lineCap="round"
        lineJoin="round"
      />
    </Group>
  );
}
