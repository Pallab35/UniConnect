// Runs before every test file: a fixed JWT secret, no Gemini key (the rule check is used
// instead, so tests never call Google), and no log lines in the test output.
process.env.JWT_SECRET = 'test-secret';
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_CLIENT_ID;
for (const level of ['log', 'info', 'warn', 'error']) console[level] = () => {};
