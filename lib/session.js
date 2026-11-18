// Tiny signed-cookie sessions — no extra dependencies.
const { createHmac, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SECRET_FILE = path.join(__dirname, '..', 'data', 'secret.txt');
let secret;
try {
  secret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
} catch {
  secret = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(SECRET_FILE, secret); // fails silently on read-only hosts (Vercel)
  } catch {}
}

const COOKIE = 'chatlite_session';
const MAX_AGE = 30 * 24 * 3600; // 30 days

function sign(value) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1) {
      try {
        out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
      }
    }
  }
  return out;
}

function setSession(res, userId) {
  const exp = Date.now() + MAX_AGE * 1000;
  const val = `${userId}.${exp}.${sign(`${userId}.${exp}`)}`;
  res.append('Set-Cookie', `${COOKIE}=${val}; Path=/; HttpOnly; Max-Age=${MAX_AGE}; SameSite=Lax`);
}

function clearSession(res) {
  res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax`);
}

function getSession(cookies) {
  const val = cookies[COOKIE];
  if (!val) return null;
  const i = val.lastIndexOf('.');
  if (i < 0) return null;
  const base = val.slice(0, i);
  const sig = val.slice(i + 1);
  if (sig !== sign(base)) return null;
  const [id, exp] = base.split('.');
  if (!id || !exp || Number(exp) < Date.now()) return null;
  return { userId: Number(id) };
}

module.exports = { parseCookies, setSession, clearSession, getSession };
