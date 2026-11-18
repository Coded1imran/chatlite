// End-to-end checks for the Feed (posts, videos, likes, comments, reposts, profiles).
const BASE = 'http://localhost:3000';
const UA_LITE = 'Opera/9.80 (J2ME/MIDP; Opera Mini/5.0)';

async function login(username, ua) {
  const res = await fetch(BASE + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': ua || 'Mozilla/5.0 Chrome/120' },
    body: `username=${username}&password=password123`,
    redirect: 'manual',
  });
  if (res.status !== 303) throw new Error('login failed: ' + res.status);
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

function post(cookie, path, fields, ua) {
  const body = new URLSearchParams(fields).toString();
  return fetch(BASE + path, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': ua || 'Mozilla/5.0 Chrome/120', Accept: 'application/json' },
    body,
    redirect: 'manual',
  });
}

(async () => {
  const results = [];
  const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  const cookie = await login('ada');
  const { db } = require('./lib/db');

  // ---- demo data ----
  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  check(`50 demo users exist (${userCount})`, userCount >= 50);

  const perUser = db.prepare("SELECT u.username, COUNT(p.id) AS n FROM users u LEFT JOIN posts p ON p.user_id = u.id WHERE u.username IN ('ada','ben','chidi','chuka','ngozi','emeka','funke','tunde','amina','yemi','kelechi','amara','bisi','obinna','halima','sade','ibrahim','uche','nneka','musa','toyin','femi','zainab','kunle','ruth','david','grace','samuel','esther','joseph','mary','peter','blessing','victor','chiamaka','ifeanyi','oluchi','segun','bola','ekene','adaeze','somto','chinedu','lara','tobi','nnamdi','wale','tomi','kemi','john','sandra') GROUP BY u.id HAVING n < 5").all();
  check(`every demo user has 5+ posts (under-count: ${perUser.length})`, perUser.length === 0);

  const videoCount = db.prepare("SELECT COUNT(*) AS n FROM posts WHERE media_type = 'video'").get().n;
  check(`video posts exist (${videoCount})`, videoCount >= 50);

  const likeTotal = db.prepare('SELECT COUNT(*) AS n FROM likes').get().n;
  const commentTotal = db.prepare('SELECT COUNT(*) AS n FROM comments').get().n;
  const repostTotal = db.prepare('SELECT COUNT(*) AS n FROM posts WHERE shared_from IS NOT NULL').get().n;
  check(`likes/comments/reposts seeded (${likeTotal}/${commentTotal}/${repostTotal})`,
    likeTotal > 200 && commentTotal > 100 && repostTotal > 0);

  // ---- feed pages ----
  const feed = await (await fetch(BASE + '/feed', { headers: { Cookie: cookie } })).text();
  check('feed page renders', feed.includes('What&#39;s on your mind') || feed.includes("What's on your mind"));
  check('feed shows post cards', feed.includes('pcard'));
  check('feed has like buttons', feed.includes('like-form'));
  check('feed has comment forms', feed.includes('comment-form'));
  check('feed has repost + share', feed.includes('repost-form') && feed.includes('data-share'));

  const videoPost = db.prepare("SELECT id FROM posts WHERE media_type = 'video' AND shared_from IS NULL ORDER BY id DESC LIMIT 1").get();
  const videoPage = await (await fetch(BASE + '/post/' + videoPost.id, { headers: { Cookie: cookie } })).text();
  check('post page renders video', videoPage.includes('<video'));

  const photoPost = db.prepare("SELECT id FROM posts WHERE media_type = 'image' AND shared_from IS NULL ORDER BY id DESC LIMIT 1").get();
  const photoPage = await (await fetch(BASE + '/post/' + photoPost.id, { headers: { Cookie: cookie } })).text();
  check('post page renders photo', photoPage.includes('<img'));

  const anyPost = db.prepare('SELECT id FROM posts ORDER BY id DESC LIMIT 1').get();
  const likeRes = await post(cookie, '/like', { post_id: anyPost.id });
  const likeData = await likeRes.json();
  check('like API toggles + returns count', typeof likeData.liked === 'boolean' && typeof likeData.count === 'number');
  const likedNow = db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').get(anyPost.id, 1);
  check('like persisted in DB', !!likedNow);

  const commentRes = await post(cookie, '/comment', { post_id: anyPost.id, body: 'Automated test comment!' });
  check('comment accepted (redirect)', commentRes.status === 302 || commentRes.status === 303);
  check('comment persisted', !!db.prepare("SELECT 1 FROM comments WHERE body = 'Automated test comment!'").get());

  const repostRes = await post(cookie, '/repost', { post_id: anyPost.id });
  const repostData = await repostRes.json();
  check('repost API works', repostData.reposted === true && repostData.count >= 1);

  // ---- profile ----
  const profile = await (await fetch(BASE + '/profile/ada', { headers: { Cookie: cookie } })).text();
  check('profile page renders', profile.includes('Ada Obi') && profile.includes('pcard'));

  // ---- post creation via upload-less status ----
  const createRes = await post(cookie, '/post', { body: 'Test status from automated check' });
  check('new status accepted', createRes.status === 302 || createRes.status === 303);
  check('new status persisted', !!db.prepare("SELECT 1 FROM posts WHERE body = 'Test status from automated check'").get());

  // ---- lite mode feed ----
  const lite = await login('ada', UA_LITE);
  const liteFeed = await (await fetch(BASE + '/feed', { headers: { Cookie: lite, 'User-Agent': UA_LITE } })).text();
  check('lite feed has no JS bundle', !liteFeed.includes('/app.js'));
  check('lite feed has inline CSS', liteFeed.includes('body{font-family:Arial'));
  check('lite feed shows videos as links (no <video>)', !liteFeed.includes('<video') && liteFeed.includes('Watch video'));
  check('lite feed is small (<40KB)', liteFeed.length < 40000);

  // ---- public visibility: a brand-new user can read the feed ----
  const freshName = 'visitor' + Math.floor(Math.random() * 100000);
  const reg = await fetch(BASE + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `username=${freshName}&display_name=Fresh+Visitor&password=secret123`,
    redirect: 'manual',
  });
  const freshCookie = (reg.headers.get('set-cookie') || '').split(';')[0];
  const freshFeed = await (await fetch(BASE + '/feed', { headers: { Cookie: freshCookie } })).text();
  check('brand-new user sees everyone’s posts', freshFeed.includes('pcard'));

  console.log(results.join('\n'));
  const fails = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
})();
