// ChatLite database — uses SQLite built into Node (node:sqlite), zero native deps.
const { DatabaseSync } = require('node:sqlite');
const { mkdirSync, readdirSync, existsSync } = require('node:fs');
const { scryptSync, randomBytes, timingSafeEqual } = require('node:crypto');
const path = require('node:path');

// On Vercel the filesystem is read-only except /tmp (demo-mode persistence).
const ON_VERCEL = !!process.env.VERCEL;
const DATA_DIR = ON_VERCEL ? '/tmp' : path.join(__dirname, '..', 'data');
const MEDIA_DIR = path.join(__dirname, '..', 'public', 'demo-media'); // served by Express AND Vercel CDN
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
try {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(UPLOAD_DIR, { recursive: true });
} catch {} // read-only hosts: /tmp already exists

const DB_FILE = path.join(DATA_DIR, 'chatlite.db');

const db = new DatabaseSync(DB_FILE);

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  last_seen INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL,
  to_user_id INTEGER,
  group_id INTEGER,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS conversation_reads (
  user_id INTEGER NOT NULL,
  conv TEXT NOT NULL,
  last_msg_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, conv)
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'none',   -- none | image | video
  media_url TEXT NOT NULL DEFAULT '',         -- /uploads/... or https://...
  shared_from INTEGER,                        -- repost of another post
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS likes (
  post_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_msg_direct ON messages (to_user_id, sender_id, id);
CREATE INDEX IF NOT EXISTS idx_msg_group ON messages (group_id, id);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts (user_id, id);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments (post_id, id);
`);

// Migration: databases created before the feed update lack the bio column.
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('bio')) {
  db.exec("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, hash] = parts;
  try {
    const test = scryptSync(String(password), salt, 64).toString('hex');
    return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(test, 'hex'));
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/*  Demo content: 50 people, 5+ posts each (mostly videos), comments,  */
/*  likes, reposts. Runs once, on first start with an empty/old DB.    */
/* ------------------------------------------------------------------ */

const DEMO_USERS = [
  ['ada', 'Ada Obi'], ['ben', 'Ben Ade'], ['chidi', 'Chidi Okafor'],
  ['chuka', 'Chuka Eze'], ['ngozi', 'Ngozi Nwosu'], ['emeka', 'Emeka Balogun'],
  ['funke', 'Funke Adeyemi'], ['tunde', 'Tunde Bello'], ['amina', 'Amina Okoro'],
  ['yemi', 'Yemi Chukwu'], ['kelechi', 'Kelechi Lawal'], ['amara', 'Amara Ogun'],
  ['bisi', 'Bisi Danladi'], ['obinna', 'Obinna Igwe'], ['halima', 'Halima Nwachukwu'],
  ['sade', 'Sade Oyelaran'], ['ibrahim', 'Ibrahim Abubakar'], ['uche', 'Uche Onyeka'],
  ['nneka', 'Nneka Osaze'], ['musa', 'Musa Uzoma'], ['toyin', 'Toyin Ibraheem'],
  ['femi', 'Femi Adeniyi'], ['zainab', 'Zainab Garba'], ['kunle', 'Kunle Ajayi'],
  ['ruth', 'Ruth Ekpo'], ['david', 'David Alegie'], ['grace', 'Grace Etim'],
  ['samuel', 'Samuel Ozoemena'], ['esther', 'Esther Nnaji'], ['joseph', 'Joseph Abah'],
  ['mary', 'Mary Ochanya'], ['peter', 'Peter Ugochukwu'], ['blessing', 'Blessing Idowu'],
  ['victor', 'Victor Etuk'], ['chiamaka', 'Chiamaka Anyanwu'], ['ifeanyi', 'Ifeanyi Okoye'],
  ['oluchi', 'Oluchi Nnemeka'], ['segun', 'Segun Adebayo'], ['bola', 'Bola Salami'],
  ['ekene', 'Ekene Ezeani'], ['adaeze', 'Adaeze Obiora'], ['somto', 'Somto Anyaso'],
  ['chinedu', 'Chinedu Mba'], ['lara', 'Lara Adeyanju'], ['tobi', 'Tobi Ogundipe'],
  ['nnamdi', 'Nnamdi Udenze'], ['wale', 'Wale Ojo'],
  ['tomi', 'Tomi Adebisi'], ['kemi', 'Kemi Oladipo'], ['john', 'John Nwankwo'],
  ['sandra', 'Sandra Ejike'],
];

const POST_TEXTS = [
  'Who else is pulling an all-nighter for this deadline? 😩☕',
  'Just finished my project and it actually works on the first try! 🎉',
  'Lagos traffic no go kill person 😤',
  'Shoutout to everyone who helped me with my assignment today 🙏',
  'New week, new goals. Let’s get it! 💪',
  'That feeling when the code compiles with no errors 😌✨',
  'My canteen breakfast was 🔥 today, no cap',
  'Reading for this exam is a whole journey 📚',
  'Anyone going to the hackathon this weekend? 👀',
  'Small progress is still progress 🐢',
  'Just bought a brand new laptop, God is good 🙌',
  'My roommate snores like a generator ⚡😂',
  'Who else is missing the hostel vibe right now? 🥺',
  'The Wi-Fi in the library finally works again, thank God 📶',
  'Woke up early and went for a run. 3km done ✅',
  'Crying because the lab report is due tomorrow 📝',
  'If you need help with your assignment, dm me, I no dey bite 😄',
  'Sunday service was powerful today ⛪',
  'The rain is falling and I’m stuck in class 🌧️',
  'Made jollof rice from scratch and it was 10/10 🍚🔥',
  'Motivation for today: consistency beats talent 💡',
  'This semester is moving too fast, I’m not ready ⏳',
  'Finally got my practicals signed off, I can rest a little 😴',
  'Pro tip: use the stairs, no elevator excuses 🏃‍♀️',
  'That sound when the lecturer says “this one will not come out in the exam” 🤡',
  'Two days without power supply here, we survive 🕯️',
  'Reading is sweet until you remember you have 4 more courses 😅',
  'The canteen chicken rice again? 😭',
  'My team just won the football match today ⚽🏆',
  'Grateful for my friends, they always show up 🫂',
  'Started learning a new language today, baby steps 🗣️',
  'Anyone up for a study group tomorrow?',
];

const COMMENT_TEXTS = [
  'This is so true 😂', 'Nice one!', 'I love this ❤️', 'Congrats! 🎉',
  'Relatable 😩', 'Same here oh', 'God dey 🙏', 'Make e happen!',
  'I wan learn how you do am 😄', 'Well done 👏', 'Who else? 👀',
  'This post made my day 😂', 'Keep going, you’re doing well 💪',
  'I’m saving this one', 'Facts only 🔥', 'Lol you dey crack me up',
  'The canteen needs to upgrade sef 😭', 'Abeg share the gist 😄',
  'Respect 🫡', 'See as I dey laugh 😂', 'You try sha',
];

function demoVideoFiles() {
  if (!existsSync(MEDIA_DIR)) return [];
  return readdirSync(MEDIA_DIR).filter((f) => f.endsWith('.mp4')).map((f) => '/demo-media/' + f);
}

function seedDemo() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count >= DEMO_USERS.length) return; // already fully seeded

  const now = Date.now();
  const hash = hashPassword('password123');

  // 1. users (skip ones that already exist)
  const insertUser = db.prepare('INSERT INTO users (username, display_name, pass_hash, bio, last_seen, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const findUser = db.prepare('SELECT id FROM users WHERE username = ?');
  const ids = [];
  for (const [username, display, i] of DEMO_USERS.map((u, idx) => [...u, idx])) {
    const existing = findUser.get(username);
    if (existing) { ids.push(existing.id); continue; }
    const r = insertUser.run(username, display, hash, `Hey there! I'm on ChatLite 👋`, 0, now - (DEMO_USERS.length - i) * 3600 * 1000);
    ids.push(Number(r.lastInsertRowid));
  }

  // 2. posts — each user gets 5–7, mostly videos when demo media exists
  const videos = demoVideoFiles();
  const insertPost = db.prepare('INSERT INTO posts (user_id, body, media_type, media_url, created_at) VALUES (?, ?, ?, ?, ?)');
  const insertLike = db.prepare('INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)');
  const insertComment = db.prepare('INSERT INTO comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)');

  let textIdx = 0, videoIdx = 0, postCount = 0;
  for (let u = 0; u < ids.length; u++) {
    const n = 5 + Math.floor(Math.random() * 3); // 5–7 posts
    for (let p = 0; p < n; p++) {
      const kind = Math.random();
      let body = POST_TEXTS[textIdx++ % POST_TEXTS.length];
      let mediaType = 'none', mediaUrl = '';
      if (videos.length && kind < 0.5) {                       // ~50% video
        mediaType = 'video';
        mediaUrl = videos[videoIdx++ % videos.length];
        body = Math.random() < 0.7 ? body : '';                // some videos have no caption
      } else if (kind < 0.7) {                                 // ~20% photo
        mediaType = 'image';
        mediaUrl = `https://picsum.photos/seed/chatlite${u}-${p}/640/420`;
      }
      const createdAt = now - Math.floor(Math.random() * 14 * 24 * 3600 * 1000);
      const info = insertPost.run(ids[u], body, mediaType, mediaUrl, createdAt);
      const postId = Number(info.lastInsertRowid);
      postCount++;

      // likes: 0–35 random users
      const likeCount = Math.floor(Math.random() * 36);
      for (let l = 0; l < likeCount; l++) {
        insertLike.run(postId, ids[Math.floor(Math.random() * ids.length)]);
      }
      // comments: 0–4 random users
      const commentCount = Math.floor(Math.random() * 5);
      for (let c = 0; c < commentCount; c++) {
        insertComment.run(postId, ids[Math.floor(Math.random() * ids.length)],
          COMMENT_TEXTS[Math.floor(Math.random() * COMMENT_TEXTS.length)],
          createdAt + Math.floor(Math.random() * 6 * 3600 * 1000));
      }
    }
  }

  // 3. a few reposts so the feed has some variety
  const insertRepost = db.prepare('INSERT INTO posts (user_id, body, media_type, media_url, shared_from, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const allPosts = db.prepare('SELECT id FROM posts WHERE shared_from IS NULL').all().map((r) => r.id);
  for (let i = 0; i < 20 && allPosts.length; i++) {
    const src = allPosts[Math.floor(Math.random() * allPosts.length)];
    insertRepost.run(ids[Math.floor(Math.random() * ids.length)], '', 'none', '', src, now - Math.floor(Math.random() * 3 * 24 * 3600 * 1000));
  }

  // 4. a seeded group so chats have something to say
  const existingGroup = db.prepare('SELECT COUNT(*) AS n FROM groups').get().n;
  if (!existingGroup) {
    const g = db.prepare('INSERT INTO groups (name, created_by, created_at) VALUES (?, ?, ?)').run('Campus Squad', ids[0], now - 86400000);
    const gid = Number(g.lastInsertRowid);
    const gm = db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)');
    for (let i = 0; i < 8; i++) gm.run(gid, ids[i]);
    db.prepare('INSERT INTO messages (sender_id, to_user_id, body, created_at) VALUES (?, ?, ?, ?)').run(ids[0], ids[1], 'Hi Ben! Welcome to ChatLite 👋', now - 60000);
    db.prepare('INSERT INTO messages (sender_id, group_id, body, created_at) VALUES (?, ?, ?, ?)').run(ids[0], gid, 'Welcome to Campus Squad, everyone!', now - 60000);
  }

  console.log(`Seeded ${ids.length} users, ${postCount} posts (${videos.length} demo videos available).`);
}

seedDemo();

module.exports = { db, hashPassword, verifyPassword, UPLOAD_DIR, MEDIA_DIR };
