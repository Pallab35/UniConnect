// Rule-based spam check. Used when Gemini is switched off or unavailable (no key, quota,
// billing, network). It only catches obvious spam and a few abusive phrases; subtle cases
// need the AI check. Returns { verdict, confidence, reason } or null when the text looks fine.

const STRONG = [
  'free iphone', 'win a free', 'you have won', 'you won', 'claim your prize', 'claim your reward', 'free giveaway',
  'make money fast', 'earn money online', 'work from home and earn', 'guaranteed income', 'double your money',
  'investment opportunity', 'limited time offer', 'act now', '100% free', 'congratulations you', 'loan approved'
];
const WEAK = [
  'click here', 'click now', 'dm me for', 'whatsapp me', 'telegram', 'crypto', 'bitcoin', 'forex', 'casino', 'betting',
  'discount code', 'promo code', 'subscribe to my', 'follow me on', 'check out my'
];
const SHORTENERS = /\b(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|shorturl\.at|goo\.gl|is\.gd|rebrand\.ly)\b/i;
const URL = /(https?:\/\/|www\.)\S+/gi;
const ABUSE = [/kill\s+yourself/i, /\bkys\b/i, /i('| a)?(ll|m going to| will)\s+kill\s+you/i];

const ruleCheck = (text) => {
  const t = String(text || '').trim();
  if (!t) return null;
  const low = t.toLowerCase();

  if (ABUSE.some((r) => r.test(t))) {
    return { verdict: 'inappropriate', confidence: 0.85, reason: 'Rule-based check: threatening or abusive wording' };
  }

  let score = 0;
  const why = [];
  const hit = (n, label) => {
    score += n;
    why.push(label);
  };

  const strong = STRONG.filter((p) => low.includes(p));
  if (strong.length) hit(Math.min(0.9, 0.4 * strong.length), 'giveaway or scam wording');
  const weak = WEAK.filter((p) => low.includes(p));
  if (weak.length) hit(Math.min(0.3, 0.15 * weak.length), 'promotional wording');

  const links = t.match(URL) || [];
  if (links.length >= 3) hit(0.5, 'many links');
  else if (links.length) hit(0.15, 'contains a link');
  if (SHORTENERS.test(t)) hit(0.3, 'shortened link');

  const letters = t.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= 20 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) hit(0.2, 'all capitals');
  if ((t.match(/!/g) || []).length >= 4) hit(0.15, 'excessive exclamation marks');

  const counts = {};
  for (const w of low.match(/[a-z0-9']{3,}/g) || []) counts[w] = (counts[w] || 0) + 1;
  if (Object.values(counts).some((n) => n >= 6) || /(.)\1{9,}/.test(t)) hit(0.3, 'repeated text');

  if (score < 0.5) return null; // 0.5+ shows in the queue as "AI matched", 0.7+ is also hidden
  return { verdict: 'spam', confidence: Math.min(0.95, score), reason: `Rule-based check: ${why.join(', ')}` };
};

module.exports = { ruleCheck };
