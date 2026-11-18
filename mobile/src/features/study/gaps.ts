/**
 * "Fill the gaps": the word with some letters hidden. Pure helpers (unit
 * tested), used by the Study words round and the Fill the gaps mode.
 * Only letters and digits are hidden: spaces, hyphens, commas, apostrophes
 * and other signs stay visible.
 */

/** Share of the letters hidden in each pass: first try, then the mistakes twice. */
export const GAP_RATIOS = [0.8, 0.6, 0.3];

/** The word split into characters (code points, NFC). */
export function gapChars(term: string): string[] {
  return [...term.trim().normalize('NFC')];
}

/** A character that can be hidden: a letter (with its marks) or a digit. */
export function canHide(char: string): boolean {
  return /^[\p{L}\p{M}\p{N}]+$/u.test(char);
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Indices (into `gapChars(term)`, ascending) of the letters to hide: `ratio`
 * of the letters, rounded, at least one.
 */
export function pickGaps(
  term: string,
  ratio: number,
  random: () => number = Math.random,
): number[] {
  const letters = gapChars(term)
    .map((char, i) => (canHide(char) ? i : -1))
    .filter(i => i >= 0);
  if (letters.length === 0) {
    return [];
  }
  const count = Math.min(
    letters.length,
    Math.max(1, Math.round(letters.length * ratio)),
  );
  return shuffled(letters, random)
    .slice(0, count)
    .sort((a, b) => a - b);
}

function sameLetter(a: string, b: string): boolean {
  return (
    a.normalize('NFC').toLocaleLowerCase() ===
    b.normalize('NFC').toLocaleLowerCase()
  );
}

/**
 * The gaps filled wrong (indices into `gapChars(term)`). `letters` has one
 * entry per gap, in the order of `gaps`; case doesn't matter.
 */
export function wrongGaps(
  term: string,
  gaps: number[],
  letters: string[],
): number[] {
  const chars = gapChars(term);
  return gaps.filter((index, i) => !sameLetter(letters[i] ?? '', chars[index]));
}
