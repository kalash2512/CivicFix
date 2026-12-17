/* Rule-based title similarity used by duplicate detection (no AI/ML involved). */
const STOP_WORDS = new Set(['a', 'an', 'the', 'on', 'in', 'at', 'of', 'near', 'is', 'are', 'to', 'and',
  'for', 'with', 'by', 'from', 'not', 'there', 'this', 'that', 'has', 'have', 'been', 'my', 'our']);

const tokens = (text) => String(text || '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .split(/\s+/)
  .filter((w) => w && !STOP_WORDS.has(w))
  .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));

/** Jaccard index of the two word sets. */
function jaccard(a, b) {
  const x = new Set(tokens(a));
  const y = new Set(tokens(b));
  if (!x.size || !y.size) return 0;
  const common = [...x].filter((w) => y.has(w)).length;
  return common / (x.size + y.size - common);
}

/** Sorensen-Dice coefficient on character pairs, tolerant of spelling variations. */
function dice(a, b) {
  const bigrams = (s) => {
    const list = [];
    tokens(s).forEach((w) => {
      for (let i = 0; i < w.length - 1; i += 1) list.push(w.slice(i, i + 2));
    });
    return list;
  };
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.length || !y.length) return 0;
  const counts = new Map();
  x.forEach((g) => counts.set(g, (counts.get(g) || 0) + 1));
  let common = 0;
  y.forEach((g) => {
    if (counts.get(g) > 0) {
      common += 1;
      counts.set(g, counts.get(g) - 1);
    }
  });
  return (2 * common) / (x.length + y.length);
}

const titleSimilarity = (a, b) => Math.max(jaccard(a, b), dice(a, b));

module.exports = { titleSimilarity, jaccard, dice, tokens };
