import { SN, DISTS, fresh, normalize, fmt, fmtD, f1, pct, diffText, parseT, parseNum, nLaps, valid, lapStroke, tpc, buildEvents, genTargets, lapAt, compute, checks, summaryText, compareRows, buildExport, parseImport, mergeById, estimateFps } from './calc.js';
import * as db from './db.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtDate = (s) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : s || '–');
const toast = (m) => { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => (t.style.display = 'none'), 2600); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let S = fresh(), view = 'setup', ARCH = [], GOALS = [], R = null, undo = [];
const st = () => S.setup;
const L = () => nLaps(st());
const tp = (i) => tpc(st(), i);

/* ---------- Speichern des Entwurfs ---------- */
let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(() => db.setKV('draft', JSON.parse(JSON.stringify(S))).catch(() => {}), 250); }
function changed() { save(); renderSetup(); }

/* ---------- Setup ---------- */
function renderGoalSel() {
  const gs = [...GOALS].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  $('goalSel').innerHTML = '<option value="">– kein Ziel gewählt –</option>' + gs.map((g) => `<option value="${esc(g.id)}" ${st().goalId === g.id ? 'selected' : ''}>${esc(g.name || 'Ziel')} · ${g.D} m ${SN[g.stroke]} ${g.P === 50 ? 'LB' : 'KB'}${g.T ? ' · ' + fmt(g.T) : ''}${g.date ? ' · ' + fmtDate(g.date) : ''}</option>`).join('');
  $('goalBox').classList.toggle('hide', !GOALS.length);
}
function renderSetup() {
  const s = st();
  $('dChips').innerHTML = DISTS.map((d) => `<button data-d="${d}" aria-pressed="${!s.custom && s.D === d}">${d}</button>`).join('') + `<button data-d="c" aria-pressed="${s.custom}">Eigene</button>`;
  $('dCustomBox').classList.toggle('hide', !s.custom);
  if (s.custom && document.activeElement !== $('dCustom')) $('dCustom').value = s.D || '';
  $('pChips').innerHTML = [[50, '50 m Langbahn'], [25, '25 m Kurzbahn']].map(([p, l]) => `<button data-p="${p}" aria-pressed="${s.P === p}">${l}</button>`).join('');
  $('sChips').innerHTML = Object.entries(SN).map(([k, l]) => `<button data-s="${k}" aria-pressed="${s.stroke === k}">${l}</button>`).join('');
  $('optEntry').checked = s.optEntry; $('opt25').checked = s.opt25; $('opt25').disabled = s.P !== 50; $('optTurn').checked = s.optTurn; $('optBreath').checked = s.optBreath;
  $('fps').value = s.fpsAuto ? 'auto' : String(s.fps);
  $('fpsInfo').textContent = s.fpsAuto ? `Wird beim Laden des Videos gemessen${s.fps ? ' (zuletzt ' + s.fps + ' fps)' : ''}.` : '';
  $('slow').value = String(s.slow);
  if (document.activeElement !== $('tTime')) $('tTime').value = s.T ? fmt(s.T) : '';
  $('setupErr').textContent = valid(s);
  renderGoalSel();
  renderTargets();
  hdr();
}
function renderTargets() {
  const s = st(), n = valid(s) ? 0 : L();
  if (s.targets.length !== n) s.targets = [];
  if (!s.targets.length) { $('tTable').innerHTML = ''; $('tMsg').textContent = s.T ? 'Tippe „Splits erzeugen“.' : ''; return; }
  let cum = 0;
  const rows = s.targets.map((t, k) => { cum += t || 0; return `<tr><td>Bahn ${k + 1}${s.stroke === 'im' ? ' · ' + SN[lapStroke(s, k + 1)] : ''}<br><span class="small mut">${k * s.P}–${(k + 1) * s.P} m</span></td><td><input class="tgt" data-i="${k}" id="tg${k}" inputmode="decimal" aria-label="Ziel-Split Bahn ${k + 1}" value="${t == null ? '' : f1(t)}"></td><td class="mut">${fmt(cum)}</td></tr>`; }).join('');
  $('tTable').innerHTML = `<thead><tr><th>Abschnitt</th><th>Ziel-Split (s)</th><th>kumuliert</th></tr></thead><tbody>${rows}</tbody>`;
  const sum = s.targets.reduce((a, b) => a + (b || 0), 0);
  $('tMsg').innerHTML = s.T && Math.abs(sum - s.T) > 0.005 ? `<span class="err">Summe ${fmt(sum)} weicht von der Zielzeit ${fmt(s.T)} ab (${diffText(sum - s.T, 'die Zielzeit').replace('als die Zielzeit', '')}).</span>` : `Summe ${fmt(sum)}`;
}
$('v-setup').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const s = st();
  if (b.dataset.d) { if (b.dataset.d === 'c') s.custom = true; else { s.custom = false; s.D = +b.dataset.d; } s.targets = []; s.goalId = null; changed(); }
  else if (b.dataset.p) { s.P = +b.dataset.p; s.targets = []; s.goalId = null; changed(); }
  else if (b.dataset.s) { s.stroke = b.dataset.s; s.targets = []; s.goalId = null; changed(); }
});
$('goalSel').addEventListener('change', (e) => {
  const g = GOALS.find((x) => x.id === e.target.value), s = st();
  if (!g) { s.goalId = null; changed(); return; }
  Object.assign(s, { D: g.D, P: g.P, stroke: g.stroke, T: g.T, custom: !DISTS.includes(g.D), goalId: g.id });
  s.targets = g.T && !valid(s) ? genTargets(s, g.T) : [];
  if (!S.meta.place && g.name) S.meta.place = g.name;
  changed(); toast('Ziel übernommen – Splits erzeugt');
});
$('dCustom').addEventListener('input', (e) => { st().D = parseInt(e.target.value) || 0; st().targets = []; changed(); });
for (const k of ['optEntry', 'opt25', 'optTurn', 'optBreath']) $(k).addEventListener('change', (e) => { st()[k] = e.target.checked; changed(); });
$('fps').addEventListener('change', (e) => { const v = e.target.value; if (v === 'auto') { st().fpsAuto = true; if (vid.src) detectFps(); } else { st().fpsAuto = false; st().fps = +v; } changed(); });
$('slow').addEventListener('change', (e) => { st().slow = +e.target.value; changed(); });
$('tTime').addEventListener('change', (e) => { st().T = parseT(e.target.value); changed(); });
$('genT').addEventListener('click', () => { st().T = parseT($('tTime').value); if (valid(st())) { toast(valid(st())); return; } if (!st().T) { toast('Bitte erst eine Zielzeit eingeben'); return; } st().targets = genTargets(st(), st().T); changed(); });
$('tTable').addEventListener('change', (e) => { const i = e.target.dataset.i; if (i == null) return; st().targets[+i] = parseT(e.target.value); save(); renderTargets(); });
$('toVideo').addEventListener('click', () => { if (valid(st())) { toast(valid(st())); return; } go('video'); });

