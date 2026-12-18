import { Group, Rect, Line, Circle, Ellipse } from 'react-konva';
import { PALETTE, liquidBodyFill, shade, vGradient, sphereFill } from './labTheme';

/**
 * Realistic indicator dropper (Pasteur pipette with a rubber squeeze bulb),
 * drawn tip-down so drops fall from the fine glass tip toward the flask below.
 *
 * Anchor (x, y) is the top of the rubber bulb; the tip ends ~50 px below it,
 * aligned with the DropAnimation start used by AssemblyBench.
 *
 * Props:
 *   x, y   — anchor (top of the bulb)
 *   color  — indicator liquid colour
 */
export default function IndicatorBottle({ x, y, color = '#CD5C5C' }) {
  return (
    <Group listening={false}>
      {/* ── Rubber squeeze bulb (matte natural rubber, top-lit) ─────── */}
      <Ellipse
        x={x} y={y + 9} radiusX={10.5} radiusY={9.2}
        fillRadialGradientStartPoint={{ x: -3.5, y: -4 }}
        fillRadialGradientStartRadius={0}
        fillRadialGradientEndPoint={{ x: 0, y: 0 }}
        fillRadialGradientEndRadius={11}
        fillRadialGradientColorStops={[0, '#C8574C', 0.45, '#932F26', 1, '#52150F']}
        stroke="rgba(60,15,10,0.6)" strokeWidth={0.6}
      />
      {/* Soft specular on the rubber */}
      <Line
        points={[x - 6.5, y + 6.5, x - 4, y + 2.8, x - 0.5, y + 2]}
        stroke="white" strokeWidth={1.4} opacity={0.28} lineCap="round" tension={0.4}
      />

      {/* ── Bulb skirt / collar ─────────────────────────────────────── */}
      <Rect
        x={x - 5.5} y={y + 16} width={11} height={7}
        cornerRadius={[1, 1, 1.5, 1.5]}
        {...vGradient(0, 7, [0, '#7E271F', 1, '#4A130E'])}
      />

      {/* ── Glass tube ──────────────────────────────────────────────── */}
      <Rect
        x={x - 3.6} y={y + 22} width={7.2} height={21}
        fill="rgba(220, 234, 243, 0.35)"
        stroke={PALETTE.glassEdge} strokeWidth={0.8}
      />
      {/* Indicator liquid inside the tube */}
      <Rect
        x={x - 2.6} y={y + 28} width={5.2} height={15}
        {...liquidBodyFill(color, 0, 5.2, 0.88)}
      />
      {/* Concave meniscus */}
      <Line
        points={[x - 2.6, y + 27.2, x, y + 28.6, x + 2.6, y + 27.2]}
        stroke={shade(color, -0.45, 0.95)} strokeWidth={0.9} tension={0.5}
      />
      {/* Glass speculars */}
      <Line points={[x - 2.3, y + 24, x - 2.3, y + 41]} stroke="white" strokeWidth={0.9} opacity={0.6} />
      <Line points={[x + 2.6, y + 25, x + 2.6, y + 40]} stroke="white" strokeWidth={0.5} opacity={0.3} />

      {/* ── Tapered glass tip ───────────────────────────────────────── */}
      <Line
        points={[x - 3.6, y + 43, x + 3.6, y + 43, x + 0.8, y + 50, x - 0.8, y + 50]}
        closed fill="rgba(220, 234, 243, 0.35)"
        stroke={PALETTE.glassEdge} strokeWidth={0.8} lineJoin="round"
      />
      {/* Liquid in the tip */}
      <Line
        points={[x - 2.4, y + 43, x + 2.4, y + 43, x + 0.4, y + 49, x - 0.4, y + 49]}
        closed fill={shade(color, -0.1, 0.88)}
      />
      {/* Drop forming at the tip (glossy sphere) */}
      <Circle x={x} y={y + 50.8} radius={1.9} {...sphereFill(1.9, color)} opacity={0.9} />
    </Group>
  );
}
