# UniConnect

A social platform for university students (CSE 327 project). Students build a profile with their skills, share posts, find teammates for events, ask academic questions, report lost and found items, and chat in real time. Moderators and admins keep the platform clean with the help of AI spam detection.

**Stack:** MongoDB · Express 4 · React 18 (Vite 5) · Node.js · Socket.IO · Google Gemini (`@google/genai`)

## Features

**Accounts and profiles**
- Register and log in with email or username and a password (bcrypt hash, JWT), or with Google sign-in
- Profile with avatar, cover photo, bio, department, skills, social links and an "open to collaborate" switch
- Follow people, see followers and following, "People you may know" suggestions
- People search by name, username, skills or department

**Home feed**
- Posts with text and a photo, reactions, comments and replies, reposts
- Ranked feed: recency, people you follow, your interests (skills and AI topic tags) and popularity, with a short "why you see this" label
- Open any post in a modal to read and write comments
- Report a post or comment

**Skill-based collaboration, events and teams**
- Create events with a cover photo and RSVP
- Create, join and leave teams inside an event
- Team member suggestions ranked by matching skills, with people open to collaborate shown first

**Academic help**
- Ask questions, answer them, react to answers and mark the best answer

**Lost & Found**
- Report lost or found items with a photo, comment, claim an item and mark it returned
- Automatic match percentage between lost and found reports (keyword matching)

**Chat and real time**
- One-to-one chat with connection requests, photo and file attachments, reactions and read receipts
- Online status and "active 3h ago"
- The whole UI updates live over Socket.IO (new posts, comments, reports, notifications)
- Voice and video calls from any chat (WebRTC, peer to peer): full-screen call screen, ringing, mute, camera on/off, front/back camera, call log lines in the chat ("Missed voice call", "Video call 2:05")

**Notifications**
- Likes, comments, replies, follows, moderation decisions and role invitations, delivered live
- Unread badges for each section
- Push notifications (Web Push) for the installed app and desktop browsers: messages, activity and incoming calls arrive even when UniConnect is closed. An incoming call rings with Answer / Decline buttons (Android, Windows, Mac) and opens the call screen when tapped.

**Roles, moderation and admin**
- Three roles: **student** (everyone), **moderator** (review queue), **admin** (everything plus user stats and role invitations)
- Admins invite a user to become a moderator or admin; the role changes only after the user accepts. Admins can also remove a role.
- Review queue: approve or remove reported and AI matched posts and comments; the author is notified of the decision
- Admin panel (from the avatar menu): user and content statistics, user search, invitations, guidelines

**AI moderation (Google Gemini)**
- Every new post (text and photo) and comment is checked automatically for spam and inappropriate content
- 50% confidence or more: listed in the review queue as **AI matched**, with the reason and confidence
- 70% confidence or more: also hidden from the feed until a moderator decides
- If the main model is busy, the next model is tried, and the item is re-checked every 2 minutes
- The review queue shows whether Gemini is active, and each item has a Re-check button
- Without a key, a simple rule-based check (keywords, links, repeated text) is used instead
- Gemini also tags posts with topics, which improves feed ranking

## Getting started

Requirements: Node.js 18+, a MongoDB database (for example a free MongoDB Atlas cluster).

```bash
# 1. Server
cd server
cp .env.example .env      # then fill in the values below
npm install
npm run dev               # http://localhost:5000

# 2. Client (in a second terminal)
cd client
npm install
npm run dev               # http://localhost:5173
```

The client dev server forwards `/api` to `http://localhost:5000`.

### Environment variables (`server/.env`)

| Variable | Required | What it is |
| --- | --- | --- |
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Any long random string used to sign login tokens |
| `PORT` | no | API port, default `5000` |
| `GOOGLE_CLIENT_ID` | no | OAuth **Web** client ID for Google sign-in. Add `http://localhost:5173` under *Authorized JavaScript origins*. The button is hidden until this is set. |
| `GOOGLE_ALLOWED_DOMAINS` | no | Comma-separated email domains allowed to sign in with Google, e.g. `northsouth.edu` |
| `GEMINI_API_KEY` | no | Gemini API key from https://aistudio.google.com/apikey. Turns on AI moderation and topic tags. |
| `GEMINI_MODEL` | no | Main model, default `gemini-3.6-flash` |
| `GEMINI_FALLBACK_MODELS` | no | Comma-separated models tried when the main one is busy, default `gemini-3.5-flash-lite,gemini-flash-latest,gemini-3.1-flash-lite` |
| `GEMINI_TIMEOUT_MS` | no | How long to wait for Gemini, default `30000` |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | no | Keys for push notifications. Create them once with `npm run vapid` inside `server/` (writes them into `server/.env`). Without them push is off. |
| `VAPID_SUBJECT` | no | Contact for the push services, default `mailto:admin@uniconnect.app` |
| `TURN_URL` / `TURN_USERNAME` / `TURN_CREDENTIAL` | no | A TURN server for calls between networks that block direct connections (some mobile data and campus Wi-Fi). Calls use free Google STUN servers without it. |

When the server starts it prints one line about AI moderation: `ACTIVE`, `BUSY`, `NOT WORKING` (with the reason) or `OFF`.

### Make the first admin

In MongoDB (for example Atlas > Browse Collections > `users`), set your user's `role` to `admin`. After that, invite other admins and moderators from the Admin panel.

## Deploy (one Render web service)

The server also serves the built client, so the whole app runs on one address.