/* ---------- Video ---------- */
const vid = $('vid');
const hasRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
let frameT = null, detecting = false, samples = [];
const fpsE = () => st().fps || 30;
const vt = () => (hasRVFC && frameT != null && vid.paused && Math.abs(frameT - vid.currentTime) < 1 / fpsE() + 0.005 ? frameT : vid.currentTime || 0);
const rel = (t) => (S.ev.start != null ? (t - S.ev.start) / st().slow : null);
function onFrame(now, meta) { frameT = meta.mediaTime; if (detecting) samples.push(meta.mediaTime); upd(); vid.requestVideoFrameCallback(onFrame); }
if (hasRVFC) vid.requestVideoFrameCallback(onFrame);
$('loadBtn').addEventListener('click', () => $('file').click());
$('changeVid').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (vid.dataset.url) URL.revokeObjectURL(vid.dataset.url);
  const u = URL.createObjectURL(f); vid.dataset.url = u; vid.src = u; vid.load(); frameT = null;
  $('vidEmpty').classList.add('hide'); e.target.value = ''; resetZoom();
});
vid.addEventListener('loadedmetadata', async () => { try { vid.currentTime = 0.001; } catch (e) { /* */ } upd(); if (st().fpsAuto) await detectFps(); });
async function detectFps() {
  if (!hasRVFC || !vid.duration || detecting) { if (!hasRVFC) $('fpsNow').textContent = 'Bildrate: ' + fpsE() + ' fps (manuell)'; return; }
  const t0 = vt(), muted = vid.muted, rate = vid.playbackRate;
  detecting = true; samples = []; $('fpsNow').textContent = 'Bildrate wird erkannt …';
  vid.muted = true; vid.playbackRate = 0.25;
  try { await vid.play(); await sleep(1600); } catch (e) { /* Autoplay blockiert */ }
  vid.pause(); detecting = false; vid.playbackRate = rate; vid.muted = muted;
  try { vid.currentTime = t0; } catch (e) { /* */ }
  const d = []; for (let k = 1; k < samples.length; k++) d.push(samples[k] - samples[k - 1]);
  const f = estimateFps(d);
  if (f) { st().fps = f; save(); $('fpsNow').textContent = `Bildrate erkannt: ${f} fps`; toast(`Bildrate erkannt: ${f} fps`); }
  else $('fpsNow').textContent = `Bildrate: ${fpsE()} fps (nicht erkannt – im Setup wählbar)`;
  renderSetupInfo();
}
const renderSetupInfo = () => { if (view === 'setup') renderSetup(); };
const play = () => { if (!vid.src) { $('file').click(); return; } if (vid.paused) vid.play().catch(() => {}); else vid.pause(); };
const seek = (t) => { if (!vid.src) return; vid.pause(); vid.currentTime = Math.max(0, Math.min(vid.duration || 0, t)); };
const frameStep = (dir) => { const f = fpsE(), k = Math.floor(vt() * f + 0.001); seek((k + dir + 0.5) / f); };
$('bPlay').addEventListener('click', play);
$('bPrev').addEventListener('click', () => frameStep(-1));
$('bNext').addEventListener('click', () => frameStep(1));
$('bBack1').addEventListener('click', () => seek(vt() - 1));
$('bFwd1').addEventListener('click', () => seek(vt() + 1));
$('spd').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; vid.playbackRate = +b.dataset.r; for (const x of $('spd').children) x.setAttribute('aria-pressed', x === b); });
$('scrub').addEventListener('input', (e) => { if (vid.duration) { vid.pause(); vid.currentTime = (e.target.value / 1000) * vid.duration; } });
let raf = 0; const loop = () => { upd(); if (!vid.paused) raf = requestAnimationFrame(loop); };
vid.addEventListener('play', () => { $('bPlay').textContent = '❚❚'; cancelAnimationFrame(raf); if (!hasRVFC) loop(); });
vid.addEventListener('pause', () => { $('bPlay').textContent = '▶︎'; upd(); });
vid.addEventListener('seeked', upd); vid.addEventListener('timeupdate', () => { if (vid.paused) upd(); });

/* Zoom & Verschieben */
const Z = { s: 1, x: 0, y: 0 }, box = $('vidBox'), ptrs = new Map();
let pinch = null, lastTap = 0;
function applyZ() {
  const w = vid.clientWidth, h = vid.clientHeight;
  Z.s = Math.max(1, Math.min(8, Z.s));
  Z.x = Math.min(0, Math.max(w - w * Z.s, Z.x)); Z.y = Math.min(0, Math.max(h - h * Z.s, Z.y));
  vid.style.transform = Z.s > 1 ? `translate(${Z.x}px,${Z.y}px) scale(${Z.s})` : '';
  $('zoomLbl').textContent = f1(Z.s, 1) + '×'; $('zoomLbl').classList.toggle('hide', Z.s <= 1);
}
function zoomAt(s, px, py) { const cx = (px - Z.x) / Z.s, cy = (py - Z.y) / Z.s; Z.s = Math.max(1, Math.min(8, s)); Z.x = px - cx * Z.s; Z.y = py - cy * Z.s; applyZ(); }
function resetZoom() { Z.s = 1; Z.x = 0; Z.y = 0; applyZ(); }
const vidOrigin = () => { const b = box.getBoundingClientRect(), v = vid.getBoundingClientRect(); return { x: v.left - b.left - Z.x, y: v.top - b.top - Z.y }; };
box.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button') || !vid.src) return;
  box.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const o = vidOrigin(), br = box.getBoundingClientRect(); pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), s0: Z.s, mx: (a.x + b.x) / 2 - br.left - o.x, my: (a.y + b.y) / 2 - br.top - o.y, x0: Z.x, y0: Z.y }; }
  if (ptrs.size === 1 && e.pointerType !== 'mouse') { const now = Date.now(); if (now - lastTap < 300) { resetZoom(); lastTap = 0; } else lastTap = now; }
});
box.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2 && pinch) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), s = Math.max(1, Math.min(8, pinch.s0 * d / pinch.d0));
    const br = box.getBoundingClientRect(), o = vidOrigin(), mx = (a.x + b.x) / 2 - br.left - o.x, my = (a.y + b.y) / 2 - br.top - o.y;
    const cx = (pinch.mx - pinch.x0) / pinch.s0, cy = (pinch.my - pinch.y0) / pinch.s0;
    Z.s = s; Z.x = mx - cx * s; Z.y = my - cy * s; applyZ();
  } else if (ptrs.size === 1 && Z.s > 1) { Z.x += dx; Z.y += dy; applyZ(); }
});
const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
box.addEventListener('pointerup', endPtr); box.addEventListener('pointercancel', endPtr);
box.addEventListener('dblclick', resetZoom);
box.addEventListener('wheel', (e) => { if (!vid.src) return; e.preventDefault(); const r = vid.getBoundingClientRect(); zoomAt(Z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left + Z.x, e.clientY - r.top + Z.y); }, { passive: false });
$('zIn').addEventListener('click', () => zoomAt(Z.s * 1.5, vid.clientWidth / 2, vid.clientHeight / 2));
$('zOut').addEventListener('click', () => zoomAt(Z.s / 1.5, vid.clientWidth / 2, vid.clientHeight / 2));
$('zReset').addEventListener('click', resetZoom);
window.addEventListener('resize', applyZ);

