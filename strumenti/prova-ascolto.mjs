// Prova dell'ascolto: con la pausa il cursore resta dove ci si è fermati, e la ripresa continua da lì.
//   node strumenti/prova-ascolto.mjs
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SR = 48000;
const ok = [], ko = [];
const check = (c, m) => { (c ? ok : ko).push(m); };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
await ctx.addInitScript(() => { try { localStorage.setItem('sottovoce-studio.benvenuto.v1', '1'); } catch (e) {} });
await ctx.route(/^(https?|wss?):/, r => r.abort());
const page = await ctx.newPage();
const errori = [];
page.on('pageerror', e => errori.push(e.message)); page.on('console', m => { if (m.type() === 'error') errori.push(m.text()); });
await page.goto('file://' + path.join(ROOT, 'index.html'));
await page.waitForFunction(() => typeof window.studioTest === 'function');
await page.setInputFiles('#fileVoice', path.join(ROOT, 'strumenti/prova/voce-prova.flac'));
await page.waitForFunction(() => window.__studio.S.vlen > 0);
const stato = () => page.evaluate(() => { const s = window.__studio.S; return { cur: s.cur / 48000, playing: s.playing, sel: s.sel ? s.sel.map(v => v / 48000) : null, tempo: document.querySelector('#timeNow').textContent }; });
const porta = sec => page.evaluate(t => { const s = window.__studio.S; s.sel = null; s.cur = Math.round(t * 48000); s.anchor = s.cur; }, sec);
const ascolta = async ms => { await page.click('#btnPlay'); await page.waitForFunction(() => window.__studio.S.playing); await page.waitForTimeout(ms); };
const quasi = (a, b, tol = 0.35) => Math.abs(a - b) <= tol;

// 1. da zero: pausa dopo circa 2 s
await porta(0);
await ascolta(2000);
await page.click('#btnPlay');
let s = await stato();
check(!s.playing && quasi(s.cur, 2), 'da 0 s, pausa dopo 2 s: il cursore resta a ' + s.cur.toFixed(2) + ' s (atteso circa 2), non torna a 0');
check(s.tempo.startsWith('0:02'), 'il tempo mostrato è quello della pausa (' + s.tempo + ')');
// 2. ripresa: continua da dove si era fermato
const prima = s.cur;
await ascolta(1500);
await page.click('#btnPlay');
s = await stato();
check(quasi(s.cur, prima + 1.5), 'ripresa: continua da ' + prima.toFixed(2) + ' s e si ferma a ' + s.cur.toFixed(2) + ' s (atteso circa ' + (prima + 1.5).toFixed(2) + ')');
// 3. il caso segnalato: cursore a 5 s, pausa dopo un po'
await porta(5);
await ascolta(2500);
await page.click('#btnPlay');
s = await stato();
check(quasi(s.cur, 7.5), 'da 5 s, pausa dopo 2,5 s: il cursore resta a ' + s.cur.toFixed(2) + ' s (atteso circa 7,5), non torna a 5');
// 4. barra spaziatrice, come il pulsante
await porta(1);
await page.focus('#cvTop').catch(() => {});
await page.keyboard.press('Space'); await page.waitForFunction(() => window.__studio.S.playing); await page.waitForTimeout(1500);
await page.keyboard.press('Space'); await page.waitForTimeout(100);
s = await stato();
check(!s.playing && quasi(s.cur, 2.5), 'barra spaziatrice: pausa a ' + s.cur.toFixed(2) + ' s (atteso circa 2,5)');
// 5. ascolto di una selezione: la pausa tiene la posizione e la selezione, la ripresa continua fino alla fine della selezione
await page.evaluate(() => { const s = window.__studio.S; s.sel = [2 * 48000, 6 * 48000]; s.cur = s.sel[0]; s.anchor = s.sel[0]; });
await ascolta(1500);
await page.click('#btnPlay');
s = await stato();
check(quasi(s.cur, 3.5) && s.sel && quasi(s.sel[0], 2, 0.01) && quasi(s.sel[1], 6, 0.01), 'selezione 2–6 s: pausa a ' + s.cur.toFixed(2) + ' s, la selezione resta');
await ascolta(1000);
await page.click('#btnPlay');
s = await stato();
check(quasi(s.cur, 4.5), 'selezione: la ripresa continua da dove si era fermati (' + s.cur.toFixed(2) + ' s, atteso circa 4,5)');
// 6. arrivato alla fine: si ferma alla fine e alla ripresa riparte dall'inizio
await porta(9);
await ascolta(1600);
s = await stato();
check(!s.playing, 'alla fine dell\'audio l\'ascolto si ferma da solo');
await page.click('#btnPlay'); await page.waitForTimeout(300);
s = await stato();
check(s.playing && s.cur < 1, 'dalla fine, Riproduci riparte dall\'inizio');
await page.click('#btnPlay');

check(!errori.length, 'nessun errore nella console' + (errori.length ? ': ' + errori.slice(0, 3).join(' | ') : ''));
console.log('RIUSCITI ' + ok.length + ':\n  ' + ok.join('\n  '));
console.log('NON RIUSCITI ' + ko.length + (ko.length ? ':\n  ' + ko.join('\n  ') : ''));
await browser.close();
process.exit(ko.length ? 1 : 0);
