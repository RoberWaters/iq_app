/**
 * Shared visual language for every Konva lab scene.
 *
 * Realistic/technical look: cool neutral wall, dark epoxy-resin bench,
 * borosilicate glass (clear centre, tinted thick walls, specular streaks),
 * brushed stainless steel and cast-iron hardware, liquids with depth.
 *
 * Everything here is pure data / prop builders — no React state — so any
 * bench can spread the result onto a Konva shape:
 *
 *   <Line points={pts} closed {...glassBodyFill(x0, x1)} />
 *
 * Gradient coordinates are in the shape's local space; for Lines/Rects drawn
 * with absolute points inside an un-offset Group that is the scene space.
 */

// ── Palette ────────────────────────────────────────────────────────────────
export const PALETTE = {
  wallTop: '#E4E8EC',
  wallBottom: '#C9D0D7',
  benchTop: '#2E3338',
  benchTopFar: '#3A4046',
  benchEdge: '#1C1F23',
  benchEdgeHi: '#4A5158',
  glassEdge: 'rgba(96, 122, 140, 0.95)',
  glassEdgeSoft: 'rgba(120, 146, 162, 0.55)',
  glassRim: '#C9D3DB',
  engrave: 'rgba(40, 52, 62, 0.85)',
  engraveText: '#2B3742',
  steelDark: '#6E7780',
  steelMid: '#AEB6BE',
  steelLight: '#EEF1F4',
  iron: '#3B4148',
  ironHi: '#59616A',
  plastic: '#E7EAED',
  labelOnBench: '#C3CBD3',
  labelOnWall: '#3F4A55',
};

// Font used for every engraved scale / label on the canvas.
export const MONO = 'IBM Plex Mono';
export const SANS = 'IBM Plex Sans';

// ── Colour utilities ──────────────────────────────────────────────────────
function parseColor(c) {
  if (!c) return { r: 230, g: 236, b: 240, a: 1 };
  if (typeof c !== 'string') return { r: 230, g: 236, b: 240, a: 1 };
  const s = c.trim();
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
    const n = parseInt(h.slice(0, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const [r, g, b, a = 1] = m[1].split(',').map((v) => parseFloat(v));
    return { r, g, b, a };
  }
  return { r: 230, g: 236, b: 240, a: 1 };
}

const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));

