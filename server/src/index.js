// load server/.env no matter which folder the server is started from
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
require("dotenv").config(); // also a .env in the folder the server was started from
// refuse to start with a missing or placeholder login secret: anyone could make their own login tokens
if (!require("./security").checkSecrets()) process.exit(1);
const mongoose = require("mongoose");
const app = require("./app");
const { Post, Comment } = require("./models");

const MONGO = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/uniconnect";
mongoose
  .connect(MONGO)
  .then(() => console.log("MongoDB connected"))
  .catch((e) => console.error(e));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`API running on: http://localhost:${PORT}`);
  // prints "[AI] Gemini moderation: ACTIVE / OFF / NOT WORKING", then checks recent unchecked posts
  const screening = require("./utils/screen");
  const models = [[Post, true], [Comment, false]];
  screening.retryLoop(models); // re-checks posts Gemini was too busy for, every 2 minutes
  require("./utils/cleanup").start(); // removes video files no post uses, now and every 6 hours
  require("./utils/ai").startupCheck().then(() => screening.backfill(models)).catch((e) => console.error("[AI]", e.message));
});
