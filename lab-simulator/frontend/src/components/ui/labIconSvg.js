/**
 * High-fidelity lab equipment renders as standalone SVG documents.
 *
 * One source for both the shelf (<LabIcon/>, as an <img>) and the S2 bench
 * (Konva <Image/> via useLabIconImage). 48×48 viewBox, light from the upper
 * left: borosilicate glass with thick tinted walls, specular streaks and
 * enamel graduations; brushed steel; amber glass for light-sensitive
 * reagents; clean paper labels with a colour-coded hazard stripe.
 *
 * Each SVG is its own document (data URI), so gradient ids never collide.
 */

const V = 48;

// ── Shared definitions ─────────────────────────────────────────────────────
const DEFS = `
<linearGradient id="gl" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#5D7486" stop-opacity="0.62"/>
  <stop offset="0.07" stop-color="#B9CAD6" stop-opacity="0.5"/>
  <stop offset="0.2" stop-color="#FFFFFF" stop-opacity="0.55"/>
  <stop offset="0.45" stop-color="#E9F0F5" stop-opacity="0.3"/>
  <stop offset="0.75" stop-color="#CFDCE5" stop-opacity="0.34"/>
  <stop offset="0.93" stop-color="#7F96A7" stop-opacity="0.55"/>
  <stop offset="1" stop-color="#4C6273" stop-opacity="0.7"/>
</linearGradient>
<radialGradient id="glr" cx="0.36" cy="0.34" r="0.75">
  <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.7"/>
  <stop offset="0.35" stop-color="#E6EEF3" stop-opacity="0.32"/>
  <stop offset="0.8" stop-color="#A9BBC8" stop-opacity="0.4"/>
  <stop offset="1" stop-color="#5A7183" stop-opacity="0.7"/>
</radialGradient>
<linearGradient id="st" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#6C757E"/>
  <stop offset="0.25" stop-color="#C9D0D6"/>
  <stop offset="0.45" stop-color="#F4F6F8"/>
  <stop offset="0.7" stop-color="#A7B0B8"/>
  <stop offset="1" stop-color="#626B74"/>
</linearGradient>
<linearGradient id="stv" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#F1F4F6"/>
  <stop offset="0.5" stop-color="#B9C1C8"/>
  <stop offset="1" stop-color="#7A838C"/>
</linearGradient>
<linearGradient id="am" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#3F1E06"/>
  <stop offset="0.16" stop-color="#8A4E16"/>
  <stop offset="0.3" stop-color="#C98A42"/>
  <stop offset="0.55" stop-color="#9A5A1C"/>
  <stop offset="0.85" stop-color="#6A3510"/>
  <stop offset="1" stop-color="#3A1A05"/>
</linearGradient>
<linearGradient id="cap" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#14181C"/>
  <stop offset="0.3" stop-color="#4A525A"/>
  <stop offset="0.55" stop-color="#2A3036"/>
  <stop offset="1" stop-color="#101316"/>
</linearGradient>
<linearGradient id="lbl" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#D9DDE0"/>
  <stop offset="0.3" stop-color="#FFFFFF"/>
  <stop offset="0.8" stop-color="#F1F3F4"/>
  <stop offset="1" stop-color="#C9CED2"/>
</linearGradient>
<radialGradient id="sh" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#000" stop-opacity="0.38"/>
  <stop offset="1" stop-color="#000" stop-opacity="0"/>
</radialGradient>`;

const EDGE = '#3F5363';
const ENAMEL = '#FFFFFF';

function doc(inner, size, extraDefs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${V} ${V}" width="${size}" height="${size}"><defs>${DEFS}${extraDefs}</defs>${inner}</svg>`;
}

const shadow = (cx, cy, rx, ry = 1.6) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#sh)"/>`;

// Specular streak (white, soft) along a polyline.
const streak = (d, w = 1.3, o = 0.75) =>
  `<path d="${d}" fill="none" stroke="#FFFFFF" stroke-width="${w}" stroke-linecap="round" stroke-opacity="${o}"/>`;

