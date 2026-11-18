// Chats: conversation list, direct chats, group chats, people, group management.
// All sending works via plain HTML form POST — no JavaScript needed.
const express = require('express');
const { db } = require('../lib/db');
const { esc, fmtTime, page, header, msgHtml } = require('../lib/render');

const r = express.Router();

const ONLINE_MS = 60 * 1000;
const isOnline = (lastSeen) => Date.now() - Number(lastSeen) < ONLINE_MS;
const onlineSpan = (u, mode) => {
  const on = isOnline(u.last_seen);
  if (mode === 'lite') return on ? '<span class="on">● online</span>' : `<span class="off">○ last seen ${fmtTime(u.last_seen)}</span>`;
  return `<span class="online ${on ? 'on' : 'off'}">${on ? '● online' : '○ offline'}</span>`;
};

function lastRead(meId, conv) {
  const row = db.prepare('SELECT last_msg_id FROM conversation_reads WHERE user_id = ? AND conv = ?').get(meId, conv);
  return row ? row.last_msg_id : 0;
}

function markRead(meId, conv, msgId) {
  if (!msgId) return;
  db.prepare(`INSERT INTO conversation_reads (user_id, conv, last_msg_id) VALUES (?, ?, ?)
    ON CONFLICT(user_id, conv) DO UPDATE SET last_msg_id = MAX(last_msg_id, excluded.last_msg_id)`)
    .run(meId, conv, msgId);
}

function unreadBadge(mode, n) {
  return n > 0 ? ` <span class="unread">${n} new</span>` : '';
}

// ---------- Conversation list ----------
r.get('/chats', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;

  // Direct conversations: every user I have exchanged messages with
  const myMsgs = db.prepare('SELECT id, sender_id, to_user_id, body, created_at FROM messages WHERE to_user_id IS NOT NULL AND (sender_id = ? OR to_user_id = ?) ORDER BY id ASC').all(me.id, me.id);
  const byPeer = new Map();
  for (const m of myMsgs) {
    const peerId = m.sender_id === me.id ? m.to_user_id : m.sender_id;
    byPeer.set(peerId, m);
  }
  const directs = [];
  for (const [peerId, m] of byPeer) {
    const peer = db.prepare('SELECT id, username, display_name, last_seen FROM users WHERE id = ?').get(peerId);
    if (!peer) continue;
    const conv = 'u:' + peerId;
    const unread = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE sender_id = ? AND to_user_id = ? AND id > ?').get(peerId, me.id, lastRead(me.id, conv)).n;
    directs.push({ peer, m, unread, href: `/chat/u/${peer.username}` });
  }
  directs.sort((a, b) => b.m.id - a.m.id);

  // Group conversations
  const myGroups = db.prepare('SELECT g.id, g.name FROM groups g JOIN group_members gm ON gm.group_id = g.id WHERE gm.user_id = ? ORDER BY g.id').all(me.id);
  const groups = myGroups.map((g) => {
    const conv = 'g:' + g.id;
    const last = db.prepare('SELECT id, body, created_at FROM messages WHERE group_id = ? ORDER BY id DESC LIMIT 1').get(g.id);
    const unread = last
      ? db.prepare('SELECT COUNT(*) AS n FROM messages WHERE group_id = ? AND sender_id != ? AND id > ?').get(g.id, me.id, lastRead(me.id, conv)).n
      : 0;
    return { g, last, unread, href: `/chat/g/${g.id}` };
  });
  groups.sort((a, b) => (b.last ? b.last.id : 0) - (a.last ? a.last.id : 0));

  const directHtml = directs.length
    ? directs.map((d) => `
<div class="item">
  <a href="${d.href}">${esc(d.peer.display_name)}</a> ${onlineSpan(d.peer, mode)}${unreadBadge(mode, d.unread)}<br>
  <small>${esc(d.m.body).slice(0, 60)} · ${fmtTime(d.m.created_at)}</small>
</div>`).join('')
    : '<p class="hint">No chats yet. <a href="/people">Find people</a> to start chatting.</p>';

  const groupHtml = groups.length
    ? groups.map((g) => `
<div class="item">
  <a href="${g.href}">👥 ${esc(g.g.name)}</a>${unreadBadge(mode, g.unread)}<br>
  ${g.last ? `<small>${esc(g.last.body).slice(0, 60)} · ${fmtTime(g.last.created_at)}</small>` : '<small>No messages yet</small>'}
</div>`).join('')
    : '<p class="hint">You are not in any group. <a href="/groups">Browse groups</a> or <a href="/new-group">create one</a>.</p>';

  const body = `${header(mode, me, 'Chats')}
<h2>Your chats</h2>
${directHtml}
<h2>Groups</h2>
${groupHtml}`;
  res.send(page({ mode, title: 'Chats', user: me, body }));
});

