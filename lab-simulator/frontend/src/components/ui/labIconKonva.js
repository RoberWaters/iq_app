/**
 * Lab icon renders → Konva-compatible Image objects (S2 bench).
 * Same high-fidelity SVGs as LabIcon.jsx (see labIconSvg.js); the renders
 * carry their own material colours (glass, steel, amber, label stripes).
 */
import { useState, useEffect } from 'react';
import { labIconDataUri } from './labIconSvg';

// key → { img, listeners:Set } — every bench item waiting on the same render
// is notified when it finishes loading.
const imgCache = {};

function load(key, name, px) {
  let entry = imgCache[key];
  if (!entry) {
    const img = new window.Image();
    entry = { img, listeners: new Set() };
    imgCache[key] = entry;
    img.onload = () => entry.listeners.forEach((fn) => fn(key));
    img.src = labIconDataUri(name, px);
  }
  return entry;
}

export function useLabIconImage(name, size = 18) {
  // Rasterise at 2× the displayed size for HiDPI crispness.
  const px = Math.round(size * 2);
  const cacheKey = `${name}-${px}`;
  // Bumped when the image finishes loading, to re-render with it.
  const [, setLoadedKey] = useState(null);

  useEffect(() => {
    if (!name) return undefined;
    const entry = load(cacheKey, name, px);
    entry.listeners.add(setLoadedKey);
    return () => entry.listeners.delete(setLoadedKey);
  }, [name, px, cacheKey]);

  const img = name ? imgCache[cacheKey]?.img : null;
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}
