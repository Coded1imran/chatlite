// Register / login / logout — plain HTML forms so button phones work with no JS.
const express = require('express');
const { db, hashPassword, verifyPassword } = require('../lib/db');
const { setSession, clearSession } = require('../lib/session');
const { esc, page } = require('../lib/render');

const r = express.Router();

function authForm(mode, kind, error, hint) {
  const isLogin = kind === 'login';
  const body = `
<div class="auth-card">
  <h1>💬 ChatLite</h1>
  <p class="tagline">${isLogin ? 'Log in to your account' : 'Create your account'}</p>
  ${error ? `<div class="err">${esc(error)}</div>` : ''}
  ${hint ? `<div class="ok">${hint}</div>` : ''}
  <form method="post" action="/${kind}">
    <input type="text" name="username" placeholder="Username" maxlength="20" required value="${esc(req_val('username'))}">
    ${isLogin ? '' : `<input type="text" name="display_name" placeholder="Display name (e.g. Ada Obi)" maxlength="40" required value="${esc(req_val('display_name'))}">`}
    <input type="password" name="password" placeholder="Password (min 6 characters)" maxlength="100" required>
    <button type="submit">${isLogin ? 'Log in' : 'Create account'}</button>
  </form>
  <p class="hint">${isLogin ? 'New here? <a href="/register">Create an account</a>' : 'Already registered? <a href="/login">Log in</a>'}</p>
  <p class="hint">Demo accounts: <b>ada</b>, <b>ben</b>, <b>chidi</b> — password <b>password123</b></p>
</div>`;
  return page({ mode, title: isLogin ? 'Log in' : 'Register', body });
}

// Tiny helper to re-fill form values after an error
let lastBody = {};
function req_val(key) {
  return lastBody[key] || '';
}

r.use(['/login', '/register'], (req, res, next) => {
  if (req.method === 'POST') lastBody = req.body || {};
  else lastBody = {}; // clear stale form values when just viewing the page
  next();
});

r.get('/', (req, res) => res.redirect(req.user ? '/feed' : '/login'));

r.get('/login', (req, res) => {
  if (req.user) return res.redirect('/chats');
  res.send(authForm(req.mode, 'login'));
});

r.post('/login', (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !verifyPassword(password, user.pass_hash)) {
    return res.send(authForm(req.mode, 'login', 'Wrong username or password.'));
  }
  setSession(res, user.id);
  db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now(), user.id);
  res.redirect(303, '/chats');
});

r.get('/register', (req, res) => {
  if (req.user) return res.redirect('/chats');
  res.send(authForm(req.mode, 'register'));
});

r.post('/register', (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const displayName = String(req.body.display_name || '').trim();
  const password = String(req.body.password || '');

  let error = null;
  if (!/^[a-z0-9_]{3,20}$/.test(username)) error = 'Username must be 3–20 letters, numbers or _ (no spaces).';
  else if (displayName.length < 1 || displayName.length > 40) error = 'Please enter a display name (1–40 characters).';
  else if (password.length < 6) error = 'Password must be at least 6 characters.';
  else if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) error = 'That username is taken. Try another.';

  if (error) return res.send(authForm(req.mode, 'register', error));

  const info = db.prepare('INSERT INTO users (username, display_name, pass_hash, last_seen, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(username, displayName, hashPassword(password), Date.now(), Date.now());
  setSession(res, Number(info.lastInsertRowid));
  res.redirect(303, '/chats');
});

r.get('/logout', (req, res) => {
  clearSession(res);
  res.redirect('/login');
});

module.exports = r;
