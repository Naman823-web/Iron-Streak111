import * as AI from './ai.js';
import * as Sync from './sync.js';

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
function h(t, a, ...c) {
  const e = t.startsWith('svg:') ? document.createElementNS('http://www.w3.org/2000/svg', t.slice(4)) : document.createElement(t);
  if (a) for (const k in a) {
    const v = a[k]; if (v == null || v === false) continue;
    if (k === 'class') e.setAttribute('class', v); else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const x of c.flat()) if (x != null && x !== false) e.append(x.nodeType ? x : document.createTextNode(String(x)));
  return e;
}
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const add = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DF = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmtDay = k => { const d = parse(k); return DN[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()].slice(0, 3); };
const fmtTime = ts => { const d = new Date(ts); let hh = d.getHours(); const ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12; return hh + ':' + pad(d.getMinutes()) + ' ' + ap; };
const ICO = {
  cam: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  shield: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  dumb: '<svg class="ico" viewBox="0 0 24 24"><path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/></svg>',
  eye: '<svg class="ico" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
};

/* ---------- storage (IndexedDB) ---------- */
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('iron-streak', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['days', 'photos', 'kv']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (s, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(s, mode); const r = fn(t.objectStore(s)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {
    get: (s, k) => run(s, 'readonly', st => st.get(k)),
    put: (s, k, v) => run(s, 'readwrite', st => st.put(v, k)),
    del: (s, k) => run(s, 'readwrite', st => st.delete(k)),
    clear: s => run(s, 'readwrite', st => st.clear()),
    entries: async s => { const d = await open(); return new Promise((res, rej) => { const out = []; const t = d.transaction(s, 'readonly'); const c = t.objectStore(s).openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); }); }
  };
})();
const kv = { get: k => DB.get('kv', k), set: (k, v) => DB.put('kv', k, v) };

/* ---------- program data ---------- */
const SESSION = ['Rest', 'Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B'];
const DEFAULT_PLAN = {
  'Push A': [['Barbell Bench Press', '4 × 6–8'], ['Overhead Press', '3 × 8–10'], ['Incline Dumbbell Press', '3 × 8–12'], ['Cable Fly', '3 × 12–15'], ['Lateral Raise', '4 × 12–15'], ['Triceps Pushdown', '3 × 10–12'], ['Overhead Triceps Extension', '3 × 10–12']],
  'Pull A': [['Deadlift', '3 × 5'], ['Lat Pulldown', '4 × 8–12'], ['Seated Cable Row', '3 × 10–12'], ['Face Pull', '3 × 15'], ['Barbell Curl', '3 × 8–10'], ['Hammer Curl', '3 × 10–12']],
  'Legs A': [['Back Squat', '4 × 6–8'], ['Romanian Deadlift', '3 × 8–10'], ['Leg Press', '3 × 10–12'], ['Lying Leg Curl', '3 × 10–12'], ['Standing Calf Raise', '4 × 12–15'], ['Hanging Leg Raise', '3 × 12']],
  'Push B': [['Incline Barbell Press', '4 × 6–8'], ['Seated Dumbbell Shoulder Press', '3 × 8–10'], ['Weighted Dips', '3 × 8–10'], ['Pec Deck', '3 × 12–15'], ['Cable Lateral Raise', '4 × 12–15'], ['Skull Crushers', '3 × 10–12']],
  'Pull B': [['Pull-Ups', '4 × 6–10'], ['Barbell Row', '4 × 6–8'], ['Single-Arm Dumbbell Row', '3 × 10–12'], ['Rear Delt Fly', '3 × 12–15'], ['Incline Dumbbell Curl', '3 × 10–12'], ['Preacher Curl', '3 × 10–12']],
  'Legs B': [['Hack Squat', '4 × 8–10'], ['Bulgarian Split Squat', '3 × 8–10'], ['Hip Thrust', '3 × 8–12'], ['Seated Leg Curl', '3 × 10–12'], ['Leg Extension', '3 × 12–15'], ['Seated Calf Raise', '4 × 12–15']]
};
const RANKS = [
  { n: 0, name: 'Rookie', c: ['#8a8a90', '#3a3a40'] }, { n: 3, name: 'Bronze', c: ['#f0b27a', '#8a4f24'] },
  { n: 6, name: 'Silver', c: ['#ffffff', '#8d96a3'] }, { n: 12, name: 'Gold', c: ['#ffe58f', '#c98a12'] },
  { n: 24, name: 'Platinum', c: ['#e3fdff', '#4fa3b5'] }, { n: 50, name: 'Diamond', c: ['#bfe9ff', '#2f6bff'] },
  { n: 75, name: 'Master', c: ['#ebc6ff', '#7a2dff'] }, { n: 100, name: 'Grandmaster', c: ['#ffb0c0', '#d40f58'] },
  { n: 150, name: 'Titan', c: ['#ffc58a', '#ff3d2e'] }, { n: 200, name: 'Mythic', c: ['#a8ffe4', '#0fa77a'] },
  { n: 365, name: 'Legend', c: ['#fff6cc', '#ff7a18'] }];
const MEDALS = [
  { n: 3, name: 'Warm-Up Set' }, { n: 6, name: 'Full Week' }, { n: 12, name: 'Two-Week Grind' }, { n: 24, name: 'Iron Month' },
  { n: 50, name: 'Half Century' }, { n: 75, name: 'Beast Mode' }, { n: 100, name: 'Centurion' }, { n: 150, name: 'Unbreakable' },
  { n: 200, name: 'Titan Will' }, { n: 365, name: 'Year of Iron' }];
const BADGES = [
  { g: '1', name: 'First Rep', d: 'First verified check-in', c: ['#ffd166', '#ff5a1f'], t: s => s.total >= 1 },
  { g: '6/6', name: 'Perfect Week', d: 'Mon–Sat, all six days', c: ['#ffe58f', '#c98a12'], t: s => s.fullWeeks >= 1 },
  { g: '4×', name: 'Iron Discipline', d: 'Four perfect weeks', c: ['#e3fdff', '#4fa3b5'], t: s => s.fullWeeks >= 4 },
  { g: 'SUN', name: 'Sunday Hustler', d: 'Trained on a rest day', c: ['#ffb0c0', '#d40f58'], t: s => s.bonus >= 1 },
  { g: 'AM', name: 'Early Bird', d: 'Checked in before 7 AM', c: ['#bfe9ff', '#2f6bff'], t: s => s.early >= 1 },
  { g: 'PM', name: 'Night Owl', d: 'Checked in after 9 PM', c: ['#ebc6ff', '#7a2dff'], t: s => s.night >= 1 },
  { g: 'PR', name: 'PR Hunter', d: 'Beat a personal record', c: ['#fff6cc', '#ff7a18'], t: s => s.prCount >= 1 },
  { g: '10', name: 'PR Machine', d: 'Ten personal records', c: ['#ffc58a', '#ff3d2e'], t: s => s.prCount >= 10 },
  { g: '50', name: '50 Sessions', d: 'Fifty sessions total', c: ['#a8ffe4', '#0fa77a'], t: s => s.total >= 50 },
  { g: '100', name: '100 Club', d: 'A hundred sessions', c: ['#ffe58f', '#c98a12'], t: s => s.total >= 100 },
  { g: '↺', name: 'Comeback', d: '6-day streak after a reset', c: ['#ffffff', '#8d96a3'], t: s => s.comeback },
  { g: 'KG', name: 'Scale Check', d: 'Logged body weight 5 times', c: ['#bfe9ff', '#2f6bff'], t: s => s.bwCount >= 5 }];
const QUOTES = [
  'Nobody is coming to lift the weight for you. Go get it.', 'Discipline is doing it on the days you don\'t feel like it.',
  'The streak doesn\'t care how you feel. Show up anyway.', 'One more rep than last time. That\'s the whole game.',
  'Small plates add up to a heavy bar.', 'You don\'t find the time. You make it.', 'Muscle is built on boring consistency.',
  'Win the day. Then win tomorrow.', 'The hardest part is walking through the door. Do that and the rest follows.',
  'Today\'s soreness is tomorrow\'s strength.', 'Excuses don\'t build biceps.', 'Train like the version of you you\'re becoming.',
  'Eat. Lift. Sleep. Repeat. Don\'t skip step two.', 'Progress over perfection, every single session.',
  'You are one workout away from a better mood.', 'Strong is earned in the reps nobody sees.',
  'Your future self is watching. Make him proud.', 'Motivation gets you started. Habit keeps the streak alive.',
  'Lift heavy, rest well, come back hungrier.', 'Every check-in is a vote for the person you want to be.',
  'Push today, pull tomorrow, never quit.', 'The bar is the same weight on bad days. Lift it anyway.',
  'Comfort is the enemy of growth.', 'Leg day is not optional. Ever.', 'Earn your rest day.',
  'Chase the pump, keep the streak.', 'Be the guy who never misses.', 'Twenty minutes still beats zero.',
  'Respect the warm-up, then go to war.', 'Fire up. Lock in. Check in.'];

/* ---------- state ---------- */
const S = { days: {}, set: {}, plan: null, planU: 0, logs: {}, bw: [], embs: {}, deleted: {}, pmeta: {} };
const DEF_SET = { name: '', start: null, excuseLimit: 4, reminder: '18:00', strict: true, onboarded: false, aiReady: false, fx: true, u: 0 };
const saveSet = () => kv.set('settings', S.set);
const saveLogs = k => { if (k && S.logs[k]) S.logs[k].u = Date.now(); markDirty(); return kv.set('logs', S.logs); };
const touchSet = () => { S.set.u = Date.now(); markDirty(); };
const photoURL = new Map();
async function photoSrc(k) {
  if (photoURL.has(k)) return photoURL.get(k);
  let b = null; try { b = await DB.get('photos', k); } catch {}
  const u = b ? URL.createObjectURL(b) : null; photoURL.set(k, u); return u;
}
const validPlan = v => Array.isArray(v) && v.length && v.every(r => Array.isArray(r) && typeof r[0] === 'string' && typeof (r[1] ?? '') === 'string');
const planFor = s => (S.plan && validPlan(S.plan[s]) && S.plan[s]) || DEFAULT_PLAN[s] || [];
const sessionOf = k => (S.logs[k] && S.logs[k].session) || SESSION[parse(k).getDay()];

