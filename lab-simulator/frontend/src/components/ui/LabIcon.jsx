/**
 * Lab equipment icon — high-fidelity shaded render (glass, steel, amber
 * bottles) from labIconSvg.js, shown as an <img> so every instance is an
 * isolated SVG document.
 * Usage: <LabIcon name="erlenmeyer" size={24} />
 * `name` is an instrument icon key or a reagent category.
 */
import { labIconDataUri } from './labIconSvg';

export default function LabIcon({ name, size = 22 }) {
  // Render at 2× so it stays crisp on HiDPI screens.
  return (
    <img
      src={labIconDataUri(name, size * 2)}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{ display: 'block', pointerEvents: 'none' }}
    />
  );
}
