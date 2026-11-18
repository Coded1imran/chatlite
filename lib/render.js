// HTML rendering helpers. Lite mode = inline minimal CSS, no JS (works in Opera
// Mini / button phones). Full mode = linked stylesheet + progressive JS.
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function fmtTime(ts) {
  const d = new Date(Number(ts));
  const p = (n) => (n < 10 ? '0' : '') + n;
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

const LITE_CSS = [
  'body{font-family:Arial,sans-serif;font-size:15px;line-height:1.4;margin:0;padding:8px;background:#fff;color:#111;word-wrap:break-word}',
  'a{color:#0b6e4f}',
  '.top{background:#0b6e4f;color:#fff;padding:8px;margin:-8px -8px 8px}',
  '.top a{color:#fff;text-decoration:none;font-weight:bold;font-size:17px}',
  '.top .u{font-size:12px;opacity:.9}',
  '.nav{margin:4px 0 8px}',
  '.nav a{font-weight:bold;margin-right:4px}',
  '.brand-lite{font-size:17px}',
  'hr{border:none;border-top:1px solid #ddd;margin:8px 0}',
  '.item{padding:7px 0;border-bottom:1px solid #eee}',
  '.item a{font-weight:bold;text-decoration:none}',
  'small,.meta{color:#666;font-size:11px}',
  '.msg{margin:6px 0;padding:6px 8px;border:1px solid #ddd;border-radius:8px}',
  '.msg .meta{display:block;margin-bottom:2px}',
  '.msg.mine{background:#e8f6ef}',
  '.unread{background:#0b6e4f;color:#fff;border-radius:10px;padding:0 6px;font-size:12px}',
  '.on{color:#0b6e4f;font-weight:bold}.off{color:#888}',
  'input[type=text],input[type=password]{width:96%;font-size:16px;padding:8px;margin:3px 0;border:1px solid #bbb;border-radius:6px}',
  'button,.btn{font-size:15px;padding:8px 14px;background:#0b6e4f;color:#fff;border:0;border-radius:6px;margin:3px 0;display:inline-block;text-decoration:none}',
  '.err{background:#fdecec;color:#a00;padding:6px 8px;border-radius:6px;margin:6px 0}',
  '.ok{background:#e8f6ef;color:#0b6e4f;padding:6px 8px;border-radius:6px;margin:6px 0}',
  '.hint{font-size:12px;color:#666}',
  'h1,h2,h3{font-size:17px;margin:6px 0}',
  '.avatar{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:#0b6e4f;color:#fff;font-weight:bold;font-size:13px;vertical-align:middle;margin-right:6px}',
  '.pcard{border:1px solid #ddd;border-radius:10px;margin:10px 0;padding:10px;background:#fff}',
  '.pcard img,.pcard video{max-width:100%;border-radius:6px}',
  '.phead{margin-bottom:6px}',
  '.pbody{margin:6px 0;word-wrap:break-word}',
  '.pacts{margin:6px 0}',
  '.pacts .act,.pacts button{margin-right:10px;font-size:14px;background:#eef2f0;color:#0b6e4f;border:0;border-radius:6px;padding:6px 10px}',
  '.pacts .liked{background:#d7f5e9}',
  '.pcomment{font-size:14px;margin:4px 0}',
  '.comment-form input{display:inline-block;width:70%}',
  '.comment-form button{font-size:13px;padding:7px 10px}',
  '.video-link{display:inline-block;background:#0b6e4f;color:#fff;padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:bold}',
  '.composer textarea{width:96%;font-size:16px;padding:8px;border:1px solid #bbb;border-radius:6px;font-family:inherit}',
  '.pager{margin:10px 0;text-align:center}',
].join('');

const FULL_SHELL = (title, head, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · ChatLite</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>💬</text></svg>">
<link rel="stylesheet" href="/style.css">
${head}
<script src="/app.js" defer></script>
</head>
<body>
${body}
</body>
</html>`;

const LITE_SHELL = (title, refresh, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ChatLite</title>
${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}
<style>${LITE_CSS}</style>
</head>
<body>
${body}
</body>
</html>`;

// Top navigation bar (logged-in pages)
function header(mode, user, active) {
  const link = (href, label) =>
    mode === 'lite'
      ? `<a href="${href}">${label}</a> `
      : `<a href="${href}" class="${active === label ? 'active' : ''}">${label}</a>`;
  if (mode === 'lite') {
    return (
      `<div class="top"><a href="/feed">ChatLite</a></div>` +
      `<div class="u top" style="padding-top:0"><small>Logged in as <b>${esc(user.display_name)}</b></small></div>` +
      `<div class="nav">${link('/feed', 'Feed')}${link('/chats', 'Chats')}${link('/people', 'People')}${link('/groups', 'Groups')}${link('/new-group', 'New group')}${link('/logout', 'Log out')}</div><hr>`
    );
  }
  return (
    `<header class="topbar"><div class="brand"><a href="/feed">💬 ChatLite</a></div>` +
    `<nav>${link('/feed', 'Feed')}${link('/chats', 'Chats')}${link('/people', 'People')}${link('/groups', 'Groups')}${link('/new-group', 'New group')}</nav>` +
    `<a class="logout" href="/logout">Log out (${esc(user.username)})</a></header>`
  );
}

function page({ mode, title, user, active, body, refresh, head }) {
  if (mode === 'lite') return LITE_SHELL(title, refresh, body);
  return FULL_SHELL(title, head || '', body);
}

// One chat message, rendered for either mode
function msgHtml(m, meId, mode) {
  const mine = m.sender_id === meId;
  const name = mine ? 'Me' : esc(m.sender_name || m.sender_username || '?');
  const time = fmtTime(m.created_at);
  if (mode === 'lite') {
    return `<div class="msg${mine ? ' mine' : ''}"><span class="meta">${name} · ${time}</span>${esc(m.body)}</div>`;
  }
  return `<div class="msg${mine ? ' mine' : ''}"><span class="meta">${name} · ${time}</span><span class="body">${esc(m.body)}</span></div>`;
}

// Coloured initial-circle avatar (no images needed)
function avatarHtml(displayName, cls = '') {
  const name = String(displayName || '?');
  const parts = name.split(/\s+/).filter(Boolean);
  const ini = ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="avatar ${cls}" style="background:hsl(${h},55%,42%)">${esc(ini)}</span>`;
}

// "just now" / "5m" / "2h" / "3d" style timestamps
function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - Number(ts)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  if (s < 86400 * 7) return Math.floor(s / 86400) + 'd';
  return new Date(Number(ts)).toLocaleDateString();
}

module.exports = { esc, fmtTime, timeAgo, avatarHtml, page, header, msgHtml };