/* Anzeige & Marken */
const lapOf = (t) => lapAt(S, t);
const inLap = (arr, lap) => arr.filter((x) => lapOf(x) === lap && (S.ev.start == null || x > S.ev.start)).length;
function upd() {
  const t = vt(), r = rel(t);
  $('tNow').textContent = r != null ? (r < 0 ? '−' : '') + fmt(Math.abs(r)) : fmt(t);
  $('tInfo').textContent = r != null ? 'ab Startsignal' + (st().slow > 1 ? ' (Echtzeit)' : '') : 'Videozeit · Startsignal noch nicht markiert';
  if (vid.duration && document.activeElement !== $('scrub')) $('scrub').value = Math.round((t / vid.duration) * 1000);
  const lap = lapOf(t), n = inLap(S.strokes, lap);
  $('strokeLbl').textContent = `Bahn ${lap} · ${n} ${tp(lap) === 2 ? 'Züge' : 'Zyklen'}`;
  $('strokeWord').textContent = tp(lap) === 2 ? 'Zug' : 'Zyklus';
  $('breathLbl').textContent = `Bahn ${lap} · ${inLap(S.breaths, lap)}`;
  $('kickLbl').textContent = `${lap === 1 ? 'Start' : 'Wende ' + (lap - 1)} · ${inLap(S.kicks, lap)}`;
}
const curEv = () => buildEvents(st()).find((e) => e.id === S.cur);
function advance() { const ev = buildEvents(st()); const i = ev.findIndex((e) => e.id === S.cur); const nx = ev.slice(i + 1).find((e) => S.ev[e.id] == null && !S.skip[e.id]) || ev.find((e) => S.ev[e.id] == null && !S.skip[e.id]); S.cur = nx ? nx.id : null; }
function renderVideo() {
  const ev = buildEvents(st());
  if (S.cur && !ev.find((e) => e.id === S.cur)) S.cur = null;
  if (!S.cur) advance();
  const c = curEv();
  $('nextLbl').textContent = c ? (c.lap > 1 || c.type === 'wall' ? 'Bahn ' + c.lap + ' · ' : '') + c.label : 'Alle Marken gesetzt';
  $('bMark').disabled = !c; $('bSkip').disabled = !c;
  const s = st().stroke;
  $('strokeHelp').textContent = (s === 'im' ? 'Lagen: Freistil/Rücken jede Hand antippen, Brust/Schmetterling einmal pro Zyklus. ' : s === 'free' || s === 'back' ? 'Bei jedem Handeintritt (links und rechts) einmal „Zug“ tippen. ' : 'Einmal pro Zyklus „Zyklus“ tippen (z. B. beim Handeintritt). ') + 'Züge, Atemzüge und Kicks werden automatisch über die Anschläge der richtigen Bahn zugeordnet.';
  $('bBreath').classList.toggle('hide', false);
  const chk = checks(S);
  $('vErr').innerHTML = chk.errors.length ? `<div class="warn"><b>Bitte prüfen</b><ul>${chk.errors.map((e) => `<li>${esc(e.text)}</li>`).join('')}</ul></div>` : '';
  let last = 0;
  $('evList').innerHTML = ev.map((e) => {
    const t = S.ev[e.id], sk = S.skip[e.id];
    const head = e.lap !== last ? `<li class="lapHd">Bahn ${e.lap}${st().stroke === 'im' ? ' · ' + SN[lapStroke(st(), e.lap)] : ''} · ${(e.lap - 1) * st().P}–${e.lap * st().P} m</li>` : ''; last = e.lap;
    const r = t != null ? (e.id === 'start' ? '0,00' : rel(t) != null ? fmt(rel(t)) : 'v ' + fmt(t)) : '';
    return head + `<li class="${e.id === S.cur ? 'cur' : ''} ${chk.bad.has(e.id) ? 'bad' : ''}"><button class="nm" data-sel="${e.id}"><b>${e.label}${chk.bad.has(e.id) ? ' ⚠︎' : ''}</b><span class="small mut">${e.pos != null ? e.pos + ' m' : '&nbsp;'}</span></button><span class="tm ${sk ? 'skip' : ''}">${t != null ? r : sk ? 'übersprungen' : '–'}</span><button class="ic small" data-set="${e.id}" aria-label="${e.label} auf aktuelles Bild setzen">Jetzt</button><button class="ic" data-del="${e.id}" aria-label="${e.label} löschen">✕</button></li>`;
  }).join('');
  renderExtras();
  upd(); hdr();
}
function renderExtras() {
  const n = L(), x = S.extra;
  if (document.activeElement !== $('xReac')) $('xReac').value = x.reaction != null ? f1(x.reaction) : '';
  const cell = (k, i, ph) => { const v = x[k]?.[i]; return `<input data-x="${k}" data-lap="${i}" inputmode="decimal" aria-label="${k} Bahn ${i}" value="${v != null ? (k === 'boDist' ? f1(v, 1) : v) : ''}" placeholder="${ph}">`; };
  let h = `<thead><tr><th>Bahn</th><th>Kicks (${'Start/Wende'})</th><th>Breakout (m)</th>${st().optBreath ? '<th>Atemzüge</th>' : ''}</tr></thead><tbody>`;
  for (let i = 1; i <= n; i++) {
    const kt = inLap(S.kicks, i), bt = inLap(S.breaths, i);
    h += `<tr><td>${i} <span class="small mut">${i === 1 ? 'Start' : 'Wende ' + (i - 1)}</span></td><td>${cell('kicks', i, kt ? kt + ' getippt' : 'leer')}</td><td>${cell('boDist', i, 'leer')}</td>${st().optBreath ? `<td>${cell('breaths', i, bt + ' getippt')}</td>` : ''}</tr>`;
  }
  if (!$('xTable').contains(document.activeElement)) $('xTable').innerHTML = h + '</tbody>';
}
$('xReac').addEventListener('change', (e) => { S.extra.reaction = parseNum(e.target.value); save(); renderVideo(); });
$('xTable').addEventListener('change', (e) => {
  const k = e.target.dataset.x, i = e.target.dataset.lap; if (!k) return;
  const v = parseNum(e.target.value);
  if (v == null) delete S.extra[k][i]; else S.extra[k][i] = k === 'boDist' ? v : Math.round(v);
  save(); e.target.blur(); renderVideo();
});
const needVid = () => { if (!vid.src) { toast('Erst ein Video laden'); return true; } return false; };
$('bMark').addEventListener('click', () => { if (!S.cur || needVid()) return; S.ev[S.cur] = vt(); delete S.skip[S.cur]; advance(); save(); renderVideo(); });
$('bSkip').addEventListener('click', () => { if (!S.cur) return; S.skip[S.cur] = true; delete S.ev[S.cur]; advance(); save(); renderVideo(); });
const tap = (kind, label) => { if (needVid()) return; const t = vt(); S[kind].push(t); S[kind].sort((a, b) => a - b); undo.push({ kind, t }); save(); if (kind === 'strokes') upd(); else renderVideo(); if (label) toast(label); };
$('bStroke').addEventListener('click', () => tap('strokes'));
$('bBreath').addEventListener('click', () => tap('breaths', 'Atmung erfasst'));
$('bKick').addEventListener('click', () => tap('kicks'));
$('bUndo').addEventListener('click', () => {
  let u = undo.pop();
  if (!u && S.strokes.length) u = { kind: 'strokes', t: S.strokes[S.strokes.length - 1] };
  if (!u) { toast('Nichts zum Löschen'); return; }
  const i = S[u.kind].lastIndexOf(u.t); if (i >= 0) S[u.kind].splice(i, 1);
  save(); renderVideo(); toast({ strokes: 'Zug', breaths: 'Atmung', kicks: 'Kick' }[u.kind] + ' gelöscht');
});
$('evList').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sel) { S.cur = b.dataset.sel; const t = S.ev[S.cur]; if (t != null) seek(t); renderVideo(); }
  else if (b.dataset.set) { if (needVid()) return; S.ev[b.dataset.set] = vt(); delete S.skip[b.dataset.set]; if (S.cur === b.dataset.set) advance(); save(); renderVideo(); }
  else if (b.dataset.del) { delete S.ev[b.dataset.del]; delete S.skip[b.dataset.del]; S.cur = b.dataset.del; save(); renderVideo(); }
});
$('toRes').addEventListener('click', () => go('res'));
document.addEventListener('keydown', (e) => {
  if (view !== 'video' || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === ' ') { e.preventDefault(); play(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? seek(vt() - 1) : frameStep(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? seek(vt() + 1) : frameStep(1); }
  else if (k === 'm') $('bMark').click();
  else if (k === 'z') $('bStroke').click();
  else if (k === 'a') $('bBreath').click();
  else if (k === 'k') $('bKick').click();
});

/* ---------- Auswertung ---------- */
const cls = (dl) => (dl == null ? '' : dl > 0.005 ? 'pos' : dl < -0.005 ? 'neg' : '');
const kvBox = (items) => `<div class="kv">${items.filter(Boolean).map(([k, v, u]) => `<div><div class="small mut">${k}</div><div class="num">${v}</div>${u ? `<div class="small mut">${u}</div>` : ''}</div>`).join('')}</div>`;
function renderRes() {
  if (valid(st())) { $('resBody').innerHTML = `<p class="err">${valid(st())}</p>`; $('resBody2').innerHTML = ''; return; }
  R = compute(S);
  const { laps, st: s0, total, P } = R, s = st(), sm = R.sum, fin = R.finish, chk = R.checks;
  const sum = s.targets.length ? s.targets.reduce((a, b) => a + (b || 0), 0) : s.T;
  const dl = total != null && sum ? total - sum : null;
  const marked = Object.keys(S.ev).length;
  let h = chk.errors.length ? `<div class="warn"><b>Unplausible Marken – bitte im Video korrigieren</b><ul>${chk.errors.map((e) => `<li>${esc(e.text)}</li>`).join('')}</ul><div class="small">Solange etwas unplausibel ist, erzeugt die App keine Hinweise. Betroffene Abschnitte sind rot markiert.</div></div>` : '';
  h += `<div class="hero"><div><div class="lab">${s.D} m ${SN[s.stroke]} · ${P === 50 ? 'Langbahn' : 'Kurzbahn'}</div><div class="num">${fmt(total)}</div><div class="lab">Endzeit ab Startsignal</div></div>` +
    `<div><div class="lab">Ziel</div><div class="num">${fmt(sum)}</div><div class="d">${dl != null ? diffText(dl) : '–'}</div></div>` +
    `<div><div class="lab">Start bis 15 m</div><div class="num">${fmt(s0.t15)}</div><div class="lab">${sm.totalStrokes} ${tp(1) === 2 ? 'Züge' : 'Zyklen'} erfasst · ${marked} Marken</div></div></div>`;
  if (!marked) h += `<p class="mut">Noch keine Marken gesetzt. Lade ein Video und markiere mindestens Startsignal, 15 m und die Anschläge.</p>`;
  const pc = (x) => (x == null ? '–' : Math.abs(x) < 0.0005 ? '±0 %' : (x > 0 ? '−' : '+') + f1(Math.abs(x * 100), 1) + ' %');
  h += `<h2>Rennkennzahlen</h2>` + kvBox([
    ['Ø Renntempo', f1(sm.avgV), 'm/s'], ['Ø freies Tempo', f1(sm.avgFree), 'm/s'], ['Stroke Count gesamt', sm.totalStrokes || '–', tp(1) === 2 ? 'Züge' : 'Zyklen'],
    ['Ø Frequenz', f1(sm.avgSR, 1), 'Zyklen/min'], ['Ø Züge/min', f1(sm.avgSPM, 1), ''], ['Ø m/Zyklus', f1(sm.avgDPC), 'm'], ['Ø m/Zug (DPS)', f1(sm.avgDPS), 'm'], ['Ø Stroke Index', f1(sm.avgSI), ''],
    L() > 1 ? ['Ø Wand → 15 m', fmt(sm.avgTurn), ''] : null,
    sm.half ? ['2. Hälfte minus 1. Hälfte', fmtD(sm.half.diff), fmt(sm.half.h1) + ' / ' + fmt(sm.half.h2) + (L() === 1 ? ' (0–25 / 25–50 m)' : '')] : null,
    ['Tempoabfall frei', pc(sm.vDrop), sm.dropBasis || ''], ['Frequenzabfall', pc(sm.srDrop), ''], ['m/Zyklus-Abfall', pc(sm.dpcDrop), ''],
    sm.totalBreaths != null ? ['Atemzüge gesamt', sm.totalBreaths, ''] : null
  ]);
  if (sm.parts && total) h += `<h3>Wo die Zeit hingeht</h3><div class="bars parts">` + sm.parts.map((p) => `<div class="r"><span class="small">${p.k}</span><div class="tr0"><i style="left:0;width:${Math.max(0, Math.min(100, p.share * 100))}%;background:var(--pool)"></i></div><span style="text-align:right;font-weight:600">${fmt(p.v)} · ${pct(p.share)}</span></div>`).join('') + `</div>`;
  h += `<h2>Wo liegt das Potenzial?</h2>`;
  if (chk.errors.length) h += `<p class="mut">Hinweise erscheinen, sobald alle Marken plausibel sind.</p>`;
  else h += R.hints.length ? R.hints.map((x) => `<div class="hint"><span class="sec">≈${f1(x.sec, x.sec < 0.1 ? 2 : 1)} s</span><b>${esc(x.t)}</b><div>${esc(x.x)}</div></div>`).join('') + `<p class="small mut">Heuristik auf Basis deiner Marken; die Sekunden sind grobe Schätzungen, Richtwerte sind keine festen Normen.</p>` : `<p class="mut">${marked > 3 ? 'Keine klare Schwachstelle in den markierten Daten.' : 'Für Hinweise braucht es Startsignal, 15-m-Marken und Anschläge (und für Zugwerte die Züge).'}</p>`;
  h += `<h2>Splits</h2><div class="scroll"><table class="stack"><thead><tr><th>Bahn</th><th>Split</th><th>Zwischenzeit</th><th>Ziel</th><th>Δ</th></tr></thead><tbody>` +
    laps.map((l) => `<tr><td>${l.i}${s.stroke === 'im' ? ' ' + SN[l.stroke] : ''} <span class="small mut">${l.i * P} m</span></td><td>${fmt(l.split)}</td><td>${fmt(l.cum)}</td><td>${fmt(l.tg)}</td><td class="${cls(l.delta)}">${fmtD(l.delta)}</td></tr>`).join('') + `</tbody></table></div>`;
  if (R.fifties.length) h += `<h3>Pro 50 m</h3><div class="scroll"><table class="stack"><thead><tr><th>50 m</th><th>Split</th><th>Zwischenzeit</th><th>Ziel</th><th>Δ</th></tr></thead><tbody>` + R.fifties.map((f) => `<tr><td>${f.k * 50} m</td><td>${fmt(f.split)}</td><td>${fmt(f.cum)}</td><td>${fmt(f.tg)}</td><td class="${cls(f.delta)}">${fmtD(f.delta)}</td></tr>`).join('') + `</tbody></table></div>`;
  if (R.quarters.length) h += `<h3>Pro 25 m</h3><div class="scroll"><table class="stack"><thead><tr><th>Abschnitt</th><th>Split</th><th>Zwischenzeit</th><th>Ø m/s</th><th>frei m/s</th><th>Tipps</th><th>Frequenz Zyk/min</th><th>m/Zyklus</th></tr></thead><tbody>` +
    R.quarters.map((q) => `<tr><td>${q.from}–${q.to} m</td><td>${fmt(q.split)}</td><td>${fmt(q.cum)}</td><td>${f1(q.v)}</td><td>${f1(q.vFree)}</td><td>${q.count || '–'}</td><td>${f1(q.sr, 1)}</td><td>${f1(q.dpc)}</td></tr>`).join('') + `</tbody></table></div><p class="small mut">Erste 25 m enthalten den Start bzw. die Wende. „frei“ = 15→25 m bzw. 25 m → 5-m-Marke/Wand. Frequenz ab Breakout bzw. ab 25 m.</p>`;
  const dLaps = laps.filter((l) => l.delta != null);
  if (dLaps.length) { const mx = Math.max(0.3, ...dLaps.map((l) => Math.abs(l.delta))); h += `<h3>Abweichung vom Ziel je Bahn</h3><div class="bars">` + dLaps.map((l) => { const w = (Math.abs(l.delta) / mx) * 50; return `<div class="r"><span class="small">Bahn ${l.i}</span><div class="tr0"><i style="${l.delta > 0 ? 'left:50%' : 'right:50%'};width:${w}%;background:var(${l.delta > 0 ? '--bad' : '--good'})"></i><em></em></div><span class="${cls(l.delta)}" style="text-align:right;font-weight:600">${fmtD(l.delta)}</span></div>`; }).join('') + `<p class="small mut">Links (grün) schneller, rechts (rot) langsamer als geplant.</p></div>`; }
  $('resBody').innerHTML = h;

  let h2 = `<h2>Start &amp; Wenden</h2>` + kvBox([
    ['Reaktionszeit (manuell)', s0.reaction != null ? f1(s0.reaction) : '–', s0.reaction != null ? 's' : 'nicht erfasst'],
    ['Startsignal → Eintauchen', fmt(s0.reac)], ['Startsignal → Breakout', fmt(s0.bo)], ['Unterwasser (Eintauchen → Breakout)', fmt(s0.uw)],
    ['Kicks nach Start', s0.kicks ?? '–', s0.kicks == null ? 'nicht erfasst' : ''], ['Breakout-Distanz', s0.boDist != null ? f1(s0.boDist, 1) + ' m' : '–', s0.boDist != null ? 'geschätzt' : 'nicht erfasst'],
    s0.uwV != null ? ['Ø Tempo bis Breakout', f1(s0.uwV), 'm/s inkl. Flug'] : null,
    ['Start bis 15 m', fmt(s0.t15)], P === 50 ? ['Start bis 25 m', fmt(s0.t25)] : null
  ]);
  const tl = laps.filter((l) => l.i > 1);
  if (tl.length) h2 += `<div class="scroll mt10"><table class="stack"><thead><tr><th>Wende vor Bahn</th><th>5 m rein</th><th>Wand → Breakout</th><th>10 m raus</th><th>Wand → 15 m</th><th>5 rein / 10 raus</th><th>Kicks</th><th>Breakout (m)</th><th>UW-Tempo m/s</th></tr></thead><tbody>` +
    tl.map((l) => `<tr><td>${l.i} <span class="small mut">bei ${(l.i - 1) * P} m</span></td><td>${fmt(l.tIn)}</td><td>${fmt(l.boT)}</td><td>${fmt(l.tOut)}</td><td>${fmt(l.turn15)}</td><td>${fmt(l.turn510)}</td><td>${l.kicks ?? '–'}</td><td>${l.boDist != null ? f1(l.boDist, 1) : '–'}</td><td>${f1(l.uwV)}</td></tr>`).join('') + `</tbody></table></div>`;
  h2 += `<p class="small mut">Kicks werden oft wegen Spiegelung nicht erkannt – „–“ heißt nicht erfasst, nicht null.</p>`;
  h2 += `<h2>Zielanschlag</h2>` + kvBox([
    ['Letzte 5 m', fmt(fin.fin), fin.fin == null ? '5-m-Marke im Setup aktivieren' : ''], ['Letzter Zug → Anschlag', fmt(fin.glide), 'Gleitphase'],
    ['Letzte Atmung → Anschlag', fmt(fin.lastBreath), fin.lastBreath == null ? 'Atmung tippen' : ''], ['Züge nach letzter Atmung', fin.strokesAfterBreath ?? '–', '']
  ]);
  h2 += `<h2>Zug-Kennzahlen je Bahn</h2><div class="scroll"><table class="stack"><thead><tr><th>Bahn</th><th>Ø Tempo m/s</th><th>Frei m/s</th><th>Frei (Zeit)</th><th>Stroke Count</th><th>Zyklen</th><th>Frequenz Zyk/min</th><th>Züge/min</th><th>Tempo s/Zyklus</th><th>m/Zug (DPS)</th><th>m/Zyklus</th><th>Stroke Index</th><th>Atemzüge</th></tr></thead><tbody>` +
    laps.map((l) => `<tr><td>${l.i}${l.freeDist ? ` <span class="small mut">${l.freeDist} m frei</span>` : ''}</td><td>${f1(l.avgV)}</td><td>${f1(l.vFree)}</td><td>${fmt(l.freeT)}</td><td>${l.count || '–'}</td><td>${l.count ? f1(l.cyc, 1) : '–'}</td><td>${f1(l.sr, 1)}</td><td>${f1(l.spm, 1)}</td><td>${f1(l.tcyc)}</td><td>${f1(l.dps)}</td><td>${f1(l.dpc)}</td><td>${f1(l.si)}</td><td>${l.breaths ?? '–'}</td></tr>`).join('') + `</tbody></table></div>` +
    `<p class="small mut">Ø Tempo = Bahnlänge ÷ Split (inkl. Start/Wende). Frei = ab 15 m (bzw. 10 m) bis Wand oder 5-m-Marke. Stroke Count = alle Tipps der Bahn. Frequenz aus den Tipps nach dem Breakout (${tp(1) === 2 ? '2 Züge = 1 Zyklus' : '1 Tipp = 1 Zyklus'}). m/Zyklus = freies Tempo ÷ Frequenz, m/Zug = m/Zyklus ÷ Züge pro Zyklus. Stroke Index = Tempo × m/Zyklus (höher = effizienter).</p>`;
  if (R.segs.length) h2 += `<h2>Abschnitte</h2><div class="scroll"><table class="stack"><thead><tr><th>Abschnitt</th><th>Zeit</th><th>m/s</th><th>Tipps</th><th>Frequenz Zyk/min</th><th>m/Zyklus</th></tr></thead><tbody>` + R.segs.map((sg) => `<tr class="${chk.badSeg.has(sg.from + '-' + sg.to) ? 'bad' : ''}"><td>${sg.from}–${sg.to} m${chk.badSeg.has(sg.from + '-' + sg.to) ? ' ⚠︎' : ''}</td><td>${fmt(sg.dt)}</td><td>${f1(sg.v)}</td><td>${sg.taps || '–'}</td><td>${f1(sg.sr, 1)}</td><td>${f1(sg.dpc)}</td></tr>`).join('') + `</tbody></table></div><p class="small mut">Jeder Abschnitt zwischen zwei markierten Distanzmarken. Frequenz braucht mindestens 3 Tipps im Abschnitt.</p>`;
  $('resBody2').innerHTML = h2;
  drawChart();
  $('mDate').value = S.meta.date || todayStr(); $('mKind').value = S.meta.kind || 'Wettkampf'; $('mPlace').value = S.meta.place || ''; $('mNotes').value = S.meta.notes || '';
  $('saveMsg').textContent = S.meta.id ? 'Diese Analyse ist gespeichert – Speichern überschreibt sie.' : '';
}

/* Pacing-Grafik mit Hover */
const chart = $('chart'), tip = $('tip');
let cm = 'v', chartPts = [];
const CMT = { v: 'Tempo je markiertem Abschnitt (m/s) über die Strecke. Gestrichelt: Zieltempo je Bahn.', sr: 'Zugfrequenz je Abschnitt (Zyklen/min). Braucht mindestens 3 Zug-Tipps im Abschnitt.', dpc: 'Strecke pro Zyklus je Abschnitt (m). Sinkt sie, wird der Zug kürzer.' };
function drawChart() {
  if (!R || view !== 'res') return;
  const W = chart.clientWidth || 320, H = 240, pl = 40, pr = 12, pt = 14, pb = 30;
  chart.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const D = st().D, P = st().P, bad = R.checks.badSeg;
  const segs = R.segs.filter((s) => s[cm] != null && !bad.has(s.from + '-' + s.to)).map((s) => ({ ...s, val: s[cm] }));
  const tv = cm === 'v' ? R.laps.map((l) => (l.tg ? P / l.tg : null)) : [];
  const vals = segs.map((s) => s.val).concat(tv.filter(Boolean));
  chartPts = [];
  if (!vals.length) { chart.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" opacity=".6" font-size="14">Noch keine Abschnitte markiert</text>`; return; }
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = Math.max(0.05, (hi - lo) * 0.15); lo = Math.max(0, lo - pad); hi = hi + pad;
  const x = (m) => pl + (m / D) * (W - pl - pr), y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + ((hi - lo) * k) / 4; g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--mut)">${f1(v, cm === 'sr' ? 0 : 1)}</text>`; }
  const step = D <= 100 ? 25 : D <= 200 ? 50 : D <= 400 ? 100 : D <= 800 ? 200 : 500;
  for (let m = 0; m <= D; m += step) g += `<text x="${x(m)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="var(--mut)">${m}</text>`;
  for (let i = 1; i < R.n; i++) g += `<line x1="${x(i * P)}" x2="${x(i * P)}" y1="${pt}" y2="${H - pb}" stroke="var(--mut)" stroke-dasharray="2 4" opacity=".6"/>`;
  tv.forEach((v, k) => { if (v) g += `<line x1="${x(k * P)}" x2="${x((k + 1) * P)}" y1="${y(v)}" y2="${y(v)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4" opacity=".55"/>`; });
  let path = ''; segs.forEach((s, k) => { path += (k ? 'L' : 'M') + x(s.from) + ',' + y(s.val) + 'L' + x(s.to) + ',' + y(s.val); });
  g += `<path d="${path}" fill="none" stroke="var(--pool)" stroke-width="2" stroke-linejoin="round"/>`;
  const unit = { v: 'm/s', sr: 'Zyk/min', dpc: 'm/Zyklus' }[cm];
  segs.forEach((s) => {
    const lap = R.laps.find((l) => s.from >= (l.i - 1) * P && s.to <= l.i * P), tvv = cm === 'v' && lap && lap.tg ? P / lap.tg : null;
    const c = tvv == null ? 'var(--pool)' : s.val >= tvv ? 'var(--good)' : 'var(--bad)', cx = (x(s.from) + x(s.to)) / 2, cy = y(s.val);
    g += `<circle cx="${cx}" cy="${cy}" r="5" fill="${c}" stroke="var(--card)" stroke-width="2"/>`;
    chartPts.push({ cx, cy, x0: x(s.from), x1: x(s.to), t: `${s.from}–${s.to} m: ${f1(s.val, cm === 'sr' ? 1 : 2)} ${unit}${tvv ? ' · Ziel ' + f1(tvv) : ''}` });
  });
  const ls = segs[segs.length - 1]; if (ls) g += `<text x="${Math.min(x(ls.to) - 4, W - pr)}" y="${y(ls.val) - 10}" text-anchor="end" font-size="13" font-weight="600" fill="var(--pool)">Ist</text>`;
  const lt = tv.findLastIndex((v) => v); if (lt >= 0) g += `<text x="${x((lt + 1) * P) - 4}" y="${y(tv[lt]) + 16}" text-anchor="end" font-size="12" fill="var(--mut)">Ziel</text>`;
  g += `<line id="cross" x1="0" x2="0" y1="${pt}" y2="${H - pb}" stroke="var(--ink)" opacity="0"/>`;
  chart.innerHTML = g;
}
function chartHover(e) {
  if (!chartPts.length) return;
  const r = chart.getBoundingClientRect(), px = e.clientX - r.left;
  const p = chartPts.find((q) => px >= q.x0 && px <= q.x1) || chartPts.reduce((a, b) => (Math.abs(b.cx - px) < Math.abs(a.cx - px) ? b : a));
  tip.textContent = p.t; tip.classList.remove('hide');
  tip.style.left = Math.max(70, Math.min(r.width - 70, p.cx)) + 12 + 'px'; tip.style.top = p.cy + 12 + 'px';
  const c = chart.querySelector('#cross'); if (c) { c.setAttribute('x1', p.cx); c.setAttribute('x2', p.cx); c.setAttribute('opacity', '.3'); }
}
chart.addEventListener('pointermove', chartHover); chart.addEventListener('pointerdown', chartHover);
chart.addEventListener('pointerleave', () => { tip.classList.add('hide'); const c = chart.querySelector('#cross'); if (c) c.setAttribute('opacity', '0'); });
const ro = new ResizeObserver(() => drawChart()); ro.observe(chart);
$('cm').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; cm = b.dataset.m; for (const x of $('cm').children) x.setAttribute('aria-pressed', x === b); $('cmTxt').textContent = CMT[cm]; drawChart(); });