// Liquid fill with a darker bottom and a lighter concave meniscus line.
function liquidGrad(id, color, alpha = 0.78) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="${color}" stop-opacity="${Math.min(1, alpha + 0.15)}"/>
    <stop offset="0.3" stop-color="${color}" stop-opacity="${alpha * 0.6}"/>
    <stop offset="0.7" stop-color="${color}" stop-opacity="${alpha * 0.75}"/>
    <stop offset="1" stop-color="${color}" stop-opacity="${Math.min(1, alpha + 0.2)}"/>
  </linearGradient>`;
}

// ── Glassware ──────────────────────────────────────────────────────────────
const erlenmeyer = (s) => doc(`
  ${shadow(24, 43.4, 17.5)}
  <path d="M21 6 L21 17 L8.3 39.8 Q7 42.7 10.2 43 L37.8 43 Q41 42.7 39.7 39.8 L27 17 L27 6 Z" fill="url(#gl)"/>
  <path d="M9.6 40.6 Q9.2 41.9 10.6 42 L37.4 42 Q38.8 41.9 38.4 40.6" fill="#8EA3B3" fill-opacity="0.35"/>
  <rect x="25.2" y="27.5" width="7.5" height="4.6" rx="0.6" fill="#FFFFFF" fill-opacity="0.72" transform="rotate(0)"/>
  <g stroke="${ENAMEL}" stroke-width="0.7" stroke-opacity="0.95">
    <line x1="18" y1="34" x2="21.5" y2="34"/><line x1="16.9" y1="36" x2="19.4" y2="36"/>
    <line x1="15.8" y1="38" x2="19.6" y2="38"/><line x1="19.2" y1="30" x2="21.8" y2="30"/>
  </g>
  <path d="M21 6 L21 17 L8.3 39.8 Q7 42.7 10.2 43 L37.8 43 Q41 42.7 39.7 39.8 L27 17 L27 6" fill="none" stroke="${EDGE}" stroke-width="0.95" stroke-linejoin="round"/>
  <path d="M22.1 7 L22.1 17.4 L9.9 39.6" fill="none" stroke="#FFFFFF" stroke-width="0.5" stroke-opacity="0.6"/>
  ${streak('M23 8.5 L23 15.5', 1.1, 0.85)}
  ${streak('M19.6 20.5 L12.4 33.6', 1.5, 0.7)}
  ${streak('M30.5 24 L35.8 33.8', 0.7, 0.35)}
  <rect x="19.6" y="4.2" width="8.8" height="2.2" rx="1.1" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.8"/>`, s);

const flask = (s) => doc(`
  ${shadow(24, 44, 11)}
  <path d="M21 6 L21 16.9 A13.7 13.7 0 1 0 27 16.9 L27 6 Z" fill="url(#glr)"/>
  <path d="M21 6 L21 16.9 A13.7 13.7 0 1 0 27 16.9 L27 6 Z" fill="url(#gl)" fill-opacity="0.5"/>
  <path d="M21 6 L21 16.9 A13.7 13.7 0 1 0 27 16.9 L27 6" fill="none" stroke="${EDGE}" stroke-width="0.95"/>
  <ellipse cx="24" cy="42.6" rx="5.4" ry="0.9" fill="#7D93A4" fill-opacity="0.45"/>
  <path d="M14.4 24 A11.8 11.8 0 0 0 13 35" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-opacity="0.75"/>
  ${streak('M23 8.5 L23 15.5', 1.1, 0.85)}
  ${streak('M33.6 33 A11 11 0 0 1 29 38.6', 0.7, 0.35)}
  <rect x="19.6" y="4.2" width="8.8" height="2.2" rx="1.1" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.8"/>`, s);

const burette = (s) => doc(`
  ${shadow(24, 46.6, 4)}
  <rect x="21" y="2.5" width="6" height="32.5" rx="0.8" fill="url(#gl)"/>
  <rect x="21.7" y="3" width="1.7" height="31.5" fill="#FFFFFF" fill-opacity="0.9"/>
  <rect x="22.25" y="3" width="0.55" height="31.5" fill="#2F5D8C"/>
  <g stroke="#1F262E" stroke-opacity="0.85">
    ${Array.from({ length: 16 }, (_, i) => {
      const y = 5 + i * 1.85;
      const major = i % 4 === 0;
      return `<line x1="${major ? 24 : 24.8}" y1="${y.toFixed(2)}" x2="27" y2="${y.toFixed(2)}" stroke-width="${major ? 0.45 : 0.3}"/>`;
    }).join('')}
  </g>
  <rect x="21" y="2.5" width="6" height="32.5" rx="0.8" fill="none" stroke="${EDGE}" stroke-width="0.85"/>
  ${streak('M26 4 L26 33.5', 0.6, 0.55)}
  <path d="M21.2 35 L22.6 37.2 L25.4 37.2 L26.8 35 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.7"/>
  <rect x="20.6" y="37" width="6.8" height="3.2" rx="1" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.7"/>
  <rect x="14.5" y="37.7" width="19" height="1.8" rx="0.9" fill="#E8EBEE" stroke="#8E99A3" stroke-width="0.5"/>
  <rect x="13.2" y="36.6" width="3" height="4" rx="0.8" fill="url(#cap)"/>
  <path d="M23 40.2 L23.4 45.6 L24.6 45.6 L25 40.2 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.6"/>
  <rect x="20.4" y="2" width="7.2" height="1.4" rx="0.7" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.6"/>`, s);

