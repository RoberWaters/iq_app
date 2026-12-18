import { useRef, useState, useEffect, useMemo } from 'react';
import { Stage, Layer, Line, Rect, Shape, Ellipse, Text, Group, Image } from 'react-konva';
import { useLabIconImage } from './labIconKonva';
import { PALETTE } from '../canvas/labTheme';

// Bench items render as standalone instruments (no card frame).
// The SVG illustrations are rendered large enough to read details
// (graduations, labels, glassware shape), with a soft ground shadow
// underneath to anchor them to the table surface.
const ICON_SIZE = 110;
const ITEM_W = 120;
const ITEM_H = 140;
const ICON_Y = 8;
const LABEL_Y = ICON_Y + ICON_SIZE + 4;
// Two lines, so long names ("Pipeta volumétrica 10 mL") aren't clipped
// mid-word; the second line may overhang the item box slightly.
const LABEL_H = 28;
// Height of the mirror image on the glossy bench, as a fraction of the icon.
const REFLECT = 0.28;

function BenchItem({ item, onRemove, onDragEnd }) {
  const iconImage = useLabIconImage(item.iconKey, ICON_SIZE);

  return (
    <Group
      x={item.x}
      y={item.y}
      draggable
      onDblClick={() => onRemove(item.id, item.kind)}
      onDragEnd={(e) => {
        onDragEnd(item.id, e.target.x(), e.target.y());
      }}
    >
      {/* Contact shadow (ambient occlusion) on the epoxy top */}
      <Ellipse
        x={ITEM_W / 2}
        y={ICON_Y + ICON_SIZE - 4}
        radiusX={ICON_SIZE * 0.4}
        radiusY={5}
        fillRadialGradientStartPoint={{ x: 0, y: 0 }}
        fillRadialGradientStartRadius={0}
        fillRadialGradientEndPoint={{ x: 0, y: 0 }}
        fillRadialGradientEndRadius={ICON_SIZE * 0.4}
        fillRadialGradientColorStops={[0, 'rgba(0,0,0,0.55)', 0.6, 'rgba(0,0,0,0.25)', 1, 'rgba(0,0,0,0)']}
        scaleY={1}
        listening={false}
      />

      {/* Faint mirror image on the satin resin surface */}
      <Image
        x={(ITEM_W - ICON_SIZE) / 2}
        y={ICON_Y + ICON_SIZE - 6 + (ICON_SIZE - 6) * REFLECT}
        width={ICON_SIZE}
        height={ICON_SIZE}
        scaleY={-REFLECT}
        image={iconImage}
        opacity={iconImage ? 0.1 : 0}
        listening={false}
      />

      {/* Instrument render */}
      <Image
        x={(ITEM_W - ICON_SIZE) / 2}
        y={ICON_Y}
        width={ICON_SIZE}
        height={ICON_SIZE}
        image={iconImage}
        opacity={iconImage ? 1 : 0}
      />

      {/* Name label below — light text with a dark halo so it reads on the
          dark bench as well as against the wall. */}
      <Text
        x={2}
        y={LABEL_Y}
        width={ITEM_W - 4}
        height={LABEL_H}
        text={item.name}
        fontSize={10.5}
        fontStyle="500"
        fontFamily="'IBM Plex Sans', sans-serif"
        fill="#E3E8ED"
        shadowColor="#000"
        shadowBlur={3}
        shadowOpacity={0.9}
        align="center"
        verticalAlign="top"
        wrap="word"
        lineHeight={1.2}
      />
    </Group>
  );
}