/* Speichern, Kopieren, Teilen */
function readMeta() { S.meta.date = $('mDate').value || todayStr(); S.meta.kind = $('mKind').value; S.meta.place = $('mPlace').value.trim(); S.meta.notes = $('mNotes').value.trim(); }
for (const id of ['mDate', 'mKind', 'mPlace', 'mNotes']) $(id).addEventListener('change', () => { readMeta(); save(); });
function record() {
  const r = R || compute(S);
  if (!S.meta.id) S.meta.id = newId('a');
  return { id: S.meta.id, v: 2, savedAt: Date.now(), setup: structuredClone(S.setup), ev: { ...S.ev }, skip: { ...S.skip }, strokes: [...S.strokes], breaths: [...S.breaths], kicks: [...S.kicks], extra: structuredClone(S.extra), meta: { date: S.meta.date, kind: S.meta.kind, place: S.meta.place, notes: S.meta.notes }, total: r.total ?? null };
}
$('bSave').addEventListener('click', async () => {
  if (valid(st())) return; readMeta();
  const rec = record();
  try { await db.put('analyses', rec); $('saveMsg').textContent = (await db.persistent()) ? 'Gespeichert auf diesem Gerät.' : 'Gespeichert – aber nur bis die App geschlossen wird (Speicher nicht verfügbar).'; toast('Gespeichert'); }
  catch (e) { $('saveMsg').textContent = 'Speichern fehlgeschlagen: ' + e.message; }
  save(); await loadArch(); db.askPersist();
});
$('bCopy').addEventListener('click', async () => {
  readMeta(); const t = summaryText(S, R);
  try { await navigator.clipboard.writeText(t); toast('Kopiert'); }
  catch (e) { const a = $('copyFb'); a.classList.remove('hide'); a.value = t; a.select(); toast('Text markiert – bitte manuell kopieren'); }
});
async function shareFile(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.share) {
    try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared'; } }
    catch (e) { if (e.name === 'AbortError') return 'abort'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return 'download';
}
const fileStamp = () => todayStr();
$('bShareOne').addEventListener('click', async () => {
  if (valid(st())) return; readMeta();
  const rec = record(); await db.put('analyses', rec); await loadArch();
  const s = st(), r = await shareFile(buildExport([rec], []), `race-${s.D}${s.stroke}-${(S.meta.date || fileStamp())}.json`);
  if (r !== 'abort') toast(r === 'shared' ? 'Geteilt' : 'Datei gespeichert (Downloads)');
});

/* ---------- Archiv ---------- */
let filt = 'all', aTab = 'list', pendingRm = null, cmpSel = [], editGoal = null;
async function loadArch() {
  ARCH = (await db.all('analyses').catch(() => [])).sort((a, b) => (b.meta?.date || '').localeCompare(a.meta?.date || '') || (b.savedAt || 0) - (a.savedAt || 0));
  GOALS = await db.all('goals').catch(() => []);
  $('archSrc').textContent = (await db.persistent()) ? 'Gespeichert nur auf diesem Gerät. Übertragen: Archiv → Daten → Exportieren.' : 'Speicher nicht verfügbar (privater Modus?) – Analysen gehen beim Schließen verloren.';
  if (view === 'arch') renderArchTab();
  renderGoalSel();
}
const grpKey = (a) => `${a.setup.D}|${a.setup.stroke}|${a.setup.P}`;
const grpLabel = (k) => { const [D, s, P] = k.split('|'); return `${D} m ${SN[s]} · ${+P === 50 ? 'Langbahn' : 'Kurzbahn'}`; };
const arLabel = (a) => `${fmtDate(a.meta?.date)}${a.meta?.place ? ' · ' + a.meta.place : ''}${a.meta?.kind === 'Training' ? ' · Training' : ''}`;
function renderArchTab() {
  for (const b of $('aTabs').children) b.setAttribute('aria-pressed', b.dataset.a === aTab);
  for (const p of document.querySelectorAll('.apane')) p.classList.toggle('hide', p.id !== 'a-' + aTab);
  ({ list: renderList, cmp: renderCmp, prog: renderProg, goals: renderGoals, data: renderData })[aTab]();
}
$('aTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; aTab = b.dataset.a; renderArchTab(); });
function renderList() {
  const ds = [...new Set(ARCH.map((a) => a.setup.D))].sort((a, b) => a - b);
  $('fChips').innerHTML = ARCH.length ? `<button data-f="all" aria-pressed="${filt === 'all'}">Alle</button>` + ds.map((d) => `<button data-f="${d}" aria-pressed="${String(filt) === String(d)}">${d} m</button>`).join('') : '';
  const list = ARCH.filter((a) => filt === 'all' || a.setup.D === +filt);
  $('archList').innerHTML = list.length ? list.map((a) => `<div class="ai"><button class="main" data-open="${esc(a.id)}"><span class="num">${fmt(a.total)}</span> <b>${a.setup.D} m ${SN[a.setup.stroke] || ''}</b> · ${a.setup.P === 50 ? 'LB' : 'KB'}<br><span class="small mut">${esc(fmtDate(a.meta?.date))} · ${esc(a.meta?.kind)}${a.meta?.place ? ' · ' + esc(a.meta.place) : ''}${a.setup.T ? ' · Ziel ' + fmt(a.setup.T) : ''}</span></button><button class="ic" data-rm="${esc(a.id)}" aria-label="Analyse löschen">✕</button></div>`).join('') : '<p class="mut">Noch keine gespeicherten Analysen.</p>';
}
$('fChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; filt = b.dataset.f; renderList(); });
$('archList').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) { const a = ARCH.find((x) => x.id === b.dataset.open); if (!a) return; S = normalize(a); S.meta.id = a.id; S.cur = null; undo = []; save(); go('res'); toast('Analyse geladen – zum Korrigieren das Video neu laden'); }
  else if (b.dataset.rm) {
    if (pendingRm !== b.dataset.rm) { pendingRm = b.dataset.rm; b.textContent = 'Löschen?'; b.style.width = 'auto'; return; }
    const id = b.dataset.rm; pendingRm = null; await db.del('analyses', id); if (S.meta.id === id) S.meta.id = null; cmpSel = cmpSel.filter((x) => x !== id); await loadArch(); toast('Gelöscht');
  }
});
$('bNew').addEventListener('click', () => {
  const k = st(); S = fresh(); undo = [];
  S.setup = { ...S.setup, D: k.D, P: k.P, stroke: k.stroke, T: k.T, targets: [...k.targets], optEntry: k.optEntry, opt25: k.opt25, optTurn: k.optTurn, optBreath: k.optBreath, fps: k.fps, fpsAuto: k.fpsAuto, slow: k.slow, custom: k.custom, goalId: k.goalId };
  save(); go('setup'); toast('Neue Analyse – Einstellungen übernommen');
});

