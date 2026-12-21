// Login check, role check, error handling and safe user output (src/middleware/auth.js).
const jwt = require('jsonwebtoken');
const { role, wrap, token, clean } = require('../../src/middleware/auth');

// a fake Express response that records what was sent
const fakeRes = () => {
  const res = { statusCode: 200 };
  res.status = jest.fn((c) => { res.statusCode = c; return res; });
  res.json = jest.fn((b) => { res.body = b; return res; });
  return res;
};

describe('Auth middleware', () => {
  describe('token()', () => {
    test('creates a JWT with the user id that expires in 7 days', () => {
      const t = token({ _id: 'abc123' });
      const data = jwt.verify(t, process.env.JWT_SECRET);
      expect(data.id).toBe('abc123');
      expect(data.exp - data.iat).toBe(7 * 24 * 3600);
    });
  });

  describe('role()', () => {
    test('lets an allowed role through', () => {
      const next = jest.fn();
      role('admin', 'moderator')({ user: { role: 'moderator' } }, fakeRes(), next);
      expect(next).toHaveBeenCalled();
    });

    test('blocks other roles with 403', () => {
      const next = jest.fn();
      const res = fakeRes();
      role('admin')({ user: { role: 'student' } }, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(403);
      expect(res.body).toEqual({ error: 'Not allowed' });
    });
  });

  describe('wrap()', () => {
    test('turns an unexpected error into a 500 without its details', async () => {
      const res = fakeRes();
      await wrap(async () => { throw new Error('boom: secret database detail'); })({}, res);
      expect(res.statusCode).toBe(500);
      expect(res.body).toEqual({ error: 'Something went wrong. Please try again.' });
    });

    test('turns a duplicate key error into a friendly 409', async () => {
      const res = fakeRes();
      await wrap(async () => { throw Object.assign(new Error('E11000'), { code: 11000 }); })({}, res);
      expect(res.statusCode).toBe(409);
      expect(res.body.error).toBe('Username or email already taken');
    });
  });

  describe('clean()', () => {
    test('removes the password hash and photo bytes, keeps the rest', () => {
      const user = { toObject: () => ({ username: 'a', password: 'hash', avatar: 'bytes', cover: 'bytes' }) };
      expect(clean(user)).toEqual({ username: 'a' });
    });
  });
});