/* ---------- core logic ---------- */
function bests(beforeKey) {
  const b = {}; let prCount = 0; const prs = [];
  for (const k of Object.keys(S.logs).sort()) {
    if (beforeKey && k >= beforeKey) break;
    const ex = (S.logs[k] && S.logs[k].ex) || {};
    for (const n in ex) {
      const kg = Number(ex[n].kg); if (!(kg > 0)) continue;
      if (!b[n]) b[n] = { kg, date: k };
      else if (kg > b[n].kg) { b[n] = { kg, date: k }; prCount++; prs.push(n); }
    }
  }
  return { b, prCount };
}
function compute() {
  const now = new Date(), tk = key(now), tw = now.getDay(), days = S.days;
  let start = S.set.start || tk; for (const k in days) if (k < start) start = k; if (start > tk) start = tk;
  let cur = 0, best = 0, total = 0, bonus = 0, resets = 0, comeback = false, fullWeeks = 0, run = 0, xp = 0, early = 0, night = 0, mins = 0;
  for (let d = parse(start); key(d) <= tk; d = add(d, 1)) {
    const k = key(d), e = days[k], w = d.getDay(), isT = k === tk, gym = e && e.status === 'gym';
    if (gym) { total++; const t = new Date(e.ts); const hr = t.getHours(); if (hr < 7) early++; if (hr >= 21) night++; mins += hr * 60 + t.getMinutes(); }
    if (w === 0) { if (gym) { bonus++; xp += 150; } continue; }
    if (w === 1) run = 0;
    if (gym) { cur++; run++; xp += 100 + 10 * Math.min(cur, 30); if (w === 6 && run === 6) fullWeeks++; }
    else if (!(e && e.status === 'excused') && !isT) { if (cur > 0) resets++; cur = 0; }
    best = Math.max(best, cur); if (resets > 0 && cur >= 6) comeback = true;
  }
  const { prCount } = bests(); xp += prCount * 50;
  const lvl = Math.floor((Math.sqrt(1 + 8 * xp / 500) - 1) / 2) + 1, lvBase = 500 * (lvl - 1) * lvl / 2, lvNext = 500 * lvl * (lvl + 1) / 2;
  const y = add(now, -1), yk = key(y);
  const yMissed = yk >= start && y.getDay() !== 0 && !days[yk];
  const rank = RANKS.filter(r => r.n <= cur).pop(), nextRank = RANKS.find(r => r.n > cur);
  return { now, tk, tw, te: days[tk], cur, best, total, bonus, resets, comeback, fullWeeks, xp, lvl, lvBase, lvNext, early, night, prCount, yMissed, yk, start, rank, nextRank, avgMin: total ? mins / total : null, bwCount: S.bw.length };
}
const excUsed = ym => Object.values(S.days).filter(e => e.status === 'excused' && e.date && e.date.startsWith(ym)).length;
const limit = () => Number(S.set.excuseLimit) || 4;
const excLeft = k => limit() >= 99 ? 99 : Math.max(0, limit() - excUsed(k.slice(0, 7)));
const earnedNames = s => new Set([...MEDALS.filter(m => s.best >= m.n).map(m => m.name), ...BADGES.filter(b => b.t(s)).map(b => b.name)]);

