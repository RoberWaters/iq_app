import { useRef, useEffect } from 'react';
import { Group, Circle, Ellipse } from 'react-konva';
import Konva from 'konva';
import { sphereFill, shade } from './labTheme';

/**
 * Single falling drop with real kinematics.
 *
 *  1. Detach  – the drop forms at the tip (swells from a small bead).
 *  2. Fall    – constant gravity: y = y0 + ½·g·t². It accelerates and is
 *               stretched along its velocity (teardrop), slightly narrower.
 *  3. Impact  – an elliptical ripple expands across the surface and a few
 *               droplets are thrown up in short ballistic arcs.
 *
 * react-konva rules: every node is always rendered (opacity toggled), the
 * Konva.Animation is stopped/destroyed on cleanup, no setState in the loop.
 */

const GRAVITY = 2600;        // px/s² (scaled so a ~200 px fall is ~0.4 s)
const SWELL_TIME = 0.08;     // s the bead takes to form at the tip
const RIPPLE_TIME = 0.55;    // s
const SPLASH_TIME = 0.42;    // s
const SPLASH_COUNT = 4;
const SPLASH_G = 900;        // px/s² for the little droplets

const splashSeeds = [
  { vx: -26, vy: -70 },
  { vx: -10, vy: -92 },
  { vx: 12, vy: -84 },
  { vx: 28, vy: -62 },
];

export default function DropAnimation({
  x, startY, endY, isDropping, color = '#F0F0F0',
  // Optional counter: every change plays one drop (burette "Gota" clicks).
  trigger = 0,
}) {
  const dropRef = useRef(null);
  const rippleRef = useRef(null);
  const splashRefs = useRef([]);
  const animRef = useRef(null);
  // Geometry is read through a ref so a moving target (the liquid level rising
  // as titrant is added) never restarts or cancels a drop already in flight.
  const geomRef = useRef({ x, startY, endY });
  useEffect(() => {
    geomRef.current = { x, startY, endY };
  }, [x, startY, endY]);
  const lastTriggerRef = useRef(trigger);

  useEffect(() => {
    const drop = dropRef.current;
    const ripple = rippleRef.current;
    if (!drop || !ripple) return undefined;

    const triggered = trigger !== lastTriggerRef.current;
    lastTriggerRef.current = trigger;
    const shouldPlay = isDropping || triggered;
    const { x, startY, endY } = geomRef.current;

    const hideAll = () => {
      drop.opacity(0);
      ripple.opacity(0);
      splashRefs.current.forEach((s) => s && s.opacity(0));
    };

    const stopAnim = () => {
      if (animRef.current) {
        try { animRef.current.stop(); } catch { /* ignore */ }
        animRef.current = null;
      }
    };

    if (!shouldPlay) {
      // isDropping went false: let a drop that is already falling finish
      // naturally (it hides itself); only clear when nothing is running.
      if (!animRef.current) hideAll();
      return undefined;
    }

    stopAnim();

    const layer = drop.getLayer();
    if (!layer) return undefined;

    const distance = Math.max(1, endY - startY);
    const fallTime = Math.sqrt((2 * distance) / GRAVITY);
    let elapsed = 0;

    hideAll();
    drop.x(x);
    drop.y(startY);

    const anim = new Konva.Animation((frame) => {
      const dt = Math.min(frame.timeDiff / 1000, 0.05);
      elapsed += dt;

      // ── Phase 1: swell at the tip ────────────────────────────────────────
      if (elapsed < SWELL_TIME) {
        const k = elapsed / SWELL_TIME;
        drop.y(startY);
        drop.opacity(0.9);
        drop.scaleX(0.35 + 0.65 * k);
        drop.scaleY(0.35 + 0.65 * k);
        return;
      }

      // ── Phase 2: free fall ───────────────────────────────────────────────
      const tf = elapsed - SWELL_TIME;
      if (tf < fallTime) {
        const v = GRAVITY * tf;                 // px/s
        const y = startY + 0.5 * GRAVITY * tf * tf;
        const stretch = 1 + Math.min(v / 1100, 0.9);
        drop.y(y);
        drop.opacity(0.95);
        drop.scaleY(stretch * 1.15);
        drop.scaleX(1 / Math.sqrt(stretch));
        return;
      }

      // ── Phase 3: impact — ripple + splash ────────────────────────────────
      const ti = tf - fallTime;
      drop.opacity(0);

      const rk = Math.min(ti / RIPPLE_TIME, 1);
      const radiusX = 2 + rk * 15;
      ripple.x(x);
      ripple.y(endY);
      ripple.radiusX(radiusX);
      ripple.radiusY(radiusX * 0.28);
      ripple.strokeWidth(1.1 * (1 - rk) + 0.3);
      ripple.opacity(0.55 * (1 - rk) * (1 - rk));

      const sk = ti / SPLASH_TIME;
      splashRefs.current.forEach((node, i) => {
        if (!node) return;
        if (sk >= 1) {
          node.opacity(0);
          return;
        }
        const seed = splashSeeds[i];
        node.x(x + seed.vx * ti);
        node.y(endY + seed.vy * ti + 0.5 * SPLASH_G * ti * ti);
        node.radius(1.5 * (1 - sk * 0.5));
        node.opacity(0.8 * (1 - sk));
      });

      if (rk >= 1 && sk >= 1) {
        hideAll();
        anim.stop();
        if (animRef.current === anim) animRef.current = null;
      }
    }, layer);

    animRef.current = anim;
    anim.start();
    return undefined;
  }, [isDropping, trigger]);

  // Stop the animation on unmount only (toggling props must not kill a drop mid-air).
  useEffect(() => () => {
    if (animRef.current) {
      try { animRef.current.stop(); } catch { /* ignore */ }
      animRef.current = null;
    }
  }, []);

  return (
    <Group listening={false}>
      <Ellipse
        ref={rippleRef}
        x={x}
        y={endY}
        radiusX={2}
        radiusY={0.6}
        stroke={shade(color, -0.25)}
        strokeWidth={1}
        opacity={0}
      />
      {Array.from({ length: SPLASH_COUNT }, (_unused, i) => (
        <Circle
          key={`splash-${i}`}
          ref={(n) => { splashRefs.current[i] = n; }}
          x={x}
          y={endY}
          radius={1.5}
          {...sphereFill(1.5, color)}
          opacity={0}
        />
      ))}
      {/* Glossy spherical drop: radial gloss + thin refractive rim so even a
          colourless titrant reads against the wall */}
      <Circle
        ref={dropRef}
        x={x}
        y={startY}
        radius={4}
        {...sphereFill(4, color)}
        stroke={shade(color, -0.45, 0.55)}
        strokeWidth={0.5}
        opacity={0}
      />
    </Group>
  );
}