/** rgba() string with the given alpha. */
export function withAlpha(color, alpha) {
  const { r, g, b } = parseColor(color);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Mix towards black (amt < 0) or white (amt > 0); |amt| ≤ 1. */
export function shade(color, amt, alpha) {
  const { r, g, b, a } = parseColor(color);
  const t = amt < 0 ? 0 : 255;
  const k = Math.abs(amt);
  const rr = clamp255(r + (t - r) * k);
  const gg = clamp255(g + (t - g) * k);
  const bb = clamp255(b + (t - b) * k);
  return `rgba(${rr}, ${gg}, ${bb}, ${alpha ?? a})`;
}

/** Perceived lightness 0–1 (for choosing overlay strength on pale liquids). */
export function lightness(color) {
  const { r, g, b } = parseColor(color);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ── Gradient prop builders ────────────────────────────────────────────────
const hGrad = (x0, x1, stops, y = 0) => ({
  fillLinearGradientStartPoint: { x: x0, y },
  fillLinearGradientEndPoint: { x: x1, y },
  fillLinearGradientColorStops: stops,
});

const vGrad = (y0, y1, stops, x = 0) => ({
  fillLinearGradientStartPoint: { x, y: y0 },
  fillLinearGradientEndPoint: { x, y: y1 },
  fillLinearGradientColorStops: stops,
});

/**
 * Borosilicate glass body seen against a light wall: the walls read darker
 * and bluish (looking through more glass at grazing angles), the centre is
 * nearly clear. Use on the closed outline of any vessel.
 */
export function glassBodyFill(x0, x1) {
  return hGrad(x0, x1, [
    0, 'rgba(118, 150, 170, 0.42)',
    0.07, 'rgba(196, 218, 230, 0.26)',
    0.22, 'rgba(240, 248, 252, 0.10)',
    0.55, 'rgba(255, 255, 255, 0.05)',
    0.82, 'rgba(206, 224, 234, 0.16)',
    0.94, 'rgba(150, 178, 194, 0.32)',
    1, 'rgba(110, 140, 160, 0.48)',
  ]);
}

/** Stroke for glass outlines (thin, slightly blue-grey, not "line-art" black). */
export const glassStroke = {
  stroke: PALETTE.glassEdge,
  strokeWidth: 1.1,
  lineJoin: 'round',
  lineCap: 'round',
};

/** Inner wall line drawn ~2 px inside the outline to give the glass thickness. */
export const glassInnerStroke = {
  stroke: 'rgba(255, 255, 255, 0.55)',
  strokeWidth: 0.9,
  lineJoin: 'round',
  lineCap: 'round',
};

/**
 * Liquid column across [x0, x1]: darker and more saturated at the walls
 * (longer optical path), brighter in the middle. Works for pale liquids too.
 */
export function liquidBodyFill(color, x0, x1, alpha = 0.82) {
  const pale = lightness(color) > 0.86;
  const edgeDark = pale ? -0.16 : -0.3;
  return hGrad(x0, x1, [
    0, shade(color, edgeDark, Math.min(1, alpha + 0.1)),
    0.18, shade(color, edgeDark * 0.35, alpha),
    0.45, shade(color, 0.12, alpha * 0.9),
    0.7, shade(color, 0, alpha),
    1, shade(color, edgeDark * 1.1, Math.min(1, alpha + 0.12)),
  ]);
}

/** Vertical depth overlay for a liquid (darker towards the bottom). */
export function liquidDepthFill(y0, y1, color) {
  const pale = lightness(color) > 0.86;
  return vGrad(y0, y1, [
    0, 'rgba(255, 255, 255, 0.10)',
    0.5, 'rgba(0, 0, 0, 0)',
    1, `rgba(20, 30, 40, ${pale ? 0.10 : 0.22})`,
  ]);
}

/** Brushed stainless steel across a horizontal span (rods, plates). */
export function steelFillH(x0, x1) {
  return hGrad(x0, x1, [
    0, '#6F7881',
    0.18, '#C9D0D6',
    0.38, '#F2F4F6',
    0.55, '#B8C0C7',
    0.8, '#8E979F',
    1, '#5F6871',
  ]);
}

/** Brushed steel across a vertical span (horizontal bars, plate tops). */
export function steelFillV(y0, y1) {
  return vGrad(y0, y1, [
    0, '#F3F5F7',
    0.35, '#C7CED4',
    0.7, '#9AA3AB',
    1, '#6B747D',
  ]);
}

/** Powder-coated cast iron (stand base, heavy parts). */
export function ironFillV(y0, y1) {
  return vGrad(y0, y1, [
    0, '#5E666F',
    0.25, '#444B53',
    1, '#2A2F35',
  ]);
}

/** White enamel / ceramic housing (stirrer, balance) top-lit. */
export function housingFillV(y0, y1, base = '#E9ECEF') {
  return vGrad(y0, y1, [
    0, shade(base, 0.6),
    0.15, base,
    0.85, shade(base, -0.1),
    1, shade(base, -0.24),
  ]);
}

/** Dark anodised / plastic control panel. */
export function panelFillV(y0, y1) {
  return vGrad(y0, y1, [
    0, '#4A525B',
    0.12, '#353B42',
    1, '#22272C',
  ]);
}

/** Generic vertical gradient helper. */
export function vGradient(y0, y1, stops) {
  return vGrad(y0, y1, stops);
}

/** Generic horizontal gradient helper. */
export function hGradient(x0, x1, stops) {
  return hGrad(x0, x1, stops);
}

/** Radial glossy sphere (drops, knobs). */
export function sphereFill(r, color) {
  return {
    fillRadialGradientStartPoint: { x: -r * 0.35, y: -r * 0.4 },
    fillRadialGradientStartRadius: 0,
    fillRadialGradientEndPoint: { x: 0, y: 0 },
    fillRadialGradientEndRadius: r,
    fillRadialGradientColorStops: [
      0, shade(color, 0.75),
      0.35, shade(color, 0.05),
      1, shade(color, -0.35),
    ],
  };
}

/** Soft contact shadow (ambient occlusion) for an object standing on the bench. */
export function contactShadow(rx) {
  return {
    radiusX: rx,
    radiusY: Math.max(2.5, rx * 0.11),
    fillRadialGradientStartPoint: { x: 0, y: 0 },
    fillRadialGradientStartRadius: 0,
    fillRadialGradientEndPoint: { x: 0, y: 0 },
    fillRadialGradientEndRadius: rx,
    fillRadialGradientColorStops: [0, 'rgba(0,0,0,0.55)', 0.6, 'rgba(0,0,0,0.22)', 1, 'rgba(0,0,0,0)'],
    listening: false,
  };
}