/* Vergleich */
function groupsSel(sel, keep) {
  const keys = [...new Set(ARCH.map(grpKey))].sort();
  const cnt = (k) => ARCH.filter((a) => grpKey(a) === k).length;
  const cur = keys.includes(sel.value) ? sel.value : keep && keys.includes(keep) ? keep : keys.find((k) => cnt(k) >= 2) || keys[0] || '';
  sel.innerHTML = keys.length ? keys.map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${grpLabel(k)} (${cnt(k)})</option>`).join('') : '<option value="">– noch keine Analysen –</option>';
  return cur;
}
function renderCmp() {
  const g = groupsSel($('cmpGroup'));
  const list = ARCH.filter((a) => grpKey(a) === g).sort((a, b) => (a.meta?.date || '').localeCompare(b.meta?.date || ''));
  cmpSel = cmpSel.filter((id) => list.some((a) => a.id === id));
  $('cmpPick').innerHTML = list.length ? list.map((a) => `<label class="pick"><input type="checkbox" data-c="${esc(a.id)}" ${cmpSel.includes(a.id) ? 'checked' : ''}><span><b>${fmt(a.total)}</b> · ${esc(arLabel(a))}${cmpSel[0] === a.id ? ' <span class="badge">Referenz</span>' : ''}</span></label>`).join('') : '<p class="mut">Noch keine gespeicherten Analysen.</p>';
  const sel = cmpSel.map((id) => list.find((a) => a.id === id)).filter(Boolean);
  if (sel.length < 2) { $('cmpOut').innerHTML = list.length >= 2 ? '<p class="mut">Mindestens zwei Analysen auswählen.</p>' : list.length ? '<p class="mut">Für diese Strecke gibt es erst eine Analyse.</p>' : ''; return; }
  const { rows } = compareRows(sel);
  const fmtK = (v, kind) => (v == null ? '–' : kind === 'time' ? fmt(v) : kind === 'num' ? f1(v) : kind === 'num1' ? f1(v, 1) : kind === 'diff' ? fmtD(v) : String(v));
  const fmtDelta = (d, kind) => (kind === 'time' || kind === 'diff' ? fmtD(d) : kind === 'int' ? (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d) : (d > 0 ? '+' : d < 0 ? '−' : '±') + f1(Math.abs(d), kind === 'num1' ? 1 : 2));
  let h = `<div class="scroll mt16"><table class="cmp"><thead><tr><th>Kennzahl</th>${sel.map((a, i) => `<th>${esc(fmtDate(a.meta?.date))}${a.meta?.place ? '<br>' + esc(a.meta.place) : ''}${i === 0 ? '<br>Referenz' : ''}</th>`).join('')}</tr></thead><tbody>`;
  let grp = '';
  for (const r of rows) {
    if (r.group !== grp) { grp = r.group; h += `<tr class="grp"><td colspan="${sel.length + 1}">${grp}</td></tr>`; }
    const ref = r.vals[0];
    h += `<tr><td>${r.k}</td>` + r.vals.map((v, i) => {
      if (i === 0 || v == null || ref == null) return `<td>${fmtK(v, r.kind)}</td>`;
      const d = v - ref, eps = r.kind === 'int' ? 0.5 : 0.005;
      const c = Math.abs(d) < eps || !r.better ? '' : (r.better === 'low' ? d < 0 : d > 0) ? 'neg' : 'pos';
      return `<td class="${c}">${fmtK(v, r.kind)}<small>${fmtDelta(d, r.kind)}</small></td>`;
    }).join('') + `</tr>`;
  }
  $('cmpOut').innerHTML = h + `</tbody></table></div><p class="small mut">Δ = Unterschied zur Referenz. Grün = besser, rot = schlechter. Frequenz, Kicks und Stroke Count werden nicht bewertet, nur verglichen.</p>`;
}
$('cmpGroup').addEventListener('change', () => { cmpSel = []; renderCmp(); });
$('cmpPick').addEventListener('change', (e) => { const id = e.target.dataset.c; if (!id) return; cmpSel = e.target.checked ? [...cmpSel, id] : cmpSel.filter((x) => x !== id); renderCmp(); });

/* Verlauf & Bestwerte */
function renderProg() {
  const g = groupsSel($('progGroup'));
  const list = ARCH.filter((a) => grpKey(a) === g && a.total != null).sort((a, b) => (a.meta?.date || '').localeCompare(b.meta?.date || '') || (a.savedAt || 0) - (b.savedAt || 0));
  if (!list.length) { $('progOut').innerHTML = '<p class="mut">Für diese Strecke gibt es noch keine Analyse mit Endzeit.</p>'; return; }
  const Rs = list.map((a) => compute(normalize(a)));
  const best = (f, lowBetter = true) => { let bi = -1, bv = null; Rs.forEach((r, i) => { const v = f(r); if (v != null && (bv == null || (lowBetter ? v < bv : v > bv))) { bv = v; bi = i; } }); return bi >= 0 ? { v: bv, a: list[bi] } : null; };
  const bt = best((r) => r.total);
  const items = [['Bestzeit', bt, fmt], ['Start bis 15 m', best((r) => r.st.t15), fmt], ['Start bis 25 m', best((r) => r.st.t25), fmt], ['Schnellste Wende (Wand → 15 m)', best((r) => { const t = r.laps.slice(1).map((l) => l.turn15).filter((x) => x != null); return t.length ? Math.min(...t) : null; }), fmt],
    ['Letzte 5 m', best((r) => r.finish.fin), fmt], ['Höchstes freies Tempo', best((r) => { const t = r.laps.map((l) => l.vFree).filter((x) => x != null); return t.length ? Math.max(...t) : null; }, false), (v) => f1(v) + ' m/s'],
    ['Bester Ø m/Zyklus', best((r) => r.sum.avgDPC, false), (v) => f1(v) + ' m']].filter(([, b]) => b);
  let h = `<h3>Bestwerte</h3><div class="kv">` + items.map(([k, b, f]) => `<div><div class="small mut">${k}</div><div class="num">${f(b.v)}</div><div class="small mut">${esc(arLabel(b.a))}</div></div>`).join('') + `</div>`;
  h += `<h3>Verlauf der Endzeit</h3><div class="card chartbox"><svg id="progChart" role="img" aria-label="Endzeiten über alle Rennen" style="width:100%;height:220px;display:block"></svg><div id="ptip" class="tip hide"></div></div>`;
  h += `<div class="scroll mt10"><table class="stack"><thead><tr><th>Datum</th><th>Endzeit</th><th>Δ Bestzeit</th><th>15 m</th><th>Ø Frequenz</th><th>Ø m/Zyklus</th></tr></thead><tbody>` +
    list.map((a, i) => { const r = Rs[i], isB = bt && a.id === bt.a.id; return `<tr class="${isB ? 'best' : ''}"><td>${esc(arLabel(a))}${isB ? '<span class="badge">Bestzeit</span>' : ''}</td><td>${fmt(r.total)}</td><td>${isB ? '–' : fmtD(r.total - bt.v)}</td><td>${fmt(r.st.t15)}</td><td>${f1(r.sum.avgSR, 1)}</td><td>${f1(r.sum.avgDPC)}</td></tr>`; }).join('') + `</tbody></table></div>`;
  const goal = GOALS.find((x) => `${x.D}|${x.stroke}|${x.P}` === g && x.T);
  $('progOut').innerHTML = h;
  drawProg(list, Rs, goal);
}
function drawProg(list, Rs, goal) {
  const svg = $('progChart'), ptip = $('ptip'); if (!svg) return;
  const W = svg.clientWidth || 320, H = 220, pl = 50, pr = 16, pt = 16, pb = 34;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const vals = Rs.map((r) => r.total).concat(goal ? [goal.T] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = Math.max(0.2, (hi - lo) * 0.15); lo -= pad; hi += pad;
  const n = list.length, x = (i) => (n === 1 ? (pl + W - pr) / 2 : pl + (i / (n - 1)) * (W - pl - pr)), y = (v) => pt + ((v - lo) / (hi - lo)) * (H - pt - pb);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + ((hi - lo) * k) / 4; g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--mut)">${fmt(v)}</text>`; }
  if (goal) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(goal.T)}" y2="${y(goal.T)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4" opacity=".55"/><text x="${W - pr}" y="${y(goal.T) - 6}" text-anchor="end" font-size="12" fill="var(--mut)">Ziel ${fmt(goal.T)}</text>`;
  g += `<path d="${list.map((a, i) => (i ? 'L' : 'M') + x(i) + ',' + y(Rs[i].total)).join('')}" fill="none" stroke="var(--pool)" stroke-width="2"/>`;
  const pts = [];
  list.forEach((a, i) => { const cx = x(i), cy = y(Rs[i].total); pts.push({ cx, cy, t: `${arLabel(a)}: ${fmt(Rs[i].total)}` }); g += `<circle cx="${cx}" cy="${cy}" r="5" fill="var(--pool)" stroke="var(--card)" stroke-width="2"/>`; if (n <= 8 || i === 0 || i === n - 1) g += `<text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--mut)">${esc(fmtDate(a.meta?.date).slice(0, 5))}</text>`; });
  g += `<text x="${pl}" y="${pt - 4}" font-size="11" fill="var(--mut)">schneller ↑</text>`;
  svg.innerHTML = g;
  const hov = (e) => { const r = svg.getBoundingClientRect(), px = e.clientX - r.left; const p = pts.reduce((a, b) => (Math.abs(b.cx - px) < Math.abs(a.cx - px) ? b : a)); ptip.textContent = p.t; ptip.classList.remove('hide'); ptip.style.left = Math.max(80, Math.min(r.width - 80, p.cx)) + 12 + 'px'; ptip.style.top = p.cy + 12 + 'px'; };
  svg.onpointermove = hov; svg.onpointerdown = hov; svg.onpointerleave = () => ptip.classList.add('hide');
}
$('progGroup').addEventListener('change', renderProg);

