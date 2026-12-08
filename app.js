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
  'Push A': [['Barbell Bench Press', '4 × 6–8'], ['Overhead Press', '3 × 8–10'], ['Incline Dumbbell Press', '3 × 8–12'], ['Cable Fly', '3 × 12–15'], ['Lateral Raise', '4 × 12–15'], ['Triceps Pushdown', '3 × 10–12'], ['Overhead Triceps Extension', '3 × 10–12'],
    ['Chest Press (Machine)', '3 × 10–12'], ['Chest Fly (Machine)', '3 × 10–15'], ['Shoulder Press (Machine/DB)', '3 × 10–12']],
  'Pull A': [['Deadlift', '3 × 5'], ['Lat Pulldown', '4 × 8–12'], ['Seated Cable Row', '3 × 10–12'], ['Face Pull', '3 × 15'], ['Barbell Curl', '3 × 8–10'], ['Hammer Curl', '3 × 10–12'],
    ['Dumbbell Bicep Curl', '3 × 12'], ['Wrist Curl', '3 × 12–15'], ['Reverse Wrist Curl', '3 × 12–15']],
  'Legs A': [['Back Squat', '4 × 6–8'], ['Romanian Deadlift', '3 × 8–10'], ['Leg Press', '3 × 10–12'], ['Lying Leg Curl', '3 × 10–12'], ['Standing Calf Raise', '4 × 12–15'], ['Hanging Leg Raise', '3 × 12'],
    ['Goblet Squat', '3 × 15'], ['Leg Extension', '3 × 12'], ['Seated Calf Raise', '3 × 15–20'], ['Plank', '3 × 30–45 sec'], ['Machine Crunches', '3 × 12–15'], ['Russian Twists', '3 × 20 (10/side)'], ['Pallof Press', '3 × 12–15 /side']],
  'Push B': [['Incline Barbell Press', '4 × 6–8'], ['Seated Dumbbell Shoulder Press', '3 × 8–10'], ['Weighted Dips', '3 × 8–10'], ['Pec Deck', '3 × 12–15'], ['Cable Lateral Raise', '4 × 12–15'], ['Skull Crushers', '3 × 10–12'],
    ['Flat Dumbbell Press', '3 × 10–12 · after 1 month'], ['Chest Press (Machine)', '3 × 10–12'], ['Push-Ups', '3 × 10–15'], ['Lateral Raise', '3 × 12–15'], ['Triceps Dip (Machine)', '3 × 8–12 · after 1 month'], ['Triceps Pushdown', '3 × 12–15']],
  'Pull B': [['Pull-Ups', '4 × 6–10'], ['Barbell Row', '4 × 6–8'], ['Single-Arm Dumbbell Row', '3 × 10–12'], ['Rear Delt Fly', '3 × 12–15'], ['Incline Dumbbell Curl', '3 × 10–12'], ['Preacher Curl', '3 × 10–12'],
    ['Assisted Pull-Up', '3 × 5–8'], ['Chest Supported Row', '3 × 12'], ['Straight Arm Pulldown', '3 × 12 · after 1 month'], ['Reverse Pec Deck', '3 × 12'], ['Back Extension', '3 × 12–15'], ['Hammer Curl', '3 × 12'], ['Hammer Wrist Curl', '3 × 12–15'], ["Farmer's Carry", '3 × 30–45 sec · after 1 month']],
  'Legs B': [['Hack Squat', '4 × 8–10'], ['Bulgarian Split Squat', '3 × 8–10'], ['Hip Thrust', '3 × 8–12'], ['Seated Leg Curl', '3 × 10–12'], ['Leg Extension', '3 × 12–15'], ['Seated Calf Raise', '4 × 12–15'],
    ['Leg Press', '3 × 12–15'], ['Walking Lunges', '3 × 12 /leg'], ['Standing Calf Raise', '3 × 15–20 · after 1 month'], ['Leg Raise', '3 × 12–15'], ['Bicycle Crunches', '3 × 15–20 /side · after 1 month'], ['Hanging Knee Raise', '3 × 12–15 · after 1 month'], ['Machine Crunches', '3 × 12–15'],
    ['Treadmill', '1 × 20 min'], ['Stationary Bike', '1 × 20 min'], ['Plank', '2 × 60 sec'], ['Pushup Plank', '2 × 60 sec']]
};
const unitOf = str => /\bmin\b/i.test(str || '') ? 'min' : /\bsec\b/i.test(str || '') ? 'sec' : 'reps';
const isBodyweight = n => /push-?up|plank|pull-?up|chin|back extension|leg raise|knee raise|crunch|bicycle|russian|treadmill|bike|lunge/i.test(n) && !/machine|assisted|weighted/i.test(n);
const tcache = new Map(); let tcU = -1;
function isTimed(n) {
  if (tcU !== S.planU) { tcache.clear(); tcU = S.planU; }
  if (tcache.has(n)) return tcache.get(n);
  let r = false; for (const src of [S.plan || {}, DEFAULT_PLAN]) for (const d in src) { const rows = src[d]; if (Array.isArray(rows)) for (const x of rows) if (Array.isArray(x) && x[0] === n && unitOf(x[1]) !== 'reps') r = true; }
  tcache.set(n, r); return r;
}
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
  { g: 'KG', name: 'Scale Check', d: 'Logged body weight 5 times', c: ['#bfe9ff', '#2f6bff'], t: s => s.bwCount >= 5 },
  { g: 'Q10', name: 'Quest Master', d: 'Completed 10 weekly quests', c: ['#f0d4ff', '#6a1fd1'], t: s => s.questsDone >= 10 }];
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
const S = { days: {}, set: {}, plan: null, planU: 0, logs: {}, bw: [], embs: {}, deleted: {}, pmeta: {}, protein: {}, rec: {}, meas: [], prog: [] };
const DEF_SET = { name: '', start: null, excuseLimit: 4, reminder: '18:00', strict: true, onboarded: false, aiReady: false, fx: true, u: 0, gym: null, lock: false, liveCam: true, voice: true, theme: 'ember', pGoal: 0, restSec: 90, deloadWeek: null, deloadSnooze: null, bar: 20 };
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
const e1rm = (kg, r) => kg > 0 ? (r > 1 ? kg * (1 + r / 30) : kg) : 0;
function exSets(v) {
  if (!v || typeof v !== 'object') return [];
  if (Array.isArray(v.sets)) return v.sets.filter(x => x && typeof x === 'object').map(x => ({ kg: Number(x.kg) || 0, r: Number(x.r) || 0, d: !!x.d }));
  return Number(v.kg) > 0 ? [{ kg: Number(v.kg), r: 0, d: !!v.d }] : [];
}
function bests(beforeKey) {
  const b = {}; let prCount = 0; const prLog = [];
  for (const k of Object.keys(S.logs).sort()) {
    if (beforeKey && k >= beforeKey) break;
    const ex = (S.logs[k] && S.logs[k].ex) || {};
    for (const n in ex) {
      let topKg = 0, topE = 0;
      const tm = isTimed(n); for (const x of exSets(ex[n])) { if (!(x.kg > 0)) continue; const e = tm ? x.kg : e1rm(x.kg, x.r); if (x.kg > topKg) topKg = x.kg; if (e > topE) topE = e; }
      if (!topKg) continue;
      if (!b[n]) b[n] = { kg: topKg, e1: topE, date: k };
      else { if (topE > b[n].e1 + .01) { prCount++; prLog.push({ k, n, e1: topE }); b[n].e1 = topE; b[n].date = k; } if (topKg > b[n].kg) b[n].kg = topKg; }
    }
  }
  return { b, prCount, prLog };
}
function dayStats(k) {
  const L = S.logs[k] || {}, ex = L.ex || {}; let vol = 0, sets = 0;
  for (const n in ex) { const tm = isTimed(n); for (const x of exSets(ex[n])) { if (x.r > 0 && (x.kg > 0 || x.d)) sets++; if (!tm && x.kg > 0 && x.r > 0) vol += x.kg * x.r; } }
  const e = S.days[k], start = L.start || (e && e.status === 'gym' ? e.ts : 0);
  const dur = L.end && start && L.end > start ? Math.min(L.end - start, 5 * 3600e3) : 0;
  return { vol, sets, dur, start, end: L.end || 0 };
}
const MUSCLES = { chest: 'Chest', shoulders: 'Shoulders', rear: 'Rear delts', back: 'Back & lats', traps: 'Traps', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', abs: 'Abs', lowerback: 'Lower back', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves' };
const MRULES = [
  [/romanian|rdl|stiff[- ]?leg|good morning/i, { hamstrings: 1, glutes: .5, lowerback: .5 }], [/back extension|hyperextension/i, { lowerback: 1, glutes: .5 }],
  [/plank|crunch|twist|pallof|leg raise|knee raise|sit[- ]?up|ab wheel/i, { abs: 1 }], [/treadmill|stationary bike|cycling/i, {}], [/leg curl|hamstring/i, { hamstrings: 1 }], [/leg extension/i, { quads: 1 }],
  [/hip thrust|glute/i, { glutes: 1, hamstrings: .5 }], [/calf/i, { calves: 1 }], [/squat|leg press|hack|lunge|step[- ]?up/i, { quads: 1, glutes: .5 }],
  [/deadlift/i, { lowerback: 1, glutes: .5, hamstrings: .5, back: .5, traps: .5 }], [/face pull|rear delt|reverse fly|reverse pec/i, { rear: 1, traps: .5 }], [/shrug/i, { traps: 1 }],
  [/lateral raise|upright row/i, { shoulders: 1 }], [/pushdown|triceps|skull|french|kickback|close[- ]?grip/i, { triceps: 1 }], [/wrist|forearm/i, { forearms: 1 }], [/farmer/i, { forearms: 1, traps: .5 }], [/hammer/i, { biceps: 1, forearms: .5 }],
  [/curl/i, { biceps: 1 }], [/overhead|shoulder press|military|arnold/i, { shoulders: 1, triceps: .5 }], [/fly|pec deck|crossover/i, { chest: 1 }], [/dip/i, { chest: 1, triceps: .5 }],
  [/row|pulldown|pull[- ]?up|chin[- ]?up|lat |straight[- ]?arm/i, { back: 1, biceps: .5 }], [/bench|chest|incline|decline|push[- ]?up|press/i, { chest: 1, triceps: .5, shoulders: .5 }],
  [/crunch|leg raise|plank|sit[- ]?up|ab wheel|\babs?\b/i, { abs: 1 }], [/wrist|forearm|farmer/i, { forearms: 1 }]];
const musclesOf = n => { for (const [re, m] of MRULES) if (re.test(n)) return m; return {}; };
function muscleSets(fromK, toK) {
  const m = {};
  for (const k of Object.keys(S.logs)) {
    if (k < fromK || k > toK) continue; const ex = (S.logs[k] && S.logs[k].ex) || {};
    for (const n in ex) { const c = exSets(ex[n]).filter(x => x.kg > 0 || x.r > 0).length; if (!c) continue; const mm = musclesOf(n); for (const g in mm) m[g] = (m[g] || 0) + c * mm[g]; }
  }
  return m;
}
const proteinGoal = () => S.set.pGoal > 0 ? S.set.pGoal : (S.bw.length ? Math.round(S.bw.at(-1).kg * 1.8 / 5) * 5 : 140);
const recScore = r => r ? Math.round(Math.max(0, Math.min(1, (r.h - 4) / 4)) * 60 + (5 - r.s) / 4 * 40) : null;
const recLabel = sc => sc == null ? null : sc >= 75 ? { t: 'Push hard', d: 'You\'re well recovered. Go for PRs today.', c: 'var(--green)' } : sc >= 50 ? { t: 'Normal session', d: 'Follow the plan with your usual weights.', c: 'var(--gold)' } : { t: 'Go lighter', d: 'Same weights, 1 set less per exercise, perfect form. Sleep early tonight.', c: 'var(--red)' };
const QUESTS = [
  { id: 'pr', t: 'Hit a PR this week', xp: 150, goal: 1, f: w => w.prs },
  { id: 'early', t: 'Check in before 8 AM, 3 times', xp: 150, goal: 3, f: w => w.early8 },
  { id: 'protein', t: 'Log protein on 5 days', xp: 120, goal: 5, f: w => w.protDays },
  { id: 'six', t: 'Train all 6 days', xp: 200, goal: 6, f: w => w.gymDays },
  { id: 'sleep', t: 'Log your sleep on 5 days', xp: 100, goal: 5, f: w => w.recDays },
  { id: 'vol', t: 'Lift 15,000 kg total volume', xp: 150, goal: 15000, f: w => Math.round(w.vol) },
  { id: 'timer', t: 'Finish 3 workouts with the timer', xp: 100, goal: 3, f: w => w.finished },
  { id: 'goal', t: 'Hit your protein goal on 3 days', xp: 150, goal: 3, f: w => w.protGoalDays }];
