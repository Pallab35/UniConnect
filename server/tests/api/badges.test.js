// Icon counts of new things since your last visit (src/routes/badges.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, daysFromNow } = require('../setup/factory');
const { User, Event, HelpRequest } = require('../../src/models');

useTestDb();

describe('Badges API (new item counts)', () => {
  test('the first visit shows zero everywhere and starts counting from now', async () => {
    const me = await makeUser();
    const res = await request(app).get('/api/badges').set(me.auth);
    expect(res.body).toEqual({ feed: 0, events: 0, lost: 0, help: 0 });
    expect((await User.findById(me.id)).seen.events).toBeInstanceOf(Date);
  });

  test('counts new events and questions from other people, not your own', async () => {
    const me = await makeUser({ seen: { feed: new Date(0), events: new Date(0), lost: new Date(0), help: new Date(0) } });
    const other = await makeUser();
    await Event.create({ title: 'Theirs', date: daysFromNow(3), createdBy: other.id });
    await Event.create({ title: 'Mine', date: daysFromNow(3), createdBy: me.id });
    await HelpRequest.create({ title: 'Q', course: 'CSE 327', author: other.id });
    const res = await request(app).get('/api/badges').set(me.auth);
    expect(res.body).toMatchObject({ events: 1, help: 1, lost: 0 });
  });

  test('POST /api/badges/:section resets that count', async () => {
    const me = await makeUser({ seen: { feed: new Date(0), events: new Date(0), lost: new Date(0), help: new Date(0) } });
    const other = await makeUser();
    await HelpRequest.create({ title: 'Q', course: 'CSE 327', author: other.id });
    await request(app).post('/api/badges/help').set(me.auth);
    expect((await request(app).get('/api/badges').set(me.auth)).body.help).toBe(0);
  });

  test('an unknown section returns 400', async () => {
    const me = await makeUser();
    expect((await request(app).post('/api/badges/shop').set(me.auth)).status).toBe(400);
  });
});