/* Ziele */
$('gS').innerHTML = Object.entries(SN).map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
function renderGoals() {
  const gs = [...GOALS].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  $('goalList').innerHTML = gs.length ? gs.map((g) => `<div class="ai"><div class="main"><span class="num">${fmt(g.T)}</span> <b>${g.D} m ${SN[g.stroke]}</b> · ${g.P === 50 ? 'LB' : 'KB'}<br><span class="small mut">${esc(g.name || 'Ziel')}${g.date ? ' · ' + fmtDate(g.date) : ''}</span></div><button data-ge="${esc(g.id)}">Ändern</button><button class="ic" data-grm="${esc(g.id)}" aria-label="Ziel löschen">✕</button></div>`).join('') : '<p class="mut">Noch keine Ziele.</p>';
  fillGoalForm();
}
function fillGoalForm() {
  const g = editGoal ? GOALS.find((x) => x.id === editGoal) : null;
  $('gTitle').textContent = g ? 'Ziel ändern' : 'Neues Ziel';
  $('gName').value = g?.name || ''; $('gDate').value = g?.date || ''; $('gD').value = g?.D || ''; $('gP').value = String(g?.P || 50); $('gS').value = g?.stroke || 'free'; $('gT').value = g?.T ? fmt(g.T) : ''; $('gErr').textContent = '';
  $('gCancel').classList.toggle('hide', !g);
}
$('goalList').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ge) { editGoal = b.dataset.ge; fillGoalForm(); $('gName').focus(); }
  else if (b.dataset.grm) {
    if (pendingRm !== b.dataset.grm) { pendingRm = b.dataset.grm; b.textContent = 'Löschen?'; b.style.width = 'auto'; return; }
    pendingRm = null; await db.del('goals', b.dataset.grm); if (st().goalId === b.dataset.grm) st().goalId = null; await loadArch(); toast('Ziel gelöscht');
  }
});
$('gCancel').addEventListener('click', () => { editGoal = null; fillGoalForm(); });
$('gSave').addEventListener('click', async () => {
  const D = parseInt($('gD').value), P = +$('gP').value, stroke = $('gS').value, T = parseT($('gT').value);
  const err = !D ? 'Bitte eine Strecke eingeben.' : valid({ D, P, stroke }) || (!T ? 'Bitte eine Zielzeit eingeben, z. B. 25,70 oder 1:58,40.' : '');
  if (err) { $('gErr').textContent = err; return; }
  const g = { id: editGoal || newId('g'), name: $('gName').value.trim(), date: $('gDate').value, D, P, stroke, T };
  await db.put('goals', g); editGoal = null; await loadArch(); toast('Ziel gespeichert');
});

