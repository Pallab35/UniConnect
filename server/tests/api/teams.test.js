// Event teams: create, join, leave, delete and member suggestions (src/routes/teams.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, daysFromNow } = require('../setup/factory');
const { Event, Team } = require('../../src/models');

useTestDb();

let event;
beforeEach(async () => {
  const owner = await makeUser();
  event = await Event.create({ title: 'Hackathon', date: daysFromNow(5), createdBy: owner.id });
});

const createTeam = (auth, body) => request(app).post(`/api/events/${event._id}/teams`).set(auth).send(body);

describe('Teams API', () => {
  describe('POST /api/events/:id/teams', () => {
    test('creates a team with you as the leader', async () => {
      const me = await makeUser();
      const res = await createTeam(me.auth, { name: 'Code Ninjas', skillsNeeded: ['React', ' ', 'Python'] });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ name: 'Code Ninjas', skillsNeeded: ['React', 'Python'] });
      expect(res.body.members.map((m) => m._id)).toEqual([me.id]);
    });

    test('needs a team name (400)', async () => {
      const me = await makeUser();
      expect((await createTeam(me.auth, { name: '  ' })).status).toBe(400);
    });

    test('you can only be in one team per event (409)', async () => {
      const me = await makeUser();
      await createTeam(me.auth, { name: 'First' });
      expect((await createTeam(me.auth, { name: 'Second' })).status).toBe(409);
    });

    test('returns 404 when the event is gone', async () => {
      const me = await makeUser();
      const res = await request(app).post('/api/events/64b000000000000000000000/teams').set(me.auth).send({ name: 'X' });
      expect(res.status).toBe(404);
    });
  });

  describe('join, leave and delete', () => {
    test('POST /teams/:id/join adds you to the team', async () => {
      const leader = await makeUser();
      const me = await makeUser();
      const team = await createTeam(leader.auth, { name: 'T' });
      const res = await request(app).post(`/api/teams/${team.body._id}/join`).set(me.auth);
      expect(res.body.members.map((m) => m._id)).toEqual([leader.id, me.id]);
    });

    test('GET /teams lists the teams you are in, with their event', async () => {
      const me = await makeUser();
      await createTeam(me.auth, { name: 'Mine' });
      const res = await request(app).get('/api/teams').set(me.auth);
      expect(res.body.map((t) => [t.name, t.event.title])).toEqual([['Mine', 'Hackathon']]);
    });

    test('the last member to leave deletes the team', async () => {
      const me = await makeUser();
      const team = await createTeam(me.auth, { name: 'Solo' });
      const res = await request(app).post(`/api/teams/${team.body._id}/leave`).set(me.auth);
      expect(res.body).toEqual({ deleted: true });
      expect(await Team.countDocuments()).toBe(0);
    });

    test('only the team leader can delete the team (403)', async () => {
      const leader = await makeUser();
      const member = await makeUser();
      const team = await createTeam(leader.auth, { name: 'T' });
      await request(app).post(`/api/teams/${team.body._id}/join`).set(member.auth);
      expect((await request(app).delete(`/api/teams/${team.body._id}`).set(member.auth)).status).toBe(403);
      expect((await request(app).delete(`/api/teams/${team.body._id}`).set(leader.auth)).status).toBe(200);
    });
  });

  describe('GET /api/teams/:id/suggestions', () => {
    test('suggests students with the skills the team needs, best match first', async () => {
      const leader = await makeUser();
      await makeUser({ username: 'one', skills: ['react'] });
      await makeUser({ username: 'both', skills: ['React', 'Python'] });
      await makeUser({ username: 'none', skills: ['Drawing'] });
      const team = await createTeam(leader.auth, { name: 'T', skillsNeeded: ['React', 'Python'] });
      const res = await request(app).get(`/api/teams/${team.body._id}/suggestions`).set(leader.auth);
      expect(res.body.map((u) => u.username)).toEqual(['both', 'one']);
      expect(res.body[0].matches).toEqual(['React', 'Python']);
    });

    test('returns nothing when the team needs no skills', async () => {
      const leader = await makeUser();
      const team = await createTeam(leader.auth, { name: 'T' });
      expect((await request(app).get(`/api/teams/${team.body._id}/suggestions`).set(leader.auth)).body).toEqual([]);
    });
  });
});
