'use strict';
/* Milna front-end. Vanilla JS single-page app, no build step. */
const $app = document.getElementById('app');
let me = null, cfg = null, timer = null, badge = 0;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICONS = {
  discover: '<path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  host: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  inbox: '<path d="M4 5h16v11H8l-4 4z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4-6 8-6s7 1.5 8 6"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(j.error || 'Something went wrong'); e.code = j.code; e.status = r.status; throw e; }
  return j;
}
function toast(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2800); }
const inr = (paise) => '₹' + (paise / 100).toLocaleString('en-IN');
const fmtWhen = (iso) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const COLORS = ['#D9582B', '#1F6F6B', '#8A5A9E', '#C48A1A', '#3E6FB0', '#A23E5C'];
function avatar(u, size = 44) {
  const c = COLORS[(u.id || 0) % COLORS.length];
  const st = `width:${size}px;height:${size}px;background-color:${c};font-size:${Math.round(size * .42)}px;`;
  return u.photo ? `<div class="av" style="${st}background-image:url('${u.photo}')"></div>` : `<div class="av" style="${st}">${esc((u.name || '?')[0])}</div>`;
}
const VIBE_EMOJI = { 'Coffee & chat': '☕', Walk: '🚶', Food: '🍜', Books: '📚', Games: '🎲', Culture: '🎨', Music: '🎵' };
const VENUE_LABEL = { cafe: 'Café', restaurant: 'Restaurant', park: 'Park / garden', bookstore: 'Bookstore', gallery: 'Gallery / museum', 'boardgame-cafe': 'Board-game café', market: 'Market / street', 'other-public': 'Other public place' };
const INTENT_LABEL = { relationship: 'Looking for a relationship', open: 'Open to see where it goes', 'friends-first': 'Friends first' };
const ALL_INTERESTS = ['Filter coffee', 'Books', 'Trekking', 'Board games', 'Cricket', 'Street food', 'Indie music', 'Movies', 'Photography', 'Fitness', 'Travel', 'Startups', 'Coding', 'Art', 'Cooking', 'Standup comedy', 'Dogs', 'Football', 'Podcasts', 'Poetry'];

function shell(inner, active) {
  const nav = me ? `<nav class="nav"><div class="nav-in">
    <a href="#/" class="${active === 'discover' ? 'on' : ''}">${icon('discover')}Plans</a>
    <a href="#/new" class="${active === 'new' ? 'on' : ''}">${icon('host')}Host</a>
    <a href="#/inbox" class="${active === 'inbox' ? 'on' : ''}">${icon('inbox')}Inbox${badge ? `<span class="badge">${badge}</span>` : ''}</a>
    <a href="#/me" class="${active === 'me' ? 'on' : ''}">${icon('me')}You</a></div></nav>` : '';
  $app.innerHTML = `<div class="top"><a class="logo" href="#/">Milna<small>plans before profiles</small></a>${me && me.plus ? '<span class="tag v">Plus</span>' : ''}</div>${inner}${nav}
  <footer class="legal"><a href="/privacy">Privacy</a>·<a href="/terms">Terms</a>·<a href="/safety">Safety</a></footer>`;
}

