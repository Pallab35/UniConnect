// Admin panel: stats, finding users, role invitations and removing roles (src/routes/admin.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const { User, Post, RoleInvite, Notification } = require('../../src/models');

useTestDb();

const invite = (auth, userId, role) => request(app).post('/api/admin/invites').set(auth).send({ userId, role });

describe('Admin API', () => {
  test('every admin route is closed to students and moderators (403)', async () => {
    const student = await makeUser();
    const mod = await makeUser({ role: 'moderator' });
    for (const who of [student, mod]) {
      expect((await request(app).get('/api/admin/stats').set(who.auth)).status).toBe(403);
      expect((await request(app).get('/api/admin/users').set(who.auth)).status).toBe(403);
      expect((await invite(who.auth, student.id, 'admin')).status).toBe(403);
    }
  });

  describe('GET /api/admin/stats', () => {
    test('counts users by role and content', async () => {
      const admin = await makeUser({ role: 'admin' });
      await makeUser();
      await makeUser({ role: 'moderator', openToCollab: true });
      await Post.create({ author: admin.id, text: 'p', reports: [{ by: admin.id, reason: 'x' }] });
      const res = await request(app).get('/api/admin/stats').set(admin.auth);
      expect(res.body.users).toMatchObject({ total: 3, student: 1, moderator: 1, admin: 1, newThisWeek: 3, openToCollab: 1 });
      expect(res.body.content.posts).toBe(1);
      expect(res.body.pendingReview).toBe(1);
      expect(res.body.recent).toHaveLength(3);
    });
  });

  describe('GET /api/admin/users', () => {
    test('lists students by default and can filter by role', async () => {
      const admin = await makeUser({ role: 'admin', username: 'boss' });
      await makeUser({ username: 'stud' });
      await makeUser({ username: 'modo', role: 'moderator' });
      const students = await request(app).get('/api/admin/users').set(admin.auth);
      expect(students.body.map((u) => u.username)).toEqual(['stud']);
      const mods = await request(app).get('/api/admin/users?role=moderator').set(admin.auth);
      expect(mods.body.map((u) => u.username)).toEqual(['modo']);
    });

    test('a search looks through everyone by name, username, email or department', async () => {
      const admin = await makeUser({ role: 'admin' });
      await makeUser({ username: 'eee1', department: 'EEE' });
      await makeUser({ username: 'cse1', department: 'CSE' });
      const res = await request(app).get('/api/admin/users?q=eee').set(admin.auth);
      expect(res.body.map((u) => u.username)).toEqual(['eee1']);
    });
  });

  describe('role invitations', () => {
    test('an admin invites a student, who gets a notification', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      const res = await invite(admin.auth, student.id, 'moderator');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ role: 'moderator', status: 'pending' });
      expect(await Notification.countDocuments({ user: student.id, type: 'roleinvite' })).toBe(1);
      const mine = await request(app).get('/api/invites/mine').set(student.auth);
      expect(mine.body).toHaveLength(1);
    });

    test('accepting the invitation gives the new role', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      const inv = await invite(admin.auth, student.id, 'moderator');
      const res = await request(app).post(`/api/invites/${inv.body._id}/accept`).set(student.auth);
      expect(res.body.me.role).toBe('moderator');
      expect((await User.findById(student.id)).role).toBe('moderator');
      expect(await Notification.countDocuments({ user: admin.id, type: 'roleaccept' })).toBe(1);
    });

    test('rejecting keeps the student role, and an answered invitation cannot be answered again', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      const inv = await invite(admin.auth, student.id, 'admin');
      await request(app).post(`/api/invites/${inv.body._id}/reject`).set(student.auth);
      expect((await User.findById(student.id)).role).toBe('student');
      expect((await request(app).post(`/api/invites/${inv.body._id}/accept`).set(student.auth)).status).toBe(400);
    });

    test('no second invitation while one is pending (409), none for a role they already have (400)', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      await invite(admin.auth, student.id, 'admin');
      expect((await invite(admin.auth, student.id, 'admin')).status).toBe(409);
      expect((await invite(admin.auth, mod.id, 'moderator')).status).toBe(400);
    });

    test('an admin can cancel a pending invitation', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      const inv = await invite(admin.auth, student.id, 'admin');
      await request(app).delete(`/api/admin/invites/${inv.body._id}`).set(admin.auth);
      expect((await RoleInvite.findById(inv.body._id)).status).toBe('cancelled');
      expect((await request(app).get('/api/admin/invites').set(admin.auth)).body[0].status).toBe('cancelled');
    });

    test('someone else cannot answer your invitation (404)', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      const other = await makeUser();
      const inv = await invite(admin.auth, student.id, 'admin');
      expect((await request(app).post(`/api/invites/${inv.body._id}/accept`).set(other.auth)).status).toBe(404);
    });
  });

  describe('POST /api/admin/users/:id/remove-role', () => {
    test('turns a moderator back into a student and tells them', async () => {
      const admin = await makeUser({ role: 'admin' });
      const mod = await makeUser({ role: 'moderator' });
      const res = await request(app).post(`/api/admin/users/${mod.id}/remove-role`).set(admin.auth);
      expect(res.body.user.role).toBe('student');
      expect(await Notification.countDocuments({ user: mod.id, type: 'roleremoved' })).toBe(1);
    });

    test('an admin cannot remove their own role, or the role of a student (400)', async () => {
      const admin = await makeUser({ role: 'admin' });
      const student = await makeUser();
      expect((await request(app).post(`/api/admin/users/${admin.id}/remove-role`).set(admin.auth)).status).toBe(400);
      expect((await request(app).post(`/api/admin/users/${student.id}/remove-role`).set(admin.auth)).status).toBe(400);
    });
  });
});
