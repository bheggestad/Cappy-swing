/**
 * Cappy Swing – Google Apps Script web-app
 * Laget av Viljar Hatlevoll Heggestad
 *
 * KILDE = 'github' : bare denne fila trengs. Spillet hentes fra GitHub-repoet,
 *                    så nye versjoner der kommer automatisk med (repoet må være offentlig).
 * KILDE = 'lokal'  : lim inn Spill.html og three1–three4.html i prosjektet også.
 *
 * Highscore-lista for hele klassen lagres i prosjektets egenskaper (Script Properties).
 * Kjør funksjonen nullstillHighscore() i editoren for å tømme lista.
 */
const KILDE = 'github';
const GITHUB_URL = 'https://raw.githubusercontent.com/bheggestad/Cappy-swing/main/index.html';
const MAKS_SCORES = 50;

function doGet() {
  let out;
  if (KILDE === 'github') {
    const html = hentFraGithub_();
    if (html) out = HtmlService.createHtmlOutput(html);
  }
  if (!out) out = HtmlService.createTemplateFromFile('Spill').evaluate();
  return out
    .setTitle('Cappy Swing')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Henter spillet fra GitHub og mellomlagrer det i 10 minutter (i biter, cache tåler maks 100 kB per verdi)
function hentFraGithub_() {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('spill_n') || 0);
  if (n) {
    const keys = []; for (let i = 0; i < n; i++) keys.push('spill_' + i);
    const parts = cache.getAll(keys);
    if (Object.keys(parts).length === n) return keys.map(k => parts[k]).join('');
  }
  try {
    const res = UrlFetchApp.fetch(GITHUB_URL, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const html = res.getContentText('UTF-8');
    const size = 90000, obj = {}; let i = 0;
    for (let p = 0; p < html.length; p += size, i++) obj['spill_' + i] = html.substring(p, p + size);
    obj.spill_n = String(i);
    try { cache.putAll(obj, 600); } catch (e) { }
    return html;
  } catch (e) {
    return null;
  }
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ---------------- highscore ----------------
function hentListe_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('scores') || '[]'); } catch (e) { return []; }
}

function getScores() {
  return hentListe_().slice(0, 20);
}

function submitScore(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const entry = {
      name: String((e && e.name) || 'Cappy').replace(/[<>]/g, '').trim().slice(0, 16) || 'Cappy',
      pts: Math.max(0, Math.min(10000000, Math.floor(Number(e && e.pts) || 0))),
      right: Math.max(0, Math.min(100000, Math.floor(Number(e && e.right) || 0))),
      bosses: Math.max(0, Math.min(1000, Math.floor(Number(e && e.bosses) || 0))),
      lvl: Math.max(0, Math.min(3, Math.floor(Number(e && e.lvl) || 0))),
      date: Utilities.formatDate(new Date(), 'Europe/Oslo', 'yyyy-MM-dd'),
    };
    const list = hentListe_();
    list.push(entry);
    list.sort((a, b) => b.pts - a.pts);
    PropertiesService.getScriptProperties().setProperty('scores', JSON.stringify(list.slice(0, MAKS_SCORES)));
    return list.slice(0, 20);
  } finally {
    lock.releaseLock();
  }
}

function nullstillHighscore() {
  PropertiesService.getScriptProperties().deleteProperty('scores');
}