/* ---------- router ---------- */
async function route() {
  clearInterval(timer);
  const hash = location.hash.replace(/^#/, '') || '/';
  if (!cfg) cfg = await (await fetch('/api/config')).json();
  if (me === null) { try { me = (await api('/me')).user || false; } catch { me = false; } }
  if (!me) return authView();
  refreshBadge();
  const [, a, b] = hash.split('/');
  if (!a) return discoverView();
  if (a === 'new') return newPlanView();
  if (a === 'inbox') return inboxView();
  if (a === 'chat') return chatView(b);
  if (a === 'me') return profileView();
  discoverView();
}
async function refreshBadge() {
  try { const d = await api('/inbox'); const n = d.incoming.length; if (n !== badge) { badge = n; const el = document.querySelector('.badge'); if (!el || n === 0) { /* re-render nav lazily on next navigation */ } } } catch {}
}
window.addEventListener('hashchange', route);

/* ---------- auth / onboarding ---------- */
function authView(mode) {
  mode = mode || 'signup';
  const ref = new URLSearchParams(location.search).get('ref') || '';
  shell(`
  <div class="hero"><h1>Meet over a plan,<br>not a swipe.</h1><p>Post a simple plan in a public place. People reply to the plan, not to a photo. You pick one. Then you actually meet.</p></div>
  <div class="steps"><div><b>1</b>Host or join a plan: filter coffee, a book hunt, a Lalbagh walk.</div><div><b>2</b>Replies in 140 characters. Faces stay hidden until you match.</div><div><b>3</b>A small refundable pledge keeps everyone honest about showing up.</div></div>
  <div class="tabs"><button class="${mode === 'signup' ? 'on' : ''}" data-m="signup">Create account</button><button class="${mode === 'login' ? 'on' : ''}" data-m="login">Sign in</button></div>
  <form id="f" class="card" autocomplete="on">${mode === 'login' ? loginFields() : signupFields(ref)}
    <div id="err" class="warnbox" style="display:none;margin-top:12px"></div>
    <button class="btn" style="margin-top:16px">${mode === 'login' ? 'Sign in' : 'Join Milna'}</button>
    ${mode === 'login' ? '<p class="small muted" style="margin:12px 0 0">Evaluators: <b>demo.a@milna.app</b> or <b>demo.b@milna.app</b> · password <b>Demo@1234</b></p>' : ''}
  </form>`);
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => authView(b.dataset.m));
  const picked = new Set();
  document.querySelectorAll('[data-int]').forEach((c) => c.onclick = (e) => {
    e.preventDefault(); const v = c.dataset.int;
    if (picked.has(v)) picked.delete(v); else if (picked.size < 5) picked.add(v); else return toast('Pick up to 5');
    c.classList.toggle('sel');
  });
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); const err = document.getElementById('err'); err.style.display = 'none';
    try {
      const r = mode === 'login' ? await api('/login', 'POST', fd) : await api('/signup', 'POST', { ...fd, consent: !!fd.consent, interests: [...picked] });
      me = r.user; history.replaceState(null, '', location.pathname); location.hash = '#/'; route();
    } catch (x) { err.textContent = x.message; err.style.display = 'block'; }
  };
}
const loginFields = () => `<label>Email</label><input name="email" type="email" required autocomplete="email"><label>Password</label><input name="password" type="password" required autocomplete="current-password">`;
function signupFields(ref) {
  const opt = (a, sel) => a.map((x) => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  return `
  <div class="row"><div><label>First name</label><input name="name" required maxlength="30" autocomplete="given-name"></div><div><label>Age</label><input name="age" type="number" min="18" max="80" required></div></div>
  <label>Email</label><input name="email" type="email" required autocomplete="email">
  <label>Password (8+ characters)</label><input name="password" type="password" minlength="8" required autocomplete="new-password">
  <div class="row"><div><label>I am</label><select name="gender"><option value="woman">Woman</option><option value="man">Man</option><option value="nonbinary">Non-binary</option></select></div>
  <div><label>Meeting</label><select name="interested_in"><option value="men">Men</option><option value="women">Women</option><option value="everyone">Everyone</option></select></div></div>
  <div class="row"><div><label>City</label><select name="city">${opt(cfg.cities, 'Bengaluru')}</select></div>
  <div><label>Looking for</label><select name="intent"><option value="relationship">Relationship</option><option value="open" selected>Open to see</option><option value="friends-first">Friends first</option></select></div></div>
  <label>One line about you (optional)</label><input name="bio" maxlength="160" placeholder="e.g. Backend dev, secretly wants a bookshop-café">
  <label>Pick up to 5 things you like</label><div class="chips">${ALL_INTERESTS.map((i) => `<button type="button" class="chip" data-int="${i}">${i}</button>`).join('')}</div>
  <label>eLitmus ID (optional, adds a verified badge)</label><input name="elitmus_id" maxlength="20" placeholder="Your eLitmus ID">
  <input type="hidden" name="ref" value="${esc(ref)}">
  <label style="display:flex;gap:10px;align-items:flex-start;font-weight:400;color:var(--ink)"><input type="checkbox" name="consent" style="width:auto;margin-top:3px"><span>I am 18 or older. I agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a>, and consent to Milna processing the details I enter here to run the service. My eLitmus test data is never used or shared.</span></label>`;
}

/* ---------- discover ---------- */
async function discoverView() {
  shell('<div class="empty muted">Finding plans near you…</div>', 'discover');
  let d; try { d = await api('/feed'); } catch (e) { return toast(e.message); }
  const left = Math.max(0, d.quota.limit - d.quota.used) + d.quota.bonus;
  const cards = d.plans.map(planCard).join('') || `<div class="empty"><h3>No plans in ${esc(me.city)} right now</h3><p>Be the first. Host a plan and people will reply to it.</p><a class="btn sm" style="display:inline-block;text-decoration:none" href="#/new">Host a plan</a></div>`;
  shell(`<div class="quota"><span>Plans in <b>${esc(me.city)}</b> for you</span><span>${left} repl${left === 1 ? 'y' : 'ies'} left this week</span></div>${cards}`, 'discover');
  document.querySelectorAll('[data-join]').forEach((b) => b.onclick = () => joinSheet(d.plans.find((p) => p.id == b.dataset.join), left));
}
function planCard(p) {
  const h = p.host;
  const chips = h.interests.map((i) => `<span class="chip ${p.shared.includes(i) ? 'hl' : ''}">${esc(i)}</span>`).join('');
  return `<div class="card plan"><span class="when">${VIBE_EMOJI[p.vibe] || '✨'} ${fmtWhen(p.starts_at)}</span>
  <h3>${esc(p.title)}</h3><div class="where">${esc(VENUE_LABEL[p.venue_type] || p.venue_type)} · ${esc(p.area)}</div>
  ${p.note ? `<p style="margin:8px 0 0">${esc(p.note)}</p>` : ''}
  <div class="host">${avatar({ id: h.id, name: h.name })}<div style="flex:1"><b>${esc(h.name)}, ${h.age}</b>${h.verified ? '<span class="tag v">✓ Verified</span>' : ''}${h.demo ? '<span class="tag d">Demo</span>' : ''}
  <div class="small muted">${esc(INTENT_LABEL[h.intent])}</div></div></div>
  ${h.bio ? `<p class="small" style="margin:8px 0 0">${esc(h.bio)}</p>` : ''}
  <div class="chips">${chips}</div>
  ${p.shared.length ? `<div class="small" style="color:var(--teal);margin-top:8px">${p.shared.length} thing${p.shared.length > 1 ? 's' : ''} in common</div>` : ''}
  <button class="btn" style="margin-top:14px" data-join="${p.id}">I'm in</button></div>`;
}
function sheet(html) {
  const o = document.createElement('div'); o.className = 'overlay'; o.innerHTML = `<div class="sheet">${html}</div>`;
  o.onclick = (e) => { if (e.target === o) o.remove(); }; document.body.appendChild(o); return o;
}
function joinSheet(p, left) {
  const o = sheet(`<h3>Reply to “${esc(p.title)}”</h3><p class="muted small">${esc(p.host.name)} sees only your first name, age and this message. No photos until you match.</p>
  <label>What would you bring to this plan? (140 chars)</label><textarea id="m" maxlength="140" placeholder="e.g. I know a great dosa place nearby for after"></textarea>
  <div id="e" class="warnbox" style="display:none;margin:10px 0"></div>
  <button class="btn" id="go" style="margin-top:12px">Send reply</button><p class="small muted" style="text-align:center">${left} repl${left === 1 ? 'y' : 'ies'} left this week</p>`);
  o.querySelector('#go').onclick = async () => {
    const e = o.querySelector('#e'); e.style.display = 'none';
    try { await api(`/plans/${p.id}/request`, 'POST', { message: o.querySelector('#m').value }); o.remove(); toast('Reply sent. You will see it in Inbox.'); discoverView(); }
    catch (x) { e.textContent = x.message; e.style.display = 'block'; if (x.code === 'QUOTA') e.innerHTML += ' <a href="#/me" onclick="document.querySelector(\'.overlay\').remove()">See options</a>'; }
  };
}

/* ---------- host a plan ---------- */
async function newPlanView() {
  const mine = (await api('/plans/mine')).plans;
  const min = new Date(Date.now() + 3600e3 * 2 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  shell(`<h2 style="margin:6px 0">Host a plan</h2><p class="muted" style="margin:4px 0 0">Keep it simple, public and low-pressure. Replies come to you; you choose one.</p>
  ${mine.length ? `<div class="card"><b>Your open plans</b>${mine.map((p) => `<div class="kv"><span>${esc(p.title)}<br><span class="small muted">${fmtWhen(p.starts_at)} · ${p.status}</span></span>${p.status === 'open' ? `<button class="btn ghost sm" data-cancel="${p.id}">Cancel</button>` : ''}</div>`).join('')}</div>` : ''}
  <form id="f" class="card"><label>What's the plan?</label><input name="title" maxlength="80" required placeholder="Filter coffee and people-watching">
  <div class="row"><div><label>Vibe</label><select name="vibe">${cfg.vibes.map((v) => `<option>${v}</option>`).join('')}</select></div>
  <div><label>Place type</label><select name="venue_type">${cfg.venues.map((v) => `<option value="${v}">${VENUE_LABEL[v]}</option>`).join('')}</select></div></div>
  <label>Area / neighbourhood in ${esc(me.city)}</label><input name="area" maxlength="60" required placeholder="Indiranagar">
  <label>When</label><input name="when" type="datetime-local" min="${min}" required>
  <label>A line to set the mood (optional)</label><input name="note" maxlength="200" placeholder="Beginners welcome. I'll bring a deck of cards.">
  <p class="note" style="margin-top:14px">First meets are only in public places. Exact venue is shared in chat after you match.</p>
  <div id="err" class="warnbox" style="display:none;margin-top:10px"></div><button class="btn" style="margin-top:14px">Post plan</button></form>`, 'new');
  document.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = async () => { await api(`/plans/${b.dataset.cancel}/cancel`, 'POST'); toast('Plan cancelled'); newPlanView(); });
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); const err = document.getElementById('err'); err.style.display = 'none';
    try { await api('/plans', 'POST', { ...fd, starts_at: new Date(fd.when).toISOString() }); toast('Plan posted. Replies will appear in Inbox.'); location.hash = '#/inbox'; }
    catch (x) { err.textContent = x.message; err.style.display = 'block'; }
  };
}

