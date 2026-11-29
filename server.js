// ChatLite server — one website, two experiences:
//   Lite mode (button phones): plain HTML + forms, auto-refresh, no JS needed.
//   Full mode (smartphones/laptops): same app + CSS + light JS (live chat).
const express = require('express');
const path = require('node:path');

let app;
try {
  const { db, UPLOAD_DIR } = require('./lib/db');
  const { detectMode } = require('./lib/ua');
  const session = require('./lib/session');

  app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1h' }));

  // Context: figure out mode (lite/full) + logged-in user on every request.
  app.use((req, res, next) => {
    const cookies = session.parseCookies(req);
    const qMode = req.query.mode;
    if (qMode === 'lite' || qMode === 'full') {
      res.append('Set-Cookie', `chatlite_mode=${qMode}; Path=/; Max-Age=31536000; SameSite=Lax`);
      req.mode = qMode;
    } else if (cookies.chatlite_mode === 'lite' || cookies.chatlite_mode === 'full') {
      req.mode = cookies.chatlite_mode;
    } else {
      req.mode = detectMode(req.headers['user-agent']);
    }

    req.user = null;
    const sess = session.getSession(cookies);
    if (sess) {
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(sess.userId);
      if (row) {
        req.user = row;
        db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now(), row.id);
      }
    }
    next();
  });

  app.use(require('./routes/auth'));
  app.use(require('./routes/feed'));
  app.use(require('./routes/chats'));
  app.use(require('./routes/api'));

  app.use((req, res) => res.status(404).send('Page not found'));
} catch (err) {
  // Startup failure: show the real error on the page instead of a blank 500,
  // so it can be diagnosed straight from the browser.
  console.error('ChatLite failed to start:', err);
  app = express();
  app.use((req, res) => {
    res.status(500).type('text').send(
      'ChatLite failed to start:\n\n' + (err && err.stack ? err.stack : String(err))
    );
  });
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`💬 ChatLite running → http://localhost:${PORT}`);
  console.log('   Force lite mode: any URL + ?mode=lite   |   Force full: ?mode=full');
});
