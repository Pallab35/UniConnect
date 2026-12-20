// Quick ways to make test data and log in as someone.
const { User } = require('../../src/models');
const { token } = require('../../src/middleware/auth');

let n = 0;

// A saved user plus the Authorization header to act as them.
const makeUser = async (fields = {}) => {
  n++;
  const user = await User.create({
    name: `Student ${n}`,
    username: `student${n}`,
    email: `student${n}@uni.edu`,
    password: 'not-used-in-these-tests',
    ...fields
  });
  return { user, id: String(user._id), auth: { Authorization: `Bearer ${token(user)}` } };
};

const PNG = 'data:image/png;base64,' + Buffer.from('tiny test image').toString('base64');

const daysFromNow = (d) => new Date(Date.now() + d * 864e5).toISOString();

module.exports = { makeUser, PNG, daysFromNow };
