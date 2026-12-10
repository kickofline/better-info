// Words that stay capitalized when an INFO menu label is put in sentence case.
const KEEP = new Set([
  'Ouachita', 'Tiger', 'Tigermail', 'Canvas', 'Walker', 'Arkansas', 'Arkadelphia',
  'Carl', 'Goodson', 'Fall', 'Spring', 'Summer', 'Winter', 'Christmas', 'January', 'May', 'June', 'July', 'August',
  'English', 'Spanish', 'Bible', 'Christian', 'Baptist', 'Honors', 'Federal', 'Pell',
]);

/**
 * "Post Office Key Combinations" -> "Post office key combinations".
 * Acronyms (OBU, INFO, 1098-T), mixed case (SubSheet) and proper nouns in KEEP are left alone.
 * Spaced hyphens used as dashes become colons: "Housing - Contract" -> "Housing: contract".
 */
export function sentenceCase(label: string): string {
  const cleaned = label.trim().replace(/\s+-{1,2}\s+/g, ': ').replace(/\s+/g, ' ');
  return cleaned.replace(/\b[A-Za-z][a-z]*\b/g, (word: string, offset: number) => {
    if (offset === 0 || !/^[A-Z][a-z]+$/.test(word) || KEEP.has(word)) return word;
    return word.toLowerCase();
  });
}
