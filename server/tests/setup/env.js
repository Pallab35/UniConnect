// Runs before every test file: a fixed JWT secret, no Gemini key (the rule check is used
// instead, so tests never call Google), and no log lines in the test output.
process.env.JWT_SECRET = 'test-secret-for-the-unit-tests-only-0123456789';
process.env.BCRYPT_ROUNDS = '4'; // quick password hashing in tests
// request limits high enough for the tests; tests/api/security.test.js checks them with low values
for (const k of ['RATE_WRITES_PER_MIN', 'RATE_READS_PER_MIN', 'RATE_LOGIN_PER_15MIN', 'RATE_ACCOUNT_PER_15MIN', 'RATE_AUTH_PER_15MIN', 'RATE_SIGNUP_PER_HOUR', 'RATE_UPLOADS_PER_HOUR']) {
  if (!process.env[k]) process.env[k] = '100000';
}
delete process.env.NODE_ENV;
delete process.env.RENDER;
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_CLIENT_ID;
for (const level of ['log', 'info', 'warn', 'error']) console[level] = () => {};
