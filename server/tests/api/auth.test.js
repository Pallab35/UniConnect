// Sign up, log in, Google sign-in and "who am I" (src/routes/auth.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const { User } = require('../../src/models');

useTestDb();

const newStudent = { name: 'Rahim Uddin', username: 'rahim', email: 'rahim@uni.edu', password: 'secret123' };

describe('Authentication API', () => {
  describe('POST /api/auth/register', () => {
    test('creates an account and returns a login token', async () => {
      const res = await request(app).post('/api/auth/register').send(newStudent);
      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({ name: 'Rahim Uddin', username: 'rahim', role: 'student' });
    });

    test('never sends the password back and stores it hashed', async () => {
      const res = await request(app).post('/api/auth/register').send(newStudent);
      expect(res.body.user).not.toHaveProperty('password');
      const saved = await User.findOne({ username: 'rahim' });
      expect(saved.password).not.toBe('secret123');
      expect(saved.password).toMatch(/^\$2[aby]\$/); // bcrypt hash
    });

    test('rejects missing fields or a password under 8 characters (400)', async () => {
      expect((await request(app).post('/api/auth/register').send({ ...newStudent, password: '123' })).status).toBe(400);
      expect((await request(app).post('/api/auth/register').send({ username: 'x' })).status).toBe(400);
    });

    test('rejects a username or email that is already taken (409)', async () => {
      await request(app).post('/api/auth/register').send(newStudent);
      const res = await request(app).post('/api/auth/register').send({ ...newStudent, username: 'other' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Username or email already taken');
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(() => request(app).post('/api/auth/register').send(newStudent));

    test('logs in with the username', async () => {
      const res = await request(app).post('/api/auth/login').send({ login: 'rahim', password: 'secret123' });
      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
    });

    test('logs in with the email, in any letter case', async () => {
      const res = await request(app).post('/api/auth/login').send({ login: 'RAHIM@uni.edu', password: 'secret123' });
      expect(res.status).toBe(200);
    });

    test('rejects a wrong password (401)', async () => {
      const res = await request(app).post('/api/auth/login').send({ login: 'rahim', password: 'wrong-pass' });
      expect(res.status).toBe(401);
    });

    test('rejects an unknown user (401)', async () => {
      const res = await request(app).post('/api/auth/login').send({ login: 'nobody', password: 'secret123' });
      expect(res.status).toBe(401);
    });
  });

  describe('Google sign-in', () => {
    afterEach(() => delete process.env.GOOGLE_CLIENT_ID);

    test('GET /api/auth/config gives the app the Google client id', async () => {
      process.env.GOOGLE_CLIENT_ID = 'abc.apps.googleusercontent.com';
      const res = await request(app).get('/api/auth/config');
      expect(res.body).toEqual({ googleClientId: 'abc.apps.googleusercontent.com' });
    });

    test('POST /api/auth/google returns 503 when Google sign-in is not set up', async () => {
      const res = await request(app).post('/api/auth/google').send({ credential: 'x' });
      expect(res.status).toBe(503);
    });

    test('POST /api/auth/google rejects a fake Google token (401)', async () => {
      process.env.GOOGLE_CLIENT_ID = 'abc.apps.googleusercontent.com';
      const res = await request(app).post('/api/auth/google').send({ credential: 'not-a-real-token' });
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/auth/me and GET /api/me', () => {
    test('return the logged-in user without password or photo bytes', async () => {
      const { auth } = await makeUser({ username: 'karim' });
      for (const url of ['/api/auth/me', '/api/me']) {
        const res = await request(app).get(url).set(auth);
        expect(res.status).toBe(200);
        expect(res.body.username).toBe('karim');
        expect(res.body).not.toHaveProperty('password');
        expect(res.body).not.toHaveProperty('avatar');
      }
    });

    test('return 401 without a token', async () => {
      expect((await request(app).get('/api/me')).status).toBe(401);
    });
  });
});
