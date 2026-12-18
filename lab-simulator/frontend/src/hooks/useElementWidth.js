import { useCallback, useEffect, useState } from 'react';

/**
 * Width of a DOM element, kept current with a ResizeObserver.
 * Used so a Konva scene can span its whole card instead of a fixed column.
 *
 * Returns a CALLBACK ref: observation starts whenever the element mounts
 * (even if it appears after the first render, e.g. behind a loading branch)
 * and moves along if the ref is attached to a different element.
 */
export default function useElementWidth(fallback = 500, min = 0) {
  const [el, setEl] = useState(null);
  const [width, setWidth] = useState(fallback);
  const ref = useCallback((node) => setEl(node), []);

  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0].contentRect.width);
      if (w > 0) setWidth(Math.max(min, w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, min]);

  return [ref, width];
}
