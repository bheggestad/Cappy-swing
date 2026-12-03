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
// 'scores' = beste noensinne (maks 50), 'dag_ÅÅÅÅ-MM-DD' = dagens liste (gamle dager slettes automatisk)
function hentListe_(key) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(key || 'scores') || '[]'); } catch (e) { return []; }
}

function idag_() {
  return Utilities.formatDate(new Date(), 'Europe/Oslo', 'yyyy-MM-dd');
}

function getScores() {
  return { all: hentListe_('scores').slice(0, 10), today: hentListe_('dag_' + idag_()).slice(0, 3) };
}

function leggTil_(key, entry, maks) {
  const list = hentListe_(key);
  if (entry.id && list.some(x => x.id === entry.id)) return; // samme runde sendt to ganger
  list.push(entry);
  list.sort((a, b) => b.pts - a.pts);
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(list.slice(0, maks)));
}

function submitScore(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const entry = {
      id: String((e && e.id) || '').replace(/[^a-z0-9]/gi, '').slice(0, 20),
      name: String((e && e.name) || 'Cappy').replace(/[<>]/g, '').trim().slice(0, 16) || 'Cappy',
      pts: Math.max(0, Math.min(10000000, Math.floor(Number(e && e.pts) || 0))),
      right: Math.max(0, Math.min(100000, Math.floor(Number(e && e.right) || 0))),
      bosses: Math.max(0, Math.min(1000, Math.floor(Number(e && e.bosses) || 0))),
      lvl: Math.max(0, Math.min(3, Math.floor(Number(e && e.lvl) || 0))),
      date: idag_(),
    };
    leggTil_('scores', entry, MAKS_SCORES);
    leggTil_('dag_' + entry.date, entry, 30);
    const props = PropertiesService.getScriptProperties();
    props.getKeys().forEach(k => { if (k.indexOf('dag_') === 0 && k !== 'dag_' + entry.date) props.deleteProperty(k); });
    return getScores();
  } finally {
    lock.releaseLock();
  }
}

// Kjør denne i editoren for å tømme highscorelistene
function nullstillHighscore() {
  const props = PropertiesService.getScriptProperties();
  props.getKeys().forEach(k => { if (k === 'scores' || k.indexOf('dag_') === 0) props.deleteProperty(k); });
}