// ---------- People ----------
r.get('/people', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const users = db.prepare('SELECT id, username, display_name, last_seen FROM users WHERE id != ? ORDER BY display_name').all(me.id);
  const list = users.length
    ? users.map((u) => `
<div class="item">
  <a href="/chat/u/${esc(u.username)}">${esc(u.display_name)}</a> ${onlineSpan(u, mode)}<br>
  <small>@${esc(u.username)}</small>
</div>`).join('')
    : '<p class="hint">No other users yet. Invite a friend to register!</p>';
  const body = `${header(mode, me, 'People')}
<h2>People</h2>
${list}`;
  res.send(page({ mode, title: 'People', user: me, body }));
});

// ---------- Direct chat ----------
r.get('/chat/u/:username', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const peer = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.params.username).toLowerCase());
  if (!peer) return res.status(404).send('User not found');
  if (peer.id === me.id) return res.redirect('/chats');

  const conv = 'u:' + peer.id;
  const rows = db.prepare(`SELECT m.*, u.display_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE (m.sender_id = ? AND m.to_user_id = ?) OR (m.sender_id = ? AND m.to_user_id = ?)
    ORDER BY m.id DESC LIMIT 300`).all(me.id, peer.id, peer.id, me.id);
  rows.reverse();
  if (rows.length) markRead(me.id, conv, rows[rows.length - 1].id);

  const msgs = rows.map((m) => msgHtml(m, me.id, mode)).join('');
  const online = onlineSpan(peer, mode);
  const refresh = mode === 'lite' ? 6 : undefined;
  const lastId = rows.length ? rows[rows.length - 1].id : 0;

  const chatArea = `
<main id="chat-root" class="chat" data-conv="${conv}" data-last-id="${lastId}" data-me-id="${me.id}">
  <div class="chat-head"><a class="back" href="/chats">←</a> <b>${esc(peer.display_name)}</b> <small>@${esc(peer.username)}</small> ${online}</div>
  <div id="msg-list" class="msgs">${msgs || '<p class="hint">Say hello 👋</p>'}</div>
  <div id="typing" class="typing"></div>
  <form id="composer" class="composer" method="post" action="/send">
    <input type="hidden" name="conv" value="${conv}">
    <input type="text" id="msg-input" name="text" maxlength="1000" placeholder="Type a message…" required autocomplete="off">
    <button type="submit">Send</button>
  </form>
  ${mode === 'lite' ? '<div class="hint">Page auto-refreshes every 6s · <a href="/chat/u/' + esc(peer.username) + '">Refresh now</a></div>' : ''}
</main>`;
  const head = mode === 'full' ? `<style>body{padding:0}</style>` : '';
  res.send(page({ mode, title: peer.display_name, user: me, body: chatArea, refresh, head }));
});

// ---------- Group chat ----------
r.get('/chat/g/:id', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const gid = Number(req.params.id);
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(gid);
  if (!group) return res.status(404).send('Group not found');

  const member = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(gid, me.id);
  if (!member) {
    const body = `${header(mode, me)}
<div class="item"><h2>👥 ${esc(group.name)}</h2>
<p class="hint">You are not a member of this group yet.</p>
<form method="post" action="/group/join"><input type="hidden" name="id" value="${gid}"><button type="submit">Join group</button></form>
</div>`;
    return res.send(page({ mode, title: group.name, user: me, body }));
  }

  const conv = 'g:' + gid;
  const rows = db.prepare(`SELECT m.*, u.display_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.group_id = ? ORDER BY m.id DESC LIMIT 300`).all(gid);
  rows.reverse();
  if (rows.length) markRead(me.id, conv, rows[rows.length - 1].id);

  const msgs = rows.map((m) => msgHtml(m, me.id, mode)).join('');
  const refresh = mode === 'lite' ? 6 : undefined;
  const lastId = rows.length ? rows[rows.length - 1].id : 0;

  const chatArea = `
<main id="chat-root" class="chat" data-conv="${conv}" data-last-id="${lastId}" data-me-id="${me.id}">
  <div class="chat-head"><a class="back" href="/chats">←</a> 👥 <b>${esc(group.name)}</b></div>
  <div id="msg-list" class="msgs">${msgs || '<p class="hint">No messages yet. Start the conversation!</p>'}</div>
  <div id="typing" class="typing"></div>
  <form id="composer" class="composer" method="post" action="/send">
    <input type="hidden" name="conv" value="${conv}">
    <input type="text" id="msg-input" name="text" maxlength="1000" placeholder="Type a message…" required autocomplete="off">
    <button type="submit">Send</button>
  </form>
  ${mode === 'lite' ? '<div class="hint">Page auto-refreshes every 6s · <a href="/chat/g/' + gid + '">Refresh now</a></div>' : ''}
</main>`;
  const head = mode === 'full' ? '<style>body{padding:0}</style>' : '';
  res.send(page({ mode, title: group.name, user: me, body: chatArea, refresh, head }));
});

