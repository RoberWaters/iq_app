import { useState, useEffect, useRef } from 'react';
import { Group, Line, Circle, Ellipse } from 'react-konva';
import { shade, sphereFill } from './labTheme';

/**
 * Liquid stream with projectile physics.
 *
 * The liquid leaves the spout with a small horizontal velocity and falls
 * under gravity, so the path is a true parabola from (fromX, fromY) to
 * (toX, toY):  x(t) = x0 + vx·t,  y(t) = y0 + ½·g·t².
 *
 *  - Continuity: the jet thins as it speeds up (width ∝ 1/√v).
 *  - Start: the head of the stream travels to the target before an impact
 *    appears; stop: the tail detaches and falls, instead of vanishing.
 *  - Near the end the jet breaks into drops (Rayleigh-like).
 *  - Impact: perspective-flattened ripples + ballistic splash droplets.
 *
 * Props are unchanged. All nodes stay mounted (opacity-toggled) per the
 * react-konva rules in CLAUDE.md.
 */

const G = 2200;              // px/s²
const MIN_FALL = 6;          // px — guards against a degenerate vertical span
const HEAD_TIME = 0.22;      // s for the stream head to reach the target
const TAIL_TIME = 0.30;      // s for the tail to follow after pouring stops
const SEGS = 18;
const NUM_DROPS = 6;
const NUM_RIPPLES = 3;
const NUM_SPLASH = 5;
const W0 = 3.6;              // stream width at the spout

