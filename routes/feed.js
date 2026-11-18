// Feed: statuses, posts (photos/videos), likes, comments, reposts, profiles.
// Works for everyone (no following required). Lite mode = plain forms,
// Full mode = same forms + light JS enhancements (like/share without reload).
const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { db, UPLOAD_DIR } = require('../lib/db');
const { esc, timeAgo, avatarHtml, page, header } = require('../lib/render');

const r = express.Router();

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/webm': '.webm' };
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(8).toString('hex') + (EXT[file.mimetype] || '')),
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, !!EXT[file.mimetype]),
});

function handleUpload(req, res, next) {
  upload.single('media')(req, res, (err) => {
    if (err) return res.redirect('/feed?e=upload');
    next();
  });
}

function safeBack(req, fallback = '/feed') {
  const ref = req.get('referer');
  if (ref && /^https?:\/\//.test(ref)) {
    try {
      const u = new URL(ref);
      if (u.origin === `${req.protocol}://${req.get('host')}` && u.pathname.startsWith('/')) return u.pathname + u.search;
    } catch {}
  }
  return fallback;
}

// The one query that shapes a post row with counts for a viewer
function shapePost(where, params, viewerId, limit, offset) {
  return db.prepare(`SELECT p.id, p.user_id, p.body, p.media_type, p.media_url, p.shared_from, p.created_at,
      u.username, u.display_name,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
      (SELECT COUNT(*) FROM posts rp WHERE rp.shared_from = p.id) AS repost_count,
      (SELECT 1 FROM likes l2 WHERE l2.post_id = p.id AND l2.user_id = ?) AS liked_by_me
    FROM posts p JOIN users u ON u.id = p.user_id
    ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`)
    .all(viewerId, ...params, limit, offset);
}

function loadPost(postId, viewerId) {
  const rows = shapePost('WHERE p.id = ?', [postId], viewerId, 1, 0);
  return rows[0] || null;
}

function loadComments(postId, all) {
  const rows = db.prepare(`SELECT c.id, c.body, c.created_at, u.username, u.display_name
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.id DESC LIMIT ?`)
    .all(postId, all ? 500 : 2);
  return rows.reverse();
}

/* ------------------------------- media ------------------------------- */
function mediaHtml(media, mode) {
  if (media.media_type === 'image' && media.media_url) {
    return mode === 'lite'
      ? `<p><a href="${esc(media.media_url)}"><img class="pmedia" src="${esc(media.media_url)}" alt="Photo"></a></p>`
      : `<div class="pmwrap"><img class="pmedia" src="${esc(media.media_url)}" alt="Photo" loading="lazy"></div>`;
  }
  if (media.media_type === 'video' && media.media_url) {
    return mode === 'lite'
      ? `<p><a class="video-link" href="${esc(media.media_url)}">&#9654; Watch video</a></p>`
      : `<div class="pmwrap"><video class="pmedia" src="${esc(media.media_url)}" controls preload="metadata"></video></div>`;
  }
  return '';
}

