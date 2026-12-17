// Race Analyzer – Rechenlogik (ohne DOM, testbar mit node --test)
export const SN = { free: 'Freistil', back: 'Rücken', breast: 'Brust', fly: 'Schmetterling', im: 'Lagen' };
export const IMO = ['fly', 'back', 'breast', 'free'];
export const DISTS = [50, 100, 200, 400, 800, 1500];
export const FPS_LIST = [24, 25, 30, 48, 50, 60, 100, 120, 240];
// Obergrenzen für Abschnittstempo (m/s) – darüber ist eine Marke fast sicher falsch gesetzt.
export const VMAX = { free: 2.4, fly: 2.35, back: 2.2, breast: 1.95 };
export const VMAX_START = 3.4; // Abschnitt ab Startsignal (inkl. Flugphase)
export const VMAX_WALL = 2.9;  // Abschnitt ab Wand (inkl. Abstoß)
export const VMIN = 0.4;

export const fresh = () => ({
  v: 2,
  setup: { D: 50, P: 50, stroke: 'free', T: null, targets: [], optEntry: true, opt25: true, optTurn: false, optBreath: false, fps: 30, fpsAuto: true, slow: 1, custom: false, goalId: null },
  ev: {}, skip: {}, strokes: [], breaths: [], kicks: [],
  extra: { reaction: null, kicks: {}, boDist: {}, breaths: {} },
  cur: 'start',
  meta: { id: null, date: '', place: '', kind: 'Wettkampf', notes: '' }
});

/** Bringt alte oder importierte Zustände auf das aktuelle Format. */
export function normalize(src) {
  const f = fresh();
  if (!src || typeof src !== 'object') return f;
  const nums = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'number' && isFinite(x)).sort((a, b) => a - b) : []);
  const ev = {};
  for (const [k, v] of Object.entries(src.ev || {})) if (typeof v === 'number' && isFinite(v)) ev[k] = v;
  const ex = src.extra || {};
  const numMap = (m) => { const o = {}; for (const [k, v] of Object.entries(m || {})) if (typeof v === 'number' && isFinite(v)) o[k] = v; return o; };
  return {
    ...f,
    setup: { ...f.setup, ...(src.setup || {}), targets: Array.isArray(src.setup?.targets) ? src.setup.targets.map((x) => (typeof x === 'number' && isFinite(x) ? x : null)) : [] },
    ev, skip: { ...(src.skip || {}) }, strokes: nums(src.strokes), breaths: nums(src.breaths), kicks: nums(src.kicks),
    extra: { reaction: typeof ex.reaction === 'number' && isFinite(ex.reaction) ? ex.reaction : null, kicks: numMap(ex.kicks), boDist: numMap(ex.boDist), breaths: numMap(ex.breaths) },
    cur: src.cur === undefined ? 'start' : src.cur,
    meta: { ...f.meta, ...(src.meta || {}) }
  };
}

/* ---------- Formatierung ---------- */
export const fmt = (s) => {
  if (s == null || !isFinite(s)) return '–';
  const neg = s < 0; s = Math.abs(s);
  let m = Math.floor(s / 60), r = s - m * 60, t = r.toFixed(2);
  if (t === '60.00') { m++; t = '0.00'; r = 0; }
  t = t.replace('.', ',');
  if (m) t = m + ':' + (r < 10 ? '0' : '') + t;
  return (neg ? '−' : '') + t;
};
export const fmtD = (d) => (d == null || !isFinite(d) ? '–' : (d > 0.005 ? '+' : d < -0.005 ? '−' : '±') + Math.abs(d).toFixed(2).replace('.', ','));
export const f1 = (x, n = 2) => (x == null || !isFinite(x) ? '–' : x.toFixed(n).replace('.', ','));
export const pct = (x) => (x == null || !isFinite(x) ? '–' : Math.round(x * 100) + ' %');
/** Positive Formulierung einer Zeitdifferenz zum Ziel. */
export const diffText = (d, ref = 'Ziel') => (d == null || !isFinite(d) ? '–' : Math.abs(d) < 0.005 ? `genau im ${ref}` : `${f1(Math.abs(d))} s ${d > 0 ? 'langsamer' : 'schneller'} als ${ref}`);
export const parseT = (str) => {
  if (str == null) return null;
  str = String(str).trim().replace(',', '.');
  if (!str) return null;
  const p = str.split(':');
  const v = p.length === 2 ? (+p[0]) * 60 + (+p[1]) : p.length === 1 ? +p[0] : NaN;
  return isFinite(v) && v > 0 ? v : null;
};
export const parseNum = (str) => {
  if (str == null) return null;
  const s = String(str).trim().replace(',', '.');
  if (!s) return null;
  const v = +s;
  return isFinite(v) && v >= 0 ? v : null;
};

