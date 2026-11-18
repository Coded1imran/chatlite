# 💬 ChatLite

A **Facebook-style chat + social app** that works on **everything** — button phones,
smartphones, and laptops — including browsers like Opera Mini that can no longer open
Facebook.

## How the "button phone" support works

ChatLite is **one website with two faces**. On every request the server checks the
browser (User-Agent) and automatically picks the right experience:

| Mode | Who gets it | How it feels |
|---|---|---|
| **Lite** (automatic) | Button phones: Opera Mini, Nokia, KaiOS, Symbian, old Samsung/Sony/LG, etc. | Plain HTML + forms, inline CSS, **~2–6 KB per page**, no JavaScript needed. Messages send via a normal form; new messages appear via a 6-second auto-refresh. Videos show as tap-to-open links. |
| **Full** (automatic) | Smartphones (Android/iOS) and laptops | Polished CSS (with dark mode), live message polling, typing indicators, online dots, likes/reposts/share without page reloads. |

- Force either mode from any URL: `?mode=lite` or `?mode=full` (saved in a cookie).
- Even in Full mode, the site **works with JavaScript disabled** — JS is pure enhancement.
- Every action (login, send, post, like, comment, create group) is a plain HTML form first.

## Features

### Feed (Facebook-style)
- **Statuses & posts** — text, photos, and **videos** (upload from phone/laptop)
- **Everyone can see every post** — no following required
- **Likes, comments, reposts, share links** on every post (share uses the phone's
  native share sheet on Android/iOS, copy-link on desktop)
- **Profile pages** — every user's posts (`/profile/username`)
- Single-post pages for sharing (`/post/id`)
- Pagination on the feed

### Chat
- 1-on-1 direct chats with live updates + typing indicators (smartphone/laptop view)
- Group chats (create, invite by username, join/leave any group)
- Unread badges, online status

### Accounts
- Register / login (scrypt password hashing, signed HttpOnly cookies)

## Demo content (seeded automatically on first run)

- **50 people** — every one has **5–7 posts** (about half are **videos**, some photos, rest statuses)
- Hundreds of likes + comments across the posts, plus reposts
- Demo group **Campus Squad**
- **Demo accounts:** `ada`, `ben`, `chidi` (and every other seeded name) — password `password123`

Sample videos live in `data/demo-media/` (small CC clips from test-videos.co.uk / MDN /
samplelib). Re-run `node scripts/fetch-demo-media.js` to add more.

## Run it

```bash
cd chatlite
npm install
npm start
```

Open <http://localhost:3000>.

To try the button-phone view on your laptop, add `?mode=lite` to any URL.

## Tech

- **Node.js + Express** — the only dependencies: `express`, `multer` (uploads)
- **SQLite** — built into Node (`node:sqlite`), stored in `data/chatlite.db`
- **No frontend framework** — server-rendered HTML; one small vanilla JS file
  enhances the Full experience (like/repost/share without reloads, toasts)
- Passwords: Node crypto `scrypt`; sessions: HMAC-signed cookies
- Uploads: images ≤50 MB, videos ≤50 MB, stored in `data/uploads/`

## Project layout

```
chatlite/
├── server.js              # Express app, mode detection + auth context
├── lib/
│   ├── db.js              # SQLite schema + demo seed (50 users, posts, comments, likes)
│   ├── ua.js              # button-phone browser detection (Lite mode trigger)
│   ├── session.js         # signed-cookie sessions
│   └── render.js          # HTML shells: Lite (inline CSS, no JS) vs Full
├── routes/
│   ├── auth.js            # register / login / logout
│   ├── feed.js            # feed, posts, likes, comments, reposts, profiles, uploads
│   ├── chats.js           # chat list, direct + group chats, people, groups, send
│   └── api.js             # JSON polling API (live updates, typing) for Full mode
├── public/
│   ├── style.css          # Full mode styling (cards, avatars, dark mode)
│   └── app.js             # Full mode enhancements (like/repost/share, toasts)
├── scripts/
│   └── fetch-demo-media.js  # one-time download of sample demo videos
├── test.js                # end-to-end checks for both modes
└── data/                  # SQLite DB + uploads + demo videos (runtime)
```

## Test

```bash
node test.js           # checks: lite mode, send, groups, mode detection
node test-register.js  # registration + group messaging flow
```
