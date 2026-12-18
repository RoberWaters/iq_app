import { Group, Rect, Line, Text, Circle, Ellipse } from 'react-konva';
import {
  PALETTE, MONO, glassBodyFill, glassStroke, liquidBodyFill, shade, hGradient, contactShadow,
} from './labTheme';

export default function GraduatedCylinder({
  x, y, capacity = 250, currentVolume = 0,
  liquidColor, isFlowing = false, animTime = 0,
  tubeWidth = 40,
  tubeHeight = 280,
  baseWidth = 60,
  showGraduations = true,
  // Rotation (deg, Konva clockwise) of the parent group when the cylinder is
  // being tipped to pour: the liquid then stays level in WORLD space.
  tiltDeg = 0,
}) {
  const baseHeight = 10;
  const fillFraction = Math.min(1, Math.max(0, currentVolume / capacity));
  const liquidHeight = fillFraction * tubeHeight;
  const hasLiquid = currentVolume > 0;

  // Color: if custom liquidColor is passed, use it (for colored solutions);
  // otherwise use realistic near-transparent water
  const waterColor = liquidColor || '#B8D8E8';

  // Meniscus geometry
  const meniscusDepth = 5;
  const liquidTopY = y + tubeHeight - liquidHeight;
  const liquidBottomY = y + tubeHeight;
  const leftX = x - tubeWidth / 2 + 2;
  const rightX = x + tubeWidth / 2 - 2;
  const liquidW = rightX - leftX;

  // Build liquid polygon with animated meniscus (wave when flowing)
  const segments = 12;
  const liquidPoints = [];
  const meniscusLinePts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const px = leftX + t * liquidW;
    // Concave meniscus (water): edges curve up, center tangent to dashed line
    const meniscusCurve = -meniscusDepth * (1 - 4 * t * (1 - t));
    // Flowing disturbance: sine wave overlay on surface
    const wave = isFlowing
      ? Math.sin(animTime * 7 + t * Math.PI * 3) * 1.3
      : 0;
    const py = liquidTopY + meniscusCurve + wave;
    liquidPoints.push(px, py);
    meniscusLinePts.push(px, py);
  }
  liquidPoints.push(rightX, liquidBottomY);
  liquidPoints.push(leftX, liquidBottomY);

  // ── Tipped cylinder: liquid surface horizontal in world space ──────────
  // Clip the inner tube rectangle with the half-plane below the surface
  // (p · down ≥ c) and bisect c so the liquid keeps its area (volume).
  const isTilted = Math.abs(tiltDeg) > 2 && hasLiquid;
  let drawLiquidPts = liquidPoints;
  let drawSurfacePts = meniscusLinePts;
  if (isTilted) {
    const th = (tiltDeg * Math.PI) / 180;
    const dx = Math.sin(th);
    const dy = Math.cos(th);
    const T = y + 2;
    const B = liquidBottomY;
    const rect = [[leftX, T], [rightX, T], [rightX, B], [leftX, B]];
    const target = Math.min(liquidW * liquidHeight, liquidW * (B - T));
    const clip = (c) => {
      const out = [];
      const cut = [];
      for (let i = 0; i < 4; i++) {
        const a = rect[i];
        const b = rect[(i + 1) % 4];
        const fa = a[0] * dx + a[1] * dy - c;
        const fb = b[0] * dx + b[1] * dy - c;
        if (fa >= 0) out.push(a);
        if ((fa >= 0) !== (fb >= 0)) {
          const t = fa / (fa - fb);
          const p2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          out.push(p2);
          cut.push(p2);
        }
      }
      return { out, cut };
    };
    const area = (poly) => {
      let s2 = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        s2 += a[0] * b[1] - b[0] * a[1];
      }
      return Math.abs(s2) / 2;
    };
    const proj = rect.map((r) => r[0] * dx + r[1] * dy);
    let lo = Math.min(...proj);
    let hi = Math.max(...proj);
    for (let k = 0; k < 32; k++) {
      const mid = (lo + hi) / 2;
      if (area(clip(mid).out) > target) lo = mid; else hi = mid;
    }
    const { out, cut } = clip((lo + hi) / 2);
    if (out.length >= 3) {
      drawLiquidPts = out.flat();
      drawSurfacePts = cut.length === 2 ? cut.flat() : [];
    }
  }

  // Rising bubbles (3 — always rendered, opacity-controlled)
  const bubbles = [0, 1, 2].map(i => {
    const phase = (animTime * 1.2 + i * 0.85) % 2.5;
    const frac = phase / 2.5; // 0..1 lifecycle
    const bx = leftX + 5 + i * (liquidW * 0.33) + Math.sin(animTime * 2.5 + i * 2.1) * 2;
    const by = liquidBottomY - 5 - frac * Math.max(0, liquidHeight - 15);
    const r = 1.0 + Math.sin(frac * Math.PI) * 0.7;
    const visible = !isTilted && isFlowing && hasLiquid && by > liquidTopY + 5 && liquidHeight > 25;
    return {
      x: bx, y: by, r,
      opacity: visible ? 0.22 * Math.sin(frac * Math.PI) : 0,
    };
  });

  // Graduation marks (bottom-up: 0 at bottom, capacity at top)
  // Drawn inside the tube (from left wall inward) like a real graduated cylinder
  const graduations = [];
  const majorStep = capacity <= 10 ? 2 : capacity <= 100 ? 10 : 50;
  const minorStep = capacity <= 10 ? 1 : capacity <= 100 ? 5 : 10;
  const tickStep = capacity <= 10 ? 1 : capacity <= 100 ? 1 : 5;
  const tubeLeftInner = x - tubeWidth / 2 + 2;

  for (let v = 0; v <= capacity; v += tickStep) {
    const gradPad = 6;
    const yPos = y + (tubeHeight - gradPad) - (v / capacity) * (tubeHeight - 2 * gradPad);
    const isMajor = v % majorStep === 0 || v === capacity;
    const isMid = v % minorStep === 0;
    const lineLen = isMajor ? 12 : isMid ? 8 : 4;

    graduations.push(
      <Line
        key={`grad-${v}`}
        points={[tubeLeftInner, yPos, tubeLeftInner + lineLen, yPos]}
        stroke={PALETTE.engrave}
        strokeWidth={isMajor ? 1 : 0.55}
        listening={false}
      />
    );

    if (isMajor) {
      graduations.push(
        <Text
          key={`label-${v}`}
          x={tubeLeftInner + lineLen + 1}
          y={yPos - 5}
          text={String(v)}
          fontSize={8}
          fill={PALETTE.engraveText}
          fontFamily={MONO}
          fontStyle="500"
          listening={false}
        />
      );
    }
  }

  const tubeL = x - tubeWidth / 2;
  const tubeR = x + tubeWidth / 2;
  const baseY = y + tubeHeight;
  const liquidFillProps = liquidColor
    ? liquidBodyFill(waterColor, leftX, rightX, 0.62)
    : liquidBodyFill('#CFE3EE', leftX, rightX, 0.42);

  return (
    <Group>
      {/* Contact shadow */}
      <Ellipse x={x} y={baseY + baseHeight + 1} {...contactShadow(baseWidth / 2 + 6)} />

      {/* Glass tube body (thick borosilicate) */}
      <Rect
        x={tubeL} y={y}
        width={tubeWidth} height={tubeHeight}
        {...glassBodyFill(tubeL, tubeR)}
        cornerRadius={[3, 3, 0, 0]}
      />

      {/* Liquid with concave meniscus */}
      <Line
        points={drawLiquidPts}
        closed
        {...liquidFillProps}
        opacity={hasLiquid ? 1 : 0}
        listening={false}
      />

      {/* Meniscus: dark edge-on band + bright reflection under it */}
      <Line
        points={drawSurfacePts}
        stroke={shade(liquidColor || '#9FB8C6', -0.45, 0.9)}
        strokeWidth={1.2}
        opacity={hasLiquid ? 0.7 : 0}
        lineCap="round"
        listening={false}
      />
      <Line
        points={drawSurfacePts}
        y={1.6}
        stroke="white"
        strokeWidth={0.8}
        opacity={hasLiquid ? 0.6 : 0}
        lineCap="round"
        listening={false}
      />

      {/* Refraction highlight inside the liquid column */}
      <Rect
        x={leftX + 1}
        y={liquidTopY + meniscusDepth + 2}
        width={4}
        height={Math.max(0, liquidHeight - meniscusDepth - 4)}
        fill="white"
        opacity={hasLiquid && !isTilted ? 0.18 : 0}
        cornerRadius={2}
        listening={false}
      />
      <Rect
        x={x - 1}
        y={liquidTopY + meniscusDepth + 8}
        width={3}
        height={Math.max(0, liquidHeight - meniscusDepth - 16)}
        fill="white"
        opacity={hasLiquid && !isTilted ? 0.07 : 0}
        cornerRadius={1}
        listening={false}
      />

      {/* Rising micro-bubbles */}
      {bubbles.map((b, i) => (
        <Circle
          key={`bubble-${i}`}
          x={b.x} y={b.y} radius={b.r}
          stroke="white" strokeWidth={0.6}
          fill="rgba(255,255,255,0.25)"
          opacity={b.opacity * 1.6}
          listening={false}
        />
      ))}

      {/* Graduations (engraved) */}
      {showGraduations && graduations}

      {/* Wall thickness + outline */}
      <Rect x={tubeL + 1.8} y={y + 2} width={tubeWidth - 3.6} height={tubeHeight - 3}
        stroke="rgba(255,255,255,0.5)" strokeWidth={0.8} listening={false} />
      <Rect x={tubeL} y={y} width={tubeWidth} height={tubeHeight}
        cornerRadius={[3, 3, 0, 0]} {...glassStroke} listening={false} />
      {/* Thick glass bottom */}
      <Rect x={tubeL + 1} y={baseY - 4} width={tubeWidth - 2} height={4}
        fill="rgba(110,140,160,0.35)" listening={false} />

      {/* Moulded foot */}
      <Line
        points={[
          tubeL - 2, baseY,
          tubeR + 2, baseY,
          x + baseWidth / 2, baseY + baseHeight - 2,
          x + baseWidth / 2, baseY + baseHeight,
          x - baseWidth / 2, baseY + baseHeight,
          x - baseWidth / 2, baseY + baseHeight - 2,
        ]}
        closed
        {...hGradient(x - baseWidth / 2, x + baseWidth / 2, [
          0, 'rgba(120,150,168,0.85)',
          0.25, 'rgba(236,244,248,0.92)',
          0.55, 'rgba(196,214,224,0.85)',
          1, 'rgba(104,134,152,0.88)',
        ])}
        stroke={PALETTE.glassEdge}
        strokeWidth={0.8}
        listening={false}
      />

      {/* Beaded rim + pour spout */}
      <Rect x={tubeL - 1.5} y={y - 2.5} width={tubeWidth + 3} height={4} cornerRadius={2}
        {...hGradient(tubeL - 1.5, tubeR + 1.5, [0, 'rgba(120,150,168,0.9)', 0.3, 'rgba(240,246,250,0.95)', 1, 'rgba(120,150,168,0.9)'])}
        stroke={PALETTE.glassEdge} strokeWidth={0.7} listening={false} />
      <Line
        points={[tubeL - 6, y - 3, tubeL - 1, y - 1, tubeL, y + 3]}
        stroke={PALETTE.glassEdge}
        strokeWidth={1.6}
        lineCap="round"
        lineJoin="round"
        tension={0.4}
        listening={false}
      />

      {/* Specular streaks */}
      <Rect x={tubeL + 4} y={y + 10} width={3} height={tubeHeight - 20}
        fill="white" opacity={0.5} cornerRadius={1.5} listening={false} />
      <Rect x={tubeR - 7} y={y + 15} width={1.4} height={tubeHeight - 30}
        fill="white" opacity={0.25} cornerRadius={1} listening={false} />

      {/* Level marker dashed line (functional overlay) */}
      <Line
        points={[tubeL - 8, liquidTopY, tubeR + 8, liquidTopY]}
        stroke="#1F5FAD"
        strokeWidth={1}
        dash={[4, 3]}
        opacity={hasLiquid && !isTilted ? 0.9 : 0}
        listening={false}
      />
    </Group>
  );
}
