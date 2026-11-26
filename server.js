'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { q } = require('./db');
const { seedUsers, refreshSeedPlans, seedDemoAccounts } = require('./seed');

const PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_KEY = process.env.ADMIN_KEY || 'milna-admin';
const DEMO_MODE = process.env.DEMO_MODE !== '0'; // lets evaluators confirm a meet before the plan time
const PLEDGE = 4900;      // paise  (Rs 49 refundable show-up pledge)
const PLUS_PRICE = 19900; // paise  (Rs 199 / month)
const FREE_REQ = 3, PLUS_REQ = 20, FREE_PLANS = 1, PLUS_PLANS = 3;
const CITIES = ['Bengaluru', 'Pune', 'Hyderabad', 'Delhi', 'Mumbai', 'Chennai', 'Kolkata', 'Noida', 'Gurugram'];
const VENUES = ['cafe', 'restaurant', 'park', 'bookstore', 'gallery', 'boardgame-cafe', 'market', 'other-public'];
const VIBES = ['Coffee & chat', 'Walk', 'Food', 'Books', 'Games', 'Culture', 'Music'];
const INTENTS = ['relationship', 'open', 'friends-first'];

// ---------- helpers ----------
const now = () => new Date().toISOString();
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash || hash.length !== 128) return false;
  const a = Buffer.from(crypto.scryptSync(pw, salt, 64).toString('hex'));
  return crypto.timingSafeEqual(a, Buffer.from(hash));
}
function makeSession(uid) {
  const body = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return body + '.' + sign(body);
}
function readSession(tok) {
  if (!tok) return null;
  const [body, sig] = tok.split('.');
  if (!body || !sig || sign(body) !== sig) return null;
  try { const s = JSON.parse(Buffer.from(body, 'base64url').toString()); return s.exp > Date.now() ? s : null; } catch { return null; }
}
function parseCookies(h) {
  const out = {};
  (h || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
const isPlus = (u) => !!u.plus_until && Date.parse(u.plus_until) > Date.now();
const track = (uid, name) => q.run('INSERT INTO events (user_id,name) VALUES (?,?)', uid || null, name);
const jparse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fail = (res, code, msg, extra) => res.status(code).json({ error: msg, ...(extra || {}) });

function accepts(interest, gender) {
  return interest === 'everyone' || (interest === 'men' && gender === 'man') || (interest === 'women' && gender === 'woman');
}
const compatible = (a, b) => accepts(a.interested_in, b.gender) && accepts(b.interested_in, a.gender);

function cardUser(u, withPhoto) {
  return {
    id: u.id, name: u.name, age: u.age, city: u.city, bio: u.bio, intent: u.intent,
    interests: jparse(u.interests, []), verified: !!u.verified, demo: !!u.is_seed,
    ...(withPhoto ? { photo: u.photo || null } : {}),
  };
}
function selfUser(u) {
  return {
    ...cardUser(u, true), email: u.email, gender: u.gender, interested_in: u.interested_in,
    plus: isPlus(u), plus_until: u.plus_until, bonus: u.bonus, ref_code: u.ref_code,
    elitmus_id: u.elitmus_id,
  };
}
function blockedBetween(a, b) {
  return !!q.get('SELECT 1 x FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)', a, b, b, a);
}
function weeklyUsed(uid) {
  return q.get(`SELECT COUNT(*) c FROM requests WHERE user_id=? AND created_at>?`, uid, new Date(Date.now() - 7 * 864e5).toISOString()).c;
}

// naive in-memory rate limiter
const hits = new Map();
function limit(key, max, windowMs) {
  const t = Date.now(); const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  arr.push(t); hits.set(key, arr); return arr.length > max;
}

// ---------- app ----------
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '400kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  req.cookies = parseCookies(req.headers.cookie);
  const s = readSession(req.cookies.sid);
  req.user = s ? q.get('SELECT * FROM users WHERE id=?', s.uid) : null;
  if (req.user && req.user.is_blocked) req.user = null;
  next();
});
const auth = (req, res, next) => (req.user ? next() : fail(res, 401, 'Please sign in'));

function setCookie(res, uid) {
  res.setHeader('Set-Cookie', `sid=${makeSession(uid)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 86400}${PROD ? '; Secure' : ''}`);
}

app.get('/api/config', (req, res) => res.json({
  cities: CITIES, venues: VENUES, vibes: VIBES, intents: INTENTS, pledge: PLEDGE, plusPrice: PLUS_PRICE,
  freeRequests: FREE_REQ, plusRequests: PLUS_REQ, demoMode: DEMO_MODE, paymentsMode: 'test',
}));

