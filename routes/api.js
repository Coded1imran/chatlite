// JSON API for the Full (smartphone/laptop) experience: message polling,
// typing indicators, online status. Lite mode never calls these.
const express = require('express');
const { db } = require('../lib/db');

const r = express.Router();

// typing[fromUserId][conv] = timestamp of last keystroke
const typing = new Map();
function pruneTyping(now) {
  for (const [k, ts] of typing) if (now - ts > 5000) typing.delete(k);
}

r.post('/api/typing', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'login required' });
  const conv = String(req.body.conv || '');
  if (!/^(u|g):\d+$/.test(conv)) return res.status(400).json({ error: 'bad conv' });
  const now = Date.now();
  typing.set(`${req.user.id}:${conv}`, now);
  pruneTyping(now);
  res.json({ ok: true });
});

r.get('/api/poll', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'login required' });
  const me = req.user;
  const conv = String(req.query.conv || '');
  const after = Math.max(0, Number(req.query.after || 0));
  const m = conv.match(/^(u|g):(\d+)$/);
  if (!m) return res.status(400).json({ error: 'bad conv' });

  const now = Date.now();
  pruneTyping(now);

  if (m[1] === 'u') {
    const peerId = Number(m[2]);
    const peer = db.prepare('SELECT id, last_seen FROM users WHERE id = ?').get(peerId);
    if (!peer || peer.id === me.id) return res.status(404).json({ error: 'no peer' });
    const rows = db.prepare(`SELECT m.id, m.sender_id, m.body, m.created_at, u.display_name AS sender
      FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE ((m.sender_id = ? AND m.to_user_id = ?) OR (m.sender_id = ? AND m.to_user_id = ?)) AND m.id > ?
      ORDER BY m.id ASC LIMIT 100`).all(me.id, peerId, peerId, me.id, after);
    const msgs = rows.map((row) => ({ id: row.id, sender: row.sender, sender_id: row.sender_id, body: row.body, t: row.created_at, mine: row.sender_id === me.id }));
    const names = [];
    for (const [k, ts] of typing) {
      if (now - ts > 3000) continue;
      const parts = k.split(':');
      const fromId = Number(parts[0]);
      if (parts.slice(1).join(':') === conv && fromId !== me.id) {
        const u = db.prepare('SELECT display_name FROM users WHERE id = ?').get(fromId);
        if (u) names.push(u.display_name);
      }
    }
    return res.json({ msgs, typing: names, online: now - Number(peer.last_seen) < 60000 });
  }

  // group
  const gid = Number(m[2]);
  const member = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(gid, me.id);
  if (!member) return res.status(403).json({ error: 'not a member' });
  const rows = db.prepare(`SELECT m.id, m.sender_id, m.body, m.created_at, u.display_name AS sender
    FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.group_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT 100`).all(gid, after);
  const msgs = rows.map((row) => ({ id: row.id, sender: row.sender, sender_id: row.sender_id, body: row.body, t: row.created_at, mine: row.sender_id === me.id }));
  const names = [];
  for (const [k, ts] of typing) {
    if (now - ts > 3000) continue;
    const parts = k.split(':');
    const fromId = Number(parts[0]);
    if (parts.slice(1).join(':') === conv && fromId !== me.id) {
      const u = db.prepare('SELECT display_name FROM users WHERE id = ?').get(fromId);
      if (u) names.push(u.display_name);
    }
  }
  res.json({ msgs, typing: names });
});

module.exports = r;
