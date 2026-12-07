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

// Funksjoner spillet kan kalle over nettet (når det kjører i eget vindu på github.io, der musa kan låses)
const API = { getScores: getScores, submitScore: submitScore, lagKlasserom: lagKlasserom, sjekkKlasserom: sjekkKlasserom, sync: sync };

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.fn) {
    let svar;
    try {
      if (!API[p.fn]) throw new Error('ukjent funksjon');
      svar = { ok: true, v: API[p.fn].apply(null, JSON.parse(p.a || '[]')) };
    } catch (err) { svar = { ok: false, err: String(err) }; }
    return ContentService.createTextOutput(JSON.stringify(svar)).setMimeType(ContentService.MimeType.JSON);
  }
  let out;
  if (KILDE === 'github') {
    let html = hentFraGithub_();
    // spillet får vite sin egen /exec-adresse, så det kan åpnes i eget vindu og fortsatt snakke med highscorelista
    if (html) out = HtmlService.createHtmlOutput(html.replace('<head>', '<head><script>window.CAPPY_API=' + JSON.stringify(ScriptApp.getService().getUrl()) + ';</script>'));
  }
  if (!out) out = HtmlService.createTemplateFromFile('Spill').evaluate();
  return out
    .setTitle('Cappy Swing')
    .setFaviconUrl('https://bheggestad.github.io/Cappy-swing/icons/icon-192.png')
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
// 'scores' = beste noensinne (maks 50), 'dag_ÅÅÅÅ-MM-DD' = dagens liste (gamle dager slettes automatisk).
// Klasserom har i tillegg egne lister: 'scores_KODE' og 'dag_KODE_ÅÅÅÅ-MM-DD' (runder i et klasserom havner på begge).
function hentListe_(key) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(key || 'scores') || '[]'); } catch (e) { return []; }
}

function idag_() {
  return Utilities.formatDate(new Date(), 'Europe/Oslo', 'yyyy-MM-dd');
}

// dagen runden ble spilt (sendt fra spillet). Mangler den eller er i framtida: i dag. Eldre enn 7 dager: 7 dager siden.
function dato_(d) {
  const idag = idag_();
  d = String(d || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > idag) return idag;
  const uke = Utilities.formatDate(new Date(Date.now() - 7 * 864e5), 'Europe/Oslo', 'yyyy-MM-dd');
  return d < uke ? uke : d;
}

function romKode_(r) {
  return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function nokler_(rom, dato) {
  return rom ? { all: 'scores_' + rom, dag: 'dag_' + rom + '_' + dato } : { all: 'scores', dag: 'dag_' + dato };
}

// all/today = hele verden. rAll/rToday = klasserommet (bare når et klasserom er valgt).
function getScores(rom) {
  rom = romKode_(rom);
  const dato = idag_(), v = nokler_('', dato);
  const svar = { all: hentListe_(v.all).slice(0, 10), today: hentListe_(v.dag).slice(0, 3) };
  if (rom) { const k = nokler_(rom, dato); svar.rAll = hentListe_(k.all).slice(0, 10); svar.rToday = hentListe_(k.dag).slice(0, 3); }
  return svar;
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
    const rom = romKode_(e && e.room);
    const entry = {
      id: String((e && e.id) || '').replace(/[^a-z0-9]/gi, '').slice(0, 20),
      name: String((e && e.name) || 'Cappy').replace(/[<>]/g, '').trim().slice(0, 16) || 'Cappy',
      pts: Math.max(0, Math.min(100000000, Math.floor(Number(e && e.pts) || 0))),
      right: Math.max(0, Math.min(100000, Math.floor(Number(e && e.right) || 0))),
      bosses: Math.max(0, Math.min(1000, Math.floor(Number(e && e.bosses) || 0))),
      date: dato_(e && e.date),
    };
    // alle runder havner på verdenslista, og i tillegg på klasselista hvis et klasserom er valgt.
    // Dagens liste får bare runder som ble spilt i dag (en runde fra i går teller ikke på dagens liste).
    const idag = idag_(), v = nokler_('', idag), iDag = entry.date === idag;
    leggTil_(v.all, entry, MAKS_SCORES);
    if (iDag) leggTil_(v.dag, entry, 30);
    if (rom) {
      const k = nokler_(rom, idag);
      leggTil_(k.all, entry, MAKS_SCORES);
      if (iDag) leggTil_(k.dag, entry, 30);
    }
    const props = PropertiesService.getScriptProperties();
    props.getKeys().forEach(key => { if (key.indexOf('dag_') === 0 && key.slice(-10) !== idag) props.deleteProperty(key); });
    return getScores(rom);
  } finally {
    lock.releaseLock();
  }
}

