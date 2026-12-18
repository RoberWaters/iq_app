import { Group, Line, Rect } from 'react-konva';

/**
 * Aluminum foil wrapping around the sides of an Erlenmeyer flask,
 * leaving a vertical window in the front center so the student can
 * see the liquid and precipitate inside.
 *
 * Always rendered — visibility controlled via opacity (react-konva rule).
 *
 * Props:
 *   x          — center X of the flask (same as Erlenmeyer x)
 *   y          — Y position of the flask mouth (same as Erlenmeyer y)
 *   neckWidth  — width of the flask neck opening (default 30)
 *   visible    — controls opacity (true/false)
 *   coverage   — fraction of flask width covered by foil, 0–1 (default 0.65)
 */
export default function FoilCover({ x, y, neckWidth = 30, visible = true, coverage = 0.65 }) {
  const bodyWidth = 140;
  const bodyHeight = 120;
  const neckHeight = 40;
  const halfNeck = neckWidth / 2;
  const halfBody = bodyWidth / 2;
  const pad = 3;

  // The uncovered window is (1 - coverage) of the width, centered
  const windowFrac = 1 - coverage; // 0.35 by default

  // Half-width of the wrapped flask at a given Y. Follows the Erlenmeyer
  // silhouette (straight neck, 6 px shoulder fillet, conical body reaching
  // halfBody 4 px above the base) plus the foil thickness `pad`, so no glass
  // shows outside the foil.
  const shoulderR = 6;
  const halfWidthAt = (py) => {
    const neckBottom = y + neckHeight;
    if (py <= neckBottom - shoulderR) return halfNeck + pad;
    if (py <= neckBottom) {
      const t = (py - (neckBottom - shoulderR)) / shoulderR;
      return halfNeck + pad + shoulderR * (1 - Math.cos((Math.PI / 2) * t));
    }
    const bf = (py - neckBottom) / (bodyHeight - 4);
    return halfNeck + shoulderR + pad + (halfBody - halfNeck - shoulderR) * Math.min(1, bf);
  };

  // Window half-width at a given Y (the gap in the center)
  const windowHalfAt = (py) => halfWidthAt(py) * windowFrac;

  // Key Y positions
  const yTop = y - 2;
  const yNeck = y + neckHeight;
  const yBottom = y + neckHeight + bodyHeight + pad;

  // ── Left foil panel outline ──
  // Outer edge follows the flask left side; inner edge follows the window left edge
  const leftOutline = [
    // outer edge (top to bottom)
    x - halfNeck - pad, yTop,
    x - halfNeck - pad, yNeck - shoulderR,
    x - halfNeck - pad - shoulderR * 0.3, yNeck - shoulderR * 0.35,
    x - halfNeck - pad - shoulderR, yNeck,
    x - halfBody - pad, yBottom - pad - 4,
    x - (halfBody + pad - 3), yBottom,
    // inner edge (bottom to top)
    x - windowHalfAt(yBottom), yBottom,
    x - windowHalfAt(yNeck), yNeck,
    x - windowHalfAt(yTop), yTop,
  ];

  // ── Right foil panel outline ──
  const rightOutline = [
    // outer edge (top to bottom)
    x + halfNeck + pad, yTop,
    x + halfNeck + pad, yNeck - shoulderR,
    x + halfNeck + pad + shoulderR * 0.3, yNeck - shoulderR * 0.35,
    x + halfNeck + pad + shoulderR, yNeck,
    x + halfBody + pad, yBottom - pad - 4,
    x + (halfBody + pad - 3), yBottom,
    // inner edge (bottom to top)
    x + windowHalfAt(yBottom), yBottom,
    x + windowHalfAt(yNeck), yNeck,
    x + windowHalfAt(yTop), yTop,
  ];

  // ── Crinkle lines (horizontal) — on each panel ──
  const numCrinkles = 6;
  const crinkleLinesLeft = [];
  const crinkleLinesRight = [];
  for (let i = 1; i <= numCrinkles; i++) {
    const frac = i / (numCrinkles + 1);
    const cy = yTop + (yBottom - yTop) * frac;
    const hw = halfWidthAt(cy);
    const wh = windowHalfAt(cy);

    // Left panel: from -hw to -wh
    const ptsL = [];
    const panelW = hw - wh;
    const segs = Math.max(3, Math.floor(panelW / 10));
    for (let s = 0; s <= segs; s++) {
      const sx = x - hw + panelW * (s / segs);
      const sy = cy + (s % 2 === 0 ? -1.5 : 1.5);
      ptsL.push(sx, sy);
    }
    crinkleLinesLeft.push(ptsL);

    // Right panel: from +wh to +hw
    const ptsR = [];
    for (let s = 0; s <= segs; s++) {
      const sx = x + wh + panelW * (s / segs);
      const sy = cy + (s % 2 === 0 ? -1.5 : 1.5);
      ptsR.push(sx, sy);
    }
    crinkleLinesRight.push(ptsR);
  }

  // ── Vertical crinkle lines — one per panel ──
  const vertCrinkles = [];
  // Left panel — one line at ~middle of left panel
  for (const side of [-1, 1]) {
    const pts = [];
    const steps = 8;
    for (let s = 0; s <= steps; s++) {
      const vy = yTop + 6 + (yBottom - yTop - 12) * (s / steps);
      const hw = halfWidthAt(vy);
      const wh = windowHalfAt(vy);
      const mid = (hw + wh) / 2; // midpoint of panel
      const vx = x + side * mid;
      pts.push(vx + (s % 2 === 0 ? -1 : 1), vy);
    }
    if (pts.length >= 4) vertCrinkles.push(pts);
  }

  // Faceted bands between consecutive crinkle lines (alternating light /
  // shadow) — reads as crumpled aluminium rather than a flat grey shape.
  const bandsLeft = [];
  const bandsRight = [];
  for (let i = 0; i < crinkleLinesLeft.length - 1; i++) {
    const rev = (arr) => {
      const out = [];
      for (let k = arr.length - 2; k >= 0; k -= 2) out.push(arr[k], arr[k + 1]);
      return out;
    };
    const k = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(30,40,50,0.10)';
    bandsLeft.push({ pts: [...crinkleLinesLeft[i], ...rev(crinkleLinesLeft[i + 1])], fill: k });
    bandsRight.push({ pts: [...crinkleLinesRight[i], ...rev(crinkleLinesRight[i + 1])], fill: k });
  }

  // Anisotropic metallic sheen across each panel (gradient in scene space).
  const metalStops = [
    0, '#8C949B', 0.12, '#D5DBE0', 0.28, '#A6AEB5', 0.44, '#EEF1F4',
    0.6, '#B1B9C0', 0.78, '#DEE3E7', 1, '#949CA3',
  ];
  const leftX0 = x - halfBody - pad;
  const leftX1 = x - windowHalfAt(yBottom);
  const rightX0 = x + windowHalfAt(yBottom);
  const rightX1 = x + halfBody + pad;
  const metal = (x0, x1) => ({
    fillLinearGradientStartPoint: { x: x0, y: yTop },
    fillLinearGradientEndPoint: { x: x1, y: yBottom },
    fillLinearGradientColorStops: metalStops,
  });

  return (
    <Group opacity={visible ? 1 : 0} listening={false}>
      {/* Foil panels — opaque brushed aluminium */}
      <Line points={leftOutline} closed {...metal(leftX0, leftX1)} opacity={0.97} />
      <Line points={rightOutline} closed {...metal(rightX1, rightX0)} opacity={0.97} />

      {/* Crumple facets */}
      {bandsLeft.map((b, i) => (
        <Line key={`bl-${i}`} points={b.pts} closed fill={b.fill} />
      ))}
      {bandsRight.map((b, i) => (
        <Line key={`br-${i}`} points={b.pts} closed fill={b.fill} />
      ))}

      {/* Creases: bright ridge + soft shadow just below */}
      {crinkleLinesLeft.map((pts, i) => (
        <Group key={`hcl-${i}`}>
          <Line points={pts} stroke="rgba(255,255,255,0.8)" strokeWidth={0.8} lineJoin="round" />
          <Line points={pts} y={1.1} stroke="rgba(55,64,72,0.35)" strokeWidth={0.6} lineJoin="round" />
        </Group>
      ))}
      {crinkleLinesRight.map((pts, i) => (
        <Group key={`hcr-${i}`}>
          <Line points={pts} stroke="rgba(255,255,255,0.8)" strokeWidth={0.8} lineJoin="round" />
          <Line points={pts} y={1.1} stroke="rgba(55,64,72,0.35)" strokeWidth={0.6} lineJoin="round" />
        </Group>
      ))}
      {vertCrinkles.map((pts, i) => (
        <Group key={`vc-${i}`}>
          <Line points={pts} stroke="rgba(255,255,255,0.55)" strokeWidth={0.7} lineJoin="round" />
          <Line points={pts} x={1} stroke="rgba(55,64,72,0.28)" strokeWidth={0.6} lineJoin="round" />
        </Group>
      ))}

      {/* Specular band on the left panel, darker rim on the right (lit from upper-left) */}
      <Line
        points={[
          x - halfWidthAt(yNeck + 14) + 5, yNeck + 14,
          x - halfWidthAt(yBottom - 14) + 7, yBottom - 14,
        ]}
        stroke="rgba(255,255,255,0.55)" strokeWidth={3} lineCap="round"
      />
      <Line
        points={[
          x + halfWidthAt(yNeck + 14) - 4, yNeck + 14,
          x + halfWidthAt(yBottom - 14) - 5, yBottom - 14,
        ]}
        stroke="rgba(40,48,56,0.28)" strokeWidth={3} lineCap="round"
      />

      {/* Folded edges along the window (bright turned-over lip) */}
      <Line
        points={[x - windowHalfAt(yTop), yTop, x - windowHalfAt(yNeck), yNeck, x - windowHalfAt(yBottom), yBottom]}
        stroke="rgba(255,255,255,0.85)" strokeWidth={1.2} lineJoin="round"
      />
      <Line
        points={[x + windowHalfAt(yTop), yTop, x + windowHalfAt(yNeck), yNeck, x + windowHalfAt(yBottom), yBottom]}
        stroke="rgba(120,128,136,0.9)" strokeWidth={1} lineJoin="round"
      />

      {/* Panel outlines */}
      <Line points={leftOutline} closed stroke="rgba(92,100,108,0.85)" strokeWidth={0.9} lineJoin="round" />
      <Line points={rightOutline} closed stroke="rgba(92,100,108,0.85)" strokeWidth={0.9} lineJoin="round" />

      {/* Crimped rim around the mouth (both sides, gap in centre) */}
      <Line
        points={[
          x - halfNeck - pad - 1, yTop + 2,
          x - halfNeck - pad + 1, yTop - 1,
          x - windowHalfAt(yTop), yTop - 0.5,
        ]}
        tension={0.4}
        stroke="#C3CAD0" strokeWidth={2.2} lineCap="round" lineJoin="round"
      />
      <Line
        points={[
          x + windowHalfAt(yTop), yTop - 0.5,
          x + halfNeck + pad - 1, yTop - 1,
          x + halfNeck + pad + 1, yTop + 2,
        ]}
        tension={0.4}
        stroke="#A3ABB2" strokeWidth={2.2} lineCap="round" lineJoin="round"
      />
    </Group>
  );
}