const graduatedCyl = (s) => doc(`
  ${shadow(24, 44.6, 15)}
  <path d="M10.5 41 L37.5 41 L39.5 44.2 L8.5 44.2 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.8" stroke-linejoin="round"/>
  <path d="M10.5 41 L37.5 41" stroke="#FFFFFF" stroke-width="0.6" stroke-opacity="0.8"/>
  <rect x="17" y="6" width="14" height="35.2" fill="url(#gl)"/>
  <defs>${liquidGrad('lq', '#9FC1D8', 0.55)}</defs>
  <rect x="17.6" y="22" width="12.8" height="18.6" fill="url(#lq)"/>
  <path d="M17.6 22 Q24 24.2 30.4 22" fill="none" stroke="#4E7490" stroke-width="0.7" stroke-opacity="0.75"/>
  <g stroke="${ENAMEL}" stroke-opacity="0.95">
    ${Array.from({ length: 13 }, (_, i) => {
      const y = 9 + i * 2.55;
      const major = i % 2 === 0;
      return `<line x1="${major ? 21 : 22.5}" y1="${y.toFixed(2)}" x2="${major ? 27 : 25.5}" y2="${y.toFixed(2)}" stroke-width="${major ? 0.6 : 0.4}"/>`;
    }).join('')}
  </g>
  <g stroke="#1F262E" stroke-opacity="0.6" stroke-width="0.25">
    ${Array.from({ length: 13 }, (_, i) => `<line x1="21" y1="${(9.45 + i * 2.55).toFixed(2)}" x2="${i % 2 === 0 ? 27 : 25.5}" y2="${(9.45 + i * 2.55).toFixed(2)}"/>`).join('')}
  </g>
  <rect x="17" y="6" width="14" height="35.2" fill="none" stroke="${EDGE}" stroke-width="0.9"/>
  ${streak('M18.6 8 L18.6 39.5', 1.3, 0.75)}
  ${streak('M29.4 8 L29.4 39.5', 0.6, 0.4)}
  <path d="M16.2 6.2 L31.8 6.2 L31.8 4.8 L17.4 4.8 Q15.4 4.8 14.6 3.6 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.8" stroke-linejoin="round"/>`, s);

const pipette = (s) => doc(`
  ${shadow(24, 47.2, 3)}
  <rect x="23.1" y="1" width="1.8" height="15.5" rx="0.6" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.6"/>
  <rect x="22.9" y="3" width="2.2" height="1.6" fill="#2F7A6A" fill-opacity="0.9"/>
  <ellipse cx="24" cy="10" rx="1.3" ry="0.35" fill="none" stroke="#1F262E" stroke-width="0.4"/>
  <path d="M23.1 16.3 C19.4 18 19.2 21 19.2 24 C19.2 27.4 19.6 30 23.2 31.8 L24.8 31.8 C28.4 30 28.8 27.4 28.8 24 C28.8 21 28.6 18 24.9 16.3 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.8"/>
  <rect x="21.4" y="21.2" width="5.2" height="3.6" rx="0.4" fill="#FFFFFF" fill-opacity="0.75"/>
  <line x1="22.2" y1="22.3" x2="25.8" y2="22.3" stroke="#1F262E" stroke-width="0.35"/>
  <line x1="22.2" y1="23.7" x2="25" y2="23.7" stroke="#1F262E" stroke-width="0.3"/>
  ${streak('M20.7 19.4 C20.2 22 20.2 26 20.9 28.4', 1.1, 0.8)}
  <path d="M23.2 31.8 L23.3 43.5 L23.8 46.6 L24.2 46.6 L24.7 43.5 L24.8 31.8 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.6" stroke-linejoin="round"/>
  ${streak('M23.7 2.5 L23.7 15', 0.45, 0.8)}`, s);

