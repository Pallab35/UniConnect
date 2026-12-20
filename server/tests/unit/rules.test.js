// Tests for the rule-based spam check used when Gemini is off (src/utils/rules.js).
const { ruleCheck } = require('../../src/utils/rules');

describe('Moderation: rule-based spam check', () => {
  describe('ruleCheck()', () => {
    test('a normal post is not flagged', () => {
      expect(ruleCheck('Is anyone going to the hackathon this weekend?')).toBeNull();
    });

    test('empty text is not flagged', () => {
      expect(ruleCheck('')).toBeNull();
      expect(ruleCheck(undefined)).toBeNull();
    });

    test('giveaway scam wording is flagged as spam', () => {
      const r = ruleCheck('Congratulations you won a FREE iPhone! Claim your prize at bit.ly/abc');
      expect(r).not.toBeNull();
      expect(r.verdict).toBe('spam');
      expect(r.confidence).toBeGreaterThanOrEqual(0.5);
    });

    test('threatening wording is flagged as inappropriate', () => {
      const r = ruleCheck('kill yourself');
      expect(r.verdict).toBe('inappropriate');
    });

    test('a single link alone is not enough to flag', () => {
      expect(ruleCheck('Slides from today: https://example.com/slides')).toBeNull();
    });

    test('confidence never goes above 0.95', () => {
      const r = ruleCheck('FREE IPHONE!!!! you have won, claim your prize, act now, 100% free http://a.com http://b.com http://c.com bit.ly/x');
      expect(r.confidence).toBeLessThanOrEqual(0.95);
    });
  });
});