/* ------------------------------- card ------------------------------- */
function cardHtml(post, viewerId, mode, opts = {}) {
  // For a repost, show the original post's content + counts inside
  let inner = post;
  if (post.shared_from) {
    inner = loadPost(post.shared_from, viewerId) || {
      id: 0, body: '', media_type: 'none', media_url: '', username: 'deleted',
      display_name: 'Deleted post', like_count: 0, comment_count: 0, repost_count: 0, liked_by_me: 0,
    };
  }

  const shownComments = loadComments(inner.id, opts.allComments && !post.shared_from);
  const liked = !!inner.liked_by_me;
  const repostLine = post.shared_from
    ? `<div class="repost-line">&#128257; <a href="/profile/${esc(post.username)}">${esc(post.display_name)}</a> reposted</div>`
    : '';
  const comments = shownComments.map((c) => `
    <div class="pcomment">${avatarHtml(c.display_name, 'xs')}<a href="/profile/${esc(c.username)}">${esc(c.display_name)}</a> ${esc(c.body)}</div>`).join('');
  const moreComments = inner.comment_count > shownComments.length
    ? `<a class="hint" href="/post/${inner.id}">View all ${inner.comment_count} comments</a>` : '';

  const likeForm = `
    <form class="like-form inline" method="post" action="/like">
      <input type="hidden" name="post_id" value="${inner.id}">
      <button type="submit" class="act${liked ? ' liked' : ''}">&#128077; <span class="act-label">${liked ? 'Liked' : 'Like'}</span> <span class="act-count">${inner.like_count}</span></button>
    </form>`;
  const repostForm = `
    <form class="repost-form inline" method="post" action="/repost">
      <input type="hidden" name="post_id" value="${inner.id}">
      <button type="submit" class="act">&#128257; Repost <span class="act-count">${inner.repost_count}</span></button>
    </form>`;

  return `
<article class="pcard${post.shared_from ? ' is-repost' : ''}">
  ${repostLine}
  <div class="phead">
    ${avatarHtml(inner.display_name)}
    <a class="pname" href="/profile/${esc(inner.username)}">${esc(inner.display_name)}</a>
    <small class="ptime">${timeAgo(post.shared_from ? post.created_at : post.created_at)}</small>
  </div>
  ${inner.body ? `<p class="pbody">${esc(inner.body)}</p>` : ''}
  ${mediaHtml(inner, mode)}
  <div class="pstats"><small>${inner.like_count} like${inner.like_count === 1 ? '' : 's'} · ${inner.comment_count} comment${inner.comment_count === 1 ? '' : 's'} · ${inner.repost_count} repost${inner.repost_count === 1 ? '' : 's'}</small></div>
  <div class="pacts">
    ${likeForm}
    <a class="act" href="/post/${inner.id}">&#128172; Comment <span class="act-count">${inner.comment_count}</span></a>
    ${repostForm}
    <a class="act share-btn" href="/post/${inner.id}" data-share="${inner.id}">&#128279; Share</a>
  </div>
  <div class="pcomments">${comments}${moreComments}</div>
  <form class="comment-form" method="post" action="/comment">
    <input type="hidden" name="post_id" value="${inner.id}">
    <input type="text" name="body" placeholder="Write a comment…" maxlength="500" required>
    <button type="submit">Post</button>
  </form>
</article>`;
}

/* ------------------------------ pages ------------------------------ */
const PER_PAGE = 20;

r.get('/feed', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const perPage = mode === 'lite' ? 10 : PER_PAGE;
  const page_ = Math.max(1, Number(req.query.page || 1));
  const posts = shapePost('', [], me.id, perPage, (page_ - 1) * perPage);
  const total = db.prepare('SELECT COUNT(*) AS n FROM posts').get().n;

  const firstName = me.display_name.split(/\s+/)[0];
  const composer = `
<form class="composer card" method="post" action="/post" enctype="multipart/form-data">
  <div class="composer-row">
    ${avatarHtml(me.display_name)}
    <textarea name="body" placeholder="What&#39;s on your mind, ${esc(firstName)}?" maxlength="1000" rows="2"></textarea>
  </div>
  <div class="composer-actions">
    <label class="btn ghost">&#128247; Photo / Video <input type="file" name="media" accept="image/*,video/*" hidden></label>
    <span id="file-name" class="hint"></span>
    <button type="submit">Post</button>
  </div>
</form>`;

  const list = posts.length
    ? posts.map((p) => cardHtml(p, me.id, mode)).join('')
    : '<p class="hint">No posts yet. Be the first to share something!</p>';

  const pager = [];
  if (page_ > 1) pager.push(`<a class="btn ghost" href="/feed?page=${page_ - 1}">← Newer posts</a>`);
  if (page_ * perPage < total) pager.push(`<a class="btn ghost" href="/feed?page=${page_ + 1}">Older posts →</a>`);

  const body = `${header(mode, me, 'Feed')}
<main class="page feed">
${composer}
${list}
<div class="pager">${pager.join(' ')}</div>
</main>`;
  res.send(page({ mode, title: 'Feed', user: me, body }));
});