const pipetteGrad = (s) => doc(`
  ${shadow(24, 47.2, 3)}
  <path d="M22.4 1.5 L25.6 1.5 L25.6 41.5 L24.6 46.4 L23.4 46.4 L22.4 41.5 Z" fill="url(#gl)"/>
  <rect x="22.3" y="3.2" width="3.4" height="1.4" fill="#B98A2E"/>
  <rect x="22.3" y="5" width="3.4" height="0.6" fill="#B98A2E"/>
  <g stroke="#1F262E" stroke-opacity="0.85">
    ${Array.from({ length: 20 }, (_, i) => {
      const y = 8 + i * 1.65;
      const major = i % 5 === 0;
      return `<line x1="${major ? 22.6 : 23.6}" y1="${y.toFixed(2)}" x2="25.5" y2="${y.toFixed(2)}" stroke-width="${major ? 0.4 : 0.25}"/>`;
    }).join('')}
  </g>
  <path d="M22.4 1.5 L25.6 1.5 L25.6 41.5 L24.6 46.4 L23.4 46.4 L22.4 41.5 Z" fill="none" stroke="${EDGE}" stroke-width="0.7" stroke-linejoin="round"/>
  ${streak('M23.1 2.5 L23.1 41', 0.6, 0.85)}`, s);

const beaker = (s) => doc(`
  ${shadow(24, 43.6, 15)}
  <path d="M11 9 L11 40.6 Q11 43 13.4 43 L34.6 43 Q37 43 37 40.6 L37 9 Z" fill="url(#gl)"/>
  <path d="M12 41 Q12 42 13.4 42 L34.6 42 Q36 42 36 41" fill="#8EA3B3" fill-opacity="0.35"/>
  <rect x="14" y="28" width="9" height="5.2" rx="0.6" fill="#FFFFFF" fill-opacity="0.7"/>
  <g stroke="${ENAMEL}" stroke-opacity="0.95">
    ${[15, 20, 25, 30, 35].map((y, i) => `<line x1="${i % 2 ? 29 : 27}" y1="${y}" x2="34" y2="${y}" stroke-width="0.7"/>`).join('')}
  </g>
  <g stroke="#1F262E" stroke-opacity="0.55" stroke-width="0.25">
    ${[15.4, 20.4, 25.4, 30.4, 35.4].map((y, i) => `<line x1="${i % 2 ? 29 : 27}" y1="${y}" x2="34" y2="${y}"/>`).join('')}
  </g>
  <path d="M11 9 L11 40.6 Q11 43 13.4 43 L34.6 43 Q37 43 37 40.6 L37 9" fill="none" stroke="${EDGE}" stroke-width="0.95"/>
  <path d="M9.4 8.2 Q10.4 7.2 12 7.6 L36.2 7.6 Q37.8 7.8 37.8 9 L37 9.6 L11 9.6 Q9.8 9.6 9.4 8.2 Z" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.8"/>
  ${streak('M13 11.5 L13 39.5', 1.6, 0.72)}
  ${streak('M35 11.5 L35 39.5', 0.6, 0.35)}`, s);

const volFlask = (s) => doc(`
  ${shadow(24, 44.6, 10.5)}
  <path d="M22.4 5.5 L22.4 25.2 C15 26.4 12.6 31 12.6 35.4 C12.6 39.2 14.6 43.4 18 43.6 L30 43.6 C33.4 43.4 35.4 39.2 35.4 35.4 C35.4 31 33 26.4 25.6 25.2 L25.6 5.5 Z" fill="url(#glr)"/>
  <path d="M22.4 5.5 L22.4 25.2 C15 26.4 12.6 31 12.6 35.4 C12.6 39.2 14.6 43.4 18 43.6 L30 43.6 C33.4 43.4 35.4 39.2 35.4 35.4 C35.4 31 33 26.4 25.6 25.2 L25.6 5.5" fill="none" stroke="${EDGE}" stroke-width="0.9"/>
  <ellipse cx="24" cy="13.5" rx="1.75" ry="0.45" fill="none" stroke="#1F262E" stroke-width="0.45"/>
  <rect x="20.2" y="33" width="7.6" height="4.4" rx="0.5" fill="#FFFFFF" fill-opacity="0.75"/>
  <line x1="21.2" y1="34.4" x2="26.8" y2="34.4" stroke="#1F262E" stroke-width="0.35"/>
  <line x1="21.2" y1="35.9" x2="25.4" y2="35.9" stroke="#1F262E" stroke-width="0.3"/>
  ${streak('M15.6 31 C14.4 33.4 14.4 37 15.4 39.4', 1.5, 0.75)}
  ${streak('M23.2 7 L23.2 24', 0.7, 0.85)}
  <path d="M21.6 5.6 L26.4 5.6 L26 1.8 Q24 1 22 1.8 Z" fill="#2F5D8C" stroke="#1C3B5C" stroke-width="0.6"/>
  <path d="M22.6 2.4 L22.8 5.2" stroke="#FFFFFF" stroke-width="0.5" stroke-opacity="0.5"/>`, s);

