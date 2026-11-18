// Final check: new-user registration + group messaging (lite UA path).
const UA = 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile';
const BASE = 'http://localhost:3000';
const rnd = 'tester' + Math.floor(Math.random() * 100000);

(async () => {
  const reg = await fetch(BASE + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: `username=${rnd}&display_name=Test+User&password=secret123`,
    redirect: 'manual',
  });
  const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];
  console.log(reg.status === 303 && cookie ? 'PASS  new user registered + auto logged in' : 'FAIL  register: ' + reg.status);

  // join the seeded group (id 1) and post in it
  const join = await fetch(BASE + '/group/join', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: 'id=1', redirect: 'manual',
  });
  console.log(join.status === 302 || join.status === 303 ? 'PASS  joined group' : 'FAIL  join: ' + join.status);

  const send = await fetch(BASE + '/send', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: 'conv=g:1&text=Group+message+works!',
    redirect: 'manual',
  });
  console.log(send.status === 302 || send.status === 303 ? 'PASS  sent group message' : 'FAIL  send: ' + send.status);

  const page = await (await fetch(BASE + '/chat/g/1', { headers: { Cookie: cookie, 'User-Agent': UA } })).text();
  console.log(page.includes('Group message works!') ? 'PASS  group message visible' : 'FAIL  group message missing');
})();