const weekNo = mon => Math.round(Date.UTC(mon.getFullYear(), mon.getMonth(), mon.getDate()) / 864e5 / 7);
const questsFor = mon => [0, 1, 2].map(i => QUESTS[(weekNo(mon) * 3 + i) % QUESTS.length]);
const monOf = d => add(d, -((d.getDay() + 6) % 7));
function weekStats(mon, prLog) {
  const w = { gymDays: 0, bonus: 0, early8: 0, protDays: 0, protGoalDays: 0, protSum: 0, recDays: 0, sleepSum: 0, vol: 0, sets: 0, finished: 0, dur: 0, prs: 0, prNames: [], bestVol: 0, bestVolDay: null };
  const goal = proteinGoal(), fromK = key(mon), toK = key(add(mon, 6));
  for (let i = 0; i < 7; i++) {
    const d = add(mon, i), k = key(d), e = S.days[k];
    if (e && e.status === 'gym') { if (d.getDay() === 0) w.bonus++; else w.gymDays++; if (new Date(e.ts).getHours() < 8) w.early8++; }
    const p = S.protein[k]; if (p && p.g > 0) { w.protDays++; w.protSum += p.g; if (p.g >= goal) w.protGoalDays++; }
    const r = S.rec[k]; if (r) { w.recDays++; w.sleepSum += r.h; }
    const ds = dayStats(k); w.vol += ds.vol; w.sets += ds.sets; if (ds.dur) { w.finished++; w.dur += ds.dur; } if (ds.vol > w.bestVol) { w.bestVol = ds.vol; w.bestVolDay = k; }
  }
  for (const p of prLog) if (p.k >= fromK && p.k <= toK) { w.prs++; if (!w.prNames.includes(p.n)) w.prNames.push(p.n); }
  return w;
}
let curAt = {}, bonusEarnedNow = 0;
function compute() {
  const now = new Date(), tk = key(now), tw = now.getDay(), days = S.days;
  let start = S.set.start || tk; for (const k in days) if (k < start) start = k; if (start > tk) start = tk;
  let cur = 0, best = 0, total = 0, bonus = 0, resets = 0, comeback = false, fullWeeks = 0, run = 0, xp = 0, early = 0, night = 0, mins = 0, bonusPass = 0;
  curAt = {};
  for (let d = parse(start); key(d) <= tk; d = add(d, 1)) {
    const k = key(d), e = days[k], w = d.getDay(), isT = k === tk, gym = e && e.status === 'gym';
    if (gym) { total++; const t = new Date(e.ts); const hr = t.getHours(); if (hr < 7) early++; if (hr >= 21) night++; mins += hr * 60 + t.getMinutes(); }
    if (w === 0) { if (gym) { bonus++; xp += 150; } curAt[k] = cur; continue; }
    if (w === 1) run = 0;
    if (gym) { cur++; run++; xp += 100 + 10 * Math.min(cur, 30); if (w === 6 && run === 6) fullWeeks++; if (cur % 30 === 0) bonusPass++; }
    else if (!(e && e.status === 'excused') && !isT) { if (cur > 0) resets++; cur = 0; }
    curAt[k] = cur; best = Math.max(best, cur); if (resets > 0 && cur >= 6) comeback = true;
  }
  const { prCount, prLog } = bests(); xp += prCount * 50;
  const thisMon = monOf(now); let questsDone = 0;
  for (let m = monOf(parse(start)); m <= thisMon; m = add(m, 7)) { const ws = weekStats(m, prLog); for (const q of questsFor(m)) if (q.f(ws) >= q.goal) { questsDone++; xp += q.xp; } }
  bonusEarnedNow = bonusPass;
  const lvl = Math.floor((Math.sqrt(1 + 8 * xp / 500) - 1) / 2) + 1, lvBase = 500 * (lvl - 1) * lvl / 2, lvNext = 500 * lvl * (lvl + 1) / 2;
  const y = add(now, -1), yk = key(y);
  const yMissed = yk >= start && y.getDay() !== 0 && !days[yk];
  const rank = RANKS.filter(r => r.n <= cur).pop(), nextRank = RANKS.find(r => r.n > cur);
  let durSum = 0, durN = 0; for (const k in S.logs) { const ds = dayStats(k); if (ds.dur) { durSum += ds.dur; durN++; } }
  return { now, tk, tw, te: days[tk], cur, best, total, bonus, resets, comeback, fullWeeks, xp, lvl, lvBase, lvNext, early, night, prCount, prLog, questsDone, bonusPass, thisMon, yMissed, yk, start, rank, nextRank, avgMin: total ? mins / total : null, avgDur: durN ? durSum / durN : null, bwCount: S.bw.length };
}
const excUsed = ym => Object.values(S.days).filter(e => e.status === 'excused' && e.date && e.date.startsWith(ym)).length;
const limit = () => Number(S.set.excuseLimit) || 4;
const monthLeft = k => Math.max(0, limit() - excUsed(k.slice(0, 7)));
function bonusLeft() {
  if (limit() >= 99) return 0; const per = {};
  for (const e of Object.values(S.days)) if (e.status === 'excused' && e.date) { const ym = e.date.slice(0, 7); per[ym] = (per[ym] || 0) + 1; }
  let over = 0; for (const ym in per) over += Math.max(0, per[ym] - limit());
  return Math.max(0, bonusEarnedNow - over);
}
const excLeft = k => limit() >= 99 ? 99 : monthLeft(k) + bonusLeft();
const passText = k => limit() >= 99 ? 'Unlimited passes.' : monthLeft(k) + ' of ' + limit() + ' passes left for ' + MON[parse(k).getMonth()] + (bonusLeft() ? ' + ' + bonusLeft() + ' bonus' : '') + '.';
const earnedNames = s => new Set([...MEDALS.filter(m => s.best >= m.n).map(m => m.name), ...BADGES.filter(b => b.t(s)).map(b => b.name)]);
const THEMES = [
  { id: 'ember', n: 'Ember', need: 0, c: ['#ffb347', '#ff5a1f', '#e0115f'] }, { id: 'bronze', n: 'Bronze', need: 3, c: ['#f6c9a0', '#c97a3f', '#7a3b16'] },
  { id: 'silver', n: 'Silver', need: 6, c: ['#ffffff', '#b8c0cc', '#5e6a78'] }, { id: 'gold', n: 'Gold', need: 12, c: ['#fff1a8', '#f4c430', '#b8860b'] },
  { id: 'platinum', n: 'Platinum', need: 24, c: ['#e9fdff', '#8fd3e0', '#3f8fa3'] }, { id: 'diamond', n: 'Diamond', need: 50, c: ['#d6f3ff', '#5fb8ff', '#2f5bff'] },
  { id: 'master', n: 'Master', need: 75, c: ['#f0d4ff', '#b06bff', '#6a1fd1'] }, { id: 'grandmaster', n: 'Grandmaster', need: 100, c: ['#ffc2cf', '#ff4f7b', '#c2003c'] },
  { id: 'titan', n: 'Titan', need: 150, c: ['#ffd27a', '#ff7b1f', '#ff2a1a'] }, { id: 'mythic', n: 'Mythic', need: 200, c: ['#c9fff0', '#26d9a0', '#0b8a64'] },
  { id: 'legend', n: 'Legend', need: 365, c: ['#fffbe6', '#ffd36b', '#ff8a00'] }];