export default function PourAnimation({ fromX, fromY, toX, toY, isPouring, color = '#C0D0DA' }) {
  // Rendered snapshot of the simulation; the mutable working copy lives in a
  // ref that is only touched from effects / the rAF loop (never in render).
  const [snap, setSnap] = useState({ head: 0, tail: 0, time: 0 });
  const frameRef = useRef(null);
  const simRef = useRef({ head: 0, tail: 0, time: 0, last: 0, pouring: false });

  useEffect(() => {
    const sim = simRef.current;
    sim.pouring = isPouring;
    if (isPouring) sim.tail = 0;

    if (frameRef.current) return;

    const frame = (ts) => {
      const s = simRef.current;
      const dt = s.last ? Math.min((ts - s.last) / 1000, 0.05) : 0.016;
      s.last = ts;
      s.time += dt;

      if (s.pouring) {
        s.head = Math.min(1, s.head + dt / HEAD_TIME);
      } else {
        s.tail = Math.min(1, s.tail + dt / TAIL_TIME);
      }

      if (!s.pouring && s.tail >= 1) {
        s.head = 0;
        s.last = 0;
        frameRef.current = null;
        setSnap({ head: 0, tail: 1, time: s.time });
        return;
      }
      setSnap({ head: s.head, tail: s.tail, time: s.time });
      frameRef.current = requestAnimationFrame(frame);
    };

    // Only start the loop if there is something to animate.
    if (isPouring || sim.head > 0) {
      sim.last = 0;
      frameRef.current = requestAnimationFrame(frame);
    }
  }, [isPouring]);

  useEffect(() => () => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const { head, tail, time } = snap;

  // ── Ballistic path ───────────────────────────────────────────────────────
  const dy = Math.max(MIN_FALL, toY - fromY);
  const T = Math.sqrt((2 * dy) / G);               // total fall time
  const vx = (toX - fromX) / T;
  const at = (u) => {                               // u ∈ [0,1] of fall time
    const t = u * T;
    return { x: fromX + vx * t, y: fromY + 0.5 * G * t * t, v: G * t };
  };
  const widthAt = (u) => (W0 / Math.sqrt(1 + u * 5)) * (u > 0.85 ? 1 - (u - 0.85) * 1.6 : 1);

  // ── Stream polygon between tail and head ─────────────────────────────────
  const u0 = tail;
  const u1 = head;
  const visible = u1 - u0 > 0.02;
  const left = [];
  const right = [];
  if (visible) {
    for (let i = 0; i <= SEGS; i++) {
      const u = u0 + ((u1 - u0) * i) / SEGS;
      const p = at(u);
      const q = at(Math.min(1, u + 0.01));
      const tx = q.x - p.x;
      const ty = q.y - p.y;
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      const wiggle = Math.sin(time * 14 + u * 9) * 0.35 * u;
      const w = Math.max(0.4, widthAt(u)) / 2;
      left.push(p.x + nx * (w + wiggle), p.y + ny * (w + wiggle));
      right.unshift(p.x - nx * (w - wiggle), p.y - ny * (w - wiggle));
    }
  }
  const streamPoints = visible ? [...left, ...right] : [fromX, fromY, fromX, fromY, fromX, fromY];

  // ── Breakup drops in the last third of the fall ──────────────────────────
  const drops = Array.from({ length: NUM_DROPS }, (_, i) => {
    const phase = (time * 1.9 + i / NUM_DROPS) % 1;
    const u = 0.62 + 0.38 * phase * phase;          // accelerate towards the target
    const p = at(Math.min(1, u));
    const inFlight = u <= head && u >= tail;
    return {
      x: p.x + Math.sin(time * 6 + i * 1.7) * 0.5,
      y: p.y,
      r: 1.5 + 0.6 * (1 - phase),
      opacity: inFlight && isPouring ? 0.7 : 0,
    };
  });

  // ── Impact (only while the stream is actually touching the surface) ──────
  const impact = head >= 0.97 ? 1 - tail : 0;
  const ripples = Array.from({ length: NUM_RIPPLES }, (_, i) => {
    const phase = (time * 1.8 + i / NUM_RIPPLES) % 1;
    const rx = 2 + phase * 11;
    return {
      rx,
      ry: rx * 0.28,
      opacity: impact * 0.4 * (1 - phase) * (1 - phase),
      sw: 0.9 * (1 - phase) + 0.3,
    };
  });

  const splashes = Array.from({ length: NUM_SPLASH }, (_, i) => {
    const cycle = 0.45;
    const phase = ((time + i * 0.09) % cycle) / cycle;
    const ti = phase * cycle;
    const dir = i % 2 === 0 ? 1 : -1;
    const vxs = dir * (12 + (i * 7) % 20);
    const vys = -(55 + (i * 13) % 35);
    return {
      x: toX + vxs * ti,
      y: toY + vys * ti + 0.5 * 800 * ti * ti,
      r: 1.1 * (1 - phase * 0.4),
      opacity: impact * 0.7 * (1 - phase),
    };
  });

  return (
    <Group listening={false}>
      {/* Tapered, accelerating jet */}
      <Line
        points={streamPoints}
        closed
        fill={color}
        stroke={shade(color, -0.4, 0.55)}
        strokeWidth={0.5}
        opacity={visible ? 0.7 : 0}
        lineJoin="round"
      />
      {/* Specular highlight along the jet */}
      <Line
        points={visible ? left : [fromX, fromY, fromX, fromY]}
        stroke="#FFFFFF"
        strokeWidth={0.9}
        opacity={visible ? 0.55 : 0}
        lineCap="round"
      />

      {/* Breakup drops */}
      {drops.map((d, i) => (
        <Circle
          key={`drop-${i}`}
          x={d.x}
          y={d.y}
          radius={d.r}
          {...sphereFill(Math.max(0.5, d.r), color)}
          opacity={d.opacity}
        />
      ))}

      {/* Perspective ripples spreading over the surface */}
      {ripples.map((r, i) => (
        <Ellipse
          key={`ripple-${i}`}
          x={toX}
          y={toY + 1}
          radiusX={r.rx}
          radiusY={r.ry}
          stroke={shade(color, -0.25)}
          strokeWidth={r.sw}
          opacity={r.opacity}
        />
      ))}

      {/* Ballistic splash droplets */}
      {splashes.map((s, i) => (
        <Circle
          key={`splash-${i}`}
          x={s.x}
          y={s.y}
          radius={s.r}
          {...sphereFill(Math.max(0.5, s.r), color)}
          opacity={s.opacity}
        />
      ))}
    </Group>
  );
}
