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

// Photos start with the bytes of their real format (the server checks them)
const MAGIC = {
  png: Buffer.from('89504e470d0a1a0a', 'hex'),
  jpeg: Buffer.from('ffd8ffe0', 'hex'),
  gif: Buffer.from('GIF89a'),
  webp: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]),
  avif: Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif')]),
};
// a photo of this type, `size` bytes in all
const photoBytes = (type = 'png', size = 32) => {
  const head = MAGIC[type];
  return Buffer.concat([head, Buffer.alloc(Math.max(0, size - head.length), 7)]);
};
const photo = (type = 'png', size = 32) => `data:image/${type};base64,` + photoBytes(type, size).toString('base64');
const PNG = photo('png', 32);

const daysFromNow = (d) => new Date(Date.now() + d * 864e5).toISOString();

module.exports = { makeUser, PNG, photo, photoBytes, daysFromNow };
