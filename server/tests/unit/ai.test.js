// Gemini helper when no API key is set, and cleaning up its answers (src/utils/ai.js).
const ai = require('../../src/utils/ai');

describe('Gemini helper', () => {
  describe('without an API key', () => {
    test('analyze() returns null so the rule check is used instead', async () => {
      expect(await ai.analyze('Is anyone going to the hackathon?')).toBeNull();
    });

    test('getStatus() reports moderation as off', () => {
      expect(ai.getStatus()).toMatchObject({ on: false, model: '' });
    });

    test('startupCheck() explains that the key is missing', async () => {
      const s = await ai.startupCheck();
      expect(s.ok).toBe(false);
      expect(s.error).toMatch(/GEMINI_API_KEY is not set/);
    });
  });

  describe('normalize()', () => {
    test('keeps a valid answer', () => {
      expect(ai.normalize({ verdict: 'spam', confidence: 0.9, reason: 'Ad', topics: ['Sale'] }))
        .toEqual({ verdict: 'spam', confidence: 0.9, reason: 'Ad', topics: ['sale'] });
    });

    test('an unknown verdict becomes ok, and confidence is kept between 0 and 1', () => {
      expect(ai.normalize({ verdict: 'weird', confidence: 7 })).toMatchObject({ verdict: 'ok', confidence: 1 });
      expect(ai.normalize({ verdict: 'ok', confidence: -3 }).confidence).toBe(0);
    });

    test('topics are lowercased, de-duplicated and capped at 5', () => {
      const r = ai.normalize({ topics: ['AI', 'ai', 'Web', 'Music', 'Sports', 'Art', 'Food'] });
      expect(r.topics).toEqual(['ai', 'web', 'music', 'sports', 'art']);
    });
  });

  test('the thresholds: 50% shows in the queue, 70% hides the post', () => {
    expect(ai.MATCH_AT).toBe(0.5);
    expect(ai.FLAG_AT).toBe(0.7);
  });
});
