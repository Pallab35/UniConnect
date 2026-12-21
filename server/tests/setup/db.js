// Each test file gets its own empty database, wiped after every test.
const mongoose = require('mongoose');
const path = require('path');

const useTestDb = () => {
  beforeAll(async () => {
    const name = 'uniconnect_' + path.basename(expect.getState().testPath, '.test.js').replace(/\W/g, '_');
    // runtimeAdapters: the MongoDB driver loads 'os' with import(), which Jest's sandbox does not allow
    await mongoose.connect(process.env.TEST_MONGO_URI, { dbName: name, runtimeAdapters: { os: require('os') } });
    await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // build unique indexes
  });
  afterEach(async () => {
    // let background work (the spam check runs after a post is saved) finish first
    await new Promise((r) => setTimeout(r, 20));
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
};

module.exports = { useTestDb };