const hexA = (hx, a) => { const n = parseInt(hx.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
let TH = THEMES[0];
function applyTheme(best) {
  const t = THEMES.find(x => x.id === S.set.theme && best >= x.need) || THEMES[0]; TH = t; const [a, b, c] = t.c, r = document.documentElement.style;
  r.setProperty('--e1', a); r.setProperty('--e2', b); r.setProperty('--e3', c); r.setProperty('--grad', `linear-gradient(135deg,${a} 0%,${b} 48%,${c} 100%)`);
  r.setProperty('--sh', hexA(b, .7)); r.setProperty('--glow', hexA(b, .2)); r.setProperty('--glow2', hexA(c, .08));
  for (const [id, cols] of [['rg', [a, b, c]], ['fg', [c, b, a]]]) { const st = document.querySelectorAll('#' + id + ' stop'); st.forEach((s2, i) => s2.setAttribute('stop-color', cols[i] || cols.at(-1))); }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = '#070708';
}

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
  const W = fx.width = innerWidth * devicePixelRatio, H = fx.height = innerHeight * devicePixelRatio, cols = [...TH.c, '#f4c66a', '#ffffff', '#3d8bff'];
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
let lastCur = null, lastQuests = null;
function render() {
  const s = compute();
  renderHome(s);
  applyTheme(s.best);
  if (lastQuests != null && s.questsDone > lastQuests) { toast('Quest complete! Bonus XP added'); confetti(90); }
  lastQuests = s.questsDone;
  if (curView === 'train') renderTrain(s);
  if (curView === 'body') renderBody(s);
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
  renderHomeExtras(s);
}

/* ---------- train ---------- */
const fmtDur = ms => { const t = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(t / 3600), mm = Math.floor(t % 3600 / 60), ss = t % 60; return (hh ? hh + ':' + pad(mm) : mm) + ':' + pad(ss); };
const fmtKg = v => (Math.round(v * 10) / 10).toLocaleString() + ' kg';
function repRange(str) { const m = String(str || '').match(/(\d+)\s*[×x*]\s*(\d+)(?:\s*[–\-]\s*(\d+))?/); return m ? { n: +m[1], lo: +m[2], hi: +(m[3] || m[2]) } : { n: 3, lo: 8, hi: 12 }; }
function lastSession(name, beforeK) {
  for (const k of Object.keys(S.logs).filter(x => x < beforeK).sort().reverse()) { const ss = exSets(S.logs[k] && S.logs[k].ex && S.logs[k].ex[name]).filter(x => x.r > 0); if (ss.length) return { k, sets: ss }; }
  return null;
}
const stepFor = kg => kg >= 40 ? 2.5 : kg >= 10 ? 2 : 1;
const roundTo = (x, st) => Math.round(x / st) * st;
const isBarbell = n => /barbell|bench press|squat|deadlift|overhead press|hip thrust|military/i.test(n) && !/dumbbell|split|hack|goblet/i.test(n);
function deloadState(s) {
  const thisMon = s.thisMon, dw = S.set.deloadWeek;
  if (dw && dw === key(thisMon)) return { active: true, hard: 0 };
  let hard = 0;
  for (let m = add(thisMon, -7); hard < 20; m = add(m, -7)) {
    const mk = key(m); if (dw && mk <= dw) break; if (key(add(m, 6)) < s.start) break;
    let g = 0; for (let i = 0; i < 6; i++) { const e = S.days[key(add(m, i))]; if (e && e.status === 'gym') g++; }
    if (g >= 4) hard++; else break;
  }
  const snoozed = S.set.deloadSnooze && key(thisMon) < S.set.deloadSnooze;
  return { active: false, hard, due: hard >= 6 && !snoozed };
}
function coach(name, setsStr, k, recov, deload) {
  const rr = repRange(setsStr), u = unitOf(setsStr), last = lastSession(name, k), assisted = /assisted/i.test(name);
  const rng = rr.lo + (rr.hi !== rr.lo ? '–' + rr.hi : '') + ' ' + u;
  if (!last) return { text: assisted ? 'First time: pick an assist weight that lets you do ' + rng + ' with control. Less assist = stronger.' : u === 'reps' ? (isBodyweight(name) ? 'First time logging this: do ' + rng + ' with clean form. Leave kg empty for bodyweight.' : 'First time logging this: pick a weight you can lift for ' + rng + ' with clean form.') : 'First time logging this: aim for ' + rng + ' per set.', kg: null, reps: rr.lo, tag: 'New' };
  const kgs = last.sets.map(x => x.kg), top = assisted ? Math.min(...kgs) : Math.max(...kgs), work = last.sets.filter(x => x.kg === top), reps = work.map(x => x.r), bw = top <= 0;
  const lastTxt = 'Last time (' + fmtDay(last.k) + '): ' + (bw ? '' : top + ' kg' + (assisted ? ' assist' : '') + ' × ') + reps.join(', ') + (u === 'reps' ? '' : ' ' + u);
  const stay = bw ? '' : 'stay at ' + top + ' kg' + (assisted ? ' assist' : '') + ' and ', cap = x => x[0].toUpperCase() + x.slice(1), keep = bw ? null : top;
  if (deload) { if (bw || assisted || u !== 'reps') return { text: lastTxt + '. Deload week: 2 easy sets, stop well before failure.', kg: keep, reps: rr.lo, tag: 'Deload' }; const d = Math.max(stepFor(top), roundTo(top * .6, stepFor(top))); return { text: lastTxt + '. Deload week: ' + d + ' kg for 2 easy sets.', kg: d, reps: rr.lo, tag: 'Deload' }; }
  const allTop = work.length >= Math.min(rr.n, last.sets.length) && reps.every(r => r >= rr.hi);
  if (allTop) {
    if (recov != null && recov < 50) return { text: lastTxt + '. You earned a step up, but recovery is low: repeat the same today.', kg: keep, reps: rr.hi, tag: 'Hold' };
    if (assisted) { const nk = Math.max(0, Math.round((top - stepFor(top)) * 100) / 100); return { text: lastTxt + '. You hit ' + rr.hi + ' on every set → use less assist: ' + nk + ' kg today.', kg: nk, reps: rr.lo, tag: 'Go up' }; }
    if (bw) { const more = u === 'reps' ? 2 : u === 'sec' ? 10 : 2; return { text: lastTxt + '. You hit ' + rr.hi + ' ' + u + ' on every set → go for ' + (rr.hi + more) + ' ' + u + (u === 'reps' ? ', or hold a light dumbbell' : '') + ' today.', kg: null, reps: rr.hi + more, tag: 'Go up' }; }
    const nk = Math.round((top + stepFor(top)) * 100) / 100; return { text: lastTxt + '. You hit ' + rr.hi + ' ' + u + ' on every set → try ' + nk + ' kg today.', kg: nk, reps: rr.lo, tag: 'Go up' };
  }
  if (reps.some(r => r < rr.lo - 1)) return { text: lastTxt + (u === 'reps' ? '. That was tough: ' + stay + 'aim for ' : '. Keep building: ' + stay + 'work up to ') + rr.lo + '+ ' + u + ' on every set.', kg: keep, reps: rr.lo, tag: 'Hold' };
  const tgt = Math.min(rr.hi, Math.min(...reps) + (u === 'sec' ? 5 : 1));
  return { text: lastTxt + '. ' + cap(stay + (u === 'reps' ? 'add a rep: aim for ' : 'go a bit longer: aim for ') + tgt + ' ' + u + ' on every set.'), kg: keep, reps: tgt, tag: u === 'reps' ? 'Add reps' : 'Add time' };
}
function exStore(log, name) { const v = log.ex[name]; if (!v || !Array.isArray(v.sets)) log.ex[name] = { sets: exSets(v) }; return log.ex[name]; }
function renderTrain(s) {
  const k = s.tk, ses = sessionOf(k), card = $('#trCard'); card.replaceChildren();
  $('#trTitle').textContent = ses === 'Rest' ? 'Rest day' : ses;
  $('#trSub').textContent = DF[s.tw] + (ses === 'Rest' ? ' · recovery' : ' · ' + planFor(ses).length + ' exercises');
  const dl = deloadState(s);
  if (ses === 'Rest') {
    card.append(h('h3', { style: 'font-size:17px' }, 'Recovery checklist'), h('ul', { class: 'mute', style: 'padding-left:18px;margin:8px 0 0' }, h('li', null, '7+ hours of sleep if you can'), h('li', null, 'Hit your protein goal'), h('li', null, 'Walk 20–30 minutes, light stretching'), h('li', null, 'Plan tomorrow\'s Push A session')),
      h('p', { class: 'small mute', style: 'margin:14px 0 8px' }, 'Feeling strong? Start a bonus session:'),
      h('div', { class: 'chips' }, ['Push A', 'Pull A', 'Legs A'].map(x => h('button', { type: 'button', onclick: async () => { S.logs[k] = { ...(S.logs[k] || {}), session: x, ex: (S.logs[k] && S.logs[k].ex) || {} }; await saveLogs(k); render(); } }, x))));
    $('#editPlan').hidden = true; renderPRs(); return;
  }
  $('#editPlan').hidden = false;
  const log = S.logs[k] || (S.logs[k] = { ex: {} }); log.ex = log.ex || {};
  const ds = dayStats(k), recov = recScore(S.rec[k]), rl = recLabel(recov);
  // workout timer
  const tbox = h('div', { class: 'wtimer' });
  if (ds.end) tbox.append(h('div', null, h('div', { class: 'small mute' }, 'Workout finished'), h('b', { class: 'tnum' }, fmtDur(ds.dur))), h('span', { class: 'pill', style: 'color:var(--green)' }, '✓ Done'));
  else if (ds.start) tbox.append(h('div', null, h('div', { class: 'small mute' }, 'In the gym'), h('b', { class: 'tnum liveTimer', 'data-start': ds.start }, fmtDur(Date.now() - ds.start))), h('button', { class: 'btn sm go', type: 'button', onclick: () => finishWorkout(k) }, 'Finish workout'));
  else tbox.append(h('div', null, h('div', { class: 'small mute' }, 'Workout timer'), h('b', { class: 'tnum' }, '0:00')), h('button', { class: 'btn sm', type: 'button', onclick: async () => { log.start = Date.now(); await saveLogs(k); renderTrain(compute()); } }, 'Start timer'));
  card.append(tbox);
  if (rl) card.append(h('div', { class: 'note', style: `border-color:${rl.c}` }, h('b', { style: `color:${rl.c}` }, 'Recovery ' + recov + ' · ' + rl.t), h('span', { class: 'small mute' }, ' ' + rl.d)));
  else card.append(h('button', { class: 'note', type: 'button', onclick: () => go('body') }, h('b', null, 'Log your sleep'), h('span', { class: 'small mute' }, ' to get a push-hard or go-light tip for today.')));
  if (dl.active) card.append(h('div', { class: 'note', style: 'border-color:var(--blue)' }, h('b', { style: 'color:#8fb8ff' }, 'Deload week'), h('span', { class: 'small mute' }, ' ~60% weights, 2 sets each. Let your body supercompensate.')));
  // exercises
  const plan = planFor(ses), prev = bests(k).b; let totalSets = 0, doneSets = 0;
  const list = h('div', { style: 'margin-top:6px' });
  for (const [name, setsStr] of plan) {
    const rr = repRange(setsStr), store = log.ex[name] && Array.isArray(log.ex[name].sets) ? log.ex[name] : { sets: exSets(log.ex[name]) };
    const c = coach(name, setsStr, k, recov, dl.active), nSets = store.n > 0 ? store.n : Math.max(dl.active ? 2 : rr.n, store.sets.length);
    totalSets += nSets; const doneN = store.sets.filter(x => x.d).length; doneSets += Math.min(doneN, nSets);
    const pb = prev[name], allDone = doneN >= nSets, unit = unitOf(setsStr), timed = unit !== 'reps';
    const head = h('div', { class: 'row between', style: 'gap:8px;align-items:flex-start' }, h('div', null, h('div', { class: 'n' + (allDone ? ' done' : '') }, name), h('div', { class: 'm' }, setsStr, pb ? h('span', { class: 'pr' }, ' · best ' + pb.kg + ' kg' + (timed || /assisted/i.test(name) ? '' : ' · 1RM ' + Math.round(pb.e1) + ' kg')) : null)), h('span', { class: 'ctag ' + c.tag.replace(/\s/g, '').toLowerCase() }, c.tag));
    const tip = h('div', { class: 'coach' }, c.text, c.kg && isBarbell(name) && c.kg >= 20 ? h('button', { class: 'linkb', type: 'button', onclick: () => openPlates(c.kg) }, ' Load: ' + plateText(c.kg)) : null);
    const rows = h('div', { class: 'sets' });
    for (let i = 0; i < nSets; i++) {
      const st = store.sets[i] || {};
      const kgI = h('input', { type: 'number', inputmode: 'decimal', step: '0.5', min: '0', placeholder: c.kg != null ? String(c.kg) : (isBodyweight(name) ? 'BW' : 'kg'), value: st.kg || '', 'aria-label': name + ' set ' + (i + 1) + ' kg' });
      const rI = h('input', { type: 'number', inputmode: 'numeric', step: '1', min: '0', placeholder: String(c.reps || rr.lo), value: st.r || '', 'aria-label': name + ' set ' + (i + 1) + ' ' + unit });
      const save = async () => { const sv = exStore(log, name); while (sv.sets.length <= i) sv.sets.push({ kg: 0, r: 0, d: false }); sv.sets[i] = { ...sv.sets[i], kg: Number(kgI.value) || 0, r: Number(rI.value) || 0 }; await saveLogs(k); };
      kgI.onchange = save; rI.onchange = save;
      const ck = h('button', { class: 'chk' + (st.d ? ' on' : ''), type: 'button', 'aria-label': 'Set ' + (i + 1) + ' done' });
      ck.onclick = async () => {
        const sv = exStore(log, name); while (sv.sets.length <= i) sv.sets.push({ kg: 0, r: 0, d: false });
        const was = sv.sets[i].d; if (!kgI.value && c.kg != null) kgI.value = c.kg; if (!rI.value) rI.value = c.reps || rr.lo;
        const kg = Number(kgI.value) || 0, r = Number(rI.value) || 0; sv.sets[i] = { kg, r, d: !was };
        await saveLogs(k); buzz(15);
        if (!was) {
          const e = timed ? kg : e1rm(kg, r); if (pb && kg > 0 && e > pb.e1 + .01 && !/assisted/i.test(name)) { toast('NEW PR! ' + name + ': ' + kg + ' kg' + (timed ? '' : ' × ' + r + ' (1RM ' + Math.round(e) + ' kg)')); confetti(80); chime('pr'); buzz([30, 40, 60]); }
          startTimer(S.set.restSec || 90);
        }
        renderTrain(compute());
      };
      rows.append(h('div', { class: 'setrow' + (st.d ? ' done' : '') }, h('span', { class: 'sn' }, String(i + 1)), kgI, h('span', { class: 'x' }, '×'), rI, ck));
    }
    const addB = h('button', { class: 'linkb', type: 'button', onclick: async () => { const sv = exStore(log, name); sv.n = nSets + 1; await saveLogs(k); renderTrain(compute()); } }, '+ Add set');
    let rmArmed = false;
    const rmB = nSets > 1 ? h('button', { class: 'linkb', type: 'button', style: 'color:var(--red)' }, '− Remove set') : null;
    if (rmB) rmB.onclick = async () => {
      const lastSet = exStore(log, name).sets[nSets - 1];
      if (lastSet && (lastSet.d || lastSet.kg || lastSet.r) && !rmArmed) { rmArmed = true; rmB.textContent = 'Tap again: set ' + nSets + ' has data'; return; }
      const sv = exStore(log, name); sv.n = nSets - 1; sv.sets = sv.sets.slice(0, sv.n); await saveLogs(k); renderTrain(compute()); toast('Set ' + nSets + ' removed');
    };
    list.append(h('div', { class: 'exc' }, head, tip, h('div', { class: 'setshead' }, h('span', null, 'Set'), h('span', null, 'kg'), h('span'), h('span', null, unit === 'reps' ? 'Reps' : unit === 'sec' ? 'Sec' : 'Min'), h('span')), rows, h('div', { class: 'row between' }, addB, rmB)));
  }
  const bar = h('i', { style: `width:${totalSets ? Math.round(doneSets / totalSets * 100) : 0}%` });
  card.append(h('div', { class: 'row between', style: 'margin-top:14px' }, h('b', null, 'Today\'s session'), h('span', { class: 'mute small' }, doneSets + ' / ' + totalSets + ' sets · ' + fmtKg(ds.vol))), h('div', { class: 'prog' }, bar), list);
  if (!ds.end && ds.start) card.append(h('button', { class: 'btn go', type: 'button', style: 'margin-top:14px', onclick: () => finishWorkout(k) }, 'Finish workout'));
  renderPRs();
}
async function finishWorkout(k) {
  const log = S.logs[k] || (S.logs[k] = { ex: {} }); if (!log.start && !(S.days[k] && S.days[k].status === 'gym')) log.start = Date.now();
  const before = compute().questsDone; log.end = Date.now(); await saveLogs(k);
  const ds = dayStats(k), prsToday = bests().prLog.filter(p => p.k === k);
  const pn = openSheet('Workout complete', true); onClose = () => render();
  pn.append(h('div', { class: 'win' }, h('div', { class: 'big grad-t', style: 'font-size:clamp(64px,20vw,96px)' }, fmtDur(ds.dur)), h('div', { class: 'mute', style: 'letter-spacing:.18em;font-size:12px;font-weight:700' }, 'IN THE GYM'),
    h('div', { class: 'tiles', style: 'margin-top:22px' }, h('div', { class: 'tile' }, h('b', null, String(ds.sets)), h('span', null, 'Sets')), h('div', { class: 'tile' }, h('b', null, fmtKg(ds.vol)), h('span', null, 'Volume lifted')), h('div', { class: 'tile' }, h('b', null, String(prsToday.length)), h('span', null, 'PRs today')), h('div', { class: 'tile' }, h('b', null, sessionOf(k)), h('span', null, 'Session'))),
    prsToday.length ? h('p', { style: 'margin-top:14px' }, 'New PRs: ' + prsToday.map(p => p.n).join(', ')) : null,
    h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: closeSheet }, 'Done'))));
  confetti(prsToday.length ? 200 : 110); chime('win'); buzz([40, 60, 120]);
  if (compute().questsDone > before) setTimeout(() => toast('Quest complete! Bonus XP added'), 900);
}
function renderPRs() {
  const { b } = bests(); const arr = Object.entries(b).sort((a, c) => c[1].e1 - a[1].e1).slice(0, 12); const el = $('#prList'); el.replaceChildren();
  if (!arr.length) { el.textContent = 'No records yet. Log your sets and your best lifts will show up here.'; return; }
  for (const [n, v] of arr) el.append(h('div', { class: 'row between', style: 'padding:8px 0;border-top:1px solid var(--line);color:var(--ink);gap:10px' }, h('span', null, n), h('span', { style: 'text-align:right;white-space:nowrap' }, h('b', { class: 'pr' }, v.kg + ' kg'), h('span', { class: 'mute' }, ' · 1RM ' + Math.round(v.e1)))));
}
$('#editPlan').onclick = () => {
  const s = compute(); let ses = sessionOf(s.tk); if (ses === 'Rest') ses = 'Push A';
  const pn = openSheet('Edit workout plan'); const ta = h('textarea', { rows: 10, style: 'margin-top:10px;font-size:15px' });
  const fill = () => { ta.value = planFor(ses).map(([n, x]) => n + ' | ' + x).join('\n'); };
  const chips = h('div', { class: 'chips', style: 'margin-top:12px' });
  const paint = () => { chips.replaceChildren(...Object.keys(DEFAULT_PLAN).map(x => h('button', { type: 'button', class: x === ses ? 'on' : '', onclick: () => { ses = x; paint(); fill(); } }, x))); };
  paint(); fill();
  pn.append(chips, h('p', { class: 'small mute', style: 'margin:10px 0 0' }, 'One exercise per line: Name | sets × reps (e.g. Bench Press | 4 × 6–8)'), ta,
    h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: async () => {
      const rows = ta.value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(r => r[0]).map(r => [r[0].slice(0, 60), (r[1] || '').slice(0, 30)]);
      if (!rows.length) { toast('Add at least one exercise.'); return; }
      S.plan = { ...(S.plan || {}), [ses]: rows }; S.planU = Date.now(); await kv.set('plan', S.plan); await kv.set('planU', S.planU); markDirty(); closeSheet(); render(); toast(ses + ' updated');
    } }, 'Save plan'), h('button', { class: 'btn', type: 'button', onclick: async () => { if (S.plan) delete S.plan[ses]; S.planU = Date.now(); await kv.set('plan', S.plan || {}); await kv.set('planU', S.planU); markDirty(); fill(); toast(ses + ' reset to default'); } }, 'Reset this day to default')));
};

/* ---------- plate calculator ---------- */
const PLATES = [[25, '#d7261e', 22, 120], [20, '#1f63c9', 20, 120], [15, '#f0b400', 18, 120], [10, '#23964a', 16, 120], [5, '#e9e7e1', 12, 90], [2.5, '#3a3d42', 10, 74], [1.25, '#c6cbd0', 8, 60]];
function platesFor(total, bar) { let side = (total - bar) / 2; const out = []; if (side < 0) return { out, left: side * 2 }; for (const [w] of PLATES) while (side >= w - 1e-9) { out.push(w); side -= w; } return { out, left: Math.round(side * 2 * 100) / 100 }; }
const plateText = kg => { const { out } = platesFor(kg, 20); return out.length ? out.join(' + ') + ' per side' : 'just the bar'; };
function openPlates(init) {
  const pn = openSheet('Plate calculator'); let bar = S.set.bar || 20;
  const inp = h('input', { type: 'number', inputmode: 'decimal', step: '0.5', min: '0', value: init || '', placeholder: 'Total weight (kg)', style: 'font-size:22px;font-weight:700;text-align:center;margin-top:12px' });
  const bars = h('div', { class: 'chips', style: 'margin-top:10px;justify-content:center' }), fig = h('div', { class: 'platefig' }), txt = h('p', { style: 'text-align:center;font-weight:600;margin:8px 0 0' });
  const draw = () => {
    bars.replaceChildren(...[20, 15, 10, 0].map(b => h('button', { type: 'button', class: b === bar ? 'on' : '', onclick: async () => { bar = b; S.set.bar = b; await saveSet(); draw(); } }, b ? b + ' kg bar' : 'No bar')));
    const total = Number(inp.value) || 0, { out, left } = platesFor(total, bar);
    let g = `<rect x="6" y="74" width="348" height="12" rx="3" fill="#9aa0a6"/><rect x="112" y="62" width="10" height="36" rx="2" fill="#c6cbd0"/><rect x="238" y="62" width="10" height="36" rx="2" fill="#c6cbd0"/>`;
    let xl = 110, xr = 250;
    for (const w of out) { const p = PLATES.find(x => x[0] === w); const [, col, wd, ht] = p; xl -= wd + 2; g += `<rect x="${xl}" y="${80 - ht / 2}" width="${wd}" height="${ht}" rx="4" fill="${col}"/><rect x="${xr}" y="${80 - ht / 2}" width="${wd}" height="${ht}" rx="4" fill="${col}"/>`; xr += wd + 2; }
    fig.innerHTML = `<svg viewBox="0 0 360 160" role="img" aria-label="Barbell loading">${g}</svg>`;
    if (!total) txt.textContent = 'Type the total weight you want on the bar.';
    else if (total < bar) txt.textContent = 'That\'s lighter than the bar (' + bar + ' kg).';
    else txt.textContent = (out.length ? 'Each side: ' + out.join(' + ') + ' kg' : 'Just the bar') + (left > 0 ? ' · ' + left + ' kg can\'t be made with standard plates' : '');
  };
  inp.oninput = draw; pn.append(inp, bars, fig, txt, h('p', { class: 'small mute', style: 'text-align:center' }, 'Plates: 25 red · 20 blue · 15 yellow · 10 green · 5 · 2.5 · 1.25')); draw();
}
$('#platesBtn').onclick = () => openPlates();

