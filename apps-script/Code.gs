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
const API = {
  getScores: getScores, submitScore: submitScore, lagKlasserom: lagKlasserom, sjekkKlasserom: sjekkKlasserom, sync: sync,
  laererLogin: laererLogin, laererLagKlasse: laererLagKlasse, laererSlettKlasse: laererSlettKlasse, laererKlasse: laererKlasse, laererSett: laererSett,
  adminStatus: adminStatus, adminSettPassord: adminSettPassord, adminLaerere: adminLaerere, adminNyLaerer: adminNyLaerer, adminSlettLaerer: adminSlettLaerer,
  adminScores: adminScores, adminSlettScore: adminSlettScore,
};

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.fn) {
    let svar;
    try {
      if (!API[p.fn]) throw new Error('ukjent funksjon');
      svar = { ok: true, v: API[p.fn].apply(null, JSON.parse(p.a || '[]')) };
    } catch (err) { svar = { ok: false, err: String((err && err.message) || err) }; }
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
// Svaret mellomlagres i 20 sekunder, så en hel klasse som spør hvert 30. sekund ikke bruker opp Googles
// kvote for Script Properties (50 000 lesinger per dag). En ny runde tømmer mellomlageret.
function getScores(rom) {
  rom = romKode_(rom);
  const cache = CacheService.getScriptCache(), ck = 'hs_' + rom + '_' + idag_();
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const dato = idag_(), v = nokler_('', dato);
  const svar = { all: hentListe_(v.all).slice(0, 10), today: hentListe_(v.dag).slice(0, 3) };
  if (rom) { const k = nokler_(rom, dato); svar.rAll = hentListe_(k.all).slice(0, 10); svar.rToday = hentListe_(k.dag).slice(0, 3); }
  try { cache.put(ck, JSON.stringify(svar), 20); } catch (e) { }
  return svar;
}

function glemScores_(rom) {
  const c = CacheService.getScriptCache(), d = idag_();
  c.removeAll(['hs__' + d, 'hs_' + romKode_(rom) + '_' + d]);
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
    glemScores_(rom);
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
// To slags rom:
//  * VENNEROM: hvem som helst kan lage et (knappen «Lag nytt klasserom»). Man ser hverandre i byen – ingen lærerfunksjoner.
//  * LÆRERROM: bare en lærer med lærerkode kan lage dem. Læreren ser hvordan hver elev gjør det i matte og styrer
//    highscore, nivå, regnearter, «bare matte gir poeng», lagkonkurranse og mattetime.
// Lærerkodene lages av admin (deg) i lærerpanelet i spillet (admin-passordet settes første gang panelet åpnes).
const ROM_TTL = 21600;   // 6 timer (lengste tid CacheService husker noe)

function lagKlasserom() {
  return lagRom_(idag_());
}

function lagRom_(verdi) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties(), tegn = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let kode = '';
    do { kode = ''; for (let i = 0; i < 4; i++) kode += tegn.charAt(Math.floor(Math.random() * tegn.length)); } while (props.getProperty('rom_' + kode));
    props.setProperty('rom_' + kode, verdi);
    return kode;
  } finally {
    lock.releaseLock();
  }
}

// Info om et rom: null (finnes ikke), { venn: true } eller lærerrommet { t, navn, skole, cfg }. Mellomlagres (sparer kvote).
function romInfo_(kode) {
  const cache = CacheService.getScriptCache(), hit = cache.get('ri_' + kode);
  if (hit) return JSON.parse(hit);
  const v = PropertiesService.getScriptProperties().getProperty('rom_' + kode);
  if (!v) return null;
  let info = { venn: true };
  if (v.charAt(0) === '{') { try { info = JSON.parse(v); info.cfg = Object.assign(standardCfg_(), info.cfg || {}); } catch (e) { } }
  cache.put('ri_' + kode, JSON.stringify(info), ROM_TTL);
  return info;
}

