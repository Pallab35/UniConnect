// Tests for home feed ranking (src/utils/rank.js).
const { rank, related, interestProfile } = require('../../src/utils/rank');

const hoursAgo = (h) => new Date(Date.now() - h * 36e5);
const me = { _id: 'me', following: ['friend'], interests: ['Robotics'], skills: [] };

describe('Home feed: post ranking', () => {
  describe('rank()', () => {
    test('related() matches longer words inside each other', () => {
      expect(related('robotics', 'robot')).toBe(true);
      expect(related('ai', 'ai')).toBe(true);
      expect(related('ai', 'chair')).toBe(false); // too short to count as part of a word
    });

    test('interestProfile() lowercases interests and learns topics from liked posts', () => {
      const p = interestProfile({ interests: ['Robotics'], skills: ['React'] }, [{ topics: ['Football'] }]);
      expect(p.own).toEqual(['robotics', 'react']);
      expect(p.learned).toEqual(['football']);
    });

    test('a newer post ranks above an older one, all else equal', () => {
      const posts = [
        { _id: 'old', author: 'x', text: 'hello', createdAt: hoursAgo(48) },
        { _id: 'new', author: 'x', text: 'hello', createdAt: hoursAgo(1) }
      ];
      expect(rank(posts, me, []).map((r) => r.p._id)).toEqual(['new', 'old']);
    });

    test('a post from someone you follow ranks above a stranger\'s', () => {
      const posts = [
        { _id: 'stranger', author: 'x', text: 'hello', createdAt: hoursAgo(1) },
        { _id: 'friend', author: 'friend', text: 'hello', createdAt: hoursAgo(1) }
      ];
      expect(rank(posts, me, [])[0].p._id).toBe('friend');
    });

    test('a stranger\'s post that matches your interests is labelled as a suggestion', () => {
      const [r] = rank([{ _id: 'p', author: 'x', text: 'Join the robotics club!', createdAt: hoursAgo(1) }], me, []);
      expect(r.why).toBe('Suggested · matches your interests');
    });

    test('limit caps the number of posts returned', () => {
      const posts = Array.from({ length: 10 }, (_, i) => ({ _id: i, author: 'x', text: 'hi', createdAt: hoursAgo(i) }));
      expect(rank(posts, me, [], 3)).toHaveLength(3);
    });
  });
});
