import { INSTRUMENTS, DISTRACTORS } from '../data/catalog';

/**
 * Capacity (mL) of the flask the sample is titrated in.
 *
 * Uses `titration.flaskCapacity` when a practice sets it explicitly; otherwise
 * falls back to the catalog capacity of `titration.sampleContainer` (P3: MAT-050
 * → 50 mL, P4: MAT-100 → 100 mL). Without this, every flask was drawn with the
 * graduations of a 250 mL Erlenmeyer ("200"/"100" marks on a 50 mL flask).
 */
export function getFlaskCapacity(practiceConfig, fallback = 250) {
  const titration = practiceConfig?.titration;
  if (titration?.flaskCapacity) return titration.flaskCapacity;
  const id = titration?.sampleContainer;
  const capacity = id ? (INSTRUMENTS[id]?.capacity || DISTRACTORS?.[id]?.capacity) : null;
  return capacity || fallback;
}