function lagreRom_(kode, info) {
  PropertiesService.getScriptProperties().setProperty('rom_' + kode, JSON.stringify(info));
  CacheService.getScriptCache().put('ri_' + kode, JSON.stringify(info), ROM_TTL);
}

function standardCfg_() {
  // hs = highscore synlig, mo = bare matte gir poeng, lv = nivå for alle ('auto', 1, 2, 3), ops = regnearter (null = elevens egne)
  // plv = nivå for enkeltelever, team = lagkonkurranse, mt = mattetime { start, slutt } (ms)
  return { hs: 1, mo: 1, lv: 'auto', ops: null, plv: {}, team: { on: 0, n: 2, start: 0, map: {} }, mt: null };
}

// Elevene kaller denne når de skriver inn en kode. Svarer false, eller { laerer, navn } (sann = rommet finnes).
function sjekkKlasserom(kode) {
  kode = romKode_(kode);
  const info = kode && romInfo_(kode);
  if (!info) return false;
  return info.venn ? { laerer: false } : { laerer: true, navn: info.navn || '' };
}

function ord_(s) {
  return String(s || '').replace(/[^a-z_]/g, '').slice(0, 16);
}

function elevId_(s) {
  return String(s || '').replace(/[^a-z0-9]/gi, '').slice(0, 12);
}

function tall_(v, maks) {
  return Math.max(0, Math.min(maks, Math.floor(Number(v) || 0)));
}

// Hver spiller sender posisjonen sin ca. hvert 3. sekund og får tilbake de andre i klasserommet.
// Lagres bare i cache (forsvinner av seg selv etter 30 sekunder uten oppdatering).
// I lærerrom sender eleven også mattestatistikken sin (st), og får tilbake lærerens innstillinger (cfg).
function sync(kode, me) {
  kode = romKode_(kode);
  if (!kode || !me) return [];
  const id = elevId_(me.id);
  if (!id) return [];
  const cache = CacheService.getScriptCache();
  const info = romInfo_(kode);
  const laerer = info && !info.venn;
  const num = (v, m) => Math.max(-m, Math.min(m, Math.round((Number(v) || 0) * 10) / 10));
  const data = {
    id: id, name: String(me.name || 'Cappy').replace(/[<>]/g, '').trim().slice(0, 16) || 'Cappy',
    x: num(me.x, 2000), y: num(me.y, 2000), z: num(me.z, 2000), yaw: num(me.yaw, 100),
    skin: String(me.skin || '').replace(/[^a-z]/g, '').slice(0, 16), pts: tall_(me.pts, 100000000), on: me.on ? 1 : 0,
    // det de andre ser: tingen i tunga, sidekicken, hatten og kappa
    held: ord_(me.held), pet: ord_(me.pet), hat: ord_(me.hat), cape: ord_(me.cape),
    // ... og skoene, skjerfet og bilen (hvis eleven kjører)
    shoes: ord_(me.shoes), scarf: ord_(me.scarf), car: ord_(me.car),
  };
  if (laerer && info.cfg.team.on) { const t = info.cfg.team.map[id]; if (t !== undefined) data.tm = t; }
  cache.put('p_' + kode + '_' + id, JSON.stringify(data), 30);
  const ids = leggTilId_(kode, id, laerer);
  const got = cache.getAll(ids.map(i => 'p_' + kode + '_' + i));
  const peers = Object.keys(got).map(k => JSON.parse(got[k])).filter(p => p.id !== id);
  const svar = { peers: peers, sb: superBoss_(kode, tall_(me.sbd, 600)) };
  if (laerer) {
    if (me.st) lagreStat_(kode, id, data.name, me.st);
    svar.cfg = elevCfg_(kode, info, id, ids);
  }
  return svar;
}