export default function LabBench({
  benchItems,
  onAddFromDrop,
  onRemove,
  onMoveItem,
  onResize,
}) {
  const containerRef = useRef(null);
  const [size, setSize] = useState({ width: 700, height: 620 });

  // Responsive sizing — also reported to the parent so its auto-placement grid
  // uses the real bench size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) {
        setSize({ width, height });
        onResize?.({ width, height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onResize]);

  // Room geometry. The work zone where S2 auto-places items (55–92 % of the
  // height, see S2_MaterialSetup) sits well inside the bench top, which runs
  // back to the wall so overflow rows behind it still stand on the surface.
  const room = useMemo(() => {
    const w = size.width;
    const h = size.height;
    const backY = Math.round(h * 0.15);
    const frontY = Math.round(h * 0.955);
    // Deterministic speckles for the epoxy texture.
    let seed = 9127;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const speckles = [];
    const n = Math.round((w * (frontY - backY)) / 240);
    for (let i = 0; i < n; i++) {
      const t = rnd();
      const y = backY + t * t * (frontY - backY) * 0.15 + t * (frontY - backY) * 0.85;
      speckles.push({
        x: rnd() * w,
        y,
        r: 0.3 + ((y - backY) / (frontY - backY)) * 0.8 * rnd() + 0.2,
        a: 0.04 + rnd() * 0.08,
        light: rnd() > 0.45,
      });
    }
    return { w, h, backY, frontY, speckles };
  }, [size]);

  // HTML5 drop handler — receive items from ToolStand
  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const itemId = e.dataTransfer.getData('application/x-item-id');
    const category = e.dataTransfer.getData('application/x-item-category');
    if (!itemId) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(10, Math.min(e.clientX - rect.left - ITEM_W / 2, size.width - ITEM_W - 10));
    const y = Math.max(10, Math.min(e.clientY - rect.top - ITEM_H / 2, size.height - ITEM_H - 10));
    onAddFromDrop(itemId, category, x, y);
  };

  return (
    <div
      ref={containerRef}
      className="lab-bench-canvas"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <Stage width={size.width} height={size.height}>
        <Layer>
          {/* ── Wall: tiles with overhead light ── */}
          <Rect
            x={0} y={0} width={room.w} height={room.backY + 1}
            fillLinearGradientStartPoint={{ x: 0, y: 0 }}
            fillLinearGradientEndPoint={{ x: 0, y: room.backY }}
            fillLinearGradientColorStops={[0, PALETTE.wallTop, 1, PALETTE.wallBottom]}
            listening={false}
          />
          <Shape
            listening={false}
            sceneFunc={(ctx) => {
              const tileH = 44;
              const tileW = 88;
              ctx.beginPath();
              let row = 0;
              for (let yy = room.backY; yy > 0; yy -= tileH, row++) {
                ctx.moveTo(0, yy - tileH);
                ctx.lineTo(room.w, yy - tileH);
                const off = (row % 2) * (tileW / 2);
                for (let xx = off; xx < room.w; xx += tileW) {
                  ctx.moveTo(xx, Math.max(0, yy - tileH));
                  ctx.lineTo(xx, yy);
                }
              }
              ctx.strokeStyle = 'rgba(70, 84, 96, 0.09)';
              ctx.lineWidth = 1;
              ctx.stroke();
            }}
          />
          <Rect
            x={0} y={room.backY - 16} width={room.w} height={16}
            fillLinearGradientStartPoint={{ x: 0, y: room.backY - 16 }}
            fillLinearGradientEndPoint={{ x: 0, y: room.backY }}
            fillLinearGradientColorStops={[0, 'rgba(30,36,42,0)', 1, 'rgba(30,36,42,0.25)']}
            listening={false}
          />

          {/* ── Epoxy-resin bench top in perspective ── */}
          <Rect
            x={0} y={room.backY} width={room.w} height={room.frontY - room.backY}
            fillLinearGradientStartPoint={{ x: 0, y: room.backY }}
            fillLinearGradientEndPoint={{ x: 0, y: room.frontY }}
            fillLinearGradientColorStops={[0, '#454C53', 0.35, PALETTE.benchTopFar, 0.75, PALETTE.benchTop, 1, '#25292D']}
            listening={false}
          />
          {/* Panel joints converging to the vanishing point (perspective cue) */}
          <Shape
            listening={false}
            sceneFunc={(ctx) => {
              const vx = room.w / 2;
              const vy = room.backY - (room.frontY - room.backY) * 1.6;
              const t = (room.backY - vy) / (room.frontY - vy);
              ctx.beginPath();
              [-0.62, 0.62].forEach((k) => {
                const fx = vx + k * room.w;
                ctx.moveTo(vx + (fx - vx) * t, room.backY);
                ctx.lineTo(fx, room.frontY);
              });
              ctx.strokeStyle = 'rgba(0,0,0,0.28)';
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.beginPath();
              [-0.62, 0.62].forEach((k) => {
                const fx = vx + k * room.w + 1;
                ctx.moveTo(vx + (fx - vx) * t, room.backY);
                ctx.lineTo(fx, room.frontY);
              });
              ctx.strokeStyle = 'rgba(255,255,255,0.05)';
              ctx.stroke();
            }}
          />
          {/* Overhead light reflected on the satin surface */}
          <Ellipse
            x={room.w / 2}
            y={room.backY + (room.frontY - room.backY) * 0.42}
            radiusX={room.w * 0.55}
            radiusY={(room.frontY - room.backY) * 0.45}
            fillRadialGradientStartPoint={{ x: 0, y: 0 }}
            fillRadialGradientStartRadius={0}
            fillRadialGradientEndPoint={{ x: 0, y: 0 }}
            fillRadialGradientEndRadius={room.w * 0.55}
            fillRadialGradientColorStops={[0, 'rgba(255,255,255,0.08)', 0.6, 'rgba(255,255,255,0.03)', 1, 'rgba(255,255,255,0)']}
            listening={false}
          />
          <Shape
            listening={false}
            sceneFunc={(ctx) => {
              for (const sp of room.speckles) {
                ctx.beginPath();
                ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
                ctx.fillStyle = sp.light ? `rgba(255,255,255,${sp.a})` : `rgba(0,0,0,${sp.a * 1.4})`;
                ctx.fill();
              }
            }}
          />
          <Rect x={0} y={room.backY} width={room.w} height={1} fill="rgba(0,0,0,0.4)" listening={false} />

          {/* ── Bevelled front edge and cabinet ── */}
          <Rect x={0} y={room.frontY} width={room.w} height={1.2} fill={PALETTE.benchEdgeHi} listening={false} />
          <Rect
            x={0} y={room.frontY + 1.2} width={room.w} height={Math.max(0, room.h - room.frontY)}
            fillLinearGradientStartPoint={{ x: 0, y: room.frontY }}
            fillLinearGradientEndPoint={{ x: 0, y: room.h }}
            fillLinearGradientColorStops={[0, '#30353A', 1, PALETTE.benchEdge]}
            listening={false}
          />

          {/* Hint text when empty — always mounted, opacity-toggled (a conditional
              node inside <Layer> shifts child indices and can crash react-konva).
              The text is a JS string so "\n" is a real line break, not literal. */}
          <Text
            x={size.width / 2 - 160}
            y={size.height * 0.35}
            text={'Arrastra o haz clic en los materiales\ndel estante para colocarlos aquí'}
            fontSize={14}
            fontFamily="'IBM Plex Sans', sans-serif"
            fill="#AEB8C2"
            align="center"
            width={320}
            lineHeight={1.4}
            opacity={benchItems.length === 0 ? 1 : 0}
            listening={false}
          />

          {/* Items on bench */}
          {benchItems.map((item) => (
            <BenchItem
              key={item.id}
              item={item}
              onRemove={onRemove}
              onDragEnd={onMoveItem}
            />
          ))}
        </Layer>
      </Stage>
    </div>
  );
}