// ---------- auth ----------
app.post('/api/signup', (req, res) => {
  if (limit('signup:' + req.ip, 20, 3600e3)) return fail(res, 429, 'Too many attempts, try later');
  const b = req.body || {};
  const email = str(b.email, 120).toLowerCase();
  const name = str(b.name, 30);
  const age = parseInt(b.age, 10);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 400, 'Enter a valid email');
  if (!b.password || String(b.password).length < 8) return fail(res, 400, 'Password needs at least 8 characters');
  if (name.length < 2) return fail(res, 400, 'Enter your first name');
  if (!Number.isInteger(age) || age < 18) return fail(res, 400, 'Milna is for adults (18+) only');
  if (age > 80) return fail(res, 400, 'Enter a valid age');
  if (!['man', 'woman', 'nonbinary'].includes(b.gender)) return fail(res, 400, 'Choose a gender');
  if (!['men', 'women', 'everyone'].includes(b.interested_in)) return fail(res, 400, 'Choose who you want to meet');
  if (!CITIES.includes(b.city)) return fail(res, 400, 'Choose a city');
  if (!b.consent) return fail(res, 400, 'Please accept the Terms and Privacy Policy to continue');
  if (q.get('SELECT 1 x FROM users WHERE email=?', email)) return fail(res, 409, 'This email is already registered');
  const interests = (Array.isArray(b.interests) ? b.interests : []).map((x) => str(x, 24)).filter(Boolean).slice(0, 5);
  const intent = INTENTS.includes(b.intent) ? b.intent : 'open';
  // eLitmus ID check is a STUB: in production verify against the eLitmus candidate database via OTP to the registered email.
  const eid = str(b.elitmus_id, 20).toUpperCase();
  const verified = /^[A-Z0-9]{6,20}$/.test(eid) ? 1 : 0;
  let referredBy = null;
  if (b.ref) { const r = q.get('SELECT id FROM users WHERE ref_code=?', str(b.ref, 12)); if (r) referredBy = r.id; }
  const info = q.run(
    `INSERT INTO users (email,pass_hash,name,age,gender,interested_in,city,bio,interests,intent,elitmus_id,verified,ref_code,referred_by,consent_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    email, hashPassword(String(b.password)), name, age, b.gender, b.interested_in, b.city, str(b.bio, 160),
    JSON.stringify(interests), intent, eid || null, verified, crypto.randomBytes(4).toString('hex').toUpperCase(), referredBy, now()
  );
  const uid = Number(info.lastInsertRowid);
  if (referredBy) { q.run('UPDATE users SET bonus=bonus+2 WHERE id=?', referredBy); track(referredBy, 'referral_converted'); }
  track(uid, 'signup');
  setCookie(res, uid);
  res.json({ user: selfUser(q.get('SELECT * FROM users WHERE id=?', uid)) });
});

app.post('/api/login', (req, res) => {
  if (limit('login:' + req.ip, 30, 900e3)) return fail(res, 429, 'Too many attempts, try again in a few minutes');
  const email = str(req.body?.email, 120).toLowerCase();
  const u = q.get('SELECT * FROM users WHERE email=?', email);
  if (!u || u.is_seed || !checkPassword(String(req.body?.password || ''), u.pass_hash)) return fail(res, 401, 'Wrong email or password');
  if (u.is_blocked) return fail(res, 403, 'This account is suspended pending review');
  setCookie(res, u.id); track(u.id, 'login');
  res.json({ user: selfUser(u) });
});
app.post('/api/logout', (req, res) => { res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.get('/api/me', (req, res) => res.json({ user: req.user ? selfUser(req.user) : null }));

app.put('/api/me', auth, (req, res) => {
  const b = req.body || {}; const u = req.user;
  const name = str(b.name, 30) || u.name;
  const city = CITIES.includes(b.city) ? b.city : u.city;
  const ii = ['men', 'women', 'everyone'].includes(b.interested_in) ? b.interested_in : u.interested_in;
  const intent = INTENTS.includes(b.intent) ? b.intent : u.intent;
  const interests = Array.isArray(b.interests) ? b.interests.map((x) => str(x, 24)).filter(Boolean).slice(0, 5) : jparse(u.interests, []);
  q.run('UPDATE users SET name=?, city=?, interested_in=?, intent=?, bio=?, interests=? WHERE id=?',
    name, city, ii, intent, b.bio !== undefined ? str(b.bio, 160) : u.bio, JSON.stringify(interests), u.id);
  res.json({ user: selfUser(q.get('SELECT * FROM users WHERE id=?', u.id)) });
});
app.put('/api/me/photo', auth, (req, res) => {
  const p = req.body?.photo;
  if (p === null) { q.run('UPDATE users SET photo=NULL WHERE id=?', req.user.id); return res.json({ ok: true }); }
  if (typeof p !== 'string' || !p.startsWith('data:image/jpeg;base64,') || p.length > 250000) return fail(res, 400, 'Upload a JPEG under ~180KB');
  q.run('UPDATE users SET photo=? WHERE id=?', p, req.user.id);
  res.json({ ok: true });
});
app.get('/api/me/export', auth, (req, res) => {
  const u = req.user; const uid = u.id;
  res.setHeader('Content-Disposition', 'attachment; filename="milna-my-data.json"');
  const { pass_hash, ...profile } = u;
  res.json({
    profile,
    plans: q.all('SELECT * FROM plans WHERE user_id=?', uid),
    requests: q.all('SELECT * FROM requests WHERE user_id=?', uid),
    matches: q.all('SELECT * FROM matches WHERE host_id=? OR guest_id=?', uid, uid),
    messages: q.all('SELECT * FROM messages WHERE sender_id=?', uid),
    payments: q.all('SELECT * FROM payments WHERE user_id=?', uid),
  });
});
app.delete('/api/me', auth, (req, res) => {
  const uid = req.user.id;
  // Right to erasure (DPDP Act 2023). Cascades remove plans, requests, matches, messages.
  // Re-open other hosts' future plans that were matched with this user, so they are not stuck as 'matched'.
  q.run(`UPDATE plans SET status='open' WHERE status='matched' AND starts_at>? AND id IN (SELECT plan_id FROM matches WHERE guest_id=?)`, now(), uid);
  q.run('DELETE FROM reports WHERE reporter=? OR reported=?', uid, uid);
  q.run('DELETE FROM users WHERE id=?', uid);
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

// ---------- plans & discovery ----------
app.get('/api/feed', auth, (req, res) => {
  const u = req.user;
  const rows = q.all(
    `SELECT p.*, h.name hname, h.age hage, h.bio hbio, h.interests hint, h.intent hintent, h.verified hver, h.gender hgender,
            h.interested_in hii, h.is_seed hseed, h.id hid, h.city hcity
     FROM plans p JOIN users h ON h.id=p.user_id
     WHERE p.status='open' AND p.starts_at>? AND p.city=? AND p.user_id!=? AND h.is_blocked=0
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker=? AND b.blocked=p.user_id) OR (b.blocker=p.user_id AND b.blocked=?))
       AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.plan_id=p.id AND r.user_id=?)
     ORDER BY p.starts_at LIMIT 80`,
    now(), u.city, u.id, u.id, u.id, u.id
  );
  const mine = new Set(jparse(u.interests, []));
  const plans = rows
    .filter((r) => compatible(u, { gender: r.hgender, interested_in: r.hii }))
    .map((r) => {
      const ints = jparse(r.hint, []);
      return {
        id: r.id, title: r.title, vibe: r.vibe, venue_type: r.venue_type, area: r.area, city: r.city,
        starts_at: r.starts_at, note: r.note,
        host: { id: r.hid, name: r.hname, age: r.hage, bio: r.hbio, intent: r.hintent, interests: ints, verified: !!r.hver, demo: !!r.hseed },
        shared: ints.filter((i) => mine.has(i)),
      };
    })
    .sort((a, b) => b.shared.length - a.shared.length || a.starts_at.localeCompare(b.starts_at));
  const limitN = isPlus(u) ? PLUS_REQ : FREE_REQ;
  res.json({ plans, quota: { limit: limitN, used: weeklyUsed(u.id), bonus: u.bonus } });
});

app.post('/api/plans', auth, (req, res) => {
  const u = req.user; const b = req.body || {};
  const title = str(b.title, 80);
  if (title.length < 5) return fail(res, 400, 'Give your plan a short title (5+ characters)');
  if (!VIBES.includes(b.vibe)) return fail(res, 400, 'Pick a vibe');
  if (!VENUES.includes(b.venue_type)) return fail(res, 400, 'Plans must be at a public place. Pick a venue type from the list');
  const area = str(b.area, 60);
  if (area.length < 3) return fail(res, 400, 'Tell us the area or neighbourhood');
  const t = Date.parse(b.starts_at);
  if (!t || t < Date.now() + 3600e3) return fail(res, 400, 'Pick a time at least 1 hour from now');
  if (t > Date.now() + 14 * 864e5) return fail(res, 400, 'Plans can be at most 14 days ahead');
  const open = q.get(`SELECT COUNT(*) c FROM plans WHERE user_id=? AND status='open' AND starts_at>?`, u.id, now()).c;
  if (open >= (isPlus(u) ? PLUS_PLANS : FREE_PLANS)) return fail(res, 402, isPlus(u) ? 'You already have 3 open plans' : 'Free accounts can have 1 open plan. Cancel it or upgrade to Plus.', { code: 'PLAN_LIMIT' });
  const info = q.run('INSERT INTO plans (user_id,title,vibe,venue_type,area,city,starts_at,note) VALUES (?,?,?,?,?,?,?,?)',
    u.id, title, b.vibe, b.venue_type, area, u.city, new Date(t).toISOString(), str(b.note, 200));
  const id = Number(info.lastInsertRowid);
  track(u.id, 'plan_created');
  demoRespondToPlan(id);
  res.json({ id });
});

app.get('/api/plans/mine', auth, (req, res) => {
  const plans = q.all(`SELECT * FROM plans WHERE user_id=? AND status IN ('open','matched') AND starts_at>? ORDER BY starts_at`, req.user.id, new Date(Date.now() - 864e5).toISOString());
  res.json({ plans });
});
app.post('/api/plans/:id/cancel', auth, (req, res) => {
  const p = q.get('SELECT * FROM plans WHERE id=? AND user_id=?', req.params.id, req.user.id);
  if (!p) return fail(res, 404, 'Plan not found');
  if (p.status === 'matched') return fail(res, 400, 'This plan already has a match. Message them to reschedule.');
  q.run(`UPDATE plans SET status='cancelled' WHERE id=?`, p.id);
  q.run(`UPDATE requests SET status='declined' WHERE plan_id=? AND status='pending'`, p.id);
  res.json({ ok: true });
});

app.post('/api/plans/:id/request', auth, (req, res) => {
  const u = req.user;
  const msg = str(req.body?.message, 140);
  if (msg.length < 3) return fail(res, 400, 'Say a few words about what you would bring to this plan');
  const p = q.get(`SELECT p.*, h.gender hg, h.interested_in hii, h.is_seed hseed, h.is_blocked hbl FROM plans p JOIN users h ON h.id=p.user_id WHERE p.id=?`, req.params.id);
  if (!p || p.status !== 'open' || Date.parse(p.starts_at) < Date.now() || p.hbl) return fail(res, 404, 'This plan is no longer available');
  if (p.user_id === u.id) return fail(res, 400, 'That is your own plan');
  if (p.city !== u.city || !compatible(u, { gender: p.hg, interested_in: p.hii }) || blockedBetween(u.id, p.user_id)) return fail(res, 403, 'This plan is not available for you');
  if (q.get('SELECT 1 x FROM requests WHERE plan_id=? AND user_id=?', p.id, u.id)) return fail(res, 409, 'You already replied to this plan');
  const lim = isPlus(u) ? PLUS_REQ : FREE_REQ; let usedBonus = false;
  if (weeklyUsed(u.id) >= lim) {
    if (u.bonus > 0) { q.run('UPDATE users SET bonus=bonus-1 WHERE id=?', u.id); usedBonus = true; }
    else return fail(res, 402, `You have used your ${lim} replies for this week. Upgrade to Plus or invite a friend for more.`, { code: 'QUOTA' });
  }
  const info = q.run('INSERT INTO requests (plan_id,user_id,message) VALUES (?,?,?)', p.id, u.id, msg);
  track(u.id, 'request_sent');
  if (p.hseed) demoAutoAccept(Number(info.lastInsertRowid));
  res.json({ ok: true, usedBonus });
});

app.get('/api/inbox', auth, (req, res) => {
  const u = req.user;
  const incoming = q.all(
    `SELECT r.id, r.user_id, r.message, r.created_at, p.id plan_id, p.title plan_title, p.starts_at, p.area FROM requests r
     JOIN plans p ON p.id=r.plan_id
     WHERE p.user_id=? AND r.status='pending' AND p.status='open' ORDER BY r.created_at DESC`, u.id)
    .filter((r) => !blockedBetween(u.id, r.user_id))
    .map((r) => {
      const g = q.get('SELECT * FROM users WHERE id=?', r.user_id);
      return { id: r.id, message: r.message, created_at: r.created_at, plan: { id: r.plan_id, title: r.plan_title, starts_at: r.starts_at, area: r.area }, from: cardUser(g, false) };
    })
    .filter((r) => r.from);
  const outgoing = q.all(
    `SELECT r.id, r.status, r.message, p.title, p.starts_at, p.area, h.name hname FROM requests r
     JOIN plans p ON p.id=r.plan_id JOIN users h ON h.id=p.user_id WHERE r.user_id=? ORDER BY r.created_at DESC LIMIT 30`, u.id);
  const matches = q.all(`SELECT m.* FROM matches m WHERE host_id=? OR guest_id=? ORDER BY m.created_at DESC`, u.id, u.id).map((m) => {
    const o = q.get('SELECT * FROM users WHERE id=?', m.host_id === u.id ? m.guest_id : m.host_id);
    const p = q.get('SELECT * FROM plans WHERE id=?', m.plan_id);
    const last = q.get('SELECT body, sender_id, created_at FROM messages WHERE match_id=? ORDER BY id DESC LIMIT 1', m.id);
    return { id: m.id, other: { id: o.id, name: o.name, photo: o.photo }, plan: { title: p.title, starts_at: p.starts_at, area: p.area }, last, resolved: m.resolved };
  });
  res.json({ incoming, outgoing, matches });
});

function createMatch(planId, guestId) {
  const p = q.get('SELECT * FROM plans WHERE id=?', planId);
  if (!p || p.status !== 'open') return null;
  const info = q.run('INSERT INTO matches (plan_id,host_id,guest_id) VALUES (?,?,?)', p.id, p.user_id, guestId);
  q.run(`UPDATE plans SET status='matched' WHERE id=?`, p.id);
  q.run(`UPDATE requests SET status='accepted' WHERE plan_id=? AND user_id=?`, p.id, guestId);
  q.run(`UPDATE requests SET status='declined' WHERE plan_id=? AND status='pending'`, p.id);
  track(p.user_id, 'match_created');
  if (q.get('SELECT is_seed FROM users WHERE id=?', p.user_id).is_seed) refreshSeedPlans(); // keep the demo feed alive
  return Number(info.lastInsertRowid);
}

app.post('/api/requests/:id/accept', auth, (req, res) => {
  const r = q.get(`SELECT r.*, p.user_id host FROM requests r JOIN plans p ON p.id=r.plan_id WHERE r.id=?`, req.params.id);
  if (!r || r.host !== req.user.id || r.status !== 'pending') return fail(res, 404, 'Request not found');
  if (blockedBetween(req.user.id, r.user_id)) return fail(res, 403, 'Not available');
  const mid = createMatch(r.plan_id, r.user_id);
  if (!mid) return fail(res, 400, 'This plan is no longer open');
  const g = q.get('SELECT is_seed FROM users WHERE id=?', r.user_id);
  if (g.is_seed) setTimeout(() => demoSay(mid, r.user_id, 'Yay, thanks for picking me! 😊 Does the plan time work for you? I will be the one early and a bit nervous.'), 3000);
  res.json({ matchId: mid });
});
app.post('/api/requests/:id/decline', auth, (req, res) => {
  const r = q.get(`SELECT r.*, p.user_id host FROM requests r JOIN plans p ON p.id=r.plan_id WHERE r.id=?`, req.params.id);
  if (!r || r.host !== req.user.id) return fail(res, 404, 'Request not found');
  q.run(`UPDATE requests SET status='declined' WHERE id=?`, r.id);
  res.json({ ok: true });
});

// ---------- matches, chat, pledge ----------
function getMatchFor(uid, id) {
  const m = q.get('SELECT * FROM matches WHERE id=? AND (host_id=? OR guest_id=?)', id, uid, uid);
  return m ? resolveMatch(m) : null;
}

function resolveMatch(m) {
  if (m.resolved) return m;
  const p = q.get('SELECT * FROM plans WHERE id=?', m.plan_id);
  const start = Date.parse(p.starts_at), t = Date.now();
  const h = m.host_outcome, g = m.guest_outcome; let res = null;
  if (h && g) res = (h === 'met' && g === 'met') ? 'both_met' : 'disputed';
  else if ((h || g) && t > start + 24 * 3600e3) {
    const r = h || g;
    res = r === 'met' ? 'both_met' : (h === 'no_show' ? 'forfeit_guest' : 'forfeit_host');
  } else if (!h && !g && t > start + 72 * 3600e3) res = 'expired';
  if (!res) return m;
  const settle = (uid, pledged, forfeit) => {
    if (!pledged) return;
    q.run('INSERT INTO payments (user_id,kind,amount,match_id) VALUES (?,?,?,?)', uid, forfeit ? 'forfeit' : 'refund', PLEDGE, m.id);
  };
  settle(m.host_id, m.host_pledge, res === 'forfeit_host');
  settle(m.guest_id, m.guest_pledge, res === 'forfeit_guest');
  q.run('UPDATE matches SET resolved=? WHERE id=?', res, m.id);
  track(null, 'match_' + res);
  return q.get('SELECT * FROM matches WHERE id=?', m.id);
}

function matchView(m, uid) {
  const iAmHost = m.host_id === uid;
  const o = q.get('SELECT * FROM users WHERE id=?', iAmHost ? m.guest_id : m.host_id);
  const p = q.get('SELECT * FROM plans WHERE id=?', m.plan_id);
  const msgs = q.all('SELECT id, sender_id, body, created_at FROM messages WHERE match_id=? ORDER BY id', m.id);
  return {
    id: m.id, plan: { title: p.title, vibe: p.vibe, venue_type: p.venue_type, area: p.area, starts_at: p.starts_at, note: p.note },
    other: cardUser(o, true), messages: msgs, me: uid,
    blocked: blockedBetween(uid, o.id),
    pledge: { amount: PLEDGE, mine: !!(iAmHost ? m.host_pledge : m.guest_pledge), theirs: !!(iAmHost ? m.guest_pledge : m.host_pledge) },
    myOutcome: iAmHost ? m.host_outcome : m.guest_outcome, resolved: m.resolved,
    canConfirm: DEMO_MODE || Date.now() >= Date.parse(p.starts_at),
  };
}
app.get('/api/matches/:id', auth, (req, res) => {
  const m = getMatchFor(req.user.id, req.params.id);
  if (!m) return fail(res, 404, 'Not found');
  res.json(matchView(m, req.user.id));
});
app.post('/api/matches/:id/messages', auth, (req, res) => {
  const m = getMatchFor(req.user.id, req.params.id);
  if (!m) return fail(res, 404, 'Not found');
  const other = m.host_id === req.user.id ? m.guest_id : m.host_id;
  if (blockedBetween(req.user.id, other)) return fail(res, 403, 'This chat is closed');
  const body = str(req.body?.body, 500);
  if (!body) return fail(res, 400, 'Write something first');
  if (limit('msg:' + req.user.id, 40, 60e3)) return fail(res, 429, 'Slow down a little');
  q.run('INSERT INTO messages (match_id,sender_id,body) VALUES (?,?,?)', m.id, req.user.id, body);
  track(req.user.id, 'message_sent');
  const o = q.get('SELECT is_seed FROM users WHERE id=?', other);
  if (o.is_seed) demoChatReply(m.id, other);
  res.json({ ok: true });
});
app.post('/api/matches/:id/pledge', auth, (req, res) => {
  const m = getMatchFor(req.user.id, req.params.id);
  if (!m) return fail(res, 404, 'Not found');
  if (m.resolved) return fail(res, 400, 'This plan is already settled');
  const col = m.host_id === req.user.id ? 'host_pledge' : 'guest_pledge';
  if (m[col]) return fail(res, 400, 'You already pledged');
  // TEST MODE: no real money moves. In production create a Razorpay order, verify the webhook signature, then flip this flag.
  q.run(`UPDATE matches SET ${col}=1 WHERE id=?`, m.id);
  q.run('INSERT INTO payments (user_id,kind,amount,match_id) VALUES (?,?,?,?)', req.user.id, 'pledge', PLEDGE, m.id);
  track(req.user.id, 'pledge_paid');
  res.json({ ok: true });
});
app.post('/api/matches/:id/outcome', auth, (req, res) => {
  const m = getMatchFor(req.user.id, req.params.id);
  if (!m) return fail(res, 404, 'Not found');
  const outcome = req.body?.outcome;
  if (!['met', 'no_show'].includes(outcome)) return fail(res, 400, 'Invalid outcome');
  const p = q.get('SELECT starts_at FROM plans WHERE id=?', m.plan_id);
  if (!DEMO_MODE && Date.now() < Date.parse(p.starts_at)) return fail(res, 400, 'You can confirm once the plan time has passed');
  const col = m.host_id === req.user.id ? 'host_outcome' : 'guest_outcome';
  if (m[col]) return fail(res, 400, 'You already answered');
  q.run(`UPDATE matches SET ${col}=? WHERE id=?`, outcome, m.id);
  track(req.user.id, 'outcome_' + outcome);
  const other = m.host_id === req.user.id ? m.guest_id : m.host_id;
  // demo profiles answer for themselves so evaluators can see settlement
  if (q.get('SELECT is_seed FROM users WHERE id=?', other).is_seed) {
    const ocol = m.host_id === other ? 'host_outcome' : 'guest_outcome';
    q.run(`UPDATE matches SET ${ocol}=? WHERE id=? AND ${ocol} IS NULL`, 'met', m.id);
  }
  const fresh = resolveMatch(q.get('SELECT * FROM matches WHERE id=?', m.id));
  res.json({ resolved: fresh.resolved });
});

// safety share: read-only link a friend can open (first names, place, time only)
app.post('/api/matches/:id/share', auth, (req, res) => {
  const m = getMatchFor(req.user.id, req.params.id);
  if (!m) return fail(res, 404, 'Not found');
  const body = `${m.id}.${req.user.id}`;
  track(req.user.id, 'safety_share');
  res.json({ url: `${req.protocol}://${req.get('host')}/safe/${Buffer.from(body).toString('base64url')}.${sign('safe' + body).slice(0, 16)}` });
});
app.get('/safe/:tok', (req, res) => {
  const [b64, sig] = req.params.tok.split('.');
  let body = ''; try { body = Buffer.from(b64 || '', 'base64url').toString(); } catch {}
  if (!body || sign('safe' + body).slice(0, 16) !== sig) return res.status(404).send('Link not valid');
  const [mid, uid] = body.split('.').map(Number);
  const m = q.get('SELECT * FROM matches WHERE id=? AND (host_id=? OR guest_id=?)', mid, uid, uid);
  if (!m) return res.status(404).send('Link not valid');
  const p = q.get('SELECT * FROM plans WHERE id=?', m.plan_id);
  if (Date.now() > Date.parse(p.starts_at) + 12 * 3600e3) return res.status(410).send('This safety link has expired.');
  const me = q.get('SELECT name FROM users WHERE id=?', uid);
  const other = q.get('SELECT name FROM users WHERE id=?', m.host_id === uid ? m.guest_id : m.host_id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = new Date(p.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' });
  res.send(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Milna safety check-in</title>
<body style="font-family:system-ui;background:#FBF6EF;color:#2A2320;max-width:480px;margin:40px auto;padding:0 20px">
<h2 style="font-family:Georgia,serif">${esc(me.name)} is meeting someone from Milna</h2>
<p><b>Meeting:</b> ${esc(other.name)} (first name only)<br><b>Plan:</b> ${esc(p.title)}<br><b>Where:</b> ${esc(p.area)} (${esc(p.venue_type)}, a public place)<br><b>When:</b> ${esc(when)}</p>
<p>Please check in with ${esc(me.name)} after the meet. If you cannot reach them and are worried, call <b>112</b> (India emergency number).</p>
<p style="color:#6b5f58;font-size:13px">Shared by ${esc(me.name)} through Milna. No chat content or contact details are included.</p></body>`);
});

// ---------- safety ----------
app.post('/api/block', auth, (req, res) => {
  const target = parseInt(req.body?.userId, 10);
  if (!target || target === req.user.id) return fail(res, 400, 'Invalid user');
  q.run('INSERT OR IGNORE INTO blocks (blocker,blocked) VALUES (?,?)', req.user.id, target);
  res.json({ ok: true });
});
app.post('/api/report', auth, (req, res) => {
  const target = parseInt(req.body?.userId, 10); const reason = str(req.body?.reason, 300);
  if (!target || target === req.user.id || reason.length < 3) return fail(res, 400, 'Tell us what happened');
  q.run('INSERT INTO reports (reporter,reported,reason) VALUES (?,?,?)', req.user.id, target, reason);
  q.run('INSERT OR IGNORE INTO blocks (blocker,blocked) VALUES (?,?)', req.user.id, target);
  const n = q.get('SELECT COUNT(DISTINCT reporter) c FROM reports WHERE reported=?', target).c;
  if (n >= 3) q.run('UPDATE users SET is_blocked=1 WHERE id=?', target); // auto-suspend pending human review
  track(req.user.id, 'report');
  res.json({ ok: true });
});

// ---------- billing (TEST MODE) ----------
app.post('/api/billing/plus', auth, (req, res) => {
  const u = req.user;
  const base = isPlus(u) ? Date.parse(u.plus_until) : Date.now();
  q.run('UPDATE users SET plus_until=? WHERE id=?', new Date(base + 30 * 864e5).toISOString(), u.id);
  q.run('INSERT INTO payments (user_id,kind,amount) VALUES (?,?,?)', u.id, 'plus', PLUS_PRICE);
  track(u.id, 'plus_purchased');
  res.json({ user: selfUser(q.get('SELECT * FROM users WHERE id=?', u.id)) });
});
app.post('/api/billing/plus/cancel', auth, (req, res) => {
  q.run('UPDATE users SET plus_until=NULL WHERE id=?', req.user.id);
  res.json({ user: selfUser(q.get('SELECT * FROM users WHERE id=?', req.user.id)) });
});

// ---------- admin ----------
app.get('/api/admin/stats', (req, res) => {
  const key = Buffer.from(String(req.query.key || ''));
  const real = Buffer.from(ADMIN_KEY);
  if (key.length !== real.length || !crypto.timingSafeEqual(key, real)) return fail(res, 403, 'Forbidden');
  const c = (sql, ...p) => q.get(sql, ...p).c;
  const ev = (n) => c('SELECT COUNT(DISTINCT user_id) c FROM events WHERE name=?', n);
  const rev = q.get(`SELECT
      COALESCE(SUM(CASE WHEN kind='plus' THEN amount END),0) plus,
      COALESCE(SUM(CASE WHEN kind='forfeit' THEN amount END),0) forfeits,
      COALESCE(SUM(CASE WHEN kind='pledge' THEN amount END),0) pledged,
      COALESCE(SUM(CASE WHEN kind='refund' THEN amount END),0) refunded FROM payments`);
  const matches = c('SELECT COUNT(*) c FROM matches');
  res.json({
    note: 'Payments are in TEST mode. Amounts in rupees.',
    users: { total: c('SELECT COUNT(*) c FROM users WHERE is_seed=0'), verified: c('SELECT COUNT(*) c FROM users WHERE is_seed=0 AND verified=1'), plus: c(`SELECT COUNT(*) c FROM users WHERE plus_until>?`, now()), referred: c('SELECT COUNT(*) c FROM users WHERE referred_by IS NOT NULL'), suspended: c('SELECT COUNT(*) c FROM users WHERE is_blocked=1') },
    funnel: {
      signed_up: ev('signup'), created_plan: ev('plan_created'), sent_request: ev('request_sent'),
      matched: matches, messaged: ev('message_sent'), pledged: ev('pledge_paid'),
      met: c(`SELECT COUNT(*) c FROM matches WHERE resolved='both_met'`),
    },
    match_outcomes: q.all('SELECT resolved r, COUNT(*) n FROM matches GROUP BY resolved'),
    revenue_inr: { plus_subscriptions: rev.plus / 100, no_show_forfeits: rev.forfeits / 100, pledges_held_or_settled: rev.pledged / 100, refunded: rev.refunded / 100 },
    safety: { reports: c('SELECT COUNT(*) c FROM reports'), blocks: c('SELECT COUNT(*) c FROM blocks'), safety_shares: c(`SELECT COUNT(*) c FROM events WHERE name='safety_share'`) },
  });
});

// ---------- demo profiles behave like people so evaluators can experience the whole loop ----------
const REQ_LINES = [
  'This plan sounds like my kind of afternoon. I will bring good stories and zero phone.',
  'I know a better place nearby for dessert after, if the plan goes well 🙂',
  'Count me in! I am always early, so you will not wait.',
  'Love the vibe. I would bring a book to swap.',
];
const CHAT_LINES = [
  'Sounds good! I will be the one with a book 📖',
  'Perfect, see you there. Text here if anything changes.',
  'Should we meet at the entrance or just inside?',
  'Looking forward to it 🙂',
  'Also, I am usually 5 minutes early, just warning you haha',
];
function demoSay(matchId, uid, body) {
  const m = q.get('SELECT 1 x FROM matches WHERE id=?', matchId);
  if (m) q.run('INSERT INTO messages (match_id,sender_id,body) VALUES (?,?,?)', matchId, uid, body);
}
function demoAutoAccept(reqId) {
  setTimeout(() => {
    const r = q.get(`SELECT r.*, p.user_id host FROM requests r JOIN plans p ON p.id=r.plan_id WHERE r.id=?`, reqId);
    if (!r || r.status !== 'pending') return;
    const mid = createMatch(r.plan_id, r.user_id);
    if (mid) demoSay(mid, r.host, 'Hey! Glad you are in 🙂 I picked you from the replies. Does the time work for you?');
  }, 6000);
}
function demoChatReply(matchId, seedId) {
  setTimeout(() => {
    const n = q.get('SELECT COUNT(*) c FROM messages WHERE match_id=? AND sender_id=?', matchId, seedId).c;
    demoSay(matchId, seedId, CHAT_LINES[n % CHAT_LINES.length]);
  }, 3500);
}
function demoRespondToPlan(planId) {
  const p = q.get('SELECT p.*, u.gender, u.interested_in FROM plans p JOIN users u ON u.id=p.user_id WHERE p.id=?', planId);
  if (!p) return;
  const cands = q.all(`SELECT * FROM users WHERE is_seed=1 AND city=?`, p.city).filter((s) => compatible(s, p)).slice(0, 2);
  cands.forEach((s, i) => setTimeout(() => {
    const cur = q.get('SELECT status FROM plans WHERE id=?', planId);
    if (!cur || cur.status !== 'open') return;
    q.run('INSERT OR IGNORE INTO requests (plan_id,user_id,message) VALUES (?,?,?)', planId, s.id, REQ_LINES[(s.id + i) % REQ_LINES.length]);
  }, 4000 + i * 5000));
}

// ---------- static ----------
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.use('/api', (req, res) => fail(res, 404, 'Not found'));
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

seedUsers(); seedDemoAccounts(hashPassword); refreshSeedPlans();
setInterval(refreshSeedPlans, 3600e3).unref();

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Milna running on :${PORT}  (demo mode: ${DEMO_MODE}, payments: TEST)`);
    if (!process.env.ADMIN_KEY) console.log('WARNING: ADMIN_KEY not set, using default. Set it in production.');
  });
}
module.exports = app;