/* ---------- Struktur des Rennens ---------- */
export const nLaps = (st) => st.D / st.P;
export function valid(st) {
  const { D, P, stroke } = st;
  if (!D || D < P) return 'Strecke muss mindestens eine Bahnlänge lang sein.';
  if (D % P) return `${D} m geht auf ${P}-m-Bahn nicht auf.`;
  if (D > 5000) return 'Strecke ist zu lang (höchstens 5000 m).';
  if (stroke === 'im' && (D / P) % 4) return 'Lagen braucht eine durch 4 teilbare Bahnzahl (z. B. 100 m Kurzbahn, 200/400 m).';
  return '';
}
export const lapStroke = (st, i) => (st.stroke === 'im' ? IMO[Math.min(3, Math.floor((i - 1) / (nLaps(st) / 4)))] : st.stroke);
/** Tipps pro Zyklus: Freistil/Rücken 2 (jede Hand), Brust/Schmetterling 1. */
export const tpc = (st, i) => { const s = lapStroke(st, i); return s === 'free' || s === 'back' ? 2 : 1; };

export function buildEvents(st) {
  if (valid(st)) return [];
  const { D, P, optEntry, opt25, optTurn } = st;
  const n = D / P, out = [];
  const push = (type, lap, label, pos) => out.push({ id: type === 'start' || type === 'entry' ? type : type + '_' + lap, type, lap, label, pos });
  push('start', 1, 'Startsignal', 0);
  if (optEntry) push('entry', 1, 'Eintauchen', null);
  for (let i = 1; i <= n; i++) {
    const b = (i - 1) * P;
    if (i > 1) { push('bo', i, 'Breakout nach Wende', null); if (optTurn) push('m10', i, '10 m nach Wand', b + 10); }
    else push('bo', 1, 'Breakout', null);
    if (P > 15) push('m15', i, i === 1 ? '15 m' : '15 m nach Wand', b + 15);
    if (P === 50 && opt25) push('m25', i, '25-m-Marke', b + 25);
    if (optTurn) push('m5', i, i === n ? '5 m vor Ziel' : '5 m vor Wand', b + P - 5);
    push('wall', i, i === n ? 'Zielanschlag' : 'Wende / Anschlag', b + P);
  }
  return out;
}

/* ---------- Zielverteilung ---------- */
function w50(n, st) {
  const norm = (a) => { const s = a.reduce((x, y) => x + y, 0); return a.map((x) => x / s); };
  if (n === 1) return [1];
  if (st === 'im') {
    if (n === 2) return [0.47, 0.53];
    if (n === 4) return [0.218, 0.248, 0.285, 0.249];
    if (n === 8) { const q = [0.232, 0.256, 0.282, 0.230]; return q.flatMap((x, k) => (k === 0 ? [x * 0.47, x * 0.53] : [x * 0.495, x * 0.505])); }
  }
  const F = { free: 0.482, back: 0.487, breast: 0.468, fly: 0.472 };
  if (n === 2) { const f = F[st] || 0.482; return [f, 1 - f]; }
  const Q = { free: [0.240, 0.254, 0.256, 0.250], back: [0.242, 0.253, 0.254, 0.251], breast: [0.236, 0.252, 0.257, 0.255], fly: [0.233, 0.250, 0.256, 0.261] };
  if (n === 4) return Q[st] || Q.free;
  return norm(Array.from({ length: n }, (_, k) => (k === 0 ? 0.955 : k === n - 1 ? 0.985 : 1)));
}
export function genTargets(st, T) {
  const { D, P, stroke } = st, n = D / P;
  let w;
  if (D % 50 === 0) { const a = w50(D / 50, stroke); w = P === 50 ? a : a.flatMap((x, k) => (k === 0 ? [x * 0.46, x * 0.54] : [x * 0.49, x * 0.51])); }
  else { w = Array.from({ length: n }, (_, k) => (k === 0 ? 0.94 : 1)); const s = w.reduce((x, y) => x + y, 0); w = w.map((x) => x / s); }
  const t = w.map((x) => Math.round(x * T * 100) / 100);
  const diff = Math.round((T - t.reduce((x, y) => x + y, 0)) * 100) / 100;
  t[t.length - 1] = Math.round((t[t.length - 1] + diff) * 100) / 100;
  return t;
}

