// Events: create, list, details, RSVP and delete (src/routes/events.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, daysFromNow } = require('../setup/factory');
const { Event, Team } = require('../../src/models');

useTestDb();

const create = (auth, body) => request(app).post('/api/events').set(auth).send(body);

describe('Events API', () => {
  describe('POST /api/events', () => {
    test('creates an event', async () => {
      const { auth } = await makeUser();
      const res = await create(auth, { title: 'Hackathon 2027', date: daysFromNow(7), location: 'Auditorium' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ title: 'Hackathon 2027', location: 'Auditorium', goingCount: 0, teamCount: 0, me: null });
    });

    test('needs a title and a valid date (400)', async () => {
      const { auth } = await makeUser();
      expect((await create(auth, { date: daysFromNow(1) })).status).toBe(400);
      expect((await create(auth, { title: 'No date', date: 'not a date' })).status).toBe(400);
    });
  });

  describe('GET /api/events', () => {
    test('lists upcoming events soonest first, and past events separately', async () => {
      const { auth, id } = await makeUser();
      await Event.create({ title: 'Later', date: daysFromNow(10), createdBy: id });
      await Event.create({ title: 'Soon', date: daysFromNow(2), createdBy: id });
      await Event.create({ title: 'Last month', date: daysFromNow(-30), createdBy: id });
      const upcoming = await request(app).get('/api/events').set(auth);
      expect(upcoming.body.map((e) => e.title)).toEqual(['Soon', 'Later']);
      const past = await request(app).get('/api/events?when=past').set(auth);
      expect(past.body.map((e) => e.title)).toEqual(['Last month']);
    });

    test('searches title, description and location', async () => {
      const { auth, id } = await makeUser();
      await Event.create({ title: 'Robotics fair', date: daysFromNow(2), createdBy: id });
      await Event.create({ title: 'Music night', date: daysFromNow(2), createdBy: id });
      const res = await request(app).get('/api/events?q=robot').set(auth);
      expect(res.body.map((e) => e.title)).toEqual(['Robotics fair']);
    });

    test('counts the teams of each event', async () => {
      const { auth, id } = await makeUser();
      const e = await Event.create({ title: 'E', date: daysFromNow(2), createdBy: id });
      await Team.create({ name: 'A', event: e._id, members: [id] });
      const res = await request(app).get('/api/events').set(auth);
      expect(res.body[0].teamCount).toBe(1);
    });
  });

  describe('GET /api/events/:id', () => {
    test('returns the event, its teams and who is going', async () => {
      const { auth, id } = await makeUser();
      const e = await Event.create({ title: 'E', date: daysFromNow(2), createdBy: id, going: [id] });
      const res = await request(app).get(`/api/events/${e._id}`).set(auth);
      expect(res.body.event).toMatchObject({ title: 'E', goingCount: 1, me: 'going' });
      expect(res.body.attendees.going.map((u) => u._id)).toEqual([id]);
      expect(res.body.teams).toEqual([]);
    });

    test('returns 404 for a deleted event', async () => {
      const { auth } = await makeUser();
      expect((await request(app).get('/api/events/64b000000000000000000000').set(auth)).status).toBe(404);
    });
  });

  describe('POST /api/events/:id/rsvp', () => {
    test('switches between going, interested and not going', async () => {
      const { auth, id } = await makeUser();
      const e = await Event.create({ title: 'E', date: daysFromNow(2), createdBy: id });
      const rsvp = (status) => request(app).post(`/api/events/${e._id}/rsvp`).set(auth).send({ status });
      expect((await rsvp('going')).body).toEqual({ goingCount: 1, interestedCount: 0, me: 'going' });
      expect((await rsvp('interested')).body).toEqual({ goingCount: 0, interestedCount: 1, me: 'interested' });
      expect((await rsvp(null)).body).toEqual({ goingCount: 0, interestedCount: 0, me: null });
    });
  });

  describe('DELETE /api/events/:id', () => {
    test('the creator can delete it, and its teams go too', async () => {
      const { auth, id } = await makeUser();
      const e = await Event.create({ title: 'E', date: daysFromNow(2), createdBy: id });
      await Team.create({ name: 'T', event: e._id, members: [id] });
      expect((await request(app).delete(`/api/events/${e._id}`).set(auth)).status).toBe(200);
      expect(await Event.countDocuments()).toBe(0);
      expect(await Team.countDocuments()).toBe(0);
    });

    test('another student cannot delete it (403), an admin can', async () => {
      const owner = await makeUser();
      const other = await makeUser();
      const admin = await makeUser({ role: 'admin' });
      const e = await Event.create({ title: 'E', date: daysFromNow(2), createdBy: owner.id });
      expect((await request(app).delete(`/api/events/${e._id}`).set(other.auth)).status).toBe(403);
      expect((await request(app).delete(`/api/events/${e._id}`).set(admin.auth)).status).toBe(200);
    });
  });
});