// husker hvem som har vært i rommet (cache), og i lærerrom også for godt (Script Properties, bare når en ny elev dukker opp)
function leggTilId_(kode, id, laerer) {
  const cache = CacheService.getScriptCache();
  let ids = JSON.parse(cache.get('ids_' + kode) || '[]');
  if (ids.indexOf(id) >= 0) return ids;
  const lock = LockService.getScriptLock();
  if (lock.tryLock(3000)) {
    try {
      ids = JSON.parse(cache.get('ids_' + kode) || '[]');
      if (laerer && !ids.length) ids = JSON.parse(PropertiesService.getScriptProperties().getProperty('el_' + kode) || '[]');
      if (ids.indexOf(id) < 0) {
        ids.push(id); ids = ids.slice(-60);
        if (laerer) PropertiesService.getScriptProperties().setProperty('el_' + kode, JSON.stringify(ids));
      }
      cache.put('ids_' + kode, JSON.stringify(ids), ROM_TTL);
    } finally { lock.releaseLock(); }
  }
  return ids;
}

// Mattestatistikk for en elev i et lærerrom: r/w = riktige/feil, f = per gangetabell/regneart, lv = nivå nå,
// tr = riktige i lagkonkurransen som startet ts. Ligger i cache, og lagres for godt hvert 10. minutt.
function lagreStat_(kode, id, navn, st) {
  const f = {};
  if (st.f && typeof st.f === 'object') Object.keys(st.f).slice(0, 60).forEach(k => {
    const kk = String(k).replace(/[^a-z0-9]/g, '').slice(0, 4), v = st.f[k];
    if (kk && Array.isArray(v)) f[kk] = [tall_(v[0], 100000), tall_(v[1], 100000)];
  });
  const rad = { n: navn, r: tall_(st.r, 100000), w: tall_(st.w, 100000), f: f, lv: tall_(st.lv, 9), tr: tall_(st.tr, 100000), ts: tall_(st.ts, 9e15), t: Date.now() };
  const cache = CacheService.getScriptCache(), json = JSON.stringify(rad);
  cache.put('st_' + kode + '_' + id, json, ROM_TTL);
  if (!cache.get('stp_' + kode + '_' + id)) {
    PropertiesService.getScriptProperties().setProperty('sp_' + kode + '_' + id, json);
    cache.put('stp_' + kode + '_' + id, '1', 600);
  }
}

// alle elevenes statistikk (cache først, ellers det som er lagret for godt)
function alleStat_(kode, ids) {
  const cache = CacheService.getScriptCache();
  const got = cache.getAll(ids.map(i => 'st_' + kode + '_' + i)), ut = {};
  let mangler = false;
  ids.forEach(i => { const v = got['st_' + kode + '_' + i]; if (v) ut[i] = JSON.parse(v); else mangler = true; });
  if (mangler) {
    const props = PropertiesService.getScriptProperties().getProperties();
    ids.forEach(i => { if (!ut[i] && props['sp_' + kode + '_' + i]) { try { ut[i] = JSON.parse(props['sp_' + kode + '_' + i]); } catch (e) { } } });
  }
  return ut;
}

// det eleven trenger å vite om lærerens innstillinger
function elevCfg_(kode, info, id, ids) {
  const c = info.cfg, ut = { hs: c.hs, mo: c.mo, lv: (c.plv && c.plv[id]) || c.lv, ops: c.ops, mt: c.mt, now: Date.now(), navn: info.navn || '' };
  if (c.team && c.team.on) {
    let my = c.team.map[id];
    if (my === undefined) my = fordelElev_(kode, id);
    const sc = []; for (let i = 0; i < c.team.n; i++) sc.push(0);
    const st = lagScore_(kode, ids, c.team);
    Object.keys(st).forEach(i => { const t = c.team.map[i]; if (t !== undefined && t < sc.length) sc[t] += st[i]; });
    ut.team = { n: c.team.n, start: c.team.start, my: my, sc: sc };
  }
  return ut;
}

