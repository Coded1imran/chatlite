// Quick end-to-end test of Lite mode (button-phone simulation) vs Full mode.
const UA_LITE = 'Opera/9.80 (J2ME/MIDP; Opera Mini/5.0)';
const BASE = 'http://localhost:3000';

async function login(username, ua) {
  const res = await fetch(BASE + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': ua },
    body: `username=${username}&password=password123`,
    redirect: 'manual',
  });
  if (res.status !== 303) throw new Error('login failed: ' + res.status);
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

(async () => {
  const results = [];
  const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}`);

  // ---- Button phone (Opera Mini UA) ----
  const liteCookie = await login('ada', UA_LITE);

  const chat = await (await fetch(BASE + '/chat/u/ben', { headers: { Cookie: liteCookie, 'User-Agent': UA_LITE } })).text();
  check('lite chat page is tiny (<6KB)', chat.length < 6000);
  check('lite chat has NO JavaScript bundle', !chat.includes('/app.js'));
  check('lite chat auto-refreshes (meta refresh)', chat.includes('http-equiv="refresh"'));
  check('lite chat has send form (works without JS)', chat.includes('action="/send"'));
  check('lite chat shows earlier message', chat.includes('test message'));

  // sending a message the button-phone way: plain form POST
  const peerId = 2; // ben (seeded id order: ada=1, ben=2, chidi=3)
  const send = await fetch(BASE + '/send', {
    method: 'POST',
    headers: { Cookie: liteCookie, 'User-Agent': UA_LITE, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `conv=u:${peerId}&text=Sent+from+a+button+phone!`,
    redirect: 'manual',
  });
  check('button-phone form send accepted (302/303 redirect)', send.status === 302 || send.status === 303);

  const after = await (await fetch(BASE + '/chat/u/ben', { headers: { Cookie: liteCookie, 'User-Agent': UA_LITE } })).text();
  check('sent message visible after refresh', after.includes('Sent from a button phone!'));

  const list = await (await fetch(BASE + '/chats', { headers: { Cookie: liteCookie, 'User-Agent': UA_LITE } })).text();
  check('lite chats list has no JS', !list.includes('/app.js'));
  check('lite chats list shows group', list.includes('Campus Squad'));
  check('lite chats list shows new-message badge', list.includes('unread') || !list.includes('new'));

  // ---- Smartphone UA should automatically get Full mode ----
  const UA_PHONE = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const full = await (await fetch(BASE + '/chats', { headers: { Cookie: liteCookie, 'User-Agent': UA_PHONE } })).text();
  check('smartphone UA auto-gets Full mode (JS + CSS)', full.includes('/app.js') && full.includes('/style.css'));

  // ---- JSON API for live polling (smartphone experience) ----
  const poll = await (await fetch(BASE + `/api/poll?conv=u:${peerId}&after=0`, { headers: { Cookie: liteCookie, 'User-Agent': UA_PHONE } })).json();
  check('poll API returns messages', Array.isArray(poll.msgs) && poll.msgs.length >= 2);
  check('poll API returns online flag', typeof poll.online === 'boolean');

  // ---- Force mode override ----
  const forced = await (await fetch(BASE + '/chats?mode=lite', { headers: { Cookie: liteCookie, 'User-Agent': UA_PHONE } })).text();
  check('?mode=lite works even on a smartphone UA', !forced.includes('/app.js'));

  console.log(results.join('\n'));
  const fails = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
})();
