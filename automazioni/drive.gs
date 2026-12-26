/* =====================================================================
 * TRAP MUSICALE HQ – DRIVE AUTOMATICO + PROMEMORIA
 * Va in un progetto Apps Script dell'account nokapmerch@gmail.com
 * (lo stesso account che possiede il progetto Firebase).
 *
 * Cosa fa:
 *  - riceve i file caricati dal sito e li salva in "Caricamenti"
 *    (solo se chi carica è nel team);
 *  - ogni 15 minuti smista i file: prima la destinazione, poi il formato;
 *  - ogni mattina alle 9 manda a ciascuno un'email con le sue attività
 *    e scadenze dei prossimi giorni (solo se ne ha).
 *
 * PRIMA CONFIGURAZIONE (una volta sola) – vedi GUIDA.md, passo 6
 * 1. Incolla qui sotto PROJECT_ID e API_KEY (gli stessi di config.js).
 * 2. Esegui "installa": crea le cartelle e i timer. Autorizza quando chiede.
 * 3. Esegui il deploy come App web (Esegui come: me · Chi ha accesso: chiunque).
 * 4. Esegui "collegaSito": scrive nel sito la cartella e l'indirizzo dello script.
 * ===================================================================== */

const HQ = {
  NOME: 'Trap Musicale',
  PROJECT_ID: 'trap-musicale-hq',          // config.js → firebase.projectId
  API_KEY: 'AIzaSyBH8li7q9e_pI9Q9TKRQmArfzFj2nsad9s',             // config.js → firebase.apiKey
  OWNER: 'nokapmerch@gmail.com',
  SITO: 'https://nokapppp.github.io/trap-musicale-hq/',
  MAX_MB: 35
};
const DESTS = ['01 Audio', '02 Foto', '03 Video', '04 Grafiche', '05 Social', '06 Live', '07 Testi', '08 Documenti', '09 Altro'];
// Le destinazioni si cambiano dal sito (Impostazioni → Drive): qui le leggiamo, con DESTS come riserva.
function dests_() {
  try {
    const r = UrlFetchApp.fetch(FS_ROOT() + '/config/settings', { headers: auth_(), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      const L = fromFs_({ mapValue: { fields: JSON.parse(r.getContentText()).fields || {} } }).dests;
      if (L && L.length) return L.map((x, i) => ('0' + (i + 1)).slice(-2) + ' ' + String(x).split(/\s+[–-]\s+/)[0].trim());
    }
  } catch (e) {}
  return DESTS;
}
function aggiornaCartelle_(root) {
  const urls = {}; dests_().forEach(d => urls[d] = cartella_(root, d).getUrl());
  const j = JSON.stringify(urls);
  if (j !== prop_('DEST_URLS')) { setProp_('DEST_URLS', j); if (prop_('LINKED')) fsPatch_(FS_ROOT() + '/config/drive', { destUrls: j }); }
  return urls;
}
const FORMATS = [['Immagini', 'jpg jpeg png webp gif heic heif tif tiff bmp'], ['Video', 'mp4 mov m4v webm avi mkv'],
  ['Audio', 'mp3 wav aif aiff m4a flac ogg'], ['Progetti audio', 'als logicx ptx flp cpr rpp zip'],
  ['Grafiche', 'svg ai eps psd psb indd fig procreate'], ['PDF', 'pdf'], ['Documenti', 'doc docx txt rtf pages odt xls xlsx csv key ppt pptx']];
const FS_ROOT = () => 'https://firestore.googleapis.com/v1/projects/' + HQ.PROJECT_ID + '/databases/(default)/documents';
const prop_ = k => PropertiesService.getScriptProperties().getProperty(k) || '';
const setProp_ = (k, v) => PropertiesService.getScriptProperties().setProperty(k, String(v));

/* ---------- installazione ---------- */
function installa() {
  const root = cartella_(null, HQ.NOME + ' HQ');
  const up = cartella_(root, 'Caricamenti');
  setProp_('ROOT_ID', root.getId()); setProp_('UP_ID', up.getId());
  aggiornaCartelle_(root);
  ScriptApp.getProjectTriggers().filter(t => ['smista', 'promemoria'].indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('smista').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('promemoria').timeBased().everyDays(1).atHour(9).inTimezone('Europe/Rome').create();
  Logger.log('Cartella pronta: ' + root.getUrl());
  Logger.log('Ora fai il deploy come App web, poi esegui "collegaSito".');
}
function collegaSito() {
  // Dall'editor getUrl() dà l'indirizzo /dev (funziona solo per chi modifica lo script):
  // metti in Proprietà script UPLOAD_URL = URL dell'App web che finisce con /exec.
  const url = prop_('UPLOAD_URL') || ScriptApp.getService().getUrl();
  if (!url) throw new Error('Prima fai il deploy come App web (Esegui il deployment → Nuovo deployment → App web).');
  if (/\/dev$/.test(url)) throw new Error('Metti in Proprietà script UPLOAD_URL = URL dell\'App web (finisce con /exec), poi riesegui collegaSito.');
  if (!prop_('UP_ID')) throw new Error('Prima esegui "installa".');
  const root = DriveApp.getFolderById(prop_('ROOT_ID'));
  fsWrite_(FS_ROOT() + '/config/drive', { folderId: prop_('UP_ID'), folderUrl: root.getUrl(), uploadsUrl: DriveApp.getFolderById(prop_('UP_ID')).getUrl(), uploadUrl: url, destUrls: prop_('DEST_URLS'), updatedAt: Date.now() });
  setProp_('LINKED', '1');
  Logger.log('Sito collegato. Indirizzo caricamenti: ' + url);
}
function cartella_(parent, name) {
  const it = parent ? parent.getFoldersByName(name) : DriveApp.getRootFolder().getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

/* ---------- caricamento dal sito ---------- */
function doPost(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  try {
    const b = JSON.parse(e.postData.contents);
    const email = chiE_(b.idToken);
    if (!email) return out({ ok: false, error: 'not_signed_in' });
    if (!nelTeam_(email)) return out({ ok: false, error: 'not_member' });
    if (b.action === 'search') return out({ ok: true, files: cerca_(String(b.q || ''), String(b.dest || '')) });
    if (b.action === 'reelPreview') return out(reelPreview_(b.id));
    if (b.action === 'reelUpload') return out(reelUpload_(b, email));
    const bytes = Utilities.base64Decode(b.data || '');
    if (bytes.length > HQ.MAX_MB * 1024 * 1024) return out({ ok: false, error: 'too_big' });
    const name = String(b.name || 'file').replace(/[\/\\]/g, '-').slice(0, 180);
    const blob = Utilities.newBlob(bytes, String(b.mimeType || 'application/octet-stream').slice(0, 100), name);
    const f = DriveApp.getFolderById(prop_('UP_ID')).createFile(blob);
    f.setDescription((String(b.description || '').slice(0, 200) + ' · caricato da ' + email).trim());
    return out({ ok: true, id: f.getId(), url: f.getUrl() });
  } catch (err) {
    return out({ ok: false, error: String(err.message || err).slice(0, 200) });
  }
}
function doGet() { return ContentService.createTextOutput('Trap Musicale HQ · Drive attivo'); }
// Verifica il token di accesso del sito con Google (Firebase Auth) e restituisce l'email.
function chiE_(idToken) {
  if (!idToken) return '';
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(HQ.API_KEY),
    { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return '';
  const u = (JSON.parse(r.getContentText()).users || [])[0];
  return u && u.emailVerified && u.email ? String(u.email).toLowerCase() : '';
}
function nelTeam_(email) {
  if (email === HQ.OWNER) return true;
  const r = UrlFetchApp.fetch(FS_ROOT() + '/members/' + encodeURIComponent(email), { headers: auth_(), muteHttpExceptions: true });
  return r.getResponseCode() === 200;
}

/* ---------- ricerca nella cartella del gruppo ---------- */
// Cerca per nome e per contenuto (Drive legge anche il testo di PDF e documenti) solo dentro la cartella HQ.
function cerca_(q, dest) {
  q = q.trim().slice(0, 80);
  const rootId = prop_('ROOT_ID'), out = [], esc = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const query = 'trashed = false and mimeType != "application/vnd.google-apps.folder"' + (q ? " and (title contains '" + esc(q) + "' or fullText contains '" + esc(q) + "')" : '');
  const it = DriveApp.searchFiles(query);
  const cache = {};
  let seen = 0;
  while (it.hasNext() && out.length < 60 && seen < 400) {
    const f = it.next(); seen++;
    const path = percorso_(f, rootId, cache);
    if (!path) continue;
    if (dest && path[0] !== dest) continue;
    out.push({ name: f.getName(), url: f.getUrl(), path: path.join(' / '), mime: f.getMimeType(), size: f.getSize(),
      date: Utilities.formatDate(f.getLastUpdated(), 'Europe/Rome', 'yyyy-MM-dd'), id: f.getId() });
  }
  return out.sort((a, b) => a.date < b.date ? 1 : -1);
}
// Restituisce il percorso dentro la cartella HQ (es. ["02 Foto", "Immagini"]) oppure null se il file è fuori.
function percorso_(f, rootId, cache) {
  const ps = f.getParents();
  if (!ps.hasNext()) return null;
  let p = ps.next(); const path = [];
  for (let i = 0; i < 8; i++) {
    const id = p.getId();
    if (id === rootId) return path;
    if (cache[id] === null) return null;
    path.unshift(p.getName());
    const up = p.getParents();
    if (!up.hasNext()) { cache[id] = null; return null; }
    p = up.next();
  }
  return null;
}

/* ---------- smistamento ogni 15 minuti ---------- */
function smista() {
  const up = DriveApp.getFolderById(prop_('UP_ID')), root = DriveApp.getFolderById(prop_('ROOT_ID'));
  const D = Object.keys(aggiornaCartelle_(root)), bySlug = {};
  D.forEach(d => bySlug[slug_(d.slice(3))] = d);
  const files = up.getFiles();
  let n = 0;
  while (files.hasNext() && n < 200) {
    const f = files.next(); n++;
    const m = f.getName().match(/^\d{8}_([a-z0-9-]+)_/);
    const dest = (m && bySlug[m[1]]) || D[D.length - 1];
    const ext = (f.getName().split('.').pop() || '').toLowerCase();
    const fmt = (FORMATS.find(x => x[1].split(' ').indexOf(ext) >= 0) || ['Altro'])[0];
    f.moveTo(cartella_(cartella_(root, dest), fmt));
  }
  try { reelSync_(); } catch (e) { Logger.log('Reel di prova: ' + e); }
}
/* ---------- reel di prova ----------
 * Cartelle in "Trap Musicale HQ / Reel di prova":
 *   Da lavorare/{Live,Storie,Backstage,Studio,Ufficiali}  video interi
 *   Proposte/   la skill mette qui <lotto>.json + le anteprime (mp4 leggeri)
 *   Pronti/     la skill mette qui le clip finali, nome file = id del reel (es. 20261220_live_ansedonia_ansedonia_01.mp4)
 *   Pubblicati/ Lavorati/
 * Ogni 15 minuti (dentro "smista"): importa le proposte nel sito, segna "pronto" i reel renderizzati
 * e scrive coda.json (lo stato di tutti i reel) che la skill legge. */
// Nel sito Live si chiama "Concerto", Storie "Video storie" e Ufficiali "Video ufficiali": le chiavi restano i nomi delle cartelle.
const REEL_FMT = ['Live', 'Storie', 'Backstage', 'Studio', 'Ufficiali'];
const REEL_SUB = ['Da lavorare', 'Proposte', 'Pronti', 'Pubblicati', 'Lavorati'];
function reelCartelle_() {
  const root = cartella_(DriveApp.getFolderById(prop_('ROOT_ID')), 'Reel di prova'), o = { root: root };
  REEL_SUB.forEach(n => o[n] = cartella_(root, n));
  REEL_FMT.forEach(f => cartella_(o['Da lavorare'], f));
  if (prop_('REEL_ID') !== root.getId()) setProp_('REEL_ID', root.getId());
  return o;
}
function installaReel() { const C = reelCartelle_(); Logger.log('Cartella reel: ' + C.root.getUrl()); }
const reelId_ = s => /^[a-z0-9][a-z0-9_-]{2,119}$/.test(String(s || '')) ? String(s) : '';
function reelDoc_(id) {
  const r = UrlFetchApp.fetch(FS_ROOT() + '/reels/' + encodeURIComponent(id), { headers: auth_(), muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? fromFs_({ mapValue: { fields: JSON.parse(r.getContentText()).fields || {} } }) : null;
}
function reelFiles_(folder, fn) {
  const fs = folder.getFiles(); while (fs.hasNext()) fn(fs.next());
  const ds = folder.getFolders(); while (ds.hasNext()) reelFiles_(ds.next(), fn);
}
function reelSync_() {
  const C = reelCartelle_(), done = cartella_(C['Proposte'], 'importati');
  // 1. proposte → sito
  const byName = {}; const pf = C['Proposte'].getFiles(); const jsons = [];
  while (pf.hasNext()) { const f = pf.next(); if (/\.json$/i.test(f.getName())) jsons.push(f); else byName[f.getName()] = f.getId(); }
  let ord = Date.now();
  jsons.forEach(f => {
    let L = [];
    try { const j = JSON.parse(f.getBlob().getDataAsString()); L = Array.isArray(j) ? j : (j.proposte || [j]); }
    catch (e) { Logger.log('Proposte illeggibili in ' + f.getName() + ': ' + e); f.setName('ERRORE_' + f.getName()); f.moveTo(done); return; }
    L.forEach(p => {
      const id = reelId_(p.id);
      if (!id || reelDoc_(id)) return;
      const fmt = REEL_FMT.indexOf(p.format) >= 0 ? p.format : '';
      const thumb = typeof p.thumb === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.thumb) && p.thumb.length < 200000 ? p.thumb : '';
      const s = v => String(v == null ? '' : v).slice(0, 4000);
      fsWrite_(FS_ROOT() + '/reels/' + id, {
        id: id, stato: 'proposta', format: fmt, canzone: s(p.canzone).slice(0, 120), luogo: s(p.luogo).slice(0, 120),
        testo: s(p.testo).slice(0, 300), caption: s(p.caption),
        // le versioni proposte restano: la skill confronta proposto → corretto da Gabriele e impara
        testoProposto: s(p.testo).slice(0, 300), captionProposto: s(p.caption), perche: s(p.perche).slice(0, 400), sorgente: s(p.sorgente).slice(0, 200),
        inizio: Number(p.inizio) || 0, fine: Number(p.fine) || 0, durata: Number(p.durata) || Math.max(0, (Number(p.fine) || 0) - (Number(p.inizio) || 0)),
        previewId: byName[p.preview] || '', thumb: thumb, ordine: ord++, createdAt: Date.now()
      });
    });
    f.moveTo(done);
  });
  // 2. clip finali in "Pronti" → stato "pronto"
  reelFiles_(C['Pronti'], f => {
    if (/\[coda\]/.test(f.getDescription() || '') || !/\.(mp4|mov)$/i.test(f.getName())) return;
    const id = reelId_(f.getName().replace(/\.[^.]+$/, '')); const d = id && reelDoc_(id);
    if (!d) return;
    if (d.stato === 'approvato') fsPatch_(FS_ROOT() + '/reels/' + id, { stato: 'pronto', fileId: f.getId(), prontoIl: Date.now() });
    f.setDescription(((f.getDescription() || '') + ' [coda]').trim());
  });
  // 3. coda.json per la skill
  const all = leggiTutto_('reels').map(r => { const o = Object.assign({}, r); delete o.thumb; return o; });
  const txt = JSON.stringify({ aggiornato: new Date().toISOString(), palinsesto: REEL_SLOT, reels: all }, null, 1);
  const it = C.root.getFilesByName('coda.json');
  if (it.hasNext()) it.next().setContent(txt); else C.root.createFile('coda.json', txt, 'application/json');
}
// Caricamento dei video interi (raw) dal sito, senza limite dei 35 MB: lo script apre una sessione di
// caricamento "resumable" di Drive nella cartella giusta e il browser ci manda il file a pezzi, direttamente.
// Cartella: Da lavorare/<Format>/<Luogo - Canzone> per i Live, Da lavorare/<Format>/<Canzone> per gli altri.
const REEL_ORIGIN = 'https://nokapppp.github.io';
function reelUpload_(b, email) {
  const fmt = REEL_FMT.indexOf(b.format) >= 0 ? b.format : '';
  const pulito = v => String(v || '').replace(/[\/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const canzone = pulito(b.canzone), luogo = pulito(b.luogo);
  const size = Number(b.size) || 0, mime = String(b.mimeType || '');
  if (!fmt) return { ok: false, error: 'format' };
  if (!canzone || (fmt === 'Live' && !luogo)) return { ok: false, error: 'classificazione' };
  if (!/^video\//.test(mime) || size <= 0 || size > 10 * 1024 * 1024 * 1024) return { ok: false, error: 'file' };
  const C = reelCartelle_();
  const dir = cartella_(cartella_(C['Da lavorare'], fmt), fmt === 'Live' ? luogo + ' - ' + canzone : canzone);
  const ext = (String(b.name || '').match(/\.([a-z0-9]{2,5})$/i) || [, 'mp4'])[1].toLowerCase();
  const name = [Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyyMMdd'), slug_(fmt), slug_(canzone), luogo ? slug_(luogo) : '', slug_(String(b.name || 'video').replace(/\.[^.]+$/, '')).slice(0, 40)]
    .filter(Boolean).join('_') + '.' + ext;
  const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: Object.assign(auth_(), { 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size), Origin: REEL_ORIGIN }),
    payload: JSON.stringify({ name: name, parents: [dir.getId()], description: ('Format: ' + fmt + ' · Canzone: ' + canzone + (luogo ? ' · Luogo: ' + luogo : '') + ' · caricato da ' + email).slice(0, 300) })
  });
  const loc = r.getHeaders()['Location'] || r.getHeaders()['location'];
  if (r.getResponseCode() !== 200 || !loc) return { ok: false, error: 'drive_' + r.getResponseCode() };
  return { ok: true, uploadUrl: loc, name: name, folder: fmt + '/' + dir.getName() };
}
// Palinsesto fisso (ora di Roma). Se all'orario non c'è un reel pronto di quel format, lo slot salta.
const REEL_SLOT = [[0, 'Live'], [3, 'Studio'], [6, 'Storie'], [9, 'Backstage'], [12, 'Live'], [15, 'Storie'], [18, 'Live'], [21, 'Ufficiali']];
// Anteprima per lo swipe nel sito: solo file dentro "Reel di prova", fino a 15 MB.
function reelPreview_(id) {
  const f = DriveApp.getFileById(String(id || ''));
  if (!prop_('REEL_ID') || percorso_(f, prop_('REEL_ID'), {}) === null) return { ok: false, error: 'not_allowed' };
  if (f.getSize() > 15 * 1024 * 1024) return { ok: false, error: 'too_big' };
  return { ok: true, mime: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function slug_(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

/* ---------- promemoria ogni mattina ---------- */
function promemoria() {
  const tz = 'Europe/Rome', today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const inDays = d => Math.round((new Date(d + 'T12:00:00Z') - new Date(today + 'T12:00:00Z')) / 864e5);
  const per = {};
  const add = (x, line) => {
    const who = [x.ownerEmail].concat((x.helpers || []).map(h => h.email)).filter(Boolean).map(e => String(e).toLowerCase());
    who.forEach(e => (per[e] = per[e] || []).push(line));
  };
  leggiTutto_('tasks').forEach(t => {
    if (t.status === 'done' || !/^\d{4}-\d{2}-\d{2}$/.test(t.due || '')) return;
    const n = inDays(t.due);
    if (n <= 2) add(t, '• ' + t.title + ' – ' + (n < 0 ? 'in ritardo di ' + (-n) + ' giorni' : n === 0 ? 'entro oggi' : n === 1 ? 'entro domani' : 'entro dopodomani'));
  });
  leggiTutto_('deadlines').forEach(d => {
    if (d.status === 'done' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) return;
    const n = inDays(d.date);
    if (n >= 0 && n <= 3) add(d, '• Scadenza: ' + d.title + ' – ' + (n === 0 ? 'oggi' : n === 1 ? 'domani' : 'tra ' + n + ' giorni'));
  });
  Object.keys(per).forEach(email => {
    MailApp.sendEmail({ to: email, name: HQ.NOME + ' HQ', subject: HQ.NOME + ' HQ – cosa c\'è da fare',
      body: 'Ciao,\n\necco le tue cose dei prossimi giorni:\n\n' + per[email].join('\n') + '\n\nApri l\'HQ: ' + HQ.SITO + '\n' });
  });
}

/* ---------- Firestore (con i permessi dell'account dello script) ---------- */
function auth_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; }
function toFsVal_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsVal_) } };
  if (typeof v === 'object') return { mapValue: { fields: toFsFields_(v) } };
  return { stringValue: String(v) };
}
function toFsFields_(o) { const f = {}; Object.keys(o).forEach(k => f[k] = toFsVal_(o[k])); return f; }
function fromFs_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs_);
  if ('mapValue' in v) { const o = {}; Object.keys(v.mapValue.fields || {}).forEach(k => o[k] = fromFs_(v.mapValue.fields[k])); return o; }
  return null;
}
function fsWrite_(url, obj) {
  const r = UrlFetchApp.fetch(url, { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: toFsFields_(obj) }), headers: auth_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Scrittura sul sito non riuscita ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
}
// Aggiorna solo i campi indicati, lasciando gli altri come sono.
function fsPatch_(url, obj) {
  const mask = Object.keys(obj).map(k => 'updateMask.fieldPaths=' + k).join('&');
  const r = UrlFetchApp.fetch(url + '?' + mask, { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: toFsFields_(obj) }), headers: auth_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Scrittura sul sito non riuscita ' + r.getResponseCode());
}
function leggiTutto_(col) {
  const out = []; let tok = '';
  do {
    const r = UrlFetchApp.fetch(FS_ROOT() + '/' + col + '?pageSize=300' + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''), { headers: auth_(), muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) break;
    const j = JSON.parse(r.getContentText());
    (j.documents || []).forEach(d => out.push(fromFs_({ mapValue: { fields: d.fields || {} } })));
    tok = j.nextPageToken || '';
  } while (tok);
  return out;
}