// lagpoeng (riktige svar siden lagkonkurransen startet), mellomlagret i 5 sekunder
function lagScore_(kode, ids, team) {
  const cache = CacheService.getScriptCache(), ck = 'ls_' + kode + '_' + team.start, hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const got = cache.getAll(ids.map(i => 'st_' + kode + '_' + i)), ut = {};
  Object.keys(got).forEach(k => { const s = JSON.parse(got[k]); if (s.ts === team.start) ut[k.slice(('st_' + kode + '_').length)] = s.tr; });
  cache.put(ck, JSON.stringify(ut), 5);
  return ut;
}

// en ny elev i en lagkonkurranse havner på laget med færrest
function fordelElev_(kode, id) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return 0;
  try {
    CacheService.getScriptCache().remove('ri_' + kode);
    const info = romInfo_(kode), t = info.cfg.team;
    if (t.map[id] !== undefined) return t.map[id];
    const ant = []; for (let i = 0; i < t.n; i++) ant.push(0);
    Object.keys(t.map).forEach(k => { if (t.map[k] < t.n) ant[t.map[k]]++; });
    t.map[id] = ant.indexOf(Math.min.apply(null, ant));
    lagreRom_(kode, info);
    return t.map[id];
  } finally { lock.releaseLock(); }
}

// ---------------- lærer ----------------
function laerer_(kode) {
  kode = String(kode || '').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 12);
  if (kode.length < 8) throw new Error('Ugyldig lærerkode');
  const v = PropertiesService.getScriptProperties().getProperty('laerer_' + kode);
  if (!v) throw new Error('Ugyldig lærerkode');
  const l = JSON.parse(v); l.kode = kode; return l;
}

function laererRom_(l, kode) {
  kode = romKode_(kode);
  const info = romInfo_(kode);
  if (!info || info.venn || info.t !== l.kode) throw new Error('Dette er ikke din klasse');
  return { kode: kode, info: info };
}

function laererLogin(lk) {
  const l = laerer_(lk);
  return { navn: l.navn, skole: l.skole, klasser: (l.rom || []).map(k => { const i = romInfo_(k); return i && !i.venn ? { kode: k, navn: i.navn } : null; }).filter(x => x) };
}

function laererLagKlasse(lk, navn) {
  const l = laerer_(lk);
  navn = String(navn || '').replace(/[<>]/g, '').trim().slice(0, 30) || 'Klasse';
  const kode = lagRom_(JSON.stringify({ t: l.kode, navn: navn, skole: l.skole, laget: idag_(), cfg: standardCfg_() }));
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const l2 = laerer_(lk); l2.rom = (l2.rom || []).concat([kode]);
    const kk = l2.kode; delete l2.kode;
    PropertiesService.getScriptProperties().setProperty('laerer_' + kk, JSON.stringify(l2));
  } finally { lock.releaseLock(); }
  return kode;
}

function laererSlettKlasse(lk, kode) {
  const l = laerer_(lk), r = laererRom_(l, kode);
  const props = PropertiesService.getScriptProperties();
  props.getKeys().forEach(k => { if (k === 'rom_' + r.kode || k === 'el_' + r.kode || k.indexOf('sp_' + r.kode + '_') === 0) props.deleteProperty(k); });
  CacheService.getScriptCache().remove('ri_' + r.kode);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const l2 = laerer_(lk), kk = l2.kode; delete l2.kode;
    l2.rom = (l2.rom || []).filter(k => k !== r.kode);
    props.setProperty('laerer_' + kk, JSON.stringify(l2));
  } finally { lock.releaseLock(); }
  return true;
}