const condenser = (s) => doc(`
  ${shadow(24, 47, 5)}
  <rect x="18" y="7" width="12" height="33" rx="2.4" fill="url(#gl)"/>
  <path d="M24 5 L24 42" stroke="#8EA3B3" stroke-width="2.6" stroke-opacity="0.35"/>
  ${[11, 16.5, 22, 27.5, 33].map((y) => `<ellipse cx="24" cy="${y + 2.5}" rx="3.4" ry="2.4" fill="#FFFFFF" fill-opacity="0.25" stroke="${EDGE}" stroke-width="0.6"/>`).join('')}
  <rect x="18" y="7" width="12" height="33" rx="2.4" fill="none" stroke="${EDGE}" stroke-width="0.9"/>
  <path d="M30 10 L35.5 10 M30 12.6 L35.5 12.6" stroke="${EDGE}" stroke-width="0.7"/>
  <rect x="35" y="9.4" width="3.2" height="3.8" rx="0.6" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.6"/>
  <path d="M18 35 L12.5 35 M18 37.6 L12.5 37.6" stroke="${EDGE}" stroke-width="0.7"/>
  <rect x="9.8" y="34.4" width="3.2" height="3.8" rx="0.6" fill="url(#gl)" stroke="${EDGE}" stroke-width="0.6"/>
  <path d="M21.6 40 L22.6 46.4 L25.4 46.4 L26.4 40 Z" fill="#E7ECEF" fill-opacity="0.85" stroke="${EDGE}" stroke-width="0.7"/>
  <path d="M21.2 2 L26.8 2 L26.2 7 L21.8 7 Z" fill="#E7ECEF" fill-opacity="0.85" stroke="${EDGE}" stroke-width="0.7"/>
  ${streak('M19.6 9 L19.6 38', 1.2, 0.75)}`, s);

// ── Instruments ────────────────────────────────────────────────────────────
const balance = (s) => doc(`
  ${shadow(24, 45.2, 21, 1.8)}
  <path d="M4 36.5 L44 36.5 L45 43.4 Q45 44.4 44 44.4 L4 44.4 Q3 44.4 3 43.4 Z" fill="url(#stv)" stroke="#5B656E" stroke-width="0.7"/>
  <path d="M4 36.5 L44 36.5" stroke="#FFFFFF" stroke-width="0.6" stroke-opacity="0.9"/>
  <rect x="16" y="38.4" width="16" height="4.4" rx="0.6" fill="#0B0F0D" stroke="#2A3036" stroke-width="0.5"/>
  <text x="31" y="41.9" font-family="IBM Plex Mono, monospace" font-size="3.2" fill="#7CF0A6" text-anchor="end">0.0000 g</text>
  <circle cx="8.5" cy="40.6" r="1.2" fill="url(#cap)"/><circle cx="12" cy="40.6" r="1.2" fill="url(#cap)"/>
  <circle cx="36" cy="40.6" r="1.2" fill="url(#cap)"/><circle cx="39.5" cy="40.6" r="1.2" fill="url(#cap)"/>
  <rect x="6.5" y="7" width="35" height="29.5" fill="url(#gl)" fill-opacity="0.75"/>
  <rect x="6.5" y="7" width="35" height="29.5" fill="none" stroke="#5B656E" stroke-width="1.1"/>
  <line x1="24" y1="7" x2="24" y2="36.5" stroke="#5B656E" stroke-width="0.6" stroke-opacity="0.6"/>
  <rect x="5.8" y="5.4" width="36.4" height="2.2" rx="0.5" fill="url(#stv)" stroke="#5B656E" stroke-width="0.6"/>
  <rect x="21" y="33.2" width="6" height="3.3" fill="url(#st)"/>
  <ellipse cx="24" cy="33.2" rx="9" ry="1.6" fill="url(#st)" stroke="#5B656E" stroke-width="0.5"/>
  <path d="M19.5 32.6 L28.5 32.6 L27.6 31.4 L20.4 31.4 Z" fill="#F7F4EC" stroke="#BDB6A6" stroke-width="0.3"/>
  ${streak('M9 9.5 L9 34', 1.2, 0.7)}
  ${streak('M26.5 9.5 L26.5 34', 0.7, 0.45)}`, s);

