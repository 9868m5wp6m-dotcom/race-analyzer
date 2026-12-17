import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, normalize, compute, checks, genTargets, buildEvents, parseT, fmt, diffText, summaryText, compareRows, buildExport, parseImport, mergeById, estimateFps, valid } from '../js/calc.js';

// 50 m Freistil Langbahn, ~25,9 s, Video beginnt 2,0 s vor Startsignal
function race50({ m15 = 6.1, m25 = 11.6, m5 = 23.1, wall = 25.9 } = {}) {
  const S = fresh();
  S.setup.optTurn = true; S.setup.optBreath = true; S.setup.T = 25.7; S.setup.targets = genTargets(S.setup, 25.7);
  const o = 2.0;
  S.ev = { start: o, entry: o + 0.95, bo_1: o + 4.9, m15_1: o + m15, m25_1: o + m25, m5_1: o + m5, wall_1: o + wall };
  for (let t = o + 5.0; t < o + wall - 0.3; t += 0.55) S.strokes.push(+t.toFixed(3)); // ~55 Züge/min je Hand
  S.breaths = [o + 9.0, o + 17.5];
  S.kicks = [o + 1.6, o + 2.2, o + 2.8, o + 3.4];
  S.extra.reaction = 0.66; S.extra.boDist = { 1: 13.5 };
  return S;
}

test('Zielverteilung summiert sich zur Zielzeit', () => {
  const st = { ...fresh().setup, D: 100, P: 50 };
  const t = genTargets(st, 56.5);
  assert.equal(t.length, 2);
  assert.equal(Math.round(t.reduce((a, b) => a + b, 0) * 100), 5650);
  assert.ok(t[0] < t[1]);
});

test('Zeit-Parser und Format', () => {
  assert.equal(parseT('25,70'), 25.7);
  assert.equal(parseT('1:58,40'), 118.4);
  assert.equal(parseT(''), null);
  assert.equal(fmt(118.4), '1:58,40');
  assert.equal(fmt(59.999), '1:00,00');
});

test('50 m Freistil Langbahn: Kennzahlen', () => {
  const R = compute(race50());
  assert.equal(R.checks.errors.length, 0);
  assert.equal(R.total.toFixed(2), '25.90');
  assert.equal(R.st.t15.toFixed(2), '6.10');
  assert.equal(R.st.reaction, 0.66);
  assert.equal(R.st.kicks, 4);
  assert.equal(R.st.boDist, 13.5);
  assert.ok(Math.abs(R.st.uwV - 13.5 / 4.9) < 1e-9);
  // pro 25 m
  assert.equal(R.quarters.length, 2);
  assert.equal(R.quarters[0].split.toFixed(2), '11.60');
  assert.equal(R.quarters[1].split.toFixed(2), '14.30');
  assert.ok(R.quarters[1].vFree < R.quarters[0].vFree);
  // Hälften (0–25 / 25–50) und Abfall
  assert.equal(R.sum.half.diff.toFixed(2), '2.70');
  assert.ok(R.sum.vDrop > 0);
  // Zielanschlag
  assert.equal(R.finish.fin.toFixed(2), '2.80');
  assert.ok(R.finish.glide > 0 && R.finish.glide < 1);
  assert.ok(R.finish.lastBreath > 8);
  // Zeitanteile summieren sich zu 100 %
  const sh = R.sum.parts.reduce((a, p) => a + p.share, 0);
  assert.ok(Math.abs(sh - 1) < 1e-9);
  // Atemzüge zählen (optBreath an): 2
  assert.equal(R.laps[0].breaths, 2);
});

test('Plausibilität: 15-m-Marke bei ~25 m wird erkannt, keine Hinweise', () => {
  const S = race50({ m15: 12.0, m25: 11.6 }); // 15 m nach der 25-m-Marke
  const c = checks(S);
  assert.ok(c.errors.length >= 1);
  assert.ok(c.bad.has('m15_1') && c.bad.has('m25_1'));
  const R = compute(S);
  assert.equal(R.hints.length, 0);
});

test('Plausibilität: unmögliches Tempo > 2,4 m/s Freistil', () => {
  const S = race50({ m25: 9.6 }); // 15→25 m in 3,5 s = 2,86 m/s
  const c = checks(S);
  assert.ok(c.errors.some((e) => /nicht möglich/.test(e.text)));
  assert.ok(c.badSeg.has('15-25'));
});

test('Plausibilität: manuelle Werte', () => {
  const S = race50(); S.extra.boDist = { 1: 17 }; S.extra.reaction = 0.1;
  const c = checks(S);
  assert.equal(c.errors.length, 2);
});

test('Leere Zusatzwerte bleiben null statt 0', () => {
  const S = race50(); S.kicks = []; S.extra = { reaction: null, kicks: {}, boDist: {}, breaths: {} }; S.setup.optBreath = false;
  const R = compute(S);
  assert.equal(R.st.kicks, null); assert.equal(R.st.reaction, null); assert.equal(R.st.boDist, null); assert.equal(R.laps[0].breaths, null);
});