// alt læreren ser om en klasse: innstillinger, hver elev (pålogget, riktige, feil, per tabell, nivå, lag), lagpoeng
function laererKlasse(lk, kode) {
  const l = laerer_(lk), r = laererRom_(l, kode), c = r.info.cfg;
  const cache = CacheService.getScriptCache();
  let ids = JSON.parse(cache.get('ids_' + r.kode) || 'null') || JSON.parse(PropertiesService.getScriptProperties().getProperty('el_' + r.kode) || '[]');
  const st = alleStat_(r.kode, ids), live = cache.getAll(ids.map(i => 'p_' + r.kode + '_' + i));
  const elever = ids.map(i => {
    const s = st[i] || {}, p = live['p_' + r.kode + '_' + i];
    const pp = p ? JSON.parse(p) : null;
    return { id: i, n: (pp && pp.name) || s.n || '?', on: pp ? pp.on : 0, pts: pp ? pp.pts : 0, r: s.r || 0, w: s.w || 0, f: s.f || {}, lv: s.lv || 0,
      tr: s.ts === c.team.start ? (s.tr || 0) : 0, tm: c.team.map[i], plv: c.plv[i] || '' };
  }).filter(e => e.r + e.w > 0 || e.on);
  return { kode: r.kode, navn: r.info.navn, cfg: c, elever: elever, now: Date.now() };
}

// læreren endrer innstillinger. p kan ha: hs, mo, lv, ops, plv {id: nivå|''}, team {on, n, nyFordeling}, mt (minutter, 0 = stopp)
function laererSett(lk, kode, p) {
  const l = laerer_(lk);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    CacheService.getScriptCache().remove('ri_' + romKode_(kode));
    const r = laererRom_(l, kode), c = r.info.cfg;
    p = p || {};
    if ('hs' in p) c.hs = p.hs ? 1 : 0;
    if ('mo' in p) c.mo = p.mo ? 1 : 0;
    if ('lv' in p) c.lv = ['auto', 1, 2, 3].indexOf(p.lv) >= 0 ? p.lv : 'auto';
    if ('ops' in p) {
      if (!p.ops) c.ops = null;
      else { const o = { mul: !!p.ops.mul, div: !!p.ops.div, add: !!p.ops.add, sub: !!p.ops.sub }; if (!o.mul && !o.div && !o.add && !o.sub) o.mul = true; c.ops = o; }
    }
    if (p.plv && typeof p.plv === 'object') Object.keys(p.plv).forEach(i => {
      const id = elevId_(i), v = p.plv[i];
      if (!id) return;
      if (['auto', 1, 2, 3].indexOf(v) >= 0) c.plv[id] = v; else delete c.plv[id];
    });
    if (p.team) {
      const t = c.team;
      if ('n' in p.team) t.n = Math.max(2, Math.min(4, Math.floor(Number(p.team.n) || 2)));
      if ('on' in p.team) { const was = t.on; t.on = p.team.on ? 1 : 0; if (t.on && !was) { t.start = Date.now(); t.map = {}; } }
      if (p.team.nyFordeling) { t.start = Date.now(); t.map = {}; }
      if (p.team.nullstill) t.start = Date.now();
      if (t.on && !Object.keys(t.map).length) {   // fordel alle som er i rommet nå, annenhver
        const ids = JSON.parse(CacheService.getScriptCache().get('ids_' + r.kode) || '[]');
        const live = CacheService.getScriptCache().getAll(ids.map(i => 'p_' + r.kode + '_' + i));
        Object.keys(live).map(k => k.slice(('p_' + r.kode + '_').length)).sort(() => Math.random() - 0.5).forEach((id, k) => { t.map[id] = k % t.n; });
      }
    }
    if ('mt' in p) {
      const min = Math.max(0, Math.min(90, Math.floor(Number(p.mt) || 0)));
      c.mt = min ? { start: Date.now() + 5000, slutt: Date.now() + 5000 + min * 60000 } : (c.mt ? { start: c.mt.start, slutt: Math.min(c.mt.slutt, Date.now()) } : null);
    }
    lagreRom_(r.kode, r.info);
    return c;
  } finally { lock.releaseLock(); }
}