const foil = (s) => doc(`
  ${shadow(24, 42.2, 19)}
  <defs>
    <linearGradient id="al" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#F7F9FA"/><stop offset="0.25" stop-color="#B9C0C6"/>
      <stop offset="0.45" stop-color="#EEF1F3"/><stop offset="0.7" stop-color="#9DA6AE"/>
      <stop offset="1" stop-color="#DDE2E6"/>
    </linearGradient>
  </defs>
  <path d="M15 14 L41 12.6 L42.4 39.6 L16.4 41 Z" fill="url(#al)" stroke="#7D8790" stroke-width="0.6"/>
  <path d="M22 13.8 L23.6 40.6 M30 13.2 L31 40.2 M36 12.9 L37.3 39.9" stroke="#FFFFFF" stroke-width="0.5" stroke-opacity="0.6"/>
  <path d="M19 22 L28 20.6 L34 24 L40.8 22.4 M18.4 31 L26 33.2 L33 30.6 L41.6 32" stroke="#7D8790" stroke-width="0.35" stroke-opacity="0.55" fill="none"/>
  <rect x="6" y="10.5" width="11" height="31" rx="5.5" fill="url(#st)" stroke="#6C757E" stroke-width="0.6"/>
  <ellipse cx="11.5" cy="11.6" rx="5.4" ry="1.3" fill="#E4E8EB" stroke="#6C757E" stroke-width="0.5"/>
  <ellipse cx="11.5" cy="11.6" rx="1.8" ry="0.45" fill="#8A7A5E"/>`, s);

// ── Bottles ────────────────────────────────────────────────────────────────
// glass: 'clear' | 'amber'; stripe: hazard colour code; liquid: fill colour
function bottle(s, { glass = 'clear', stripe = '#5B6672', liquid = null, capFill = 'url(#cap)' }) {
  const body = 'M14 17.5 Q14 14.6 17.6 13.6 L20.4 12.8 L20.4 9 L27.6 9 L27.6 12.8 L30.4 13.6 Q34 14.6 34 17.5 L34 41.4 Q34 43.6 31.8 43.6 L16.2 43.6 Q14 43.6 14 41.4 Z';
  const glassFill = glass === 'amber' ? 'url(#am)' : 'url(#gl)';
  const liq = liquid
    ? `<defs>${liquidGrad('lq', liquid, glass === 'amber' ? 0.3 : 0.5)}</defs>
       <path d="M15 21 L33 21 L33 41.2 Q33 42.6 31.6 42.6 L16.4 42.6 Q15 42.6 15 41.2 Z" fill="url(#lq)"/>
       <path d="M15 21 Q24 22.4 33 21" fill="none" stroke="#FFFFFF" stroke-width="0.5" stroke-opacity="0.55"/>`
    : '';
  return doc(`
    ${shadow(24, 44, 12)}
    <path d="${body}" fill="${glassFill}" ${glass === 'amber' ? 'fill-opacity="0.95"' : ''}/>
    ${liq}
    <path d="${body}" fill="none" stroke="${glass === 'amber' ? '#2E1504' : EDGE}" stroke-width="0.9" stroke-linejoin="round"/>
    <rect x="16.2" y="23" width="15.6" height="13.5" rx="0.6" fill="url(#lbl)" stroke="#AEB5BB" stroke-width="0.35"/>
    <rect x="16.2" y="23" width="15.6" height="2.6" fill="${stripe}"/>
    <line x1="18" y1="28.3" x2="30" y2="28.3" stroke="#1F262E" stroke-width="0.7"/>
    <line x1="18" y1="30.4" x2="27.5" y2="30.4" stroke="#5B6672" stroke-width="0.4"/>
    <line x1="18" y1="32.1" x2="25.5" y2="32.1" stroke="#5B6672" stroke-width="0.4"/>
    <rect x="27.4" y="31.2" width="3" height="3" fill="none" stroke="${stripe}" stroke-width="0.45" transform="rotate(45 28.9 32.7)"/>
    ${streak('M16.2 18 L16.2 22 M16.2 37.4 L16.2 41.4', 1.3, glass === 'amber' ? 0.5 : 0.8)}
    ${streak('M32.2 18 L32.2 41', 0.5, 0.35)}
    <rect x="19.4" y="3.6" width="9.2" height="6" rx="0.9" fill="${capFill}"/>
    <g stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="0.4">
      <line x1="20.6" y1="4.2" x2="20.6" y2="9"/><line x1="22.2" y1="4.2" x2="22.2" y2="9"/>
      <line x1="23.8" y1="4.2" x2="23.8" y2="9"/><line x1="25.4" y1="4.2" x2="25.4" y2="9"/>
      <line x1="27" y1="4.2" x2="27" y2="9"/>
    </g>`, s);
}

