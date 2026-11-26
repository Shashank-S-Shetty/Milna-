// End-to-end smoke test. Usage: BASE=http://localhost:3111 node test.js
const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ', m); } else { failN++; console.log('  FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client() {
  let cookie = '';
  return async (path, method = 'GET', body) => {
    const r = await fetch(BASE + '/api' + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let j = {}; try { j = await r.json(); } catch {}
    return { s: r.status, ...j };
  };
}
(async () => {
  const stamp = Date.now();
  console.log('Validation & auth');
  const anon = client();
  ok((await anon('/feed')).s === 401, 'feed requires login');
  ok((await anon('/signup', 'POST', { email: `m${stamp}@x.com`, password: 'password1', name: 'Minor', age: 17, gender: 'man', interested_in: 'women', city: 'Bengaluru', consent: true })).s === 400, 'under-18 signup rejected');
  ok((await anon('/signup', 'POST', { email: `n${stamp}@x.com`, password: 'password1', name: 'NoConsent', age: 22, gender: 'man', interested_in: 'women', city: 'Bengaluru' })).s === 400, 'signup without consent rejected');
  ok((await anon('/login', 'POST', { email: 'demo.b@milna.app', password: 'wrong' })).s === 401, 'bad password rejected');

  console.log('Guest journey (demo.b, man -> women, Bengaluru)');
  const b = client();
  ok((await b('/login', 'POST', { email: 'demo.b@milna.app', password: 'Demo@1234' })).s === 200, 'login demo.b');
  const feed = await b('/feed');
  ok(feed.plans.length > 0, `feed has ${feed.plans.length} plans`);
  ok(feed.plans.every((p) => p.city === 'Bengaluru'), 'feed is city-scoped');
  ok(feed.plans.every((p) => !('photo' in p.host) && !('email' in p.host)), 'no photo/email leaks in feed');
  const target = feed.plans.find((p) => p.host.demo);
  const rq = await b(`/plans/${target.id}/request`, 'POST', { message: 'I will bring a book swap' });
  ok(rq.s === 200, 'reply sent to a plan');
  ok((await b(`/plans/${target.id}/request`, 'POST', { message: 'again' })).s === 409, 'duplicate reply blocked');
  console.log('  ...waiting for demo host to pick (7s)');
  await sleep(7500);
  let inbox = await b('/inbox');
  ok(inbox.matches.length >= 1, 'match created after host accepted');
  const mid = inbox.matches[0].id;
  let m = await b('/matches/' + mid);
  ok(m.messages.length >= 1, 'host sent first message');
  await b(`/matches/${mid}/messages`, 'POST', { body: 'Hi! Is 11am fine?' });
  await sleep(4200);
  m = await b('/matches/' + mid);
  ok(m.messages.length >= 3, 'chat works and demo replies');
  ok((await b(`/matches/${mid}/pledge`, 'POST')).s === 200, 'pledge placed');
  ok((await b(`/matches/${mid}/pledge`, 'POST')).s === 400, 'double pledge blocked');
  const share = await b(`/matches/${mid}/share`, 'POST');
  const sp = await fetch(share.url.replace(/^https?:\/\/[^/]+/, BASE));
  const spt = await sp.text();
  ok(sp.status === 200 && spt.includes('public place') && !spt.includes('Hi! Is 11am'), 'safety link works, no chat content');
  const out = await b(`/matches/${mid}/outcome`, 'POST', { outcome: 'met' });
  ok(out.resolved === 'both_met', 'meet confirmed -> pledges settled as both_met');

  console.log('Quota & plan limits (fresh user)');
  const u = client();
  const su = await u('/signup', 'POST', { email: `t${stamp}@x.com`, password: 'password1', name: 'Tester', age: 24, gender: 'man', interested_in: 'women', city: 'Bengaluru', consent: true, interests: ['Books', 'Coding'], elitmus_id: 'EL123456', ref: '' });
  ok(su.s === 200 && su.user.verified, 'signup + verified badge');
  const f2 = await u('/feed');
  let sent = 0, quotaHit = false;
  for (const p of f2.plans.slice(0, 5)) { const r = await u(`/plans/${p.id}/request`, 'POST', { message: 'hello there' }); if (r.s === 200) sent++; else if (r.code === 'QUOTA') quotaHit = true; }
  ok(sent === 3 && quotaHit, 'free tier capped at 3 replies/week');
  ok((await u('/billing/plus', 'POST')).user.plus, 'Plus purchase (test mode)');
  const more = (await u('/feed')).plans[0];
  ok(!more || (await u(`/plans/${more.id}/request`, 'POST', { message: 'now allowed' })).s === 200, 'Plus lifts the cap');
  const when = new Date(Date.now() + 3 * 3600e3).toISOString();
  ok((await u('/plans', 'POST', { title: 'Coffee at my flat', vibe: 'Food', venue_type: 'home', area: 'Indiranagar', starts_at: when })).s === 400, 'private venue rejected');
  ok((await u('/plans', 'POST', { title: 'Filter coffee chat', vibe: 'Coffee & chat', venue_type: 'cafe', area: 'Indiranagar', starts_at: when })).s === 200, 'public plan created');
  console.log('  ...waiting for demo replies (10s)');
  await sleep(10000);
  inbox = await u('/inbox');
  ok(inbox.incoming.length >= 1, `host got ${inbox.incoming.length} replies to own plan`);
  const acc = await u(`/requests/${inbox.incoming[0].id}/accept`, 'POST');
  ok(acc.s === 200 && acc.matchId, 'host picks a reply -> match');
  const mm = await u('/matches/' + acc.matchId);

  console.log('Safety');
  ok((await u('/block', 'POST', { userId: mm.other.id })).s === 200, 'block works');
  ok((await u(`/matches/${acc.matchId}/messages`, 'POST', { body: 'hi' })).s === 403, 'chat closed after block');
  ok((await b('/matches/' + acc.matchId)).s === 404, 'non-participant cannot read a match');
  ok((await u('/me', 'GET')).user.email.includes(String(stamp)), 'session ok');
  const exp = await u('/me/export');
  ok(exp.profile && !exp.profile.pass_hash, 'data export works, no password hash');
  ok((await u('/me', 'DELETE')).ok, 'account deletion');
  ok((await u('/me')).user === null, 'session invalid after deletion');

  console.log('Admin');
  const a = await fetch(BASE + '/api/admin/stats?key=milna-admin');
  const ad = await a.json();
  ok(a.status === 200 && ad.funnel.matched >= 1, 'admin metrics funnel populated: ' + JSON.stringify(ad.funnel));
  ok((await fetch(BASE + '/api/admin/stats?key=nope')).status === 403, 'admin key enforced');
  console.log(`\n${pass} passed, ${failN} failed`);
  process.exit(failN ? 1 : 0);
})();