/* ---------- inbox ---------- */
async function inboxView() {
  const render = async () => {
    let d; try { d = await api('/inbox'); } catch (e) { return; }
    badge = d.incoming.length;
    const inc = d.incoming.map((r) => `<div class="card"><div class="small muted">For <b>${esc(r.plan.title)}</b> · ${fmtWhen(r.plan.starts_at)}</div>
      <div class="host" style="border:0;margin-top:8px;padding:0">${avatar({ id: r.from.id, name: r.from.name })}<div><b>${esc(r.from.name)}, ${r.from.age}</b>${r.from.verified ? '<span class="tag v">✓ Verified</span>' : ''}${r.from.demo ? '<span class="tag d">Demo</span>' : ''}<div class="small muted">${esc(INTENT_LABEL[r.from.intent])}</div></div></div>
      <p style="background:var(--sand);padding:10px 12px;border-radius:12px;margin:10px 0">“${esc(r.message)}”</p>
      ${r.from.bio ? `<p class="small muted" style="margin:0 0 6px">${esc(r.from.bio)}</p>` : ''}<div class="chips" style="margin-bottom:12px">${r.from.interests.map((i) => `<span class="chip">${esc(i)}</span>`).join('')}</div>
      <div class="row"><button class="btn ghost sm" data-dec="${r.id}">Pass</button><button class="btn sm" data-acc="${r.id}">Pick ${esc(r.from.name)}</button></div></div>`).join('');
    const ms = d.matches.map((m) => `<a href="#/chat/${m.id}" class="card row" style="text-decoration:none;color:inherit;margin:8px 0">${avatar({ id: m.other.id, name: m.other.name, photo: m.other.photo })}<div style="flex:1;min-width:0"><b>${esc(m.other.name)}</b> <span class="small muted">· ${esc(m.plan.title)}</span><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m.last ? esc(m.last.body) : 'Say hi and confirm the time'}</div></div><span class="small muted" style="flex:none">${fmtWhen(m.plan.starts_at)}</span></a>`).join('');
    const out = d.outgoing.filter((r) => r.status !== 'accepted').map((r) => `<div class="kv"><span>${esc(r.title)} <span class="small muted">· ${esc(r.hname)}</span></span><span class="tag ${r.status === 'pending' ? 'd' : ''}">${r.status === 'pending' ? 'Waiting' : 'Not picked'}</span></div>`).join('');
    shell(`<h2 style="margin:6px 0">Inbox</h2>
      ${d.incoming.length ? `<h3 style="font-size:17px;margin:14px 0 0">Replies to your plans</h3>${inc}` : ''}
      <h3 style="font-size:17px;margin:18px 0 0">Matches</h3>${ms || '<p class="muted small">No matches yet. Host a plan or reply to one.</p>'}
      ${out ? `<h3 style="font-size:17px;margin:18px 0 6px">Your replies</h3><div class="card">${out}</div>` : ''}`, 'inbox');
    document.querySelectorAll('[data-acc]').forEach((b) => b.onclick = async () => { try { const r = await api(`/requests/${b.dataset.acc}/accept`, 'POST'); location.hash = '#/chat/' + r.matchId; } catch (e) { toast(e.message); } });
    document.querySelectorAll('[data-dec]').forEach((b) => b.onclick = async () => { await api(`/requests/${b.dataset.dec}/decline`, 'POST'); render(); });
  };
  await render(); timer = setInterval(() => { if (!document.querySelector('.overlay')) render(); }, 6000);
}

