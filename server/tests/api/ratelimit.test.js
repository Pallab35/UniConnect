// Request limits (src/security.js): password guessing, sign-up floods and scripts sending
// requests in bulk get "429 Too Many Requests". This file uses small limits so they are quick to reach.
process.env.RATE_LOGIN_PER_15MIN = '3';
process.env.RATE_ACCOUNT_PER_15MIN = '5';
process.env.RATE_SIGNUP_PER_HOUR = '2';
process.env.RATE_WRITES_PER_MIN = '5';
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');

useTestDb();

afterAll(() => {
  for (const k of ['RATE_LOGIN_PER_15MIN', 'RATE_ACCOUNT_PER_15MIN', 'RATE_SIGNUP_PER_HOUR', 'RATE_WRITES_PER_MIN']) process.env[k] = '100000';
});

describe('Request limits', () => {
  test('after 3 wrong passwords, logging in is paused (429), even with the right password', async () => {
    await makeUser({ username: 'target', email: 'target@uni.edu', password: await require('bcryptjs').hash('right-password', 4) });
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/api/auth/login').send({ login: 'target', password: 'guess' + i })).status).toBe(401);
    }
    const res = await request(app).post('/api/auth/login').send({ login: 'target', password: 'right-password' });
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/wait 15 minutes/);
  });

  test('a correct login does not count towards the limit', async () => {
    await makeUser({ username: 'ok', email: 'ok@uni.edu', password: await require('bcryptjs').hash('right-password', 4) });
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post('/api/auth/login').send({ login: 'ok', password: 'right-password' })).status).toBe(200);
    }
  });

  test('only a few new accounts per hour from one network', async () => {
    const reg = (n) => request(app).post('/api/auth/register').send({ name: 'N', username: 'new' + n, email: `new${n}@uni.edu`, password: 'long-enough-1' });
    expect((await reg(1)).status).toBe(200);
    expect((await reg(2)).status).toBe(200);
    expect((await reg(3)).status).toBe(429);
  });

  test('changes are limited per person per minute; reading is not affected', async () => {
    const me = await makeUser();
    const other = await makeUser();
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await request(app).post('/api/posts').set(me.auth).send({ text: 'post ' + i })).status);
    expect(codes.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(codes[5]).toBe(429);
    expect((await request(app).get('/api/posts/feed').set(me.auth)).status).toBe(200);
    // someone else on the same network is not blocked
    expect((await request(app).post('/api/posts').set(other.auth).send({ text: 'mine' })).status).toBe(200);
  });
});