r.get('/profile/:username', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const profile = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.params.username).toLowerCase());
  if (!profile) return res.status(404).send('User not found');

  const page_ = Math.max(1, Number(req.query.page || 1));
  const perPage = mode === 'lite' ? 10 : PER_PAGE;
  const posts = shapePost('WHERE p.user_id = ?', [profile.id], me.id, perPage, (page_ - 1) * perPage);
  const postCount = db.prepare('SELECT COUNT(*) AS n FROM posts WHERE user_id = ?').get(profile.id).n;
  const on = Date.now() - Number(profile.last_seen) < 60000;

  const hero = `
<div class="profile-hero card">
  <div class="ph-avatar">${avatarHtml(profile.display_name, 'lg')}</div>
  <div class="ph-info">
    <h1>${esc(profile.display_name)}</h1>
    <p class="hint">@${esc(profile.username)} · ${postCount} post${postCount === 1 ? '' : 's'} · ${on ? '<span class="online on">● online</span>' : '<span class="online off">○ offline</span>'}</p>
    ${profile.bio ? `<p class="ph-bio">${esc(profile.bio)}</p>` : ''}
  </div>
</div>`;

  const list = posts.length
    ? posts.map((p) => cardHtml(p, me.id, mode)).join('')
    : '<p class="hint">No posts yet.</p>';

  const pager = [];
  if (page_ > 1) pager.push(`<a class="btn ghost" href="/profile/${esc(profile.username)}?page=${page_ - 1}">← Newer</a>`);
  if (page_ * perPage < postCount) pager.push(`<a class="btn ghost" href="/profile/${esc(profile.username)}?page=${page_ + 1}">Older →</a>`);

  const body = `${header(mode, me, 'Feed')}
<main class="page feed">
${hero}
${list}
<div class="pager">${pager.join(' ')}</div>
</main>`;
  res.send(page({ mode, title: profile.display_name, user: me, body }));
});

r.get('/post/:id', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const post = loadPost(Number(req.params.id), me.id);
  if (!post) return res.status(404).send('Post not found');

  const shareUrl = `${req.protocol}://${req.get('host')}/post/${post.id}`;
  const card = cardHtml(post, me.id, mode, { allComments: true });

  const body = `${header(mode, me, 'Feed')}
<main class="page feed">
  <p><a href="/feed">← Back to feed</a></p>
  ${card}
  <div class="share-box card">
    <b>Share this post</b>
    <p class="hint">${esc(shareUrl)}</p>
    <button class="share-btn btn" type="button" data-copy="${esc(shareUrl)}">Copy link</button>
  </div>
</main>`;
  res.send(page({ mode, title: 'Post', user: me, body }));
});

/* ------------------------------ actions ------------------------------ */
r.post('/post', handleUpload, (req, res) => {
  if (!req.user) return res.redirect('/login');
  const body = String(req.body.body || '').trim().slice(0, 1000);
  const file = req.file;
  if (!body && !file) return res.redirect(safeBack(req, '/feed'));

  let mediaType = 'none', mediaUrl = '';
  if (file) {
    mediaType = file.mimetype.startsWith('video/') ? 'video' : 'image';
    mediaUrl = '/uploads/' + file.filename;
  }
  db.prepare('INSERT INTO posts (user_id, body, media_type, media_url, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.id, body, mediaType, mediaUrl, Date.now());
  res.redirect(303, safeBack(req, '/feed'));
});

r.post('/like', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const postId = Number(req.body.post_id);
  const back = safeBack(req);
  if (!postId) return res.redirect(back);
  const existing = db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').get(postId, req.user.id);
  if (existing) db.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').run(postId, req.user.id);
  else db.prepare('INSERT INTO likes (post_id, user_id) VALUES (?, ?)').run(postId, req.user.id);
  const count = db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id = ?').get(postId).n;
  if ((req.get('accept') || '').includes('json') || req.query.api) {
    return res.json({ liked: !existing, count });
  }
  res.redirect(302, back);
});

r.post('/comment', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const postId = Number(req.body.post_id);
  const text = String(req.body.body || '').trim().slice(0, 500);
  const back = safeBack(req);
  if (!postId || !text) return res.redirect(back);
  db.prepare('INSERT INTO comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)')
    .run(postId, req.user.id, text, Date.now());
  res.redirect(302, back);
});

r.post('/repost', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const postId = Number(req.body.post_id);
  const back = safeBack(req);
  const original = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
  if (!original || postId === undefined) return res.redirect(back);
  db.prepare('INSERT INTO posts (user_id, body, media_type, media_url, shared_from, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(req.user.id, '', 'none', '', postId, Date.now());
  if ((req.get('accept') || '').includes('json') || req.query.api) {
    const count = db.prepare('SELECT COUNT(*) AS n FROM posts WHERE shared_from = ?').get(postId).n;
    return res.json({ reposted: true, count });
  }
  res.redirect(302, back);
});

module.exports = r;
