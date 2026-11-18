/* ChatLite — Full mode progressive enhancements.
   Loaded only on smartphones/laptops. Button phones never download this:
   they get plain HTML + forms + auto-refresh instead. */
(function () {
  var root = document.getElementById('chat-root');
  if (!root) return; // not a chat screen

  var conv = root.getAttribute('data-conv');
  var meId = Number(root.getAttribute('data-me-id'));
  var list = document.getElementById('msg-list');
  var composer = document.getElementById('composer');
  var input = document.getElementById('msg-input');
  var typingEl = document.getElementById('typing');
  var onlineEl = document.getElementById('online');
  var lastId = Number(root.getAttribute('data-last-id') || 0);

  function scrollBottom(force) {
    var near = list.scrollHeight - list.scrollTop - list.clientHeight < 140;
    if (force || near) list.scrollTop = list.scrollHeight;
  }
  scrollBottom(true);

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(ts) { var d = new Date(Number(ts)); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  function addMsg(m) {
    var div = document.createElement('div');
    div.className = 'msg' + (m.mine ? ' mine' : '');
    var meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = (m.mine ? 'You' : m.sender) + ' \u00b7 ' + fmtTime(m.t);
    var body = document.createElement('span');
    body.className = 'body';
    body.textContent = m.body;
    div.appendChild(meta);
    div.appendChild(body);
    list.appendChild(div);
    if (m.id > lastId) lastId = m.id;
  }

  function poll() {
    fetch('/api/poll?conv=' + encodeURIComponent(conv) + '&after=' + lastId, {
      headers: { Accept: 'application/json' }
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        var added = false;
        (data.msgs || []).forEach(function (m) { addMsg(m); added = true; });
        if (added) scrollBottom(false);
        if (typingEl) {
          typingEl.textContent = (data.typing && data.typing.length)
            ? data.typing.join(', ') + ' typing\u2026'
            : '';
        }
        if (onlineEl && typeof data.online === 'boolean') {
          onlineEl.textContent = data.online ? '\u25cf online' : '\u25cb offline';
          onlineEl.className = 'online ' + (data.online ? 'on' : 'off');
        }
      })
      .catch(function () { /* offline or server restart — try again next tick */ });
  }
  setInterval(poll, 2500);

  // Typing indicator
  if (input) {
    var typingSent = 0;
    input.addEventListener('input', function () {
      var now = Date.now();
      if (now - typingSent > 2000) {
        typingSent = now;
        fetch('/api/typing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'conv=' + encodeURIComponent(conv)
        }).catch(function () {});
      }
    });
  }

  // Send without a page reload; falls back to a normal form submit if fetch fails.
  if (composer && window.fetch) {
    composer.addEventListener('submit', function (e) {
      var text = input.value.trim();
      if (!text) { e.preventDefault(); return; }
      e.preventDefault();
      fetch('/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ conv: conv, text: text }).toString()
      })
        .then(function () { input.value = ''; input.focus(); return poll(); })
        .catch(function () { composer.submit(); });
    });
  }
})();

/* ---------------- Feed enhancements (full mode only) ---------------- */
(function () {
  function toast(msg) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  // Like without page reload
  document.addEventListener('submit', function (e) {
    const form = e.target.closest('form.like-form');
    if (!form || !window.fetch) return;
    e.preventDefault();
    const btn = form.querySelector('button');
    const label = form.querySelector('.act-label');
    const count = form.querySelector('.act-count');
    fetch('/like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(new FormData(form)).toString()
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        btn.classList.toggle('liked', data.liked);
        label.textContent = data.liked ? 'Liked' : 'Like';
        count.textContent = data.count;
      })
      .catch(function () { form.submit(); });
  });

  // Repost without page reload
  document.addEventListener('submit', function (e) {
    const form = e.target.closest('form.repost-form');
    if (!form || !window.fetch) return;
    e.preventDefault();
    const count = form.querySelector('.act-count');
    fetch('/repost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(new FormData(form)).toString()
    })
      .then(function (r) { return r.json(); })
      .then(function (data) { if (count && data.count) count.textContent = data.count; toast('Reposted to your feed 🔁'); })
      .catch(function () { form.submit(); });
  });

  // Share: Web Share API on mobile, copy-to-clipboard on desktop
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-share], [data-copy]');
    if (!btn) return;
    e.preventDefault();
    const id = btn.getAttribute('data-share');
    const url = id ? location.origin + '/post/' + id : btn.getAttribute('data-copy');
    if (navigator.share) {
      navigator.share({ title: 'ChatLite', url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { toast('Link copied 🔗'); }).catch(function () { location.href = url; });
    } else {
      location.href = url;
    }
  });

  // Show chosen file name in the composer
  document.addEventListener('change', function (e) {
    if (e.target.matches('.composer input[type=file]')) {
      const span = document.getElementById('file-name');
      if (span) span.textContent = e.target.files && e.target.files[0] ? e.target.files[0].name : '';
    }
  });
})();
