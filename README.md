# UniConnect (MVP)
MERN university social platform: auth (JWT), profiles, posts, follow, comments, likes, notifications, roles (student/moderator/admin), report + moderation.

## Run
1. `cd server && cp .env.example .env` (add your MongoDB Atlas URI + a JWT secret) `&& npm install && npm run dev`
2. `cd client && npm install && npm run dev` then open http://localhost:5173
3. (Optional) Google sign-in: create an OAuth **Web** client in Google Cloud Console, add `http://localhost:5173` under *Authorized JavaScript origins*, and put its client ID in `server/.env` as `GOOGLE_CLIENT_ID`. Set `GOOGLE_ALLOWED_DOMAINS=youruni.edu` to restrict it to university emails. The button stays hidden until the ID is set.
4. (Optional) AI: put a Gemini API key in `server/.env` as `GEMINI_API_KEY`. New posts and comments are then checked for spam/abuse (confident hits are hidden and queued for a moderator) and tagged with topics that personalize the feed. Without a key the app works as before and the feed ranks by recency, follows, interests and popularity.
5. Make an admin: in Atlas, set a user's `role` to `admin` (or `moderator`).

## API (test in Postman)
POST /api/auth/register, /api/auth/login, /api/auth/google · GET /api/auth/config · GET/PATCH /api/me · GET /api/users/:username · POST /api/users/:id/follow
GET /api/posts/feed · POST /api/posts · DELETE /api/posts/:id · POST /api/posts/:id/react|report · GET/POST /api/posts/:id/comments · POST /api/posts/comments/:cid/react · DELETE /api/posts/comments/:cid
GET/POST /api/lostfound · POST /api/lostfound/:id/claim|returned · DELETE /api/lostfound/:id · GET/POST /api/lostfound/:id/comments · POST /api/lostfound/comments/:cid/react · DELETE /api/lostfound/comments/:cid · GET/POST /api/help · GET/POST /api/help/:id/answers · POST /api/help/:id/accept · DELETE /api/help/:id · GET /api/badges · POST /api/badges/:section · GET /api/notifications · POST /api/notifications/read · GET /api/mod/reports · POST /api/mod/posts/:id/flag|/api/mod/comments/:id/flag · GET /api/admin/stats · PATCH /api/admin/users/:id/role

## Next phases
Events, Skill matching.
