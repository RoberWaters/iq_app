import { Group, Rect, Line, Circle } from 'react-konva';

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
      {/* ── Rubber squeeze bulb ─────────────────────────────────────── */}
      <Line
        points={[
          x, y,
          x + 8, y + 2,
          x + 11, y + 9,
          x + 8, y + 16,
          x, y + 18,
          x - 8, y + 16,
          x - 11, y + 9,
          x - 8, y + 2,
        ]}
        closed
        fill="#B23A2E"
        stroke="#8C2C22"
        strokeWidth={1}
        lineJoin="round"
        tension={0.5}
      />
      {/* Bulb highlight */}
      <Line
        points={[x - 6, y + 4, x - 2, y + 3, x - 3, y + 8]}
        closed fill="white" opacity={0.3}
      />

      {/* ── Plastic collar ──────────────────────────────────────────── */}
      <Rect
        x={x - 6} y={y + 16} width={12} height={7}
        fill="#2D2D2D" stroke="#1A1A1A" strokeWidth={0.6} cornerRadius={1.5}
      />

      {/* ── Glass tube ──────────────────────────────────────────────── */}
      <Rect
        x={x - 3.6} y={y + 22} width={7.2} height={21}
        fill="#EAF4FB" opacity={0.5}
        stroke="#9DB4C4" strokeWidth={1} cornerRadius={[2, 2, 0, 0]}
      />
      {/* Indicator liquid inside the tube */}
      <Rect
        x={x - 2.6} y={y + 28} width={5.2} height={15}
        fill={color} opacity={0.85}
      />
      {/* Meniscus */}
      <Line
        points={[x - 2.6, y + 28, x + 2.6, y + 28]}
        stroke={color} strokeWidth={1} opacity={0.95}
      />
      {/* Glass highlight on the tube */}
      <Rect
        x={x - 2.4} y={y + 24} width={1.3} height={16}
        fill="white" opacity={0.35} cornerRadius={1}
      />

      {/* ── Tapered glass tip ───────────────────────────────────────── */}
      <Line
        points={[x - 3.6, y + 43, x + 3.6, y + 43, x, y + 50]}
        closed fill="#EAF4FB" opacity={0.6}
        stroke="#9DB4C4" strokeWidth={1} lineJoin="round"
      />
      {/* Liquid in the tip */}
      <Line
        points={[x - 2, y + 43, x + 2, y + 43, x, y + 48]}
        closed fill={color} opacity={0.85}
      />
      {/* Drop forming at the tip */}
      <Circle x={x} y={y + 50.5} radius={1.7} fill={color} opacity={0.75} />
    </Group>
  );
}
