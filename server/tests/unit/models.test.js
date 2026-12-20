// Database schema rules: required fields, allowed values, length limits and defaults (src/models).
// These run without a database: validateSync() checks a document in memory.
const { User, Post, Comment, Event, Team, LostItem, HelpRequest, Notification, RoleInvite } = require('../../src/models');
const Message = require('../../src/models/Message');

const errorsOf = (doc) => Object.keys(doc.validateSync()?.errors || {}).sort();

describe('Database models', () => {
  describe('User', () => {
    test('requires name, username, email and password', () => {
      expect(errorsOf(new User({}))).toEqual(['email', 'name', 'password', 'username']);
    });

    test('new users are students with empty lists and no photo', () => {
      const u = new User({ name: 'A', username: 'a', email: 'a@uni.edu', password: 'x' });
      expect(u.role).toBe('student');
      expect(u.skills.toObject()).toEqual([]);
      expect(u.hasAvatar).toBe(false);
      expect(errorsOf(u)).toEqual([]);
    });

    test('stores username and email in lowercase', () => {
      const u = new User({ name: 'A', username: 'MixedCase', email: 'A@UNI.EDU', password: 'x' });
      expect(u.username).toBe('mixedcase');
      expect(u.email).toBe('a@uni.edu');
    });

    test('only allows the roles student, moderator and admin', () => {
      expect(errorsOf(new User({ name: 'A', username: 'a', email: 'a@b.c', password: 'x', role: 'teacher' }))).toEqual(['role']);
    });
  });

  describe('Post and Comment', () => {
    test('a post can be at most 1000 characters', () => {
      expect(errorsOf(new Post({ text: 'x'.repeat(1001) }))).toEqual(['text']);
      expect(errorsOf(new Post({ text: 'x'.repeat(1000) }))).toEqual([]);
    });

    test('a new post is visible and not reviewed', () => {
      const p = new Post({ text: 'hi' });
      expect(p.flagged).toBe(false);
      expect(p.reviewed).toBe(false);
    });

    test('a comment needs text, at most 500 characters', () => {
      expect(errorsOf(new Comment({}))).toEqual(['text']);
      expect(errorsOf(new Comment({ text: 'x'.repeat(501) }))).toEqual(['text']);
    });

    test('comment reactions only accept the 4 app emojis', () => {
      expect(errorsOf(new Comment({ text: 'c', reactions: [{ emoji: '🔥' }] }))).toEqual(['reactions.0.emoji']);
    });
  });

  describe('Event and Team', () => {
    test('an event needs a title and a date', () => {
      expect(errorsOf(new Event({}))).toEqual(['date', 'title']);
    });

    test('a team needs a name of at most 60 characters', () => {
      expect(errorsOf(new Team({}))).toEqual(['name']);
      expect(errorsOf(new Team({ name: 'x'.repeat(61) }))).toEqual(['name']);
    });
  });

  describe('LostItem', () => {
    test('needs type, title, category, location and date', () => {
      expect(errorsOf(new LostItem({}))).toEqual(['category', 'date', 'location', 'title', 'type']);
    });

    test('only allows the listed categories and starts as open', () => {
      expect(LostItem.CATEGORIES).toContain('Phone');
      const item = new LostItem({ type: 'lost', title: 't', category: 'Laptop', location: 'l', date: new Date() });
      expect(errorsOf(item)).toEqual(['category']);
      expect(item.status).toBe('open');
    });
  });

  describe('HelpRequest', () => {
    test('needs a title and course; urgency defaults to Normal', () => {
      expect(errorsOf(new HelpRequest({}))).toEqual(['course', 'title']);
      expect(new HelpRequest({ title: 't', course: 'CSE 327' }).urgency).toBe('Normal');
    });

    test('urgency must be Low, Normal or Urgent', () => {
      expect(errorsOf(new HelpRequest({ title: 't', course: 'c', urgency: 'Panic' }))).toEqual(['urgency']);
    });
  });

  describe('Notification, RoleInvite and Message', () => {
    test('a notification only accepts known types and starts unread', () => {
      expect(errorsOf(new Notification({ type: 'poke' }))).toEqual(['type']);
      expect(new Notification({ type: 'like' }).read).toBe(false);
    });

    test('a role invitation is for admin or moderator and starts pending', () => {
      expect(errorsOf(new RoleInvite({ role: 'student' }))).toEqual(['role']);
      expect(new RoleInvite({}).status).toBe('pending');
    });

    test('a chat message needs a connection and a sender', () => {
      expect(errorsOf(new Message({ text: 'hi' }))).toEqual(['conn', 'from']);
    });
  });
});