function dropperBottle(s, { stripe = '#5B4E9C', liquid = '#6A4A2A' }) {
  const body = 'M15.5 22 Q15.5 18.6 19.4 17.6 L21.4 17.2 L21.4 14.6 L26.6 14.6 L26.6 17.2 L28.6 17.6 Q32.5 18.6 32.5 22 L32.5 41.6 Q32.5 43.6 30.5 43.6 L17.5 43.6 Q15.5 43.6 15.5 41.6 Z';
  return doc(`
    ${shadow(24, 44, 10)}
    <defs>${liquidGrad('lq', liquid, 0.35)}</defs>
    <path d="${body}" fill="url(#am)" fill-opacity="0.95"/>
    <path d="M16.5 26 L31.5 26 L31.5 41.4 Q31.5 42.6 30.3 42.6 L17.7 42.6 Q16.5 42.6 16.5 41.4 Z" fill="url(#lq)"/>
    <path d="${body}" fill="none" stroke="#2E1504" stroke-width="0.9" stroke-linejoin="round"/>
    <rect x="17.4" y="28" width="13.2" height="10.5" rx="0.6" fill="url(#lbl)" stroke="#AEB5BB" stroke-width="0.35"/>
    <rect x="17.4" y="28" width="13.2" height="2.2" fill="${stripe}"/>
    <line x1="19" y1="32.4" x2="29" y2="32.4" stroke="#1F262E" stroke-width="0.6"/>
    <line x1="19" y1="34.3" x2="26.5" y2="34.3" stroke="#5B6672" stroke-width="0.4"/>
    <line x1="19" y1="36" x2="25" y2="36" stroke="#5B6672" stroke-width="0.4"/>
    ${streak('M17.6 22.5 L17.6 26.5 M17.6 39 L17.6 41.6', 1.1, 0.5)}
    <rect x="20.2" y="11" width="7.6" height="4" rx="0.6" fill="#ECEFF1" stroke="#9AA3AB" stroke-width="0.4"/>
    <path d="M21.4 11.2 C21 7.4 21.6 3.4 24 3 C26.4 3.4 27 7.4 26.6 11.2 Z" fill="url(#cap)"/>
    <path d="M22.4 9.6 C22.2 7 22.6 5 23.6 4.4" stroke="#FFFFFF" stroke-width="0.5" stroke-opacity="0.35" fill="none"/>`, s);
}

function jar(s, { content = '#F1E6C4', lid = 'url(#st)', grain = false }) {
  return doc(`
    ${shadow(24, 44, 14)}
    <path d="M11.5 16 L36.5 16 L36.5 41.2 Q36.5 43.6 34 43.6 L14 43.6 Q11.5 43.6 11.5 41.2 Z" fill="url(#gl)"/>
    <path d="M12.4 27 Q24 25 35.6 27.4 L35.6 41 Q35.6 42.6 34 42.6 L14 42.6 Q12.4 42.6 12.4 41 Z" fill="${content}"/>
    ${grain ? `<g fill="#FFFFFF" fill-opacity="0.85">${Array.from({ length: 22 }, (_, i) => `<circle cx="${(14 + ((i * 7.3) % 21)).toFixed(1)}" cy="${(28.5 + ((i * 3.7) % 13)).toFixed(1)}" r="0.45"/>`).join('')}</g>` : `<path d="M12.4 27 Q24 25 35.6 27.4" fill="none" stroke="#FFFFFF" stroke-width="0.7" stroke-opacity="0.8"/>`}
    <path d="M12.4 27 L12.4 41 Q12.4 42.6 14 42.6 L34 42.6" fill="none" stroke="#000" stroke-opacity="0.12" stroke-width="1.2"/>
    <path d="M11.5 16 L36.5 16 L36.5 41.2 Q36.5 43.6 34 43.6 L14 43.6 Q11.5 43.6 11.5 41.2 Z" fill="none" stroke="${EDGE}" stroke-width="0.9"/>
    <rect x="15" y="30" width="18" height="9" rx="0.5" fill="url(#lbl)" stroke="#AEB5BB" stroke-width="0.35"/>
    <rect x="15" y="30" width="18" height="2" fill="#2F7A6A"/>
    <line x1="17" y1="34.2" x2="30.5" y2="34.2" stroke="#1F262E" stroke-width="0.6"/>
    <line x1="17" y1="36.3" x2="27" y2="36.3" stroke="#5B6672" stroke-width="0.4"/>
    ${streak('M13.6 18 L13.6 28', 1.4, 0.75)}
    <rect x="10.4" y="10" width="27.2" height="6.4" rx="1" fill="${lid}" stroke="#5B656E" stroke-width="0.6"/>
    <line x1="10.8" y1="12" x2="37.2" y2="12" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="0.4"/>`, s);
}