/* Daten */
async function renderData() {
  let info = `${ARCH.length} Analysen, ${GOALS.length} Ziele auf diesem Gerät.`;
  try { if (navigator.storage?.persisted) info += (await navigator.storage.persisted()) ? ' Speicher ist als dauerhaft markiert.' : ' Tipp: App über den Home-Bildschirm nutzen, dann löscht Safari die Daten nicht automatisch.'; } catch (e) { /* */ }
  $('storeInfo').textContent = info;
}
$('bExport').addEventListener('click', async () => {
  if (!ARCH.length && !GOALS.length) { toast('Noch nichts zum Exportieren'); return; }
  const r = await shareFile(buildExport(ARCH, GOALS), `race-analyzer-${fileStamp()}.json`);
  $('dataMsg').textContent = r === 'shared' ? 'Geteilt.' : r === 'download' ? 'Datei gespeichert (Downloads).' : '';
});
$('bImport').addEventListener('click', () => $('impFile').click());
$('impFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const { analyses, goals, skipped } = parseImport(await f.text());
    const a = mergeById(ARCH, analyses), g = mergeById(GOALS, goals);
    await db.putMany('analyses', a.list.filter((x) => analyses.some((y) => y.id === x.id)));
    await db.putMany('goals', g.list.filter((x) => goals.some((y) => y.id === x.id)));
    await loadArch();
    $('dataMsg').textContent = `Import: ${a.added} neue und ${a.updated} aktualisierte Analysen, ${a.same} schon vorhanden; ${g.added} neue Ziele.${skipped ? ` ${skipped} Einträge übersprungen (ungültig).` : ''}`;
    toast('Import fertig'); renderData();
  } catch (err) { $('dataMsg').textContent = 'Import fehlgeschlagen: ' + err.message; }
});