/* ---------- chat ---------- */
async function chatView(id) {
  let first = true, lastCount = -1;
  const render = async () => {
    let m; try { m = await api('/matches/' + id); } catch (e) { toast(e.message); return (location.hash = '#/inbox'); }
    const typing = document.getElementById('msgtxt'); const draft = typing ? typing.value : '';
    const msgs = m.messages.map((x) => `<div class="msg ${x.sender_id === m.me ? 'me' : 'them'}">${esc(x.body)}</div>`).join('');
    shell(`<button class="back" onclick="location.hash='#/inbox'">← Inbox</button>
    <div class="card" style="margin-top:4px"><div class="row" style="gap:12px">${avatar(m.other, 56)}<div style="flex:2"><h3 style="font-size:20px">${esc(m.other.name)}, ${m.other.age}${m.other.verified ? '<span class="tag v">✓ Verified</span>' : ''}</h3>
      <div class="small muted">${esc(m.other.bio || '')}</div></div></div>
      <div class="kv" style="margin-top:10px"><span>Plan</span><b>${esc(m.plan.title)}</b></div><div class="kv"><span>When</span><b>${fmtWhen(m.plan.starts_at)}</b></div><div class="kv"><span>Where</span><b>${esc(m.plan.area)}</b></div>
      <div class="row" style="margin-top:10px"><button class="btn ghost sm" id="share">Share with a friend</button><button class="btn ghost sm" id="more">Report / block</button></div></div>
    ${pledgeBlock(m)}
    <div class="msgs">${msgs || '<p class="muted small">Say hi and agree the exact meeting spot (a public place).</p>'}</div>
    ${m.blocked ? '<div class="warnbox">This chat is closed.</div>' : `<form class="sendbar" id="sf"><input id="msgtxt" maxlength="500" placeholder="Message…" autocomplete="off"><button class="btn">Send</button></form>`}`, 'inbox');
    const t = document.getElementById('msgtxt'); if (t) { t.value = draft; if (!first && draft) t.focus(); }
    if (m.messages.length !== lastCount) { window.scrollTo(0, document.body.scrollHeight); lastCount = m.messages.length; }
    first = false;
    const sf = document.getElementById('sf');
    if (sf) sf.onsubmit = async (e) => { e.preventDefault(); const v = t.value.trim(); if (!v) return; t.value = ''; try { await api(`/matches/${id}/messages`, 'POST', { body: v }); render(); } catch (x) { toast(x.message); t.value = v; } };
    document.getElementById('share').onclick = async () => {
      const r = await api(`/matches/${id}/share`, 'POST');
      const text = `I'm meeting ${m.other.name} for "${m.plan.title}" at ${m.plan.area}, ${fmtWhen(m.plan.starts_at)}. Details: ${r.url}`;
      if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
      try { await navigator.clipboard.writeText(text); toast('Safety link copied. Send it to a friend.'); } catch { prompt('Copy this link', r.url); }
    };
    document.getElementById('more').onclick = () => reportSheet(m);
    const pb = document.getElementById('pledge'); if (pb) pb.onclick = async () => { try { await api(`/matches/${id}/pledge`, 'POST'); toast('Pledge placed (test mode)'); render(); } catch (e) { toast(e.message); } };
    document.querySelectorAll('[data-out]').forEach((b) => b.onclick = async () => { try { const r = await api(`/matches/${id}/outcome`, 'POST', { outcome: b.dataset.out }); toast(r.resolved ? 'Settled. Thanks!' : 'Recorded. Waiting for the other person.'); render(); } catch (e) { toast(e.message); } });
  };
  await render(); timer = setInterval(() => { if (!document.querySelector('.overlay')) render(); }, 4000);
}
function pledgeBlock(m) {
  const amt = inr(m.pledge.amount);
  const labels = { both_met: 'You both showed up. Pledges refunded 🎉', disputed: 'Reports did not match, so all pledges were refunded.', expired: 'No reports received. Pledges refunded.', forfeit_host: 'A no-show was reported. That pledge was forfeited.', forfeit_guest: 'A no-show was reported. That pledge was forfeited.' };
  if (m.resolved) return `<div class="note">${labels[m.resolved] || 'Settled.'}</div>`;
  let h = '<div class="card pledge">';
  if (!m.pledge.mine) h += `<b>Show-up pledge: ${amt}, fully refundable</b><p class="small muted" style="margin:4px 0 10px">Put ${amt} down to show you are serious. You get it back when you both meet. If you ghost, it is forfeited. Optional, and it signals commitment. <span class="tag d">Test mode, no real money</span></p><button class="btn teal sm" id="pledge">Pledge ${amt}</button>`;
  else h += `<b>✓ You pledged ${amt}</b><div class="small muted">${m.pledge.theirs ? 'They pledged too.' : 'They have not pledged yet.'}</div>`;
  if (m.canConfirm && !m.myOutcome) h += `<hr style="border:0;border-top:1px dashed var(--line);margin:12px 0"><b>After you meet</b><div class="small muted" style="margin-bottom:8px">Tell us how it went to settle pledges.${cfg.demoMode ? ' (Demo mode lets you confirm early.)' : ''}</div><div class="row"><button class="btn teal sm" data-out="met">We met</button><button class="btn danger sm" data-out="no_show">They didn't show</button></div>`;
  else if (m.myOutcome) h += `<div class="small muted" style="margin-top:8px">You reported: ${m.myOutcome === 'met' ? 'we met' : 'they did not show'}. Waiting for the other person.</div>`;
  return h + '</div>';
}
function reportSheet(m) {
  const o = sheet(`<h3>Report or block ${esc(m.other.name)}</h3><p class="muted small">Reporting also blocks them. Three independent reports suspend an account for review.</p>
  <label>What happened? (optional for block-only)</label><textarea id="r" maxlength="300" placeholder="Pressure, rude messages, fake profile, asked for money…"></textarea>
  <div class="row" style="margin-top:14px"><button class="btn ghost sm" id="b">Just block</button><button class="btn danger sm" id="rp">Report &amp; block</button></div>`);
  o.querySelector('#b').onclick = async () => { await api('/block', 'POST', { userId: m.other.id }); o.remove(); toast('Blocked'); location.hash = '#/inbox'; };
  o.querySelector('#rp').onclick = async () => { try { await api('/report', 'POST', { userId: m.other.id, reason: o.querySelector('#r').value }); o.remove(); toast('Reported. Thank you.'); location.hash = '#/inbox'; } catch (e) { toast(e.message); } };
}

