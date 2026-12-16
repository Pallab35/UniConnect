// Scores how likely a "lost" report and a "found" report describe the same item (0-99).
const SKIP = new Set(['the', 'and', 'with', 'for', 'near', 'lost', 'found', 'has', 'was', 'its', 'one', 'some']);

const words = (t) => new Set((String(t).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 2 && !SKIP.has(w)));

const overlap = (a, b) => {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size);
};

const score = (a, b) => {
  if (a.type === b.type) return 0;
  const [lost, found] = a.type === 'lost' ? [a, b] : [b, a];
  const days = (new Date(found.date) - new Date(lost.date)) / 86400000;
  if (days < -1) return 0; // found before it was lost
  let s = 0;
  if (a.category === b.category) s += a.category === 'Other' ? 15 : 40;
  s += 35 * overlap(`${a.title} ${a.description}`, `${b.title} ${b.description}`);
  s += 15 * overlap(a.location, b.location);
  s += days <= 3 ? 10 : days <= 14 ? 5 : 0;
  return Math.min(99, Math.round(s));
};

module.exports = { score, MIN_MATCH: 50 };