// ---------- Send a message (works for direct + group, both modes) ----------
r.post('/send', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const conv = String(req.body.conv || '');
  const text = String(req.body.text || '').trim().slice(0, 1000);
  const back = req.get('referer') && /^https?:\/\//.test(req.get('referer')) ? req.get('referer') : null;

  const m = conv.match(/^(u|g):(\d+)$/);
  if (!text || !m) return back ? res.redirect(303, back) : res.redirect('/chats');

  const now = Date.now();
  if (m[1] === 'u') {
    const peer = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(m[2]));
    if (!peer || peer.id === me.id) return back ? res.redirect(303, back) : res.redirect('/chats');
    const info = db.prepare('INSERT INTO messages (sender_id, to_user_id, body, created_at) VALUES (?, ?, ?, ?)').run(me.id, peer.id, text, now);
    markRead(me.id, conv, Number(info.lastInsertRowid));
  } else {
    const gid = Number(m[2]);
    const member = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(gid, me.id);
    if (!member) return back ? res.redirect(303, back) : res.redirect('/chats');
    const info = db.prepare('INSERT INTO messages (sender_id, group_id, body, created_at) VALUES (?, ?, ?, ?)').run(me.id, gid, text, now);
    markRead(me.id, conv, Number(info.lastInsertRowid));
  }
  return back ? res.redirect(303, back) : res.redirect('/chats');
});

// ---------- Groups ----------
r.get('/groups', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const mode = req.mode;
  const all = db.prepare('SELECT g.id, g.name FROM groups g ORDER BY g.id').all();
  const list = all.map((g) => {
    const n = db.prepare('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?').get(g.id).n;
    const mine = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(g.id, me.id);
    const actions = mine
      ? `<a href="/chat/g/${g.id}">Open</a> · <form class="inline" method="post" action="/group/leave"><input type="hidden" name="id" value="${g.id}"><button class="linkbtn" type="submit">Leave</button></form>`
      : `<form class="inline" method="post" action="/group/join"><input type="hidden" name="id" value="${g.id}"><button class="linkbtn" type="submit">Join</button></form>`;
    return `<div class="item">👥 <b>${esc(g.name)}</b> <small>(${n} member${n === 1 ? '' : 's'})</small><br>${actions}</div>`;
  }).join('');
  const body = `${header(mode, me, 'Groups')}
<h2>Groups</h2>
${list || '<p class="hint">No groups yet.</p>'}
<p><a class="btn" href="/new-group">+ Create a group</a></p>`;
  res.send(page({ mode, title: 'Groups', user: me, body }));
});

r.post('/group/join', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const gid = Number(req.body.id);
  const group = db.prepare('SELECT id FROM groups WHERE id = ?').get(gid);
  if (group) db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)').run(gid, req.user.id);
  res.redirect(303, '/chat/g/' + gid);
});

r.post('/group/leave', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const gid = Number(req.body.id);
  db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(gid, req.user.id);
  res.redirect(303, '/groups');
});

r.get('/new-group', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const mode = req.mode;
  const body = `${header(mode, req.user, 'New group')}
<h2>Create a group</h2>
<form method="post" action="/new-group">
  <input type="text" name="name" placeholder="Group name" maxlength="40" required><br>
  <input type="text" name="members" placeholder="Invite by username (comma separated)" maxlength="500"><br>
  <button type="submit">Create group</button>
</form>
<p class="hint">Example: ada, ben — you are added automatically.</p>`;
  res.send(page({ mode, title: 'New group', user: req.user, body }));
});

r.post('/new-group', (req, res) => {
  if (!req.user) return res.redirect('/login');
  const me = req.user;
  const name = String(req.body.name || '').trim().slice(0, 40);
  const membersCsv = String(req.body.members || '');
  if (!name) return res.redirect('/new-group');

  const info = db.prepare('INSERT INTO groups (name, created_by, created_at) VALUES (?, ?, ?)').run(name, me.id, Date.now());
  const gid = Number(info.lastInsertRowid);
  db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').run(gid, me.id);

  const usernames = membersCsv.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const u of usernames) {
    const row = db.prepare('SELECT id FROM users WHERE username = ?').get(u);
    if (row) db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)').run(gid, row.id);
  }
  res.redirect(303, '/chat/g/' + gid);
});

module.exports = r;