/* ---------- profile ---------- */
async function profileView() {
  me = (await api('/me')).user;
  const link = `${location.origin}/?ref=${me.ref_code}`;
  const picked = new Set(me.interests);
  shell(`<h2 style="margin:6px 0">You</h2>
  <div class="card row" style="gap:14px">${avatar(me, 64)}<div style="flex:3"><b>${esc(me.name)}, ${me.age}</b>${me.verified ? '<span class="tag v">✓ Verified</span>' : ''}<div class="small muted">${esc(me.email)}</div><div class="small muted">Photo is only shown to people you match with.</div></div></div>
  <div class="row"><label class="btn ghost sm" style="margin:0;text-align:center">Upload photo<input id="ph" type="file" accept="image/*" hidden></label>${me.photo ? '<button class="btn ghost sm" id="rmph">Remove</button>' : ''}</div>
  <div class="card plus"><b>${me.plus ? 'Milna Plus is active' : 'Milna Plus · ₹199 / month'}</b>
  <p class="small muted" style="margin:6px 0 12px">${me.plus ? 'Active until ' + new Date(me.plus_until).toLocaleDateString('en-IN') + '. 20 replies a week and up to 3 open plans.' : `Free gives ${cfg.freeRequests} replies a week and 1 open plan. Plus gives ${cfg.plusRequests} replies a week and up to 3 open plans. Test mode: no real charge.`}</p>
  ${me.plus ? '<button class="btn ghost sm" id="cancelplus" style="color:#fff;border-color:#6b5548">Cancel Plus</button>' : '<button class="btn sm" id="buyplus">Get Plus (test)</button>'}</div>
  <div class="card"><b>Invite friends, get replies</b><p class="small muted" style="margin:6px 0 10px">You get +2 bonus replies each time a friend joins with your link. Bonus replies left: <b>${me.bonus}</b>.</p><div class="row"><input readonly value="${esc(link)}" id="reflink"><button class="btn sm" id="copy" style="flex:none">Copy</button></div></div>
  <form id="f" class="card"><b>Edit profile</b><label>First name</label><input name="name" value="${esc(me.name)}" maxlength="30">
  <label>One line about you</label><input name="bio" value="${esc(me.bio)}" maxlength="160">
  <div class="row"><div><label>City</label><select name="city">${cfg.cities.map((c) => `<option ${c === me.city ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label>Meeting</label><select name="interested_in">${['men', 'women', 'everyone'].map((c) => `<option value="${c}" ${c === me.interested_in ? 'selected' : ''}>${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}</select></div></div>
  <label>Looking for</label><select name="intent">${Object.entries(INTENT_LABEL).map(([k, v]) => `<option value="${k}" ${k === me.intent ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <label>Interests (up to 5)</label><div class="chips">${ALL_INTERESTS.map((i) => `<button type="button" class="chip ${picked.has(i) ? 'sel' : ''}" data-int="${i}">${i}</button>`).join('')}</div>
  <button class="btn" style="margin-top:16px">Save</button></form>
  <div class="card"><b>Your data</b><div class="row" style="margin-top:10px"><a class="btn ghost sm" style="text-align:center;text-decoration:none" href="/api/me/export">Download my data</a><button class="btn danger sm" id="del">Delete account</button></div></div>
  <button class="btn ghost" id="out" style="margin-top:6px">Sign out</button>`, 'me');
  document.querySelectorAll('[data-int]').forEach((c) => c.onclick = () => { const v = c.dataset.int; if (picked.has(v)) picked.delete(v); else if (picked.size < 5) picked.add(v); else return toast('Pick up to 5'); c.classList.toggle('sel'); });
  document.getElementById('f').onsubmit = async (e) => { e.preventDefault(); try { me = (await api('/me', 'PUT', { ...Object.fromEntries(new FormData(e.target)), interests: [...picked] })).user; toast('Saved'); } catch (x) { toast(x.message); } };
  document.getElementById('copy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { document.getElementById('reflink').select(); } };
  const bp = document.getElementById('buyplus'); if (bp) bp.onclick = async () => { me = (await api('/billing/plus', 'POST')).user; toast('Plus activated (test mode)'); profileView(); };
  const cp = document.getElementById('cancelplus'); if (cp) cp.onclick = async () => { me = (await api('/billing/plus/cancel', 'POST')).user; profileView(); };
  document.getElementById('out').onclick = async () => { await api('/logout', 'POST'); me = false; location.hash = '#/'; route(); };
  document.getElementById('del').onclick = async () => { if (confirm('Delete your account and all your data? This cannot be undone.')) { await api('/me', 'DELETE'); me = false; location.hash = '#/'; route(); } };
  document.getElementById('ph').onchange = (e) => resizePhoto(e.target.files[0]);
  const rm = document.getElementById('rmph'); if (rm) rm.onclick = async () => { await api('/me/photo', 'PUT', { photo: null }); profileView(); };
}
function resizePhoto(file) {
  if (!file) return; const img = new Image(); const url = URL.createObjectURL(file);
  img.onload = async () => {
    const s = 360, c = document.createElement('canvas'); const r = Math.min(img.width, img.height); c.width = c.height = s;
    c.getContext('2d').drawImage(img, (img.width - r) / 2, (img.height - r) / 2, r, r, 0, 0, s, s);
    try { await api('/me/photo', 'PUT', { photo: c.toDataURL('image/jpeg', .72) }); toast('Photo saved'); profileView(); } catch (e) { toast(e.message); }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
route();