/* ---------- Hilfen ---------- */
export function lapAt(S, t) {
  const n = nLaps(S.setup);
  let lap = 1;
  for (let i = 1; i < n; i++) { const w = S.ev['wall_' + i]; if (w != null && t > w) lap = i + 1; }
  return lap;
}
const avg = (a) => { a = a.filter((x) => x != null && isFinite(x)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
const rate = (taps, c, slow) => { if (taps.length < 3) return null; const du = (taps[taps.length - 1] - taps[0]) / slow; return du > 0 ? ((taps.length - 1) / c) / du * 60 : null; };

/* ---------- Plausibilitätsprüfung ---------- */
/** Liefert {errors:[{ids,text}], bad:Set(ids), badSeg:Set('from-to')}. */
export function checks(S) {
  const st = S.setup, errors = [], bad = new Set(), badSeg = new Set();
  if (valid(st)) return { errors, bad, badSeg };
  const ev = buildEvents(st), E = S.ev, slow = st.slow || 1, n = nLaps(st);
  const label = (e) => (e.lap > 1 || e.type === 'wall' ? `Bahn ${e.lap}: ` : '') + e.label;
  const add = (ids, text) => { errors.push({ ids, text }); ids.forEach((i) => bad.add(i)); };
  const start = E.start;
  // 1) Distanzmarken müssen in der Reihenfolge der Strecke liegen
  const pos = ev.filter((e) => e.pos != null && E[e.id] != null).sort((a, b) => a.pos - b.pos || (a.type === 'wall' ? 1 : -1));
  for (let k = 1; k < pos.length; k++) {
    const a = pos[k - 1], b = pos[k];
    if (E[b.id] <= E[a.id]) add([a.id, b.id], `„${label(b)}“ (${b.pos} m) liegt zeitlich nicht nach „${label(a)}“ (${a.pos} m). Reihenfolge prüfen.`);
  }
  // 2) Eintauchen / Breakout im richtigen Fenster
  for (const e of ev.filter((x) => x.pos == null && E[x.id] != null)) {
    const lo = e.type === 'entry' || e.lap === 1 ? start : E['wall_' + (e.lap - 1)];
    const hi = E['wall_' + e.lap];
    if (lo != null && E[e.id] <= lo) add([e.id], `„${label(e)}“ liegt vor ${e.lap === 1 ? 'dem Startsignal' : 'dem Anschlag davor'}.`);
    else if (hi != null && E[e.id] >= hi) add([e.id], `„${label(e)}“ liegt nach dem Anschlag von Bahn ${e.lap}.`);
  }
  if (E.entry != null && E.bo_1 != null && E.bo_1 <= E.entry) add(['entry', 'bo_1'], 'Breakout liegt vor dem Eintauchen.');
  // 3) Unmögliches Tempo zwischen Distanzmarken
  const ordered = pos.filter((e) => !bad.has(e.id));
  for (let k = 1; k < ordered.length; k++) {
    const a = ordered[k - 1], b = ordered[k];
    if (b.pos <= a.pos) continue;
    const dt = (E[b.id] - E[a.id]) / slow;
    if (!(dt > 0)) continue;
    const v = (b.pos - a.pos) / dt;
    const lap = Math.min(n, Math.floor(a.pos / st.P) + 1);
    const lim = a.pos === 0 ? VMAX_START : a.pos % st.P === 0 ? VMAX_WALL : VMAX[lapStroke(st, lap)] || 2.4;
    if (v > lim) { add([a.id, b.id], `${a.pos}–${b.pos} m in ${fmt(dt)} = ${f1(v)} m/s – mehr als ${f1(lim)} m/s ist nicht möglich. Marke falsch gesetzt?`); badSeg.add(a.pos + '-' + b.pos); }
    else if (v < VMIN) { add([a.id, b.id], `${a.pos}–${b.pos} m in ${fmt(dt)} = ${f1(v)} m/s – unplausibel langsam. Marke prüfen.`); badSeg.add(a.pos + '-' + b.pos); }
  }
  // 4) Manuelle Werte
  const r = S.extra?.reaction;
  if (r != null && (r < 0.3 || r > 1.5)) add([], `Reaktionszeit ${f1(r)} s liegt außerhalb von 0,30–1,50 s.`);
  for (const [lap, d] of Object.entries(S.extra?.boDist || {})) if (d != null && (d <= 0 || d > 15)) add([], `Breakout-Distanz Bahn ${lap}: ${f1(d, 1)} m – erlaubt sind höchstens 15 m.`);
  for (const [lap, k] of Object.entries(S.extra?.kicks || {})) if (k != null && (k < 0 || k > 30 || k % 1)) add([], `Kicks Bahn ${lap}: ${k} ist kein plausibler Wert.`);
  return { errors, bad, badSeg };
}

/* ---------- Berechnung ---------- */
export function compute(S) {
  const st = S.setup, { P, targets, T, stroke } = st, slow = st.slow || 1, n = nLaps(st), E = S.ev;
  const g = (id) => (E[id] != null ? E[id] : null);
  const d = (a, b) => (a != null && b != null && b > a ? (b - a) / slow : null);
  const start = g('start');
  const ex = S.extra || {};
  const tapsIn = (arr, lap) => (arr || []).filter((x) => (start == null || x > start) && lapAt(S, x) === lap && (g('wall_' + lap) == null || x <= g('wall_' + lap)));
  const laps = [];
  for (let i = 1; i <= n; i++) {
    const t0 = i === 1 ? start : g('wall_' + (i - 1)), t1 = g('wall_' + i), b = (i - 1) * P;
    const split = d(t0, t1), cum = d(start, t1), tg = targets[i - 1] ?? null;
    let fs = null, fsPos = null;
    for (const [id, p] of [['m15_' + i, 15], ['m10_' + i, 10], ['m25_' + i, 25]]) if (g(id) != null && p < P) { fs = g(id); fsPos = b + p; break; }
    let fe = g('m5_' + i), fePos = b + P - 5;
    if (fe == null) { fe = t1; fePos = b + P; }
    const freeT = d(fs, fe), vFree = freeT ? (fePos - fsPos) / freeT : null;
    const lo = g('bo_' + i) ?? fs ?? t0, hi = t1 ?? Infinity;
    const tapsLap = tapsIn(S.strokes, i);
    const taps = (S.strokes || []).filter((x) => lo != null && x >= lo && x <= hi);
    const c = tpc(st, i);
    const sr = rate(taps, c, slow);
    const dpc = sr && vFree ? vFree / (sr / 60) : null;
    const kickTaps = tapsIn(S.kicks, i).length;
    const kicks = ex.kicks?.[i] != null ? ex.kicks[i] : kickTaps ? kickTaps : null;
    const brTaps = tapsIn(S.breaths, i).length;
    const breaths = ex.breaths?.[i] != null ? ex.breaths[i] : st.optBreath ? brTaps : null;
    const boDist = ex.boDist?.[i] ?? null;
    const boT = i > 1 ? d(g('wall_' + (i - 1)), g('bo_' + i)) : d(start, g('bo_1'));
    laps.push({
      i, split, cum, tg, delta: split != null && tg != null ? split - tg : null, fs, freeT, vFree, freeDist: fsPos != null ? fePos - fsPos : null,
      sr, dpc, count: tapsLap.length, cyc: tapsLap.length / c, stroke: lapStroke(st, i), tpc: c,
      avgV: split ? P / split : null, spm: sr ? sr * c : null, tcyc: sr ? 60 / sr : null, dps: dpc ? dpc / c : null, si: vFree && dpc ? vFree * dpc : null,
      turn15: i > 1 ? d(g('wall_' + (i - 1)), g('m15_' + i)) : null, turn510: i > 1 ? d(g('m5_' + (i - 1)), g('m10_' + i)) : null, boT,
      tIn: i > 1 ? d(g('m5_' + (i - 1)), g('wall_' + (i - 1))) : null, tOut: i > 1 ? d(g('wall_' + (i - 1)), g('m10_' + i)) : null, fin: i === n ? d(g('m5_' + i), t1) : null,
      kicks, kickTaps, breaths, brTaps, boDist, uwV: boDist && boT ? boDist / boT : null
    });
  }
  // pro 50 m auf Kurzbahn
  const fifties = [];
  if (st.D % 50 === 0 && P === 25) for (let k = 1; k <= st.D / 50; k++) {
    const a = k === 1 ? start : g('wall_' + (2 * k - 2)), b2 = g('wall_' + 2 * k);
    const tg = targets.length ? (targets[2 * k - 2] ?? 0) + (targets[2 * k - 1] ?? 0) : null;
    const sp = d(a, b2);
    fifties.push({ k, split: sp, cum: d(start, b2), tg: tg || null, delta: sp != null && tg ? sp - tg : null });
  }
  // pro 25 m auf Langbahn (mit 25-m-Marke)
  const quarters = [];
  if (P === 50) for (let i = 1; i <= n; i++) {
    const t0 = i === 1 ? start : g('wall_' + (i - 1)), m25 = g('m25_' + i), t1 = g('wall_' + i), b = (i - 1) * 50, c = tpc(st, i);
    if (m25 == null) continue;
    const halves = [
      { from: b, to: b + 25, a: t0, z: m25, fa: g('m15_' + i) ?? g('m10_' + i), faPos: g('m15_' + i) != null ? b + 15 : b + 10, fz: m25, fzPos: b + 25, rateFrom: g('bo_' + i) ?? g('m15_' + i) ?? t0 },
      { from: b + 25, to: b + 50, a: m25, z: t1, fa: m25, faPos: b + 25, fz: g('m5_' + i) ?? t1, fzPos: g('m5_' + i) != null ? b + 45 : b + 50, rateFrom: m25 }
    ];
    for (const h of halves) {
      const split = d(h.a, h.z);
      const taps = (S.strokes || []).filter((x) => h.a != null && x > h.a && (h.z == null || x <= h.z));
      const rt = (S.strokes || []).filter((x) => h.rateFrom != null && x >= h.rateFrom && (h.z == null || x <= h.z));
      const sr = rate(rt, c, slow);
      const ft = d(h.fa, h.fz), vf = ft ? (h.fzPos - h.faPos) / ft : null;
      quarters.push({ lap: i, from: h.from, to: h.to, split, cum: d(start, h.z), v: split ? 25 / split : null, vFree: vf, count: taps.length, sr, dpc: sr && vf ? vf / (sr / 60) : null });
    }
  }
  const stt = {
    reac: d(start, g('entry')), bo: d(start, g('bo_1')), uw: d(g('entry'), g('bo_1')), t15: d(start, g('m15_1')), t25: P === 50 ? d(start, g('m25_1')) : null,
    reaction: ex.reaction ?? null, kicks: laps[0]?.kicks ?? null, boDist: laps[0]?.boDist ?? null, uwV: laps[0]?.uwV ?? null
  };
  // Abschnitte zwischen Distanzmarken
  const pts = buildEvents(st).filter((e) => e.pos != null && g(e.id) != null).map((e) => ({ pos: e.pos, t: g(e.id), id: e.id })).sort((a, b) => a.t - b.t);
  const segs = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    if (b.pos > a.pos) {
      const dt = (b.t - a.t) / slow;
      if (dt > 0) {
        const v = (b.pos - a.pos) / dt, lap = Math.min(n, Math.floor(a.pos / P) + 1), c = tpc(st, lap), tp = (S.strokes || []).filter((x) => x >= a.t && x <= b.t);
        const sr = a.pos % P !== 0 ? rate(tp, c, slow) : null;
        segs.push({ from: a.pos, to: b.pos, v, dt, lap, taps: tp.length, sr, dpc: sr ? v / (sr / 60) : null });
      }
    }
  }
  const total = d(start, g('wall_' + n));
  // Zielanschlag-Details
  const tEnd = g('wall_' + n), tLast = n > 1 ? g('wall_' + (n - 1)) : start;
  const lastStroke = tEnd != null ? [...(S.strokes || [])].filter((x) => x < tEnd && (tLast == null || x > tLast)).pop() : undefined;
  const lastBreath = tEnd != null ? [...(S.breaths || [])].filter((x) => x < tEnd && (tLast == null || x > tLast)).pop() : undefined;
  const finish = {
    fin: laps[n - 1]?.fin ?? null,
    glide: lastStroke != null ? d(lastStroke, tEnd) : null,
    lastBreath: lastBreath != null ? d(lastBreath, tEnd) : null,
    strokesAfterBreath: lastBreath != null ? (S.strokes || []).filter((x) => x > lastBreath && x < tEnd).length : null
  };
  // Rennkennzahlen
  const fl = laps.filter((l) => l.vFree), drop = (a, b) => (a && b ? 1 - b / a : null);
  const half = n >= 2 && n % 2 === 0 ? (() => { const h1 = d(start, g('wall_' + n / 2)), h2 = d(g('wall_' + n / 2), g('wall_' + n)); return h1 != null && h2 != null ? { h1, h2, diff: h2 - h1 } : null; })()
    : P === 50 && n === 1 && g('m25_1') != null && total != null ? (() => { const h1 = d(start, g('m25_1')), h2 = d(g('m25_1'), g('wall_1')); return h1 != null && h2 != null ? { h1, h2, diff: h2 - h1 } : null; })() : null;
  const turns = laps.filter((l) => l.i > 1), tT = turns.map((l) => l.turn15), tI = turns.map((l) => l.tIn);
  let parts = null;
  if (total != null && stt.t15 != null && tT.every((x) => x != null)) {
    const ws = tT.reduce((a, b) => a + b, 0) + (tI.every((x) => x != null) ? tI.reduce((a, b) => a + b, 0) : 0);
    const fr = total - stt.t15 - ws - (finish.fin || 0);
    parts = [['Start (0–15 m)', stt.t15], n > 1 ? [tI.every((x) => x != null) ? 'Wenden (5 m rein + 15 m raus)' : 'Wenden (Wand → 15 m)', ws] : null, ['Freies Schwimmen', fr], finish.fin != null ? ['Zielanschlag (letzte 5 m)', finish.fin] : null]
      .filter(Boolean).map(([k, v]) => ({ k, v, share: v / total }));
  }
  const sum = {
    totalStrokes: laps.reduce((a, l) => a + l.count, 0), avgV: total ? st.D / total : null, avgFree: avg(fl.map((l) => l.vFree)), avgSR: avg(laps.map((l) => l.sr)), avgSPM: avg(laps.map((l) => l.spm)),
    avgDPC: avg(laps.map((l) => l.dpc)), avgDPS: avg(laps.map((l) => l.dps)), avgSI: avg(laps.map((l) => l.si)),
    vDrop: fl.length >= 2 ? drop(fl[0].vFree, fl[fl.length - 1].vFree) : null, srDrop: fl.length >= 2 ? drop(fl[0].sr, fl[fl.length - 1].sr) : null, dpcDrop: fl.length >= 2 ? drop(fl[0].dpc, fl[fl.length - 1].dpc) : null,
    half, parts, fin: finish.fin, avgTurn: avg(tT), totalBreaths: st.optBreath ? laps.reduce((a, l) => a + (l.breaths || 0), 0) : null
  };
  // Abfall innerhalb einer 50-m-Bahn (Langbahn, 25-m-Marke): 15–25 m gegen 25–45/50 m
  if (fl.length < 2 && quarters.length >= 2) {
    const q = quarters.filter((x) => x.vFree);
    if (q.length >= 2) { sum.vDrop = drop(q[0].vFree, q[q.length - 1].vFree); sum.srDrop = drop(q[0].sr, q[q.length - 1].sr); sum.dpcDrop = drop(q[0].dpc, q[q.length - 1].dpc); sum.dropBasis = '15–25 m → letzte 25 m'; }
  } else if (fl.length >= 2) sum.dropBasis = 'erste → letzte Bahn';
  const chk = checks(S);
  const R = { laps, fifties, quarters, st: stt, segs, total, T, n, P, stroke, sum, finish, checks: chk };
  R.hints = chk.errors.length ? [] : hints(S, R);
  return R;
}

/* ---------- Hinweise (positiv formuliert) ---------- */
export function hints(S, R) {
  const out = [], { laps, st, n } = R, P100 = (x) => Math.round(x * 100);
  const tgL = laps.filter((l) => l.delta != null);
  if (tgL.length && n > 1) {
    const w = tgL.reduce((a, b) => (b.delta > a.delta ? b : a));
    if (w.delta > 0.1) out.push({ cat: 'Bahn', sec: w.delta * 0.5, t: `Größter Rückstand: Bahn ${w.i}`, x: `${fmt(w.split)} statt ${fmt(w.tg)} geplant (${f1(w.delta)} s langsamer). ${w.i === 1 ? 'Start und Anfangstempo prüfen.' : w.i === n ? 'Der Verlust entsteht auf der letzten Bahn – Pacing und Zugfrequenz im Blick behalten.' : 'Die Wende davor und das Tempo nach dem Abstoß prüfen.'}` });
  }
  const v1 = laps[0]?.vFree;
  if (st.t15 != null && v1) {
    const swim15 = 15 / v1, adv = swim15 - st.t15;
    if (adv < 1.0) out.push({ cat: 'Start', sec: 1.0 - adv, t: 'Start', x: `15 m in ${fmt(st.t15)}. Im freien Schwimmtempo (${f1(v1)} m/s) wären es ${fmt(swim15)}. ${adv >= 0 ? `Zeitgewinn durch den Start: ${f1(adv)} s` : `Der Start bringt hier keinen Zeitgewinn (${f1(-adv)} s langsamer als freies Schwimmen)`} – Richtwert: mindestens 1,00 s. Reaktion${st.reac != null ? ' (' + fmt(st.reac) + ' bis Eintauchen)' : ''}, Flug und Breakout${st.bo != null ? ' (' + fmt(st.bo) + ')' : ''} prüfen.` });
  }
  let worst = null;
  for (let k = 1; k < laps.length; k++) {
    const l = laps[k], vp = laps[k - 1].vFree;
    if (l.turn15 != null && vp) { const adv = 15 / vp - l.turn15; if (!worst || adv < worst.adv) worst = { adv, l, vp }; }
  }
  if (worst && worst.adv < 0.6) {
    const l = worst.l;
    out.push({ cat: 'Wende', sec: 0.6 - worst.adv, t: `Wende vor Bahn ${l.i}`, x: `Wand → 15 m in ${fmt(l.turn15)}. Im freien Schwimmtempo (${f1(worst.vp)} m/s) wären es ${fmt(15 / worst.vp)}. ${worst.adv >= 0 ? `Zeitgewinn durch die Wende: ${f1(worst.adv)} s` : `Die Wende bringt keinen Zeitgewinn (${f1(-worst.adv)} s langsamer als freies Schwimmen)`} – Richtwert: mindestens 0,60 s.${l.boT != null ? ' Breakout nach ' + fmt(l.boT) + '.' : ''}${l.kicks != null ? ' ' + l.kicks + ' Kicks.' : ''}${l.turn510 != null ? ' 5 m rein/10 m raus: ' + fmt(l.turn510) + '.' : ''}` });
  }
  const fl = laps.filter((l) => l.vFree);
  let vA = null, vB = null, dist = null, srA = null, srB = null, dA = null, dB = null;
  if (fl.length >= 2) { vA = fl[0].vFree; vB = fl[fl.length - 1].vFree; dist = fl[fl.length - 1].freeDist; srA = fl[0].sr; srB = fl[fl.length - 1].sr; dA = fl[0].dpc; dB = fl[fl.length - 1].dpc; }
  else {
    const q = (R.quarters || []).filter((x) => x.vFree);
    if (q.length >= 2) { vA = q[0].vFree; vB = q[q.length - 1].vFree; dist = 25; srA = q[0].sr; srB = q[q.length - 1].sr; dA = q[0].dpc; dB = q[q.length - 1].dpc; }
    else if (R.segs.length >= 3) { const fs = R.segs.filter((s) => s.from >= 15 && s.from % R.P !== 0); if (fs.length >= 2) { vA = fs[0].v; vB = fs[fs.length - 1].v; dist = fs[fs.length - 1].to - fs[fs.length - 1].from; } }
  }
  if (vA && vB) {
    const D = S.setup.D, thr = D <= 100 ? 0.07 : D <= 200 ? 0.06 : 0.05, drop = 1 - vB / vA;
    if (drop > thr) {
      let why = '';
      if (srA && srB && dA && dB) { const sd = 1 - srB / srA, dd = 1 - dB / dA; why = dd > sd ? ` Die Strecke pro Zyklus sinkt stärker (${P100(dd)} %) als die Frequenz (${P100(sd)} %) – der Zug wird kürzer.` : ` Die Zugfrequenz sinkt stärker (${P100(sd)} %) als die Strecke pro Zyklus (${P100(dd)} %).`; }
      out.push({ cat: 'Pacing', sec: dist / vB - dist / (vA * (1 - thr)), t: 'Tempoabfall', x: `Freies Schwimmtempo sinkt von ${f1(vA)} auf ${f1(vB)} m/s (${P100(drop)} % weniger; Richtwert für diese Strecke: höchstens ${P100(thr)} %).${why}` });
    } else if (srA && srB && 1 - srB / srA > 0.08) out.push({ cat: 'Zugfrequenz', sec: 0.1, t: 'Zugfrequenz', x: `Frequenz sinkt von ${f1(srA, 1)} auf ${f1(srB, 1)} Zyklen/min (${P100(1 - srB / srA)} % weniger), das Tempo hält aber noch.` });
  }
  if (R.finish?.glide != null && R.finish.glide > 0.45) out.push({ cat: 'Ziel', sec: Math.min(0.3, (R.finish.glide - 0.45) * 0.5), t: 'Zielanschlag', x: `Vom letzten Zug bis zum Anschlag vergehen ${fmt(R.finish.glide)} s – eine lange Gleitphase kostet Zeit. Richtwert: Anschlag direkt aus dem Zug.` });
  out.sort((a, b) => b.sec - a.sec);
  const seen = new Set();
  return out.filter((h) => !seen.has(h.cat) && seen.add(h.cat)).slice(0, 3);
}

/* ---------- Text-Zusammenfassung ---------- */
export function summaryText(S, R) {
  const s = S.setup, m = S.meta, r = R || compute(S);
  const L = [`Race Analyzer – ${s.D} m ${SN[s.stroke]} ${s.P === 50 ? 'Langbahn' : 'Kurzbahn'} (${m.kind || 'Wettkampf'}, ${m.date || '–'}${m.place ? ', ' + m.place : ''})`,
    `Endzeit: ${fmt(r.total)}${s.T ? ' | Ziel: ' + fmt(s.T) + ' (' + diffText(r.total != null ? r.total - (s.targets.length ? s.targets.reduce((a, b) => a + (b || 0), 0) : s.T) : null) + ')' : ''}`,
    `Start: Reaktion ${r.st.reaction != null ? f1(r.st.reaction) : '–'} | Eintauchen ${fmt(r.st.reac)} | Breakout ${fmt(r.st.bo)}${r.st.boDist != null ? ' bei ' + f1(r.st.boDist, 1) + ' m' : ''} | Kicks ${r.st.kicks ?? '–'} | 15 m ${fmt(r.st.t15)}${r.P === 50 ? ' | 25 m ' + fmt(r.st.t25) : ''}`];
  r.laps.forEach((l) => L.push(`Bahn ${l.i}: Split ${fmt(l.split)} (Ziel ${fmt(l.tg)}, Δ ${fmtD(l.delta)}) | kum. ${fmt(l.cum)}${l.i > 1 ? ` | Wand→15 m ${fmt(l.turn15)} | Kicks ${l.kicks ?? '–'} | Breakout ${l.boDist != null ? f1(l.boDist, 1) + ' m' : '–'}` : ''} | Ø ${f1(l.avgV)} m/s | frei ${f1(l.vFree)} m/s | Stroke Count ${l.count || '–'} | ${f1(l.sr, 1)} Zyklen/min (${f1(l.spm, 1)} Züge/min) | ${f1(l.dpc)} m/Zyklus | ${f1(l.dps)} m/Zug | SI ${f1(l.si)} | Atemzüge ${l.breaths ?? '–'}`));
  if (r.quarters.length) r.quarters.forEach((q) => L.push(`  ${q.from}–${q.to} m: ${fmt(q.split)} | ${f1(q.v)} m/s | ${q.count || '–'} Tipps | ${f1(q.sr, 1)} Zyk/min | ${f1(q.dpc)} m/Zyklus`));
  const sm = r.sum;
  L.push(`Gesamt: Ø ${f1(sm.avgV)} m/s | ${sm.totalStrokes} Züge | Ø ${f1(sm.avgSR, 1)} Zyklen/min | Ø ${f1(sm.avgDPC)} m/Zyklus | Ø SI ${f1(sm.avgSI)}${sm.half ? ' | 2. Hälfte ' + fmtD(sm.half.diff) + ' s' : ''}`);
  L.push(`Abfall (${sm.dropBasis || '–'}): Tempo ${pct(sm.vDrop)} | Frequenz ${pct(sm.srDrop)} | m/Zyklus ${pct(sm.dpcDrop)}`);
  L.push(`Ziel: letzte 5 m ${fmt(r.finish.fin)} | letzter Zug → Anschlag ${fmt(r.finish.glide)} | letzte Atmung → Anschlag ${fmt(r.finish.lastBreath)}${r.finish.strokesAfterBreath != null ? ' (' + r.finish.strokesAfterBreath + ' Züge danach)' : ''}`);
  if (sm.parts) L.push('Zeitanteile: ' + sm.parts.map((p) => `${p.k} ${fmt(p.v)} (${pct(p.share)})`).join(' | '));
  r.segs.forEach((sg) => L.push(`  ${sg.from}–${sg.to} m: ${fmt(sg.dt)} | ${f1(sg.v)} m/s | ${f1(sg.sr, 1)} Zyk/min | ${f1(sg.dpc)} m/Zyklus`));
  if (r.checks.errors.length) { L.push('Plausibilität – bitte prüfen:'); r.checks.errors.forEach((e) => L.push('! ' + e.text)); }
  if (r.hints.length) { L.push('Hinweise:'); r.hints.forEach((h) => L.push(`- ${h.t}: ${h.x}`)); }
  if (m.notes) L.push('Notizen: ' + m.notes);
  L.push('„–“ = nicht erfasst.');
  return L.join('\n');
}

/* ---------- Vergleich ---------- */
/** Kennzahlen-Zeilen für den Vergleich. better: 'low' | 'high' | null */
export function compareRows(list) {
  const Rs = list.map((a) => compute(normalize(a)));
  const n = Math.max(...Rs.map((r) => r.n));
  const rows = [];
  const add = (group, k, vals, kind = 'time', better = 'low') => { if (vals.some((v) => v != null)) rows.push({ group, k, vals, kind, better }); };
  add('Gesamt', 'Endzeit', Rs.map((r) => r.total));
  add('Gesamt', 'Ø Renntempo (m/s)', Rs.map((r) => r.sum.avgV), 'num', 'high');
  add('Gesamt', '2. minus 1. Hälfte', Rs.map((r) => r.sum.half?.diff ?? null), 'diff', 'low');
  add('Start', 'Reaktionszeit', Rs.map((r) => r.st.reaction));
  add('Start', 'Startsignal → Breakout', Rs.map((r) => r.st.bo));
  add('Start', 'Start bis 15 m', Rs.map((r) => r.st.t15));
  add('Start', 'Start bis 25 m', Rs.map((r) => r.st.t25));
  add('Start', 'Kicks', Rs.map((r) => r.st.kicks), 'int', null);
  for (let i = 1; i <= n; i++) {
    add('Splits', `Bahn ${i}`, Rs.map((r) => r.laps[i - 1]?.split ?? null));
    if (i > 1) add('Wenden', `Wand → 15 m (vor Bahn ${i})`, Rs.map((r) => r.laps[i - 1]?.turn15 ?? null));
    if (i > 1) add('Wenden', `Kicks (vor Bahn ${i})`, Rs.map((r) => r.laps[i - 1]?.kicks ?? null), 'int', null);
  }
  const qKeys = [...new Set(Rs.flatMap((r) => r.quarters.map((q) => q.from + '–' + q.to)))];
  for (const key of qKeys) add('Pro 25 m', `${key} m`, Rs.map((r) => r.quarters.find((q) => q.from + '–' + q.to === key)?.split ?? null));
  for (let i = 1; i <= n; i++) {
    add('Zugwerte', `Bahn ${i} frei (m/s)`, Rs.map((r) => r.laps[i - 1]?.vFree ?? null), 'num', 'high');
    add('Zugwerte', `Bahn ${i} Frequenz (Zyk/min)`, Rs.map((r) => r.laps[i - 1]?.sr ?? null), 'num1', null);
    add('Zugwerte', `Bahn ${i} m/Zyklus`, Rs.map((r) => r.laps[i - 1]?.dpc ?? null), 'num', 'high');
    add('Zugwerte', `Bahn ${i} Stroke Count`, Rs.map((r) => (r.laps[i - 1]?.count || null)), 'int', null);
  }
  const segKeys = [...new Set(Rs.flatMap((r) => r.segs.map((s) => s.from + '–' + s.to)))].sort((a, b) => parseFloat(a) - parseFloat(b) || parseFloat(a.split('–')[1]) - parseFloat(b.split('–')[1]));
  for (const key of segKeys) add('Abschnitte', `${key} m`, Rs.map((r) => r.segs.find((s) => s.from + '–' + s.to === key)?.dt ?? null));
  add('Ziel', 'Letzte 5 m', Rs.map((r) => r.finish.fin));
  add('Ziel', 'Letzter Zug → Anschlag', Rs.map((r) => r.finish.glide));
  return { rows, Rs };
}

/* ---------- Export / Import ---------- */
export const EXPORT_APP = 'race-analyzer';
export function buildExport(analyses, goals) {
  return { app: EXPORT_APP, format: 1, exportedAt: new Date().toISOString(), analyses: analyses || [], goals: goals || [] };
}
const isRec = (a) => a && typeof a.id === 'string' && a.setup && typeof a.setup.D === 'number' && typeof a.setup.P === 'number' && SN[a.setup.stroke];
const isGoal = (g) => g && typeof g.id === 'string' && typeof g.D === 'number' && SN[g.stroke];
/** Prüft eine Export-Datei. Liefert {analyses, goals, skipped} oder wirft Error mit deutscher Meldung. */
export function parseImport(text) {
  let j;
  try { j = JSON.parse(text); } catch (e) { throw new Error('Die Datei ist kein gültiges JSON.'); }
  if (!j || j.app !== EXPORT_APP) throw new Error('Das ist keine Race-Analyzer-Datei.');
  const A = Array.isArray(j.analyses) ? j.analyses : [], G = Array.isArray(j.goals) ? j.goals : [];
  const analyses = A.filter(isRec).map((a) => ({ ...normalize(a), id: a.id, savedAt: +a.savedAt || 0, total: typeof a.total === 'number' ? a.total : null }));
  const goals = G.filter(isGoal).map((g) => ({ id: g.id, name: String(g.name || '').slice(0, 120), D: g.D, P: g.P === 25 ? 25 : 50, stroke: g.stroke, date: String(g.date || '').slice(0, 10), T: typeof g.T === 'number' && g.T > 0 ? g.T : null }));
  return { analyses, goals, skipped: A.length - analyses.length + G.length - goals.length };
}
/** Mischt importierte Analysen in vorhandene: neuere (savedAt) gewinnt. */
export function mergeById(existing, incoming) {
  const m = new Map(existing.map((a) => [a.id, a]));
  let added = 0, updated = 0, same = 0;
  for (const a of incoming) {
    const o = m.get(a.id);
    if (!o) { m.set(a.id, a); added++; }
    else if ((a.savedAt || 0) > (o.savedAt || 0)) { m.set(a.id, a); updated++; }
    else same++;
  }
  return { list: [...m.values()], added, updated, same };
}

/** Bildrate aus gemessenen Frame-Abständen (Sekunden) schätzen. */
export function estimateFps(deltas) {
  const d = deltas.filter((x) => x > 0.0015 && x < 0.2).sort((a, b) => a - b);
  if (d.length < 5) return null;
  const med = d[Math.floor(d.length / 2)], raw = 1 / med;
  let best = null;
  for (const f of FPS_LIST) if (Math.abs(f - raw) / f < 0.08 && (!best || Math.abs(f - raw) < Math.abs(best - raw))) best = f;
  return best || Math.round(raw);
}