// ---------------- admin (deg) ----------------
function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'cappy:' + String(s || ''), Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function admin_(pw) {
  const h = PropertiesService.getScriptProperties().getProperty('admin_pw');
  if (!h || h !== hash_(pw)) { Utilities.sleep(800); throw new Error('Feil admin-passord'); }
}

// er admin-passordet satt? (første gang panelet åpnes, velger du passordet)
function adminStatus() {
  return { satt: !!PropertiesService.getScriptProperties().getProperty('admin_pw') };
}

function adminSettPassord(pw, gammelt) {
  pw = String(pw || '');
  if (pw.length < 8) throw new Error('Passordet må ha minst 8 tegn');
  const props = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (props.getProperty('admin_pw')) admin_(gammelt);   // bytte passord krever det gamle
    props.setProperty('admin_pw', hash_(pw));
    return true;
  } finally { lock.releaseLock(); }
}

function adminLaerere(pw) {
  admin_(pw);
  const all = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(all).filter(k => k.indexOf('laerer_') === 0).map(k => { const l = JSON.parse(all[k]); return { kode: k.slice(7), navn: l.navn, skole: l.skole, klasser: (l.rom || []).length }; });
}

function adminNyLaerer(pw, navn, skole) {
  admin_(pw);
  const tegn = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', props = PropertiesService.getScriptProperties();
  let kode = '';
  do { kode = ''; for (let i = 0; i < 10; i++) kode += tegn.charAt(Math.floor(Math.random() * tegn.length)); } while (props.getProperty('laerer_' + kode));
  props.setProperty('laerer_' + kode, JSON.stringify({ navn: String(navn || '').replace(/[<>]/g, '').slice(0, 40) || 'Lærer', skole: String(skole || '').replace(/[<>]/g, '').slice(0, 60), rom: [], laget: idag_() }));
  return kode;
}

function adminSlettLaerer(pw, kode) {
  admin_(pw);
  PropertiesService.getScriptProperties().deleteProperty('laerer_' + String(kode || '').replace(/[^A-Z0-9]/gi, '').toUpperCase());
  return true;
}

// highscore-lista for hele verden (for å fjerne juks)
function adminScores(pw) {
  admin_(pw);
  return hentListe_('scores');
}

function adminSlettScore(pw, id) {
  admin_(pw);
  id = String(id || '');
  const props = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    props.getKeys().forEach(k => {
      if (k.indexOf('scores') !== 0 && k.indexOf('dag_') !== 0) return;
      const l = hentListe_(k), l2 = l.filter(e => e.id !== id && !(id.indexOf('navn:') === 0 && e.name === id.slice(5)));
      if (l2.length !== l.length) props.setProperty(k, JSON.stringify(l2));
    });
    const c = CacheService.getScriptCache(); c.remove('hs__' + idag_());
    return hentListe_('scores');
  } finally { lock.releaseLock(); }
}

// ---------------- super-boss ----------------
// Mega-Trollet Truls har felles liv for hele klasserommet. Når livet er 0, øker «fight» med 1
// (da får alle som var med premie) og trollet kommer tilbake etter 3 minutter.
const SB_MAKS = 5000, SB_PAUSE_MS = 3 * 60 * 1000;
function superBoss_(kode, skade) {
  const cache = CacheService.getScriptCache(), key = 'sb_' + kode;
  const les = () => {
    const sb = JSON.parse(cache.get(key) || 'null') || { hp: SB_MAKS, max: SB_MAKS, fight: 1, until: 0 };
    if (sb.max !== SB_MAKS) { sb.hp = Math.round(sb.hp / sb.max * SB_MAKS); sb.max = SB_MAKS; }   // max health was changed
    return sb;
  };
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
  // «now» = server clock, so every player sees Truls at the same place on his walk through the city
  return { hp: sb.hp, max: sb.max, fight: sb.fight, dead: sb.until ? 1 : 0, now: Date.now() };
}