const saltBag = (s) => doc(`
  ${shadow(24, 44, 14)}
  <defs><linearGradient id="bag" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#C9CED3"/><stop offset="0.25" stop-color="#F7F8F9"/>
    <stop offset="0.6" stop-color="#E7EAED"/><stop offset="1" stop-color="#B7BEC4"/>
  </linearGradient></defs>
  <path d="M12 9 L36 9 L37 42 Q37 43.6 35.4 43.6 L12.6 43.6 Q11 43.6 11 42 Z" fill="url(#bag)" stroke="#8E99A3" stroke-width="0.7"/>
  <rect x="12" y="7" width="24" height="3.4" fill="#D5DADF" stroke="#8E99A3" stroke-width="0.5"/>
  <g stroke="#8E99A3" stroke-width="0.3">${Array.from({ length: 11 }, (_, i) => `<line x1="${13 + i * 2.2}" y1="7.2" x2="${13 + i * 2.2}" y2="10.2"/>`).join('')}</g>
  <rect x="15" y="20" width="18" height="12" rx="0.6" fill="#FFFFFF" stroke="#AEB5BB" stroke-width="0.35"/>
  <rect x="15" y="20" width="18" height="2.4" fill="#2F5D8C"/>
  <line x1="17" y1="25.4" x2="31" y2="25.4" stroke="#1F262E" stroke-width="0.7"/>
  <line x1="17" y1="27.6" x2="28" y2="27.6" stroke="#5B6672" stroke-width="0.4"/>
  <line x1="17" y1="29.4" x2="26" y2="29.4" stroke="#5B6672" stroke-width="0.4"/>
  ${streak('M14 12 L14.6 41', 1.2, 0.6)}`, s);

// ── Reagent styles (category → bottle) ─────────────────────────────────────
// Hazard-stripe colours follow a sober colour code; light-sensitive classes
// (silver salts, permanganate, indicators) come in amber glass.
const REAGENT_STYLE = {
  indicator: { kind: 'dropper', stripe: '#5B4E9C' },
  acid: { glass: 'clear', stripe: '#9E2A22' },
  base: { glass: 'clear', stripe: '#1F5FAD' },
  salt: { glass: 'amber', stripe: '#5B6672' },
  buffer: { glass: 'clear', stripe: '#2F7A6A' },
  chelator: { glass: 'clear', stripe: '#3D5A8A' },
  oxidant: { glass: 'amber', stripe: '#A4521E' },
  reductant: { glass: 'clear', stripe: '#5B4E9C' },
  organic: { glass: 'amber', stripe: '#8E6A14' },
  solvent: { glass: 'clear', stripe: '#2F7FA6', liquid: '#CFE3EE' },
};

const BUILDERS = {
  erlenmeyer,
  flask,
  burette,
  'graduated-cyl': graduatedCyl,
  pipette,
  'pipette-grad': pipetteGrad,
  beaker,
  'vol-flask': volFlask,
  balance,
  condenser,
  foil,
  reagent: (s) => bottle(s, {}),
  dropper: (s) => dropperBottle(s, {}),
  bottle: (s) => bottle(s, { glass: 'clear', stripe: '#2F7FA6', liquid: '#D8E8F0' }),
  'brown-bottle': (s) => bottle(s, { glass: 'amber', stripe: '#A4521E', liquid: '#E8D3B0' }),
  'water-bottle': (s) => bottle(s, { glass: 'clear', stripe: '#2F7FA6', liquid: '#C6DFEC', capFill: '#2F5D8C' }),
  'fat-jar': (s) => jar(s, { content: '#EFE2B8' }),
  'reagent-jar': (s) => jar(s, { content: '#F4F6F7', lid: '#E9ECEE', grain: true }),
  'salt-bag': saltBag,
};

const cache = new Map();

/** SVG document string for an icon key (instrument icon or reagent category). */
export function labIconSvg(name, size = 48) {
  const key = `${name}|${size}`;
  if (cache.has(key)) return cache.get(key);
  let svg;
  if (BUILDERS[name]) {
    svg = BUILDERS[name](size);
  } else {
    const rs = REAGENT_STYLE[name] || { glass: 'clear', stripe: '#5B6672' };
    svg = rs.kind === 'dropper' ? dropperBottle(size, rs) : bottle(size, rs);
  }
  cache.set(key, svg);
  return svg;
}

/** data: URI of the icon, ready for <img src> or a canvas Image. */
export function labIconDataUri(name, size = 48) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(labIconSvg(name, size))}`;
}