test('Hinweise ohne negative „schneller als“-Formulierungen', () => {
  const S = race50({ m15: 7.4 }); // langsamer Start
  const R = compute(S);
  const txt = R.hints.map((h) => h.x).join(' ');
  assert.ok(R.hints.some((h) => h.cat === 'Start'));
  assert.doesNotMatch(txt, /−\d[,\d]* s schneller/);
  assert.doesNotMatch(txt, /nur -?\d/);
  assert.equal(diffText(-0.3), '0,30 s schneller als Ziel');
  assert.equal(diffText(0.2), '0,20 s langsamer als Ziel');
});

test('Zusammenfassung enthält neue Werte', () => {
  const S = race50(); S.meta = { ...S.meta, date: '2027-03-07', place: 'Heidelberg' };
  const t = summaryText(S);
  assert.match(t, /Reaktion 0,66/); assert.match(t, /Kicks 4/); assert.match(t, /0–25 m/); assert.match(t, /letzter Zug → Anschlag/); assert.match(t, /Zeitanteile/);
});

test('Kurzbahn 100 m: Wenden, 50er, Kicks je Wende', () => {
  const S = fresh(); Object.assign(S.setup, { D: 100, P: 25, optTurn: false });
  const o = 1;
  S.ev = { start: o, entry: o + 0.9, bo_1: o + 4.5, m15_1: o + 5.9, wall_1: o + 12.4, bo_2: o + 16.0, m15_2: o + 18.4, wall_2: o + 26.0, bo_3: o + 29.6, m15_3: o + 32.1, wall_3: o + 39.8, bo_4: o + 43.5, m15_4: o + 46.0, wall_4: o + 54.0 };
  S.kicks = [o + 13.0, o + 13.5, o + 14.0];
  const R = compute(S);
  assert.equal(R.checks.errors.length, 0);
  assert.equal(R.fifties.length, 2);
  assert.equal(R.laps[1].kicks, 3);
  assert.equal(R.laps[2].kicks, null);
  assert.ok(R.laps[1].turn15 > 0);
  assert.equal(R.sum.parts.length, 3);
});

test('Ereignisliste je nach Setup', () => {
  const st = { ...fresh().setup, D: 50, P: 50, optTurn: true };
  assert.deepEqual(buildEvents(st).map((e) => e.id), ['start', 'entry', 'bo_1', 'm15_1', 'm25_1', 'm5_1', 'wall_1']);
  assert.equal(valid({ D: 100, P: 50, stroke: 'im' }), 'Lagen braucht eine durch 4 teilbare Bahnzahl (z. B. 100 m Kurzbahn, 200/400 m).');
});

test('Vergleich zweier Rennen', () => {
  const a = { ...race50(), id: 'a1' }, b = { ...race50({ wall: 25.6, m5: 22.9 }), id: 'b1' };
  const { rows } = compareRows([a, b]);
  const end = rows.find((r) => r.k === 'Endzeit');
  assert.equal(end.vals[0].toFixed(2), '25.90'); assert.equal(end.vals[1].toFixed(2), '25.60');
  assert.ok(rows.some((r) => r.group === 'Pro 25 m'));
});

test('Export/Import und Zusammenführen', () => {
  const rec = { ...race50(), id: 'x1', savedAt: 10, total: 25.9 };
  const file = JSON.stringify(buildExport([rec, { id: 'kaputt' }], [{ id: 'g1', name: 'HD', D: 50, P: 50, stroke: 'free', T: 25.7, date: '2027-03-07' }]));
  const imp = parseImport(file);
  assert.equal(imp.analyses.length, 1); assert.equal(imp.goals.length, 1); assert.equal(imp.skipped, 1);
  assert.equal(compute(imp.analyses[0]).total.toFixed(2), '25.90');
  const m = mergeById([{ id: 'x1', savedAt: 5 }], imp.analyses);
  assert.equal(m.updated, 1); assert.equal(m.list.length, 1);
  assert.throws(() => parseImport('{"app":"anders"}'), /keine Race-Analyzer-Datei/);
  assert.throws(() => parseImport('nix'), /kein gültiges JSON/);
});

test('Alte Analysen (Prototyp-Format) werden übernommen', () => {
  const old = { id: 'p1', v: 1, setup: { D: 50, P: 50, stroke: 'free', T: 25.7, targets: [25.7], optEntry: true, opt25: true, optTurn: false, fps: 30, slow: 1, custom: false }, ev: { start: 1, wall_1: 27 }, skip: {}, strokes: [5, 6], meta: { date: '2026-12-01', kind: 'Wettkampf', place: 'X' } };
  const S = normalize(old);
  assert.deepEqual(S.breaths, []); assert.equal(S.extra.reaction, null);
  assert.equal(compute(S).total, 26);
});

test('Bildrate schätzen', () => {
  assert.equal(estimateFps(Array(20).fill(1 / 30)), 30);
  assert.equal(estimateFps(Array(20).fill(1 / 240)), 240);
  assert.equal(estimateFps(Array(20).fill(1 / 59.94)), 60);
  assert.equal(estimateFps([0.04]), null);
});