/* ---------- art ---------- */
let gid = 0;
function medal(c, label, opt = {}) {
  const id = 'm' + (++gid), pts = r => Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 180) * (-90 + 60 * i); return (32 + r * Math.cos(a)).toFixed(1) + ',' + (34 + r * Math.sin(a)).toFixed(1); }).join(' ');
  const fs = label.length > 3 ? 9 : label.length > 2 ? 11 : 14;
  const ribbon = opt.ribbon === false ? '' : `<path d="M20 2h9l5 12h-9zM44 2h-9l-5 12h9z" fill="${c[1]}" opacity=".9"/>`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient><radialGradient id="${id}s" cx=".3" cy=".25" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>${ribbon}<polygon points="${pts(24)}" fill="url(#${id})"/><polygon points="${pts(24)}" fill="url(#${id}s)"/><polygon points="${pts(18)}" fill="none" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/><text x="32" y="${34 + fs * .36}" text-anchor="middle" font-family="Unbounded,Inter,sans-serif" font-weight="800" font-size="${fs}" fill="rgba(0,0,0,.72)">${label}</text></svg>`;
}
const rankMedal = (r, lbl) => medal(r.c, lbl == null ? String(r.n) : lbl);

/* ---------- fx: confetti, sound, haptics ---------- */
const fx = $('#fx'); let parts = [], fxRun = false;
function confetti(n = 140) {
  if (!S.set.fx || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const W = fx.width = innerWidth * devicePixelRatio, H = fx.height = innerHeight * devicePixelRatio, cols = ['#ffb347', '#ff5a1f', '#e0115f', '#f4c66a', '#ffffff', '#3d8bff'];
  for (let i = 0; i < n; i++) parts.push({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 22 * devicePixelRatio, vy: (-Math.random() * 20 - 8) * devicePixelRatio, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .4, s: (6 + Math.random() * 7) * devicePixelRatio, c: cols[i % cols.length], life: 0 });
  if (!fxRun) { fxRun = true; requestAnimationFrame(tick); }
}
function tick() {
  const g = fx.getContext('2d'); g.clearRect(0, 0, fx.width, fx.height);
  parts = parts.filter(p => p.life < 160 && p.y < fx.height + 40);
  for (const p of parts) { p.life++; p.vy += .55 * devicePixelRatio; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.globalAlpha = Math.max(0, 1 - p.life / 160); g.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66); g.restore(); }
  if (parts.length) requestAnimationFrame(tick); else { fxRun = false; g.clearRect(0, 0, fx.width, fx.height); }
}
let actx;
function chime(kind = 'win') {
  if (!S.set.fx) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === 'win' ? [523, 659, 784, 1047] : kind === 'pr' ? [784, 1175] : [880, 880, 880];
    notes.forEach((f, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.value = f; const t = actx.currentTime + i * .11; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .4); });
  } catch {}
}
const buzz = p => { if (S.set.fx && navigator.vibrate) try { navigator.vibrate(p); } catch {} };

/* ---------- toast + sheet ---------- */
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }
const sheet = $('#sheet'), panel = $('#panel');
let onClose = null;
function openSheet(title, full = false) {
  panel.replaceChildren(); sheet.classList.toggle('full', full); sheet.classList.add('on'); document.body.style.overflow = 'hidden';
  panel.append(h('div', { class: 'row between' }, h('h2', null, title || ''), h('button', { class: 'x', type: 'button', 'aria-label': 'Close', onclick: closeSheet }, '×')));
  return panel;
}
function closeSheet() { sheet.classList.remove('on'); document.body.style.overflow = ''; const f = onClose; onClose = null; if (f) f(); }
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('on')) closeSheet(); });

/* ---------- images ---------- */
const loadImg = f => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
function scale(im, max) { const r = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; }
const toBlob = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));

/* ---------- navigation ---------- */
let curView = 'home';
function go(v) {
  curView = v; document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.v === v));
  scrollTo(0, 0); render(); updateFab();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) go(b.dataset.v); });

/* ---------- render ---------- */
let lastCur = null;
function render() {
  const s = compute();
  renderHome(s);
  if (curView === 'train') renderTrain(s);
  if (curView === 'stats') renderStats(s);
  if (curView === 'trophies') renderTrophies(s);
  if (curView === 'me') renderMe(s);
  badge(s);
}
function countUp(el, from, to) {
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 900;
  const step = t => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
(function ticks() { let g = ''; for (let i = 0; i < 60; i++) { const a = i * 6 * Math.PI / 180, r1 = 108, r2 = i % 5 ? 104 : 100; g += `<line x1="${150 + r1 * Math.cos(a)}" y1="${150 + r1 * Math.sin(a)}" x2="${150 + r2 * Math.cos(a)}" y2="${150 + r2 * Math.sin(a)}" stroke="rgba(255,255,255,${i % 5 ? .08 : .18})" stroke-width="2"/>`; } $('#ticks').innerHTML = g; })();

function renderHome(s) {
  const hr = s.now.getHours(), name = S.set.name || 'Champ';
  $('#hello').textContent = (hr < 5 ? 'Late night, ' : hr < 12 ? 'Good morning, ' : hr < 17 ? 'Good afternoon, ' : 'Good evening, ') + name;
  $('#dateLine').textContent = DF[s.tw] + ', ' + s.now.getDate() + ' ' + MON[s.now.getMonth()] + (s.tw === 0 ? ' · Rest day' : ' · ' + SESSION[s.tw] + ' day');
  $('#lvPill').textContent = 'LV ' + s.lvl;
  const n = $('#num'); countUp(n, lastCur == null ? s.cur : lastCur, s.cur); lastCur = s.cur;
  $('#flame').classList.toggle('cold', s.cur === 0);
  const base = s.rank.n, nx = s.nextRank, frac = nx ? (s.cur - base) / (nx.n - base) : 1, C = 2 * Math.PI * 128;
  const da = `${Math.max(.001, frac * C).toFixed(1)} 999`; $('#arc').setAttribute('stroke-dasharray', da); $('#arcGlow').setAttribute('stroke-dasharray', da);
  $('#rankLine').replaceChildren(h('span', { html: rankMedal(s.rank, '') }), h('span', null, s.rank.name + ' rank'), h('span', { class: 'mute' }, '· best ' + s.best));
  $('#nextLine').textContent = nx ? `${nx.n - s.cur} more gym day${nx.n - s.cur === 1 ? '' : 's'} to ${nx.name}` : 'Maximum rank. Legend.';
  // warning
  const wb = $('#warnBox'); wb.replaceChildren();
  if (s.yMissed) {
    const left = excLeft(s.yk);
    wb.append(h('div', { class: 'card warn' }, h('b', null, 'You missed yesterday'), h('p', { class: 'small', style: 'margin:4px 0 0' }, left > 0 ? 'Your streak reset. Had a genuinely important reason? Use an excuse pass for yesterday before midnight and it comes back.' : 'Your streak reset and you have no excuse passes left this month. New streak starts today.'),
      left > 0 ? h('button', { class: 'btn sm', type: 'button', style: 'margin-top:10px', onclick: () => openExcuse(s.yk) }, h('span', { html: ICO.shield }), 'Excuse yesterday') : null));
  }
  // today card
  const tc = $('#todayCard'); tc.replaceChildren(); const te = s.te, ses = sessionOf(s.tk);
  if (te && te.status === 'gym') {
    const th = h('div', { class: 'th' }); photoSrc(s.tk).then(u => { if (u) th.style.backgroundImage = `url("${u}")`; });
    tc.append(h('div', { class: 'status' }, th, h('div', null, h('span', { class: 'pill', style: 'color:var(--green)' }, '✓ Locked in'), h('h3', { style: 'margin-top:6px' }, s.tw === 0 ? 'Bonus session' : ses + ' done'), h('p', { class: 'mute small', style: 'margin:2px 0 0' }, 'Checked in at ' + fmtTime(te.ts) + (te.ai && te.ai.score != null ? ' · AI ' + Math.round(te.ai.score * 100) + '% gym' : '')))),
      h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: () => go('train') }, h('span', { html: ICO.dumb }), 'Open today\'s workout'), h('button', { class: 'btn', type: 'button', onclick: () => openDay(s.tk) }, h('span', { html: ICO.eye }), 'View check-in')));
  } else if (s.tw === 0) {
    tc.append(h('span', { class: 'pill' }, '☾ Rest day'), h('h3', { style: 'margin-top:8px' }, 'Recover like a pro'), h('p', { class: 'mute', style: 'margin:4px 0 0' }, 'No photo needed today. Your streak is safe. Eat your protein, sleep early, stretch. Tomorrow is Push A.'),
      h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: () => snap() }, h('span', { html: ICO.cam }), 'Trained anyway? Log a bonus session')));
  } else if (te && te.status === 'excused') {
    tc.append(h('span', { class: 'pill', style: 'color:#8fb8ff' }, 'Excuse pass active'), h('h3', { style: 'margin-top:8px' }, 'Streak on hold'), h('p', { class: 'mute', style: 'margin:4px 0 0' }, te.reason || ''),
      h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: () => snap() }, h('span', { html: ICO.cam }), 'Went after all? Verify')));
  } else {
    const ml = 1440 - (s.now.getHours() * 60 + s.now.getMinutes()), left = Math.floor(ml / 60) + 'h ' + (ml % 60) + 'm';
    tc.append(h('div', { class: 'row between' }, h('span', { class: 'pill' }, ses + ' day'), h('span', { class: 'mute small' }, left + ' left')),
      h('h3', { style: 'margin-top:10px' }, 'Check in to make it ' + (s.cur + 1)), h('p', { class: 'mute', style: 'margin:4px 0 0' }, 'Snap a photo at the gym. The AI checks it on your phone and your streak goes up.'),
      h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: () => snap() }, h('span', { html: ICO.cam }), 'Verify at the gym'), h('button', { class: 'btn', type: 'button', onclick: () => openExcuse(s.tk) }, h('span', { html: ICO.shield }), 'Can\'t go? Use an excuse pass')));
  }
  // week
  const mon = add(s.now, -((s.tw + 6) % 7)), wk = $('#week'); wk.replaceChildren(); let cnt = 0;
  for (let i = 0; i < 7; i++) {
    const d = add(mon, i), k = key(d), w = d.getDay(), e = S.days[k]; let c = '';
    if (e && e.status === 'gym') { c = w === 0 ? 'bon' : 'gym'; if (w) cnt++; } else if (e && e.status === 'excused') c = 'exc'; else if (w === 0) c = 'rest'; else if (k === s.tk) c = 'now'; else if (k < s.tk && k >= s.start) c = 'miss';
    wk.append(h('div', null, h('b', null, DN[w][0]), h('button', { class: 'dot ' + c, type: 'button', disabled: !e, 'aria-label': fmtDay(k), onclick: () => openDay(k) }, e && e.status === 'gym' ? '✓' : e ? 'P' : c === 'miss' ? '✕' : String(d.getDate()))));
  }
  $('#wkCount').textContent = cnt + ' / 6 sessions';
  $('#lvTitle').textContent = 'Level ' + s.lvl; $('#xpTxt').textContent = (s.xp - s.lvBase).toLocaleString() + ' / ' + (s.lvNext - s.lvBase).toLocaleString() + ' XP';
  $('#xpFill').style.width = Math.round((s.xp - s.lvBase) / (s.lvNext - s.lvBase) * 100) + '%';
  const di = Math.floor((s.now - new Date(2026, 0, 1)) / 864e5); $('#quote').textContent = QUOTES[((di % QUOTES.length) + QUOTES.length) % QUOTES.length];
}

/* ---------- train ---------- */
function renderTrain(s) {
  const k = s.tk, ses = sessionOf(k), card = $('#trCard'); card.replaceChildren();
  $('#trTitle').textContent = ses === 'Rest' ? 'Rest day' : ses;
  $('#trSub').textContent = DF[s.tw] + (ses === 'Rest' ? ' · recovery' : ' · ' + planFor(ses).length + ' exercises');
  if (ses === 'Rest') {
    card.append(h('h3', { style: 'font-size:17px' }, 'Recovery checklist'), h('ul', { class: 'mute', style: 'padding-left:18px;margin:8px 0 0' }, h('li', null, '7+ hours of sleep if you can'), h('li', null, 'Hit your protein (whey + real food)'), h('li', null, 'Walk 20–30 minutes, light stretching'), h('li', null, 'Plan tomorrow\'s Push A session')),
      h('p', { class: 'small mute', style: 'margin:14px 0 8px' }, 'Feeling strong? Start a bonus session:'),
      h('div', { class: 'chips' }, ['Push A', 'Pull A', 'Legs A'].map(x => h('button', { type: 'button', onclick: async () => { S.logs[k] = { ...(S.logs[k] || {}), session: x, ex: (S.logs[k] && S.logs[k].ex) || {} }; await saveLogs(k); render(); } }, x))));
    $('#editPlan').hidden = true; renderPRs(); return;
  }
  $('#editPlan').hidden = false;
  const log = S.logs[k] || (S.logs[k] = { ex: {} }); log.ex = log.ex || {};
  const plan = planFor(ses), prev = bests(k).b; let done = 0;
  const bar = h('i', { style: 'width:0' });
  card.append(h('div', { class: 'row between' }, h('b', null, 'Today\'s session'), h('span', { class: 'mute small', id: 'doneTxt' })), h('div', { class: 'prog' }, bar));
  const list = h('div', { style: 'margin-top:8px' });
  for (const [name, sets] of plan) {
    const st = log.ex[name] || {}; if (st.d) done++;
    const nm = h('div', { class: 'n' + (st.d ? ' done' : '') }, name);
    const pb = prev[name];
    const meta = h('div', { class: 'm' }, sets, pb ? h('span', { class: 'pr' }, ' · PR ' + pb.kg + ' kg') : null);
    const chk = h('button', { class: 'chk' + (st.d ? ' on' : ''), type: 'button', 'aria-label': 'Mark ' + name + ' done' });
    chk.onclick = async () => { const v = !(log.ex[name] && log.ex[name].d); log.ex[name] = { ...(log.ex[name] || {}), d: v }; buzz(15); await saveLogs(k); renderTrain(compute()); };
    const inp = h('input', { type: 'number', inputmode: 'decimal', step: '0.5', min: '0', placeholder: 'kg', value: st.kg || '', 'aria-label': name + ' top set kg' });
    inp.onchange = async () => {
      const kg = Number(inp.value); log.ex[name] = { ...(log.ex[name] || {}), kg: kg > 0 ? kg : null }; await saveLogs(k);
      if (kg > 0 && pb && kg > pb.kg) { nm.append(h('span', { class: 'newpr' }, 'NEW PR')); toast('New PR! ' + name + ' ' + kg + ' kg'); confetti(70); chime('pr'); buzz([30, 40, 60]); }
      render();
    };
    list.append(h('div', { class: 'ex' }, chk, h('div', null, nm, meta), inp));
  }
  card.append(list);
  $('#doneTxt').textContent = done + ' / ' + plan.length + ' done'; bar.style.width = (plan.length ? done / plan.length * 100 : 0) + '%';
  card.append(h('p', { class: 'small mute', style: 'margin:12px 0 0' }, 'Log your top set weight to track PRs. Use the rest timer between sets.'));
  renderPRs();
}
function renderPRs() {
  const { b } = bests(); const arr = Object.entries(b).sort((a, c) => c[1].kg - a[1].kg).slice(0, 10); const el = $('#prList'); el.replaceChildren();
  if (!arr.length) { el.textContent = 'No records yet. Log a top set weight on any exercise to start.'; return; }
  for (const [n, v] of arr) el.append(h('div', { class: 'row between', style: 'padding:8px 0;border-top:1px solid var(--line);color:var(--ink)' }, h('span', null, n), h('span', null, h('b', { class: 'pr' }, v.kg + ' kg'), h('span', { class: 'mute' }, ' · ' + fmtDay(v.date)))));
}
$('#editPlan').onclick = () => {
  const s = compute(); let ses = sessionOf(s.tk); if (ses === 'Rest') ses = 'Push A';
  const pn = openSheet('Edit workout plan'); const ta = h('textarea', { rows: 10, style: 'margin-top:10px;font-size:15px' });
  const fill = () => { ta.value = planFor(ses).map(([n, x]) => n + ' | ' + x).join('\n'); };
  const chips = h('div', { class: 'chips', style: 'margin-top:12px' });
  const paint = () => { chips.replaceChildren(...Object.keys(DEFAULT_PLAN).map(x => h('button', { type: 'button', class: x === ses ? 'on' : '', onclick: () => { ses = x; paint(); fill(); } }, x))); };
  paint(); fill();
  pn.append(chips, h('p', { class: 'small mute', style: 'margin:10px 0 0' }, 'One exercise per line: Name | sets × reps'), ta,
    h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: async () => {
      const rows = ta.value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(r => r[0]).map(r => [r[0].slice(0, 60), (r[1] || '').slice(0, 30)]);
      if (!rows.length) { toast('Add at least one exercise.'); return; }
      S.plan = { ...(S.plan || {}), [ses]: rows }; S.planU = Date.now(); await kv.set('plan', S.plan); await kv.set('planU', S.planU); markDirty(); closeSheet(); render(); toast(ses + ' updated');
    } }, 'Save ' + 'plan'), h('button', { class: 'btn', type: 'button', onclick: async () => { if (S.plan) delete S.plan[ses]; S.planU = Date.now(); await kv.set('plan', S.plan || {}); await kv.set('planU', S.planU); markDirty(); fill(); toast(ses + ' reset to default'); } }, 'Reset this day to default')));
};

/* ---------- rest timer ---------- */
let tEnd = 0, tDur = 90, tInt = null;
function updateFab() {
  const f = $('#fab'), on = curView === 'train' || tEnd > Date.now(); f.classList.toggle('on', on); f.classList.toggle('run', tEnd > Date.now());
  $('#fabT').textContent = tEnd > Date.now() ? fmtSec(Math.ceil((tEnd - Date.now()) / 1000)) : 'Rest timer';
}
const fmtSec = x => Math.floor(x / 60) + ':' + pad(x % 60);
function startTimer(sec) { tDur = sec; tEnd = Date.now() + sec * 1000; clearInterval(tInt); tInt = setInterval(tTick, 250); tTick(); }
function tTick() {
  const left = Math.max(0, Math.ceil((tEnd - Date.now()) / 1000)); updateFab();
  const t = document.getElementById('tT'), arc = document.getElementById('tArc');
  if (t) t.textContent = fmtSec(left); if (arc) arc.setAttribute('stroke-dasharray', `${(left / tDur * 2 * Math.PI * 96).toFixed(1)} 999`);
  if (left <= 0 && tEnd) { clearInterval(tInt); tEnd = 0; updateFab(); buzz([250, 120, 250, 120, 400]); chime('timer'); toast('Rest over. Next set!'); if (t) t.textContent = 'GO'; }
}
$('#fab').onclick = () => {
  const pn = openSheet('Rest timer');
  pn.append(h('div', { class: 'timer', html: `<svg viewBox="0 0 220 220"><circle cx="110" cy="110" r="96" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="12"/><circle id="tArc" cx="110" cy="110" r="96" fill="none" stroke="url(#rg)" stroke-width="12" stroke-linecap="round" stroke-dasharray="0 999"/></svg><div class="t" id="tT">${fmtSec(tEnd > Date.now() ? Math.ceil((tEnd - Date.now()) / 1000) : tDur)}</div>` }),
    h('div', { class: 'chips', style: 'justify-content:center' }, [60, 90, 120, 180].map(x => h('button', { type: 'button', onclick: () => startTimer(x) }, x < 120 ? x + 's' : x / 60 + ' min'))),
    h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: () => { clearInterval(tInt); tEnd = 0; tTick(); updateFab(); } }, 'Stop')));
  tTick();
};

/* ---------- stats ---------- */
function renderStats(s) {
  let el2 = 0, hit = 0; const ms = new Date(s.now.getFullYear(), s.now.getMonth(), 1);
  for (let d = ms; key(d) <= s.tk; d = add(d, 1)) { const k = key(d), e = S.days[k]; if (k < s.start || d.getDay() === 0) continue; if (k === s.tk && !e) continue; if (e && e.status === 'excused') continue; el2++; if (e && e.status === 'gym') hit++; }
  const avg = s.avgMin == null ? '—' : fmtTime(new Date(2026, 0, 1, Math.floor(s.avgMin / 60), Math.round(s.avgMin % 60)).getTime());
  const tiles = [[s.total, 'Total sessions'], [s.best, 'Best streak'], [el2 ? Math.round(hit / el2 * 100) + '%' : '—', 'Attendance this month'], [avg, 'Avg check-in time'], [limit() >= 99 ? '∞' : excLeft(s.tk) + '/' + limit(), 'Excuse passes left'], [s.prCount, 'PRs broken']];
  $('#tiles').replaceChildren(...tiles.map(([v, l]) => h('div', { class: 'tile' }, h('b', null, String(v)), h('span', null, l))));
  // heatmap
  const startW = add(s.now, -((s.tw + 6) % 7) - 25 * 7), hm = $('#heat'); hm.replaceChildren();
  for (let i = 0; i < 26 * 7; i++) {
    const d = add(startW, i), k = key(d), e = S.days[k], w = d.getDay(); let c = '';
    if (k > s.tk) c = 'f'; else if (e && e.status === 'gym') c = w === 0 ? 'g2' : 'g'; else if (e && e.status === 'excused') c = 'x'; else if (w !== 0 && k >= s.start && k < s.tk) c = 'm';
    hm.append(h('i', { class: c, 'data-k': e ? k : null, title: fmtDay(k) }));
  }
  hm.onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (k) openDay(k); };
  requestAnimationFrame(() => { hm.scrollLeft = hm.scrollWidth; });
  // weekday bars
  const tot = [0, 0, 0, 0, 0, 0, 0], got = [0, 0, 0, 0, 0, 0, 0];
  for (let d = parse(s.start); key(d) <= s.tk; d = add(d, 1)) { const k = key(d), e = S.days[k], w = d.getDay(); if (w === 0 || (k === s.tk && !e) || (e && e.status === 'excused')) continue; tot[w]++; if (e && e.status === 'gym') got[w]++; }
  $('#bars').replaceChildren(...[1, 2, 3, 4, 5, 6].map(w => { const p = tot[w] ? Math.round(got[w] / tot[w] * 100) : 0; return h('div', null, h('em', null, tot[w] ? p + '%' : '—'), h('i', { style: `height:${Math.max(4, p)}%` }), DN[w]); }));
  drawBW();
}
function drawBW() {
  const svg = $('#bwChart'), W = svg.clientWidth || 320, H = 150, arr = S.bw.slice(-40);
  if (arr.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#8e8b85" font-size="14">${arr.length ? 'Log one more day to see your trend' : 'Log your weight to start a trend line'}</text>`; $('#bwDelta').textContent = arr.length ? arr[0].kg + ' kg' : ''; return; }
  const ys = arr.map(x => x.kg), mn = Math.min(...ys) - .5, mx = Math.max(...ys) + .5, px = i => 14 + i * (W - 28) / (arr.length - 1), py = v => 14 + (1 - (v - mn) / (mx - mn)) * (H - 40);
  const pts = arr.map((x, i) => px(i).toFixed(1) + ',' + py(x.kg).toFixed(1)).join(' ');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<defs><linearGradient id="bwf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a1f" stop-opacity=".35"/><stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/></linearGradient></defs><polygon points="${px(0)},${H - 26} ${pts} ${px(arr.length - 1)},${H - 26}" fill="url(#bwf)"/><polyline points="${pts}" fill="none" stroke="url(#rg)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${px(arr.length - 1)}" cy="${py(ys.at(-1))}" r="5" fill="#ffb347"/><text x="14" y="${H - 6}" fill="#8e8b85" font-size="12">${fmtDay(arr[0].d)}</text><text x="${W - 14}" y="${H - 6}" fill="#8e8b85" font-size="12" text-anchor="end">${fmtDay(arr.at(-1).d)}</text>`;
  const dlt = ys.at(-1) - ys[0]; $('#bwDelta').textContent = ys.at(-1) + ' kg · ' + (dlt >= 0 ? '+' : '') + dlt.toFixed(1) + ' kg';
}
$('#bwAdd').onclick = async () => {
  const v = Number($('#bwIn').value); if (!(v > 20 && v < 300)) { toast('Enter your weight in kg'); return; }
  const tk = key(new Date()); S.bw = S.bw.filter(x => x.d !== tk).concat({ d: tk, kg: Math.round(v * 10) / 10, u: Date.now() }).sort((a, b) => a.d < b.d ? -1 : 1);
  await kv.set('bw', S.bw); markDirty(); $('#bwIn').value = ''; toast('Weight logged'); render();
};
addEventListener('resize', () => { if (curView === 'stats') drawBW(); });

/* ---------- trophies ---------- */
function renderTrophies(s) {
  $('#ladder').replaceChildren(...RANKS.map(r => { const cur = r === s.rank, lock = s.cur < r.n; return h('div', { class: 'rk' + (cur ? ' cur' : '') + (lock ? ' lock' : '') }, h('div', { html: rankMedal(r, r.n ? String(r.n) : '0') }), h('b', null, r.name), h('span', null, cur ? 'Current' : lock ? r.n + ' days' : 'Passed')); }));
  requestAnimationFrame(() => { const c = $('#ladder .cur'); if (c) c.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  $('#medals').replaceChildren(...MEDALS.map((m, i) => { const ok = s.best >= m.n, r = RANKS[Math.min(RANKS.length - 1, i + 1)]; return h('div', { class: 'md' + (ok ? '' : ' lock') }, h('div', { html: medal(r.c, String(m.n)) }), h('b', null, m.name), h('span', null, ok ? 'Earned' : (m.n - s.best) + ' days to go')); }));
  $('#badges').replaceChildren(...BADGES.map(b => { const ok = b.t(s); return h('div', { class: 'md' + (ok ? '' : ' lock') }, h('div', { html: medal(b.c, b.g, { ribbon: false }) }), h('b', null, b.name), h('span', null, b.d)); }));
}

/* ---------- me ---------- */
let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (curView === 'me') render(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
function renderMe(s) {
  const nm = S.set.name || 'Champ'; $('#av').textContent = nm.trim()[0].toUpperCase(); $('#meName').textContent = nm;
  $('#meSub').textContent = s.rank.name + ' · Level ' + s.lvl + ' · since ' + fmtDay(s.start);
  // gallery
  const ks = Object.keys(S.days).sort().reverse(); const g = $('#gal'); g.replaceChildren(); $('#galCount').textContent = ks.length + ' entries';
  if (!ks.length) g.append(h('p', { class: 'mute small', style: 'grid-column:1/-1;padding:8px 0' }, 'Your verified gym photos will build up here day by day.'));
  for (const k of ks.slice(0, 60)) { const e = S.days[k], b = h('button', { type: 'button', class: e.status === 'excused' ? 'x' : '', onclick: () => openDay(k), 'aria-label': fmtDay(k) }, h('span', null, fmtDay(k))); photoSrc(k).then(u => { if (u) b.style.backgroundImage = `url("${u}")`; }); g.append(b); }
  // install
  const ic = $('#installCard');
  if (standalone()) ic.hidden = true;
  else {
    ic.hidden = false; ic.replaceChildren(h('h3', { style: 'font-size:16px' }, 'Install as an app'));
    if (deferredInstall) ic.append(h('p', { class: 'mute small', style: 'margin:4px 0 10px' }, 'Put Iron Streak on your home screen. It opens full screen and works offline.'), h('button', { class: 'btn go', type: 'button', onclick: async () => { deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; render(); } }, 'Install Iron Streak'));
    else if (isIOS()) ic.append(h('p', { class: 'mute small', style: 'margin:4px 0 0' }, 'In Safari: tap the Share button, then "Add to Home Screen", then Add.'));
    else ic.append(h('p', { class: 'mute small', style: 'margin:4px 0 0' }, 'In Chrome: tap the ⋮ menu, then "Install app" or "Add to Home screen".'));
  }
  renderSyncCard();
  // settings
  const st = $('#settings'); st.replaceChildren(h('h3', { style: 'font-size:16px;margin-bottom:6px' }, 'Settings'));
  const nameIn = h('input', { type: 'text', value: nm, maxlength: 30 }); nameIn.onchange = async () => { S.set.name = nameIn.value.trim().slice(0, 30) || S.set.name; touchSet(); await saveSet(); render(); };
  const lim = h('select', null, [2, 3, 4, 6, 99].map(v => h('option', { value: v, selected: limit() === v }, v === 99 ? 'Unlimited' : v + ' per month'))); lim.onchange = async () => { S.set.excuseLimit = Number(lim.value); touchSet(); await saveSet(); render(); };
  const rem = h('input', { type: 'time', value: S.set.reminder || '18:00' }); rem.onchange = async () => { S.set.reminder = rem.value; touchSet(); await saveSet(); };
  const tog = (k, lbl, sub) => { const b = h('button', { class: 'tog' + (S.set[k] ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(!!S.set[k]), 'aria-label': lbl }); b.onclick = async () => { S.set[k] = !S.set[k]; if (k === 'strict') touchSet(); await saveSet(); render(); }; return h('div', { class: 'set' }, h('div', { class: 'row between' }, h('div', null, h('label', null, lbl), h('div', { class: 'small mute' }, sub)), b)); };
  const aiTxt = AI.isLoaded() || S.set.aiReady ? 'Ready on this phone. Works offline.' : 'Not set up yet. One-time download (about 150 MB), Wi-Fi recommended.';
  const aiProg = h('div', { class: 'dl', hidden: true }, h('i')), aiBtn = h('button', { class: 'btn sm', type: 'button' }, S.set.aiReady ? 'Re-check' : 'Set up now');
  aiBtn.onclick = async () => { aiBtn.disabled = true; aiProg.hidden = false; try { await ensureAI((f, t) => { aiProg.firstChild.style.width = Math.round(f * 100) + '%'; aiBtn.textContent = t; }); toast('AI verifier ready'); } catch { toast('Download failed. Check your internet and try again.'); } aiBtn.disabled = false; render(); };
  st.append(
    h('div', { class: 'set' }, h('label', null, 'Your name'), nameIn),
    h('div', { class: 'set' }, h('label', null, 'Excuse passes'), lim),
    h('div', { class: 'set' }, h('label', null, 'Daily gym reminder'), h('div', { class: 'small mute' }, 'Adds a repeating Mon–Sat alarm to your phone\'s calendar.'), h('div', { class: 'row' }, rem, h('button', { class: 'btn sm', type: 'button', style: 'min-height:46px', onclick: icsReminder }, 'Add to calendar'))),
    h('div', { class: 'set' }, h('div', { class: 'row between' }, h('div', null, h('label', null, 'AI photo verifier'), h('div', { class: 'small mute' }, aiTxt)), aiBtn), aiProg),
    tog('strict', 'Strict mode', 'Only AI-verified photos count toward the streak'),
    tog('fx', 'Sounds, vibration & confetti', 'Celebrations when you check in or hit a PR'),
    h('div', { class: 'set' }, h('label', null, 'Backup'), h('div', { class: 'small mute' }, 'Your data lives on this phone. Export a backup now and then, especially before changing phones.'), h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: exportData }, 'Export backup'), h('button', { class: 'btn sm', type: 'button', onclick: () => { $('#imp').value = ''; $('#imp').click(); } }, 'Import backup'))),
    h('div', { class: 'set' }, h('button', { class: 'btn sm', type: 'button', style: 'color:var(--red)', onclick: confirmReset }, 'Reset all data')));
}
function icsReminder() {
  const [hh, mm] = (S.set.reminder || '18:00').split(':'), d = new Date(), st = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(hh) + pad(mm) + '00';
  const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Iron Streak//EN', 'BEGIN:VEVENT', 'UID:iron-streak-gym-reminder', 'DTSTAMP:' + now, 'DTSTART:' + st, 'DURATION:PT30M', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', 'SUMMARY:Gym time - check in on Iron Streak', 'DESCRIPTION:Snap your gym photo to keep the streak alive.', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Gym time', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download(new Blob([ics], { type: 'text/calendar' }), 'iron-streak-reminder.ics'); toast('Open the file to add the reminder');
}
function download(blob, name) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => a.remove(), 1000); }
const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
async function exportData() {
  toast('Preparing backup…'); const photos = {};
  for (const [k, b] of await DB.entries('photos')) if (b) photos[k] = await blobToData(b);
  const out = { app: 'iron-streak', v: 1, exported: new Date().toISOString(), days: S.days, settings: S.set, plan: S.plan, logs: S.logs, bw: S.bw, embs: S.embs, photos };
  download(new Blob([JSON.stringify(out)], { type: 'application/json' }), 'iron-streak-backup-' + key(new Date()) + '.json');
}
$('#imp').onchange = async () => {
  const f = $('#imp').files[0]; if (!f) return; let d;
  try { d = JSON.parse(await f.text()); if (d.app !== 'iron-streak') throw 0; } catch { toast('That isn\'t an Iron Streak backup file.'); return; }
  const pn = openSheet('Restore backup?'); pn.append(h('p', { class: 'mute' }, `This replaces everything on this phone with the backup from ${String(d.exported || '').slice(0, 10)} (${Object.keys(d.days || {}).length} entries).`),
    h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: async () => {
      await DB.clear('days'); await DB.clear('photos');
      for (const [k, v] of Object.entries(d.days || {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && v && typeof v === 'object') await DB.put('days', k, v);
      for (const [k, v] of Object.entries(d.photos || {})) if (typeof v === 'string' && v.startsWith('data:image/')) { const b = await (await fetch(v)).blob(); await DB.put('photos', k, b); }
      await kv.set('settings', { ...DEF_SET, ...(d.settings || {}), aiReady: S.set.aiReady }); await kv.set('plan', d.plan || {}); await kv.set('logs', d.logs || {}); await kv.set('bw', Array.isArray(d.bw) ? d.bw : []); await kv.set('embs', d.embs || {});
      photoURL.clear(); await loadAll(); S.pmeta = {}; for (const [k] of await DB.entries('photos')) if (S.days[k]) S.pmeta[k] = S.days[k].ts; await kv.set('pmeta', S.pmeta); touchSet(); await saveSet(); closeSheet(); render(); toast('Backup restored');
    } }, 'Restore'), h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Cancel')));
};
function confirmReset() {
  const pn = openSheet('Reset everything?'); pn.append(h('p', { class: 'mute' }, 'Deletes every check-in, photo, workout log and weight entry, and starts your streak from today. This can\'t be undone. Export a backup first if you might want it. If cloud sync is on, it\'s also wiped from the cloud and your other phone.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', style: 'color:var(--red);border-color:rgba(255,77,77,.5)', onclick: async () => {
      const now = Date.now(); for (const k of Object.keys(S.days)) S.deleted[k] = now; await kv.set('deleted', S.deleted);
      await DB.clear('days'); await DB.clear('photos'); S.days = {}; S.logs = {}; S.bw = []; S.embs = {}; S.pmeta = {}; photoURL.clear();
      await kv.set('logs', {}); await kv.set('bw', []); await kv.set('embs', {}); await kv.set('pmeta', {}); S.set.start = key(new Date()); S.set.reset = now; touchSet(); await saveSet(); lastCur = null; closeSheet(); render(); toast('Fresh start. Day one begins now.');
    } }, 'Yes, delete everything'), h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Cancel')));
}

/* ---------- AI ---------- */
async function ensureAI(onP) {
  await AI.load(kv, onP);
  if (!S.set.aiReady) { S.set.aiReady = true; await saveSet(); }
}

/* ---------- check-in ---------- */
const cam = $('#cam');
function snap() { cam.value = ''; cam.click(); }
cam.onchange = () => { const f = cam.files && cam.files[0]; if (f) checkIn(f); };
async function saveDay(k, entry, photoBlob) {
  S.days[k] = entry; await DB.put('days', k, entry);
  if (photoBlob) { await DB.put('photos', k, photoBlob); S.pmeta[k] = entry.ts; await kv.set('pmeta', S.pmeta); const old = photoURL.get(k); if (old) URL.revokeObjectURL(old); photoURL.set(k, URL.createObjectURL(photoBlob)); }
  markDirty();
}
async function checkIn(f) {
  const s = compute(), pn = openSheet(s.tw === 0 ? 'Bonus session check-in' : sessionOf(s.tk) + ' check-in', true);
  const url = URL.createObjectURL(f), shot = h('div', { class: 'shot scan' }, h('img', { src: url, alt: 'Your gym photo' }));
  const step = t => h('li', null, h('i'), t), st1 = step('Photo taken today'), st2 = step('Scanning for a real gym'), st3 = step('Checking it\'s not a repeat photo');
  const res = h('div'); pn.append(shot, h('ul', { class: 'steps' }, st1, st2, st3), res);
  const set = (li, c, m) => { li.className = c; li.firstChild.textContent = c === 'ok' ? '✓' : c === 'bad' ? '!' : ''; if (m) li.lastChild.textContent = m; };
  const fail = msg => { shot.classList.remove('scan'); buzz([60, 60, 60]); res.replaceChildren(h('div', { class: 'res bad' }, msg), h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: snap }, h('span', { html: ICO.cam }), 'Retake photo'), h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Close'))); };
  set(st1, 'run');
  await new Promise(r => setTimeout(r, 450));
  if (f.lastModified && key(new Date(f.lastModified)) !== s.tk) { set(st1, 'bad', 'Photo is from ' + fmtDay(key(new Date(f.lastModified)))); fail('Old photos don\'t count. Take a fresh one at the gym right now.'); return; }
  set(st1, 'ok');
  let thumb, aiBlob; try { const im = await loadImg(f); thumb = await toBlob(scale(im, 900), .8); aiBlob = await toBlob(scale(im, 448), .9); } catch { fail('Couldn\'t read that photo. Try again.'); return; }
  set(st2, 'run');
  let r = null;
  try {
    if (!AI.isLoaded()) {
      const bar = h('div', { class: 'dl' }, h('i')), t = h('div', { class: 'small mute' }, S.set.aiReady ? 'Waking up the AI…' : 'First time: downloading the AI to your phone (one time only)…');
      res.replaceChildren(t, bar);
      await ensureAI((fr, txt) => { bar.firstChild.style.width = Math.round(fr * 100) + '%'; if (txt && txt !== 'ready') t.textContent = (S.set.aiReady ? 'Loading AI · ' : 'Downloading AI · ') + txt; });
      res.replaceChildren();
    }
    r = await AI.analyse(aiBlob);
  } catch (e) {
    set(st2, 'bad', 'AI unavailable');
    if (S.set.strict) { fail('The AI verifier couldn\'t start. The first setup needs internet. Connect and try again, or turn off Strict mode in Me → Settings.'); return; }
    shot.classList.remove('scan');
    res.replaceChildren(h('div', { class: 'res bad' }, 'AI is unavailable right now. Strict mode is off, so you can log this session unverified.'), h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: () => finish(null) }, 'Log unverified')));
    return;
  }
  const pct = Math.round(r.score * 100);
  const meter = h('div', { class: 'meter' }, h('i', { style: `width:0;background:${(r.pass ?? r.score >= .5) ? 'var(--green)' : 'var(--red)'}` }));
  res.replaceChildren(h('div', { class: 'row between small', style: 'margin-top:14px' }, h('span', null, 'Gym confidence'), h('b', null, pct + '%')), meter, h('div', { class: 'small mute', style: 'margin-top:6px' }, 'AI sees: ' + r.top));
  requestAnimationFrame(() => { meter.firstChild.style.width = pct + '%'; });
  const pass = r.pass ?? (r.score >= .5);
  if (!pass) { set(st2, 'bad', r.home ? 'Looks like home, not a gym' : 'Not a gym (' + pct + '%)'); fail(r.home ? 'This looks like it was taken at home. Home workouts don\'t count: snap the photo inside your gym, with machines, racks or the gym floor in view.' : 'This doesn\'t look like a gym. Get the gym itself in the frame: machines, racks, mirrors or the gym floor.'); return; }
  set(st2, 'ok', 'Gym confirmed (' + pct + '%)');
  set(st3, 'run'); await new Promise(x => setTimeout(x, 350));
  if (r.emb && r.emb.length > 1) for (const [k, e] of Object.entries(S.embs)) if (k !== s.tk && AI.dot(r.emb, e) > .985) { set(st3, 'bad', 'Same photo as ' + fmtDay(k)); fail('This is the same photo as ' + fmtDay(k) + '. Take a new one today.'); return; }
  set(st3, 'ok');
  shot.classList.remove('scan');
  await finish(r);

  async function finish(ai) {
    const before = compute(), had = earnedNames(before);
    const entry = { kind: 'day', date: s.tk, status: 'gym', ts: Date.now(), session: sessionOf(s.tk) };
    if (ai) entry.ai = { score: Math.round(ai.score * 1000) / 1000, top: ai.top }; else entry.unverified = true;
    await saveDay(s.tk, entry, thumb);
    if (ai && ai.emb && ai.emb.length > 1) { S.embs[s.tk] = ai.emb; await kv.set('embs', S.embs); }
    const a = compute(), newOnes = [...earnedNames(a)].filter(x => !had.has(x)), rankUp = a.rank.name !== before.rank.name;
    celebrate(before, a, newOnes, rankUp);
  }
}
function celebrate(b, a, newOnes, rankUp) {
  const pn = openSheet('', true); onClose = () => render();
  const num = h('div', { class: 'big grad-t' }, String(b.cur));
  const wrap = h('div', { class: 'win' }, a.tw === 0 ? h('div', { class: 'pill' }, 'Bonus session') : null, num, h('div', { class: 'mute', style: 'letter-spacing:.18em;font-size:12px;font-weight:700' }, 'DAY STREAK'), h('div', { class: 'xpgain grad-t' }, '+' + (a.xp - b.xp) + ' XP'));
  if (rankUp) wrap.append(h('div', { class: 'unlock', style: 'justify-content:center;flex-direction:column;text-align:center' }, h('div', { html: rankMedal(a.rank, String(a.rank.n)), style: 'width:96px;height:96px' }), h('div', null, h('div', { class: 'small mute' }, 'RANK UP'), h('h2', null, a.rank.name))));
  for (const n of newOnes) { const m = MEDALS.find(x => x.name === n), bd = BADGES.find(x => x.name === n); const art = m ? medal(RANKS[Math.min(RANKS.length - 1, MEDALS.indexOf(m) + 1)].c, String(m.n)) : medal(bd.c, bd.g, { ribbon: false }); wrap.append(h('div', { class: 'unlock' }, h('div', { html: art }), h('div', null, h('div', { class: 'small mute' }, m ? 'Medal unlocked' : 'Badge unlocked'), h('b', null, n)))); }
  const nx = a.nextRank; if (nx && a.tw !== 0) wrap.append(h('p', { class: 'mute', style: 'margin-top:16px' }, `${nx.n - a.cur} more to ${nx.name}.`));
  wrap.append(h('p', { style: 'font-weight:500;margin:14px 0 0' }, (a.te && a.te.ai ? 'Verified by AI. ' : 'Logged. ') + (sessionOf(a.tk) === 'Rest' ? 'Bonus session on a rest day. Respect.' : 'Now go destroy ' + sessionOf(a.tk) + '.')),
    h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: () => { closeSheet(); go('train'); } }, h('span', { html: ICO.dumb }), 'Start today\'s workout'), h('button', { class: 'btn', type: 'button', onclick: () => { closeSheet(); shareCard(); } }, 'Share my streak')));
  pn.append(wrap); countUp(num, b.cur, a.cur); confetti(rankUp || newOnes.length ? 220 : 140); chime('win'); buzz([40, 60, 40, 60, 120]);
}

/* ---------- excuse ---------- */
function openExcuse(def) {
  const s = compute(), opts = [];
  if (s.tw !== 0 && !(s.te && s.te.status === 'gym')) opts.push([s.tk, 'Today']);
  if (s.yMissed) opts.push([s.yk, 'Yesterday']);
  const pn = openSheet('Excuse pass'); let sel = opts.some(o => o[0] === def) ? def : (opts[0] || [])[0], reason = '', file = null;
  pn.append(h('p', { class: 'mute', style: 'margin:6px 0 0' }, 'Only for genuinely important reasons. Your streak is held: it won\'t grow and it won\'t break.'));
  if (!sel) { pn.append(h('p', null, 'No day needs an excuse right now.')); return; }
  const days = h('div', { class: 'chips', style: 'margin-top:14px' }), info = h('p', { class: 'small mute' }), why = h('div', { class: 'chips' });
  const ta = h('textarea', { rows: 3, maxlength: 300, placeholder: 'Tell future you what happened', style: 'margin-top:10px' });
  const prev = h('div', { class: 'shot', hidden: true, style: 'aspect-ratio:4/3' }, h('img', { alt: 'Proof photo' }));
  const pick = h('button', { class: 'btn', type: 'button', style: 'margin-top:10px' }, h('span', { html: ICO.cam }), 'Add proof photo');
  const err = h('p', { class: 'small', style: 'color:var(--red);min-height:1em' });
  const goBtn = h('button', { class: 'btn go', type: 'button' }, h('span', { html: ICO.shield }), 'Use pass & hold my streak');
  const paint = () => {
    days.replaceChildren(...opts.map(([k, l]) => h('button', { type: 'button', class: k === sel ? 'on' : '', onclick: () => { sel = k; paint(); } }, l + ' · ' + fmtDay(k))));
    why.replaceChildren(...['Sick', 'Injury', 'Family emergency', 'Exam', 'Travel', 'Other'].map(x => h('button', { type: 'button', class: x === reason ? 'on' : '', onclick: () => { reason = x; paint(); } }, x)));
    const lf = excLeft(sel); info.textContent = limit() >= 99 ? 'Unlimited passes.' : lf + ' of ' + limit() + ' passes left for ' + MON[parse(sel).getMonth()] + '.'; goBtn.disabled = lf <= 0;
  };
  const pk = $('#pick'); pick.onclick = () => { pk.value = ''; pk.onchange = () => { file = pk.files[0]; if (file) { prev.firstChild.src = URL.createObjectURL(file); prev.hidden = false; pick.lastChild.textContent = 'Change photo'; } }; pk.click(); };
  goBtn.onclick = async () => {
    const txt = ta.value.trim(); if (!reason) { err.textContent = 'Pick a reason.'; return; } if (txt.length < 6) { err.textContent = 'Write a few words about what happened.'; return; } if (!file) { err.textContent = 'Add a photo as proof.'; return; }
    goBtn.disabled = true; let th; try { th = await toBlob(scale(await loadImg(file), 900), .8); } catch { err.textContent = 'Couldn\'t read that photo.'; goBtn.disabled = false; return; }
    await saveDay(sel, { kind: 'day', date: sel, status: 'excused', reason: reason + ': ' + txt, ts: Date.now() }, th); closeSheet(); render(); buzz(30); toast('Excuse pass used. Streak is safe.');
  };
  pn.append(days, info, h('b', { style: 'display:block;margin-top:14px' }, 'Reason'), h('div', { style: 'margin-top:8px' }, why), ta, pick, prev, err, goBtn);
  paint();
}

/* ---------- day viewer ---------- */
async function openDay(k) {
  const e = S.days[k]; if (!e) return; const pn = openSheet(fmtDay(k));
  const im = h('img', { alt: 'Check-in photo' }), shot = h('div', { class: 'shot', style: 'aspect-ratio:3/4' }, im); photoSrc(k).then(u => { if (u) im.src = u; else shot.hidden = true; });
  const ses = e.session || sessionOf(k);
  pn.append(h('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap;gap:8px' }, h('span', { class: 'pill', style: e.status === 'gym' ? 'color:var(--e1)' : 'color:#8fb8ff' }, e.status === 'gym' ? (parse(k).getDay() === 0 ? 'Bonus session' : ses) : 'Excuse pass'), h('span', { class: 'pill' }, fmtTime(e.ts)), e.ai ? h('span', { class: 'pill', style: 'color:var(--green)' }, 'AI ' + Math.round(e.ai.score * 100) + '% gym') : e.status === 'gym' ? h('span', { class: 'pill' }, 'Unverified') : null), shot);
  if (e.ai && e.ai.top) pn.append(h('p', { class: 'small mute' }, 'AI saw: ' + e.ai.top));
  if (e.reason) pn.append(h('p', null, e.reason));
  const lg = S.logs[k] && S.logs[k].ex; if (lg) { const done = Object.entries(lg).filter(([, v]) => v.d || v.kg); if (done.length) pn.append(h('div', { class: 'card' }, h('b', null, 'Workout'), ...done.map(([n, v]) => h('div', { class: 'row between small', style: 'padding:6px 0;border-top:1px solid var(--line)' }, h('span', null, (v.d ? '✓ ' : '') + n), h('span', { class: 'mute' }, v.kg ? v.kg + ' kg' : ''))))); }
  let armed = false; const rm = h('button', { class: 'btn', type: 'button', style: 'margin-top:16px;color:var(--red)' }, 'Remove this entry');
  rm.onclick = async () => { if (!armed) { armed = true; rm.textContent = 'Tap again to remove (this can change your streak)'; return; } delete S.days[k]; delete S.embs[k]; delete S.pmeta[k]; S.deleted[k] = Date.now(); await DB.del('days', k); await DB.del('photos', k); await kv.set('embs', S.embs); await kv.set('pmeta', S.pmeta); await kv.set('deleted', S.deleted); photoURL.delete(k); markDirty(); closeSheet(); lastCur = null; render(); toast('Entry removed'); };
  pn.append(rm);
}

/* ---------- share card ---------- */
async function shareCard() {
  const s = compute(); toast('Creating your card…');
  try { await Promise.all([document.fonts.load('800 200px Unbounded'), document.fonts.load('700 40px Inter')]); } catch {}
  const W = 1080, H = 1920, c = h('canvas', { width: W, height: H }), g = c.getContext('2d');
  g.fillStyle = '#070708'; g.fillRect(0, 0, W, H);
  const lastK = Object.keys(S.days).filter(k => S.days[k].status === 'gym').sort().pop();
  if (lastK) { const u = await photoSrc(lastK); if (u) { try { const im = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = u; }); const sc = Math.max(W / im.width, H / im.height); g.globalAlpha = .38; g.drawImage(im, (W - im.width * sc) / 2, (H - im.height * sc) / 2, im.width * sc, im.height * sc); g.globalAlpha = 1; } catch {} } }
  let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(7,7,8,.55)'); gr.addColorStop(.5, 'rgba(7,7,8,.35)'); gr.addColorStop(1, 'rgba(7,7,8,.95)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(W / 2, 760, 50, W / 2, 760, 600); rg.addColorStop(0, 'rgba(255,90,31,.45)'); rg.addColorStop(1, 'rgba(255,90,31,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  const eg = g.createLinearGradient(200, 400, 880, 1100); eg.addColorStop(0, '#ffb347'); eg.addColorStop(.5, '#ff5a1f'); eg.addColorStop(1, '#e0115f');
  g.textAlign = 'center'; g.fillStyle = '#f6f4f0'; g.font = '700 44px Inter, sans-serif'; g.fillText('IRON STREAK', W / 2, 200);
  g.font = '800 64px Unbounded, sans-serif'; g.fillText((S.set.name || 'Champ').toUpperCase(), W / 2, 290);
  g.lineWidth = 34; g.strokeStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.arc(W / 2, 780, 330, 0, Math.PI * 2); g.stroke();
  const frac = s.nextRank ? (s.cur - s.rank.n) / (s.nextRank.n - s.rank.n) : 1; g.strokeStyle = eg; g.lineCap = 'round'; g.shadowColor = 'rgba(255,90,31,.8)'; g.shadowBlur = 40; g.beginPath(); g.arc(W / 2, 780, 330, -Math.PI / 2, -Math.PI / 2 + Math.max(.02, frac) * Math.PI * 2); g.stroke(); g.shadowBlur = 0;
  g.fillStyle = eg; g.font = `800 ${s.cur > 99 ? 230 : 300}px Unbounded, sans-serif`; g.fillText(String(s.cur), W / 2, 880);
  g.fillStyle = '#c9c6bf'; g.font = '700 46px Inter, sans-serif'; g.fillText('DAY STREAK', W / 2, 990);
  g.fillStyle = '#f6f4f0'; g.font = '800 58px Unbounded, sans-serif'; g.fillText(s.rank.name.toUpperCase() + ' RANK', W / 2, 1230);
  const st = [[s.total, 'SESSIONS'], [s.best, 'BEST'], ['LV ' + s.lvl, 'LEVEL']];
  st.forEach(([v, l], i) => { const x = W / 2 + (i - 1) * 320; g.fillStyle = '#f6f4f0'; g.font = '800 72px Unbounded, sans-serif'; g.fillText(String(v), x, 1420); g.fillStyle = '#8e8b85'; g.font = '700 32px Inter, sans-serif'; g.fillText(l, x, 1475); });
  const mon = add(s.now, -((s.tw + 6) % 7));
  for (let i = 0; i < 7; i++) { const d = add(mon, i), e = S.days[key(d)], x = W / 2 + (i - 3) * 120, y = 1640; g.beginPath(); g.arc(x, y, 42, 0, Math.PI * 2); if (e && e.status === 'gym') { g.fillStyle = eg; g.fill(); } else if (e) { g.fillStyle = '#3d8bff'; g.fill(); } else { g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 4; g.stroke(); } g.fillStyle = '#fff'; g.font = '700 30px Inter, sans-serif'; g.fillText(DN[d.getDay()][0], x, y + 11); }
  g.fillStyle = '#8e8b85'; g.font = '600 32px Inter, sans-serif'; g.fillText(fmtDay(s.tk) + ' · AI-verified gym check-ins', W / 2, 1790); g.fillStyle = '#5d5b57'; g.font = '600 28px Inter, sans-serif'; g.fillText('IRON STREAK · BY NAMAN GAJJAR', W / 2, 1850);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); const file = new File([blob], 'iron-streak-' + s.cur + '.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'My Iron Streak' }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  download(blob, file.name);
}
$('#shareBtn').onclick = shareCard;
$('#cloud').onclick = () => go('me');

/* ---------- app badge ---------- */
function badge(s) { try { const pend = s.tw !== 0 && !s.te; if (navigator.setAppBadge) pend ? navigator.setAppBadge(1) : navigator.clearAppBadge(); } catch {} }

/* ---------- onboarding ---------- */
function onboard() {
  const ob = $('#ob'); ob.classList.add('on');
  const nmIn = h('input', { type: 'text', id: 'obName', maxlength: 30, placeholder: 'Your first name', autocomplete: 'given-name', autocapitalize: 'words', value: S.set.name || '', style: 'text-align:center;font-size:18px;font-weight:600;margin-top:8px' });
  const nmErr = h('p', { class: 'small', style: 'color:var(--red);margin:6px 0 0;min-height:1.2em' });
  const head = h('h1');
  const paintHead = () => { const n = nmIn.value.trim(); head.replaceChildren('Welcome', n ? ', ' : '', n ? h('span', { class: 'grad-t' }, n) : ''); };
  nmIn.oninput = () => { nmErr.textContent = ''; paintHead(); }; paintHead();
  const finishOb = async (fromSync) => {
    const n = nmIn.value.trim().slice(0, 30);
    if (!fromSync || !S.set.name) { if (!n && !S.set.name) { nmErr.textContent = 'Tell us your name first.'; nmIn.focus(); nmIn.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; } if (n) { S.set.name = n; S.set.u = Date.now(); } }
    S.set.onboarded = true; if (!S.set.start) S.set.start = key(new Date()); await saveSet(); try { await navigator.storage?.persist?.(); } catch {} ob.classList.remove('on'); render(); confetti(90); };
  const keyIn = h('input', { type: 'text', placeholder: 'Paste sync key (IRONSYNC:…)', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }), lmsg = h('p', { class: 'small', style: 'text-align:left' });
  const lgo = h('button', { class: 'btn', type: 'button', style: 'margin-top:8px' }, 'Connect & download my data');
  lgo.onclick = async () => { const cfg = Sync.parseKey(keyIn.value); if (!cfg) { lmsg.style.color = 'var(--red)'; lmsg.textContent = 'A sync key starts with IRONSYNC:. Copy it from Me → Cloud sync on your other phone.'; return; } lgo.disabled = true; if (await connectSync(cfg, lmsg) && SY.state !== 'err') await finishOb(true); lgo.disabled = false; };
  const linkBox = h('div', { hidden: true, style: 'margin-top:12px' }, keyIn, lgo, lmsg);
  const linkBtn = h('button', { class: 'btn', type: 'button', style: 'margin-top:10px;border:0;background:transparent;color:var(--e1)', onclick: () => { linkBox.hidden = false; linkBtn.hidden = true; keyIn.focus(); } }, 'Already use Iron Streak on another phone?');
  const bar = h('div', { class: 'dl', hidden: true }, h('i')), aiB = h('button', { class: 'btn', type: 'button' }, 'Set up AI verifier now (≈150 MB, Wi-Fi)');
  aiB.onclick = async () => { aiB.disabled = true; bar.hidden = false; try { await ensureAI((f, t) => { bar.firstChild.style.width = Math.round(f * 100) + '%'; aiB.textContent = 'Downloading · ' + t; }); aiB.textContent = '✓ AI verifier ready'; } catch { aiB.disabled = false; aiB.textContent = 'Download failed · tap to retry'; } };
  ob.replaceChildren(h('div', { class: 'in' },
    h('div', { class: 'logo', html: '<svg viewBox="0 0 24 24" width="62" height="62"><path fill="#fff" d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>' }),
    head, h('p', { class: 'mute' }, 'Your personal gym streak. Built to keep you honest.'),
    h('div', { class: 'namecard' }, h('label', { for: 'obName', style: 'font-weight:600' }, 'What should we call you?'), nmIn, nmErr),
    h('ul', null, h('li', null, h('b', null, '1'), h('span', null, 'Snap a photo at the gym. The AI on your phone verifies it and your streak goes +1.')), h('li', null, h('b', null, '2'), h('span', null, 'Sundays are rest days. No photo needed, the streak is safe.')), h('li', null, h('b', null, '3'), h('span', null, 'Real emergency? Use an excuse pass with a reason and a photo. The streak holds.')), h('li', null, h('b', null, '4'), h('span', null, 'Miss a Mon–Sat day with no excuse and the streak resets to zero.'))),
    aiB, bar, h('p', { class: 'small mute' }, 'You can also do this later. Photos never leave your phone.'),
    h('button', { class: 'btn go', type: 'button', style: 'margin-top:10px', onclick: () => finishOb(false) }, 'Start my streak'), linkBtn, linkBox,
    h('p', { class: 'small', style: 'margin-top:26px;color:var(--dim)' }, 'Iron Streak · designed & built by ', h('b', { style: 'color:var(--mute)' }, 'Naman Gajjar'))));
}

/* ---------- cloud sync (private GitHub repo) ---------- */
const SY = { cfg: null, last: 0, state: 'off', err: '' };
let syncing = false, syncAgain = false, dirtyT = null;
function markDirty() { if (!SY.cfg) return; clearTimeout(dirtyT); dirtyT = setTimeout(() => syncNow(), 2500); }
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const syncText = () => SY.state === 'syncing' ? 'Syncing…' + (SY.err ? ' ' + SY.err : '') : SY.state === 'err' ? 'Sync problem: ' + SY.err : SY.last ? 'Synced ' + ago(SY.last) : 'Not synced yet';
function setSync(state, err = '') { SY.state = state; SY.err = err; paintSync(); }
function paintSync() {
  const c = $('#cloud'); if (c) { c.hidden = !SY.cfg; c.className = 'pill cloud ' + SY.state; c.setAttribute('aria-label', 'Cloud sync: ' + syncText()); }
  const st = document.getElementById('syncStatus'); if (st) st.textContent = syncText();
}
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v ?? null);
const payload = () => ({ days: S.days, deleted: S.deleted, logs: S.logs, bw: S.bw, embs: S.embs, plan: S.plan || {}, planU: S.planU || 0, set: { name: S.set.name, excuseLimit: S.set.excuseLimit, reminder: S.set.reminder, strict: S.set.strict, start: S.set.start, u: S.set.u || 0 } });
const DK = /^\d{4}-\d\d-\d\d$/;
async function mergeRemote(R) {
  if (!R || typeof R !== 'object') return false;
  let changed = false;
  for (const [k, t] of Object.entries(R.deleted || {})) if (DK.test(k) && typeof t === 'number' && !(S.deleted[k] >= t)) { S.deleted[k] = t; changed = true; }
  const rd = R.days && typeof R.days === 'object' ? R.days : {};
  for (const k of new Set([...Object.keys(S.days), ...Object.keys(rd)])) {
    if (!DK.test(k)) continue;
    const a = S.days[k], b = rd[k] && typeof rd[k] === 'object' && (rd[k].status === 'gym' || rd[k].status === 'excused') ? rd[k] : null;
    let pick = !a ? b : !b ? a : ((b.ts || 0) > (a.ts || 0) ? b : a);
    if (pick && S.deleted[k] && S.deleted[k] >= (pick.ts || 0)) pick = null;
    if (!pick && a) { delete S.days[k]; delete S.embs[k]; delete S.pmeta[k]; await DB.del('days', k); await DB.del('photos', k); photoURL.delete(k); changed = true; }
    else if (pick && pick !== a) { S.days[k] = { ...pick, date: k }; await DB.put('days', k, S.days[k]); changed = true; }
  }
  for (const [k, v] of Object.entries(R.logs || {})) if (DK.test(k) && v && typeof v === 'object' && (!S.logs[k] || (v.u || 0) > (S.logs[k].u || 0))) { S.logs[k] = v; changed = true; }
  if (Array.isArray(R.bw)) { const m = new Map(S.bw.map(x => [x.d, x])); for (const x of R.bw) if (x && DK.test(x.d) && typeof x.kg === 'number' && (!m.has(x.d) || (x.u || 0) > (m.get(x.d).u || 0))) { m.set(x.d, x); changed = true; } S.bw = [...m.values()].sort((a, b) => a.d < b.d ? -1 : 1); }
  for (const [k, e] of Object.entries(R.embs || {})) if (DK.test(k) && Array.isArray(e) && !S.embs[k] && S.days[k]) { S.embs[k] = e; changed = true; }
  if (R.plan && typeof R.plan === 'object' && ((R.planU || 0) > (S.planU || 0) || (!S.plan && Object.keys(R.plan).length))) { S.plan = R.plan; S.planU = R.planU; changed = true; }
  const rs = R.set || {};
  if (!S.set.name && typeof rs.name === 'string' && rs.name.trim()) { S.set.name = rs.name.trim().slice(0, 30); changed = true; }
  if ((rs.u || 0) > (S.set.u || 0)) { if (typeof rs.name === 'string') S.set.name = rs.name.slice(0, 30); if ([2, 3, 4, 6, 99].includes(rs.excuseLimit)) S.set.excuseLimit = rs.excuseLimit; if (/^\d\d:\d\d$/.test(rs.reminder || '')) S.set.reminder = rs.reminder; if (typeof rs.strict === 'boolean') S.set.strict = rs.strict; if (typeof rs.start === 'string' && DK.test(rs.start)) S.set.start = rs.start; S.set.u = rs.u; changed = true; }
  else if (typeof rs.start === 'string' && DK.test(rs.start) && rs.start < (S.set.start || '9999') && !(S.set.reset > (rs.u || 0))) { S.set.start = rs.start; changed = true; }
  if (changed) await Promise.all([kv.set('deleted', S.deleted), kv.set('logs', S.logs), kv.set('bw', S.bw), kv.set('embs', S.embs), kv.set('plan', S.plan || {}), kv.set('planU', S.planU || 0), kv.set('pmeta', S.pmeta), saveSet()]);
  return changed;
}
async function syncNow() {
  if (!SY.cfg) return;
  if (!navigator.onLine) { setSync('err', 'you\'re offline. It will sync when you\'re back online.'); return; }
  if (syncing) { syncAgain = true; return; }
  syncing = true; setSync('syncing');
  try {
    let done = false;
    for (let i = 0; i < 3 && !done; i++) {
      const root = await Sync.list(SY.cfg, '');
      const f = root.find(x => x.name === 'data.json');
      let R = null; if (f) { const j = await Sync.readJSON(SY.cfg, 'data.json'); R = j && j.data; }
      if (await mergeRemote(R)) render();
      const mine = payload();
      if (R && stable(mine) === stable(R)) { done = true; break; }
      done = await Sync.writeJSON(SY.cfg, 'data.json', { app: 'iron-streak', by: 'Naman Gajjar', v: 1, at: new Date().toISOString(), data: mine }, f && f.sha);
    }
    if (!done) throw new Error('the cloud was busy, try again');
    await syncPhotos();
    SY.last = Date.now(); await kv.set('sync', { ...SY.cfg, last: SY.last }); setSync('ok');
  } catch (e) { setSync('err', (e && e.message) || 'failed'); }
  finally { syncing = false; if (syncAgain) { syncAgain = false; setTimeout(syncNow, 400); } }
}
async function syncPhotos() {
  const files = await Sync.list(SY.cfg, 'photos'), remote = new Map(files.map(f => [f.name, f.sha])), want = new Set(), jobs = [];
  for (const [k, e] of Object.entries(S.days)) {
    const name = k + '-' + e.ts + '.jpg'; want.add(name); const local = S.pmeta[k] === e.ts;
    if (local && !remote.has(name)) jobs.push(['up', k, name]); else if (!local && remote.has(name)) jobs.push(['down', k, name, e.ts]);
  }
  let i = 0;
  for (const [t, k, name, ts] of jobs) {
    setSync('syncing', 'photos ' + (++i) + '/' + jobs.length);
    if (t === 'up') { const b = await DB.get('photos', k); if (b) await Sync.writeBlob(SY.cfg, 'photos/' + name, b); }
    else { const b = await Sync.readBlob(SY.cfg, 'photos/' + name); if (b) { await DB.put('photos', k, b); S.pmeta[k] = ts; await kv.set('pmeta', S.pmeta); const old = photoURL.get(k); if (old) URL.revokeObjectURL(old); photoURL.delete(k); } }
  }
  for (const [name, sha] of remote) if (!want.has(name)) await Sync.remove(SY.cfg, 'photos/' + name, sha);
  if (jobs.some(j => j[0] === 'down')) render();
}
async function connectSync(cfg, msg) {
  msg.style.color = 'var(--mute)'; msg.textContent = 'Checking your repo…';
  try {
    const info = await Sync.check(cfg);
    if (!info.private) { msg.style.color = 'var(--red)'; msg.textContent = 'That repo is PUBLIC, so anyone could see your photos. Make it private first: repo Settings → General → Danger Zone → Change visibility → Private.'; return false; }
  } catch (e) { msg.style.color = 'var(--red)'; msg.textContent = 'Couldn\'t connect: ' + e.message + '.'; return false; }
  SY.cfg = cfg; await kv.set('sync', { ...cfg, last: 0 }); paintSync();
  msg.textContent = 'Connected. Syncing your data…'; await syncNow();
  if (SY.state === 'err') { msg.style.color = 'var(--red)'; msg.textContent = 'Connected, but the first sync failed: ' + SY.err; }
  else { toast('Cloud sync is on'); confetti(60); }
  render(); return true;
}
function renderSyncCard() {
  const c = $('#syncCard'); c.replaceChildren(h('div', { class: 'row between' }, h('h3', { style: 'font-size:16px' }, 'Cloud sync'), h('span', { class: 'pill', style: SY.cfg ? 'color:var(--green)' : '' }, SY.cfg ? 'On' : 'Off')));
  const msg = h('p', { class: 'small', style: 'margin:8px 0 0' });
  if (SY.cfg) {
    const keyBox = h('input', { type: 'text', readonly: true, value: Sync.makeKey(SY.cfg), hidden: true, style: 'margin-top:8px;font-size:13px', onfocus: e => e.target.select() });
    let armed = false; const off = h('button', { class: 'btn sm', type: 'button', style: 'color:var(--red)' }, 'Disconnect');
    off.onclick = async () => { if (!armed) { armed = true; off.textContent = 'Tap again to disconnect'; return; } SY.cfg = null; SY.last = 0; await kv.set('sync', null); setSync('off'); render(); toast('Sync turned off on this phone. Your cloud copy is kept.'); };
    c.append(h('p', { class: 'small mute', style: 'margin:6px 0 0' }, 'Every check-in, workout and photo is saved to your private repo ', h('b', { style: 'color:var(--ink)' }, SY.cfg.repo), ' and shows up on all your phones.'),
      h('p', { class: 'small', id: 'syncStatus', style: 'margin:8px 0 0;font-weight:600' }, syncText()),
      h('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:10px;gap:8px' },
        h('button', { class: 'btn sm', type: 'button', onclick: () => syncNow() }, 'Sync now'),
        h('button', { class: 'btn sm', type: 'button', onclick: async () => { const k = Sync.makeKey(SY.cfg); try { await navigator.clipboard.writeText(k); toast('Sync key copied. Paste it on your other phone.'); } catch { keyBox.hidden = false; keyBox.focus(); toast('Copy the key from the box'); } } }, 'Copy sync key'), off),
      keyBox, h('p', { class: 'small mute', style: 'margin:10px 0 0' }, 'Add another phone: install Iron Streak there and paste this sync key. Keep the key private: it opens your data repo.'));
    return;
  }
  const repo = h('input', { type: 'text', placeholder: 'naman823-web/iron-streak-data', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const tok = h('input', { type: 'password', placeholder: 'GitHub token (github_pat_…)', autocomplete: 'off', style: 'margin-top:8px' });
  const keyIn = h('input', { type: 'text', placeholder: 'IRONSYNC:…', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const b1 = h('button', { class: 'btn go', type: 'button', style: 'margin-top:10px' }, 'Connect & upload my data');
  b1.onclick = async () => { const r = Sync.cleanRepo(repo.value); if (!r) { msg.style.color = 'var(--red)'; msg.textContent = 'Enter the repo as username/repo-name'; return; } if (tok.value.trim().length < 20) { msg.style.color = 'var(--red)'; msg.textContent = 'Paste your GitHub token'; return; } b1.disabled = true; await connectSync({ repo: r, token: tok.value.trim() }, msg); b1.disabled = false; };
  const b2 = h('button', { class: 'btn sm', type: 'button', style: 'min-height:46px' }, 'Connect');
  b2.onclick = async () => { const cfg = Sync.parseKey(keyIn.value); if (!cfg) { msg.style.color = 'var(--red)'; msg.textContent = 'That doesn\'t look like a sync key. It starts with IRONSYNC:'; return; } b2.disabled = true; await connectSync(cfg, msg); b2.disabled = false; };
  c.append(h('p', { class: 'small mute', style: 'margin:6px 0 10px' }, 'Keep the same streak on two phones and never lose it if a phone is lost. Data goes to a private GitHub repo only you can see.'),
    h('b', { class: 'small' }, 'Second phone? Paste your sync key'), h('div', { class: 'row', style: 'margin-top:6px' }, keyIn, b2),
    h('b', { class: 'small', style: 'display:block;margin-top:16px' }, 'First phone: connect your data repo'), h('div', { style: 'margin-top:6px' }, repo, tok), b1, msg,
    h('details', { style: 'margin-top:12px' }, h('summary', { class: 'small', style: 'font-weight:600;cursor:pointer;min-height:36px' }, 'How to set this up (5 min)'),
      h('ol', { class: 'small mute', style: 'padding-left:18px;margin:6px 0 0;display:grid;gap:6px' },
        h('li', null, 'On GitHub tap + → New repository. Name it iron-streak-data, choose Private, tick "Add a README file", then Create.'),
        h('li', null, 'Profile photo → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.'),
        h('li', null, 'Name it Iron Streak, choose the longest expiration, Repository access → Only select repositories → iron-streak-data.'),
        h('li', null, 'Permissions → Repository permissions → Contents → Read and write. Generate and copy the token.'),
        h('li', null, 'Paste the repo name (username/iron-streak-data) and the token above, then tap Connect.'))));
}

/* ---------- boot ---------- */
async function loadAll() {
  const [set, plan, logs, bw, embs, days, deleted, pmeta, planU, sync] = await Promise.all([kv.get('settings'), kv.get('plan'), kv.get('logs'), kv.get('bw'), kv.get('embs'), DB.entries('days'), kv.get('deleted'), kv.get('pmeta'), kv.get('planU'), kv.get('sync')]);
  S.set = { ...DEF_SET, ...(set || {}) }; S.plan = plan || null; S.logs = logs || {}; S.bw = Array.isArray(bw) ? bw : []; S.embs = embs || {};
  S.days = {}; for (const [k, v] of days) if (v && v.date) S.days[k] = v;
  S.deleted = deleted || {}; S.planU = planU || 0;
  if (pmeta) S.pmeta = pmeta; else { S.pmeta = {}; for (const [k] of await DB.entries('photos')) if (S.days[k]) S.pmeta[k] = S.days[k].ts; await kv.set('pmeta', S.pmeta); }
  if (sync && sync.repo && sync.token) { SY.cfg = { repo: sync.repo, token: sync.token }; SY.last = sync.last || 0; }
}
(async () => {
  window.__booted = true;
  try { await loadAll(); } catch { toast('Storage is unavailable in this browser mode.'); S.set = { ...DEF_SET, start: key(new Date()) }; }
  if (!S.set.start) { S.set.start = key(new Date()); try { await saveSet(); } catch {} }
  render(); paintSync();
  const sp = $('#splash'); setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 600); }, 1100);
  if (!S.set.onboarded) onboard();
  if (SY.cfg) syncNow();
  addEventListener('online', () => { if (SY.cfg) syncNow(); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
  let lastDay = key(new Date());
  setInterval(() => { if (!sheet.classList.contains('on')) { const k = key(new Date()); if (k !== lastDay) { lastDay = k; render(); } else if (curView === 'home') renderHome(compute()); } }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!sheet.classList.contains('on')) render(); if (SY.cfg && Date.now() - SY.last > 20000) syncNow(); });
})();