// Kjør denne i editoren for å tømme ALLE highscorelistene (også klasserommene)
function nullstillHighscore() {
  const props = PropertiesService.getScriptProperties();
  props.getKeys().forEach(k => { if (k.indexOf('scores') === 0 || k.indexOf('dag_') === 0) props.deleteProperty(k); });
}

// ---------------- klasserom ----------------
// Læreren trykker «Lag nytt klasserom» og får en kode (f.eks. K7PX). Elevene skriver koden og ser hverandre i byen.
function lagKlasserom() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties(), tegn = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let kode = '';
    do { kode = ''; for (let i = 0; i < 4; i++) kode += tegn.charAt(Math.floor(Math.random() * tegn.length)); } while (props.getProperty('rom_' + kode));
    props.setProperty('rom_' + kode, idag_());
    return kode;
  } finally {
    lock.releaseLock();
  }
}

function sjekkKlasserom(kode) {
  kode = romKode_(kode);
  return !!kode && !!PropertiesService.getScriptProperties().getProperty('rom_' + kode);
}

function ord_(s) {
  return String(s || '').replace(/[^a-z_]/g, '').slice(0, 16);
}

// Hver spiller sender posisjonen sin ca. hvert 3. sekund og får tilbake de andre i klasserommet.
// Lagres bare i cache (forsvinner av seg selv etter 30 sekunder uten oppdatering).
function sync(kode, me) {
  kode = romKode_(kode);
  if (!kode || !me) return [];
  const id = String(me.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 12);
  if (!id) return [];
  const num = (v, m) => Math.max(-m, Math.min(m, Math.round((Number(v) || 0) * 10) / 10));
  const data = {
    id: id, name: String(me.name || 'Cappy').replace(/[<>]/g, '').trim().slice(0, 16) || 'Cappy',
    x: num(me.x, 2000), y: num(me.y, 2000), z: num(me.z, 2000), yaw: num(me.yaw, 100),
    skin: String(me.skin || '').replace(/[^a-z]/g, '').slice(0, 16), pts: Math.max(0, Math.floor(Number(me.pts) || 0)), on: me.on ? 1 : 0,
    // det de andre ser: tingen i tunga, sidekicken, hatten og kappa
    held: ord_(me.held), pet: ord_(me.pet), hat: ord_(me.hat), cape: ord_(me.cape),
  };
  const cache = CacheService.getScriptCache();
  cache.put('p_' + kode + '_' + id, JSON.stringify(data), 30);
  let ids = JSON.parse(cache.get('ids_' + kode) || '[]');
  if (ids.indexOf(id) < 0) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(3000)) {
      try {
        ids = JSON.parse(cache.get('ids_' + kode) || '[]');
        if (ids.indexOf(id) < 0) ids.push(id);
        ids = ids.slice(-40);
        cache.put('ids_' + kode, JSON.stringify(ids), 21600);
      } finally { lock.releaseLock(); }
    }
  }
  const got = cache.getAll(ids.map(i => 'p_' + kode + '_' + i));
  const peers = Object.keys(got).map(k => JSON.parse(got[k])).filter(p => p.id !== id);
  return { peers: peers, sb: superBoss_(kode, Math.max(0, Math.min(600, Math.floor(Number(me.sbd) || 0)))) };
}

// ---------------- super-boss ----------------
// Mega-Trollet Truls har felles liv for hele klasserommet. Når livet er 0, øker «fight» med 1
// (da får alle som var med premie) og trollet kommer tilbake etter 3 minutter.
const SB_MAKS = 2000, SB_PAUSE_MS = 3 * 60 * 1000;
function superBoss_(kode, skade) {
  const cache = CacheService.getScriptCache(), key = 'sb_' + kode;
  const les = () => JSON.parse(cache.get(key) || 'null') || { hp: SB_MAKS, max: SB_MAKS, fight: 1, until: 0 };
  let sb = les();
  const now = Date.now();
  if ((sb.until && now >= sb.until) || (skade > 0 && !sb.until)) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(3000)) {
      try {
        sb = les();
        if (sb.until && now >= sb.until) { sb.hp = sb.max; sb.until = 0; }
        if (skade > 0 && !sb.until) {
          sb.hp -= skade;
          if (sb.hp <= 0) { sb.hp = 0; sb.fight++; sb.until = now + SB_PAUSE_MS; }
        }
        cache.put(key, JSON.stringify(sb), 21600);
      } finally { lock.releaseLock(); }
    }
  }
  return { hp: sb.hp, max: sb.max, fight: sb.fight, dead: sb.until ? 1 : 0 };
}