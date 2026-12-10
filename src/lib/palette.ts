/** Number of (fill, ink) course color pairs, shared with drewdettmer.com/courses. */
export const SWATCH_COUNT = 12;

/** Class that sets --sw-fill / --sw-ink for course color `index` (see tokens.css). */
export function swatchClass(index: number): string {
  const i = ((index % SWATCH_COUNT) + SWATCH_COUNT) % SWATCH_COUNT;
  return `bi-sw-${i}`;
}
