// Background spam screening of posts and comments (src/utils/screen.js).
// Without a Gemini key it falls back to the rule check; results are saved on the item.
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const { Post, Comment } = require('../../src/models');
const { screen } = require('../../src/utils/screen');

useTestDb();

describe('Spam screening', () => {
  test('a normal post is marked ok and stays visible', async () => {
    const { id } = await makeUser();
    const p = await Post.create({ author: id, text: 'Study group at 5pm in the library' });
    await screen(Post, p, true);
    const saved = await Post.findById(p._id);
    expect(saved).toMatchObject({ aiVerdict: 'ok', aiBy: 'rules', flagged: false });
    expect(saved.aiAt).toBeInstanceOf(Date);
  });

  test('an obvious scam is hidden until a moderator decides', async () => {
    const { id } = await makeUser();
    const p = await Post.create({ author: id, text: 'You have won a free iPhone! Claim your prize now: bit.ly/win' });
    await screen(Post, p, true);
    const saved = await Post.findById(p._id);
    expect(saved).toMatchObject({ aiVerdict: 'spam', flagged: true, autoFlagged: true, flagBy: 'rules' });
    expect(saved.flagScore).toBeGreaterThanOrEqual(0.7);
  });

  test('a threatening comment is marked inappropriate', async () => {
    const { id } = await makeUser();
    const p = await Post.create({ author: id, text: 'p' });
    const c = await Comment.create({ post: p._id, author: id, text: 'kys' });
    await screen(Comment, c, false);
    expect((await Comment.findById(c._id)).aiVerdict).toBe('inappropriate');
  });

  test('a post a moderator already approved is not hidden again', async () => {
    const { id } = await makeUser();
    const p = await Post.create({ author: id, text: 'Congratulations you won! Claim your prize at bit.ly/x', reviewed: true });
    await screen(Post, p, true);
    const saved = await Post.findById(p._id);
    expect(saved.aiVerdict).toBe('spam');
    expect(saved.flagged).toBe(false);
  });
});
