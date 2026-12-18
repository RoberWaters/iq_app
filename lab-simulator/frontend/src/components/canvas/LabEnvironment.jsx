import { useMemo } from 'react';
import { Group, Rect, Shape } from 'react-konva';
import { PALETTE } from './labTheme';

/**
 * Lab room backdrop for every Konva scene: tiled wall, dark epoxy-resin
 * bench top seen in slight perspective, bevelled front edge and the shadowed
 * cabinet below. Purely decorative (listening={false}).
 *
 * `benchY` is the line objects stand on (their bases). The bench top extends
 * `backDepth` px behind it (towards the wall) and `frontDepth` px in front,
 * so glassware reads as resting on the surface rather than on a strip.
 *
 * Render it as the FIRST child of the Layer and keep it always mounted.
 */

// Deterministic pseudo-random (stable texture between renders).
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function LabEnvironment({
  width,
  height,
  benchY,
  backDepth = 34,
  frontDepth = 16,
  edgeH = 14,
}) {
  const topY = Math.max(0, benchY - backDepth);
  const frontY = benchY + frontDepth;
  const edgeBottom = frontY + edgeH;

  // Speckle texture of the epoxy resin (fixed seed → identical every frame).
  const speckles = useMemo(() => {
    const rnd = mulberry32(7331);
    const n = Math.round((width * (frontY - topY)) / 260);
    const pts = [];
    for (let i = 0; i < n; i++) {
      pts.push({
        x: rnd() * width,
        y: topY + rnd() * (frontY - topY),
        r: 0.35 + rnd() * 0.7,
        a: 0.04 + rnd() * 0.08,
        light: rnd() > 0.45,
      });
    }
    return pts;
  }, [width, topY, frontY]);

  return (
    <Group listening={false}>
      {/* ── Wall ─────────────────────────────────────────────────────── */}
      <Rect
        x={0} y={0} width={width} height={topY + 1}
        fillLinearGradientStartPoint={{ x: 0, y: 0 }}
        fillLinearGradientEndPoint={{ x: 0, y: topY }}
        fillLinearGradientColorStops={[0, PALETTE.wallTop, 1, PALETTE.wallBottom]}
      />
      {/* Overhead lighting falloff */}
      <Rect
        x={0} y={0} width={width} height={topY}
        fillRadialGradientStartPoint={{ x: width * 0.5, y: -topY * 0.25 }}
        fillRadialGradientStartRadius={0}
        fillRadialGradientEndPoint={{ x: width * 0.5, y: -topY * 0.25 }}
        fillRadialGradientEndRadius={Math.max(width, topY) * 0.95}
        fillRadialGradientColorStops={[0, 'rgba(255,255,255,0.55)', 0.55, 'rgba(255,255,255,0.08)', 1, 'rgba(60,70,80,0.10)']}
      />
      {/* Ceramic tile joints (very faint) */}
      <Shape
        sceneFunc={(ctx) => {
          const tileH = 52;
          const tileW = 104;
          ctx.beginPath();
          for (let yy = topY - tileH; yy > 0; yy -= tileH) {
            ctx.moveTo(0, yy);
            ctx.lineTo(width, yy);
          }
          let row = 0;
          for (let yy = topY; yy > 0; yy -= tileH, row++) {
            const off = (row % 2) * (tileW / 2);
            for (let xx = off; xx < width; xx += tileW) {
              ctx.moveTo(xx, Math.max(0, yy - tileH));
              ctx.lineTo(xx, yy);
            }
          }
          ctx.strokeStyle = 'rgba(70, 84, 96, 0.07)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }}
      />
      {/* Contact shadow where wall meets bench */}
      <Rect
        x={0} y={topY - 18} width={width} height={18}
        fillLinearGradientStartPoint={{ x: 0, y: topY - 18 }}
        fillLinearGradientEndPoint={{ x: 0, y: topY }}
        fillLinearGradientColorStops={[0, 'rgba(30,36,42,0)', 1, 'rgba(30,36,42,0.22)']}
      />

      {/* ── Bench top (epoxy resin) ─────────────────────────────────── */}
      <Rect
        x={0} y={topY} width={width} height={frontY - topY}
        fillLinearGradientStartPoint={{ x: 0, y: topY }}
        fillLinearGradientEndPoint={{ x: 0, y: frontY }}
        fillLinearGradientColorStops={[0, PALETTE.benchTopFar, 0.55, PALETTE.benchTop, 1, '#272B30']}
      />
      {/* Soft reflection of the room light on the satin surface */}
      <Rect
        x={0} y={topY} width={width} height={frontY - topY}
        fillLinearGradientStartPoint={{ x: 0, y: 0 }}
        fillLinearGradientEndPoint={{ x: width, y: 0 }}
        fillLinearGradientColorStops={[
          0, 'rgba(255,255,255,0)',
          0.35, 'rgba(255,255,255,0.045)',
          0.5, 'rgba(255,255,255,0.07)',
          0.65, 'rgba(255,255,255,0.045)',
          1, 'rgba(255,255,255,0)',
        ]}
      />
      <Shape
        sceneFunc={(ctx) => {
          for (const s of speckles) {
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fillStyle = s.light ? `rgba(255,255,255,${s.a})` : `rgba(0,0,0,${s.a * 1.4})`;
            ctx.fill();
          }
        }}
      />
      {/* Back edge line of the bench against the wall */}
      <Rect x={0} y={topY} width={width} height={1} fill="rgba(0,0,0,0.35)" />

      {/* ── Front edge (bevel) ──────────────────────────────────────── */}
      <Rect x={0} y={frontY} width={width} height={1.2} fill={PALETTE.benchEdgeHi} opacity={0.9} />
      <Rect
        x={0} y={frontY + 1.2} width={width} height={edgeH - 1.2}
        fillLinearGradientStartPoint={{ x: 0, y: frontY }}
        fillLinearGradientEndPoint={{ x: 0, y: edgeBottom }}
        fillLinearGradientColorStops={[0, '#30353A', 1, PALETTE.benchEdge]}
      />

      {/* ── Cabinet / shadow under the bench ───────────────────────── */}
      <Rect
        x={0} y={edgeBottom} width={width} height={Math.max(0, height - edgeBottom)}
        fillLinearGradientStartPoint={{ x: 0, y: edgeBottom }}
        fillLinearGradientEndPoint={{ x: 0, y: Math.max(edgeBottom + 1, height) }}
        fillLinearGradientColorStops={[0, '#15181B', 1, '#22262A']}
      />
    </Group>
  );
}
