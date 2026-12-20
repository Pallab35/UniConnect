// Starts one throwaway MongoDB in memory for the whole test run.
// The first run downloads a MongoDB binary once (about 100 MB), later runs reuse it.
const { MongoMemoryServer } = require('mongodb-memory-server');

module.exports = async () => {
  const mongo = await MongoMemoryServer.create();
  global.__MONGO__ = mongo;
  process.env.TEST_MONGO_URI = mongo.getUri();
};