/* ---------- Navigation & Start ---------- */
function hdr() { const s = st(); $('hdrInfo').textContent = valid(s) ? '' : `${s.D} m ${SN[s.stroke]} · ${s.P === 50 ? 'LB' : 'KB'}`; }
function go(v) {
  view = v;
  for (const s of document.querySelectorAll('.view')) s.classList.toggle('on', s.id === 'v-' + v);
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.v === v);
  document.body.classList.toggle('vmode', v === 'video');
  if (v !== 'video' && !vid.paused) vid.pause();
  if (v === 'setup') renderSetup();
  if (v === 'video') { if (valid(st())) { go('setup'); toast(valid(st())); return; } renderVideo(); applyZ(); }
  if (v === 'res') renderRes();
  if (v === 'arch') renderArchTab();
  window.scrollTo(0, 0);
}
document.querySelector('nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.v); });

async function seedGoals() {
  if (await db.getKV('seeded')) return;
  const have = await db.all('goals').catch(() => []);
  if (!have.length) await db.putMany('goals', [
    { id: 'g-hd-50fr', name: 'Heidelberg', date: '2027-03-07', D: 50, P: 50, stroke: 'free', T: 25.7 },
    { id: 'g-100fr', name: '100 m Freistil', date: '', D: 100, P: 50, stroke: 'free', T: 56.5 }
  ]);
  await db.setKV('seeded', true);
}
async function start() {
  try { const d = await db.getKV('draft'); if (d) S = normalize(d); } catch (e) { /* */ }
  await seedGoals().catch(() => {});
  // Ziele zuerst laden, dann zeichnen: sonst springt die Seite, wenn die Zielauswahl nachträglich erscheint
  try { await loadArch(); } catch (e) { /* Archiv nicht lesbar – Setup trotzdem zeigen */ }
  go('setup');
  document.documentElement.classList.remove('boot');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Gestapelte Tabellen am Telefon: jede Zelle bekommt ihre Spaltenüberschrift als Beschriftung
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, q = c; while ((q = q.previousElementSibling)) i += q.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } }).observe(document.getElementById('main'), { childList: true, subtree: true });
const hh = () => document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px');
new ResizeObserver(hh).observe(document.querySelector('header')); hh();
window.__ra = { get S() { return S; }, compute: () => compute(S) }; // für Tests
start();
