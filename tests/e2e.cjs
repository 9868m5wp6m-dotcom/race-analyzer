// Ende-zu-Ende-Test: Setup → Markieren → Züge → Auswertung → Speichern → Vergleich → Export/Import → Offline
// Aufruf: NODE_PATH=$(npm root -g) node tests/e2e.cjs http://127.0.0.1:8095/ <video.webm> <ausgabeordner>
const { chromium, devices } = require('playwright');
const fs = require('fs');
const [, , URL = 'http://127.0.0.1:8095/', VIDEO, OUT = '.'] = process.argv;
const CONFIGS = [
  ['iphone-hoch', devices['iPhone 13']],
  ['iphone-quer', devices['iPhone 13 landscape']],
  ['ipad-hoch', devices['iPad (gen 7)']],
  ['ipad-quer', devices['iPad (gen 7) landscape']]
];
const fail = (m) => { throw new Error(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function seekTo(page, t) {
  await page.evaluate((t) => new Promise((res) => { const v = document.getElementById('vid'); v.pause(); const done = () => { v.removeEventListener('seeked', done); setTimeout(res, 120); }; v.addEventListener('seeked', done); v.currentTime = t; }), t);
}
async function noOverflow(page, where) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  if (w[0] > w[1] + 1) fail(`${where}: horizontale Überbreite ${w[0]} > ${w[1]}`);
}
async function markRace(page, o, { wall = 25.9, m15 = 6.1, m25 = 11.6 } = {}) {
  // Startsignal, Eintauchen, Breakout, 15 m, 25 m, Zielanschlag (Videozeit = o + Rennzeit; Bild-Mitte, 30 fps)
  const fr = (t) => (Math.round(t * 30) + 0.5) / 30;
  for (const t of [0, 0.95, 4.9, m15, m25, wall]) { await seekTo(page, fr(o + t)); await page.click('#bMark'); }
  // Züge alle 0,55 s ab 5,0 s, Atmung bei 9 s und 17,5 s, 4 Kicks
  for (let t = 5.0; t < wall - 0.3; t += 0.55) { await seekTo(page, fr(o + t)); await page.click('#bStroke'); }
  for (const t of [9.0, 17.5]) { await seekTo(page, fr(o + t)); await page.click('#bBreath'); }
  for (const t of [1.6, 2.2, 2.8, 3.4]) { await seekTo(page, fr(o + t)); await page.click('#bKick'); }
}

(async () => {
  const b = await chromium.launch();
  const errors = [];
  let exportFile = null;
  for (const [name, dev] of CONFIGS) {
    const ctx = await b.newContext({ ...dev, deviceScaleFactor: 1, acceptDownloads: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name} console: ${m.text()}`); });
    await page.goto(URL);
    await page.waitForSelector('#goalSel option:nth-child(3)', { state: 'attached' });
    // 1 Setup: Wettkampfziel übernehmen
    await page.selectOption('#goalSel', 'g-hd-50fr');
    await page.check('#optBreath');
    const tg = await page.inputValue('#tg0'); if (tg !== '25,70') fail(`${name}: Ziel-Split ${tg}`);
    await noOverflow(page, name + ' setup');
    await page.screenshot({ path: `${OUT}/${name}-1-setup.png`, fullPage: false });
    await page.click('#toVideo');
    // 2 Video laden, Bildrate erkennen
    await page.setInputFiles('#file', VIDEO);
    await page.waitForFunction(() => /Bildrate (erkannt|:)/.test(document.getElementById('fpsNow').textContent), null, { timeout: 15000 });
    const fpsTxt = await page.textContent('#fpsNow');
    if (!/30 fps/.test(fpsTxt)) fail(`${name}: Bildrate nicht 30 erkannt: ${fpsTxt}`);
    // Bild-Schritt: genau 1/30 s
    await seekTo(page, (60 + 0.5) / 30);
    const t0 = await page.evaluate(() => window.__vt = document.getElementById('vid').currentTime);
    await page.click('#bNext'); await sleep(250);
    const t1 = await page.evaluate(() => document.getElementById('vid').currentTime);
    if (Math.abs(t1 - t0 - 1 / 30) > 0.004) fail(`${name}: Bild-Schritt ${t1 - t0}`);
    await markRace(page, 2.0);
    // Plausibilitätsfehler provozieren: 15 m auf 12,4 s (nach der 25-m-Marke) setzen
    await seekTo(page, 2.0 + 12.4);
    await page.click('[data-set="m15_1"]');
    await page.waitForSelector('#vErr .warn');
    if (!(await page.$('#evList li.bad'))) fail(`${name}: fehlerhafte Marke nicht markiert`);
    await page.click('#toRes');
    if (!(await page.$('#resBody .warn'))) fail(`${name}: Warnung in Auswertung fehlt`);
    if (await page.$('.hint')) fail(`${name}: trotz Fehler Hinweise erzeugt`);
    await page.click('nav [data-v="video"]');
    await seekTo(page, (Math.round((2.0 + 6.1) * 30) + 0.5) / 30);
    await page.click('[data-set="m15_1"]');
    if (await page.$('#vErr .warn')) fail(`${name}: Warnung bleibt nach Korrektur`);
    // Zusatzwerte
    await page.click('#extraBox summary');
    await page.fill('#xReac', '0,66'); await page.press('#xReac', 'Tab');
    await page.fill('[data-x="boDist"][data-lap="1"]', '13,5'); await page.press('[data-x="boDist"][data-lap="1"]', 'Tab');
    // Zoom per Schaltfläche und Mausrad
    await page.click('#zIn');
    const tr = await page.evaluate(() => document.getElementById('vid').style.transform);
    if (!/scale/.test(tr)) fail(`${name}: Zoom ohne Wirkung`);
    await page.click('#zReset');
    // Tastatur: M/Z wirken nur in der Videoansicht
    const nStrokes = await page.evaluate(() => window.__ra.S.strokes.length);
    await page.keyboard.press('z');
    if ((await page.evaluate(() => window.__ra.S.strokes.length)) !== nStrokes + 1) fail(`${name}: Taste Z`);
    await page.click('#bUndo');
    await noOverflow(page, name + ' video');
    await page.screenshot({ path: `${OUT}/${name}-2-video.png` });
    // 3 Auswertung
    await page.click('#toRes');
    const hero = await page.textContent('.hero .num');
    if (hero.trim() !== '25,90') fail(`${name}: Endzeit ${hero}`);
    const resTxt = await page.textContent('#v-res');
    for (const s of ['Pro 25 m', '0,66', '13,5 m', 'Letzter Zug → Anschlag', 'Wo die Zeit hingeht', '0,20 s langsamer als Ziel']) if (!resTxt.includes(s)) fail(`${name}: Auswertung ohne „${s}“`);
    if (/−\d[,\d]* s schneller/.test(resTxt)) fail(`${name}: negative Formulierung`);
    await page.hover('#chart', { position: { x: 200, y: 120 } });
    await noOverflow(page, name + ' res');
    await page.screenshot({ path: `${OUT}/${name}-3-res.png` });
    await page.fill('#mPlace', 'Heidelberg Test'); await page.fill('#mNotes', 'Testlauf <b>fett</b>');
    await page.click('#bSave'); await page.waitForSelector('text=Gespeichert auf diesem Gerät');
    // zweite Analyse, etwas schneller
    await page.click('nav [data-v="arch"]'); await page.click('#bNew');
    await page.click('#toVideo');
    await markRace(page, 2.0, { wall: 25.6, m25: 11.5 });
    await page.click('#toRes'); await page.fill('#mPlace', 'Zweiter Lauf'); await page.click('#bSave');
    await page.waitForSelector('text=Gespeichert auf diesem Gerät');
    // Archiv, Vergleich, Verlauf
    await page.click('nav [data-v="arch"]');
    if ((await page.$$('#archList .ai')).length !== 2) fail(`${name}: Archiv nicht 2`);
    await page.click('#aTabs [data-a="cmp"]');
    await page.locator('#cmpPick input').nth(0).check(); await page.locator('#cmpPick input').nth(1).check();
    await page.waitForSelector('#cmpOut table');
    const cmpTxt = await page.textContent('#cmpOut');
    if (!cmpTxt.includes('25,60') || !/[−+]0,30/.test(cmpTxt)) fail(`${name}: Vergleich falsch: ${cmpTxt.slice(0, 400)}`);
    await noOverflow(page, name + ' cmp');
    await page.screenshot({ path: `${OUT}/${name}-4-vergleich.png` });
    await page.click('#aTabs [data-a="prog"]');
    await page.waitForSelector('#progChart circle');
    if (!(await page.textContent('#progOut')).includes('Bestzeit')) fail(`${name}: Verlauf ohne Bestzeit`);
    await page.screenshot({ path: `${OUT}/${name}-5-verlauf.png` });
    // Export
    await page.click('#aTabs [data-a="data"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bExport')]);
    exportFile = `${OUT}/export-${name}.json`; await dl.saveAs(exportFile);
    const ex = JSON.parse(fs.readFileSync(exportFile, 'utf8'));
    if (ex.app !== 'race-analyzer' || ex.analyses.length !== 2 || ex.goals.length !== 2) fail(`${name}: Export unvollständig`);
    if (JSON.stringify(ex).includes('blob:')) fail(`${name}: Video-URL im Export`);
    // Offline nach Neuladen (Service Worker)
    await page.evaluate(() => navigator.serviceWorker.ready);
    await ctx.setOffline(true);
    await page.reload(); await page.waitForSelector('#goalSel option:nth-child(2)', { state: 'attached' });
    await ctx.setOffline(false);
    await ctx.close();
    // Import in frischen Kontext
    const ctx2 = await b.newContext({ ...dev, deviceScaleFactor: 1 });
    const p2 = await ctx2.newPage(); p2.on('pageerror', (e) => errors.push(`${name} import: ${e.message}`));
    await p2.goto(URL); await p2.waitForSelector('#goalSel option:nth-child(2)', { state: 'attached' });
    await p2.click('nav [data-v="arch"]'); await p2.click('#aTabs [data-a="data"]');
    await p2.setInputFiles('#impFile', exportFile);
    await p2.waitForSelector('text=Import:');
    const msg = await p2.textContent('#dataMsg');
    if (!/2 neue/.test(msg)) fail(`${name}: Import ${msg}`);
    await p2.click('#aTabs [data-a="list"]');
    await p2.click('#archList .main');
    const h2 = await p2.textContent('.hero .num');
    if (!['25,90', '25,60'].includes(h2.trim())) fail(`${name}: importierte Analyse ${h2}`);
    if ((await p2.content()).includes('<b>fett</b>')) fail(`${name}: Notiz nicht maskiert`);
    await ctx2.close();
    console.log('OK', name);
  }
  await b.close();
  if (errors.length) { console.log('FEHLER:\n' + errors.join('\n')); process.exit(1); }
  console.log('ALLE TESTS BESTANDEN');
})().catch((e) => { console.error('FEHLGESCHLAGEN:', e.message); process.exit(1); });