- Build command: `npm run build` (installs both parts and builds `client/dist`)
- Start command: `npm start`
- Environment variables: the same ones as `server/.env` (at least `MONGO_URI` and `JWT_SECRET`)
- In MongoDB Atlas, allow access from `0.0.0.0/0`. For Google sign-in, add the live URL to the OAuth client's *Authorized JavaScript origins*.
- Put the Atlas cluster in the same region as the Render service (for example both in Singapore). Every page asks the database several times, so a far-away database adds delay to everything.

### Waking up (free plan)

A free Render service goes to sleep after 15 minutes without visitors, and the next visit waits while it starts again (up to about a minute). To keep it awake, add a free uptime monitor (for example UptimeRobot) that opens `https://<your-app>.onrender.com/api/health` every 10 minutes. That route needs no login and does not touch the database. A paid instance never sleeps.

## Project structure

```
server/src
  index.js          Express app, /api/me routes, search, live updates
  socket.js         Socket.IO: presence, chat, live events
  calls.js          Voice/video calls: ringing and WebRTC signaling over Socket.IO
  utils/push.js     Web Push notifications (VAPID)
  middleware/       JWT auth and role checks
  models/           Mongoose schemas (User, Post, Comment, Event, Team, LostItem, HelpRequest, Message, ...)
  routes/           auth, users, posts, events, teams, lostfound, help, chat, notifications, badges, moderation, admin
  utils/ai.js       Gemini client, prompt, model fallback, status
  utils/screen.js   Runs the AI check on posts/comments and re-checks later
  utils/rules.js    Rule-based spam check (fallback)
  utils/rank.js     Feed ranking
  utils/match.js    Lost & Found matching
client/src
  App.jsx           Page switching (no router library)
  components/       auth, feed, profile, events, help, lostfound, chat, notifications, moderation, search, layout, ui
  utils/            API helper, live updates hook, formatting
```

## API

All routes start with `/api` and, except login, registration and images, need an `Authorization: Bearer <token>` header.

**Auth and current user**
- `GET /health` (no login; for an uptime monitor)
- `POST /auth/register` · `POST /auth/login` · `POST /auth/google` · `GET /auth/config`
- `GET /me` · `POST /me/update` · `POST /me/avatar` · `POST /me/cover`

**Users and search**
- `GET /search?q=` · `GET /users/search` · `GET /users/suggestions` · `GET /users/:username`
- `GET /users/:id/followers` · `GET /users/:id/following` · `GET /users/:id/connections`
- `POST /users/:id/follow` · `PATCH /users/me` · `GET /users/:id/avatar` · `GET /users/:id/cover`

**Posts and comments**
- `GET /posts/feed` · `POST /posts` · `GET /posts/:id` · `DELETE /posts/:id` · `GET /posts/:id/image`
- `POST /posts/:id/react` · `POST /posts/:id/repost` · `POST /posts/:id/report`
- `GET /posts/:id/comments` · `POST /posts/:id/comments` · `POST /posts/comments/:cid/react` · `DELETE /posts/comments/:cid`

**Events and teams**
- `GET /events` · `POST /events` · `GET /events/:id` · `DELETE /events/:id` · `GET /events/:id/image` · `POST /events/:id/rsvp`
- `GET /teams` (my teams) · `POST /events/:id/teams` · `POST /teams/:id/join` · `POST /teams/:id/leave` · `DELETE /teams/:id` · `GET /teams/:id/suggestions`

**Lost & Found**
- `GET /lostfound` · `POST /lostfound` · `DELETE /lostfound/:id` · `GET /lostfound/:id/image`
- `POST /lostfound/:id/claim` · `POST /lostfound/:id/returned`
- `GET /lostfound/:id/comments` · `POST /lostfound/:id/comments` · `POST /lostfound/comments/:cid/react` · `DELETE /lostfound/comments/:cid`

**Academic help**
- `GET /help` · `POST /help` · `DELETE /help/:id` · `POST /help/:id/accept`
- `GET /help/:id/answers` · `POST /help/:id/answers` · `POST /help/answers/:aid/react` · `DELETE /help/answers/:aid`

**Chat**
- `GET /chat` · `POST /chat/request/:userId` · `POST /chat/:id/accept` · `DELETE /chat/:id`
- `GET /chat/:id/messages` · `POST /chat/:id/messages` · `GET /chat/:id/messages/:mid/file` · `POST /chat/:id/messages/:mid/react` · `POST /chat/:id/read`

**Calls and push notifications**
- `GET /calls/ice` · `POST /calls/:id/decline` (Decline button on the call notification, no login needed)
- `GET /push/key` · `POST /push/subscribe` · `POST /push/unsubscribe`
- Calls themselves run over Socket.IO: `call:start`, `call:accept`, `call:decline`, `call:end`, `call:signal`, `call:pending`

**Notifications and badges**
- `GET /notifications` · `POST /notifications/read` · `DELETE /notifications/:id`
- `GET /badges` · `POST /badges/:section`

**Moderation (moderator and admin)**
- `GET /mod/reports` · `GET /mod/ai-status` · `POST /mod/:kind/:id/ai-check`
- `POST /mod/posts/:id/flag` · `POST /mod/comments/:id/flag` (`{ "flagged": true }` removes, `false` approves)
- `POST /reports/post/:id` · `POST /reports/comment/:id` (any user)

**Admin**
- `GET /admin/stats` · `GET /admin/users?role=&q=`
- `GET /admin/invites` · `POST /admin/invites` · `DELETE /admin/invites/:id` · `POST /admin/users/:id/remove-role`
- `GET /invites/mine` · `POST /invites/:id/accept` · `POST /invites/:id/reject` (the invited user)

## Team

CSE 327, Section 07, Fall 2026 · Pallab Biswas · Md Yeasin Hossain

## Copyright

© 2026 UniConnect  
Authors: Md Yeasin Hossain, Pallab Biswas
