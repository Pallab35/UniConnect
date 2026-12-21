// Database schema rules: required fields, allowed values, length limits and defaults (src/models).
// These run without a database: validate() checks a document in memory.
const { User, Post, Comment, Event, Team, LostItem, HelpRequest, Notification, RoleInvite } = require('../../src/models');
const Message = require('../../src/models/Message');

const errorsOf = (doc) => doc.validate().then(() => [], (e) => Object.keys(e.errors || {}).sort());

describe('Database models', () => {
  describe('User', () => {
    test('requires name, username, email and password', async () => {
      expect(await errorsOf(new User({}))).toEqual(['email', 'name', 'password', 'username']);
    });

    test('new users are students with empty lists and no photo', async () => {
      const u = new User({ name: 'A', username: 'a', email: 'a@uni.edu', password: 'x' });
      expect(u.role).toBe('student');
      expect(u.skills.toObject()).toEqual([]);
      expect(u.hasAvatar).toBe(false);
      expect(await errorsOf(u)).toEqual([]);
    });

    test('stores username and email in lowercase', async () => {
      const u = new User({ name: 'A', username: 'MixedCase', email: 'A@UNI.EDU', password: 'x' });
      expect(u.username).toBe('mixedcase');
      expect(u.email).toBe('a@uni.edu');
    });

    test('only allows the roles student, moderator and admin', async () => {
      expect(await errorsOf(new User({ name: 'A', username: 'a', email: 'a@b.c', password: 'x', role: 'teacher' }))).toEqual(['role']);
    });
  });

  describe('Post and Comment', () => {
    test('a post can be at most 1000 characters', async () => {
      expect(await errorsOf(new Post({ text: 'x'.repeat(1001) }))).toEqual(['text']);
      expect(await errorsOf(new Post({ text: 'x'.repeat(1000) }))).toEqual([]);
    });

    test('a new post is visible and not reviewed', async () => {
      const p = new Post({ text: 'hi' });
      expect(p.flagged).toBe(false);
      expect(p.reviewed).toBe(false);
    });

    test('a comment needs text, at most 500 characters', async () => {
      expect(await errorsOf(new Comment({}))).toEqual(['text']);
      expect(await errorsOf(new Comment({ text: 'x'.repeat(501) }))).toEqual(['text']);
    });

    test('comment reactions only accept the 4 app emojis', async () => {
      expect(await errorsOf(new Comment({ text: 'c', reactions: [{ emoji: '🔥' }] }))).toEqual(['reactions.0.emoji']);
    });
  });

  describe('Event and Team', () => {
    test('an event needs a title and a date', async () => {
      expect(await errorsOf(new Event({}))).toEqual(['date', 'title']);
    });

    test('a team needs a name of at most 60 characters', async () => {
      expect(await errorsOf(new Team({}))).toEqual(['name']);
      expect(await errorsOf(new Team({ name: 'x'.repeat(61) }))).toEqual(['name']);
    });
  });

  describe('LostItem', () => {
    test('needs type, title, category, location and date', async () => {
      expect(await errorsOf(new LostItem({}))).toEqual(['category', 'date', 'location', 'title', 'type']);
    });

    test('only allows the listed categories and starts as open', async () => {
      expect(LostItem.CATEGORIES).toContain('Phone');
      const item = new LostItem({ type: 'lost', title: 't', category: 'Laptop', location: 'l', date: new Date() });
      expect(await errorsOf(item)).toEqual(['category']);
      expect(item.status).toBe('open');
    });
  });

  describe('HelpRequest', () => {
    test('needs a title and course; urgency defaults to Normal', async () => {
      expect(await errorsOf(new HelpRequest({}))).toEqual(['course', 'title']);
      expect(new HelpRequest({ title: 't', course: 'CSE 327' }).urgency).toBe('Normal');
    });

    test('urgency must be Low, Normal or Urgent', async () => {
      expect(await errorsOf(new HelpRequest({ title: 't', course: 'c', urgency: 'Panic' }))).toEqual(['urgency']);
    });
  });

  describe('Notification, RoleInvite and Message', () => {
    test('a notification only accepts known types and starts unread', async () => {
      expect(await errorsOf(new Notification({ type: 'poke' }))).toEqual(['type']);
      expect(new Notification({ type: 'like' }).read).toBe(false);
    });

    test('a role invitation is for admin or moderator and starts pending', async () => {
      expect(await errorsOf(new RoleInvite({ role: 'student' }))).toEqual(['role']);
      expect(new RoleInvite({}).status).toBe('pending');
    });

    test('a chat message needs a connection and a sender', async () => {
      expect(await errorsOf(new Message({ text: 'hi' }))).toEqual(['conn', 'from']);
    });
  });
});
