import { Group, Line, Rect, Ellipse, Text } from 'react-konva';
import LiquidFill from './LiquidFill';
import {
  PALETTE, MONO, glassBodyFill, glassStroke, glassInnerStroke, hGradient, contactShadow,
} from './labTheme';

/**
 * Erlenmeyer flask — realistic borosilicate look with graduations.
 *
 * Outline geometry (linear conical body) is preserved so that LiquidFill,
 * FoilCover, and IndicatorDiffusion remain in sync.
 */
export default function Erlenmeyer({
  x,
  y,
  liquidColor,
  fillLevel = 0.4,
  isStirring = false,
  stirSpeed = 3,
  capacity = 250,
  showGraduations = true,
}) {
  const bodyWidth = 140;
  const bodyHeight = 120;
  const neckWidth = 30;
  const neckHeight = 40;

  const halfBody = bodyWidth / 2;
  const halfNeck = neckWidth / 2;

  const neckBaseY = y + neckHeight;
  const bottomY = y + neckHeight + bodyHeight;

  // Smooth shoulder fillet between neck and body (small radius — does not
  // intrude into the linear-conical region used by LiquidFill).
  const shoulderR = 6;
  const shoulderSteps = 6;
  const leftShoulder = [];
  const rightShoulderRev = [];
  for (let i = 0; i <= shoulderSteps; i++) {
    const t = i / shoulderSteps;
    const ang = (Math.PI / 2) * t;
    const dx = (1 - Math.cos(ang)) * shoulderR;
    const sy = neckBaseY - shoulderR + Math.sin(ang) * shoulderR;
    leftShoulder.push(x - halfNeck - dx, sy);
  }
  for (let i = shoulderSteps; i >= 0; i--) {
    const t = i / shoulderSteps;
    const ang = (Math.PI / 2) * t;
    const dx = (1 - Math.cos(ang)) * shoulderR;
    const sy = neckBaseY - shoulderR + Math.sin(ang) * shoulderR;
    rightShoulderRev.push(x + halfNeck + dx, sy);
  }

  const glassOutline = [
    x - halfNeck, y + 2,
    x - halfNeck, neckBaseY - shoulderR,
    ...leftShoulder,
    x - halfBody, bottomY - 4,
    x - halfBody + 4, bottomY,
    x + halfBody - 4, bottomY,
    x + halfBody, bottomY - 4,
    ...rightShoulderRev,
    x + halfNeck, neckBaseY - shoulderR,
    x + halfNeck, y + 2,
  ];

  // Graduation marks: every (capacity / 5) mL up the body
  const gradCount = 4; // 4 minor + capacity
  const gradMarks = [];
  for (let i = 1; i <= gradCount; i++) {
    const frac = i / 5; // 0.2, 0.4, 0.6, 0.8 of body capacity
    const gy = bottomY - frac * bodyHeight;
    // width of body at this y (linear conical)
    const bodyT = (gy - neckBaseY) / bodyHeight;
    const w = halfNeck + (halfBody - halfNeck) * bodyT;
    const tickLen = i % 2 === 0 ? 6 : 4;
    // Tick straddles the inner wall so it reads as a graduation engraved on the glass
    gradMarks.push(
      <Line
        key={`tick-${i}`}
        points={[x + w - tickLen - 2, gy, x + w - 1.5, gy]}
        stroke={PALETTE.engrave}
        strokeWidth={i % 2 === 0 ? 1.1 : 0.7}
        listening={false}
      />
    );
    if (i % 2 === 0) {
      const ml = Math.round((capacity * frac) / 10) * 10;
      gradMarks.push(
        <Text
          key={`lbl-${i}`}
          x={x + w + 4}
          y={gy - 4}
          text={`${ml}`}
          fontSize={8.5}
          fill={PALETTE.engraveText}
          fontFamily={MONO}
          fontStyle="500"
          listening={false}
        />
      );
    }
  }

  // Inner wall (≈2 px inside the outline): gives the glass a visible thickness.
  const wall = 2.2;
  const innerOutline = [];
  for (let i = 0; i < glassOutline.length; i += 2) {
    const px = glassOutline[i];
    const py = glassOutline[i + 1];
    const dx = px < x ? wall : px > x ? -wall : 0;
    const dy = py >= bottomY - 4 ? -wall : 0;
    innerOutline.push(px + dx, py + dy);
  }

  return (
    <Group>
      {/* Contact shadow (ambient occlusion on the bench) */}
      <Ellipse x={x} y={bottomY + 1} {...contactShadow(halfBody + 6)} />

      {/* Glass body: tinted thick walls, clear centre */}
      <Line points={glassOutline} closed {...glassBodyFill(x - halfBody, x + halfBody)} />

      {/* Liquid fill */}
      <LiquidFill
        x={x}
        y={y}
        bodyWidth={bodyWidth}
        bodyHeight={bodyHeight}
        neckWidth={neckWidth}
        neckHeight={neckHeight}
        fillLevel={fillLevel}
        color={liquidColor}
        isStirring={isStirring}
        stirSpeed={stirSpeed}
      />

      {/* Thick moulded base: darker refraction band */}
      <Line
        points={[
          x - halfBody + 3, bottomY - 4,
          x + halfBody - 3, bottomY - 4,
          x + halfBody - 6, bottomY - 0.5,
          x - halfBody + 6, bottomY - 0.5,
        ]}
        closed
        fill="rgba(90, 120, 140, 0.28)"
        listening={false}
      />

      {/* White enamel graduation scale (right side) */}
      {showGraduations && gradMarks}

      {/* Inner wall line + outer outline */}
      <Line points={innerOutline} closed {...glassInnerStroke} opacity={0.7} listening={false} />
      <Line points={glassOutline} closed {...glassStroke} listening={false} />

      {/* Main specular streak (left), following the conical wall */}
      <Line
        points={[
          x - halfNeck + 3.5, y + 7,
          x - halfNeck + 3.2, neckBaseY - 4,
          x - halfBody + 15, bottomY - 20,
        ]}
        stroke="white"
        strokeWidth={3.2}
        opacity={0.6}
        lineCap="round"
        lineJoin="round"
        tension={0.35}
        listening={false}
      />
      <Line
        points={[
          x - halfNeck + 7, neckBaseY + 8,
          x - halfBody + 26, bottomY - 26,
        ]}
        stroke="white"
        strokeWidth={1}
        opacity={0.35}
        lineCap="round"
        listening={false}
      />
      {/* Right-hand rim light */}
      <Line
        points={[
          x + halfNeck - 2.5, y + 8,
          x + halfNeck - 2.5, neckBaseY - 6,
          x + halfBody - 5, bottomY - 10,
        ]}
        stroke="white"
        strokeWidth={1.4}
        opacity={0.3}
        lineCap="round"
        lineJoin="round"
        tension={0.3}
        listening={false}
      />

      {/* Beaded lip (rolled rim) */}
      <Rect
        x={x - halfNeck - 3.5}
        y={y - 2}
        width={neckWidth + 7}
        height={5}
        cornerRadius={2.5}
        {...hGradient(x - halfNeck - 3.5, x + halfNeck + 3.5, [
          0, 'rgba(120,150,168,0.9)',
          0.25, 'rgba(236,244,248,0.95)',
          0.55, 'rgba(200,216,226,0.9)',
          1, 'rgba(110,140,158,0.9)',
        ])}
        stroke={PALETTE.glassEdge}
        strokeWidth={0.8}
        listening={false}
      />
    </Group>
  );
}