/* ---------- rest timer + voice coach ---------- */
let tEnd = 0, tDur = 90, tInt = null, said10 = false;
function updateFab() {
  const f = $('#fab'), on = curView === 'train' || tEnd > Date.now(); f.classList.toggle('on', on); f.classList.toggle('run', tEnd > Date.now());
  $('#fabT').textContent = tEnd > Date.now() ? fmtSec(Math.ceil((tEnd - Date.now()) / 1000)) : 'Rest timer';
}
const fmtSec = x => Math.floor(x / 60) + ':' + pad(x % 60);
function say(t) {
  if (!S.set.voice || !('speechSynthesis' in window)) return;
  try { const u = new SpeechSynthesisUtterance(t), vs = speechSynthesis.getVoices(); u.voice = vs.find(v => /en-IN/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}
function startTimer(sec) { tDur = sec; tEnd = Date.now() + sec * 1000; said10 = sec <= 10; clearInterval(tInt); tInt = setInterval(tTick, 250); tTick(); say('Rest ' + (sec >= 60 && sec % 60 === 0 ? sec / 60 + (sec === 60 ? ' minute' : ' minutes') : sec + ' seconds')); }
function tTick() {
  const left = Math.max(0, Math.ceil((tEnd - Date.now()) / 1000)); updateFab();
  const t = document.getElementById('tT'), arc = document.getElementById('tArc');
  if (t) t.textContent = fmtSec(left); if (arc) arc.setAttribute('stroke-dasharray', `${(left / tDur * 2 * Math.PI * 96).toFixed(1)} 999`);
  if (tEnd && left <= 10 && left > 0 && !said10) { said10 = true; say('10 seconds left'); }
  if (left <= 0 && tEnd) { clearInterval(tInt); tEnd = 0; updateFab(); buzz([250, 120, 250, 120, 400]); chime('timer'); say('Rest over. Next set. Let\'s go!'); toast('Rest over. Next set!'); if (t) t.textContent = 'GO'; }
}
$('#fab').onclick = () => {
  const pn = openSheet('Rest timer');
  pn.append(h('div', { class: 'timer', html: `<svg viewBox="0 0 220 220"><circle cx="110" cy="110" r="96" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="12"/><circle id="tArc" cx="110" cy="110" r="96" fill="none" stroke="url(#rg)" stroke-width="12" stroke-linecap="round" stroke-dasharray="0 999"/></svg><div class="t" id="tT">${fmtSec(tEnd > Date.now() ? Math.ceil((tEnd - Date.now()) / 1000) : (S.set.restSec || 90))}</div>` }),
    h('div', { class: 'chips', style: 'justify-content:center' }, [60, 90, 120, 180].map(x => h('button', { type: 'button', class: x === (S.set.restSec || 90) ? 'on' : '', onclick: async e => { S.set.restSec = x; touchSet(); await saveSet(); e.target.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.target)); startTimer(x); } }, x < 120 ? x + 's' : x / 60 + ' min'))),
    h('p', { class: 'small mute', style: 'text-align:center' }, 'The timer starts by itself when you tick a set. ' + (S.set.voice ? 'Voice coach is on.' : 'Voice coach is off (Me → Settings).')),
    h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', onclick: () => { clearInterval(tInt); tEnd = 0; tTick(); updateFab(); try { speechSynthesis.cancel(); } catch {} } }, 'Stop')));
  tTick();
};

/* ---------- stats ---------- */
function renderStats(s) {
  let el2 = 0, hit = 0; const ms = new Date(s.now.getFullYear(), s.now.getMonth(), 1);
  for (let d = ms; key(d) <= s.tk; d = add(d, 1)) { const k = key(d), e = S.days[k]; if (k < s.start || d.getDay() === 0) continue; if (k === s.tk && !e) continue; if (e && e.status === 'excused') continue; el2++; if (e && e.status === 'gym') hit++; }
  const avg = s.avgMin == null ? '—' : fmtTime(new Date(2026, 0, 1, Math.floor(s.avgMin / 60), Math.round(s.avgMin % 60)).getTime());
  let vol = 0; for (const k in S.logs) vol += dayStats(k).vol;
  const tiles = [[s.total, 'Total sessions'], [s.best, 'Best streak'], [el2 ? Math.round(hit / el2 * 100) + '%' : '—', 'Attendance this month'], [avg, 'Avg check-in time'], [s.avgDur ? fmtDur(s.avgDur) : '—', 'Avg workout time'], [vol >= 10000 ? (vol / 1000).toFixed(1) + ' t' : fmtKg(vol), 'Total volume lifted'], [limit() >= 99 ? '∞' : excLeft(s.tk) + (bonusLeft() ? ' (+' + bonusLeft() + ')' : ''), 'Excuse passes left'], [s.prCount, 'PRs broken']];
  $('#tiles').replaceChildren(...tiles.map(([v, l]) => h('div', { class: 'tile' }, h('b', null, String(v)), h('span', null, l))));
  // recap buttons
  const last = s.tw === 0 ? s.thisMon : add(s.thisMon, -7), yr = s.now.getMonth() === 0 && s.now.getDate() <= 7 ? s.now.getFullYear() - 1 : s.now.getFullYear();
  $('#recapRow').replaceChildren(h('button', { class: 'btn', type: 'button', onclick: () => weeklyRecap(last) }, (s.tw === 0 ? 'This week' : 'Last week') + '\'s recap'), h('button', { class: 'btn', type: 'button', onclick: () => yearInIron(yr) }, yr + ' in Iron'));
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
  renderMuscleMap(s);
  drawBW();
}
const mColor = v => !v ? 'rgba(255,255,255,.08)' : v < 4 ? hexA(TH.c[2], .35) : v < 10 ? hexA(TH.c[1], .65) : v <= 20 ? TH.c[1] : TH.c[0];
function renderMuscleMap(s) {
  const ms = muscleSets(key(s.thisMon), s.tk), f = m => mColor(ms[m] || 0), dim = 'rgba(255,255,255,.05)';
  const E = (cx, cy, rx, ry, m) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${m ? f(m) : dim}"${m ? ` data-m="${m}"` : ''}/>`;
  const front = `<g><circle cx="60" cy="20" r="13" fill="${dim}"/><rect x="54" y="31" width="12" height="9" fill="${dim}"/>
    <path d="M38 44 Q60 38 82 44 L86 120 Q60 132 34 120 Z" fill="${dim}"/>
    ${E(33, 52, 11, 10, 'shoulders')}${E(87, 52, 11, 10, 'shoulders')}${E(48, 62, 13, 10, 'chest')}${E(72, 62, 13, 10, 'chest')}
    ${E(27, 80, 7, 14, 'biceps')}${E(93, 80, 7, 14, 'biceps')}${E(23, 110, 6, 15, 'forearms')}${E(97, 110, 6, 15, 'forearms')}
    <rect x="48" y="74" width="24" height="44" rx="8" fill="${f('abs')}" data-m="abs"/>${E(21, 131, 5, 6)}${E(99, 131, 5, 6)}
    <path d="M38 120 Q60 132 82 120 L80 136 Q60 142 40 136 Z" fill="${dim}"/>
    ${E(49, 162, 11, 27, 'quads')}${E(71, 162, 11, 27, 'quads')}${E(49, 214, 7, 19, 'calves')}${E(71, 214, 7, 19, 'calves')}${E(48, 238, 7, 4)}${E(72, 238, 7, 4)}</g>`;
  const back = `<g transform="translate(130 0)"><circle cx="60" cy="20" r="13" fill="${dim}"/><path d="M46 36 L74 36 L86 52 L34 52 Z" fill="${f('traps')}" data-m="traps"/>
    <path d="M38 50 Q60 46 82 50 L86 120 Q60 132 34 120 Z" fill="${dim}"/>
    ${E(33, 55, 10, 9, 'rear')}${E(87, 55, 10, 9, 'rear')}<path d="M44 58 L58 58 L58 100 L40 90 Z" fill="${f('back')}" data-m="back"/><path d="M76 58 L62 58 L62 100 L80 90 Z" fill="${f('back')}" data-m="back"/>
    ${E(27, 82, 7, 14, 'triceps')}${E(93, 82, 7, 14, 'triceps')}${E(23, 110, 6, 15, 'forearms')}${E(97, 110, 6, 15, 'forearms')}
    <rect x="50" y="100" width="20" height="20" rx="6" fill="${f('lowerback')}" data-m="lowerback"/>${E(21, 131, 5, 6)}${E(99, 131, 5, 6)}
    ${E(50, 134, 11, 10, 'glutes')}${E(70, 134, 11, 10, 'glutes')}${E(49, 170, 10, 23, 'hamstrings')}${E(71, 170, 10, 23, 'hamstrings')}${E(49, 214, 8, 18, 'calves')}${E(71, 214, 8, 18, 'calves')}${E(48, 238, 7, 4)}${E(72, 238, 7, 4)}</g>`;
  const box = $('#muscleMap');
  box.innerHTML = `<svg viewBox="0 0 250 250" role="img" aria-label="Muscles trained this week">${front}${back}<text x="60" y="249" text-anchor="middle" font-size="9" fill="#8e8b85">FRONT</text><text x="190" y="249" text-anchor="middle" font-size="9" fill="#8e8b85">BACK</text></svg>`;
  const list = Object.keys(MUSCLES).map(m => [m, Math.round((ms[m] || 0) * 10) / 10]).sort((a, b) => a[1] - b[1]);
  const weak = list.filter(x => x[1] < 4 && x[0] !== 'forearms' && x[0] !== 'lowerback').map(x => MUSCLES[x[0]]);
  $('#muscleList').replaceChildren(
    h('p', { class: 'small', style: 'margin:8px 0 10px' }, weak.length ? h('span', null, h('b', { style: 'color:var(--gold)' }, 'Needs work this week: '), weak.slice(0, 5).join(', ')) : h('b', { style: 'color:var(--green)' }, 'Every major muscle got work this week.')),
    h('div', { class: 'mgrid' }, ...list.reverse().map(([m, v]) => h('div', null, h('i', { style: `background:${mColor(v)}` }), h('span', null, MUSCLES[m]), h('b', null, String(v))))),
    h('p', { class: 'small mute', style: 'margin:10px 0 0' }, 'Weekly sets per muscle. 10–20 hard sets a week is the sweet spot for growth.'));
  box.onclick = e => { const m = e.target.dataset && e.target.dataset.m; if (m) toast(MUSCLES[m] + ': ' + (Math.round((ms[m] || 0) * 10) / 10) + ' sets this week'); };
}
function drawBW() {
  const svg = $('#bwChart'), W = svg.clientWidth || 320, H = 150, arr = S.bw.slice(-40);
  if (arr.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#8e8b85" font-size="14">${arr.length ? 'Log one more day to see your trend' : 'Log your weight to start a trend line'}</text>`; $('#bwDelta').textContent = arr.length ? arr[0].kg + ' kg' : ''; return; }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = lineChart(arr.map(x => ({ d: x.d, v: x.kg })), W, H);
  const ys = arr.map(x => x.kg), dlt = ys.at(-1) - ys[0]; $('#bwDelta').textContent = ys.at(-1) + ' kg · ' + (dlt >= 0 ? '+' : '') + dlt.toFixed(1) + ' kg';
}
function lineChart(arr, W, H, opt = {}) {
  const ys = arr.map(x => x.v), mn = Math.min(...ys) - .5, mx = Math.max(...ys) + .5, px = i => 14 + i * (W - 28) / Math.max(1, arr.length - 1), py = v => 12 + (1 - (v - mn) / (mx - mn)) * (H - (opt.small ? 24 : 40));
  const pts = arr.map((x, i) => px(i).toFixed(1) + ',' + py(x.v).toFixed(1)).join(' '), id = 'lc' + (++gid);
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TH.c[1]}" stop-opacity=".35"/><stop offset="1" stop-color="${TH.c[1]}" stop-opacity="0"/></linearGradient></defs><polygon points="${px(0)},${H - (opt.small ? 10 : 26)} ${pts} ${px(arr.length - 1)},${H - (opt.small ? 10 : 26)}" fill="url(#${id})"/><polyline points="${pts}" fill="none" stroke="url(#rg)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${px(arr.length - 1)}" cy="${py(ys.at(-1))}" r="4.5" fill="${TH.c[0]}"/>` + (opt.small ? '' : `<text x="14" y="${H - 6}" fill="#8e8b85" font-size="12">${fmtDay(arr[0].d)}</text><text x="${W - 14}" y="${H - 6}" fill="#8e8b85" font-size="12" text-anchor="end">${fmtDay(arr.at(-1).d)}</text>`);
}
$('#bwAdd').onclick = async () => {
  const v = Number($('#bwIn').value); if (!(v > 20 && v < 300)) { toast('Enter your weight in kg'); return; }
  const tk = key(new Date()); S.bw = S.bw.filter(x => x.d !== tk).concat({ d: tk, kg: Math.round(v * 10) / 10, u: Date.now() }).sort((a, b) => a.d < b.d ? -1 : 1);
  await kv.set('bw', S.bw); markDirty(); $('#bwIn').value = ''; toast('Weight logged'); render();
};
// Only redraw charts when the screen WIDTH changes (rotation). The phone keyboard only changes the height,
// and redrawing then would replace the box you're typing in and close the keyboard.
let lastW = innerWidth;
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
let needRender = false;
function safeRender() { if (typing()) { needRender = true; return; } render(); }
document.addEventListener('focusout', () => setTimeout(() => { if (needRender && !typing()) { needRender = false; render(); } }, 250));
addEventListener('resize', () => { if (Math.abs(innerWidth - lastW) < 2) return; lastW = innerWidth; if (typing()) return; if (curView === 'stats') drawBW(); });

/* ---------- trophies ---------- */
function renderTrophies(s) {
  const ws = weekStats(s.thisMon, s.prLog), qs = questsFor(s.thisMon), done = qs.filter(q => q.f(ws) >= q.goal).length;
  $('#quests').replaceChildren(h('div', { class: 'row between' }, h('h3', { style: 'font-size:16px' }, 'This week\'s quests'), h('span', { class: 'pill' }, done + ' / 3 done')),
    ...qs.map(q => { const v = Math.min(q.goal, q.f(ws)), ok = v >= q.goal; return h('div', { class: 'quest' + (ok ? ' ok' : '') }, h('div', { class: 'row between', style: 'gap:10px' }, h('span', null, ok ? '✓ ' : '', q.t), h('b', { class: 'grad-t', style: 'white-space:nowrap' }, '+' + q.xp + ' XP')), h('div', { class: 'xpbar', style: 'height:7px;margin-top:8px' }, h('i', { style: `width:${Math.round(v / q.goal * 100)}%` })), h('div', { class: 'small mute', style: 'margin-top:4px' }, (q.goal >= 1000 ? fmtKg(v) + ' / ' + fmtKg(q.goal) : v + ' / ' + q.goal))); }),
    h('p', { class: 'small mute', style: 'margin:10px 0 0' }, 'New quests every Monday. ' + s.questsDone + ' completed so far. Every 30-day streak also earns a bonus excuse pass (' + bonusLeft() + ' banked).'));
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
  renderGymCard(); renderThemeCard(s); renderSyncCard();
  // settings
  const st = $('#settings'); st.replaceChildren(h('h3', { style: 'font-size:16px;margin-bottom:6px' }, 'Settings'));
  const nameIn = h('input', { type: 'text', value: nm, maxlength: 30 }); nameIn.onchange = async () => { S.set.name = nameIn.value.trim().slice(0, 30) || S.set.name; touchSet(); await saveSet(); render(); };
  const lim = h('select', null, [2, 3, 4, 6, 99].map(v => h('option', { value: v, selected: limit() === v }, v === 99 ? 'Unlimited' : v + ' per month'))); lim.onchange = async () => { S.set.excuseLimit = Number(lim.value); touchSet(); await saveSet(); render(); };
  const rem = h('input', { type: 'time', value: S.set.reminder || '18:00' }); rem.onchange = async () => { S.set.reminder = rem.value; touchSet(); await saveSet(); };
  const tog = (k, lbl, sub) => { const b = h('button', { class: 'tog' + (S.set[k] ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(!!S.set[k]), 'aria-label': lbl }); b.onclick = async () => { S.set[k] = !S.set[k]; if (['strict', 'liveCam', 'voice'].includes(k)) touchSet(); await saveSet(); render(); }; return h('div', { class: 'set' }, h('div', { class: 'row between' }, h('div', null, h('label', null, lbl), h('div', { class: 'small mute' }, sub)), b)); };
  const aiTxt = AI.isLoaded() || S.set.aiReady ? 'Ready on this phone. Works offline.' : 'Not set up yet. One-time download (about 150 MB), Wi-Fi recommended.';
  const aiProg = h('div', { class: 'dl', hidden: true }, h('i')), aiBtn = h('button', { class: 'btn sm', type: 'button' }, S.set.aiReady ? 'Re-check' : 'Set up now');
  aiBtn.onclick = async () => { aiBtn.disabled = true; aiProg.hidden = false; try { await ensureAI((f, t) => { aiProg.firstChild.style.width = Math.round(f * 100) + '%'; aiBtn.textContent = t; }); toast('AI verifier ready'); } catch { toast('Download failed. Check your internet and try again.'); } aiBtn.disabled = false; render(); };
  st.append(
    h('div', { class: 'set' }, h('label', null, 'Your name'), nameIn),
    h('div', { class: 'set' }, h('label', null, 'Excuse passes'), lim),
    h('div', { class: 'set' }, h('label', null, 'Daily gym reminder'), h('div', { class: 'small mute' }, 'Adds a repeating Mon–Sat alarm to your phone\'s calendar.'), h('div', { class: 'row' }, rem, h('button', { class: 'btn sm', type: 'button', style: 'min-height:46px', onclick: icsReminder }, 'Add to calendar'))),
    h('div', { class: 'set' }, h('div', { class: 'row between' }, h('div', null, h('label', null, 'AI photo verifier'), h('div', { class: 'small mute' }, aiTxt)), aiBtn), aiProg),
    tog('strict', 'Strict mode', 'Only AI-verified photos count toward the streak'),
    tog('liveCam', 'Live camera only', 'Gym photos must be taken with the in-app camera. No gallery photos'),
    tog('voice', 'Voice coach', 'The rest timer talks: "10 seconds left… next set!"'),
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
  const out = { app: 'iron-streak', v: 2, exported: new Date().toISOString(), days: S.days, settings: S.set, plan: S.plan, logs: S.logs, bw: S.bw, embs: S.embs, protein: S.protein, rec: S.rec, meas: S.meas, prog: S.prog, photos };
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
      await kv.set('settings', { ...DEF_SET, ...(d.settings || {}), aiReady: S.set.aiReady }); await kv.set('plan', d.plan || {}); await kv.set('logs', d.logs || {}); await kv.set('bw', Array.isArray(d.bw) ? d.bw : []); await kv.set('embs', d.embs || {}); await kv.set('protein', d.protein || {}); await kv.set('rec', d.rec || {}); await kv.set('meas', Array.isArray(d.meas) ? d.meas : []); await kv.set('prog', Array.isArray(d.prog) ? d.prog : []);
      photoURL.clear(); await loadAll(); S.pmeta = {}; for (const [k] of await DB.entries('photos')) if (S.days[k]) S.pmeta[k] = S.days[k].ts; await kv.set('pmeta', S.pmeta); touchSet(); await saveSet(); closeSheet(); render(); toast('Backup restored');
    } }, 'Restore'), h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Cancel')));
};
function confirmReset() {
  const pn = openSheet('Reset everything?'); pn.append(h('p', { class: 'mute' }, 'Deletes every check-in, photo, workout log, weight, protein, sleep and measurement entry, and starts your streak from today. This can\'t be undone. Export a backup first if you might want it. If cloud sync is on, it\'s also wiped from the cloud and your other phone.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn', type: 'button', style: 'color:var(--red);border-color:rgba(255,77,77,.5)', onclick: async () => {
      const now = Date.now(); for (const k of Object.keys(S.days)) S.deleted[k] = now; await kv.set('deleted', S.deleted);
      await DB.clear('days'); await DB.clear('photos'); S.days = {}; S.logs = {}; S.bw = []; S.embs = {}; S.pmeta = {}; S.protein = {}; S.rec = {}; S.meas = []; S.prog = []; photoURL.clear(); for (const k2 of ['protein', 'rec']) await kv.set(k2, {}); for (const k2 of ['meas', 'prog']) await kv.set(k2, []);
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
async function snap() {
  if (S.set.liveCam !== false) {
    const b = await liveCamera({ title: 'Snap your gym', hint: 'Show the gym itself: machines, racks or the gym floor.', fallback: true });
    if (b === 'fallback') { cam.value = ''; cam.click(); return; }
    if (b) checkIn(new File([b], 'live.jpg', { type: 'image/jpeg', lastModified: Date.now() }), true);
    return;
  }
  cam.value = ''; cam.click();
}
cam.onchange = () => { const f = cam.files && cam.files[0]; if (f) checkIn(f); };
async function saveDay(k, entry, photoBlob) {
  S.days[k] = entry; await DB.put('days', k, entry);
  if (photoBlob) { await DB.put('photos', k, photoBlob); S.pmeta[k] = entry.ts; await kv.set('pmeta', S.pmeta); const old = photoURL.get(k); if (old) URL.revokeObjectURL(old); photoURL.set(k, URL.createObjectURL(photoBlob)); }
  markDirty();
}
async function checkIn(f, live) {
  const s = compute(), pn = openSheet(s.tw === 0 ? 'Bonus session check-in' : sessionOf(s.tk) + ' check-in', true);
  const url = URL.createObjectURL(f), shot = h('div', { class: 'shot scan' }, h('img', { src: url, alt: 'Your gym photo' }));
  const step = t => h('li', null, h('i'), t), st0 = step('You\'re at your gym'), st1 = step(live ? 'Live photo from the camera' : 'Photo taken today'), st2 = step('Scanning for a real gym'), st3 = step('Checking it\'s not a repeat photo');
  const lockOn = S.set.lock && S.set.gym;
  const res = h('div'); pn.append(shot, h('ul', { class: 'steps' }, lockOn ? st0 : null, st1, st2, st3), res);
  const set = (li, c, m) => { li.className = c; li.firstChild.textContent = c === 'ok' ? '✓' : c === 'bad' ? '!' : ''; if (m) li.lastChild.textContent = m; };
  const fail = msg => { shot.classList.remove('scan'); buzz([60, 60, 60]); res.replaceChildren(h('div', { class: 'res bad' }, msg), h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: snap }, h('span', { html: ICO.cam }), 'Retake photo'), h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Close'))); };
  if (lockOn) {
    set(st0, 'run');
    try { const g = await atGym(); if (!g.ok) { set(st0, 'bad', fmtDist(g.d) + ' from your gym'); fail('You\'re ' + fmtDist(g.d) + ' away from your gym. Check-ins only work inside it (within 150 m).'); return; } set(st0, 'ok', 'At your gym (' + fmtDist(g.d) + ')'); }
    catch (e) { set(st0, 'bad', 'Location unavailable'); fail(posErr(e)); return; }
  }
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
    const L = S.logs[s.tk] || (S.logs[s.tk] = { ex: {} }); if (!L.start) { L.start = entry.ts; await saveLogs(s.tk); }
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
  if (a.bonusPass > b.bonusPass) wrap.append(h('div', { class: 'unlock' }, h('div', { html: medal(['#bfe9ff', '#2f6bff'], '+1', { ribbon: false }) }), h('div', null, h('div', { class: 'small mute' }, 'Reward for a 30-day streak'), h('b', null, 'Bonus excuse pass earned'))));
  for (const t of THEMES) if (t.need > b.best && t.need <= a.best) wrap.append(h('div', { class: 'unlock' }, h('div', { html: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="${t.c[1]}"/><circle cx="32" cy="32" r="24" fill="url(#rg)" opacity=".0"/></svg>` }), h('div', null, h('div', { class: 'small mute' }, 'New app theme unlocked'), h('b', null, t.n + ' (Me → App theme)'))));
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
    const lf = excLeft(sel); info.textContent = passText(sel); goBtn.disabled = lf <= 0;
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
  const lg = S.logs[k] && S.logs[k].ex; if (lg) { const done = Object.entries(lg).map(([n, v]) => [n, exSets(v).filter(x => x.kg > 0 || x.r > 0)]).filter(([, ss]) => ss.length); const ds = dayStats(k); if (done.length) pn.append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', null, 'Workout'), h('span', { class: 'small mute' }, (ds.dur ? fmtDur(ds.dur) + ' · ' : '') + fmtKg(ds.vol))), ...done.map(([n, ss]) => h('div', { class: 'row between small', style: 'padding:6px 0;border-top:1px solid var(--line);gap:10px' }, h('span', null, n), h('span', { class: 'mute', style: 'text-align:right' }, ss.map(x => x.kg + (x.r ? '×' + x.r : '')).join(', ')))))); }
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
  const rg = g.createRadialGradient(W / 2, 760, 50, W / 2, 760, 600); rg.addColorStop(0, hexA(TH.c[1], .45)); rg.addColorStop(1, hexA(TH.c[1], 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  const eg = g.createLinearGradient(200, 400, 880, 1100); eg.addColorStop(0, TH.c[0]); eg.addColorStop(.5, TH.c[1]); eg.addColorStop(1, TH.c[2]);
  g.textAlign = 'center'; g.fillStyle = '#f6f4f0'; g.font = '700 44px Inter, sans-serif'; g.fillText('IRON STREAK', W / 2, 200);
  g.font = '800 64px Unbounded, sans-serif'; g.fillText((S.set.name || 'Champ').toUpperCase(), W / 2, 290);
  g.lineWidth = 34; g.strokeStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.arc(W / 2, 780, 330, 0, Math.PI * 2); g.stroke();
  const frac = s.nextRank ? (s.cur - s.rank.n) / (s.nextRank.n - s.rank.n) : 1; g.strokeStyle = eg; g.lineCap = 'round'; g.shadowColor = hexA(TH.c[1], .8); g.shadowBlur = 40; g.beginPath(); g.arc(W / 2, 780, 330, -Math.PI / 2, -Math.PI / 2 + Math.max(.02, frac) * Math.PI * 2); g.stroke(); g.shadowBlur = 0;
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

/* ---------- live camera (no gallery) ---------- */
function liveCamera(opts = {}) {
  return new Promise(resolve => {
    let facing = opts.facing || 'environment', stream = null, done = false;
    const pn = openSheet(opts.title || 'Camera', true);
    const video = h('video', { class: 'camv', autoplay: true, playsinline: true }); video.muted = true;
    const msg = h('p', { class: 'small mute', style: 'text-align:center;min-height:1.4em' }, opts.hint || '');
    const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
    onClose = () => { if (!done) { done = true; stop(); resolve(null); } };
    const finish = b => { if (done) return; done = true; stop(); onClose = null; closeSheet(); resolve(b); };
    const fb = h('button', { class: 'btn sm', type: 'button', hidden: true }, 'Use camera app'); fb.onclick = () => finish('fallback');
    const startCam = async () => {
      stop();
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }); video.srcObject = stream; await video.play().catch(() => {}); msg.textContent = opts.hint || ''; }
      catch (e) { msg.textContent = e && e.name === 'NotAllowedError' ? 'Camera permission is blocked. Allow camera access for Iron Streak in your browser or phone settings.' : 'Couldn\'t start the camera. Try again.'; fb.hidden = !opts.fallback; }
    };
    const shutter = h('button', { class: 'shutter', type: 'button', 'aria-label': 'Take photo' });
    shutter.onclick = () => { if (!video.videoWidth) return; const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; const g = c.getContext('2d'); if (facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); } g.drawImage(video, 0, 0); buzz(20); c.toBlob(b => finish(b), 'image/jpeg', .9); };
    const flip = h('button', { class: 'btn sm', type: 'button' }, 'Flip'); flip.onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; video.classList.toggle('mirror', facing === 'user'); startCam(); };
    video.classList.toggle('mirror', facing === 'user');
    pn.append(h('div', { class: 'camwrap' }, video), msg, h('div', { class: 'camctl' }, flip, shutter, h('div', { style: 'flex:1;display:flex;justify-content:flex-end' }, fb)));
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'This browser can\'t open a live camera.'; fb.hidden = !opts.fallback; return; }
    startCam();
  });
}

/* ---------- gym location lock ---------- */
const getPos = () => new Promise((res, rej) => { if (!navigator.geolocation) { rej({ code: 0 }); return; } navigator.geolocation.getCurrentPosition(p => res(p.coords), rej, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });
const distM = (a, b) => { const R = 6371e3, t = x => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLo = t(b.lng - a.lng), q = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(q)); };
const fmtDist = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
const posErr = e => e && e.code === 1 ? 'Location permission is blocked. Allow location for Iron Streak in your browser or phone settings.' : e && e.code === 3 ? 'Couldn\'t get a GPS fix in time. Move near a window or the entrance and try again.' : 'Location isn\'t available right now. Turn on GPS and try again.';
async function atGym() { const c = await getPos(), d = distM(S.set.gym, { lat: c.latitude, lng: c.longitude }); return { d, acc: c.accuracy || 0, ok: d - Math.min(c.accuracy || 0, 100) <= 150 }; }
function renderGymCard() {
  const c = $('#gymCard'), g = S.set.gym, msg = h('p', { class: 'small', style: 'margin:8px 0 0;min-height:1.2em' });
  c.replaceChildren(h('div', { class: 'row between' }, h('h3', { style: 'font-size:16px' }, 'Gym location lock'), h('span', { class: 'pill', style: S.set.lock && g ? 'color:var(--green)' : '' }, S.set.lock && g ? 'On' : 'Off')));
  c.append(h('p', { class: 'small mute', style: 'margin:6px 0 0' }, g ? 'Your gym was saved on ' + fmtDay(key(new Date(g.at))) + '. With the lock on, check-ins only work within 150 m of it.' : 'Stand inside your gym and save its location. After that, check-ins only work when you\'re actually there.'));
  const canMove = !g || !S.set.lock || Date.now() - g.at < 864e5 || Date.now() - g.at > 30 * 864e5;
  const save = h('button', { class: 'btn sm' + (g ? '' : ' go'), type: 'button', disabled: !canMove }, g ? 'Move my gym here' : 'Save my gym location');
  save.onclick = async () => {
    save.disabled = true; msg.style.color = 'var(--mute)'; msg.textContent = 'Getting your location…';
    try {
      const p = await getPos();
      if ((p.accuracy || 999) > 150) { msg.style.color = 'var(--red)'; msg.textContent = 'GPS is weak right now (±' + Math.round(p.accuracy) + ' m). Move near a window or the entrance and try again.'; save.disabled = false; return; }
      S.set.gym = { lat: p.latitude, lng: p.longitude, acc: Math.round(p.accuracy), at: Date.now() }; S.set.lock = true; touchSet(); await saveSet(); toast('Gym saved. Location lock is on.'); render();
    } catch (e) { msg.style.color = 'var(--red)'; msg.textContent = posErr(e); save.disabled = false; }
  };
  const row = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;margin-top:10px' }, save);
  if (g) {
    row.append(h('button', { class: 'btn sm', type: 'button', onclick: async () => { msg.style.color = 'var(--mute)'; msg.textContent = 'Checking…'; try { const r = await atGym(); msg.style.color = r.ok ? 'var(--green)' : 'var(--red)'; msg.textContent = r.ok ? 'You\'re at your gym (' + fmtDist(r.d) + ' away).' : 'You\'re ' + fmtDist(r.d) + ' from your gym.'; } catch (e) { msg.style.color = 'var(--red)'; msg.textContent = posErr(e); } } }, 'Am I at the gym?'));
    let armed = false; const tg = h('button', { class: 'btn sm', type: 'button', style: S.set.lock ? 'color:var(--red)' : '' }, S.set.lock ? 'Turn lock off' : 'Turn lock on');
    tg.onclick = async () => { if (S.set.lock && !armed) { armed = true; tg.textContent = 'Tap again: this makes cheating possible'; return; } S.set.lock = !S.set.lock; touchSet(); await saveSet(); render(); toast(S.set.lock ? 'Location lock is on' : 'Location lock is off'); };
    row.append(tg);
  }
  c.append(row, msg);
  if (!canMove) c.append(h('p', { class: 'small mute', style: 'margin:4px 0 0' }, 'To keep it honest, you can move your gym once every 30 days. Next change: ' + fmtDay(key(new Date(g.at + 30 * 864e5))) + '.'));
}

/* ---------- themes ---------- */
function renderThemeCard(s) {
  const c = $('#themeCard'); c.replaceChildren(h('h3', { style: 'font-size:16px' }, 'App theme'), h('p', { class: 'small mute', style: 'margin:4px 0 0' }, 'Reach a rank to unlock its theme. Unlocks are based on your best streak, so you keep them.'));
  c.append(h('div', { class: 'swatches' }, ...THEMES.map(t => { const ok = s.best >= t.need, on = TH.id === t.id; return h('button', { type: 'button', class: on ? 'on' : '', disabled: !ok, onclick: async () => { S.set.theme = t.id; touchSet(); await saveSet(); applyTheme(s.best); render(); toast(t.n + ' theme on'); } }, h('i', { style: `background:linear-gradient(135deg,${t.c[0]},${t.c[1]} 50%,${t.c[2]})` }), t.n, h('small', null, ok ? (on ? 'In use' : 'Unlocked') : t.need + ' days')); })));
}

/* ---------- body tab ---------- */
const FOODS = [['Whey scoop', 24], ['2 eggs', 12], ['Chicken 100 g', 31], ['Paneer 100 g', 18], ['Soya chunks 50 g', 26], ['Dal bowl', 9], ['Milk glass', 8], ['Curd bowl', 6], ['Peanut butter 2 tbsp', 8]];
let editFoods = false;
const myFoods = () => Array.isArray(S.set.foods) ? S.set.foods.filter(f => Array.isArray(f) && typeof f[0] === 'string' && Number(f[1]) > 0) : FOODS;
const saveFoods = async list => { S.set.foods = list; touchSet(); await saveSet(); };
const SORE = ['None', 'Light', 'Moderate', 'Sore', 'Very sore'];
let editRec = false;
const ringSvg = (frac, col) => { const C = 2 * Math.PI * 46; return `<svg viewBox="0 0 110 110"><circle cx="55" cy="55" r="46" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="10"/><circle cx="55" cy="55" r="46" fill="none" stroke="${col || 'url(#rg)'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(Math.max(0, Math.min(1, frac)) * C).toFixed(1)} 999" transform="rotate(-90 55 55)"/></svg>`; };
function renderBody(s) {
  const tk = s.tk;
  // recovery
  const rc = $('#recCard'), r = S.rec[tk], sc = recScore(r), rl = recLabel(sc); rc.replaceChildren(h('div', { class: 'row between' }, h('h3', { style: 'font-size:16px' }, 'Sleep & recovery'), r && !editRec ? h('button', { class: 'linkb', type: 'button', onclick: () => { editRec = true; renderBody(compute()); } }, 'Edit') : null));
  if (r && !editRec) {
    const rb = h('div', { class: 'ringbox', style: 'margin-top:10px' }, h('div', { style: 'position:relative;flex:none' }, h('div', { html: ringSvg(sc / 100, rl.c) }), h('b', { style: 'position:absolute;inset:0;display:grid;place-items:center;font-family:var(--disp);font-size:28px' }, String(sc))), h('div', null, h('b', { style: `color:${rl.c};font-size:18px` }, rl.t), h('p', { class: 'small', style: 'margin:4px 0 0' }, rl.d), h('p', { class: 'small mute', style: 'margin:6px 0 0' }, 'Slept ' + r.h + ' h · soreness: ' + SORE[r.s - 1])));
    const w7 = h('div', { class: 'wk7' }); for (let i = 6; i >= 0; i--) { const k = key(add(s.now, -i)), v = recScore(S.rec[k]); w7.append(h('div', null, h('i', { class: v == null ? 'off' : '', style: `height:${v == null ? 4 : Math.max(6, v)}%` }), DN[parse(k).getDay()][0])); }
    rc.append(rb, w7);
  } else {
    let hrs = (r && r.h) || 7, sore = (r && r.s) || 2;
    const hv = h('b', null, hrs + ' h'), chips = h('div', { class: 'chips', style: 'justify-content:center;margin-top:10px' });
    const paint = () => { hv.textContent = hrs + ' h'; chips.replaceChildren(...SORE.map((t, i) => h('button', { type: 'button', class: sore === i + 1 ? 'on' : '', onclick: () => { sore = i + 1; paint(); } }, t))); };
    rc.append(h('p', { class: 'small mute', style: 'margin:6px 0 10px' }, 'How did you sleep last night, and how sore are you?'),
      h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'Less sleep', onclick: () => { hrs = Math.max(2, hrs - .5); paint(); } }, '−'), hv, h('button', { type: 'button', 'aria-label': 'More sleep', onclick: () => { hrs = Math.min(12, hrs + .5); paint(); } }, '+')),
      chips, h('button', { class: 'btn go', type: 'button', style: 'margin-top:12px', onclick: async () => { S.rec[tk] = { h: hrs, s: sore, u: Date.now() }; editRec = false; await kv.set('rec', S.rec); markDirty(); render(); toast('Recovery score: ' + recScore(S.rec[tk])); } }, 'Get my recovery score'));
    paint();
  }
  // protein
  const pc = $('#protCard'), goal = proteinGoal(), p = S.protein[tk] || { g: 0, items: [] }, pg = Math.round(Number(p.g) || 0);
  const addP = async (n, g) => { const cur = S.protein[tk] || { g: 0, items: [] }; cur.items = (cur.items || []).concat({ n: String(n).slice(0, 40), g: Number(g), t: Date.now() }); cur.g = cur.items.reduce((a, b) => a + (Number(b.g) || 0), 0); cur.u = Date.now(); S.protein[tk] = cur; await kv.set('protein', S.protein); markDirty(); buzz(10); const was = pg < goal; render(); if (was && cur.g >= goal) { toast('Protein goal hit! ' + Math.round(cur.g) + ' g'); confetti(70); } };
  const nameIn = h('input', { type: 'text', maxlength: 30, placeholder: 'Food, e.g. Oats 50 g', autocomplete: 'off', enterkeyhint: 'next', 'aria-label': 'Food name' });
  const gIn = h('input', { type: 'number', inputmode: 'decimal', step: '0.5', min: '0.5', max: '200', placeholder: 'Protein g', enterkeyhint: 'done', 'aria-label': 'Protein in grams', style: 'max-width:130px' });
  const keep = h('input', { type: 'checkbox', id: 'keepFood', checked: true }), ferr = h('p', { class: 'small', style: 'color:var(--red);margin:6px 0 0;min-height:1.2em' });
  const addCustom = async () => {
    const n = nameIn.value.trim().slice(0, 30), g = Math.round(Number(gIn.value) * 2) / 2;
    if (!(g > 0 && g <= 200)) { ferr.textContent = 'Enter the protein in grams, e.g. 12.'; gIn.focus(); return; }
    if (keep.checked && n) await saveFoods(myFoods().filter(f => f[0].toLowerCase() !== n.toLowerCase()).concat([[n, g]]));
    await addP(n || 'Other', g); toast('Added ' + (n || 'Other') + ' · ' + g + ' g');
  };
  nameIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); gIn.focus(); } };
  gIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } };
  const foods = myFoods();
  const chips = h('div', { class: 'foods' + (editFoods ? ' editing' : '') }, ...foods.map(([n, g], i) => h('button', { type: 'button', 'aria-label': (editFoods ? 'Remove ' : 'Add ') + n, onclick: async () => { if (editFoods) { const l = foods.slice(); l.splice(i, 1); await saveFoods(l); render(); toast(n + ' removed from quick add'); } else addP(n, g); } }, editFoods ? h('span', { class: 'rmx' }, '× ') : null, n + ' ', h('b', null, '+' + g))));
  if (!foods.length) chips.append(h('span', { class: 'small mute' }, 'No quick-add foods. Add your own below.'));
  pc.replaceChildren(h('h3', { style: 'font-size:16px' }, 'Protein today'),
    h('div', { class: 'ringbox', style: 'margin-top:10px' }, h('div', { style: 'position:relative;flex:none' }, h('div', { html: ringSvg(pg / goal) }), h('div', { style: 'position:absolute;inset:0;display:grid;place-items:center;text-align:center;line-height:1.1' }, h('div', null, h('b', { style: 'font-family:var(--disp);font-size:24px;display:block' }, String(pg)), h('span', { class: 'small mute' }, 'of ' + goal + ' g')))),
      h('div', null, h('b', null, pg >= goal ? 'Goal hit. Growth mode on.' : (goal - pg) + ' g to go'), h('p', { class: 'small mute', style: 'margin:4px 0 0' }, S.set.pGoal > 0 ? 'Your custom goal.' : 'Goal = 1.8 g per kg of body weight' + (S.bw.length ? ' (' + S.bw.at(-1).kg + ' kg).' : '. Log your weight in Stats for a personal goal.')), h('button', { class: 'linkb', type: 'button', onclick: () => prompt2('Daily protein goal (g)', S.set.pGoal || goal) }, 'Change goal'))),
    h('div', { class: 'row between', style: 'margin-top:14px' }, h('b', { class: 'small' }, editFoods ? 'Tap a food to remove it' : 'Quick add'), h('div', { class: 'row', style: 'gap:14px' }, editFoods && Array.isArray(S.set.foods) ? h('button', { class: 'linkb', type: 'button', onclick: async () => { S.set.foods = null; touchSet(); await saveSet(); render(); toast('Default foods restored'); } }, 'Restore defaults') : null, h('button', { class: 'linkb', type: 'button', onclick: () => { editFoods = !editFoods; render(); } }, editFoods ? 'Done' : 'Edit list'))),
    chips,
    h('div', { class: 'addfood' }, h('b', { class: 'small' }, 'Add your own food'), h('div', { class: 'row', style: 'margin-top:8px;gap:8px' }, nameIn, gIn),
      h('label', { class: 'small mute chkl', for: 'keepFood' }, keep, 'Save it as a quick-add button'), h('button', { class: 'btn go', type: 'button', style: 'margin-top:10px;min-height:48px', onclick: addCustom }, 'Add to today'), ferr));
  const its = (p.items || []).filter(x => x && typeof x === 'object');
  if (its.length) pc.append(h('div', { class: 'items' }, ...its.map((it, i) => h('div', null, h('span', null, String(it.n || 'Food')), h('span', null, h('b', null, (Number(it.g) || 0) + ' g'), h('button', { type: 'button', 'aria-label': 'Remove ' + String(it.n || 'food') + ' from today', onclick: async () => { const cur = S.protein[tk]; cur.items.splice(i, 1); cur.g = cur.items.reduce((a, b) => a + (Number(b.g) || 0), 0); cur.u = Date.now(); await kv.set('protein', S.protein); markDirty(); render(); } }, '×'))))));
  const w7 = h('div', { class: 'wk7' }); for (let i = 6; i >= 0; i--) { const k = key(add(s.now, -i)), v = S.protein[k] ? Number(S.protein[k].g) || 0 : 0; w7.append(h('div', null, h('i', { class: v ? '' : 'off', style: `height:${v ? Math.max(6, Math.min(100, v / goal * 100)) : 4}%` }), DN[parse(k).getDay()][0])); }
  pc.append(w7);
  // progress photos
  const gc = $('#progCard'), list = S.prog.slice().sort((a, b) => a.d < b.d ? -1 : 1), ym = tk.slice(0, 7), hasMonth = list.some(x => x.d.startsWith(ym));
  gc.replaceChildren(h('div', { class: 'row between' }, h('h3', { style: 'font-size:16px' }, 'Progress photos'), list.length >= 2 ? h('button', { class: 'linkb', type: 'button', onclick: openCompare }, 'Before / after') : null),
    h('p', { class: 'small', style: `margin:6px 0 0;color:${hasMonth ? 'var(--mute)' : 'var(--gold)'}` }, hasMonth ? 'This month\'s photo is done. Next one in ' + MON[(s.now.getMonth() + 1) % 12] + '.' : 'Time for ' + MON[s.now.getMonth()] + '\'s progress photo. Same spot, same light, every month.'),
    h('button', { class: 'btn' + (hasMonth ? '' : ' go'), type: 'button', style: 'margin-top:10px', onclick: takeProgress }, h('span', { html: ICO.cam }), 'Take progress photo'),
    h('p', { class: 'small mute', style: 'margin:8px 0 0' }, 'Private: these photos stay on this phone and are never synced.'));
  if (list.length) { const gal = h('div', { class: 'pgal' }); for (const it of list.slice().reverse()) { const b = h('button', { type: 'button', onclick: () => openProgress(it), 'aria-label': fmtDay(it.d) }, h('span', null, MON[parse(it.d).getMonth()].slice(0, 3) + ' ' + parse(it.d).getFullYear())); photoSrc(it.k).then(u => { if (u) b.style.backgroundImage = `url("${u}")`; }); gal.append(b); } gc.append(gal); }
  // measurements
  const mc = $('#measCard'), last = S.meas.at(-1) || {}, F = [['arms', 'Arms'], ['chest', 'Chest'], ['waist', 'Waist'], ['shoulders', 'Shoulders']];
  const ins = F.map(([f, l]) => [f, h('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '10', max: '250', placeholder: last[f] ? String(last[f]) : 'cm', 'aria-label': l + ' in cm' })]);
  mc.replaceChildren(h('h3', { style: 'font-size:16px' }, 'Body measurements'), h('p', { class: 'small mute', style: 'margin:4px 0 0' }, 'Measure every 2–4 weeks, in cm, same time of day.'),
    h('div', { class: 'meas' }, ...F.map(([f, l], i) => h('div', null, h('label', null, l), ins[i][1]))),
    h('button', { class: 'btn sm', type: 'button', style: 'margin-top:10px', onclick: async () => {
      const e = { d: tk, u: Date.now() }; let any = false; for (const [f, el] of ins) { const v = Number(el.value); if (v > 10 && v < 250) { e[f] = Math.round(v * 10) / 10; any = true; } else if (last[f] && S.meas.length && S.meas.at(-1).d === tk) e[f] = last[f]; }
      if (!any) { toast('Enter at least one measurement'); return; }
      S.meas = S.meas.filter(x => x.d !== tk).concat(e).sort((a, b) => a.d < b.d ? -1 : 1); await kv.set('meas', S.meas); markDirty(); toast('Measurements saved'); render();
    } }, 'Save today\'s measurements'));
  const charts = h('div', { class: 'mchart' });
  for (const [f, l] of F) {
    const arr = S.meas.filter(x => x[f] > 0).map(x => ({ d: x.d, v: x[f] })); if (!arr.length) continue;
    const dlt = arr.at(-1).v - arr[0].v, box = h('div', null, h('div', { class: 'row between' }, h('span', { class: 'small mute' }, l), h('span', { class: 'small', style: `color:${f === 'waist' ? (dlt <= 0 ? 'var(--green)' : 'var(--gold)') : (dlt >= 0 ? 'var(--green)' : 'var(--gold)')}` }, (dlt >= 0 ? '+' : '') + dlt.toFixed(1))), h('b', null, arr.at(-1).v + ' cm'));
    if (arr.length >= 2) { const sv = h('svg:svg', { viewBox: '0 0 150 56', preserveAspectRatio: 'none' }); sv.innerHTML = lineChart(arr, 150, 56, { small: true }); box.append(sv); }
    charts.append(box);
  }
  if (charts.children.length) mc.append(charts);
}
function prompt2(label, val) {
  const pn = openSheet(label), inp = h('input', { type: 'number', inputmode: 'numeric', min: '40', max: '400', value: val, style: 'margin-top:12px;font-size:20px;text-align:center' });
  pn.append(inp, h('div', { class: 'acts' }, h('button', { class: 'btn go', type: 'button', onclick: async () => { const v = Number(inp.value); if (!(v >= 40 && v <= 400)) { toast('Enter a goal between 40 and 400 g'); return; } S.set.pGoal = Math.round(v); touchSet(); await saveSet(); closeSheet(); render(); } }, 'Save goal'), h('button', { class: 'btn', type: 'button', onclick: async () => { S.set.pGoal = 0; touchSet(); await saveSet(); closeSheet(); render(); } }, 'Use automatic goal')));
}
async function takeProgress() {
  const b = await liveCamera({ title: 'Progress photo', facing: 'user', hint: 'Same pose, same spot, good light. Flip for a mirror shot.' });
  if (!b || b === 'fallback') return;
  let th; try { th = await toBlob(scale(await loadImg(b), 1200), .85); } catch { toast('Couldn\'t save that photo'); return; }
  const d = key(new Date()), k = 'pp-' + d; await DB.put('photos', k, th); const old = photoURL.get(k); if (old) URL.revokeObjectURL(old); photoURL.delete(k);
  S.prog = S.prog.filter(x => x.d !== d).concat({ k, d }); await kv.set('prog', S.prog); toast('Progress photo saved'); confetti(50); render();
}
function openProgress(it) {
  const pn = openSheet(fmtDay(it.d)), im = h('img', { alt: 'Progress photo' }); photoSrc(it.k).then(u => { if (u) im.src = u; });
  let armed = false; const rm = h('button', { class: 'btn', type: 'button', style: 'margin-top:14px;color:var(--red)' }, 'Delete photo');
  rm.onclick = async () => { if (!armed) { armed = true; rm.textContent = 'Tap again to delete'; return; } await DB.del('photos', it.k); photoURL.delete(it.k); S.prog = S.prog.filter(x => x.k !== it.k); await kv.set('prog', S.prog); closeSheet(); render(); };
  pn.append(h('div', { class: 'shot', style: 'aspect-ratio:3/4' }, im), rm);
}
function openCompare() {
  const list = S.prog.slice().sort((a, b) => a.d < b.d ? -1 : 1); let A = list[0], B = list.at(-1);
  const pn = openSheet('Before / after', true), imA = h('img', { alt: 'Before' }), imB = h('img', { alt: 'After' }), clip = h('div', { class: 'before' }, imA), line = h('div', { class: 'line' });
  const lbA = h('span', { class: 'lb', style: 'left:10px' }), lbB = h('span', { class: 'lb', style: 'right:10px' });
  const stage = h('div', { class: 'cmp' }, imB, clip, line, lbA, lbB), rng = h('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Slide between before and after' });
  const setPos = v => { clip.style.clipPath = `inset(0 ${100 - v}% 0 0)`; line.style.left = v + '%'; };
  const load = () => { photoSrc(A.k).then(u => { if (u) imA.src = u; }); photoSrc(B.k).then(u => { if (u) imB.src = u; }); lbA.textContent = 'Before · ' + fmtDay(A.d); lbB.textContent = 'After · ' + fmtDay(B.d); };
  const sel = (cur, on) => { const s2 = h('select', null, list.map(x => h('option', { value: x.k, selected: x.k === cur.k }, fmtDay(x.d)))); s2.onchange = () => on(list.find(x => x.k === s2.value)); return s2; };
  rng.oninput = () => setPos(Number(rng.value)); setPos(50); load();
  pn.append(stage, rng, h('div', { class: 'meas' }, h('div', null, h('label', null, 'Before'), sel(A, v => { A = v; load(); })), h('div', null, h('label', null, 'After'), sel(B, v => { B = v; load(); }))));
}

/* ---------- stories: weekly recap + year in iron ---------- */
function story(slides, shareFn) {
  const pn = openSheet('', true); let i = 0;
  const bars = h('div', { class: 'sbars' }, slides.map(() => h('i'))), stage = h('div', { class: 'stage' });
  const prev = h('button', { class: 'btn sm', type: 'button' }, '‹ Back'), next = h('button', { class: 'btn sm go', type: 'button' }, 'Next ›'), share = h('button', { class: 'btn sm', type: 'button' }, 'Share');
  const show = () => { stage.replaceChildren(slides[i]()); [...bars.children].forEach((b, j) => b.classList.toggle('on', j <= i)); prev.disabled = i === 0; next.textContent = i === slides.length - 1 ? 'Done' : 'Next ›'; if (i === slides.length - 1) confetti(90); };
  prev.onclick = () => { if (i > 0) { i--; show(); } }; next.onclick = () => { if (i < slides.length - 1) { i++; show(); } else closeSheet(); };
  stage.onclick = e => { const x = e.clientX - stage.getBoundingClientRect().left; if (x < stage.clientWidth * .3) prev.onclick(); else if (i < slides.length - 1) next.onclick(); };
  share.onclick = shareFn;
  pn.append(bars, stage, h('div', { class: 'row between', style: 'margin-top:12px;gap:8px' }, prev, share, next)); show();
}
const slide = (kick, big, sub, extra) => () => h('div', { class: 'slide' }, h('div', { class: 'kick' }, kick), h('div', { class: 'sbig grad-t' }, String(big)), h('p', { class: 'ssub' }, sub || ''), extra || null);
const tons = v => v >= 1000 ? (v / 1000).toFixed(1) + ' t' : Math.round(v) + ' kg';
async function shareStats(title, sub, rows, fname) {
  try { await Promise.all([document.fonts.load('800 120px Unbounded'), document.fonts.load('700 40px Inter')]); } catch {}
  const W = 1080, H = 1920, c = h('canvas', { width: W, height: H }), g = c.getContext('2d');
  g.fillStyle = '#070708'; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(W / 2, 520, 40, W / 2, 520, 760); rg.addColorStop(0, hexA(TH.c[1], .42)); rg.addColorStop(1, hexA(TH.c[1], 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  const eg = g.createLinearGradient(160, 300, 920, 800); eg.addColorStop(0, TH.c[0]); eg.addColorStop(.5, TH.c[1]); eg.addColorStop(1, TH.c[2]);
  g.textAlign = 'center'; g.fillStyle = '#f6f4f0'; g.font = '700 42px Inter, sans-serif'; g.fillText('IRON STREAK · ' + (S.set.name || 'Champ').toUpperCase(), W / 2, 190);
  g.fillStyle = eg; g.font = '800 96px Unbounded, sans-serif'; g.fillText(title, W / 2, 420);
  g.fillStyle = '#c9c6bf'; g.font = '600 40px Inter, sans-serif'; g.fillText(sub, W / 2, 500);
  rows.slice(0, 8).forEach(([v, l], i) => { const x = i % 2 ? W * .73 : W * .27, y = 760 + Math.floor(i / 2) * 250; g.fillStyle = '#f6f4f0'; g.font = `800 ${String(v).length > 7 ? 60 : 78}px Unbounded, sans-serif`; g.fillText(String(v), x, y); g.fillStyle = '#8e8b85'; g.font = '700 32px Inter, sans-serif'; g.fillText(String(l).toUpperCase(), x, y + 56); });
  g.fillStyle = '#5d5b57'; g.font = '600 28px Inter, sans-serif'; g.fillText('IRON STREAK · BY NAMAN GAJJAR', W / 2, 1850);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')), file = new File([blob], fname, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  download(blob, fname);
}
function weeklyRecap(mon) {
  const s = compute(), ws = weekStats(mon, s.prLog), fromK = key(mon), toK = key(add(mon, 6)), endK = toK < s.tk ? toK : s.tk;
  const st0 = curAt[key(add(mon, -1))] ?? 0, st1 = curAt[endK] ?? s.cur, ms = muscleSets(fromK, toK), top = Object.entries(ms).sort((a, b) => b[1] - a[1])[0];
  const grade = ws.gymDays >= 6 ? 'Perfect week' : ws.gymDays >= 4 ? 'Solid week' : ws.gymDays >= 1 ? 'Rebuild week' : 'Quiet week';
  const range = fmtDay(fromK) + ' – ' + fmtDay(toK);
  story([
    slide('YOUR WEEK IN IRON', grade, range),
    slide('GYM SESSIONS', ws.gymDays + ' / 6', ws.bonus ? '+ ' + ws.bonus + ' bonus Sunday session. Beast.' : ws.gymDays >= 6 ? 'Every single day. That\'s how streaks are built.' : 'Next week, go for all six.'),
    slide('STREAK', st0 + ' → ' + st1, st1 > st0 ? '+' + (st1 - st0) + ' days this week' : st1 < st0 ? 'The streak reset this week. A new one is already running.' : 'Held steady.'),
    slide('VOLUME LIFTED', tons(ws.vol), ws.sets + ' sets' + (ws.bestVolDay ? ' · biggest day ' + fmtDay(ws.bestVolDay) : '') + (ws.finished ? ' · avg workout ' + fmtDur(ws.dur / ws.finished) : '')),
    slide('PERSONAL RECORDS', ws.prs, ws.prNames.length ? ws.prNames.slice(0, 4).join(', ') : 'No PRs this week. They\'re coming.'),
    slide('FUEL & RECOVERY', ws.protDays ? Math.round(ws.protSum / ws.protDays) + ' g' : '—', ws.protDays ? 'average protein on ' + ws.protDays + ' logged days' + (ws.recDays ? ' · ' + (ws.sleepSum / ws.recDays).toFixed(1) + ' h average sleep' : '') : 'Log protein and sleep in the Body tab to see this.'),
    slide('MOST TRAINED', top ? MUSCLES[top[0]] : '—', top ? Math.round(top[1]) + ' sets this week' : 'Log your sets to see your muscle map.'),
    slide('KEEP IT BURNING', S.set.name || 'Champ', 'New quests unlock every Monday. See you at the gym.')
  ], () => shareStats(grade, range, [[ws.gymDays + '/6', 'sessions'], [st1, 'day streak'], [tons(ws.vol), 'volume'], [ws.prs, 'PRs'], [ws.protDays ? Math.round(ws.protSum / ws.protDays) + ' g' : '—', 'avg protein'], [top ? MUSCLES[top[0]] : '—', 'most trained']], 'iron-week-' + fromK + '.png'));
}
function yearInIron(yr) {
  const s = compute(), from = yr + '-01-01', to = yr + '-12-31', ks = Object.keys(S.days).filter(k => k >= from && k <= to && S.days[k].status === 'gym');
  let vol = 0, dur = 0, sets = 0; for (const k in S.logs) if (k >= from && k <= to) { const d = dayStats(k); vol += d.vol; dur += d.dur; sets += d.sets; }
  const prs = s.prLog.filter(p => p.k >= from && p.k <= to), { b } = bests(), topLift = Object.entries(b).sort((a, c) => c[1].e1 - a[1].e1)[0];
  let bestY = 0; for (const k in curAt) if (k >= from && k <= to) bestY = Math.max(bestY, curAt[k]);
  const wd = [0, 0, 0, 0, 0, 0, 0], hrs = []; for (const k of ks) { wd[parse(k).getDay()]++; hrs.push(new Date(S.days[k].ts).getHours()); }
  const fav = ks.length ? DF[wd.indexOf(Math.max(...wd))] : '—', avgH = hrs.length ? hrs.reduce((a, c) => a + c, 0) / hrs.length : null, type = avgH == null ? '—' : avgH < 9 ? 'Early Bird' : avgH < 16 ? 'Day Lifter' : avgH < 20 ? 'Evening Warrior' : 'Night Owl';
  const ms = muscleSets(from, to), topM = Object.entries(ms).sort((a, c) => c[1] - a[1])[0], bw = S.bw.filter(x => x.d >= from && x.d <= to), bwD = bw.length >= 2 ? bw.at(-1).kg - bw[0].kg : null;
  let prot = 0; for (const k in S.protein) if (k >= from && k <= to) prot += Number(S.protein[k].g) || 0;
  const eleph = vol / 5000, rankY = RANKS.filter(r => r.n <= bestY).pop();
  story([
    slide('YEAR IN IRON', String(yr), (S.set.name || 'Champ') + ', here\'s your year.'),
    slide('GYM DAYS', ks.length, dur ? Math.round(dur / 3600e3) + ' hours in the gym' : 'Every one of them verified by AI.'),
    slide('TOTAL VOLUME', tons(vol), eleph >= 1 ? 'That\'s like lifting ' + eleph.toFixed(eleph < 10 ? 1 : 0) + ' elephants' : sets + ' sets logged'),
    slide('BEST STREAK', bestY + ' days', rankY ? 'Peak rank: ' + rankY.name : ''),
    slide('PERSONAL RECORDS', prs.length, topLift ? 'Strongest lift: ' + topLift[0] + ' · 1RM ' + Math.round(topLift[1].e1) + ' kg' : 'Log your sets to track PRs.'),
    slide('YOUR STYLE', type, 'Favourite day: ' + fav + (topM ? ' · most trained: ' + MUSCLES[topM[0]] : '')),
    slide('BODY', bwD == null ? '—' : (bwD >= 0 ? '+' : '') + bwD.toFixed(1) + ' kg', (prot ? (prot / 1000).toFixed(1) + ' kg of protein logged' : 'Log weight and protein to see your body story.')),
    slide('SEE YOU NEXT YEAR', String(yr + 1), 'Same streak. Heavier bar.')
  ], () => shareStats(yr + ' in Iron', (S.set.name || 'Champ') + '\'s year', [[ks.length, 'gym days'], [tons(vol), 'volume'], [bestY, 'best streak'], [prs.length, 'PRs'], [type, 'style'], [dur ? Math.round(dur / 3600e3) + ' h' : '—', 'in the gym']], 'iron-year-' + yr + '.png'));
}

/* ---------- home extras ---------- */
function renderHomeExtras(s) {
  const box = $('#homeExtras'); box.replaceChildren(); const ds = dayStats(s.tk);
  if (ds.start && !ds.end) box.append(h('button', { class: 'card homecard', type: 'button', onclick: () => go('train') }, h('div', null, h('div', { class: 'small mute' }, 'Workout in progress'), h('b', { class: 'tnum liveTimer', 'data-start': ds.start }, fmtDur(Date.now() - ds.start))), h('span', { class: 'pill' }, 'Open ›')));
  const dl = deloadState(s);
  if (dl.due) box.append(h('div', { class: 'card warn' }, h('b', null, dl.hard + ' hard weeks in a row'), h('p', { class: 'small', style: 'margin:4px 0 0' }, 'Your body grows when it recovers. ' + (dl.hard >= 8 ? 'It\'s time: ' : 'Consider ') + 'a deload week: same exercises, about 60% weight, 2 sets each. The streak still counts.'),
    h('div', { class: 'row', style: 'gap:8px;margin-top:10px;flex-wrap:wrap' }, h('button', { class: 'btn sm', type: 'button', onclick: async () => { S.set.deloadWeek = key(s.thisMon); touchSet(); await saveSet(); render(); toast('Deload week started'); } }, 'Start deload week'), h('button', { class: 'btn sm', type: 'button', onclick: async () => { S.set.deloadSnooze = key(add(s.thisMon, 14)); touchSet(); await saveSet(); render(); } }, 'Remind me in 2 weeks'))));
  else if (dl.active) box.append(h('div', { class: 'card', style: 'border-color:rgba(61,139,255,.4)' }, h('b', { style: 'color:#8fb8ff' }, 'Deload week'), h('p', { class: 'small mute', style: 'margin:4px 0 0' }, 'Lighter weights this week. The coach in Train has your numbers.')));
  if (s.tw === 0) box.append(h('button', { class: 'card homecard', type: 'button', onclick: () => weeklyRecap(s.thisMon) }, h('div', null, h('span', { class: 'pill' }, 'Sunday recap'), h('h3', { style: 'font-size:17px;margin-top:8px' }, 'Your week in Iron is ready')), h('span', { class: 'btn sm go', style: 'pointer-events:none' }, 'Watch')));
  const mo = s.now.getMonth(), dd = s.now.getDate();
  if ((mo === 11 && dd >= 15) || (mo === 0 && dd <= 7)) { const yr = mo === 0 ? s.now.getFullYear() - 1 : s.now.getFullYear(); box.append(h('button', { class: 'card homecard', type: 'button', onclick: () => yearInIron(yr) }, h('div', null, h('span', { class: 'pill' }, 'Year in Iron'), h('h3', { style: 'font-size:17px;margin-top:8px' }, 'Your ' + yr + ' in Iron')), h('span', { class: 'btn sm go', style: 'pointer-events:none' }, 'Open'))); }
  const r = S.rec[s.tk], sc = recScore(r), rl = recLabel(sc), p = S.protein[s.tk], goal = proteinGoal(), pg = Math.round(p ? Number(p.g) || 0 : 0);
  box.append(h('div', { class: 'duo' },
    h('button', { type: 'button', onclick: () => go('body') }, h('span', { class: 'small mute' }, 'Recovery'), h('b', { style: rl ? `color:${rl.c}` : '' }, sc == null ? 'Log sleep' : String(sc)), h('span', { class: 'small mute' }, rl ? rl.t : 'Get today\'s tip')),
    h('button', { type: 'button', onclick: () => go('body') }, h('span', { class: 'small mute' }, 'Protein'), h('b', null, pg + ' g'), h('div', { class: 'minibar' }, h('i', { style: `width:${Math.min(100, Math.round(pg / goal * 100))}%` })), h('span', { class: 'small mute' }, 'of ' + goal + ' g'))));
  const ws = weekStats(s.thisMon, s.prLog), qs = questsFor(s.thisMon), done = qs.filter(q => q.f(ws) >= q.goal).length, nxt = qs.find(q => q.f(ws) < q.goal);
  box.append(h('button', { class: 'card homecard', type: 'button', onclick: () => go('trophies') }, h('div', null, h('div', { class: 'small mute' }, 'Weekly quests · ' + done + '/3'), h('b', null, nxt ? nxt.t : 'All quests done this week!')), h('span', { class: 'pill' }, nxt ? '+' + nxt.xp + ' XP' : '✓')));
  if (!S.set.gym) box.append(h('button', { class: 'card homecard', type: 'button', onclick: () => { go('me'); setTimeout(() => $('#gymCard').scrollIntoView({ behavior: 'smooth', block: 'center' }), 80); } }, h('div', null, h('b', null, 'Lock your streak to your gym'), h('div', { class: 'small mute' }, 'Save your gym\'s location once. Check-ins then only work there.')), h('span', { class: 'pill' }, 'Set up')));
}
setInterval(() => { document.querySelectorAll('.liveTimer').forEach(el => { const st = Number(el.dataset.start); if (st) el.textContent = fmtDur(Date.now() - st); }); }, 1000);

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
const payload = () => ({ days: S.days, deleted: S.deleted, logs: S.logs, bw: S.bw, embs: S.embs, plan: S.plan || {}, planU: S.planU || 0, set: { name: S.set.name, excuseLimit: S.set.excuseLimit, reminder: S.set.reminder, strict: S.set.strict, start: S.set.start, gym: S.set.gym || null, lock: !!S.set.lock, liveCam: S.set.liveCam !== false, voice: S.set.voice !== false, theme: S.set.theme || 'ember', pGoal: S.set.pGoal || 0, restSec: S.set.restSec || 90, foods: Array.isArray(S.set.foods) ? S.set.foods : null, deloadWeek: S.set.deloadWeek || null, deloadSnooze: S.set.deloadSnooze || null, u: S.set.u || 0 }, protein: S.protein, rec: S.rec, meas: S.meas });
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
  if ((rs.u || 0) > (S.set.u || 0)) { if (typeof rs.name === 'string') S.set.name = rs.name.slice(0, 30); if ([2, 3, 4, 6, 99].includes(rs.excuseLimit)) S.set.excuseLimit = rs.excuseLimit; if (/^\d\d:\d\d$/.test(rs.reminder || '')) S.set.reminder = rs.reminder; if (typeof rs.strict === 'boolean') S.set.strict = rs.strict; if (typeof rs.start === 'string' && DK.test(rs.start)) S.set.start = rs.start;
    const g = rs.gym; S.set.gym = g && typeof g === 'object' && isFinite(g.lat) && isFinite(g.lng) && Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180 ? { lat: +g.lat, lng: +g.lng, acc: +g.acc || 0, at: +g.at || 0 } : null;
    for (const b of ['lock', 'liveCam', 'voice']) if (typeof rs[b] === 'boolean') S.set[b] = rs[b];
    if (THEMES.some(t => t.id === rs.theme)) S.set.theme = rs.theme; if (typeof rs.pGoal === 'number' && rs.pGoal >= 0 && rs.pGoal <= 400) S.set.pGoal = rs.pGoal; if ([60, 90, 120, 180].includes(rs.restSec)) S.set.restSec = rs.restSec;
    if (rs.foods === null) S.set.foods = null; else if (Array.isArray(rs.foods) && rs.foods.length <= 60) S.set.foods = rs.foods.filter(f => Array.isArray(f) && typeof f[0] === 'string' && Number(f[1]) > 0).map(f => [f[0].slice(0, 30), Math.min(200, Number(f[1]))]);
    for (const f of ['deloadWeek', 'deloadSnooze']) S.set[f] = typeof rs[f] === 'string' && DK.test(rs[f]) ? rs[f] : null;
    S.set.u = rs.u; changed = true; }
  else if (typeof rs.start === 'string' && DK.test(rs.start) && rs.start < (S.set.start || '9999') && !(S.set.reset > (rs.u || 0))) { S.set.start = rs.start; changed = true; }
  for (const f of ['protein', 'rec']) for (const [k, v] of Object.entries(R[f] || {})) if (DK.test(k) && v && typeof v === 'object' && (!S[f][k] || (v.u || 0) > (S[f][k].u || 0))) { S[f][k] = v; changed = true; }
  if (Array.isArray(R.meas)) { const m = new Map(S.meas.map(x => [x.d, x])); for (const x of R.meas) if (x && DK.test(x.d) && (!m.has(x.d) || (x.u || 0) > (m.get(x.d).u || 0))) { m.set(x.d, x); changed = true; } S.meas = [...m.values()].sort((a, b) => a.d < b.d ? -1 : 1); }
  if (changed) await Promise.all([kv.set('protein', S.protein), kv.set('rec', S.rec), kv.set('meas', S.meas), kv.set('deleted', S.deleted), kv.set('logs', S.logs), kv.set('bw', S.bw), kv.set('embs', S.embs), kv.set('plan', S.plan || {}), kv.set('planU', S.planU || 0), kv.set('pmeta', S.pmeta), saveSet()]);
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
      if (await mergeRemote(R)) safeRender();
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
  if (jobs.some(j => j[0] === 'down')) safeRender();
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
  const [set, plan, logs, bw, embs, days, deleted, pmeta, planU, sync, protein, rec, meas, prog] = await Promise.all([kv.get('settings'), kv.get('plan'), kv.get('logs'), kv.get('bw'), kv.get('embs'), DB.entries('days'), kv.get('deleted'), kv.get('pmeta'), kv.get('planU'), kv.get('sync'), kv.get('protein'), kv.get('rec'), kv.get('meas'), kv.get('prog')]);
  S.set = { ...DEF_SET, ...(set || {}) }; S.plan = plan || null; S.logs = logs || {}; S.bw = Array.isArray(bw) ? bw : []; S.embs = embs || {};
  S.days = {}; for (const [k, v] of days) if (v && v.date) S.days[k] = v;
  S.deleted = deleted || {}; S.planU = planU || 0; S.protein = protein || {}; S.rec = rec || {}; S.meas = Array.isArray(meas) ? meas : []; S.prog = Array.isArray(prog) ? prog : [];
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
  setInterval(() => { if (!sheet.classList.contains('on')) { const k = key(new Date()); if (k !== lastDay) { lastDay = k; safeRender(); } else if (curView === 'home') renderHome(compute()); } }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!sheet.classList.contains('on')) render(); if (SY.cfg && Date.now() - SY.last > 20000) syncNow(); });
})();
